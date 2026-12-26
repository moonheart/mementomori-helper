using MementoMori.Api.Extensions;
using MementoMori.Api.Infrastructure;
using MementoMori.Api.Models;
using MementoMori.Api.Services;
using MementoMori.Ortega.Share.Data.ApiInterface.Guild;
using MementoMori.Ortega.Share.Data.ApiInterface.Mission;
using MementoMori.Ortega.Share.Enums;
using MementoMori.Ortega.Share.Extensions;
using MementoMori.Ortega.Share;

namespace MementoMori.Api.Handlers;

/// <summary>
/// 任务领取（领取奖励与活跃度）处理器
/// </summary>
[RegisterTransient]
[AutoConstructor]
public partial class MissionRewardHandler : IGameActionHandler
{
    private readonly ILogger<MissionRewardHandler> _logger;
    private readonly JobLogger _jobLogger;
    private readonly IServiceProvider _serviceProvider;

    public string ActionName => Text.T("ActionMissionReward");

    // 每组单独请求: 一组没开 (MissionNotOpenMission) 会让整个请求失败, 连活动任务都领不到
    private static readonly MissionGroupType[] Groups =
    {
        MissionGroupType.Daily, MissionGroupType.Weekly, MissionGroupType.Main, MissionGroupType.Guild,
        MissionGroupType.Limited, MissionGroupType.Collab, MissionGroupType.Comeback, MissionGroupType.Beginner, MissionGroupType.NewCharacter,
        MissionGroupType.Panel, MissionGroupType.GuildTower, MissionGroupType.PopularityVote, MissionGroupType.BookSort, MissionGroupType.RentalRaid,
    };

