using MementoMori.Api.Infrastructure;
using MementoMori.Ortega.Share.Data.ApiInterface.Battle;
using MementoMori.Ortega.Share.Data.ApiInterface.Quest;
using MementoMori.Ortega.Share.Data.ApiInterface.TowerBattle;
using MementoMori.Ortega.Share.Data.ApiInterface.User;

namespace MementoMori.Api.Services;

public enum ClimbEventKind
{
    SyncedUserData,
    SyncFailed,
    Win,
    Loss,
    Error,
    Cancelled,
    TargetReached,
    MaxStage,
    NotOpen,
    DailyLimit,
    NotEnoughAttempts,
    MaxErrors,
    NoData,
    DataNotFound
}

public sealed record ClimbEvent(
    ClimbEventKind Kind,
    long TargetId,
    int Total,
    int Wins,
    int Losses,
    int Errors,
    string? Error = null);

public sealed record ClimbQuestResult(
    long StartQuestId,
    long EndQuestId,
    int Total,
    int Wins,
    int ConsecutiveLosses,
    int Errors,
    bool Cancelled,
    bool SyncFailed);

public sealed record ClimbTowerResult(
    TowerType TowerType,
    long StartFloor,
    long EndFloor,
    int Total,
    int Wins,
    int Errors,
    bool Cancelled,
    bool NotOpen,
    bool SyncFailed);

public sealed class ClimbQuestOptions
{
    public long? TargetQuestId { get; init; }
    public int MaxFights { get; init; } = int.MaxValue;
    public int MaxLosses { get; init; } = int.MaxValue;
    public int MaxErrors { get; init; } = 5;
    public bool BreakOnError { get; init; } = true;
    public bool SyncUserDataAtStart { get; init; }
    public bool NextQuestBeforeFirstFight { get; init; }
    public bool SendMapInfoOnStart { get; init; } = true;
    public TimeSpan FightDelay { get; init; } = TimeSpan.Zero;
    public TimeSpan ErrorDelay { get; init; } = TimeSpan.Zero;
    /// <summary>可选: 按场次获取账号锁 (后台长时任务使用，避免阻塞定时任务和手动操作).</summary>
    public Func<CancellationToken, Task<IDisposable>>? AcquireFightLockAsync { get; init; }
    public Func<ClimbEvent, Task>? OnEvent { get; init; }
    public Func<long, BossResponse, Task>? OnWinAsync { get; init; }
}

public sealed class ClimbTowerOptions
{
    public long? TargetFloor { get; init; }
    public int MaxFights { get; init; } = int.MaxValue;
    public int MaxLosses { get; init; } = int.MaxValue;
    public int MaxErrors { get; init; } = 5;
    public int ElementTowerDailyLimit { get; init; } = 10;
    public bool BreakOnError { get; init; } = true;
    /// <summary>本地按星期判断元素塔是否开放; false 时直接尝试并依赖接口返回 NotOpen.</summary>
    public bool CheckTowerAvailable { get; init; }
    /// <summary>遇到挑战次数不足是否直接停止; false 时按普通错误处理.</summary>
    public bool StopOnNotEnoughAttempts { get; init; } = true;
    public bool SyncUserDataAtStart { get; init; }
    public TimeSpan FightDelay { get; init; } = TimeSpan.Zero;
    public TimeSpan ErrorDelay { get; init; } = TimeSpan.Zero;
    /// <summary>可选: 按场次获取账号锁 (后台长时任务使用，避免阻塞定时任务和手动操作).</summary>
    public Func<CancellationToken, Task<IDisposable>>? AcquireFightLockAsync { get; init; }
    public Func<ClimbEvent, Task>? OnEvent { get; init; }
}

/// <summary>
/// 推主线 / 爬塔的唯一执行实现.
/// Autopilot 步骤、战斗页/塔页的后台任务都调用这里, 不再各写一套请求循环.
/// 调用方负责策略参数、日志文案和成长记录.
/// </summary>
[RegisterSingleton]
[AutoConstructor]
public partial class ClimbService
{
    private readonly ILogger<ClimbService> _logger;
    private readonly BattleLogService _battleLog;

