using System.Text.Json;
using MementoMori.Api.Infrastructure.Database;
using MementoMori.Ortega.Share.Data;

namespace MementoMori.Api.Services;

/// <summary>
/// 角色保护名单: 手动队伍(所有 deck)和队伍预设里的角色不能被当狗粮/从等级链接踢掉.
/// 集中在这里, 保证旧每日升星和 Autopilot 使用同一份保护规则.
/// </summary>
[RegisterSingleton]
[AutoConstructor]
public partial class CharacterProtectionService
{
    private readonly IFreeSql _db;

    public async Task<HashSet<string>> GetDeckAndPresetGuidsAsync(long userId, UserSyncData data)
    {
        var result = new HashSet<string>();
        if (data?.UserDeckDtoInfos != null)
        {
            foreach (var deck in data.UserDeckDtoInfos)
            {
                foreach (var guid in deck.GetUserCharacterGuids() ?? new List<string>())
                {
                    if (!string.IsNullOrWhiteSpace(guid)) result.Add(guid);
                }
            }
        }

        var rows = await _db.Select<TeamPresetEntity>().Where(e => e.UserId == userId).ToListAsync();
        foreach (var row in rows)
        {
            try
            {
                var guids = JsonSerializer.Deserialize<List<string>>(row.UserCharacterGuidsJson) ?? new List<string>();
                foreach (var guid in guids)
                {
                    if (!string.IsNullOrWhiteSpace(guid)) result.Add(guid);
                }
            }
            catch (JsonException)
            {
                // 损坏的预设不阻塞升星
            }
        }

        return result;
    }
}
