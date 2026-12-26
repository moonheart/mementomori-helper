using MementoMori.Ortega.Share.Data.Present;
using MessagePack;

[MessagePackObject(true)]
public class PresentResultItem
{
    public PresentItem PresentItem { get; set; }

    public ItemSideResult ItemSideResult { get; set; }
}
