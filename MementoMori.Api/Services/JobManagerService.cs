using Quartz;
using Quartz.Spi;
using Quartz.Impl.Matchers;
using MementoMori.Api.Infrastructure;
using MementoMori.Api.Models;

namespace MementoMori.Api.Services;

/// <summary>
/// 定时任务管理服务 - 账户级独立调度
/// </summary>
[RegisterSingleton]
[AutoConstructor]
public partial class JobManagerService
{
    private readonly ILogger<JobManagerService> _logger;
    private readonly ISchedulerFactory _schedulerFactory;
    private readonly AccountManager _accountManager;
    private readonly IServiceProvider _serviceProvider;
    private readonly IConfiguration _configuration;

    public const string PauseKey = "pause";

    /// <summary>暂停: 不跑任何定时任务, 也就不会去重新登录 (自己在电脑上玩游戏时不会被挤下线)</summary>
    public class PauseState
    {
        public bool Paused { get; set; }

        /// <summary>null = 一直暂停到手动恢复</summary>
        public DateTime? Until { get; set; }
    }

    public async Task<PauseState> GetPauseAsync(long userId)
    {
        using var scope = _serviceProvider.CreateScope();
        var state = await scope.ServiceProvider.GetRequiredService<PlayerSettingService>().GetSettingAsync<PauseState>(userId, PauseKey) ?? new();
        return state.Paused && state.Until <= DateTime.Now ? new PauseState() : state; // 已经过期的当作没暂停
    }

    public async Task SetPauseAsync(long userId, PauseState state)
    {
        using (var scope = _serviceProvider.CreateScope())
            await scope.ServiceProvider.GetRequiredService<PlayerSettingService>().SaveSettingAsync(userId, PauseKey, state);
        await RegisterJobsAsync(userId);
    }

    public sealed record CronPreviewResult(bool Valid, string? Error, List<string> NextFireTimes);

    public static (bool Valid, string? Error) ValidateCron(string? cron)
    {
        if (string.IsNullOrWhiteSpace(cron))
            return (false, "Cron expression cannot be empty.");
        try
        {
            _ = new CronExpression(cron.Trim());
            return (true, null);
        }
        catch (Exception ex)
        {
            return (false, ex.Message);
        }
    }

    public static (bool Valid, string? Error) ValidateAutoJobCrons(GameConfig.AutoJobModel config)
    {
        var fields = new (string Name, string? Value, bool Required)[]
        {
            (nameof(config.DailyJobCron), config.DailyJobCron, true),
            (nameof(config.HourlyJobCron), config.HourlyJobCron, true),
            (nameof(config.PvpJobCron), config.PvpJobCron, config.AutoPvp),
            (nameof(config.LegendLeagueJobCron), config.LegendLeagueJobCron, config.AutoLegendLeague),
            (nameof(config.GuildRaidBossReleaseCron), config.GuildRaidBossReleaseCron, config.AutoOpenGuildRaid),
            (nameof(config.AutoBuyShopItemJobCron), config.AutoBuyShopItemJobCron, config.AutoBuyShopItem),
            (nameof(config.AutoLocalRaidJobCron), config.AutoLocalRaidJobCron, config.AutoLocalRaid),
            (nameof(config.AutoChangeGachaRelicJobCron), config.AutoChangeGachaRelicJobCron, config.AutoChangeGachaRelic),
            (nameof(config.AutoDrawGachaRelicJobCron), config.AutoDrawGachaRelicJobCron, config.AutoDrawGachaRelic),
        };
        foreach (var (name, value, required) in fields)
        {
            if (string.IsNullOrWhiteSpace(value))
            {
                if (required) return (false, $"{name} cannot be empty.");
                continue;
            }
            var (ok, err) = ValidateCron(value);
            if (!ok) return (false, $"{name}: {err}");
        }
        return (true, null);
    }

