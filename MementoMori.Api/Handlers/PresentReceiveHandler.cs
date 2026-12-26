using MementoMori.Api.Extensions;
using MementoMori.Api.Infrastructure;
using MementoMori.Api.Services;
using MementoMori.Ortega.Share;
using MementoMori.Ortega.Share.Data.ApiInterface.Equipment;
using MementoMori.Ortega.Share.Data.ApiInterface.Item;
using MementoMori.Ortega.Share.Data.ApiInterface.Present;
using MementoMori.Ortega.Share.Data.Item.Model;
using MementoMori.Ortega.Share.Enums;

namespace MementoMori.Api.Handlers;

/// <summary>
/// 礼物箱领取处理器
/// </summary>
[RegisterTransient]
[AutoConstructor]
public partial class PresentReceiveHandler : IGameActionHandler
{
    private const double UseOverLimitItemRate = 0.3;

    private readonly ILogger<PresentReceiveHandler> _logger;
    private readonly JobLogger _jobLogger;

    public string ActionName => Text.T("ActionPresentReceive");

    public async Task ExecuteAsync(AccountContext context)
    {
        var userId = context.AccountInfo.UserId;
        var nm = context.NetworkManager;

        await _jobLogger.LogAsync(userId, Text.T("PresentChecking"));

        try
        {
            var getListResponse = await nm.SendRequest<GetListRequest, GetListResponse>(
                new GetListRequest { LanguageType = nm.LanguageType });

            if (getListResponse.userPresentDtoInfos.Any(d => !d.IsReceived))
            {
                // 领取前自动清理可能溢出的高速券与装备 (比例 30%，对齐旧版；单独兜底避免清理失败拖垮领取)
                try
                {
                    await ClearOverLimitItemsAsync(nm, getListResponse);
                }
                catch (NetworkManager.ApiErrorException ex) when (ex.ErrorCode is ErrorCode.CommonNoSession or ErrorCode.CommonLoggedInAnotherDevice)
                {
                    throw;
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "清理溢出道具失败，继续尝试领取礼物箱 for user {UserId}", userId);
                }

                try
                {
                    var resp = await nm.SendRequest<ReceiveItemRequest, ReceiveItemResponse>(
                        new ReceiveItemRequest { LanguageType = nm.LanguageType });
                    var count = resp.ResultItems?.Count ?? 0;
                    await _jobLogger.LogAsync(userId, Text.T("PresentClaimed", count));
                }
                catch (NetworkManager.ApiErrorException ex) when (ex.ErrorCode == ErrorCode.PresentReceiveOverLimitCountPresent)
                {
                    // 超出限制时逐个领取
                    var receivedCount = 0;
                    foreach (var present in getListResponse.userPresentDtoInfos.Where(d => !d.IsReceived))
                    {
                        try
                        {
                            await nm.SendRequest<ReceiveItemRequest, ReceiveItemResponse>(
                                new ReceiveItemRequest { LanguageType = nm.LanguageType, PresentGuid = present.Guid });
                            receivedCount++;
                        }
                        catch (NetworkManager.ApiErrorException e2) when (e2.ErrorCode == ErrorCode.PresentReceiveOverLimitCountPresent)
                        {
                            // 单个超出上限跳过，会话丢失等其他错误继续上抛
                        }
                    }
                    await _jobLogger.LogAsync(userId, Text.T("PresentClaimedOneByOne", receivedCount));
                }
            }
            else
            {
                await _jobLogger.LogAsync(userId, Text.T("PresentEmpty"));
            }
        }
        catch (NetworkManager.ApiErrorException ex) when (ex.ErrorCode is ErrorCode.CommonNoSession or ErrorCode.CommonLoggedInAnotherDevice)
        {
            throw;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "领取礼物箱失败 for user {UserId}", userId);
        }
    }

    private static async Task ClearOverLimitItemsAsync(NetworkManager nm, GetListResponse listResp)
    {
        foreach (var presentItem in listResp.userPresentDtoInfos
            .Where(d => !d.IsReceived)
            .SelectMany(d => d.ItemList)
            .GroupBy(d => new { d.Item.ItemType, d.Item.ItemId }))
        {
            if (presentItem.Key.ItemType == ItemType.QuestQuickTicket)
            {
                var count = nm.UserSyncData.GetUserItemCount(presentItem.Key.ItemType, presentItem.Key.ItemId);
                var itemMb = Masters.ItemTable.GetByItemTypeAndItemId(presentItem.Key.ItemType, presentItem.Key.ItemId);
                if (itemMb == null || count < itemMb.MaxItemCount) continue;

                var useCount = (int)Math.Floor(itemMb.MaxItemCount * UseOverLimitItemRate);
                if (useCount <= 0) continue;

                await nm.SendRequest<UseAutoBattleRewardItemRequest, UseAutoBattleRewardItemResponse>(
                    new UseAutoBattleRewardItemRequest
                    {
                        ItemType = (QuestQuickTicketType)itemMb.ItemId,
                        UseCount = useCount
                    });
            }
            else if (presentItem.Key.ItemType == ItemType.Equipment)
            {
                var count = nm.UserSyncData.GetUserItemCount(presentItem.Key.ItemType, presentItem.Key.ItemId);
                const int maxItemCount = 999;
                if (count < maxItemCount) continue;

                var useCount = (int)Math.Floor(maxItemCount * UseOverLimitItemRate);
                if (useCount <= 0) continue;

                await nm.SendRequest<CastRequest, CastResponse>(
                    new CastRequest { UserEquipment = new UserEquipment(presentItem.Key.ItemId, useCount) });
            }
        }
    }
}
