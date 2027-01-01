using MementoMori.Api.Services;
using Microsoft.AspNetCore.Mvc;
using MementoMori.Api.Extensions;
using MementoMori.Ortega.Share.Data.ApiInterface.Equipment;
using MementoMori.Ortega.Share.Data.ApiInterface.User;
using MementoMori.Ortega.Share.Data.Character;
using MementoMori.Ortega.Share.Data.Equipment;
using MementoMori.Ortega.Share.Data.Item;
using Newtonsoft.Json;
using static MementoMori.Api.Autopilot.AutopilotExtensions;

namespace MementoMori.Api.Autopilot;

[ApiController]
[Route("api/autopilot")]
[AutoConstructor]
public partial class AutopilotController : ControllerBase
{
    private readonly PlayerSettingService _settings;
    private readonly JobManagerService _jobs;
    private readonly GrowthTracker _tracker;
    private readonly TierListService _tiers;
    private readonly BannerAdvisor _advisor;
    private readonly AccountManager _accounts;
    private readonly IServiceProvider _services;
    private readonly TamamoService _tamamo;
    private readonly TeamPlannerService _planner;
    private readonly AccountCoordinator _coordinator;
    private readonly AutopilotCapabilityService _capabilities;

    public record StepInfo(string Key, string Name);

    public record TierRow(long CharacterId, string Guid, CharacterRarityFlags RarityFlags, string Name, string? Tier, bool Overridden, string? Role, string? Notes, string Rarity, string Element, long Level, bool Linked, bool InTeam, bool Recommended);

    public record DrawRequest(long ButtonId, string Name);

    [HttpGet("steps")]
    public List<StepInfo> GetSteps() =>
        AutopilotJob.Steps.Select(t => new StepInfo(AutopilotJob.Key(t), ((Handlers.IGameActionHandler) _services.GetRequiredService(t)).ActionName)).ToList();

    /// <summary>内置成长模板 (只返回定义, 应用时才复制成账号配置)</summary>
    [HttpGet("templates")]
    public List<AutopilotTemplateInfo> GetTemplates() => AutopilotTemplates.All.ToList();

    /// <summary>预览应用内置模板将带来的变更</summary>
    [HttpGet("{userId}/templates/{templateId}/preview")]
    public async Task<ActionResult<AutopilotTemplatePreview>> PreviewTemplate(long userId, string templateId)
    {
        var template = AutopilotTemplates.Get(templateId);
        if (template == null) return NotFound($"unknown template {templateId}");
        var existing = await _capabilities.GetNormalizedConfigAsync(userId);
        return Ok(AutopilotTemplates.PreviewOverlay(template, existing));
    }

    /// <summary>应用内置模板到指定账号 (Overlay 模式: 保留用户自定义安全红线)</summary>
    [HttpPost("{userId}/templates/{templateId}")]
    public async Task<ActionResult<AutopilotConfig>> ApplyTemplate(long userId, string templateId)
    {
        var template = AutopilotTemplates.Get(templateId);
        if (template == null) return NotFound($"unknown template {templateId}");
        var existing = await _capabilities.GetNormalizedConfigAsync(userId);
        var config = AutopilotTemplates.ApplyOverlay(template, existing);
        await _settings.SaveSettingAsync(userId, AutopilotJob.SettingKey, config);
        await _jobs.RegisterJobsAsync(userId);
        return Ok(config);
    }

    [HttpGet("{userId}/config")]
    public Task<AutopilotConfig> GetConfig(long userId) => _capabilities.GetNormalizedConfigAsync(userId);

    [HttpPost("{userId}/config")]
    public async Task<ActionResult<AutopilotConfig>> SaveConfig(long userId, [FromBody] AutopilotConfig config)
    {
        var (valid, error) = JobManagerService.ValidateCron(config.Cron);
        if (!valid) return BadRequest(new { error });

        var existing = await _settings.GetSettingWithFallbackAsync<AutopilotConfig>(userId, AutopilotJob.SettingKey);
        AutopilotPlan.Normalize(config, existing);
        await _settings.SaveSettingAsync(userId, AutopilotJob.SettingKey, config);
        await _jobs.RegisterJobsAsync(userId); // cron/开关变了要重新注册
        return Ok(config);
    }

