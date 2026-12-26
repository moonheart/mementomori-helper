using Microsoft.AspNetCore.Mvc;
using MementoMori.Api.Services;

namespace MementoMori.Api.Controllers;

/// <summary>
/// 本工具自身版本信息 (无需账号, 见 UserIdAuthenticationMiddleware 的豁免列表)
/// </summary>
[ApiController]
[Route("api/appinfo")]
[AutoConstructor]
public partial class AppInfoController : ControllerBase
{
    private readonly AppUpdateService _appUpdateService;

    /// <summary>当前版本与 GitHub 最新正式版的比对结果; 查不到时 UpdateAvailable=false</summary>
    [HttpGet("latest")]
    public async Task<ActionResult<AppUpdateService.AppUpdateInfo>> GetLatest() =>
        Ok(await _appUpdateService.GetLatestAsync());
}