    public async Task ExecuteAsync(AccountContext context)
    {
        var userId = context.AccountInfo.UserId;
        var nm = context.NetworkManager;

        await _jobLogger.LogAsync(userId, Text.T("MissionChecking"));

        // 1. 获取任务信息
        var missionInfoResp = new GetMissionInfoResponse { MissionInfoDict = new() };
        foreach (var group in Groups)
        {
            try
            {
                var resp = await nm.SendRequest<GetMissionInfoRequest, GetMissionInfoResponse>(
                    new GetMissionInfoRequest { TargetMissionGroupList = new List<MissionGroupType> { group } });
                foreach (var (groupType, info) in resp.MissionInfoDict ?? new())
                    missionInfoResp.MissionInfoDict[groupType] = info;
            }
            catch (NetworkManager.ApiErrorException e) when (e.ErrorCode is not (ErrorCode.CommonNoSession or ErrorCode.CommonLoggedInAnotherDevice)) { }
        }

        // 2. 领取普通任务奖励: 按组领, 面板任务按 Sheet1 -> Sheet2 -> Sheet3 分批领, 避免触发 MissionNotClearedPrevSheetMission
        foreach (var (groupType, group) in missionInfoResp.MissionInfoDict)
        {
            if (group.UserMissionDtoInfoDict == null) continue;

            if (groupType == MissionGroupType.Panel)
            {
                // 按 Sheet1 -> Sheet2 -> Sheet3 顺序处理（即使前一张已完成被服务端省略，也不会回退到合并提交）
                var panelSheets = new[] { MissionType.PanelSheet1, MissionType.PanelSheet2, MissionType.PanelSheet3 };
                foreach (var sheetType in panelSheets)
                {
                    if (!group.UserMissionDtoInfoDict.TryGetValue(sheetType, out var sheetMissions))
                        continue;

                    await ClaimSheetIfAnyAsync(userId, nm, groupType, sheetMissions);

                    var unfinished = sheetMissions
                        .SelectMany(d => d.MissionStatusHistory ?? new())
                        .Where(d => d.Key is MissionStatusType.Locked or MissionStatusType.Progress)
                        .SelectMany(d => d.Value)
                        .Any();
                    if (unfinished) break;
                }
            }
            else
            {
                var ids = group.UserMissionDtoInfoDict.Values.SelectMany(l => l)
                    .SelectMany(m => m.MissionStatusHistory != null && m.MissionStatusHistory.TryGetValue(MissionStatusType.NotReceived, out var v) ? v : new List<long>())
                    .ToList();
                if (ids.Count == 0) continue;
                try
                {
                    await nm.SendRequest<RewardMissionRequest, RewardMissionResponse>(new RewardMissionRequest { TargetMissionIdList = ids });
                    await _jobLogger.LogAsync(userId, Text.T("MissionRewardsClaimed", ids.Count));
                }
                catch (NetworkManager.ApiErrorException e) when (e.ErrorCode is not (ErrorCode.CommonNoSession or ErrorCode.CommonLoggedInAnotherDevice))
                {
                    _logger.LogWarning("Mission claim {Group} skipped: {Error}", groupType, e.Message);
                }
            }
        }

        // 3. 重新获取任务信息，确保刚领完普通任务后新增的活跃度积分生效
        var activityInfoResp = new GetMissionInfoResponse { MissionInfoDict = new() };
        foreach (var group in Groups)
        {
            try
            {
                var resp = await nm.SendRequest<GetMissionInfoRequest, GetMissionInfoResponse>(
                    new GetMissionInfoRequest { TargetMissionGroupList = new List<MissionGroupType> { group } });
                foreach (var (groupType, info) in resp.MissionInfoDict ?? new())
                    activityInfoResp.MissionInfoDict[groupType] = info;
            }
            catch (NetworkManager.ApiErrorException e) when (e.ErrorCode is not (ErrorCode.CommonNoSession or ErrorCode.CommonLoggedInAnotherDevice)) { }
        }

        // 4. 领取活跃度奖励: 一次只领最高可领档位，服务器会自动包含较低档位
        foreach (var pair in activityInfoResp.MissionInfoDict)
        {
            var activityInfo = pair.Value.UserMissionActivityDtoInfo;
            if (activityInfo?.RewardStatusDict == null) continue;

            var maxRequiredCount = activityInfo.RewardStatusDict
                .Where(d => d.Value == MissionActivityRewardStatusType.NotReceived)
                .Select(d => Masters.TotalActivityMedalRewardTable.GetById(d.Key)?.RequiredActivityMedalCount ?? 0)
                .DefaultIfEmpty(0)
                .Max();
            if (maxRequiredCount <= 0) continue;

            try
            {
                await nm.SendRequest<RewardMissionActivityRequest, RewardMissionActivityResponse>(new RewardMissionActivityRequest
                {
                    MissionGroupType = pair.Key,
                    RequiredCount = maxRequiredCount
                });

                await _jobLogger.LogAsync(userId, Text.T("MissionActivityClaimed", pair.Key, maxRequiredCount));
            }
            catch (Exception ex)
            {
                // 这个请求出错时游戏服务器会把会话弄没 (UncaughtException → NoSession), 别再试别的了
                _logger.LogWarning(ex, "Failed to reward mission activity for user {UserId}", userId);
                await _jobLogger.LogAsync(userId, Text.T("MissionCheckDone"));
                return;
            }
        }

        await _jobLogger.LogAsync(userId, Text.T("MissionCheckDone"));
    }

    private async Task ClaimSheetIfAnyAsync(
        long userId,
        NetworkManager nm,
        MissionGroupType groupType,
        List<MementoMori.Ortega.Share.Data.DtoInfo.UserMissionDtoInfo> sheetMissions)
    {
        var ids = sheetMissions
            .SelectMany(m => m.MissionStatusHistory != null && m.MissionStatusHistory.TryGetValue(MissionStatusType.NotReceived, out var v) ? v : new List<long>())
            .ToList();
        if (ids.Count == 0) return;
        try
        {
            await nm.SendRequest<RewardMissionRequest, RewardMissionResponse>(new RewardMissionRequest { TargetMissionIdList = ids });
            await _jobLogger.LogAsync(userId, Text.T("MissionRewardsClaimed", ids.Count));
        }
        catch (NetworkManager.ApiErrorException e) when (e.ErrorCode is not (ErrorCode.CommonNoSession or ErrorCode.CommonLoggedInAnotherDevice))
        {
            _logger.LogWarning("Mission claim {Group} sheet skipped: {Error}", groupType, e.Message);
        }
    }
}
