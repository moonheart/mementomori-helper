using MessagePack;
using System.Collections.Generic;

namespace MementoMori.Ortega.Share.Data.EmberCollection;

[MessagePackObject(true)]
public class EmberCollectionSyncData
{
    public long TotalPoint { get; set; }

    public bool IsTransitioned { get; set; }

    public long LastTransitionPoint { get; set; }

    public List<long> ReceivedRewardIdList { get; set; }
}
