using MementoMori.Api.Infrastructure;
using MementoMori.Api.Models;
using MementoMori.Api.Services;
using MementoMori.Api.Utils;
using MementoMori.Ortega.Share.Data.ApiInterface.Battle;
using MementoMori.Ortega.Share.Data.ApiInterface.Character;
using MementoMori.Ortega.Share.Data.Character;
using MementoMori.Ortega.Share.Enums;
using MementoMori.Ortega.Share.Extensions;
using MementoMori.Ortega.Share;
using MementoMori.Ortega.Common.Enums;
using MementoMori.Ortega.Share.Data.Battle;

namespace MementoMori.Api.Handlers;

/// <summary>
/// 传奇竞技场自动对战处理器
/// </summary>
[RegisterTransient]
[AutoConstructor]
public partial class LegendLeagueHandler : IGameActionHandler
{
    private readonly ILogger<LegendLeagueHandler> _logger;
    private readonly JobLogger _jobLogger;
    private readonly IServiceProvider _serviceProvider;

    public string ActionName => Text.T("ActionLegendLeague");

    public async Task ExecuteAsync(AccountContext context)
    {
        var userId = context.AccountInfo.UserId;
        var nm = context.NetworkManager;

        // 获取配置
        using var scope = _serviceProvider.CreateScope();
        var settingService = scope.ServiceProvider.GetRequiredService<PlayerSettingService>();
        var battleLogService = scope.ServiceProvider.GetRequiredService<BattleLogService>();
        var legendLeague = Autopilot.AutopilotExecutionContext.Overrides?.LegendLeague
                           ?? await settingService.GetLegendLeagueSettingsAsync(userId);

        await _jobLogger.LogAsync(userId, Text.T("LegendChecking"));

        var characterDetailInfoDict = new Dictionary<long, List<(string? guid, CharacterDetailInfo? details)>>();
        int count = 10; // 限制单次任务最多打10次，防止死循环

        while (count-- > 0)
        {
            try
            {
                // 1. 获取竞技场信息
                var leagueInfoResp = await nm.SendRequest<GetLegendLeagueInfoRequest, GetLegendLeagueInfoResponse>(new GetLegendLeagueInfoRequest());

                if (!leagueInfoResp.IsInTimeCanChallenge)
                {
                    _logger.LogInformation("Legend league is not open for user {UserId}.", userId);
                    await _jobLogger.LogAsync(userId, Text.T("LegendNotOpen"));
                    return;
                }

                // 2. 检查次数
                if (nm.UserSyncData.UserBattleLegendLeagueDtoInfo != null &&
                    nm.UserSyncData.UserBattleLegendLeagueDtoInfo.LegendLeagueTodayCount >= OrtegaConst.BattlePvp.MaxLegendLeagueBattleFreeCount)
                {
                    _logger.LogInformation("User {UserId} has no free challenge counts left.", userId);
                    await _jobLogger.LogAsync(userId, Text.T("LegendFreeUsedUp"));
                    return;
                }

                // 3. 构建对手列表
                var rivals = new List<(long playerId, long defenseBattlePower, List<(long characterId, string? guid)> characters)>();
                foreach (var rival in leagueInfoResp.MatchingRivalList)
                {
                    rivals.Add((
                        rival.PlayerInfo.PlayerId, 
                        rival.DefenseBattlePower, 
                        rival.UserCharacterDtoInfoList.Select(x => (x.CharacterId, x.Guid)).ToList()
                    ));
                }

                // 4. 选择目标
                var targetPlayerId = await SelectTargetAsync(nm, legendLeague, rivals, characterDetailInfoDict);
                if (targetPlayerId == 0)
                {
                    _logger.LogInformation("No suitable target found for user {UserId} in Legend League, retrying with fresh rivals.", userId);
                    await _jobLogger.LogAsync(userId, Text.T("LegendNoRival"));
                    await Task.Delay(Random.Shared.Next(1000, 3000));
                    continue;
                }

                // 5. 开始战斗
                var startResp = await nm.SendRequest<LegendLeagueStartRequest, LegendLeagueStartResponse>(
                    new LegendLeagueStartRequest { RivalPlayerId = targetPlayerId });

                await battleLogService.TrySaveBattleLogAsync(userId, "battle/legendLeagueStart", startResp);

                bool isWin = startResp.BattleResult.SimulationResult.BattleEndInfo.IsWinAttacker();
                string rivalName = startResp.RivalPlayerInfo?.PlayerName ?? "Unknown";
                
                await _jobLogger.LogAsync(userId, Text.T("LegendBattleResult", rivalName, (isWin ? Text.T("CommonVictory") : Text.T("CommonDefeat")), startResp.GetPoint));
                
                // 稍微延迟
                await Task.Delay(Random.Shared.Next(1000, 3000));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error in LegendLeagueHandler for user {UserId}", userId);
                await _jobLogger.LogAsync(userId, Text.T("ArenaBattleError", ex.Message), "Error");
                break;
            }
        }
    }