    /// <summary>立即跑一轮 (或只跑某一步); 账号暂停/禁用时默认返回 409，确认后传 force=true 可强行执行</summary>
    [HttpPost("{userId}/run")]
    public async Task<ActionResult> Run(long userId, [FromQuery] string? step = null, [FromQuery] bool force = false)
    {
        if (!force)
        {
            var blockReason = await _jobs.GetAutomationBlockReasonAsync(userId);
            if (blockReason != null)
            {
                return Conflict(new { code = blockReason, message = $"Automation is {blockReason}; resume/enable automation or pass force=true to run." });
            }
        }

        await _jobs.RunOnceAsync<AutopilotJob>(userId, step == null ? null : new Dictionary<string, string> {["step"] = step});
        return Ok();
    }

    /// <summary>中断当前正在执行的 AutopilotJob</summary>
    [HttpPost("{userId}/stop")]
    public async Task<ActionResult> Stop(long userId)
    {
        var stopped = await _jobs.InterruptAutopilotAsync(userId);
        return Ok(new { stopped });
    }

    [HttpGet("{userId}/events")]
    public Task<List<GrowthEventEntity>> GetEvents(long userId, [FromQuery] int limit = 200) => _tracker.GetEventsAsync(userId, Math.Clamp(limit, 1, 1000));

    [HttpGet("{userId}/snapshots")]
    public async Task<object> GetSnapshots(long userId, [FromQuery] int days = 30)
    {
        var list = await _tracker.GetSnapshotsAsync(userId, DateTime.Now.AddDays(-Math.Clamp(days, 1, 90)));
        return list.Select(s => new
        {
            s.Time, s.QuestId, s.QuestName, s.LinkLevel, s.PlayerRank, s.Gold, s.Diamonds, s.Power,
            Towers = JsonConvert.DeserializeObject<Dictionary<string, long>>(s.TowersJson)
        });
    }

    /// <summary>拥有的角色 + 强度, 用于 Team & Tiers 页面</summary>
    public record Stats(long QuestId, string QuestName, long LinkLevel, long Tower, long Rank, long Power, long Gold, long Diamonds);

    public record TeamMember(long CharacterId, string Guid, CharacterRarityFlags RarityFlags, string Name, string? Tier, string Rarity, long Level, int Gear, int AvgReinforce);

    public record Overview(bool Enabled, DateTime? NextRun, Stats Now, Stats? DayAgo, List<TeamMember> Team, string? BlockedReason = null);

    /// <summary>Home 页面: autopilot 状态 + 当前数值 + 24 小时前的数值 + 主队</summary>
    /// <summary>tamamo.dev 上当前关卡的通关队伍 (没配 key 返回 204)</summary>
    [HttpGet("{userId}/tamamo")]
    public async Task<ActionResult<TamamoService.StageTeams>> GetTamamo(long userId, [FromQuery] bool refresh = false)
    {
        var key = await _tamamo.GetKeyAsync(userId);
        if (key == null) return NoContent();
        var data = (await _accounts.GetOrCreateAsync(userId)).NetworkManager.UserSyncData;
        if (data?.UserBattleBossDtoInfo == null) return NotFound("not logged in");
        var questId = data.UserBattleBossDtoInfo.BossClearMaxQuestId + 1;
        var result = await _tamamo.GetQuestTeamsAsync(key, questId, QuestTable.GetById(questId)?.Memo ?? questId.ToString(), data.UserCharacterDtoInfos, refresh);
        return result == null ? NoContent() : result;
    }

    /// <summary>把战斗日志里最近一次主线胜利重新上传到 tamamo (测试 / 补传用)</summary>
    [HttpPost("{userId}/tamamo/upload-last")]
    public async Task<ActionResult<string>> UploadLastClear(long userId, [FromServices] IFreeSql db)
    {
        var log = await db.Select<Infrastructure.Database.BattleLogEntity>()
            .Where(b => b.UserId == userId && b.BattleType == (int) Ortega.Share.Enums.BattleType.Boss && b.IsWin && b.QuestId != null)
            .OrderByDescending(b => b.CreatedAt).FirstAsync();
        if (log == null) return NotFound("no quest win in the battle log");
        var sim = System.Text.Json.JsonSerializer.Deserialize<Ortega.Share.Data.Battle.Result.BattleSimulationResult>(log.BattleDataJson,
            new System.Text.Json.JsonSerializerOptions {PropertyNameCaseInsensitive = true})!;
        var account = await _accounts.GetOrCreateAsync(userId);
        await _tamamo.UploadQuestClearAsync(await _tamamo.GetKeyAsync(userId), account.NetworkManager.UserSyncData, account.AccountInfo.CurrentWorldId ?? 0, log.QuestId!.Value, sim, DateTime.SpecifyKind(log.CreatedAt, DateTimeKind.Utc));
        return $"uploaded {QuestTable.GetById(log.QuestId.Value)?.Memo} ({log.BattleToken})";
    }