    public async Task<CronPreviewResult> PreviewCronAsync(string? cron, long? userId = null, int count = 5)
    {
        var (valid, err) = ValidateCron(cron);
        if (!valid) return new CronPreviewResult(false, err, new());

        var expr = new CronExpression(cron!.Trim());
        var offset = TimeSpan.FromHours(9); // 默认 JST(+09:00)
        if (userId is > 0)
        {
            var ctx = await _accountManager.GetOrCreateAsync(userId.Value);
            offset = ctx.TimeManager.DiffFromUtc;
        }

        var tz = TimeZoneInfo.CreateCustomTimeZone(offset.ToString(), offset, null, null);
        expr.TimeZone = tz;

        var times = new List<string>();
        DateTimeOffset? cursor = DateTimeOffset.UtcNow;
        var max = Math.Clamp(count, 1, 20);
        for (var i = 0; i < max; i++)
        {
            var next = expr.GetNextValidTimeAfter(cursor.Value);
            if (!next.HasValue) break;
            var serverTime = next.Value.ToOffset(offset);
            times.Add(serverTime.ToString("yyyy-MM-dd HH:mm:ss"));
            cursor = next.Value;
        }

        return new CronPreviewResult(true, null, times);
    }

    /// <summary>中断该账号正在执行的策略任务 (RoutineJob / AutopilotJob).</summary>
    public async Task<bool> InterruptRoutinesAsync(long userId)
    {
        var scheduler = await _schedulerFactory.GetScheduler();
        var executing = await scheduler.GetCurrentlyExecutingJobs();
        var group = userId.ToString();
        var interrupted = false;
        foreach (var job in executing)
        {
            if (job.JobDetail.Key.Group == group
                && (job.JobDetail.JobType == typeof(Automation.RoutineJob) || job.JobDetail.JobType == typeof(Autopilot.AutopilotJob)))
            {
                if (await scheduler.Interrupt(job.FireInstanceId))
                {
                    interrupted = true;
                }
            }
        }
        return interrupted;
    }

    public Task<bool> InterruptAutopilotAsync(long userId) => InterruptRoutinesAsync(userId);

    /// <summary>
    /// 当前账号的自动化是否被全局因素阻塞: 暂停 / AutoJobModel.DisableAll / 服务端 Jobs:Enabled=false.
    /// null 表示可以执行; 用于让手动 Run 和首页状态与实际调度保持一致.
    /// </summary>
    public async Task<string?> GetAutomationBlockReasonAsync(long userId)
    {
        var pause = await GetPauseAsync(userId);
        if (pause.Paused) return "paused";

        using var scope = _serviceProvider.CreateScope();
        var settingService = scope.ServiceProvider.GetRequiredService<PlayerSettingService>();
        var config = await settingService.GetSettingAsync<GameConfig.AutoJobModel>(userId, SettingKeys.AutoJob);
        if (config == null || config.DisableAll) return "disabled";
        if (!_configuration.GetValue("Jobs:Enabled", true)) return "jobs_disabled";
        return null;
    }

