using Microsoft.AspNetCore.Mvc;
using MementoMori.Api.Services;

namespace MementoMori.Api.Controllers;

/// <summary>
/// 公会战（LocalGvg / GlobalGvg）地图与据点侦察接口（复用 GvgSessionManager 长连接）
/// </summary>
[ApiController]
[Route("api/gvg")]
[AutoConstructor]
public partial class GvgController : ControllerBase
{
    private readonly AccountManager _accountManager;
    private readonly GvgSessionManager _gvgSessionManager;
    private readonly ILogger<GvgController> _logger;

    /// <summary>
    /// 拉取公会战地图快照
    /// </summary>
    [HttpGet("map")]
    public async Task<IActionResult> GetMapSnapshot(
        [FromQuery] string type = "local",
        [FromQuery] int matchingNumber = 0,
        CancellationToken cancellationToken = default)
    {
        if (!HttpContext.Items.TryGetValue("UserId", out var userIdObj) || userIdObj is not long userId)
        {
            return Unauthorized(new { error = "User ID not found in request" });
        }

        var isGlobal = string.Equals(type, "global", StringComparison.OrdinalIgnoreCase);
        try
        {
            var accountContext = await _accountManager.GetOrCreateAsync(userId);
            var result = await _gvgSessionManager.GetMapSnapshotAsync(
                userId,
                accountContext.NetworkManager,
                isGlobal,
                matchingNumber,
                cancellationToken);
            return Ok(result);
        }
        catch (TimeoutException ex)
        {
            return StatusCode(504, new { error = ex.Message });
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(new { error = ex.Message });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to fetch GvG map snapshot for user {UserId}, type {Type}", userId, type);
            return StatusCode(500, new { error = ex.Message });
        }
    }

    /// <summary>
    /// 侦察指定据点的攻防队伍列表
    /// </summary>
    [HttpGet("castle-parties")]
    public async Task<IActionResult> GetCastleParties(
        [FromQuery] string type = "local",
        [FromQuery] long castleId = 1,
        [FromQuery] int matchingNumber = 0,
        CancellationToken cancellationToken = default)
    {
        if (!HttpContext.Items.TryGetValue("UserId", out var userIdObj) || userIdObj is not long userId)
        {
            return Unauthorized(new { error = "User ID not found in request" });
        }

        var isGlobal = string.Equals(type, "global", StringComparison.OrdinalIgnoreCase);
        try
        {
            var accountContext = await _accountManager.GetOrCreateAsync(userId);
            var result = await _gvgSessionManager.GetCastlePartiesAsync(
                userId,
                accountContext.NetworkManager,
                isGlobal,
                castleId,
                matchingNumber,
                cancellationToken);
            return Ok(result);
        }
        catch (TimeoutException ex)
        {
            return StatusCode(504, new { error = ex.Message });
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(new { error = ex.Message });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to fetch GvG castle parties for user {UserId}, castle {CastleId}", userId, castleId);
            return StatusCode(500, new { error = ex.Message });
        }
    }
}
