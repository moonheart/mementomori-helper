using MementoMori.Api.Infrastructure;
using MementoMori.Api.Services;
using MementoMori.Ortega.Share;
using MementoMori.Ortega.Share.Data.ApiInterface.Auth;
using MementoMori.Ortega.Share.Data.ApiInterface.Friend;
using MementoMori.Ortega.Share.Data.ApiInterface.User;
using MementoMori.Ortega.Share.Data.DtoInfo;
using MementoMori.Ortega.Share.Enums;

namespace MementoMori.Api.Handlers;

/// <summary>
/// 使用好友码 (移植自老版 MementoMoriFuncs.UseFriendCode):
/// 好友活动期间, 每个未完成的好友任务都在游戏服务器上现造一个新号、
/// 用自己的好友码登录一次, 再回主号领取该任务奖励。
/// 只手动触发 (不进每日/每小时默认序列), 与老版首页快捷按钮一致。
/// </summary>
[RegisterTransient]
[AutoConstructor]
public partial class UseFriendCodeHandler : IGameActionHandler
{
    private readonly ILogger<UseFriendCodeHandler> _logger;
    private readonly JobLogger _jobLogger;
    private readonly IServiceProvider _serviceProvider;
    private readonly AccountCredentialService _credentialService;
    private readonly VersionService _versionService;

    public string ActionName => "Use friend code";

    public async Task ExecuteAsync(AccountContext context)
    {
        var nm = context.NetworkManager;
        var userId = context.AccountInfo.UserId;

        // 老版用 MyPage 好友活动图标判断活动是否开着; 新版这边 GetFriendCampaignInfo
        // 在活动关闭时服务器直接报错, 用"取不到即跳过"等价处理 (同 FriendMissionRewardHandler)。
        GetFriendCampaignInfoResponse response;
        try
        {
            response = await nm.SendRequest<GetFriendCampaignInfoRequest, GetFriendCampaignInfoResponse>(
                new GetFriendCampaignInfoRequest());
        }
        catch (NetworkManager.ApiErrorException e)
        {
            await _jobLogger.LogAsync(userId, $"{ActionName}: not available ({e.ErrorCode})");
            return;
        }

        var friendCampaignMb = FriendCampaignTable.GetArray().MaxBy(d => d.Id);
        if (friendCampaignMb == null)
        {
            await _jobLogger.LogAsync(userId, $"{ActionName}: no friend campaign in master data");
            return;
        }

        var dto = response.UserFriendMissionDtoInfoList?
            .Find(d => d.AchievementType == MissionAchievementType.UseFriendCode)
            ?? new UserFriendMissionDtoInfo
            {
                AchievementType = MissionAchievementType.UseFriendCode,
                FriendCampaignId = friendCampaignMb.Id,
                MissionStatusHistory = new Dictionary<MissionStatusType, List<long>>
                {
                    [MissionStatusType.Locked] = friendCampaignMb.FriendMissionIdList.ToList(),
                    [MissionStatusType.Progress] = [],
                    [MissionStatusType.NotReceived] = [],
                    [MissionStatusType.Received] = []
                }
            };

        var history = dto.MissionStatusHistory ?? new Dictionary<MissionStatusType, List<long>>();
        List<long> Ids(MissionStatusType t) =>
            history.GetValueOrDefault(t)?.ToList() ?? new List<long>();

        // 先领已达标未领的, 再逐个任务造号用码后领奖 (顺序与老版一致)
        foreach (var missionId in Ids(MissionStatusType.NotReceived))
            await ReceiveRewardAsync(missionId);

        foreach (var missionId in Ids(MissionStatusType.Progress))
        {
            await UseCodeAsync();
            await ReceiveRewardAsync(missionId);
        }

        foreach (var missionId in Ids(MissionStatusType.Locked))
        {
            await UseCodeAsync();
            await ReceiveRewardAsync(missionId);
        }

        async Task ReceiveRewardAsync(long missionId)
        {
            var res = await nm.SendRequest<RewardFriendMissionRequest, RewardFriendMissionResponse>(
                new RewardFriendMissionRequest
                {
                    AchievementType = MissionAchievementType.UseFriendCode,
                    FriendMissionId = missionId,
                    FriendCampaignId = friendCampaignMb.Id
                });
            await _jobLogger.LogAsync(userId,
                $"Friend mission {missionId} reward received ({res.RewardItemList?.Count ?? 0} items)");
        }

        async Task UseCodeAsync()
        {
            // 新号必须用独立的 NetworkManager: 共用主号实例改 UserId/session 会污染主账号登录态。
            using var tempNm = _serviceProvider.GetRequiredService<NetworkManager>();

            var authToken = await _credentialService.GetAuthTokenAsync();
            var countryCode = nm.TimeServerMb?.CountryCodeList.FirstOrDefault() ?? "CN";

            await _jobLogger.LogAsync(userId, "Creating new account...");
            var createUserResponse = await tempNm.SendRequest<CreateUserRequest, CreateUserResponse>(
                new CreateUserRequest
                {
                    AdverisementId = Guid.NewGuid().ToString("D"),
                    AppVersion = _versionService.AppVersion,
                    CountryCode = countryCode,
                    DeviceToken = "",
                    ModelName = "API",
                    DisplayLanguage = nm.LanguageType,
                    OSVersion = "Windows 10",
                    SteamTicket = "",
                    AuthToken = authToken
                });

            tempNm.UserId = createUserResponse.UserId;

            var createWorldPlayerResponse = await tempNm.SendRequest<CreateWorldPlayerRequest, CreateWorldPlayerResponse>(
                new CreateWorldPlayerRequest
                {
                    WorldId = createUserResponse.RecommendWorldId,
                    Comment = "Nice to meet you!",
                    Name = "New Player"
                });

            await tempNm.SetServerHostAsync(createUserResponse.RecommendWorldId);

            await tempNm.SendRequest<LoginPlayerRequest, LoginPlayerResponse>(
                new LoginPlayerRequest
                {
                    PlayerId = createWorldPlayerResponse.PlayerId,
                    Password = createWorldPlayerResponse.Password
                });
            tempNm.PlayerId = createWorldPlayerResponse.PlayerId;

            await _jobLogger.LogAsync(userId, $"Using friend code {response.FriendCode}...");
            await tempNm.SendRequest<UseFriendCodeRequest, UseFriendCodeResponse>(
                new UseFriendCodeRequest { FriendCode = response.FriendCode });

            _logger.LogInformation(
                "Used friend code with temporary account {TempUserId} for user {UserId}",
                createUserResponse.UserId, userId);
        }
    }
}