    /// <summary>
    /// 为指定用户注册/刷新所有定时任务
    /// </summary>
    public async Task RegisterJobsAsync(long userId)
    {
        var pause = await GetPauseAsync(userId);
        if (pause.Paused)
        {
            await UnregisterJobsAsync(userId);
            if (pause.Until is { } until)
            {
                // 到点自动恢复; 重启后 (自动登录 → 注册任务) 会重新排上
                var sched = await _schedulerFactory.GetScheduler();
                var job = JobBuilder.Create<Jobs.ResumeJob>().WithIdentity($"ResumeJob-{userId}", "resume").UsingJobData("userId", userId).Build();
                await sched.DeleteJob(job.Key);
                await sched.ScheduleJob(job, TriggerBuilder.Create().StartAt(until).Build());
            }
            return;
        }

        var scheduler = await _schedulerFactory.GetScheduler();
        var accountContext = await _accountManager.GetOrCreateAsync(userId);
        
        // 获取用户的 AutoJob 配置
        using var scope = _serviceProvider.CreateScope();
        var settingService = scope.ServiceProvider.GetRequiredService<PlayerSettingService>();
        var config = await settingService.GetSettingAsync<GameConfig.AutoJobModel>(userId, SettingKeys.AutoJob);

        // Jobs:Enabled=false: 本地开发时不跑定时任务, 免得和服务器上的同一账号抢
        if (config == null || config.DisableAll || !_configuration.GetValue("Jobs:Enabled", true))
        {
            await UnregisterJobsAsync(userId);
            return;
        }

        // 获取时区偏移
        var offset = accountContext.TimeManager.DiffFromUtc; 

        _logger.LogInformation("Registering jobs for user {UserId} with offset {Offset}", userId, offset);

        // 先删除所有旧任务，确保配置变更时能正确移除不需要的任务
        var jobKeys = await scheduler.GetJobKeys(Quartz.Impl.Matchers.GroupMatcher<JobKey>.GroupEquals(userId.ToString()));
        if (jobKeys.Count > 0)
        {
            await scheduler.DeleteJobs(jobKeys);
            _logger.LogInformation("Removed {Count} existing jobs for user {UserId}", jobKeys.Count, userId);
        }

        // 统一从 AutomationRoutineService 加载策略并注册为 RoutineJob
        var routineService = _serviceProvider.GetRequiredService<Automation.AutomationRoutineService>();
        var routineSet = await routineService.GetOrMigrateAsync(userId);

        foreach (var routine in routineSet.Routines)
        {
            if (!routine.Enabled || routine.Steps.Count == 0) continue;
            if (!ValidateCron(routine.Cron).Valid)
            {
                _logger.LogWarning("Skipping routine {RoutineId} for user {UserId}: invalid cron {Cron}", routine.Id, userId, routine.Cron);
                continue;
            }

            var desc = !string.IsNullOrWhiteSpace(routine.Name) ? routine.Name : routine.Id;
            await RegisterRoutineJobAsync(scheduler, userId, routine.Id, routine.Cron, desc, offset);
        }

        _logger.LogInformation("Successfully registered {Count} routine jobs for user {UserId}",
            routineSet.Routines.Count(r => r.Enabled && r.Steps.Count > 0), userId);
    }

    /// <summary>
    /// 获取用户的所有任务状态
    /// </summary>
    public async Task<List<JobStatusDto>> GetJobStatusAsync(long userId)
    {
        var scheduler = await _schedulerFactory.GetScheduler();
        var triggerKeys = await scheduler.GetTriggerKeys(GroupMatcher<TriggerKey>.GroupEquals(userId.ToString()));
        
        var result = new List<JobStatusDto>();
        foreach (var triggerKey in triggerKeys)
        {
            var trigger = await scheduler.GetTrigger(triggerKey);
            if (trigger == null) continue;

            var jobDetail = await scheduler.GetJobDetail(trigger.JobKey);
            
            result.Add(new JobStatusDto
            {
                JobType = trigger.JobKey.Name,
                Description = jobDetail?.Description ?? trigger.JobKey.Name,
                NextRunTime = trigger.GetNextFireTimeUtc()?.LocalDateTime,
                LastRunTime = trigger.GetPreviousFireTimeUtc()?.LocalDateTime,
                IsActive = true
            });
        }
        return result;
    }

    /// <summary>
    /// 注销指定用户的所有任务 (含自动恢复 ResumeJob)
    /// </summary>
    public async Task UnregisterJobsAsync(long userId)
    {
        var scheduler = await _schedulerFactory.GetScheduler();
        var jobKeys = await scheduler.GetJobKeys(Quartz.Impl.Matchers.GroupMatcher<JobKey>.GroupEquals(userId.ToString()));
        await scheduler.DeleteJobs(jobKeys);
        await scheduler.DeleteJob(new JobKey($"ResumeJob-{userId}", "resume"));
        _logger.LogInformation("Unregistered all jobs for user {UserId}", userId);
    }

