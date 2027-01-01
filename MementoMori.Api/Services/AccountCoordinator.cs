using System.Collections.Concurrent;

namespace MementoMori.Api.Services;

/// <summary>
/// 账号操作优先级: 手动交互/网页代理 > 定时任务 > 后台长时刷图/爬塔.
/// </summary>
public enum AccountExecutionPriority
{
    Background = 0,
    Scheduled = 1,
    Manual = 2
}

/// <summary>
/// 当前持有账号执行锁的操作信息.
/// </summary>
public sealed record AccountExecutionInfo(
    string Operation,
    AccountExecutionPriority Priority,
    DateTimeOffset StartedAt);

/// <summary>
/// 账号级执行协调器:
/// 1) 同一账号同一时刻只允许一个写操作流程持有执行权;
/// 2) 支持按优先级排队 (Manual > Scheduled > Background), 避免后台长时刷图饿死定时任务或挂起手动操作;
/// 3) 支持短超时 TryAcquireAsync 及查询当前正在运行的操作名.
/// </summary>
[RegisterSingleton]
public partial class AccountCoordinator
{
    private readonly ConcurrentDictionary<long, AccountGateState> _states = new();

    public Task<IDisposable> AcquireAsync(
        long userId,
        string operation,
        AccountExecutionPriority priority = AccountExecutionPriority.Scheduled,
        CancellationToken cancellationToken = default)
    {
        var state = _states.GetOrAdd(userId, _ => new AccountGateState());
        return state.AcquireAsync(operation, priority, cancellationToken);
    }

    public async Task<IDisposable?> TryAcquireAsync(
        long userId,
        string operation,
        AccountExecutionPriority priority,
        TimeSpan timeout,
        CancellationToken cancellationToken = default)
    {
        var state = _states.GetOrAdd(userId, _ => new AccountGateState());
        if (timeout <= TimeSpan.Zero)
        {
            return state.TryAcquireImmediate(operation, priority);
        }

        using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeoutCts.CancelAfter(timeout);
        try
        {
            return await state.AcquireAsync(operation, priority, timeoutCts.Token);
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            return null;
        }
    }

    public AccountExecutionInfo? GetCurrentOperation(long userId)
    {
        return _states.TryGetValue(userId, out var state) ? state.Current : null;
    }

    public bool HasPendingHigherPriority(long userId, AccountExecutionPriority priority)
    {
        return _states.TryGetValue(userId, out var state) && state.HasPendingHigherPriority(priority);
    }

    private sealed class AccountGateState
    {
        private readonly object _sync = new();
        private readonly List<Waiter> _waiters = new();
        private bool _held;
        private long _nextSeq;
        private AccountExecutionInfo? _current;

        public AccountExecutionInfo? Current
        {
            get { lock (_sync) return _current; }
        }

        public bool HasPendingHigherPriority(AccountExecutionPriority priority)
        {
            lock (_sync)
            {
                return _waiters.Any(w => w.Priority > priority);
            }
        }

        public IDisposable? TryAcquireImmediate(string operation, AccountExecutionPriority priority)
        {
            lock (_sync)
            {
                if (_held) return null;
                _held = true;
                _current = new AccountExecutionInfo(operation, priority, DateTimeOffset.UtcNow);
                return new Lease(this);
            }
        }

        public Task<IDisposable> AcquireAsync(string operation, AccountExecutionPriority priority, CancellationToken ct)
        {
            if (ct.IsCancellationRequested)
                return Task.FromCanceled<IDisposable>(ct);

            Waiter waiter;
            lock (_sync)
            {
                if (!_held)
                {
                    _held = true;
                    _current = new AccountExecutionInfo(operation, priority, DateTimeOffset.UtcNow);
                    return Task.FromResult<IDisposable>(new Lease(this));
                }

                waiter = new Waiter(operation, priority, ++_nextSeq);
                _waiters.Add(waiter);
            }

            if (ct.CanBeCanceled)
            {
                waiter.Registration = ct.Register(static s =>
                {
                    var (gate, w, token) = ((AccountGateState, Waiter, CancellationToken))s!;
                    gate.CancelWaiter(w, token);
                }, (this, waiter, ct));
            }

            return waiter.Tcs.Task;
        }

        private void CancelWaiter(Waiter waiter, CancellationToken ct)
        {
            bool removed;
            lock (_sync)
            {
                removed = _waiters.Remove(waiter);
            }

            if (removed)
            {
                waiter.Registration.Dispose();
                waiter.Tcs.TrySetCanceled(ct);
            }
        }

        private void Release()
        {
            while (true)
            {
                Waiter? next = null;
                lock (_sync)
                {
                    if (_waiters.Count == 0)
                    {
                        _held = false;
                        _current = null;
                        return;
                    }

                    // 挑选优先级最高、同优先级最早入队的等待者
                    var bestIdx = 0;
                    for (var i = 1; i < _waiters.Count; i++)
                    {
                        var cur = _waiters[i];
                        var best = _waiters[bestIdx];
                        if (cur.Priority > best.Priority || (cur.Priority == best.Priority && cur.Sequence < best.Sequence))
                        {
                            bestIdx = i;
                        }
                    }

                    next = _waiters[bestIdx];
                    _waiters.RemoveAt(bestIdx);
                    _current = new AccountExecutionInfo(next.Operation, next.Priority, DateTimeOffset.UtcNow);
                }

                next.Registration.Dispose();
                if (next.Tcs.TrySetResult(new Lease(this)))
                {
                    return;
                }
                // 如果恰好在移出前被取消，继续尝试下一个等待者
            }
        }

        private sealed class Waiter(string operation, AccountExecutionPriority priority, long sequence)
        {
            public string Operation { get; } = operation;
            public AccountExecutionPriority Priority { get; } = priority;
            public long Sequence { get; } = sequence;
            public TaskCompletionSource<IDisposable> Tcs { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
            public CancellationTokenRegistration Registration { get; set; }
        }

        private sealed class Lease(AccountGateState state) : IDisposable
        {
            private AccountGateState? _state = state;

            public void Dispose()
            {
                Interlocked.Exchange(ref _state, null)?.Release();
            }
        }
    }
}
