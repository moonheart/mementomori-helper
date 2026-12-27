using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.StaticFiles;

namespace MementoMori.Api.Controllers;

/// <summary>
/// 游戏图片的本地缓存: 第一次从资源服务器下载存到磁盘, 之后直接返回, 浏览器缓存一年
/// </summary>
[ApiController]
[Route("api/assets")]
public partial class AssetsController : ControllerBase
{
    private const string CacheDir = "AssetCache";

    private static readonly Dictionary<string, string> Upstreams = new()
    {
        ["convert"] = "https://list.moonheart.dev/d/public/mmtm/AddressableConvertAssets",
        ["local"] = "https://list.moonheart.dev/d/public/mmtm/AddressableLocalAssets",
        ["raw"] = "https://list.moonheart.dev/d/public/mmtm/RawData",
    };

    private static readonly HttpClient Http = new() {Timeout = TimeSpan.FromSeconds(30)};
    private static readonly FileExtensionContentTypeProvider ContentTypes = new();

    // 只允许普通的资源路径, 防止 ../ 之类跑出缓存目录 (已单独拦截 ..)
    [GeneratedRegex(@"^[A-Za-z0-9_\-./]+\.(png|jpg|jpeg|webp|json|atlas|txt|wav|mp3|ogg|mp4|moc3)$")]
    private static partial Regex SafePath();

    [GeneratedRegex(@"^CHR_\d{6}$")]
    private static partial Regex SafeCharacterDir();

    [HttpGet("live2d/{chrDir}/{**subPath}")]
    public async Task<IActionResult> GetLive2d(string chrDir, string subPath, CancellationToken ct)
    {
        if (!SafeCharacterDir().IsMatch(chrDir) || string.IsNullOrWhiteSpace(subPath) || subPath.Contains(".."))
            return NotFound();

        // 1. model3.json: 优先直传上游已导出的 model3.json，否则基于 CubismMoc.json 动态生成最小可用配置
        if (subPath == "model3.json")
        {
            foreach (var candidate in new[] { "model.model3.json", $"{chrDir}.model3.json" })
            {
                var remote = await TryFetchAndCacheAsync("convert", $"Characters/{chrDir}/model/{candidate}", ct);
                if (remote != null && System.IO.File.Exists(remote))
                {
                    Response.Headers.CacheControl = "public, max-age=86400";
                    return PhysicalFile(remote, "application/json; charset=utf-8");
                }
            }

            // 确认上游/缓存存在 CubismMoc.json 或 texture_00.png
            var mocJson = await TryFetchAndCacheAsync("convert", $"Characters/{chrDir}/model/CubismMoc.json", ct);
            if (mocJson == null) return NotFound();

            var textures = new List<string>();
            var tex0 = await TryFetchAndCacheAsync("convert", $"Characters/{chrDir}/model/texture_00.png", ct);
            if (tex0 != null) textures.Add("textures/texture_00.png");

            var model3 = new
            {
                Version = 3,
                Name = chrDir,
                FileReferences = new
                {
                    Moc = $"{chrDir}.moc3",
                    Textures = textures,
                    Motions = new Dictionary<string, object>(),
                    Expressions = Array.Empty<object>(),
                },
                Groups = new[]
                {
                    new { Target = "Parameter", Name = "EyeBlink", Ids = new[] { "ParamEyeLOpen", "ParamEyeROpen" } },
                    new { Target = "Parameter", Name = "LipSync", Ids = new[] { "ParamMouthOpenY" } },
                },
            };
            Response.Headers.CacheControl = "public, max-age=3600";
            return Ok(model3);
        }

        // 2. .moc3: 优先用上游/缓存现成的 .moc3，否则从 CubismMoc.json 的 _bytes 实时转换并落盘缓存
        if (subPath == $"{chrDir}.moc3" || subPath == "model.moc3")
        {
            var cachedMoc = Path.GetFullPath(Path.Combine(CacheDir, "convert", "Characters", chrDir, "model", $"{chrDir}.moc3"));
            if (System.IO.File.Exists(cachedMoc))
            {
                Response.Headers.CacheControl = "public, max-age=31536000, immutable";
                return PhysicalFile(cachedMoc, "application/octet-stream");
            }

            var remoteMoc = await TryFetchAndCacheAsync("convert", $"Characters/{chrDir}/model/{chrDir}.moc3", ct)
                            ?? await TryFetchAndCacheAsync("convert", $"Characters/{chrDir}/model/model.moc3", ct);
            if (remoteMoc != null)
            {
                Response.Headers.CacheControl = "public, max-age=31536000, immutable";
                return PhysicalFile(remoteMoc, "application/octet-stream");
            }

            var mocJsonPath = await TryFetchAndCacheAsync("convert", $"Characters/{chrDir}/model/CubismMoc.json", ct);
            if (mocJsonPath == null) return NotFound();

            using var doc = await JsonDocument.ParseAsync(System.IO.File.OpenRead(mocJsonPath), cancellationToken: ct);
            if (!doc.RootElement.TryGetProperty("_bytes", out var bytesElem) || bytesElem.ValueKind != JsonValueKind.Array)
                return NotFound();

            var bytes = new byte[bytesElem.GetArrayLength()];
            var idx = 0;
            foreach (var b in bytesElem.EnumerateArray())
            {
                bytes[idx++] = b.GetByte();
            }

            if (bytes.Length < 4 || bytes[0] != 'M' || bytes[1] != 'O' || bytes[2] != 'C' || bytes[3] != '3')
                return NotFound();

            Directory.CreateDirectory(Path.GetDirectoryName(cachedMoc)!);
            var tmp = $"{cachedMoc}.{Guid.NewGuid():N}.tmp";
            await System.IO.File.WriteAllBytesAsync(tmp, bytes, ct);
            System.IO.File.Move(tmp, cachedMoc, true);

            Response.Headers.CacheControl = "public, max-age=31536000, immutable";
            return PhysicalFile(cachedMoc, "application/octet-stream");
        }

        // 3. 贴图 / 动作 / 物理文件: 透传到 convert 缓存
        var normalized = subPath.StartsWith("textures/", StringComparison.OrdinalIgnoreCase)
            ? subPath["textures/".Length..]
            : subPath;

        if (!SafePath().IsMatch(normalized)) return NotFound();

        var file = await TryFetchAndCacheAsync("convert", $"Characters/{chrDir}/model/{subPath}", ct)
                   ?? await TryFetchAndCacheAsync("convert", $"Characters/{chrDir}/model/{normalized}", ct);
        if (file == null) return NotFound();

        Response.Headers.CacheControl = "public, max-age=31536000, immutable";
        return PhysicalFile(file, ContentTypes.TryGetContentType(file, out var type) ? type : "application/octet-stream", enableRangeProcessing: true);
    }

