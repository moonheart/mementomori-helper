using Microsoft.AspNetCore.Mvc;
using MementoMori.Api.Services;

namespace MementoMori.Api.Controllers;

/// <summary>
/// 一键网络诊断 (账号页入口): 目标固定且不带凭据, 与 /api/appinfo 一样豁免 X-User-Id
/// (见 UserIdAuthenticationMiddleware 的豁免列表), 否则没选账号时就会 401。
/// userId 可选: 传入当前账号后会额外探测它落库的实际 GameApiHost。
/// </summary>
[ApiController]
[Route("api/network-diag")]
[AutoConstructor]
public partial class NetworkDiagnosticsController : ControllerBase
{
    private readonly ILogger<NetworkDiagnosticsController> _logger;
    private readonly NetworkDiagnosticsService _diagnostics;

    [HttpGet]
    public async Task<ActionResult<NetworkDiagnosticsService.NetworkDiagReport>> Get(
        [FromQuery] long? userId, CancellationToken ct)
    {
        _logger.LogInformation("Network diagnostics requested (userId={UserId})", userId);
        return Ok(await _diagnostics.RunAsync(userId, ct));
    }
}
