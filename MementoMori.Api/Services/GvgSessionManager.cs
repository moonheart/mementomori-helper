using System.Collections.Concurrent;
using Grpc.Net.Client;
using MementoMori.Api.Infrastructure;
using MementoMori.Ortega.Common.Enums;
using MementoMori.Ortega.Network.MagicOnion.Client;
using MementoMori.Ortega.Network.MagicOnion.Interface;
using MementoMori.Ortega.Share;
using MementoMori.Ortega.Share.Data.Gvg;
using MementoMori.Ortega.Share.Enums;
using MementoMori.Ortega.Share.MagicOnionShare.Response;

namespace MementoMori.Api.Services;

public record GvgMapSnapshotResult(
    string Type,
    int MatchingNumber,
    List<CastleInfo> CastleInfos,
    int ActivePlayerCount,
    List<CastleMemoInfo> CastleMemoInfos);

public record GvgCastlePartiesResult(
    long CastleId,
    int MatchingNumber,
    List<PartyInfoSlim> AttackerParties,
    List<PartyInfoSlim> ReceiverParties);

/// <summary>
/// 按 userId 复用 MagicOnion GvG 会话，空闲超时自动关闭连接，避免每次地图/侦察请求都重新建连鉴权。
/// </summary>
[RegisterSingleton]
[AutoConstructor]
public partial class GvgSessionManager : IAsyncDisposable
{
    private static readonly TimeSpan IdleTimeout = TimeSpan.FromMinutes(2);
    private static readonly TimeSpan KeepAliveInterval = TimeSpan.FromSeconds(15);

    private readonly ConcurrentDictionary<long, UserGvgSession> _sessions = new();
    private readonly ILogger<GvgSessionManager> _logger;

    public async Task<GvgMapSnapshotResult> GetMapSnapshotAsync(
        long userId,
        NetworkManager nm,
        bool isGlobal,
        int matchingNumber,
        CancellationToken ct)
    {
        var session = _sessions.GetOrAdd(userId, _ => new UserGvgSession(userId, _logger));
        var battleType = isGlobal ? BattleType.GrandBattle : BattleType.GuildBattle;
        var targetMatching = isGlobal ? matchingNumber : 0;

        await session.Lock.WaitAsync(ct);
        try
        {
            await session.EnsureConnectedAsync(nm, battleType, ct);

            // 如果之前打开的是另一张地图，先关闭
            if (session.IsMapOpen && (session.OpenBattleType != battleType || session.OpenMatchingNumber != targetMatching))
            {
                session.CloseCurrentMapSafe();
            }

            var mapResp = await session.OpenMapAndWaitAsync(battleType, targetMatching, ct);
            if (!isGlobal && session.LastMemoResponse == null)
            {
                await session.WaitForMemoBriefAsync(TimeSpan.FromMilliseconds(300), ct);
            }

            session.Touch();
            return new GvgMapSnapshotResult(
                isGlobal ? "global" : "local",
                mapResp.MatchingNumber,
                mapResp.CastleInfos ?? new List<CastleInfo>(),
                mapResp.ActivePlayerInfoList?.Count ?? 0,
                session.LastMemoResponse?.CastleMemoInfos ?? new List<CastleMemoInfo>());
        }
        finally
        {
            session.Lock.Release();
        }
    }

    public async Task<GvgCastlePartiesResult> GetCastlePartiesAsync(
        long userId,
        NetworkManager nm,
        bool isGlobal,
        long castleId,
        int matchingNumber,
        CancellationToken ct)
    {
        var session = _sessions.GetOrAdd(userId, _ => new UserGvgSession(userId, _logger));
        var battleType = isGlobal ? BattleType.GrandBattle : BattleType.GuildBattle;
        var targetMatching = isGlobal ? matchingNumber : 0;

        await session.Lock.WaitAsync(ct);
        try
        {
            await session.EnsureConnectedAsync(nm, battleType, ct);

            // 已在同一张地图上时直接复用，不再重复 OpenMap
            if (!session.IsMapOpen || session.OpenBattleType != battleType || session.OpenMatchingNumber != targetMatching)
            {
                if (session.IsMapOpen) session.CloseCurrentMapSafe();
                await session.OpenMapAndWaitAsync(battleType, targetMatching, ct);
            }

            var partyResp = await session.OpenPartyDialogAndWaitAsync(battleType, castleId, ct);
            session.Touch();

            return new GvgCastlePartiesResult(
                castleId,
                partyResp.MatchingNumber,
                partyResp.AttackerParties ?? new List<PartyInfoSlim>(),
                partyResp.ReceiverParties ?? new List<PartyInfoSlim>());
        }
        finally
        {
            session.Lock.Release();
        }
    }