    public record TamamoKeyStatus(bool HasKey, bool OwnKey);

    /// <summary>只告诉前端有没有 key, 不把 key 发回去</summary>
    [HttpGet("{userId}/tamamo-key")]
    public async Task<TamamoKeyStatus> GetTamamoKey(long userId)
    {
        var own = (await _settings.GetSettingAsync<TamamoService.TamamoSettings>(userId, TamamoService.SettingKey))?.ApiKey;
        return new TamamoKeyStatus(await _tamamo.GetKeyAsync(userId) != null, !string.IsNullOrWhiteSpace(own));
    }

    [HttpPut("{userId}/tamamo-key")]
    public async Task<ActionResult> SetTamamoKey(long userId, [FromBody] string? key)
    {
        if (key?.Length > 200) return BadRequest("key too long");
        await _tamamo.SetKeyAsync(userId, key);
        return Ok();
    }

    [HttpGet("{userId}/overview")]
    public async Task<ActionResult<Overview>> GetOverview(long userId)
    {
        var data = (await _accounts.GetOrCreateAsync(userId)).NetworkManager.UserSyncData;
        if (data?.UserStatusDtoInfo == null) return NotFound("not logged in");
        var config = await GetConfig(userId);
        var blockReason = await _jobs.GetAutomationBlockReasonAsync(userId);
        var statuses = await _jobs.GetJobStatusAsync(userId);
        var nextRun = statuses
            .Where(j => j.JobType == nameof(AutopilotJob) || j.JobType.StartsWith("RoutineJob-growth", StringComparison.OrdinalIgnoreCase))
            .OrderBy(j => j.NextRunTime)
            .FirstOrDefault()?.NextRunTime
            ?? statuses.OrderBy(j => j.NextRunTime).FirstOrDefault()?.NextRunTime;

        var questId = data.UserBattleBossDtoInfo?.BossClearMaxQuestId ?? 0;
        var now = new Stats(questId, QuestTable.GetById(questId)?.Memo ?? "-", data.UserLevelLinkDtoInfo?.PartyLevel ?? 0,
            data.UserTowerBattleDtoInfos?.FirstOrDefault(t => t.TowerType == TowerType.Infinite)?.MaxTowerBattleId ?? 0,
            data.UserStatusDtoInfo.Rank, GrowthTracker.TeamPower(data),
            data.GetUserItemCount(ItemType.Gold), data.GetUserItemCount(ItemType.CurrencyFree, isAnyCurrency: true));

        var snaps = await _tracker.GetSnapshotsAsync(userId, DateTime.Now.AddDays(-3));
        var old = snaps.LastOrDefault(s => s.Time <= DateTime.Now.AddHours(-24)) ?? snaps.FirstOrDefault();
        Stats? dayAgo = old == null ? null : new Stats(old.QuestId, old.QuestName, old.LinkLevel,
            JsonConvert.DeserializeObject<Dictionary<string, long>>(old.TowersJson)?.GetValueOrDefault(nameof(TowerType.Infinite)) ?? 0,
            old.PlayerRank, old.Power, old.Gold, old.Diamonds);

        var team = data.GetMainTeam().Select(c =>
        {
            var gear = data.UserEquipmentDtoInfos.Where(e => e.CharacterGuid == c.Guid).ToList();
            return new TeamMember(c.CharacterId, c.Guid, c.RarityFlags, CharName(c.CharacterId), _tiers.GetTier(c.CharacterId), c.RarityFlags.ToString(),
                data.GetEffectiveLevel(c), gear.Count, gear.Count == 0 ? 0 : (int) gear.Average(e => e.ReinforcementLv));
        }).ToList();

        return new Overview(config.Enabled && blockReason == null && nextRun != null, nextRun, now, dayAgo, team,
            config.Enabled ? blockReason : null);
    }

