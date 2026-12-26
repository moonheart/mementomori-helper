using MementoMori.Api.Infrastructure;
using MementoMori.Api.Services;
using MementoMori.Ortega.Share.Data.ApiInterface.BountyQuest;

namespace MementoMori.Api.Handlers;

/// <summary>
/// 悬赏任务奖励领取处理器
/// </summary>
[RegisterTransient]
[AutoConstructor]
public partial class BountyQuestRewardHandler : IGameActionHandler
{
    private readonly ILogger<BountyQuestRewardHandler> _logger;
    private readonly JobLogger _jobLogger;

    public string ActionName => Text.T("ActionBountyQuestReward");

    public async Task ExecuteAsync(AccountContext context)
    {
        var userId = context.AccountInfo.UserId;
        var nm = context.NetworkManager;
        var timeManager = context.TimeManager;

        // 检查悬赏任务功能是否已解锁
        var userSyncData = nm.UserSyncData;
        var openContentMb = OpenContentTable.GetByOpenCommandType(OpenCommandType.BountyQuest);
        var isAvailable = userSyncData?.UserBattleBossDtoInfo?.BossClearMaxQuestId >= openContentMb.OpenContentValue;
        
        if (!isAvailable)
        {
            return;
        }

        await _jobLogger.LogAsync(userId, Text.T("BountyRewardStarting"));

        // 获取悬赏任务列表
        var getListResponse = await nm.SendRequest<GetListRequest, GetListResponse>(
            new GetListRequest());

        // 找出已完成且未领取奖励的任务 (使用 DiffFromUtc，避免 DateTimeKind.Unspecified 被当成宿主机本地时区)
        var currentTimestamp = DateTimeOffset.Now.Add(timeManager.DiffFromUtc).ToUnixTimeMilliseconds();

        var questIds = getListResponse.UserBountyQuestDtoInfos
            .Where(d => d.BountyQuestEndTime > 0 && !d.IsReward && currentTimestamp > d.BountyQuestEndTime)
            .Select(d => d.BountyQuestId)
            .ToList();

        if (questIds.Count > 0)
        {
            // 一个一个领: 一次领多个 (Claim All) 要等级解锁, 没解锁会报 142019 (master #118 的修复)
            foreach (var questId in questIds)
            {
                RewardResponse rewardResponse;
                try
                {
                    rewardResponse = await nm.SendRequest<RewardRequest, RewardResponse>(
                        new RewardRequest
                        {
                            BountyQuestIds = new List<long> { questId },
                            ConsumeCurrency = 0,
                            IsQuick = false
                        });
                }
                catch (NetworkManager.ApiErrorException e) when (e.ErrorCode != ErrorCode.CommonNoSession && e.ErrorCode != ErrorCode.CommonLoggedInAnotherDevice)
                {
                    // 单个任务领不了 (BountyQuestInvalidRewardBountyQuest 等) 不影响其他的
                    _logger.LogWarning("Bounty quest {QuestId} claim skipped: {Error}", questId, e.Message);
                    continue;
                }

                foreach (var item in rewardResponse.RewardItems ?? new())
                    await _jobLogger.LogAsync(userId, Text.T("BountyRewardItem", item.ItemType, item.ItemCount));
            }

            // 刷新任务列表
            await nm.SendRequest<GetListRequest, GetListResponse>(new GetListRequest());
            
            await _jobLogger.LogAsync(userId, Text.T("BountyRewardsClaimed", questIds.Count));
        }
        else
        {
            await _jobLogger.LogAsync(userId, Text.T("BountyNoRewards"));
        }

        // 最后获取一次任务列表更新状态
        await nm.SendRequest<GetListRequest, GetListResponse>(new GetListRequest());
    }
}
