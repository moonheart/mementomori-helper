using Microsoft.AspNetCore.Mvc;
using MementoMori.Api.Infrastructure;
using MementoMori.Api.Services;
using MementoMori.Ortega.Share.Data.ApiInterface.User;
using System.Text.Json;

namespace MementoMori.Api.Controllers
{
    /// <summary>
    /// Ortega API 通用代理控制器
    /// 动态处理所有 Ortega API 请求
    /// </summary>
    [ApiController]
    [Route("api/ortega")]
    [AutoConstructor]
    public partial class OrtegaProxyController : ControllerBase
    {
        private readonly OrtegaApiDiscoveryService _discoveryService;
        private readonly OrtegaInvoker _invoker;
        private readonly BattleLogService _battleLogService;
        private readonly ILogger<OrtegaProxyController> _logger;
        private readonly AccountManager _accountManager;
        private readonly AccountCoordinator _coordinator;

        private static bool IsReadOnlyAction(string ortegaAction) =>
            ortegaAction.StartsWith("get", StringComparison.OrdinalIgnoreCase)
            || ortegaAction.StartsWith("list", StringComparison.OrdinalIgnoreCase)
            || ortegaAction.StartsWith("search", StringComparison.OrdinalIgnoreCase)
            || ortegaAction.StartsWith("ranking", StringComparison.OrdinalIgnoreCase)
            || ortegaAction.Equals("mapInfo", StringComparison.OrdinalIgnoreCase)
            || ortegaAction.EndsWith("Info", StringComparison.OrdinalIgnoreCase);

        /// <summary>
        /// 通用 Ortega API 代理端点
        /// </summary>
        /// <param name="category">API 类别（如 user, mission, shop）</param>
        /// <param name="ortegaAction">API 操作（如 getUserData, getMissionInfo）</param>
        /// <returns>API 响应</returns>
        [HttpPost("{category}/{ortegaAction}")]
        public async Task<IActionResult> ProxyRequest(
            [FromRoute] string category,
            [FromRoute] string ortegaAction)
        {
            try
            {
                // 构建 Ortega API URI
                var apiUri = $"{category}/{ortegaAction}";

                _logger.LogInformation("ProxyRequest received: Category={Category}, Action={Action}, URI={ApiUri}", category, ortegaAction, apiUri);

                // 从 Header 获取 UserId（由 UserIdAuthenticationMiddleware 设置）
                if (!HttpContext.Items.TryGetValue("UserId", out var userIdObj) || userIdObj is not long userId)
                {
                    return Unauthorized(new { error = "User ID not found in request" });
                }

                // 拦截 user/getUserData 请求，直接返回 UserSyncData
                if (apiUri.Equals("user/getUserData", StringComparison.OrdinalIgnoreCase))
                {
                    var accountContext = await _accountManager.GetOrCreateAsync(userId);
                    var userSyncData = accountContext.NetworkManager.UserSyncData;
                    // 游戏不下发 TimeServerId, 网页靠它算服务器时间; 没有就用登录时按 worldId 算出的 TimeServer
                    if (userSyncData != null)
                        userSyncData.TimeServerId ??= accountContext.NetworkManager.TimeServerMb?.Id;
                    var interceptedResponse = new GetUserDataResponse
                    {
                        UserSyncData = userSyncData
                    };
                    _logger.LogInformation("Intercepted user/getUserData request, returning cached UserSyncData");
                    return Ok(interceptedResponse);
                }

                // 查找 API 信息
                var apiInfo = _discoveryService.GetApiInfo(apiUri);
                if (apiInfo == null)
                {
                    _logger.LogWarning("API lookup failed for URI: {ApiUri}. Available APIs count: {Count}", apiUri, _discoveryService.GetAllApis().Count);
                    return NotFound(new { error = $"API '{apiUri}' not found" });
                }

                // 读取请求体
                string requestJson;
                using (var reader = new StreamReader(Request.Body))
                {
                    requestJson = await reader.ReadToEndAsync();
                    if (string.IsNullOrWhiteSpace(requestJson))
                    {
                        requestJson = "{}"; // 空请求体
                    }
                }

                _logger.LogInformation("Proxying request to {ApiUri} for user {UserId}", apiUri, userId);

                // 对写操作走账号执行协调器 (Manual 优先级 + 2s 超时)，避免与后台任务/定时任务并发破坏中间状态
                IDisposable? lease = null;
                if (!IsReadOnlyAction(ortegaAction))
                {
                    lease = await _coordinator.TryAcquireAsync(
                        userId,
                        $"Proxy:{apiUri}",
                        AccountExecutionPriority.Manual,
                        TimeSpan.FromSeconds(2),
                        HttpContext.RequestAborted);
                    if (lease == null)
                    {
                        var running = _coordinator.GetCurrentOperation(userId)?.Operation;
                        return Conflict(new
                        {
                            code = "busy",
                            running,
                            error = $"Account is busy running {running ?? "another task"}"
                        });
                    }
                }

                object response;
                using (lease)
                {
                    response = await _invoker.InvokeAsync(userId, requestJson, apiInfo.RequestType, apiInfo.ResponseType);
                }

                // 尝试保存战斗日志 (失败不影响主流程)
                _ = Task.Run(async () =>
                {
                    try
                    {
                        await _battleLogService.TrySaveBattleLogAsync(userId, apiUri, response);
                    }
                    catch (Exception ex)
                    {
                        _logger.LogError(ex, "保存战斗日志时发生错误");
                    }
                });

                // 返回响应
                return Ok(response);
            }
            catch (InvalidOperationException ex)
            {
                _logger.LogError(ex, "Invalid operation: {Message}", ex.Message);
                return BadRequest(new { error = ex.Message });
            }
            catch (NetworkManager.ApiErrorException ex)
            {
                _logger.LogError(ex, "Ortega API error: {ErrorCode}", ex.ErrorCode);
                return BadRequest(new
                {
                    error = TextResourceTable.GetErrorCodeMessage(ex.ErrorCode),
                    errorCode = ex.ErrorCode,
                    category,
                    ortegaAction
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Unexpected error while proxying request to {Category}/{Action}", category, ortegaAction);
                return StatusCode(500, new { error = "Internal server error", details = ex.Message });
            }
        }

        /// <summary>
        /// 获取所有可用的 Ortega API 列表
        /// </summary>
        /// <returns>API 列表</returns>
        [HttpGet("list")]
        public IActionResult ListApis()
        {
            var apis = _discoveryService.GetAllApis()
                .Select(kv => new
                {
                    uri = kv.Key,
                    requestType = kv.Value.RequestType.Name,
                    responseType = kv.Value.ResponseType.Name,
                    isRequiredLogin = kv.Value.IsRequiredLogin,
                    isIgnoreMaintenance = kv.Value.IsIgnoreMaintenance
                })
                .OrderBy(a => a.uri)
                .ToList();

            return Ok(new
            {
                total = apis.Count,
                apis
            });
        }


        /// <summary>
        /// 调试 API 发现逻辑
        /// </summary>
        [HttpGet("debug")]
        public IActionResult ListDebugInfo()
        {
            var logs = _discoveryService.DebugDiscovery();
            return Ok(logs);
        }
    }
}
