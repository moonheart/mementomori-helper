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
    private readonly AccountManager _accountManager;
    private readonly ILogger<ToolsController> _logger;
    private readonly IConfiguration _configuration;

    public ToolsController(AccountManager accountManager, ILogger<ToolsController> logger, IConfiguration configuration)
    {
        _accountManager = accountManager;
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
                UserId = userId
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
        [FromBody] EquipmentTrainingRequest req,
        CancellationToken ct)
    {
        if (ValidateAuthorizedUser(userId) is { } authError) return authError;
        if (string.IsNullOrWhiteSpace(req.EquipmentGuid))
            return BadRequest(new { message = "EquipmentGuid is required" });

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
                var equipment = nm.UserSyncData.UserEquipmentDtoInfos.FirstOrDefault(d => d.Guid == req.EquipmentGuid);
                if (equipment == null)
                    return NotFound(new { message = $"Equipment {req.EquipmentGuid} not found" });

                var equipmentMb = Masters.EquipmentTable.GetById(equipment.EquipmentId);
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

            return Ok(new
            {
                reached,
                iterations = totalCount,
                currentValue,
                totalParameter = totalParam,
                ratio = totalParam > 0 ? (double)currentValue / totalParam : 0
            });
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
        try
        {
            var context = await _accountManager.GetOrCreateAsync(userId);
            var nm = context.NetworkManager;
            var inheritedCount = 0;
            var smeltRounds = 0;

            while (!ct.IsCancellationRequested)
            {
                var sources = nm.UserSyncData.UserEquipmentDtoInfos
                    .Where(d => string.IsNullOrEmpty(d.CharacterGuid)
                        && d.MatchlessSacredTreasureLv == 1
                        && (Masters.EquipmentTable.GetById(d.EquipmentId).RarityFlags & EquipmentRarityFlags.S) != 0)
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

                    sources = nm.UserSyncData.UserEquipmentDtoInfos
                        .Where(d => string.IsNullOrEmpty(d.CharacterGuid)
                            && d.MatchlessSacredTreasureLv == 1
                            && (Masters.EquipmentTable.GetById(d.EquipmentId).RarityFlags & EquipmentRarityFlags.S) != 0)
                        .ToList();
                    if (sources.Count == 0) break;
                }

                var progressed = false;
                foreach (var source in sources)
                {
                    var slot = Masters.EquipmentTable.GetById(source.EquipmentId).SlotType;
                    var target = nm.UserSyncData.UserEquipmentDtoInfos.FirstOrDefault(d =>
                        d.LegendSacredTreasureLv == 0
                        && d.MatchlessSacredTreasureLv == 0
                        && (Masters.EquipmentTable.GetById(d.EquipmentId).RarityFlags & EquipmentRarityFlags.D) != 0
                        && Masters.EquipmentTable.GetById(d.EquipmentId).EquipmentLv != 1
                        && Masters.EquipmentTable.GetById(d.EquipmentId).SlotType == slot);

                    if (target == null)
                    {
                        _logger.LogInformation("Matchless smelt-inherit stopped: no D target for slot {Slot} (user {UserId})", slot, userId);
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
        catch (Exception ex)
        {
            _logger.LogError(ex, "MatchlessSmeltAndInherit failed for user {UserId}", userId);
            return StatusCode(500, new { error = ex.Message });
        }
    }
}
