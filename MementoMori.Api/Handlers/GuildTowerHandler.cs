using MementoMori.Api.Extensions;
using MementoMori.Api.Infrastructure;
using MementoMori.Api.Services;
using MementoMori.Api.Utils;
using MementoMori.Ortega.Share;
using MementoMori.Ortega.Share.Data.ApiInterface.Guild;
using MementoMori.Ortega.Share.Data.ApiInterface.GuildTower;
using MementoMori.Ortega.Share.Enums;

namespace MementoMori.Api.Handlers;

/// <summary>
/// 公会塔自动战斗处理器
/// </summary>
[RegisterTransient]
[AutoConstructor]
public partial class GuildTowerHandler : IGameActionHandler
{
    private readonly ILogger<GuildTowerHandler> _logger;
    private readonly JobLogger _jobLogger;
    private readonly PlayerSettingService _playerSettingService;

    public string ActionName => Text.T("ActionGuildTower");

    public async Task ExecuteAsync(AccountContext context)
    {
        var userId = context.AccountInfo.UserId;
        var nm = context.NetworkManager;
        var timeManager = context.TimeManager;

        await _jobLogger.LogAsync(userId, Text.T("GuildTowerChecking"));

        try
        {
            var guildTowerSettings = await _playerSettingService.GetGuildTowerSettingsAsync(userId);

            var guildTowerEventMb = Masters.GuildTowerEventTable.GetByInTime(timeManager.IsInTime);
            if (guildTowerEventMb == null)
            {
                await _jobLogger.LogAsync(userId, Text.T("GuildTowerNoEvent"));
                return;
            }

            // 获取公会ID
            var guildId = await nm.SendRequest<GetGuildIdRequest, GetGuildIdResponse>(new GetGuildIdRequest());
            if (guildId.GuildId == 0)
            {
                await _jobLogger.LogAsync(userId, Text.T("GuildTowerNotJoined"));
                return;
            }

            var guildTowerInfo = await nm.SendRequest<GetGuildTowerInfoRequest, GetGuildTowerInfoResponse>(
                new GetGuildTowerInfoRequest());

            // 自动报名
            if (!guildTowerInfo.IsAlreadyEntryToday)
            {
                if (!ActionExecutor.IsManualSingleAction && !guildTowerSettings.AutoEntry)
                {
                    await _jobLogger.LogAsync(userId, Text.T("GuildTowerAutoEntryDisabled"));
                    return;
                }

                // 按战斗力排序选择前20个角色
                var guids = nm.UserSyncData.UserCharacterDtoInfos
                    .Select(d => new { Dto = d, Power = BattlePowerCalculatorUtil.GetUserCharacterBattlePower(nm, d) })
                    .OrderByDescending(d => d.Power)
                    .Take(20)
                    .Select(d => d.Dto.Guid)
                    .ToList();

                await nm.SendRequest<EntryCharacterRequest, EntryCharacterResponse>(
                    new EntryCharacterRequest
                    {
                        CharacterGuidList = guids,
                        GuildTowerEntryType = GuildTowerEntryType.Entry,
                        IsContinueEntry = false
                    });

                await _jobLogger.LogAsync(userId, Text.T("GuildTowerEntered"));
                guildTowerInfo = await nm.SendRequest<GetGuildTowerInfoRequest, GetGuildTowerInfoResponse>(
                    new GetGuildTowerInfoRequest());
            }

            // 自动挑战
            if (guildTowerSettings.AutoChallenge)
            {
                var winCount = 0;
                while (guildTowerInfo.TodayWinCount < 3)
                {
                    var nextFloor = Masters.GuildTowerFloorTable.GetById(guildTowerInfo.CurrentFloorMBId);
                    if (nextFloor == null) break;

                    // 获取最少使用的职业
                    var entryCharactersWithInfo = guildTowerInfo.GuildTowerEntryCharacterList
                        .Select(d => new
                        {
                            EntryChar = d,
                            CharInfo = nm.UserSyncData.GetUserCharacterInfoByUserCharacterGuid(d.CharacterGuid)
                        })
                        .Where(d => d.CharInfo != null)
                        .ToList();

                    var jobFlag = entryCharactersWithInfo
                        .GroupBy(d => Masters.CharacterTable.GetById(d.CharInfo.CharacterId).JobFlags)
                        .OrderBy(d => d
                            .Select(x => new { x.EntryChar, Power = BattlePowerCalculatorUtil.GetUserCharacterBattlePower(nm, x.CharInfo) })
                            .OrderByDescending(x => x.Power)
                            .Take(5)
                            .Sum(x => x.EntryChar.TodayUseCount))
                        .FirstOrDefault()?.Key ?? JobFlags.Warrior;

                    var guids = entryCharactersWithInfo
                        .Where(d => Masters.CharacterTable.GetById(d.CharInfo.CharacterId).JobFlags == jobFlag)
                        .Select(d => new { d.CharInfo, Power = BattlePowerCalculatorUtil.GetUserCharacterBattlePower(nm, d.CharInfo) })
                        .OrderByDescending(d => d.Power)
                        .Take(5)
                        .Select(d => d.CharInfo.Guid)
                        .ToList();

                    if (guids.Count == 0) break;

                    // 从最高难度开始尝试
                    var isWin = false;
                    for (var i = nextFloor.SelectableDifficultyList.Count - 1; i >= 0 && !isWin; i--)
                    {
                        var retryCount = Math.Max(1, guildTowerSettings.AutoChallengeRetryCount);
                        retryCount = Math.Min(retryCount, 10); // 限制最大重试次数

                        for (var j = 0; j < retryCount; j++)
                        {
                            try
                            {
                                var battleResponse = await nm.SendRequest<BattleRequest, BattleResponse>(
                                    new BattleRequest
                                    {
                                        CharacterGuidList = guids,
                                        Difficulty = nextFloor.SelectableDifficultyList[i],
                                        GuildTowerFloor = nextFloor.FloorCount
                                    });

                                if (battleResponse.BattleResult.SimulationResult.BattleEndInfo.IsWinAttacker())
                                {
                                    isWin = true;
                                    winCount++;
                                    break;
                                }
                            }
                            catch (NetworkManager.ApiErrorException ex) when (ex.ErrorCode == ErrorCode.GuildTowerAlreadyClearFloor)
                            {
                                isWin = true;
                                break;
                            }
                            catch (NetworkManager.ApiErrorException ex) when (ex.ErrorCode is ErrorCode.CommonNoSession or ErrorCode.CommonLoggedInAnotherDevice)
                            {
                                throw;
                            }
                            catch
                            {
                                // 继续尝试
                            }
                        }
                    }

                    if (!isWin)
                    {
                        _logger.LogInformation("Guild tower challenge stopped for user {UserId}: unable to clear floor {Floor} on any difficulty", userId, nextFloor.FloorCount);
                        break;
                    }

                    guildTowerInfo = await nm.SendRequest<GetGuildTowerInfoRequest, GetGuildTowerInfoResponse>(
                        new GetGuildTowerInfoRequest());
                }

                await _jobLogger.LogAsync(userId, Text.T("GuildTowerChallengeDone", winCount));
            }

            // 职业强化
            if (guildTowerSettings.AutoReinforcement && guildTowerInfo.ReinforcementJobDataList != null && guildTowerInfo.ReinforcementJobDataList.Count > 0)
            {
                var getReinforcementJobDataResponse = await nm.SendRequest<GetReinforcementJobDataRequest, GetReinforcementJobDataResponse>(
                    new GetReinforcementJobDataRequest
                    {
                        JobLevelMap = guildTowerInfo.ReinforcementJobDataList.ToDictionary(d => d.JobFlags, d => d.Level)
                    });

                foreach (var guildTowerReinforcementJobData in getReinforcementJobDataResponse.ReinforcementJobDataList ?? new())
                {
                    var reinforcementJobData = guildTowerReinforcementJobData;
                    var reinforceLoops = 0;
                    const int maxReinforceLoops = 100;
                    while (reinforcementJobData != null && reinforceLoops++ < maxReinforceLoops)
                    {
                        var levelMb = Masters.GuildTowerReinforcementJobLevelTable.GetByEventNoJobFlagsLevel(
                            guildTowerEventMb.EventNo, reinforcementJobData.JobFlags, reinforcementJobData.Level);
                        if (levelMb?.RequiredMaterialList == null || levelMb.RequiredMaterialList.Count == 0) break;

                        var userItem = levelMb.RequiredMaterialList.OrderByDescending(d => d.ItemCount).First();
                        var count = nm.UserSyncData.GetUserItemCount(userItem.ItemType, userItem.ItemId);
                        if (count <= 0) break;

                        var consumedMaterialCount = reinforcementJobData.GetConsumedMaterialCount(userItem.ItemType, userItem.ItemId);
                        var toConsumeCount = Math.Min(userItem.ItemCount - consumedMaterialCount, count);
                        if (toConsumeCount <= 0) break;

                        var prevLevel = reinforcementJobData.Level;
                        var reinforceJobResponse = await nm.SendRequest<ReinforceJobRequest, ReinforceJobResponse>(
                            new ReinforceJobRequest
                            {
                                JobFlags = reinforcementJobData.JobFlags,
                                Level = reinforcementJobData.Level,
                                MaterialItemList = new List<MementoMori.Ortega.Share.Data.Item.UserItem>
                                {
                                    new() { ItemType = userItem.ItemType, ItemId = userItem.ItemId, ItemCount = toConsumeCount }
                                }
                            });
                        reinforcementJobData = reinforceJobResponse.ReinforcementJobData;
                        if (reinforcementJobData != null &&
                            reinforcementJobData.Level == prevLevel &&
                            reinforcementJobData.GetConsumedMaterialCount(userItem.ItemType, userItem.ItemId) == consumedMaterialCount)
                        {
                            break;
                        }
                    }
                }
            }

            // 领取层奖励
            if (guildTowerSettings.AutoReceiveReward)
            {
                guildTowerInfo = await nm.SendRequest<GetGuildTowerInfoRequest, GetGuildTowerInfoResponse>(
                    new GetGuildTowerInfoRequest());

                var notRewardedIds = Masters.GuildTowerFloorTable.GetListByEventId(guildTowerEventMb.EventNo)
                    .Where(d =>
                        d.Id < guildTowerInfo.CurrentFloorMBId &&
                        d.FloorRewardList != null &&
                        d.FloorRewardList.Count > 0 &&
                        !nm.UserSyncData.ReceivedGuildTowerFloorRewardIdList.Contains(d.Id))
                    .Select(d => d.Id)
                    .ToList();

                if (notRewardedIds.Count > 0)
                {
                    await nm.SendRequest<ReceiveFloorRewardRequest, ReceiveFloorRewardResponse>(
                        new ReceiveFloorRewardRequest { FloorRewardMBIdList = notRewardedIds });
                    await _jobLogger.LogAsync(userId, Text.T("GuildTowerFloorRewardsClaimed", notRewardedIds.Count));
                }
            }

            await _jobLogger.LogAsync(userId, Text.T("GuildTowerDone"));
        }
        catch (NetworkManager.ApiErrorException ex) when (ex.ErrorCode is ErrorCode.CommonNoSession or ErrorCode.CommonLoggedInAnotherDevice)
        {
            throw;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "公会塔处理失败 for user {UserId}", userId);
        }
    }
}
