using MementoMori.Api.Autopilot;
using MementoMori.Api.Services;
using Xunit;

namespace MementoMori.Api.Tests;

public class AutomationRedesignTests
{
    [Fact]
    public async Task AccountCoordinator_PrioritizesManualOverScheduledOverBackground()
    {
        var coordinator = new AccountCoordinator();
        const long userId = 1001;
        var order = new List<string>();

        var first = await coordinator.AcquireAsync(userId, "Initial", AccountExecutionPriority.Background);
        Assert.Equal("Initial", coordinator.GetCurrentOperation(userId)?.Operation);

        var bgTask = Task.Run(async () =>
        {
            using var lease = await coordinator.AcquireAsync(userId, "BackgroundTask", AccountExecutionPriority.Background);
            order.Add("Background");
        });
        var schedTask = Task.Run(async () =>
        {
            using var lease = await coordinator.AcquireAsync(userId, "ScheduledTask", AccountExecutionPriority.Scheduled);
            order.Add("Scheduled");
        });
        var manualTask = Task.Run(async () =>
        {
            using var lease = await coordinator.AcquireAsync(userId, "ManualTask", AccountExecutionPriority.Manual);
            order.Add("Manual");
        });

        // 等待三个任务都进入队列
        await Task.Delay(100);
        Assert.True(coordinator.HasPendingHigherPriority(userId, AccountExecutionPriority.Background));

        first.Dispose();
        await Task.WhenAll(bgTask, schedTask, manualTask);

        Assert.Equal(new[] { "Manual", "Scheduled", "Background" }, order);
        Assert.Null(coordinator.GetCurrentOperation(userId));
    }

    [Fact]
    public async Task AccountCoordinator_TryAcquireTimesOutWhenHeld_AndAllowsOtherAccounts()
    {
        var coordinator = new AccountCoordinator();
        using var lease1 = await coordinator.AcquireAsync(2001, "LongJob", AccountExecutionPriority.Scheduled);

        var busy = await coordinator.TryAcquireAsync(2001, "ManualClick", AccountExecutionPriority.Manual, TimeSpan.FromMilliseconds(50));
        Assert.Null(busy);
        Assert.Equal("LongJob", coordinator.GetCurrentOperation(2001)?.Operation);

        using var otherAccount = await coordinator.TryAcquireAsync(2002, "OtherUser", AccountExecutionPriority.Manual, TimeSpan.FromMilliseconds(50));
        Assert.NotNull(otherAccount);
    }

    [Fact]
    public void AutopilotPlan_Normalize_MigratesLegacyV1_AndProtectsExistingV2FromZeroVersionOverwrite()
    {
        var legacy = new AutopilotConfig
        {
            Version = 1,
            GachaSpendDiamonds = true,
            GachaDiamondReserve = 9000,
            RankUpWithFodder = false,
            UseRewardTickets = true,
            UploadClears = false,
            Steps = new List<string> { "AutoClimbQuest", "AutoPullGacha", "UnknownStep", "AutoPullGacha" },
            CustomOrder = false
        };

        AutopilotPlan.Normalize(legacy);

        Assert.Equal(AutopilotPlan.CurrentVersion, legacy.Version);
        Assert.True(legacy.StepOptions.AutoPullGacha.SpendFreeDiamonds);
        Assert.Equal(9000, legacy.StepOptions.AutoPullGacha.DiamondReserve);
        Assert.False(legacy.StepOptions.SmartRankUp.AllowElementFodder);
        Assert.True(legacy.StepOptions.AutoLevelUp.UseRewardTickets);
        Assert.False(legacy.StepOptions.AutoClimbQuest.UploadClears);
        // CustomOrder=false 按默认顺序规整且去重/去未知
        Assert.Equal(new[] { "AutoPullGacha", "AutoClimbQuest" }, legacy.Steps);

        // 如果已有 v2 配置，且客户端漏传 Version (默认 0) 但传了新 StepOptions，不应被默认 legacy 字段覆盖
        var incomingMissingVersion = new AutopilotConfig
        {
            Version = 0,
            GachaSpendDiamonds = false, // 默认 legacy
            StepOptions = new AutopilotStepOptions
            {
                AutoPullGacha = new AutoPullGachaStepOptions { SpendFreeDiamonds = true, DiamondReserve = 5000 }
            }
        };
        AutopilotPlan.Normalize(incomingMissingVersion, existing: legacy);

        Assert.Equal(AutopilotPlan.CurrentVersion, incomingMissingVersion.Version);
        Assert.True(incomingMissingVersion.StepOptions.AutoPullGacha.SpendFreeDiamonds);
        Assert.Equal(5000, incomingMissingVersion.StepOptions.AutoPullGacha.DiamondReserve);
        Assert.True(incomingMissingVersion.GachaSpendDiamonds);
    }