    public async Task<ClimbQuestResult> ClimbQuestAsync(AccountContext context, ClimbQuestOptions options, CancellationToken token = default)
    {
        var userId = context.AccountInfo.UserId;
        var nm = context.NetworkManager;
        var startQuest = nm.UserSyncData.UserBattleBossDtoInfo?.BossClearMaxQuestId ?? 0;
        int total = 0, wins = 0, losses = 0, errors = 0;
        var cancelled = false;
        var syncFailed = false;

        async Task Emit(ClimbEventKind kind, long targetId = 0, string? error = null)
        {
            if (options.OnEvent != null)
                await options.OnEvent(new ClimbEvent(kind, targetId, total, wins, losses, errors, error));
        }

        async Task<IDisposable?> AcquireStepLockAsync() =>
            options.AcquireFightLockAsync != null ? await options.AcquireFightLockAsync(token) : null;

        if (options.SyncUserDataAtStart || options.SendMapInfoOnStart || options.NextQuestBeforeFirstFight)
        {
            using var initLease = await AcquireStepLockAsync();
            if (options.SyncUserDataAtStart)
            {
                try
                {
                    await nm.SendRequest<GetUserDataRequest, GetUserDataResponse>(new GetUserDataRequest());
                    await Emit(ClimbEventKind.SyncedUserData);
                }
                catch (Exception ex)
                {
                    syncFailed = true;
                    await Emit(ClimbEventKind.SyncFailed, error: ex.Message);
                    return new ClimbQuestResult(startQuest, startQuest, 0, 0, 0, 0, false, true);
                }
            }

            if (options.SendMapInfoOnStart)
                await nm.SendRequest<MapInfoRequest, MapInfoResponse>(new MapInfoRequest {IsUpdateOtherPlayerInfo = true});

            if (options.NextQuestBeforeFirstFight)
            {
                try { await nm.SendRequest<NextQuestRequest, NextQuestResponse>(new NextQuestRequest()); }
                catch (NetworkManager.ApiErrorException ex) when (ex.ErrorCode == ErrorCode.BattleAutoNextQuestNotFound) { }
            }
        }

        while (!token.IsCancellationRequested && total < options.MaxFights && losses < options.MaxLosses)
        {
            var shouldStop = false;
            var hitApiError = false;
            var questId = 0L;
            try
            {
                using var fightLease = await AcquireStepLockAsync();
                questId = nm.UserSyncData.UserBattleBossDtoInfo?.BossClearMaxQuestId + 1 ?? 1;
                if (options.TargetQuestId.HasValue && questId > options.TargetQuestId.Value)
                {
                    await Emit(ClimbEventKind.TargetReached, questId);
                    break;
                }

                if (QuestTable.GetById(questId) == null)
                {
                    await Emit(ClimbEventKind.MaxStage, questId);
                    break;
                }

                await nm.SendRequest<GetQuestInfoRequest, GetQuestInfoResponse>(new GetQuestInfoRequest {TargetQuestId = questId});
                var resp = await nm.SendRequest<BossRequest, BossResponse>(new BossRequest {QuestId = questId});
                total++;
                var win = resp.BattleResult.SimulationResult.BattleEndInfo.IsWinAttacker();
                await _battleLog.TrySaveBattleLogAsync(userId, "battle/boss", resp);
                if (win)
                {
                    wins++;
                    losses = 0;
                    await Emit(ClimbEventKind.Win, questId);
                    if (options.OnWinAsync != null) await options.OnWinAsync(questId, resp);
                    if (options.TargetQuestId.HasValue && questId >= options.TargetQuestId.Value)
                    {
                        await Emit(ClimbEventKind.TargetReached, questId);
                        shouldStop = true;
                    }
                    else
                    {
                        await nm.SendRequest<MapInfoRequest, MapInfoResponse>(new MapInfoRequest {IsUpdateOtherPlayerInfo = true});
                        try
                        {
                            await nm.SendRequest<NextQuestRequest, NextQuestResponse>(new NextQuestRequest());
                        }
                        catch (NetworkManager.ApiErrorException ex) when (ex.ErrorCode == ErrorCode.BattleAutoNextQuestNotFound)
                        {
                            await Emit(ClimbEventKind.MaxStage, questId);
                            shouldStop = true;
                        }
                    }
                }
                else
                {
                    losses++;
                    await Emit(ClimbEventKind.Loss, questId);
                }
            }
            catch (OperationCanceledException)
            {
                cancelled = true;
                await Emit(ClimbEventKind.Cancelled, questId);
                break;
            }
            catch (Exception ex)
            {
                errors++;
                hitApiError = ex is NetworkManager.ApiErrorException;
                await Emit(ClimbEventKind.Error, questId, ex.Message);
                if (options.BreakOnError || errors > options.MaxErrors)
                {
                    if (!options.BreakOnError) await Emit(ClimbEventKind.MaxErrors, questId);
                    break;
                }
            }

            if (shouldStop) break;

            if (hitApiError && options.ErrorDelay > TimeSpan.Zero)
            {
                try { await Task.Delay(options.ErrorDelay, token); }
                catch (OperationCanceledException) { cancelled = true; break; }
            }

            if (options.FightDelay > TimeSpan.Zero)
            {
                try { await Task.Delay(options.FightDelay, token); }
                catch (OperationCanceledException) { cancelled = true; break; }
            }
            else if (options.AcquireFightLockAsync != null)
            {
                await Task.Yield();
            }
        }

        var endQuest = nm.UserSyncData.UserBattleBossDtoInfo?.BossClearMaxQuestId ?? 0;
        return new ClimbQuestResult(startQuest, endQuest, total, wins, losses, errors, cancelled, syncFailed);
    }

