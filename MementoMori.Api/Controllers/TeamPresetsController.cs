using System.Text.Json;
using FreeSql;
using MementoMori.Api.Infrastructure.Database;
using Microsoft.AspNetCore.Mvc;

namespace MementoMori.Api.Controllers;

/// <summary>
/// 队伍预设 CRUD（SQLite）。预设只存 V2 侧方案，应用时由前端调用 user/saveUsedDeck 写入游戏。
/// </summary>
[ApiController]
[Route("api/team-presets")]
public class TeamPresetsController : ControllerBase
{
    private const int MaxPresetsPerDeck = 50;
    private const int MaxNameLength = 50;
    private const int MaxTeamSize = 5;

    private static readonly HashSet<DeckUseContentType> AllowedDeckTypes = new()
    {
        DeckUseContentType.Boss,
        DeckUseContentType.Auto,
        DeckUseContentType.Infinite,
        DeckUseContentType.BlueTower,
        DeckUseContentType.RedTower,
        DeckUseContentType.GreenTower,
        DeckUseContentType.YellowTower,
        DeckUseContentType.BattleLeagueOffense,
        DeckUseContentType.BattleLeagueDefense,
        DeckUseContentType.LegendLeagueOffense,
        DeckUseContentType.LegendLeagueDefense,
        DeckUseContentType.LocalRaid,
        DeckUseContentType.DungeonBattle,
        DeckUseContentType.GuildHunt,
        DeckUseContentType.FriendBattleOffense,
        DeckUseContentType.FriendBattleDefense,
        DeckUseContentType.RentalRaid,
    };

    private readonly IFreeSql _db;
    private readonly ILogger<TeamPresetsController> _logger;

    public TeamPresetsController(IFreeSql db, ILogger<TeamPresetsController> logger)
    {
        _db = db;
        _logger = logger;
    }

    public class TeamPresetRequest
    {
        public DeckUseContentType DeckUseContentType { get; set; }
        public string? Name { get; set; }
        public List<string>? UserCharacterGuids { get; set; }
        public bool UseLockEquipmentInFriendBattle { get; set; }
    }

    public class TeamPresetUpdateRequest
    {
        public string? Name { get; set; }
        public List<string>? UserCharacterGuids { get; set; }
        public bool UseLockEquipmentInFriendBattle { get; set; }
    }

    public record TeamPresetDto(
        long Id,
        DeckUseContentType DeckUseContentType,
        string Name,
        List<string> UserCharacterGuids,
        bool UseLockEquipmentInFriendBattle,
        DateTime CreatedAt,
        DateTime UpdatedAt);

    private bool TryGetCurrentUserId(out long userId)
    {
        if (HttpContext.Items.TryGetValue("UserId", out var value) && value is long id)
        {
            userId = id;
            return true;
        }

        userId = 0;
        return false;
    }

    [HttpGet]
    public async Task<ActionResult<List<TeamPresetDto>>> GetAll([FromQuery] DeckUseContentType? deckUseContentType = null)
    {
        if (!TryGetCurrentUserId(out var userId))
            return Unauthorized(new { error = "User ID not found in request" });

        var query = _db.Select<TeamPresetEntity>().Where(e => e.UserId == userId);
        if (deckUseContentType.HasValue)
            query = query.Where(e => e.DeckUseContentType == (int) deckUseContentType.Value);

        var rows = await query.OrderBy(e => e.Id).ToListAsync();
        return Ok(rows.Select(ToDto).ToList());
    }

    [HttpPost]
    public async Task<ActionResult<TeamPresetDto>> Create([FromBody] TeamPresetRequest request)
    {
        if (!TryGetCurrentUserId(out var userId))
            return Unauthorized(new { error = "User ID not found in request" });

        if (!AllowedDeckTypes.Contains(request.DeckUseContentType))
            return BadRequest(new { error = "invalid deckUseContentType" });

        var error = ValidateNameAndGuids(request.Name, request.UserCharacterGuids, out var name, out var guids);
        if (error != null) return BadRequest(new { error });

        var deckType = (int) request.DeckUseContentType;
        if (await NameExistsAsync(userId, deckType, name))
            return BadRequest(new { error = "a preset with this name already exists" });

        var count = await _db.Select<TeamPresetEntity>()
            .Where(e => e.UserId == userId && e.DeckUseContentType == deckType)
            .CountAsync();
        if (count >= MaxPresetsPerDeck)
            return BadRequest(new { error = $"at most {MaxPresetsPerDeck} presets per deck type" });

        var now = DateTime.Now;
        var entity = new TeamPresetEntity
        {
            UserId = userId,
            DeckUseContentType = deckType,
            Name = name,
            UserCharacterGuidsJson = JsonSerializer.Serialize(guids),
            UseLockEquipmentInFriendBattle = IsFriendBattleDeck(request.DeckUseContentType) && request.UseLockEquipmentInFriendBattle,
            CreatedAt = now,
            UpdatedAt = now,
        };

        await _db.Insert(entity).ExecuteAffrowsAsync();
        if (entity.Id == 0)
        {
            entity = await _db.Select<TeamPresetEntity>()
                .Where(e => e.UserId == userId && e.DeckUseContentType == deckType && e.Name == name)
                .OrderByDescending(e => e.Id)
                .FirstAsync() ?? entity;
        }
        _logger.LogInformation("Created team preset {PresetId} for user {UserId} deck {DeckType}", entity.Id, userId, request.DeckUseContentType);
        return Ok(ToDto(entity));
    }