    private async Task<long> SelectTargetAsync(
        NetworkManager nm, 
        PvpOption option, 
        List<(long playerId, long defenseBattlePower, List<(long characterId, string? guid)> characters)> rivals,
        Dictionary<long, List<(string? guid, CharacterDetailInfo? details)>> cache)
    {
        var filtered = rivals.Where(r => !option.ExcludePlayerIds.Contains(r.playerId)).ToList();

        // 角色过滤逻辑
        if (option.CharacterFilters.Count > 0)
        {
            var toRemove = new HashSet<long>();
            foreach (var filter in option.CharacterFilters)
            {
                if (filter.FilterStrategy == CharacterFilterStrategy.Character)
                {
                    foreach (var rival in filtered)
                    {
                        if (rival.characters.Any(c => c.characterId == filter.CharacterId))
                        {
                            toRemove.Add(rival.playerId);
                        }
                    }
                }
                else if (filter.FilterStrategy == CharacterFilterStrategy.PropertyMoreThanSelf)
                {
                    var selfGuid = nm.UserSyncData.UserCharacterDtoInfos.FirstOrDefault(d => d.CharacterId == filter.CharacterId)?.Guid;
                    if (selfGuid == null) continue;
                    var lockType = nm.UserSyncData.ReleaseLockEquipmentCooldownTimeStampMap.ContainsKey(LockEquipmentDeckType.League)
                        ? LockEquipmentDeckType.League
                        : LockEquipmentDeckType.None;
                    var selfValue = BattlePowerCalculatorUtil.CalcCharacterBattleParameter(nm, selfGuid, lockType).Item2.GetParameter(filter.BattleParameterType);

                    foreach (var rival in filtered)
                    {
                        var rivalChar = rival.characters.FirstOrDefault(c => c.characterId == filter.CharacterId);
                        if (rivalChar.characterId == 0 || string.IsNullOrEmpty(rivalChar.guid)) continue;

                        if (!cache.TryGetValue(rival.playerId, out var details))
                        {
                            var validGuids = rival.characters.Select(x => x.guid).Where(g => !string.IsNullOrEmpty(g)).Cast<string>().ToList();
                            if (validGuids.Count == 0)
                            {
                                details = new();
                            }
                            else
                            {
                                var resp = await nm.SendRequest<GetDetailsInfoRequest, GetDetailsInfoResponse>(new GetDetailsInfoRequest
                                {
                                    DeckType = DeckUseContentType.LegendLeagueDefense,
                                    TargetPlayerId = rival.playerId,
                                    TargetUserCharacterGuids = validGuids
                                });
                                details = validGuids.Zip(resp.CharacterDetailInfos ?? new(), (g, d) => ((string?)g, (CharacterDetailInfo?)d)).ToList();
                            }
                            cache[rival.playerId] = details;
                        }

                        var rivalParam = details.FirstOrDefault(d => d.guid == rivalChar.guid).details?.BattleParameter;
                        if (rivalParam != null && rivalParam.GetParameter(filter.BattleParameterType) > selfValue)
                        {
                            toRemove.Add(rival.playerId);
                        }
                    }
                }
            }
            filtered.RemoveAll(r => toRemove.Contains(r.playerId));
        }

        if (filtered.Count == 0) return 0;

        // 根据策略排序
        return option.SelectStrategy switch
        {
            TargetSelectStrategy.LowestBattlePower => filtered.OrderBy(r => r.defenseBattlePower).First().playerId,
            TargetSelectStrategy.HighestBattlePower => filtered.OrderByDescending(r => r.defenseBattlePower).First().playerId,
            _ => filtered.OrderBy(_ => Guid.NewGuid()).First().playerId // Random
        };
    }
}