    public async Task<ClimbTowerResult> ClimbTowerAsync(AccountContext context, TowerType towerType, ClimbTowerOptions options, CancellationToken token = default)
    {
        var userId = context.AccountInfo.UserId;
        var nm = context.NetworkManager;
        var startFloor = nm.UserSyncData.UserTowerBattleDtoInfos?.FirstOrDefault(t => t.TowerType == towerType)?.MaxTowerBattleId ?? 0;
        int total = 0, wins = 0, losses = 0, errors = 0;
        var cancelled = false;
        var syncFailed = false;
        var notOpen = false;

        async Task Emit(ClimbEventKind kind, long targetId = 0, string? error = null)
        {
            if (options.OnEvent != null)
                await options.OnEvent(new ClimbEvent(kind, targetId, total, wins, losses, errors, error));
        }

        async Task<IDisposable?> AcquireStepLockAsync() =>
            options.AcquireFightLockAsync != null ? await options.AcquireFightLockAsync(token) : null;

        if (options.SyncUserDataAtStart)
        {
            using var initLease = await AcquireStepLockAsync();
            try
            {
                await nm.SendRequest<GetUserDataRequest, GetUserDataResponse>(new GetUserDataRequest());
                await Emit(ClimbEventKind.SyncedUserData);
            }
            catch (Exception ex)
            {
                syncFailed = true;
                await Emit(ClimbEventKind.SyncFailed, error: ex.Message);
                return new ClimbTowerResult(towerType, startFloor, startFloor, 0, 0, 0, false, false, true);
            }
        }

        if (options.CheckTowerAvailable && towerType != TowerType.Infinite && !IsTowerAvailable(towerType, context))
        {
            notOpen = true;
            await Emit(ClimbEventKind.NotOpen);
            return new ClimbTowerResult(towerType, startFloor, startFloor, 0, 0, 0, false, true, false);
        }

        while (!token.IsCancellationRequested && total < options.MaxFights && losses < options.MaxLosses)
        {
            var targetId = 0L;
            var shouldStop = false;
            var hitApiError = false;
            try
            {
                using var fightLease = await AcquireStepLockAsync();
                var infos = nm.UserSyncData.UserTowerBattleDtoInfos;
                if (infos == null || infos.Count == 0)
                {
                    await Emit(ClimbEventKind.NoData);
                    break;
                }

                var tower = infos.FirstOrDefault(d => d.TowerType == towerType);
                if (tower == null)
                {
                    await Emit(ClimbEventKind.DataNotFound);
                    break;
                }

                if (towerType != TowerType.Infinite && tower.TodayClearNewFloorCount >= options.ElementTowerDailyLimit)
                {
                    await Emit(ClimbEventKind.DailyLimit, tower.TodayClearNewFloorCount);
                    break;
                }

                targetId = tower.MaxTowerBattleId + 1;
                if (options.TargetFloor.HasValue && targetId > options.TargetFloor.Value)
                {
                    await Emit(ClimbEventKind.TargetReached, targetId);
                    break;
                }

                var resp = await nm.SendRequest<StartRequest, StartResponse>(new StartRequest
                {
                    TargetTowerType = towerType,
                    TowerBattleQuestId = targetId
                });
                total++;
                var win = resp.BattleResult.SimulationResult.BattleEndInfo.IsWinAttacker();
                await _battleLog.TrySaveBattleLogAsync(userId, "towerBattle/start", resp);
                if (win)
                {
                    wins++;
                    losses = 0;
                    await Emit(ClimbEventKind.Win, targetId);
                    if (options.TargetFloor.HasValue && targetId >= options.TargetFloor.Value)
                    {
                        await Emit(ClimbEventKind.TargetReached, targetId);
                        shouldStop = true;
                    }
                }
                else
                {
                    losses++;
                    await Emit(ClimbEventKind.Loss, targetId);
                }
            }
            catch (OperationCanceledException)
            {
                cancelled = true;
                await Emit(ClimbEventKind.Cancelled, targetId);
                break;
            }
            catch (NetworkManager.ApiErrorException ex) when (ex.ErrorCode == ErrorCode.TowerBattleElementTowerNotOpen)
            {
                notOpen = true;
                await Emit(ClimbEventKind.NotOpen, targetId, ex.Message);
                break;
            }
            catch (NetworkManager.ApiErrorException ex) when (options.StopOnNotEnoughAttempts && ex.ErrorCode == ErrorCode.TowerBattleNotEnoughChallengeCount)
            {
                await Emit(ClimbEventKind.NotEnoughAttempts, targetId, ex.Message);
                break;
            }
            catch (Exception ex)
            {
                errors++;
                hitApiError = ex is NetworkManager.ApiErrorException;
                await Emit(ClimbEventKind.Error, targetId, ex.Message);
                if (options.BreakOnError || errors > options.MaxErrors)
                {
                    if (!options.BreakOnError) await Emit(ClimbEventKind.MaxErrors, targetId);
                    break;
                }
            }

            if (shouldStop) break;

            if (hitApiError && options.ErrorDelay > TimeSpan.Zero)
            {
                try { await Task.Delay(options.ErrorDelay, token); }
                catch (OperationCanceledException) { cancelled = true; break; }
            }

            if (options.FightDelay > TimeSpan.Zero)
            {
                try { await Task.Delay(options.FightDelay, token); }
                catch (OperationCanceledException) { cancelled = true; break; }
            }
            else if (options.AcquireFightLockAsync != null)
            {
                await Task.Yield();
            }
        }

        var endFloor = nm.UserSyncData.UserTowerBattleDtoInfos?.FirstOrDefault(t => t.TowerType == towerType)?.MaxTowerBattleId ?? startFloor;
        return new ClimbTowerResult(towerType, startFloor, endFloor, total, wins, errors, cancelled, notOpen, syncFailed);
    }

    /// <summary>检查元素塔今日是否开放 (后台手动指定塔时使用).</summary>
    public static bool IsTowerAvailable(TowerType towerType, AccountContext context)
    {
        var allReleaseEvents = LimitedEventTable.GetArray()
            .Where(d => d.LimitedEventType == LimitedEventType.ElementTowerAllRelease);
        if (allReleaseEvents.Any(e => context.TimeManager.IsInTime(e)))
            return true;

        var now = DateTimeOffset.UtcNow.ToOffset(context.TimeManager.DiffFromUtc) - TimeSpan.FromHours(4);
        return now.DayOfWeek switch
        {
            DayOfWeek.Sunday => true,
            DayOfWeek.Monday => towerType == TowerType.Blue,
            DayOfWeek.Tuesday => towerType == TowerType.Red,
            DayOfWeek.Wednesday => towerType == TowerType.Green,
            DayOfWeek.Thursday => towerType == TowerType.Yellow,
            DayOfWeek.Friday => towerType == TowerType.Blue || towerType == TowerType.Red,
            DayOfWeek.Saturday => towerType == TowerType.Yellow || towerType == TowerType.Green,
            _ => false
        };
    }
}