    [HttpGet("{userId}/tiers")]
    public async Task<List<TierRow>> GetTiers(long userId)
    {
        var data = (await _accounts.GetOrCreateAsync(userId)).NetworkManager.UserSyncData;
        if (data?.UserCharacterDtoInfos == null) return new();
        var team = data.GetMainTeam().Select(c => c.Guid).ToHashSet();
        var recommended = _tiers.GetRecommendedTeam(data).Select(c => c.Guid).ToHashSet();
        return data.UserCharacterDtoInfos
            .GroupBy(c => c.CharacterId).Select(g => g.MaxBy(c => c.RarityFlags)!)
            .Select(c =>
            {
                var entry = _tiers.GetBuiltinEntry(c.CharacterId);
                var mb = CharacterTable.GetById(c.CharacterId);
                return new TierRow(c.CharacterId, c.Guid, c.RarityFlags, CharName(c.CharacterId), _tiers.GetTier(c.CharacterId), _tiers.IsOverridden(c.CharacterId),
                    entry?.Role, entry?.Notes, c.RarityFlags.ToString(), mb?.ElementType.ToString() ?? "", data.GetEffectiveLevel(c), data.IsLevelLinkMember(c.Guid),
                    team.Contains(c.Guid), recommended.Contains(c.Guid));
            })
            .OrderByDescending(r => _tiers.Score(r.CharacterId)).ThenByDescending(r => r.Level)
            .ToList();
    }

    [HttpPut("tiers/{characterId}")]
    public ActionResult SetTier(long characterId, [FromBody] string? tier)
    {
        if (tier != null && tier != "" && !TierListService.Tiers.Contains(tier)) return BadRequest("tier must be SS/S/A/B/C or empty");
        _tiers.SetTier(characterId, tier);
        return Ok();
    }

    [HttpGet("{userId}/banners")]
    public async Task<List<BannerAdvice>> GetBanners(long userId)
    {
        var ctx = await _accounts.GetOrCreateAsync(userId);
        return await _advisor.EvaluateAsync(ctx.NetworkManager, await GetConfig(userId));
    }

    [HttpPost("{userId}/banners/draw")]
    public async Task<ActionResult> Draw(long userId, [FromBody] DrawRequest request)
    {
        using var lease = await _coordinator.TryAcquireAsync(
            userId,
            "Autopilot:Draw",
            AccountExecutionPriority.Manual,
            TimeSpan.FromSeconds(5),
            HttpContext.RequestAborted);
        if (lease == null)
        {
            var running = _coordinator.GetCurrentOperation(userId)?.Operation;
            return Conflict(new { code = "busy", running, message = $"Account is busy running {running ?? "another task"}" });
        }

        var ctx = await _accounts.GetOrCreateAsync(userId);
        await _advisor.DrawAsync(userId, ctx.NetworkManager, request.ButtonId, request.Name);
        return Ok();
    }

    public class ApplyTeamPlanRequest
    {
        public DeckUseContentType DeckUseContentType { get; set; }
        public bool ApplyTeam { get; set; } = true;
        public bool ApplyEquipment { get; set; } = true;
        public bool ApplySpheres { get; set; } = true;
    }

    public record ApplyTeamPlanResult(bool Success, List<string> Applied, List<string> Errors);

    /// <summary>只读智能配队规划: 5 人队 + 零消耗换装/符石调整 + 强化建议 + 战力估算</summary>
    [HttpGet("{userId}/team-plan")]
    public async Task<ActionResult<TeamPlan>> GetTeamPlan(long userId, [FromQuery] DeckUseContentType deckUseContentType = DeckUseContentType.None)
    {
        var ctx = await _accounts.GetOrCreateAsync(userId);
        var data = ctx.NetworkManager.UserSyncData;
        if (data?.UserStatusDtoInfo == null) return NotFound("not logged in");
        return _planner.BuildPlan(data, deckUseContentType);
    }

