using FreeSql.DataAnnotations;

namespace MementoMori.Api.Infrastructure.Database;

/// <summary>
/// 玩家保存的队伍预设（仅 V2 使用，应用时再写回游戏内唯一队伍）
/// </summary>
[Index("idx_team_preset_user_deck", "UserId,DeckUseContentType")]
public class TeamPresetEntity
{
    [Column(IsPrimary = true, IsIdentity = true)]
    public long Id { get; set; }

    public long UserId { get; set; }

    /// <summary>DeckUseContentType 枚举值</summary>
    public int DeckUseContentType { get; set; }

    public string Name { get; set; } = string.Empty;

    /// <summary>有序的角色 GUID 列表，JSON 数组</summary>
    [Column(StringLength = -1)]
    public string UserCharacterGuidsJson { get; set; } = "[]";

    public bool UseLockEquipmentInFriendBattle { get; set; }

    public DateTime CreatedAt { get; set; } = DateTime.Now;

    public DateTime UpdatedAt { get; set; } = DateTime.Now;
}