    [Fact]
    public void AutopilotTemplates_ApplyOverlay_PreservesSafetyRails_AndPreviewsDiff()
    {
        var existing = new AutopilotConfig
        {
            Version = AutopilotPlan.CurrentVersion,
            Enabled = true,
            Cron = "0 15 * ? * *",
            Steps = new List<string> { "AutoUseItems", "AutoLevelUp" },
            CustomOrder = true,
            StepOptions = new AutopilotStepOptions
            {
                AutoLevelUp = new AutoLevelUpStepOptions { GoldReserve = 5_000_000, MaxTickets = 12, UseRewardTickets = false },
                AutoClimbQuest = new AutoClimbQuestStepOptions { TargetQuestId = 1805, MaxFights = 25 },
                AutoClimbTower = new AutoClimbTowerStepOptions { TowerTypes = new List<string> { "Infinite", "Blue" }, TargetFloor = 300 },
                AutoBuildTeam = new AutoBuildTeamStepOptions { Decks = new List<string> { "Boss" } }
            }
        };

        var sprint = AutopilotTemplates.Get("sprint")!;
        var preview = AutopilotTemplates.PreviewOverlay(sprint, existing);
        Assert.Contains("AutoPullGacha", preview.StepsAdded);
        Assert.Contains(preview.ParameterChanges, c => c.StepKey == "AutoPullGacha" && c.ParamKey == "spendFreeDiamonds");

        var applied = AutopilotTemplates.ApplyOverlay(sprint, existing);
        // 模板风险参数已应用
        Assert.True(applied.StepOptions.AutoPullGacha.SpendFreeDiamonds);
        Assert.True(applied.StepOptions.SmartRankUp.AllowElementFodder);
        Assert.True(applied.StepOptions.AutoLevelUp.UseRewardTickets);
        // 用户自定义安全红线和 Cron 完整保留
        Assert.Equal("0 15 * ? * *", applied.Cron);
        Assert.Equal(5_000_000, applied.StepOptions.AutoLevelUp.GoldReserve);
        Assert.Equal(12, applied.StepOptions.AutoLevelUp.MaxTickets);
        Assert.Equal(1805, applied.StepOptions.AutoClimbQuest.TargetQuestId);
        Assert.Equal(25, applied.StepOptions.AutoClimbQuest.MaxFights);
        Assert.Equal(new[] { "Infinite", "Blue" }, applied.StepOptions.AutoClimbTower.TowerTypes);
        Assert.Equal(300, applied.StepOptions.AutoClimbTower.TargetFloor);
        Assert.Equal(new[] { "Boss" }, applied.StepOptions.AutoBuildTeam.Decks);
    }

    [Fact]
    public void AutomationPlanService_OwnershipRules_NeverDelegateDailySweeps()
    {
        var allOn = new AutopilotConfig
        {
            Enabled = true,
            Steps = AutopilotPlan.CanonicalKeys.ToList()
        };

        // 真正重叠的能力被接管
        Assert.True(AutomationPlanService.IsFullyDelegated("AutoUseItems", allOn));
        Assert.True(AutomationPlanService.IsFullyDelegated("CharacterRankUp", allOn));
        Assert.True(AutomationPlanService.IsFullyDelegated("EquipmentReinforcement", allOn));

        // FreeGacha 仅部分接管，不被整体跳过
        Assert.False(AutomationPlanService.IsFullyDelegated("FreeGacha", allOn));
        var (gachaState, gachaOwner) = AutomationPlanService.EvaluateOwnership(
            enabled: true,
            AutomationPlanService.ActionOwnership["FreeGacha"],
            allOn);
        Assert.Equal("partial", gachaState);
        Assert.Equal("AutoPullGacha", gachaOwner);

        // 每日免费扫荡与高速战斗永不跳过
        Assert.False(AutomationPlanService.IsFullyDelegated("BossQuickBattle", allOn));
        Assert.False(AutomationPlanService.IsFullyDelegated("BossHighSpeedBattle", allOn));
        Assert.False(AutomationPlanService.IsFullyDelegated("InfiniteTower", allOn));
    }

