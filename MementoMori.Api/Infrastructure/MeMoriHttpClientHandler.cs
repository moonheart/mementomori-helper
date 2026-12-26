using System.Net.Security;

namespace MementoMori.Api.Infrastructure;

/// <summary>
/// Memento Mori HTTP 客户端处理器
/// 管理 Ortega 协议的特殊 Header
/// </summary>
public class MeMoriHttpClientHandler : DelegatingHandler
{
    private readonly Dictionary<string, string> _managedHeaders = new();
    private readonly SemaphoreSlim _semaphoreSlim = new(1, 1);

    public event Action<string>? AccessTokenUpdated;
    public event Action<string>? OrtegaUuidUpdated;

    public string OrtegaAccessToken { get; private set; } = string.Empty;
    public string OrtegaMasterVersion { get; private set; } = string.Empty;
    public string OrtegaAssetVersion { get; private set; } = string.Empty;
    public TimeSpan TimeZoneOffset { get; set; } = TimeSpan.FromHours(8); // 默认北京时间

    public string AppVersion
    {
        get => _managedHeaders.GetValueOrDefault("ortegaappversion", string.Empty);
        set => _managedHeaders["ortegaappversion"] = value;
    }

    public string OrtegaUuid => _managedHeaders.GetValueOrDefault("ortegauuid", string.Empty);

    public MeMoriHttpClientHandler() : base(CreateInnerHandler())
    {
        _managedHeaders["ortegaaccesstoken"] = "";
        _managedHeaders["ortegadevicetype"] = "2"; // Android
        SetOrtegaUuid(Guid.NewGuid().ToString("N"), false);
        _managedHeaders["accept-encoding"] = "gzip";
        _managedHeaders["user-agent"] = "BestHTTP/2 v2.3.0";
    }

    private static SocketsHttpHandler CreateInnerHandler()
    {
        return new SocketsHttpHandler
        {
            SslOptions = new SslClientAuthenticationOptions
            {
                AllowTlsResume = false
            }
        };
    }

    public void SetAccessToken(string token)
    {
        if (string.IsNullOrWhiteSpace(token))
        {
            return;
        }

        _managedHeaders["ortegaaccesstoken"] = token;
        OrtegaAccessToken = token;
    }

    public void SetOrtegaUuid(string uuid, bool raiseUpdated = true)
    {
        if (string.IsNullOrWhiteSpace(uuid))
        {
            return;
        }

        _managedHeaders["ortegauuid"] = uuid;
        if (raiseUpdated)
        {
            OrtegaUuidUpdated?.Invoke(uuid);
        }
    }

    protected override async Task<HttpResponseMessage> SendAsync(
        HttpRequestMessage request,
        CancellationToken cancellationToken)
    {
        await _semaphoreSlim.WaitAsync(cancellationToken);
        try
        {
            // 添加自定义 Headers
            foreach (var pair in _managedHeaders)
            {
                request.Headers.TryAddWithoutValidation(pair.Key, pair.Value);
            }

            var response = await base.SendAsync(request, cancellationToken);

            // 更新 Access Token
            if (response.Headers.TryGetValues("orteganextaccesstoken", out var accessTokenHeaders))
            {
                var token = accessTokenHeaders.FirstOrDefault();
                if (!string.IsNullOrEmpty(token))
                {
                    SetAccessToken(token);
                    AccessTokenUpdated?.Invoke(token);
                }
            }

            // 更新 Master Version
            if (response.Headers.TryGetValues("ortegamasterversion", out var masterHeaders))
            {
                var version = masterHeaders.FirstOrDefault();
                if (!string.IsNullOrEmpty(version))
                {
                    OrtegaMasterVersion = version;
                }
            }

            // 更新 Asset Version
            if (response.Headers.TryGetValues("ortegaassetversion", out var assetHeaders))
            {
                var version = assetHeaders.FirstOrDefault();
                if (!string.IsNullOrEmpty(version))
                {
                    OrtegaAssetVersion = version;
                }
            }

            // 更新时区偏移 (如果服务器返回了相关 Header，Ortega 协议中有时会携带，
            // 如果没有，则由外部业务逻辑如 LoginAsync 设置)

            return response;
        }
        finally
        {
            _semaphoreSlim.Release();
        }
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            _semaphoreSlim?.Dispose();
        }
        base.Dispose(disposing);
    }
}
