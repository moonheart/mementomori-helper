using MementoMori.Api.Infrastructure;
using MementoMori.Api.Services;
using MementoMori.Ortega.Share;
using MementoMori.Ortega.Share.Data.ApiInterface.Equipment;
using MementoMori.Ortega.Share.Data.ApiInterface.Notice;
using MementoMori.Ortega.Share.Data.Equipment;
using MementoMori.Ortega.Share.Enums;
using Microsoft.AspNetCore.Mvc;

namespace MementoMori.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class ToolsController : ControllerBase
{
    private static readonly HashSet<BaseParameterType> ValidTrainingTypes = new()
    {
        BaseParameterType.Health,
        BaseParameterType.Energy,
        BaseParameterType.Intelligence,
        BaseParameterType.Muscle
    };

    private readonly AccountManager _accountManager;
    private readonly AccountCoordinator _coordinator;
    private readonly ILogger<ToolsController> _logger;
    private readonly IConfiguration _configuration;

    public ToolsController(
        AccountManager accountManager,
        AccountCoordinator coordinator,
        ILogger<ToolsController> logger,
        IConfiguration configuration)
    {
        _accountManager = accountManager;
        _coordinator = coordinator;
        _logger = logger;
        _configuration = configuration;
    }

    private IActionResult? ValidateAuthorizedUser(long routeUserId)
    {
        if (!HttpContext.Items.TryGetValue("UserId", out var userIdObj) || userIdObj is not long authUserId)
            return Unauthorized(new { error = "User ID not found in request" });
        if (authUserId != routeUserId)
            return StatusCode(403, new { error = "Forbidden: userId mismatch" });
        return null;
    }

