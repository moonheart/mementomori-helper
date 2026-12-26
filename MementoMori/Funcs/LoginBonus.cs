using MementoMori.Ortega.Share.Data.ApiInterface.EventPortal;
using MementoMori.Ortega.Share.Data.ApiInterface.LoginBonus;

namespace MementoMori.Funcs;

public partial class MementoMoriFuncs
{
    public async Task GetLoginBonus()
    {
        await ExecuteQuickAction(async (log, token) =>
        {
            await GetMonthlyLoginBonusInfo();
            var day = DateTimeOffset.Now.ToOffset(TimeSpan.FromHours(1)).Day;
            if (!MonthlyLoginBonusInfo.ReceivedDailyRewardDayList.Contains(day))
            {
                if (TimeManager.ServerNow.Hour >= 4)
                {
                    var bonus = await GetResponse<ReceiveDailyLoginBonusRequest, ReceiveDailyLoginBonusResponse>(new ReceiveDailyLoginBonusRequest {ReceiveDay = TimeManager.ServerNow.Day});
                    log($"{TextResourceTable.Get("[MyPageButtonLoginBonusLabel]")}:\n");
                    bonus.RewardItemList.PrintUserItems(log);
                }

                await GetMonthlyLoginBonusInfo();
            }
            else
                log(TextResourceTable.GetErrorCodeMessage(ErrorCode.LoginBonusAlreadyReceivedDailyReward));

            var monthlyLoginBonusMb = MonthlyLoginBonusTable.GetById(MonthlyLoginBonusInfo.MonthlyLoginBonusId);
            var monthlyLoginBonusRewardListMb = MonthlyLoginBonusRewardListTable.GetById(monthlyLoginBonusMb.RewardListId);
            foreach (var loginCountRewardInfo in monthlyLoginBonusRewardListMb.LoginCountRewardList)
                // 登录次数达到 && 没有领取过
            {
                if (loginCountRewardInfo.DayCount <= MonthlyLoginBonusInfo.ReceivedDailyRewardDayList.Count &&
                    !MonthlyLoginBonusInfo.ReceivedLoginCountRewardDayList.Contains(loginCountRewardInfo.DayCount))
                {
                    var resp = await GetResponse<ReceiveLoginCountBonusRequest, ReceiveLoginCountBonusResponse>(new ReceiveLoginCountBonusRequest
                    {
                        ReceiveDayCount = loginCountRewardInfo.DayCount
                    });
                    log($"{TextResourceTable.Get("[LoginBonusCountFormat]", loginCountRewardInfo.DayCount, 30)}");
                    resp.RewardItemList.PrintUserItems(log);
                }
            }

            await GetMonthlyLoginBonusInfo();

            var mypageIcons = Mypage.MypageInfo.MypageIconInfos;
            var limitedLoginBonusIds = mypageIcons
                .Where(d => d.TransferDetailInfo?.TransferSpotType == TransferSpotType.LimitedLoginBonus)
                .Select(d => d.TransferDetailInfo.NumberInfo1)
                .ToHashSet();

            var portalSpots = mypageIcons
                .Select(d => d.TransferDetailInfo?.TransferSpotType)
                .Where(t => t is TransferSpotType.EventPortal or TransferSpotType.SubEventPortal)
                .Select(t => t!.Value)
                .Distinct()
                .ToList();

            foreach (var spot in portalSpots)
            {
                try
                {
                    var portal = await GetResponse<GetEventPortalRequest, GetEventPortalResponse>(new GetEventPortalRequest {TransferSpotType = spot});
                    foreach (var banner in portal.InsideEventPortalBannerInfo ?? new())
                    {
                        if (banner.TransferDetailInfo?.TransferSpotType == TransferSpotType.LimitedLoginBonus)
                            limitedLoginBonusIds.Add(banner.TransferDetailInfo.NumberInfo1);
                    }
                    foreach (var outside in portal.OutsideEventPortalBannerInfo ?? new())
                    {
                        if (outside.EventPortalBannerInfo?.TransferDetailInfo?.TransferSpotType == TransferSpotType.LimitedLoginBonus)
                            limitedLoginBonusIds.Add(outside.EventPortalBannerInfo.TransferDetailInfo.NumberInfo1);
                    }
                }
                catch
                {
                    // 门户拉取失败不影响已找到的限时登录奖励
                }
            }

            foreach (var limitedLoginBonusId in limitedLoginBonusIds)
            {
                var limitedLoginBonusInfoResponse = await GetResponse<GetLimitedLoginBonusInfoRequest, GetLimitedLoginBonusInfoResponse>(new GetLimitedLoginBonusInfoRequest
                {
                    LimitedLoginBonusId = limitedLoginBonusId
                });

                var limitedLoginBonusMb = LimitedLoginBonusTable.GetById(limitedLoginBonusId);
                var name = TextResourceTable.Get(limitedLoginBonusMb.TitleTextKey);
                var loginBonusRewardListMb = LimitedLoginBonusRewardListTable.GetById(limitedLoginBonusId);
                foreach (var dailyLimitedLoginBonusItem in loginBonusRewardListMb.DailyRewardList)
                {
                    if (limitedLoginBonusInfoResponse.ReceivedDateList.Contains(dailyLimitedLoginBonusItem.Date)) continue;
                    if (limitedLoginBonusInfoResponse.TotalLoginCount < dailyLimitedLoginBonusItem.Date) continue;
                    log(name);
                    var resp = await GetResponse<ReceiveDailyLimitedLoginBonusRequest, ReceiveDailyLimitedLoginBonusResponse>(new ReceiveDailyLimitedLoginBonusRequest
                    {
                        LimitedLoginBonusId = limitedLoginBonusId, ReceiveDate = dailyLimitedLoginBonusItem.Date
                    });
                    resp.RewardItemList.PrintUserItems(log);
                }

                if (loginBonusRewardListMb.ExistSpecialReward && limitedLoginBonusInfoResponse.TotalLoginCount >= loginBonusRewardListMb.SpecialRewardItem.Date &&
                    !limitedLoginBonusInfoResponse.IsReceivedSpecialReward)
                {
                    log(name);
                    var response = await GetResponse<ReceiveSpecialLimitedLoginBonusRequest, ReceiveSpecialLimitedLoginBonusResponse>(new ReceiveSpecialLimitedLoginBonusRequest
                    {
                        LimitedLoginBonusId = limitedLoginBonusId
                    });
                    response.RewardItemList.PrintUserItems(log);
                }
            }
        });
    }

    public async Task GetMonthlyLoginBonusInfo()
    {
        var response = await GetResponse<GetMonthlyLoginBonusInfoRequest, GetMonthlyLoginBonusInfoResponse>(new GetMonthlyLoginBonusInfoRequest());
        MonthlyLoginBonusInfo = response;
    }
}