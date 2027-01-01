using MementoMori.Api.Extensions;
using MementoMori.Api.Infrastructure;
using MementoMori.Api.Models;
using MementoMori.Api.Services;
using MementoMori.Api.Utils;
using MementoMori.Ortega.Common.Enums;
using MementoMori.Ortega.Share.Data.ApiInterface.Battle;
using MementoMori.Ortega.Share.Data.ApiInterface.Character;
using MementoMori.Ortega.Share.Data.Character;
using MementoMori.Ortega.Share.Enums;
using MementoMori.Ortega.Share.Extensions;
using MementoMori.Ortega.Share;
using MementoMori.Ortega.Share.Data.Battle;

namespace MementoMori.Api.Handlers;

/// <summary>
/// 竞技场 (Arena) 自动战斗处理器
/// </summary>
[RegisterTransient]
[AutoConstructor]
public partial class ArenaPvpHandler : IGameActionHandler
{
    private readonly ILogger<ArenaPvpHandler> _logger;
    private readonly JobLogger _jobLogger;
    private readonly IServiceProvider _serviceProvider;

    public string ActionName => Text.T("ActionArenaPvp");

    public async Task ExecuteAsync(AccountContext context)
    {
        var userId = context.AccountInfo.UserId;
        var nm = context.NetworkManager;

        // 获取配置
        using var scope = _serviceProvider.CreateScope();
        var settingService = scope.ServiceProvider.GetRequiredService<PlayerSettingService>();
        var battleLogService = scope.ServiceProvider.GetRequiredService<BattleLogService>();
        var battleLeague = Autopilot.AutopilotExecutionContext.Overrides?.ArenaPvp
                           ?? await settingService.GetBattleLeagueSettingsAsync(userId);
        var characterDetailInfoDict = new Dictionary<long, List<(string? guid, CharacterDetailInfo? details)>>();

        await _jobLogger.LogAsync(userId, Text.T("ArenaChecking"));

        int count = 10; // 限制单次任务最大对战次数
        while (count-- > 0)
        {
            try
            {
                // 1. 获取竞技场信息
                var pvpInfoResp = await nm.SendRequest<GetPvpInfoRequest, GetPvpInfoResponse>(new GetPvpInfoRequest());

                // 2. 检查次数
                if (nm.UserSyncData.UserBattlePvpDtoInfo.PvpTodayCount >= OrtegaConst.BattlePvp.MaxPvpBattleFreeCount)
                {
                    _logger.LogInformation("User {UserId} has no free arena challenge counts left.", userId);
                    await _jobLogger.LogAsync(userId, Text.T("ArenaFreeUsedUp"));
                    return;
                }

                // 3. 构建对手列表
                var rivals = new List<(long playerId, long defenseBattlePower, List<(long characterId, string? guid)> characters, long rank)>();
                foreach (var rival in pvpInfoResp.MatchingRivalList)
                {
                    rivals.Add((
                        rival.PlayerInfo.PlayerId, 
                        rival.DefenseBattlePower, 
                        rival.UserCharacterInfoList.Select(x => (x.CharacterId, x.Guid)).ToList(),
                        rival.CurrentRank
                    ));
                }

                // 4. 选择目标
                var target = await SelectTargetAsync(nm, battleLeague, rivals, characterDetailInfoDict);
                if (target.playerId == 0)
                {
                    _logger.LogInformation("No suitable arena target found for user {UserId}, retrying with fresh rivals.", userId);
                    await _jobLogger.LogAsync(userId, Text.T("ArenaNoRival"));
                    await Task.Delay(Random.Shared.Next(1000, 3000));
                    continue;
                }

                // 5. 开始战斗
                var startResp = await nm.SendRequest<PvpStartRequest, PvpStartResponse>(new PvpStartRequest
                {
                    RivalPlayerId = target.playerId,
                    RivalPlayerRank = target.rank
                });

                await battleLogService.TrySaveBattleLogAsync(userId, "battle/pvpStart", startResp);

                bool isWin = startResp.BattleResult.SimulationResult.BattleEndInfo.IsWinAttacker();
                string rivalName = startResp.RivalPlayerInfo?.PlayerName ?? "Unknown";
                
                await _jobLogger.LogAsync(userId, Text.T("ArenaBattleResult", rivalName, target.rank, (isWin ? Text.T("CommonVictory") : Text.T("CommonDefeat"))));
                
                // 延迟
                await Task.Delay(Random.Shared.Next(1000, 3000));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error in ArenaPvpHandler for user {UserId}", userId);
                await _jobLogger.LogAsync(userId, Text.T("ArenaBattleError", ex.Message), "Error");
                break;
            }
        }
    }

    private async Task<(long playerId, long rank)> SelectTargetAsync(
        NetworkManager nm,
        PvpOption option,
        List<(long playerId, long defenseBattlePower, List<(long characterId, string? guid)> characters, long rank)> rivals,
        Dictionary<long, List<(string? guid, CharacterDetailInfo? details)>> cache)
    {
        var filtered = rivals.Where(r => !option.ExcludePlayerIds.Contains(r.playerId)).ToList();

        // 角色过滤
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
                                    DeckType = DeckUseContentType.BattleLeagueDefense,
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

        if (filtered.Count == 0) return (0, 0);

        // 排序策略
        var selected = option.SelectStrategy switch
        {
            TargetSelectStrategy.LowestBattlePower => filtered.OrderBy(r => r.defenseBattlePower).First(),
            TargetSelectStrategy.HighestBattlePower => filtered.OrderByDescending(r => r.defenseBattlePower).First(),
            _ => filtered.OrderBy(_ => Guid.NewGuid()).First() // Random
        };

        return (selected.playerId, selected.rank);
    }
}