    /// <summary>
    /// 立即触发一个任务
    /// </summary>
    public async Task TriggerJobAsync(long userId, string jobTypeName)
    {
        var scheduler = await _schedulerFactory.GetScheduler();
        var jobKey = new JobKey(jobTypeName, userId.ToString());
        
        if (await scheduler.CheckExists(jobKey))
        {
            await scheduler.TriggerJob(jobKey);
            _logger.LogInformation("Manually triggered job {JobKey}", jobKey);
        }
        else
        {
            _logger.LogWarning("Job {JobTypeName} not registered for user {UserId}, cannot trigger", jobTypeName, userId);
            throw new InvalidOperationException(Text.T("ApiJobNotRegistered", jobTypeName));
        }
    }

    /// <summary>
    /// 不管有没有注册定时, 立即跑一次
    /// </summary>
    public async Task RunOnceAsync<T>(long userId, IDictionary<string, string>? data = null) where T : IJob
    {
        var scheduler = await _schedulerFactory.GetScheduler();
        var builder = JobBuilder.Create<T>()
            .WithIdentity($"{typeof(T).Name}-once-{Guid.NewGuid():N}", userId.ToString())
            .UsingJobData("userId", userId);
        foreach (var (k, v) in data ?? new Dictionary<string, string>()) builder.UsingJobData(k, v);
        var job = builder.Build();
        await scheduler.ScheduleJob(job, TriggerBuilder.Create().StartNow().Build());
    }

    private async Task RegisterRoutineJobAsync(IScheduler scheduler, long userId, string routineId, string cron, string description, TimeSpan offset)
    {
        if (string.IsNullOrEmpty(cron)) return;

        var jobKey = new JobKey($"RoutineJob-{routineId}", userId.ToString());
        var triggerKey = new TriggerKey($"RoutineJob-{routineId}-trigger", userId.ToString());

        var jobDetail = JobBuilder.Create<Automation.RoutineJob>()
            .WithIdentity(jobKey)
            .WithDescription(description)
            .UsingJobData("userId", userId)
            .UsingJobData("routineId", routineId)
            .Build();

        var customTimeZone = TimeZoneInfo.CreateCustomTimeZone(offset.ToString(), offset, null, null);

        var trigger = TriggerBuilder.Create()
            .WithIdentity(triggerKey)
            .ForJob(jobKey)
            .WithCronSchedule(cron, builder => builder.InTimeZone(customTimeZone))
            .Build();

        if (await scheduler.CheckExists(jobKey))
        {
            await scheduler.DeleteJob(jobKey);
        }

        await scheduler.ScheduleJob(jobDetail, trigger);
    }

    private async Task RegisterJobAsync<T>(IScheduler scheduler, long userId, string cron, string description, TimeSpan offset) where T : IJob
    {
        if (string.IsNullOrEmpty(cron)) return;

        var jobKey = new JobKey($"{typeof(T).Name}", userId.ToString());
        var triggerKey = new TriggerKey($"{typeof(T).Name}-trigger", userId.ToString());

        var jobDetail = JobBuilder.Create<T>()
            .WithIdentity(jobKey)
            .WithDescription(description)
            .UsingJobData("userId", userId)
            .Build();

        // 创建自定义时区
        var customTimeZone = TimeZoneInfo.CreateCustomTimeZone(offset.ToString(), offset, null, null);

        var trigger = TriggerBuilder.Create()
            .WithIdentity(triggerKey)
            .ForJob(jobKey)
            .WithCronSchedule(cron, builder => builder.InTimeZone(customTimeZone))
            .Build();

        // 如果已存在则先删除
        if (await scheduler.CheckExists(jobKey))
        {
            await scheduler.DeleteJob(jobKey);
        }

        await scheduler.ScheduleJob(jobDetail, trigger);
    }
    
    // 兼容 PvpJob 的参数顺序
    private async Task RegisterJobAsync<T>(IScheduler scheduler, string cron, string description, long userId, TimeSpan offset) where T : IJob
    {
        await RegisterJobAsync<T>(scheduler, userId, cron, description, offset);
    }
}