    public async ValueTask DisposeAsync()
    {
        foreach (var kv in _sessions)
        {
            await kv.Value.DisposeAsync();
        }
        _sessions.Clear();
    }

    private sealed class UserGvgSession : IMagicOnionGvgReceiver, IMagicOnionErrorReceiver, IAsyncDisposable
    {
        private readonly long _userId;
        private readonly ILogger _logger;
        private OrtegaMagicOnionClient? _client;
        private GrpcChannel? _channel;
        private string? _authToken;
        private BattleType _receiverBattleType;
        private CancellationTokenSource? _backgroundCts;
        private DateTime _lastUsedUtc = DateTime.UtcNow;

        private TaskCompletionSource<OnUpdateMapResponse>? _mapTcs;
        private TaskCompletionSource<OnUpdateCastleMemoResponse>? _memoTcs;
        private TaskCompletionSource<OnUpdateCastlePartyResponse>? _partyTcs;

        public SemaphoreSlim Lock { get; } = new(1, 1);
        public bool IsMapOpen { get; private set; }
        public BattleType OpenBattleType { get; private set; }
        public int OpenMatchingNumber { get; private set; }
        public OnUpdateCastleMemoResponse? LastMemoResponse { get; private set; }
        public string? LastError { get; private set; }

        public UserGvgSession(long userId, ILogger logger)
        {
            _userId = userId;
            _logger = logger;
        }

        public void Touch() => _lastUsedUtc = DateTime.UtcNow;

        public async Task EnsureConnectedAsync(NetworkManager nm, BattleType battleType, CancellationToken ct)
        {
            var channel = nm.GrpcChannel;
            var token = nm.AuthTokenOfMagicOnion;
            if (channel == null || string.IsNullOrEmpty(token))
            {
                throw new InvalidOperationException("MagicOnion channel is not ready, please login first.");
            }

            var needsReconnect =
                _client == null ||
                _client.GetState() != HubClientState.Ready ||
                !ReferenceEquals(_channel, channel) ||
                !string.Equals(_authToken, token, StringComparison.Ordinal);

            if (needsReconnect)
            {
                await DisposeClientAsync();

                _channel = channel;
                _authToken = token;
                _receiverBattleType = battleType;
                _client = new OrtegaMagicOnionClient(channel, nm.PlayerId, token, null);
                _client.SetupGvg(this, this, battleType);
                await _client.Connect();

                using var connectCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
                connectCts.CancelAfter(TimeSpan.FromSeconds(10));
                while (_client.GetState() != HubClientState.Ready && !connectCts.IsCancellationRequested)
                {
                    await Task.Delay(200, connectCts.Token);
                }

                if (_client.GetState() != HubClientState.Ready)
                {
                    await DisposeClientAsync();
                    throw new TimeoutException("Failed to connect to MagicOnion server.");
                }

                StartBackgroundMaintenance();
                _logger.LogInformation("GvG MagicOnion session connected for user {UserId}", _userId);
            }
            else if (_receiverBattleType != battleType && _client != null)
            {
                _client.ClearGvgReceiver();
                _receiverBattleType = battleType;
                _client.SetupGvg(this, this, battleType);
            }

            LastError = null;
            Touch();
        }

        public async Task<OnUpdateMapResponse> OpenMapAndWaitAsync(BattleType battleType, int matchingNumber, CancellationToken ct)
        {
            if (_client == null) throw new InvalidOperationException("MagicOnion client not initialized.");

            LastMemoResponse = null;
            var tcs = new TaskCompletionSource<OnUpdateMapResponse>(TaskCreationOptions.RunContinuationsAsynchronously);
            _memoTcs = new TaskCompletionSource<OnUpdateCastleMemoResponse>(TaskCreationOptions.RunContinuationsAsynchronously);
            _mapTcs = tcs;

            _client.SendGvgOpenMap(battleType, matchingNumber);
            IsMapOpen = true;
            OpenBattleType = battleType;
            OpenMatchingNumber = matchingNumber;

            using var waitCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            waitCts.CancelAfter(TimeSpan.FromSeconds(8));
            await using var reg = waitCts.Token.Register(() => tcs.TrySetCanceled(waitCts.Token));
            try
            {
                return await tcs.Task;
            }
            catch (OperationCanceledException)
            {
                if (LastError != null) throw new InvalidOperationException(LastError);
                throw new TimeoutException("Timed out waiting for GvG map update.");
            }
            finally
            {
                _mapTcs = null;
            }
        }