    /// <summary>应用规划中零消耗的部分: 保存队伍、换装、镶嵌符石 (不消耗任何材料)</summary>
    [HttpPost("{userId}/team-plan/apply")]
    public async Task<ActionResult<ApplyTeamPlanResult>> ApplyTeamPlan(long userId, [FromBody] ApplyTeamPlanRequest request)
    {
        using var lease = await _coordinator.TryAcquireAsync(
            userId,
            "Autopilot:ApplyTeamPlan",
            AccountExecutionPriority.Manual,
            TimeSpan.FromSeconds(5),
            HttpContext.RequestAborted);
        if (lease == null)
        {
            var running = _coordinator.GetCurrentOperation(userId)?.Operation;
            return Conflict(new { code = "busy", running, message = $"Account is busy running {running ?? "another task"}" });
        }

        var ctx = await _accounts.GetOrCreateAsync(userId);
        var nm = ctx.NetworkManager;
        var data = nm.UserSyncData;
        if (data?.UserStatusDtoInfo == null) return NotFound("not logged in");

        var plan = _planner.BuildPlan(data, request.DeckUseContentType);
        if (plan.Team.Count == 0) return BadRequest("no available team");

        var applied = new List<string>();
        var errors = new List<string>();

        if (request.ApplyTeam)
        {
            try
            {
                var existing = data.UserDeckDtoInfos?.FirstOrDefault(d => d.DeckUseContentType == request.DeckUseContentType);
                var useFriendBattleLock = request.DeckUseContentType switch
                {
                    DeckUseContentType.FriendBattleOffense => data.UserFriendBattleOptionDtoInfo?.IsUsedLockEquipmentInOffenseParty ?? false,
                    DeckUseContentType.FriendBattleDefense => data.UserFriendBattleOptionDtoInfo?.IsUsedLockEquipmentInDefenseParty ?? false,
                    _ => false
                };
                await nm.SendRequest<SaveUsedDeckRequest, SaveUsedDeckResponse>(new SaveUsedDeckRequest
                {
                    DeckUseContentType = request.DeckUseContentType,
                    DeckNo = existing?.DeckNo ?? 1,
                    UserCharacterGuids = plan.Team.Select(t => t.Guid).ToList(),
                    UseLockEquipmentInFriendBattle = useFriendBattleLock
                });
                applied.Add($"team:{request.DeckUseContentType}");
            }
            catch (Exception e)
            {
                errors.Add($"team: {e.Message}");
            }
        }

        if (request.ApplyEquipment)
        {
            foreach (var group in plan.EquipmentChanges.Where(c => !string.IsNullOrEmpty(c.CharacterGuid)).GroupBy(c => c.CharacterGuid))
            {
                try
                {
                    var changeInfos = group.Select(c => new EquipmentChangeInfo
                    {
                        EquipmentGuid = c.NewEquipmentGuid,
                        EquipmentId = c.NewEquipmentId,
                        EquipmentSlotType = c.SlotType,
                        IsInherit = c.IsInherit,
                        EquipmentInheritanceTypeList = null
                    }).ToList();
                    await nm.SendRequest<ChangeEquipmentRequest, ChangeEquipmentResponse>(new ChangeEquipmentRequest
                    {
                        UserCharacterGuid = group.Key,
                        EquipmentChangeInfos = changeInfos,
                        IsBulk = false,
                        Code = 0
                    });
                    applied.Add($"equipment:{group.Key}:{changeInfos.Count}");
                }
                catch (Exception e)
                {
                    errors.Add($"equipment {group.Key}: {e.Message}");
                }
            }
        }

        if (request.ApplySpheres)
        {
            foreach (var sphereChange in plan.SphereChanges)
            {
                try
                {
                    await nm.SendRequest<ChangeSphereRequest, ChangeSphereResponse>(new ChangeSphereRequest
                    {
                        SphereChangeInfos = new List<SphereChangeInfo>
                        {
                            new()
                            {
                                EquipmentGuid = sphereChange.EquipmentGuid,
                                SphereId1 = sphereChange.SphereId1,
                                SphereId2 = sphereChange.SphereId2,
                                SphereId3 = sphereChange.SphereId3,
                                SphereId4 = sphereChange.SphereId4
                            }
                        },
                        IsFromSphereEquipmentListView = false
                    });
                    applied.Add($"sphere:{sphereChange.EquipmentGuid}:{sphereChange.AddedSpheres.Count}");
                }
                catch (Exception e)
                {
                    errors.Add($"sphere {sphereChange.EquipmentGuid}: {e.Message}");
                }
            }
        }

        if (applied.Count > 0 || errors.Count > 0)
            await _tracker.TrackAsync(userId, GrowthKind.Team,
                $"Team plan → {request.DeckUseContentType}: applied {applied.Count}, errors {errors.Count}");
        return new ApplyTeamPlanResult(errors.Count == 0 || applied.Count > 0, applied, errors);
    }
}