    [Fact]
    public void JobManagerService_ValidateCron_AcceptsValidAndRejectsInvalid()
    {
        Assert.True(JobManagerService.ValidateCron("0 30 * ? * *").Valid);
        Assert.True(JobManagerService.ValidateCron("0 30 0/4 ? * *").Valid);
        Assert.True(JobManagerService.ValidateCron("0 40 4 ? * MON,WED,FRI").Valid);

        Assert.False(JobManagerService.ValidateCron("").Valid);
        Assert.False(JobManagerService.ValidateCron("not a cron").Valid);
        Assert.False(JobManagerService.ValidateCron("0 30 4 * * *").Valid); // Quartz 要求日/周其一为 ?
    }

    [Fact]
    public void AutomationRoutineService_MigratesLegacyAndKeepsPerRoutineStepOptionsIndependent()
    {
        var legacyAutoJob = new Models.GameConfig.AutoJobModel
        {
            AutoPvp = true,
            AutoLocalRaid = true,
            AutoUseItems = true,
            AutoFreeGacha = true,
            AutoRankUpCharacter = true,
            DailyJobCron = "0 55 4 ? * *",
            PvpJobCron = "0 5 20 ? * *"
        };
        var legacyAutopilot = new AutopilotConfig
        {
            Version = AutopilotPlan.CurrentVersion,
            Enabled = true,
            Cron = "0 15 * ? * *",
            Steps = new List<string> { "AutoUseItems", "SmartRankUp", "AutoReinforceTeam", "AutoClimbQuest" },
            CustomOrder = true,
            StepOptions = new AutopilotStepOptions
            {
                AutoClimbQuest = new AutoClimbQuestStepOptions { MaxFights = 25, TargetQuestId = 1500 }
            }
        };

        var set = Automation.AutomationRoutineService.BuildFromLegacy(legacyAutoJob, legacyAutopilot);
        var daily = set.Routines.Single(r => r.Id == "daily");
        var growth = set.Routines.Single(r => r.Id == "growth");
        var pvp = set.Routines.Single(r => r.Id == "pvp");

        // 迁移后日常策略自动剔除被成长接管的重叠项，保留每日扫荡
        Assert.DoesNotContain("AutoUseItems", daily.Steps);
        Assert.DoesNotContain("CharacterRankUp", daily.Steps);
        Assert.DoesNotContain("EquipmentReinforcement", daily.Steps);
        Assert.Contains("BossQuickBattle", daily.Steps);
        Assert.Contains("BossHighSpeedBattle", daily.Steps);
        Assert.Contains("InfiniteTower", daily.Steps);
        Assert.Equal("0 55 4 ? * *", daily.Cron);
        Assert.True(pvp.Enabled);
        Assert.Equal("0 5 20 ? * *", pvp.Cron);

        // 从模板新增第二条成长策略，验证每条策略的 StepOptions 完全独立
        var evening = Automation.RoutineTemplates.Instantiate(Automation.RoutineTemplates.Get("evening_climb")!);
        evening.StepOptions.AutoClimbQuest.MaxFights = 120;
        Assert.Equal(25, growth.StepOptions.AutoClimbQuest.MaxFights);
        Assert.Equal(120, evening.StepOptions.AutoClimbQuest.MaxFights);
    }

    [Fact]
    public void AutopilotExecutionContext_AppliesAndRestoresActionOverrides()
    {
        Assert.Null(AutopilotExecutionContext.Overrides);

        var overrides = new Automation.RoutineActionOverrides
        {
            LocalRaid = new Models.GameConfig.LocalRaidConfig { HostWhenNoRoom = true, MaxTaskMinutes = 30 },
            ArenaPvp = new Models.PvpOption { SelectStrategy = Models.TargetSelectStrategy.LowestBattlePower }
        };

        using (AutopilotExecutionContext.Begin(new AutopilotConfig(), default, overrides))
        {
            Assert.NotNull(AutopilotExecutionContext.Overrides);
            Assert.True(AutopilotExecutionContext.Overrides!.LocalRaid!.HostWhenNoRoom);
            Assert.Equal(Models.TargetSelectStrategy.LowestBattlePower, AutopilotExecutionContext.Overrides.ArenaPvp!.SelectStrategy);
        }

        Assert.Null(AutopilotExecutionContext.Overrides);
    }