    /// <summary>获取过滤与去重后的公告与活动列表 (对齐旧版 Notice.GetNoticeInfoList)</summary>
    [HttpGet("{userId:long}/notices")]
    public async Task<IActionResult> GetNotices(long userId)
    {
        if (ValidateAuthorizedUser(userId) is { } authError) return authError;
        try
        {
            var context = await _accountManager.GetOrCreateAsync(userId);
            var nm = context.NetworkManager;
            var countryCode = OrtegaConst.Addressable.LanguageNameDictionary.TryGetValue(nm.LanguageType, out var code) ? code : "US";

            var response = await nm.SendRequest<GetNoticeInfoListRequest, GetNoticeInfoListResponse>(new GetNoticeInfoListRequest
            {
                AccessType = NoticeAccessType.Title,
                CountryCode = countryCode,
                LanguageType = nm.LanguageType,
                UserId = context.AccountInfo.GameUserId ?? userId
            });

            var notices = (response.NoticeInfoList ?? new())
                .Where(d => d.Id % 10 != 6)
                .ToList();
            var events = (response.EventInfoList ?? new())
                .GroupBy(n => n.Title)
                .Select(g => g.First())
                .ToList();

            return Ok(new { noticeInfoList = notices, eventInfoList = events });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "GetNotices failed for user {UserId}", userId);
            return StatusCode(500, new { error = ex.Message });
        }
    }

    public record EquipmentTrainingRequest(
        string EquipmentGuid,
        BaseParameterType TargetType,
        double TargetPercent,
        int MaxIterations = 500);

    /// <summary>自动洗练装备直至目标属性达到设定百分比 (对齐旧版 Equipment.AutoEquipmentTraning)</summary>
    [HttpPost("{userId:long}/equipment-training")]
    public async Task<IActionResult> AutoEquipmentTraining(
        long userId,
        [FromBody] EquipmentTrainingRequest? req,
        CancellationToken ct)
    {
        if (ValidateAuthorizedUser(userId) is { } authError) return authError;
        if (req == null || string.IsNullOrWhiteSpace(req.EquipmentGuid))
            return BadRequest(new { message = "EquipmentGuid is required" });
        if (!ValidTrainingTypes.Contains(req.TargetType))
            return BadRequest(new { message = "TargetType must be one of Health, Energy, Intelligence, Muscle" });
        if (!double.IsFinite(req.TargetPercent) || req.TargetPercent <= 0 || req.TargetPercent > 0.6)
            return BadRequest(new { message = "TargetPercent must be a finite number in (0, 0.6]" });

        using var lease = await _coordinator.TryAcquireAsync(
            userId,
            "Tools:EquipmentTraining",
            AccountExecutionPriority.Manual,
            TimeSpan.FromSeconds(2),
            ct);
        if (lease == null)
        {
            var running = _coordinator.GetCurrentOperation(userId)?.Operation;
            return Conflict(new { code = "busy", running, message = $"Account is busy running {running ?? "another task"}" });
        }

        try
        {
            var context = await _accountManager.GetOrCreateAsync(userId);
            var nm = context.NetworkManager;
            var delayMs = _configuration.GetValue("Game:AutoRequestDelay", 200);
            var maxIterations = Math.Clamp(req.MaxIterations, 1, 2000);

            var totalCount = 0;
            var reached = false;
            long currentValue = 0;
            long totalParam = 0;

            while (totalCount < maxIterations && !ct.IsCancellationRequested)
            {
                var equipment = (nm.UserSyncData.UserEquipmentDtoInfos ?? new()).FirstOrDefault(d => d.Guid == req.EquipmentGuid);
                if (equipment == null)
                    return NotFound(new { message = $"Equipment {req.EquipmentGuid} not found" });

                var equipmentMb = Masters.EquipmentTable.GetById(equipment.EquipmentId);
                if (equipmentMb == null)
                    return NotFound(new { message = $"Equipment master {equipment.EquipmentId} not found" });

                totalParam = equipmentMb.AdditionalParameterTotal;
                var targetValue = totalParam * req.TargetPercent;
                currentValue = req.TargetType switch
                {
                    BaseParameterType.Health => equipment.AdditionalParameterHealth,
                    BaseParameterType.Energy => equipment.AdditionalParameterEnergy,
                    BaseParameterType.Intelligence => equipment.AdditionalParameterIntelligence,
                    BaseParameterType.Muscle => equipment.AdditionalParameterMuscle,
                    _ => 0
                };

                if (currentValue >= targetValue)
                {
                    reached = true;
                    break;
                }

                await nm.SendRequest<TrainingRequest, TrainingResponse>(new TrainingRequest
                {
                    EquipmentGuid = req.EquipmentGuid,
                    ParameterLockedList = new List<BaseParameterType>()
                });
                totalCount++;

                if (delayMs > 0)
                    await Task.Delay(delayMs, ct);
            }

            // 最后一次洗练后重读一次最新属性，避免返回滞后一轮的 currentValue/ratio/reached
            if (totalCount > 0 && !reached)
            {
                var finalEq = (nm.UserSyncData.UserEquipmentDtoInfos ?? new()).FirstOrDefault(d => d.Guid == req.EquipmentGuid);
                if (finalEq != null)
                {
                    var finalMb = Masters.EquipmentTable.GetById(finalEq.EquipmentId);
                    if (finalMb != null)
                    {
                        totalParam = finalMb.AdditionalParameterTotal;
                        currentValue = req.TargetType switch
                        {
                            BaseParameterType.Health => finalEq.AdditionalParameterHealth,
                            BaseParameterType.Energy => finalEq.AdditionalParameterEnergy,
                            BaseParameterType.Intelligence => finalEq.AdditionalParameterIntelligence,
                            BaseParameterType.Muscle => finalEq.AdditionalParameterMuscle,
                            _ => 0
                        };
                        reached = currentValue >= totalParam * req.TargetPercent;
                    }
                }
            }

            return Ok(new
            {
                reached,
                iterations = totalCount,
                currentValue,
                totalParameter = totalParam,
                ratio = totalParam > 0 ? (double)currentValue / totalParam : 0
            });
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            return StatusCode(499, new { message = "Client canceled request" });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "AutoEquipmentTraining failed for user {UserId}", userId);
            return StatusCode(500, new { error = ex.Message });
        }
    }

    /// <summary>无双装备批量精炼 (S|A|B|C) 并执行继承 (对齐旧版 MatchlessInheritance)</summary>
    [HttpPost("{userId:long}/matchless-smelt-inherit")]
    public async Task<IActionResult> MatchlessSmeltAndInherit(long userId, CancellationToken ct)
    {
        if (ValidateAuthorizedUser(userId) is { } authError) return authError;

        using var lease = await _coordinator.TryAcquireAsync(
            userId,
            "Tools:MatchlessSmeltAndInherit",
            AccountExecutionPriority.Manual,
            TimeSpan.FromSeconds(2),
            ct);
        if (lease == null)
        {
            var running = _coordinator.GetCurrentOperation(userId)?.Operation;
            return Conflict(new { code = "busy", running, message = $"Account is busy running {running ?? "another task"}" });
        }

        try
        {
            var context = await _accountManager.GetOrCreateAsync(userId);
            var nm = context.NetworkManager;
            var inheritedCount = 0;
            var smeltRounds = 0;
            var totalLoops = 0;
            const int maxRounds = 100;
            const int maxTotalLoops = 500;

            while (smeltRounds < maxRounds && totalLoops < maxTotalLoops && !ct.IsCancellationRequested)
            {
                totalLoops++;
                var eqList = nm.UserSyncData.UserEquipmentDtoInfos ?? new();
                var sources = eqList
                    .Where(d => string.IsNullOrEmpty(d.CharacterGuid)
                        && d.MatchlessSacredTreasureLv == 1
                        && Masters.EquipmentTable.GetById(d.EquipmentId) is { } mb
                        && (mb.RarityFlags & EquipmentRarityFlags.S) != 0)
                    .ToList();

                if (sources.Count == 0)
                {
                    try
                    {
                        await nm.SendRequest<CastManyRequest, CastManyResponse>(new CastManyRequest
                        {
                            RarityFlags = EquipmentRarityFlags.S | EquipmentRarityFlags.A | EquipmentRarityFlags.B | EquipmentRarityFlags.C
                        });
                        smeltRounds++;
                    }
                    catch (NetworkManager.ApiErrorException e) when (e.ErrorCode == ErrorCode.EquipmentMissingEquipment)
                    {
                        break;
                    }

                    eqList = nm.UserSyncData.UserEquipmentDtoInfos ?? new();
                    sources = eqList
                        .Where(d => string.IsNullOrEmpty(d.CharacterGuid)
                            && d.MatchlessSacredTreasureLv == 1
                            && Masters.EquipmentTable.GetById(d.EquipmentId) is { } mb
                            && (mb.RarityFlags & EquipmentRarityFlags.S) != 0)
                        .ToList();
                    if (sources.Count == 0) break;
                }

                var progressed = false;
                foreach (var source in sources)
                {
                    var sourceMb = Masters.EquipmentTable.GetById(source.EquipmentId);
                    if (sourceMb == null) continue;
                    var slot = sourceMb.SlotType;
                    var target = (nm.UserSyncData.UserEquipmentDtoInfos ?? new()).FirstOrDefault(d =>
                    {
                        if (!string.IsNullOrEmpty(d.CharacterGuid)) return false;
                        if (d.LegendSacredTreasureLv != 0 || d.MatchlessSacredTreasureLv != 0) return false;
                        var mb = Masters.EquipmentTable.GetById(d.EquipmentId);
                        return mb != null
                            && (mb.RarityFlags & EquipmentRarityFlags.D) != 0
                            && mb.EquipmentLv != 1
                            && mb.SlotType == slot;
                    });

                    if (target == null)
                    {
                        _logger.LogInformation("Matchless smelt-inherit stopped: no unequipped D target for slot {Slot} (user {UserId})", slot, userId);
                        continue;
                    }

                    await nm.SendRequest<InheritanceEquipmentRequest, InheritanceEquipmentResponse>(new InheritanceEquipmentRequest
                    {
                        InheritanceEquipmentGuid = target.Guid,
                        SourceEquipmentGuid = source.Guid
                    });
                    inheritedCount++;
                    progressed = true;
                }

                if (!progressed) break;
            }

            return Ok(new { smeltRounds, inheritedCount });
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            return StatusCode(499, new { message = "Client canceled request" });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "MatchlessSmeltAndInherit failed for user {UserId}", userId);
            return StatusCode(500, new { error = ex.Message });
        }
    }
}