    [HttpPut("{id:long}")]
    public async Task<ActionResult<TeamPresetDto>> Update(long id, [FromBody] TeamPresetUpdateRequest request)
    {
        if (!TryGetCurrentUserId(out var userId))
            return Unauthorized(new { error = "User ID not found in request" });

        var entity = await _db.Select<TeamPresetEntity>()
            .Where(e => e.Id == id && e.UserId == userId)
            .FirstAsync();
        if (entity == null) return NotFound(new { error = "preset not found" });

        var error = ValidateNameAndGuids(request.Name, request.UserCharacterGuids, out var name, out var guids);
        if (error != null) return BadRequest(new { error });

        if (await NameExistsAsync(userId, entity.DeckUseContentType, name, id))
            return BadRequest(new { error = "a preset with this name already exists" });

        var deckType = (DeckUseContentType) entity.DeckUseContentType;
        entity.Name = name;
        entity.UserCharacterGuidsJson = JsonSerializer.Serialize(guids);
        entity.UseLockEquipmentInFriendBattle = IsFriendBattleDeck(deckType) && request.UseLockEquipmentInFriendBattle;
        entity.UpdatedAt = DateTime.Now;

        await _db.Update<TeamPresetEntity>().SetSource(entity).ExecuteAffrowsAsync();
        return Ok(ToDto(entity));
    }

    [HttpDelete("{id:long}")]
    public async Task<ActionResult> Delete(long id)
    {
        if (!TryGetCurrentUserId(out var userId))
            return Unauthorized(new { error = "User ID not found in request" });

        var rows = await _db.Delete<TeamPresetEntity>()
            .Where(e => e.Id == id && e.UserId == userId)
            .ExecuteAffrowsAsync();
        return rows == 0 ? NotFound(new { error = "preset not found" }) : Ok();
    }

    private async Task<bool> NameExistsAsync(long userId, int deckType, string name, long? excludeId = null)
    {
        var query = _db.Select<TeamPresetEntity>()
            .Where(e => e.UserId == userId && e.DeckUseContentType == deckType && e.Name == name);
        if (excludeId.HasValue)
            query = query.Where(e => e.Id != excludeId.Value);
        return await query.CountAsync() > 0;
    }

    private static string? ValidateNameAndGuids(string? rawName, List<string>? rawGuids, out string name, out List<string> guids)
    {
        name = (rawName ?? string.Empty).Trim();
        guids = new List<string>();

        if (name.Length == 0) return "name is required";
        if (name.Length > MaxNameLength) return $"name must be at most {MaxNameLength} characters";

        var list = (rawGuids ?? new List<string>()).Select(g => g?.Trim() ?? string.Empty).ToList();
        if (list.Count is < 1 or > MaxTeamSize) return $"userCharacterGuids must contain 1 to {MaxTeamSize} characters";
        if (list.Any(string.IsNullOrWhiteSpace)) return "userCharacterGuids contains an empty guid";
        if (list.Distinct(StringComparer.Ordinal).Count() != list.Count) return "userCharacterGuids contains duplicate guids";

        guids = list;
        return null;
    }

    private static bool IsFriendBattleDeck(DeckUseContentType deckType) =>
        deckType is DeckUseContentType.FriendBattleOffense or DeckUseContentType.FriendBattleDefense;

    private static List<string> ReadGuids(TeamPresetEntity entity)
    {
        if (string.IsNullOrWhiteSpace(entity.UserCharacterGuidsJson)) return new List<string>();
        try
        {
            return JsonSerializer.Deserialize<List<string>>(entity.UserCharacterGuidsJson) ?? new List<string>();
        }
        catch (JsonException)
        {
            return new List<string>();
        }
    }

    private static TeamPresetDto ToDto(TeamPresetEntity entity) =>
        new(
            entity.Id,
            (DeckUseContentType) entity.DeckUseContentType,
            entity.Name,
            ReadGuids(entity),
            entity.UseLockEquipmentInFriendBattle,
            entity.CreatedAt,
            entity.UpdatedAt);
}
