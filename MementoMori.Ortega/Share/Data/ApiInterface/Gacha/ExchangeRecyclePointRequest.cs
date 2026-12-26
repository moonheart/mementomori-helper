using MessagePack;
using System.Collections.Generic;

namespace MementoMori.Ortega.Share.Data.ApiInterface.Gacha;

[MessagePackObject(true)]
[OrtegaApi("gacha/exchangeRecyclePoint", true, false)]
public class ExchangeRecyclePointRequest : ApiRequestBase
{
    public long GachaCaseId { get; set; }

    public Dictionary<long, long> TradeCountDict { get; set; }
}
