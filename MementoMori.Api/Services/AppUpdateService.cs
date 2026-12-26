using System.Reflection;
using Newtonsoft.Json.Linq;

namespace MementoMori.Api.Services;

/// <summary>
/// 本工具自身的新版本检查 (源自老版 Index.razor 的 CheckLatestVersion, 并适配 v1/v2 双线发版):
/// 老版直接看 releases/latest 的 tag_name——但 v2 发版在 GitHub 上是 prerelease,
/// latest 永远返回旧版线 v1.14.x, 对 v2 用户等于永远不提示。所以这里改列 releases 列表,
/// 取最大的 v2.x tag 与当前程序集版本比对。
/// 版本号由发版构建注入 (-p:Version=v2.x.y, 见 build-release.sh / Dockerfile ARG VERSION);
/// 未注入的构建 (本地/dev) AssemblyVersion 是 1.0.0.0, 视为未知版本不提示, 避免误报。
/// 任何失败都静默降级为「无更新」(老版同样是空 catch), 检查结果缓存 1 小时。
/// </summary>
[RegisterSingleton]
[AutoConstructor]
public partial class AppUpdateService
{
    private readonly ILogger<AppUpdateService> _logger;
    private readonly IHttpClientFactory _httpClientFactory;

    private static readonly TimeSpan CacheTtl = TimeSpan.FromHours(1);
    private AppUpdateInfo? _cache;
    private DateTimeOffset _cacheExpiresAt = DateTimeOffset.MinValue;
    private readonly SemaphoreSlim _gate = new(1, 1);

    public static readonly Version CurrentVersion =
        typeof(AppUpdateService).Assembly.GetName().Version ?? new Version(1, 0, 0, 0);

    public record AppUpdateInfo(
        string CurrentVersion,
        string? LatestVersion,
        string? LatestTag,
        string? Body,
        string? HtmlUrl,
        bool UpdateAvailable);

    public async Task<AppUpdateInfo> GetLatestAsync()
    {
        await _gate.WaitAsync();
        try
        {
            if (_cache != null && DateTimeOffset.UtcNow < _cacheExpiresAt) return _cache;
            _cache = await FetchLatestAsync();
            _cacheExpiresAt = DateTimeOffset.UtcNow.Add(CacheTtl);
            return _cache;
        }
        finally
        {
            _gate.Release();
        }
    }

    private async Task<AppUpdateInfo> FetchLatestAsync()
    {
        var current = CurrentVersion.ToString(3);
        try
        {
            var client = _httpClientFactory.CreateClient();
            client.Timeout = TimeSpan.FromSeconds(10);
            // GitHub API 要求带 User-Agent
            client.DefaultRequestHeaders.Add("User-Agent", "mementomori-helper");

            var json = await client.GetStringAsync(
                "https://api.github.com/repos/moonheart/mementomori-helper/releases?per_page=50");
            var releases = JArray.Parse(json);

            // 只认 v2 线 (新版 Api+React), 取其中版本号最大的一个 release 记录
            JObject? best = null;
            Version? bestVersion = null;
            foreach (var item in releases.OfType<JObject>())
            {
                var tag = item["tag_name"]?.ToString();
                if (tag is not { Length: > 2 } || !tag.StartsWith("v2.", StringComparison.Ordinal)) continue;
                if (Version.TryParse(tag[1..], out var v) && (bestVersion == null || v > bestVersion))
                {
                    best = item;
                    bestVersion = v;
                }
            }

            if (best == null)
            {
                return new AppUpdateInfo(current, null, null, null, null, false);
            }

            var latestTag = best["tag_name"]?.ToString();
            var updateAvailable = CurrentVersion != new Version(1, 0, 0, 0)
                && bestVersion != null && bestVersion > CurrentVersion;

            return new AppUpdateInfo(
                current,
                bestVersion?.ToString(),
                latestTag,
                best["body"]?.ToString(),
                best["html_url"]?.ToString(),
                updateAvailable);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Failed to check latest app version from GitHub");
            return new AppUpdateInfo(current, null, null, null, null, false);
        }
    }
}