    [Fact]
    public void Legacy2xRawJson_MigratesLosslesslyWithoutCrash()
    {
        // 真实 2.x 存储在 SQLite PlayerSetting 中的 JSON (包含已删除的旧字段且无 Version/StepOptions)
        const string rawAutoJob2x = """
        {
          "DisableAll": false,
          "AutoPvp": true,
          "AutoLegendLeague": false,
          "AutoDungeonBattle": true,
          "AutoUseItems": true,
          "AutoFreeGacha": true,
          "AutoRankUpCharacter": true,
          "AutoOpenGuildRaid": false,
          "AutoLocalRaid": true,
          "AutoDeployGuildDefense": true,
          "AutoChangeGachaRelic": true,
          "AutoDrawGachaRelic": false,
          "AutoBuyShopItem": true,
          "AutoReceiveAutoBattleReward": true,
          "AutoBossQuickBattle": true,
          "DailyJobCron": "0 45 4 ? * *",
          "HourlyJobCron": "0 20 0,4,8,12,16,20 ? * *",
          "PvpJobCron": "0 0 20 ? * *",
          "DisabledDailyActions": ["GuildRaidBattle"],
          "DisabledHourlyActions": ["BookSortAuto"]
        }
        """;

        const string rawAutopilot2x = """
        {
          "Enabled": true,
          "Cron": "0 15 * ? * *",
          "Steps": ["AutoPullGacha", "SmartRankUp", "AutoLevelUp", "AutoClimbQuest"],
          "GachaSpendDiamonds": true,
          "GachaDiamondReserve": 6000,
          "GachaMinPickupTier": 5,
          "GachaSurplusAbove": 30000,
          "UploadClears": false,
          "UseRewardTickets": true,
          "RankUpWithFodder": false
        }
        """;

        var settings = new Newtonsoft.Json.JsonSerializerSettings
        {
            ObjectCreationHandling = Newtonsoft.Json.ObjectCreationHandling.Replace
        };
        var autoJob = Newtonsoft.Json.JsonConvert.DeserializeObject<Models.GameConfig.AutoJobModel>(rawAutoJob2x, settings)!;
        var autopilot = Newtonsoft.Json.JsonConvert.DeserializeObject<AutopilotConfig>(rawAutopilot2x, settings)!;
        AutopilotPlan.Normalize(autopilot);

        var routineSet = Automation.AutomationRoutineService.BuildFromLegacy(autoJob, autopilot);
        Automation.AutomationRoutineService.NormalizeSet(routineSet);

        var daily = routineSet.Routines.Single(r => r.Id == "daily");
        var hourly = routineSet.Routines.Single(r => r.Id == "hourly");
        var growth = routineSet.Routines.Single(r => r.Id == "growth");

        Assert.Equal("0 45 4 ? * *", daily.Cron);
        Assert.DoesNotContain("GuildRaidBattle", daily.Steps);
        Assert.DoesNotContain("CharacterRankUp", daily.Steps); // 被 SmartRankUp 接管
        Assert.Contains("BossQuickBattle", daily.Steps);
        Assert.DoesNotContain("BookSortAuto", hourly.Steps);

        Assert.True(growth.Enabled);
        Assert.Equal("0 15 * ? * *", growth.Cron);
        Assert.True(growth.StepOptions.AutoPullGacha.SpendFreeDiamonds);
        Assert.Equal(6000, growth.StepOptions.AutoPullGacha.DiamondReserve);
        Assert.Equal(5, growth.StepOptions.AutoPullGacha.MinPickupTier);
        Assert.Equal(30000, growth.StepOptions.AutoPullGacha.SurplusAbove);
        Assert.False(growth.StepOptions.AutoClimbQuest.UploadClears);
        Assert.True(growth.StepOptions.AutoLevelUp.UseRewardTickets);
        Assert.False(growth.StepOptions.SmartRankUp.AllowElementFodder);
        // 2.x 推图后默认会再跑一次已启用的 AutoLevelUp，已被展开到 Steps 末尾
        Assert.Equal("AutoLevelUp", growth.Steps.Last());
        Assert.Equal(2, growth.Steps.Count(s => s == "AutoLevelUp"));

        // 边界情况: 2.x Enabled=true 但 Steps 为空时，不自动替用户启用全部默认步骤
        var emptyAutopilot = new AutopilotConfig { Enabled = true, Steps = new List<string>() };
        AutopilotPlan.Normalize(emptyAutopilot);
        var emptySet = Automation.AutomationRoutineService.BuildFromLegacy(autoJob, emptyAutopilot);
        Assert.False(emptySet.Routines.Single(r => r.Id == "growth").Enabled);
    }
}
