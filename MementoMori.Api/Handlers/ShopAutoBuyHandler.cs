using MementoMori.Api.Infrastructure;
using MementoMori.Api.Models;
using MementoMori.Api.Services;
using MementoMori.Ortega.Common.Utils;
using MementoMori.Ortega.Share.Data.ApiInterface.TradeShop;
using MementoMori.Ortega.Share.Data.ApiInterface.WeeklyTopics;
using MementoMori.Ortega.Share.Data.TradeShop;
using MementoMori.Api.Extensions;
using MementoMori.Ortega.Share.Extensions;

namespace MementoMori.Api.Handlers;

/// <summary>
/// 商店自动购买处理器
/// </summary>
[RegisterTransient]
[AutoConstructor]
public partial class ShopAutoBuyHandler : IGameActionHandler
{
    private readonly ILogger<ShopAutoBuyHandler> _logger;
    private readonly JobLogger _jobLogger;
    private readonly IServiceProvider _serviceProvider;

    public string ActionName => Text.T("ActionShopAutoBuy");

    public async Task ExecuteAsync(AccountContext context)
    {
        var userId = context.AccountInfo.UserId;
        var nm = context.NetworkManager;

        // 获取配置
        using var scope = _serviceProvider.CreateScope();
        var settingService = scope.ServiceProvider.GetRequiredService<PlayerSettingService>();
        var shopConfig = await settingService.GetShopSettingsAsync(userId);

        if (shopConfig == null || shopConfig.AutoBuyItems.Count == 0)
        {
            await _jobLogger.LogAsync(userId, Text.T("ShopNoItemsConfigured"));
            return;
        }

        await _jobLogger.LogAsync(userId, Text.T("ShopChecking"));

        // 1. 获取常规商店列表
        var listResp = await nm.SendRequest<GetListRequest, GetListResponse>(new GetListRequest());
        var tabInfoList = listResp.TradeShopTabInfoList ?? new List<TradeShopTabInfo>();

        // 2. 获取周活动商店 (Try-Catch 保护)
        try
        {
            var weeklyTopicInfo = await nm.SendRequest<GetWeeklyTopicsInfoRequest, GetWeeklyTopicsInfoResponse>(new GetWeeklyTopicsInfoRequest());
            if (weeklyTopicInfo?.ShopData?.TradeShopItemList != null)
            {
                foreach (var tradeShopItems in weeklyTopicInfo.ShopData.TradeShopItemList.GroupBy(d => d.TradeShopItemId / 10000))
                {
                    tabInfoList.Add(new TradeShopTabInfo
                    {
                        ExpirationTimeStamp = weeklyTopicInfo.ShopData.ExpirationTimeStamp,
                        TradeShopItems = tradeShopItems.ToList(),
                        TradeShopTabId = tradeShopItems.Key
                    });
                }
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Failed to fetch weekly topics shop for user {UserId}", userId);
        }

        foreach (var tabInfo in tabInfoList)
        {
            if (tabInfo.TradeShopItems == null) continue;

            foreach (var shopItem in tabInfo.TradeShopItems)
            {
                if (shopItem.IsSoldOut()) continue;

                // 匹配逻辑
                if (!shopItem.IsFree())
                {
                    var match = shopConfig.AutoBuyItems.FirstOrDefault(config =>
                    {
                        if (config.ShopTabId != tabInfo.TradeShopTabId) return false;
                        if (config.BuyItem == null && config.ConsumeItem == null) return false;
                        if (shopItem.SalePercent < config.MinDiscountPercent) return false;

                        var buyMatched = config.BuyItem == null
                            || (shopItem.GiveItem != null && shopItem.GiveItem.IsEqual(config.BuyItem));
                        var consumeMatched = config.ConsumeItem == null
                            || IsConsumeEqual(config.ConsumeItem, shopItem.ConsumeItem1)
                            || IsConsumeEqual(config.ConsumeItem, shopItem.ConsumeItem2);

                        return buyMatched && consumeMatched;
                    });

                    if (match == null) continue;

                    // 余额检查
                    if (shopItem.ConsumeItem1 != null &&
                        shopItem.ConsumeItem1.ItemCount > nm.UserSyncData.GetUserItemCount(shopItem.ConsumeItem1.ItemType, shopItem.ConsumeItem1.ItemId, true))
                        continue;
                    if (shopItem.ConsumeItem2 != null &&
                        shopItem.ConsumeItem2.ItemCount > nm.UserSyncData.GetUserItemCount(shopItem.ConsumeItem2.ItemType, shopItem.ConsumeItem2.ItemId, true))
                        continue;
                }

                // 执行购买
                try
                {
                    var buyReq = new BuyItemRequest
                    {
                        TradeShopTabId = tabInfo.TradeShopTabId,
                        TradeShopItemInfos = new List<TradeShopItemInfo>
                        {
                            new TradeShopItemInfo { TradeShopItemId = shopItem.TradeShopItemId, TradeCount = 1 }
                        }
                    };

                    await nm.SendRequest<BuyItemRequest, BuyItemResponse>(buyReq);
                    
                    var itemName = ItemUtil.GetItemName(shopItem.GiveItem.ItemType, shopItem.GiveItem.ItemId);
                    await _jobLogger.LogAsync(userId, Text.T("ShopBought", itemName, shopItem.GiveItem.ItemCount));
                }
                catch (Exception ex)
                {
                    await _jobLogger.LogAsync(userId, Text.T("ShopBuyFailed", shopItem.TradeShopItemId, ex.Message), "Error");
                }
            }
        }

        await _jobLogger.LogAsync(userId, Text.T("ShopDone"));
    }

    private static bool IsConsumeEqual(MementoMori.Ortega.Share.Data.Item.IUserItem? ruleItem, MementoMori.Ortega.Share.Data.Item.IUserItem? shopItem)
    {
        if (ruleItem == null || shopItem == null) return false;
        if (ruleItem.ItemType != shopItem.ItemType || ruleItem.ItemId != shopItem.ItemId) return false;
        if (ruleItem.ItemCount == 0 || shopItem.ItemCount == 0) return true;
        return ruleItem.ItemCount == shopItem.ItemCount;
    }
}
