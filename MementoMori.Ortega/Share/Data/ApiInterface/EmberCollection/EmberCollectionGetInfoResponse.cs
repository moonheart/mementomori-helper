using MementoMori.Ortega.Share.Data.EmberCollection;
using MessagePack;
using System.Collections.Generic;

namespace MementoMori.Ortega.Share.Data.ApiInterface.EmberCollection;

[MessagePackObject(true)]
public class EmberCollectionGetInfoResponse : ApiResponseBase, IUserSyncApiResponse
{
    public List<EmberCollectionPackInfo> PackInfoList { get; set; }

    public List<long> DisplayFeatureRedirectSettingsIdList { get; set; }

    public UserSyncData UserSyncData { get; set; }
}