        public async Task WaitForMemoBriefAsync(TimeSpan timeout, CancellationToken ct)
        {
            var memoTask = _memoTcs?.Task;
            if (memoTask == null) return;
            await Task.WhenAny(memoTask, Task.Delay(timeout, ct));
        }

        public async Task<OnUpdateCastlePartyResponse> OpenPartyDialogAndWaitAsync(BattleType battleType, long castleId, CancellationToken ct)
        {
            if (_client == null) throw new InvalidOperationException("MagicOnion client not initialized.");

            var tcs = new TaskCompletionSource<OnUpdateCastlePartyResponse>(TaskCreationOptions.RunContinuationsAsynchronously);
            _partyTcs = tcs;

            _client.SendGvgOpenPartyDeployDialog(battleType, castleId);

            using var waitCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            waitCts.CancelAfter(TimeSpan.FromSeconds(8));
            await using var reg = waitCts.Token.Register(() => tcs.TrySetCanceled(waitCts.Token));
            try
            {
                return await tcs.Task;
            }
            catch (OperationCanceledException)
            {
                if (LastError != null) throw new InvalidOperationException(LastError);
                throw new TimeoutException("Timed out waiting for castle parties.");
            }
            finally
            {
                _partyTcs = null;
                try { _client?.SendGvgCloseCastleDialog(battleType, GvgDialogType.Deploy); } catch { }
            }
        }

        public void CloseCurrentMapSafe()
        {
            if (!IsMapOpen || _client == null) return;
            try { _client.SendGvgCloseMap(OpenBattleType); } catch { }
            IsMapOpen = false;
            LastMemoResponse = null;
        }

        private void StartBackgroundMaintenance()
        {
            _backgroundCts?.Cancel();
            var cts = new CancellationTokenSource();
            _backgroundCts = cts;
            _ = Task.Run(async () =>
            {
                try
                {
                    while (!cts.Token.IsCancellationRequested)
                    {
                        await Task.Delay(KeepAliveInterval, cts.Token);
                        if (DateTime.UtcNow - _lastUsedUtc >= IdleTimeout)
                        {
                            if (await Lock.WaitAsync(0, cts.Token))
                            {
                                try
                                {
                                    if (DateTime.UtcNow - _lastUsedUtc >= IdleTimeout)
                                    {
                                        _logger.LogInformation("Closing idle GvG MagicOnion session for user {UserId}", _userId);
                                        await DisposeClientAsync();
                                        return;
                                    }
                                }
                                finally
                                {
                                    Lock.Release();
                                }
                            }
                        }
                        else if (_client?.GetState() == HubClientState.Ready)
                        {
                            _client.SendKeepAliveAsync();
                        }
                    }
                }
                catch (OperationCanceledException) { }
                catch (Exception ex)
                {
                    _logger.LogDebug(ex, "GvG MagicOnion keepalive stopped for user {UserId}", _userId);
                }
            }, cts.Token);
        }

        private async Task DisposeClientAsync()
        {
            _backgroundCts?.Cancel();
            _backgroundCts = null;

            if (_client != null)
            {
                CloseCurrentMapSafe();
                try { _client.ClearGvgReceiver(); } catch { }
                try { await _client.DisposeAsync(); } catch { }
                _client = null;
            }
            _channel = null;
            _authToken = null;
            IsMapOpen = false;
        }

        public async ValueTask DisposeAsync()
        {
            await Lock.WaitAsync();
            try
            {
                await DisposeClientAsync();
            }
            finally
            {
                Lock.Release();
                Lock.Dispose();
            }
        }

        public void OnAuthenticateSuccess() { }
        public void OnEndCastleBattle(OnEndCastleBattleResponse response) { }
        public void OnOpenBattleDialog(OnOpenBattleDialogResponse response) { }

        public void OnUpdateCastleParty(OnUpdateCastlePartyResponse response)
        {
            _partyTcs?.TrySetResult(response);
        }

        public void OnUpdateMap(OnUpdateMapResponse response)
        {
            _mapTcs?.TrySetResult(response);
        }

        public void OnUpdateDeployCharacter(OnUpdateDeployCharacterResponse response) { }
        public void OnAddOnlyReceiverParty(OnAddOnlyReceiverPartyResponse response) { }

        public void OnUpdateCastleMemo(OnUpdateCastleMemoResponse response)
        {
            LastMemoResponse = response;
            _memoTcs?.TrySetResult(response);
        }

        public void OnError(ErrorCode errorCode)
        {
            LastError = Masters.TextResourceTable.GetErrorCodeMessage(errorCode);
            _mapTcs?.TrySetCanceled();
            _partyTcs?.TrySetCanceled();
        }
    }
}
