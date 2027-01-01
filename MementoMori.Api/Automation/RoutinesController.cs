using MementoMori.Api.Services;
using Microsoft.AspNetCore.Mvc;

namespace MementoMori.Api.Automation;

[ApiController]
[Route("api/routines")]
[AutoConstructor]
public partial class RoutinesController : ControllerBase
{
    private readonly AutomationRoutineService _routines;
    private readonly JobManagerService _jobs;

    /// <summary>所有可用动作目录（用于向任意策略自由添加动作）</summary>
    [HttpGet("catalog")]
    public List<RoutineActionCatalogItem> GetCatalog() => AutomationRoutineService.GetActionCatalog();

    /// <summary>内置策略模板库</summary>
    [HttpGet("templates")]
    public List<RoutineTemplateInfo> GetTemplates() => RoutineTemplates.All.ToList();

    /// <summary>获取账号的所有自动化策略（首次自动从旧配置迁移）</summary>
    [HttpGet("{userId:long}")]
    public Task<AutomationRoutineSet> GetRoutines(long userId) => _routines.GetOrMigrateAsync(userId);

    /// <summary>保存账号的整套自动化策略并刷新 Quartz 调度</summary>
    [HttpPut("{userId:long}")]
    public async Task<ActionResult<AutomationRoutineSet>> SaveRoutines(long userId, [FromBody] AutomationRoutineSet set)
    {
        if (set.Routines == null) return BadRequest(new { error = "Routines list is required." });

        foreach (var r in set.Routines)
        {
            var (valid, error) = JobManagerService.ValidateCron(r.Cron);
            if (!valid)
            {
                var name = string.IsNullOrWhiteSpace(r.Name) ? r.Id : r.Name;
                return BadRequest(new { error = $"[{name}] {error}" });
            }
        }

        var saved = await _routines.SaveSetAsync(userId, set);
        await _jobs.RegisterJobsAsync(userId);
        return Ok(saved);
    }

    /// <summary>从内置模板新建一条策略并加入账号</summary>
    [HttpPost("{userId:long}/from-template/{templateId}")]
    public async Task<ActionResult<AutomationRoutine>> AddFromTemplate(long userId, string templateId)
    {
        var template = RoutineTemplates.Get(templateId);
        if (template == null) return NotFound($"unknown template {templateId}");

        var set = await _routines.GetOrMigrateAsync(userId);
        var routine = RoutineTemplates.Instantiate(template);
        set.Routines.Add(routine);
        await _routines.SaveSetAsync(userId, set);
        await _jobs.RegisterJobsAsync(userId);
        return Ok(routine);
    }

    /// <summary>立即运行某条策略（或只跑其中的某一步）</summary>
    [HttpPost("{userId:long}/{routineId}/run")]
    public async Task<ActionResult> RunRoutine(
        long userId,
        string routineId,
        [FromQuery] string? step = null,
        [FromQuery] bool force = false)
    {
        if (!force)
        {
            var blockReason = await _jobs.GetAutomationBlockReasonAsync(userId);
            if (blockReason != null)
            {
                return Conflict(new
                {
                    code = blockReason,
                    message = $"Automation is {blockReason}; resume/enable automation or pass force=true to run."
                });
            }
        }

        var set = await _routines.GetOrMigrateAsync(userId);
        if (!set.Routines.Any(r => string.Equals(r.Id, routineId, StringComparison.OrdinalIgnoreCase)))
        {
            return NotFound($"unknown routine {routineId}");
        }

        var data = new Dictionary<string, string> { ["routineId"] = routineId };
        if (!string.IsNullOrEmpty(step)) data["step"] = step;
        await _jobs.RunOnceAsync<RoutineJob>(userId, data);
        return Ok();
    }

    /// <summary>中断正在执行的策略任务</summary>
    [HttpPost("{userId:long}/stop")]
    public async Task<ActionResult> StopRoutines(long userId)
    {
        var stopped = await _jobs.InterruptRoutinesAsync(userId);
        return Ok(new { stopped });
    }
}