    private static async Task<string?> TryFetchAndCacheAsync(string source, string path, CancellationToken ct)
    {
        if (!Upstreams.TryGetValue(source, out var upstream)) return null;
        var file = Path.GetFullPath(Path.Combine(CacheDir, source, path));
        if (System.IO.File.Exists(file)) return file;

        try
        {
            using var resp = await Http.GetAsync($"{upstream}/{path}", ct);
            if (!resp.IsSuccessStatusCode) return null;
            Directory.CreateDirectory(Path.GetDirectoryName(file)!);
            var tmp = $"{file}.{Guid.NewGuid():N}.tmp";
            await System.IO.File.WriteAllBytesAsync(tmp, await resp.Content.ReadAsByteArrayAsync(ct), ct);
            System.IO.File.Move(tmp, file, true);
            return file;
        }
        catch
        {
            return null;
        }
    }

    [HttpGet("{source}/{**path}")]
    public async Task<IActionResult> Get(string source, string path, CancellationToken ct)
    {
        if (!Upstreams.TryGetValue(source, out var upstream) || path.Contains("..") || !SafePath().IsMatch(path)) return NotFound();

        var file = Path.GetFullPath(Path.Combine(CacheDir, source, path));
        if (!System.IO.File.Exists(file))
        {
            using var resp = await Http.GetAsync($"{upstream}/{path}", ct);
            if (!resp.IsSuccessStatusCode) return StatusCode((int) resp.StatusCode);
            Directory.CreateDirectory(Path.GetDirectoryName(file)!);
            var tmp = $"{file}.{Guid.NewGuid():N}.tmp";
            await System.IO.File.WriteAllBytesAsync(tmp, await resp.Content.ReadAsByteArrayAsync(ct), ct);
            System.IO.File.Move(tmp, file, true);
        }

        Response.Headers.CacheControl = "public, max-age=31536000, immutable";
        return PhysicalFile(file, ContentTypes.TryGetContentType(file, out var type) ? type : "application/octet-stream", enableRangeProcessing: true);
    }
}
