using MementoMori.Api.Extensions;
using MementoMori.Api.Infrastructure;
using MementoMori.Api.Models;
using MementoMori.Api.Services;
using MementoMori.Ortega.Share;
using MementoMori.Ortega.Share.Data.ApiInterface.Item;
using MementoMori.Ortega.Share.Enums;

namespace MementoMori.Api.Handlers;

/// <summary>
/// 自动使用道具处理器
/// </summary>
[RegisterTransient]
[AutoConstructor]
public partial class AutoUseItemsHandler : IGameActionHandler
{
    private readonly ILogger<AutoUseItemsHandler> _logger;
    private readonly JobLogger _jobLogger;
    private readonly PlayerSettingService _playerSettingService;

    public string ActionName => Text.T("ActionAutoUseItems");

    private static readonly Dictionary<GameConfig.AutoUseItemType, long[]> AutoUseItemDict = new()
    {
        [GameConfig.AutoUseItemType.DiamondBag] = new long[] { 1, 2, 3 },
        [GameConfig.AutoUseItemType.MysteryRune] = new long[] { 4, 5, 6, 7, 8, 9, 10 },
        [GameConfig.AutoUseItemType.WitchLetterR] = new long[] { 17, 18, 19, 20 },
        [GameConfig.AutoUseItemType.WitchLetterSr] = new long[] { 21, 22, 23, 24 },
        [GameConfig.AutoUseItemType.WitchShard] = new long[] { 27, 28 },
        [GameConfig.AutoUseItemType.Pot] = new long[] { 29, 30, 31 },
        [GameConfig.AutoUseItemType.Amphora] = new long[] { 32, 33, 34 },
        [GameConfig.AutoUseItemType.SealedChest] = new long[] { 35, 36, 37 },
        [GameConfig.AutoUseItemType.WitchLetterGift] = new long[] { 85, 86, 87, 88 },
        [GameConfig.AutoUseItemType.ChestOfChance] = new long[] { 89 }
    };

    public async Task ExecuteAsync(AccountContext context)
    {
        var userId = context.AccountInfo.UserId;
        var nm = context.NetworkManager;

        await _jobLogger.LogAsync(userId, Text.T("JobCheckingAutoUseItems"));

        try
        {
            var autopilotConfig = Autopilot.AutopilotExecutionContext.Config;
            var inAutopilot = autopilotConfig != null;

            if (!inAutopilot)
            {
                var autoJobSettings = await _playerSettingService.GetAutoJobSettingsAsync(userId);
                if (!ActionExecutor.IsManualSingleAction && !autoJobSettings.AutoUseItems)
                {
                    await _jobLogger.LogAsync(userId, Text.T("JobAutoUseItemsDisabled"));
                    return;
                }
            }

            // 单一数据源: 物品白名单统一从 ItemsConfig.AutoUseItemTypes 读取
            var itemSettings = await _playerSettingService.GetItemSettingsAsync(userId);
            var allowedTypes = (itemSettings.AutoUseItemTypes ?? new List<GameConfig.AutoUseItemType>())
                .Where(t => t != GameConfig.AutoUseItemType.Others)
                .Distinct()
                .ToList();
            var maxIterations = inAutopilot
                ? autopilotConfig!.StepOptions.AutoUseItems.MaxIterations
                : 20;
            if (allowedTypes.Count == 0)
            {
                return;
            }

            var openedCount = 0;
            var iterations = 0;

            while (iterations < maxIterations)
            {
                iterations++;
                var successOpen = false;

                foreach (var userItemDtoInfo in nm.UserSyncData.UserItemDtoInfo
                    .Where(d => d.ItemCount > 0 && d.ItemType == ItemType.TreasureChest)
                    .ToList())
                {
                    var treasureChestMb = Masters.TreasureChestTable.GetById(userItemDtoInfo.ItemId);
                    if (treasureChestMb == null) continue;

                    if (treasureChestMb.TreasureChestLotteryType != TreasureChestLotteryType.Fix &&
                        treasureChestMb.TreasureChestLotteryType != TreasureChestLotteryType.Random)
                        continue;

                    var match = AutoUseItemDict.FirstOrDefault(d => d.Value.Contains(userItemDtoInfo.ItemId));
                    if (match.Value == null || !allowedTypes.Contains(match.Key))
                        continue;

                    if (userItemDtoInfo.ItemCount < treasureChestMb.MinOpenCount)
                        continue;

                    long openCount;
                    if (treasureChestMb.ChestKeyItemId > 0)
                    {
                        var keyCount = nm.UserSyncData.GetUserItemCount(ItemType.TreasureChestKey, treasureChestMb.ChestKeyItemId);
                        var available = Math.Min(userItemDtoInfo.ItemCount, keyCount);
                        if (available <= 0) continue;
                        openCount = available / treasureChestMb.MinOpenCount * treasureChestMb.MinOpenCount;
                    }
                    else
                    {
                        openCount = userItemDtoInfo.ItemCount / treasureChestMb.MinOpenCount * treasureChestMb.MinOpenCount;
                    }

                    if (openCount <= 0) continue;

                    try
                    {
                        await nm.SendRequest<OpenTreasureChestRequest, OpenTreasureChestResponse>(
                            new OpenTreasureChestRequest
                            {
                                OpenCount = (int) openCount,
                                TreasureChestId = treasureChestMb.Id
                            });
                        openedCount++;
                        successOpen = true;
                    }
                    catch (Exception ex)
                    {
                        _logger.LogWarning(ex, "打开宝箱失败 {ChestId} for user {UserId}", treasureChestMb.Id, userId);
                    }
                }

                if (!successOpen) break;
            }

            if (openedCount > 0)
            {
                await _jobLogger.LogAsync(userId, Text.T("JobChestsOpened", openedCount));
            }
            else
            {
                await _jobLogger.LogAsync(userId, Text.T("JobNoUsableItems"));
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "自动使用道具失败 for user {UserId}", userId);
        }
    }
}
