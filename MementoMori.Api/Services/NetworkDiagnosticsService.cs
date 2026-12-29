using System.Diagnostics;
using System.Globalization;
using System.Net;
using System.Net.Security;
using System.Net.Sockets;
using System.Reflection;
using System.Security.Authentication;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Text.RegularExpressions;
using MementoMori.Api.Infrastructure;
using MementoMori.Api.Infrastructure.Database;
using MementoMori.Ortega.Share.Data.ApiInterface;
using MementoMori.Ortega.Share.Data.ApiInterface.Auth;
using MessagePack;

namespace MementoMori.Api.Services;

/// <summary>
/// One-click network diagnostics: from the backend process (the side that actually
/// talks to the game servers) probe DNS/TCP/TLS/HTTP connectivity, plus control
/// targets and the real login bootstrap API, and render a developer-friendly report.
/// All targets are hard-coded, no user-supplied URL; only anonymous GETs to root
/// paths and one credential-less getDataUri POST are sent.
/// All user-visible strings in this service are English by design (reports get
/// shared with developers / international users).
/// </summary>
[RegisterSingleton]
[AutoConstructor]
public partial class NetworkDiagnosticsService
{
    private readonly ILogger<NetworkDiagnosticsService> _logger;
    private readonly IConfiguration _configuration;
    private readonly VersionService _versionService;
    private readonly IFreeSql _fsql;
    private readonly SemaphoreSlim _gate = new(1, 1);

    private static readonly TimeSpan ProbeTimeout = TimeSpan.FromSeconds(10);

    public record DnsInfo(string Host, string[] Addresses, long ResolveMs, string? Error);

    public record ProbeResult(
        string Target,
        string Kind,
        string Request,
        int? StatusCode,
        string? ActualVersion,
        string? TlsProtocol,
        string? Cipher,
        string? Alpn,
        string? Server,
        string? CfRay,
        long ElapsedMs,
        long? DnsMs,
        long? TcpMs,
        long? TlsMs,
        string? Note,
        string? Error)
    {
        /// <summary>Local clock minus server Date header, in seconds (HTTP rows only)</summary>
        public int? ClockSkewSeconds { get; init; }
    }

    public record DiagEnvironment(
        string OsDescription,
        string FrameworkDescription,
        string Architecture,
        bool RunningInContainer,
        string ToolVersion,
        string GameAppVersion,
        bool MasterDataReady,
        string? MasterUriHost,
        string[] ProxyEnv,
        string EffectiveProxyForAuth);

    public record NetworkDiagReport(
        DateTimeOffset GeneratedAtUtc,
        DiagEnvironment Environment,
        List<DnsInfo> Dns,
        List<ProbeResult> Probes,
        List<string> Hints,
        int? ClockSkewSeconds,
        string TextReport);

    public async Task<NetworkDiagReport> RunAsync(long? userId, CancellationToken ct)
    {
        await _gate.WaitAsync(ct);
        try
        {
            _logger.LogInformation("Network diagnostics started (userId={UserId})", userId);
            var report = await RunInternalAsync(userId, ct);
            _logger.LogInformation("Network diagnostics finished: {ProbeCount} probes, hints: {Hints}", report.Probes.Count, string.Join(" / ", report.Hints));
            return report;
        }
        finally
        {
            _gate.Release();
        }
    }

    private async Task<NetworkDiagReport> RunInternalAsync(long? userId, CancellationToken ct)
    {
        // Force en-US for this async flow so .NET/OS exception messages in the report are English too.
        CultureInfo.CurrentCulture = CultureInfo.GetCultureInfo("en-US");
        CultureInfo.CurrentUICulture = CultureInfo.GetCultureInfo("en-US");

        var authBase = _configuration["Auth:AuthUrl"] ?? "https://prd1-auth.mememori-boi.com/api/";
        var authUri = new Uri(authBase);
        var authRoot = authUri.GetLeftPart(UriPartial.Authority) + "/";
        const string apiRoot = "https://prd1-ap2-api.mememori-boi.com/";

        // The ApiHost this account actually used (returned by GetServerHost at login, persisted); skip if none.
        string? gameApiRoot = null;
        if (userId != null)
        {
            var entity = _fsql.Select<AccountEntity>().Where(a => a.UserId == userId.Value).First();
            if (!string.IsNullOrWhiteSpace(entity?.GameApiHost)
                && Uri.TryCreate(entity.GameApiHost, UriKind.Absolute, out var gameUri)
                && gameUri.Scheme == Uri.UriSchemeHttps)
            {
                gameApiRoot = gameUri.GetLeftPart(UriPartial.Authority) + "/";
            }
        }

        var dns = new Dictionary<string, IPAddress[]>();
        var dnsInfos = new List<DnsInfo>();
        async Task ResolveHost(string host)
        {
            var sw = Stopwatch.StartNew();
            try
            {
                var addrs = await Dns.GetHostAddressesAsync(host, ct);
                sw.Stop();
                dns[host] = addrs;
                dnsInfos.Add(new DnsInfo(host, addrs.Select(a => a.ToString()).ToArray(), sw.ElapsedMilliseconds, null));
            }
            catch (Exception ex)
            {
                sw.Stop();
                dns[host] = Array.Empty<IPAddress>();
                dnsInfos.Add(new DnsInfo(host, Array.Empty<string>(), sw.ElapsedMilliseconds, Truncate(Flatten(ex), 200)));
            }
        }
        foreach (var host in new[] { "prd1-ap2-api.mememori-boi.com", "prd1-auth.mememori-boi.com", "mememori-game.com", "api.github.com" })
        {
            await ResolveHost(host);
        }
        if (gameApiRoot != null)
        {
            var host = new Uri(gameApiRoot).Host;
            if (!dns.ContainsKey(host)) await ResolveHost(host);
        }

        var tasks = new List<Task<ProbeResult>>();
        void Add(Task<ProbeResult> t) => tasks.Add(t);

        // HTTP version matrix (bare requests): HTTP/1.1 exact / HTTP/2 exact + game-like row
        foreach (var (label, url) in new[] { ("API", apiRoot), ("Auth", authRoot) })
        {
            Add(HttpProbeAsync(label, "HTTP version", url, HttpVersion.Version11, HttpVersionPolicy.RequestVersionExact, gameLike: false, null, ct));
            Add(HttpProbeAsync(label, "HTTP version", url, HttpVersion.Version20, HttpVersionPolicy.RequestVersionExact, gameLike: false, null, ct));
            Add(HttpProbeAsync(label, "Game-like", url, HttpVersion.Version20, HttpVersionPolicy.RequestVersionOrLower, gameLike: true, null, ct));
        }

        // TLS handshake phases + forced TLS versions
        foreach (var host in new[] { "prd1-ap2-api.mememori-boi.com", "prd1-auth.mememori-boi.com" })
        {
            var label = host.Contains("ap2-api") ? "API" : "Auth";
            Add(TlsProbeAsync(label, host, null, "TLS default", dns[host], ct));
            Add(TlsProbeAsync(label, host, SslProtocols.Tls12, "TLS 1.2", dns[host], ct));
            Add(TlsProbeAsync(label, host, SslProtocols.Tls13, "TLS 1.3", dns[host], ct));
        }

        // Per-IP probes (force-connect to a single IPv4, SNI stays the hostname): catch single bad ELB nodes
        foreach (var ip in dns["prd1-ap2-api.mememori-boi.com"].Where(a => a.AddressFamily == AddressFamily.InterNetwork).Take(4))
        {
            var forcedIp = ip;
            Add(HttpProbeAsync($"API@{forcedIp}", "Per-IP", apiRoot, HttpVersion.Version11, HttpVersionPolicy.RequestVersionExact, gameLike: false,
                h => h.ConnectCallback = (ctx, token) => ConnectStreamToAsync(forcedIp, ctx.DnsEndPoint.Port, token), ct));
        }

        // Forced IPv6 (only when an AAAA record exists)
        foreach (var (label, url, host) in new[] { ("API", apiRoot, "prd1-ap2-api.mememori-boi.com"), ("Auth", authRoot, "prd1-auth.mememori-boi.com") })
        {
            var v6 = dns[host].FirstOrDefault(a => a.AddressFamily == AddressFamily.InterNetworkV6);
            if (v6 != null)
            {
                var forced = v6;
                Add(HttpProbeAsync(label, "IPv6", url, HttpVersion.Version11, HttpVersionPolicy.RequestVersionExact, gameLike: false,
                    h => h.ConnectCallback = (ctx, token) => ConnectStreamToAsync(forced, ctx.DnsEndPoint.Port, token), ct));
            }
        }

        // Control targets: official site version file + GitHub API
        Add(HttpProbeAsync("Official site", "Control", "https://mememori-game.com/apps/vars.js", HttpVersion.Version20, HttpVersionPolicy.RequestVersionOrLower, gameLike: false, null, ct));
        Add(HttpProbeAsync("GitHub", "Control", "https://api.github.com/", HttpVersion.Version20, HttpVersionPolicy.RequestVersionOrLower, gameLike: false, null, ct));

        // The account's actual ApiHost
        if (gameApiRoot != null)
        {
            Add(HttpProbeAsync("Account ApiHost", "Account ApiHost", gameApiRoot, HttpVersion.Version20, HttpVersionPolicy.RequestVersionOrLower, gameLike: true, null, ct));
        }

        // Real login bootstrap API: credential-less getDataUri POST, status + ortegastatuscode header only
        Add(AuthApiProbeAsync(authUri, ct));

        var probes = (await Task.WhenAll(tasks)).ToList();

        var clockSkew = ComputeClockSkewSeconds(probes);
        var env = BuildEnvironment(authUri);
        var hints = BuildHints(probes, env, clockSkew);
        var report = new NetworkDiagReport(DateTimeOffset.UtcNow, env, dnsInfos, probes, hints, clockSkew, "");
        return report with { TextReport = BuildTextReport(report) };
    }

    private async Task<ProbeResult> HttpProbeAsync(
        string target, string kind, string url, Version version, HttpVersionPolicy policy,
        bool gameLike, Action<SocketsHttpHandler>? customize, CancellationToken ct)
    {
        var sw = Stopwatch.StartNew();
        var reqLabel = $"HTTP/{version} ({policy}){(gameLike ? " game headers" : "")}";
        SocketsHttpHandler? sockets = null;
        HttpClient? client = null;
        try
        {
            if (gameLike)
            {
                var handler = new MeMoriHttpClientHandler { AppVersion = _versionService.AppVersion };
                client = new HttpClient(handler, disposeHandler: true) { Timeout = ProbeTimeout };
            }
            else
            {
                sockets = new SocketsHttpHandler
                {
                    AllowAutoRedirect = false,
                    PooledConnectionLifetime = TimeSpan.Zero
                };
                customize?.Invoke(sockets);
                client = new HttpClient(sockets, disposeHandler: false) { Timeout = ProbeTimeout };
            }

            using var request = new HttpRequestMessage(HttpMethod.Get, url)
            {
                Version = version,
                VersionPolicy = policy
            };
            if (!gameLike)
            {
                request.Headers.TryAddWithoutValidation("User-Agent", "Mozilla/5.0");
            }

            using var response = await client.SendAsync(request, ct);
            sw.Stop();
            var snippet = await ReadSnippetAsync(response, ct);
            int? skew = response.Headers.Date is { } serverDate
                ? (int)Math.Round((DateTimeOffset.UtcNow - serverDate).TotalSeconds)
                : null;
            return new ProbeResult(
                target, kind, reqLabel,
                (int)response.StatusCode, $"HTTP/{response.Version}",
                null, null, null,
                Header(response, "Server"), Header(response, "CF-Ray"),
                sw.ElapsedMilliseconds, null, null, null,
                string.IsNullOrEmpty(snippet) ? null : snippet, null)
            { ClockSkewSeconds = skew };
        }
        catch (Exception ex) when (ex is not OperationCanceledException || !ct.IsCancellationRequested)
        {
            sw.Stop();
            return new ProbeResult(target, kind, reqLabel, null, null, null, null, null, null, null,
                sw.ElapsedMilliseconds, null, null, null, null, Truncate(Flatten(ex), 200));
        }
        finally
        {
            client?.Dispose();
            sockets?.Dispose();
        }
    }

    private async Task<ProbeResult> AuthApiProbeAsync(Uri authUri, CancellationToken ct)
    {
        var sw = Stopwatch.StartNew();
        try
        {
            var path = typeof(GetDataUriRequest).GetCustomAttribute<OrtegaAuthAttribute>()?.Uri ?? "auth/get-data-uri";
            var uri = new Uri(authUri, path);
            var handler = new MeMoriHttpClientHandler { AppVersion = _versionService.AppVersion };
            using var client = new HttpClient(handler, disposeHandler: true)
            {
                Timeout = ProbeTimeout,
                DefaultRequestVersion = HttpVersion.Version20,
                DefaultVersionPolicy = HttpVersionPolicy.RequestVersionOrLower
            };
            var bytes = MessagePackSerializer.Serialize(new GetDataUriRequest { CountryCode = "CN" });
            using var content = new ByteArrayContent(bytes);
            content.Headers.Add("content-type", "application/json; charset=UTF-8");
            using var response = await client.PostAsync(uri, content, ct);
            sw.Stop();
            var ortegaCode = Header(response, "ortegastatuscode");
            return new ProbeResult("Auth", "Real API", "POST getDataUri", (int)response.StatusCode,
                $"HTTP/{response.Version}", null, null, null, Header(response, "Server"), Header(response, "CF-Ray"),
                sw.ElapsedMilliseconds, null, null, null,
                ortegaCode != null ? $"ortegastatuscode={ortegaCode}" : "no ortegastatuscode header", null);
        }
        catch (Exception ex) when (ex is not OperationCanceledException || !ct.IsCancellationRequested)
        {
            sw.Stop();
            return new ProbeResult("Auth", "Real API", "POST getDataUri", null, null, null, null, null, null, null,
                sw.ElapsedMilliseconds, null, null, null, null, Truncate(Flatten(ex), 200));
        }
    }

    private async Task<ProbeResult> TlsProbeAsync(string target, string host, SslProtocols? protocols, string requestLabel, IPAddress[] addresses, CancellationToken ct)
    {
        var total = Stopwatch.StartNew();
        long? tcpMs = null, tlsMs = null;
        SslPolicyErrors? certErrors = null;
        X509Certificate2? cert = null;
        var ip = addresses.FirstOrDefault(a => a.AddressFamily == AddressFamily.InterNetwork) ?? addresses.FirstOrDefault();
        if (ip == null)
        {
            return new ProbeResult(target, "TLS handshake", requestLabel, null, null, null, null, null, null, null, 0, null, null, null, null, "no IP available");
        }

        TcpClient? tcp = null;
        try
        {
            tcp = new TcpClient(ip.AddressFamily);
            var swTcp = Stopwatch.StartNew();
            await tcp.ConnectAsync(new IPEndPoint(ip, 443), ct).AsTask().WaitAsync(ProbeTimeout, ct);
            swTcp.Stop();
            tcpMs = swTcp.ElapsedMilliseconds;

            await using var ssl = new SslStream(tcp.GetStream(), leaveInnerStreamOpen: false,
                (sender, certificate, chain, errors) =>
                {
                    certErrors = errors;
                    cert = certificate as X509Certificate2;
                    return true; // record validation result only; don't abort so cert details stay visible
                });
            var swTls = Stopwatch.StartNew();
            var options = new SslClientAuthenticationOptions
            {
                TargetHost = host,
                CertificateRevocationCheckMode = X509RevocationMode.NoCheck,
                ApplicationProtocols = new List<SslApplicationProtocol> { SslApplicationProtocol.Http2, SslApplicationProtocol.Http11 }
            };
            if (protocols != null) options.EnabledSslProtocols = protocols.Value;
            await ssl.AuthenticateAsClientAsync(options, ct).WaitAsync(ProbeTimeout, ct);
            swTls.Stop();
            tlsMs = swTls.ElapsedMilliseconds;
            total.Stop();

            var certNote = cert != null
                ? $"Cert {cert.Subject} | {cert.Issuer} | Expires {cert.NotAfter:yyyy-MM-dd} | Validation: {certErrors}"
                : $"Certificate validation: {certErrors}";
            var alpn = ssl.NegotiatedApplicationProtocol.ToString();
            return new ProbeResult(
                target, "TLS handshake", $"{requestLabel} -> {ip}", null, null,
                ssl.SslProtocol.ToString(),
                $"{ssl.CipherAlgorithm}/{ssl.HashAlgorithm}/{ssl.KeyExchangeAlgorithm}",
                string.IsNullOrWhiteSpace(alpn) ? null : alpn,
                null, null, total.ElapsedMilliseconds, null, tcpMs, tlsMs,
                Truncate(certNote, 220), null);
        }
        catch (Exception ex) when (ex is not OperationCanceledException || !ct.IsCancellationRequested)
        {
            total.Stop();
            return new ProbeResult(target, "TLS handshake", $"{requestLabel} -> {ip}", null, null, null, null, null, null, null,
                total.ElapsedMilliseconds, null, tcpMs, tlsMs, null, Truncate(Flatten(ex), 200));
        }
        finally
        {
            tcp?.Dispose();
        }
    }

    private DiagEnvironment BuildEnvironment(Uri authUri)
    {
        var proxyEnv = new List<string>();
        foreach (var name in new[] { "HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "NO_PROXY", "http_proxy", "https_proxy", "all_proxy", "no_proxy" })
        {
            var v = Environment.GetEnvironmentVariable(name);
            if (!string.IsNullOrEmpty(v)) proxyEnv.Add($"{name}={Redact(v)}");
        }

        string effectiveProxy;
        try
        {
            var proxy = HttpClient.DefaultProxy;
            var p = proxy.GetProxy(authUri);
            effectiveProxy = p == null || proxy.IsBypassed(authUri) ? "Direct" : Redact(p.ToString());
        }
        catch (Exception ex)
        {
            effectiveProxy = $"lookup failed: {ex.Message}";
        }

        var masterHost = Regex.Match(_versionService.MasterUriFormat ?? "", "^https://([^/]+)").Groups[1].Value;
        return new DiagEnvironment(
            System.Runtime.InteropServices.RuntimeInformation.OSDescription,
            System.Runtime.InteropServices.RuntimeInformation.FrameworkDescription,
            System.Runtime.InteropServices.RuntimeInformation.OSArchitecture.ToString(),
            Environment.GetEnvironmentVariable("DOTNET_RUNNING_IN_CONTAINER") == "true",
            AppUpdateService.CurrentVersion.ToString(3),
            _versionService.AppVersion,
            !string.IsNullOrEmpty(_versionService.MasterVersion) && !string.IsNullOrEmpty(_versionService.MasterUriFormat),
            string.IsNullOrEmpty(masterHost) ? null : masterHost,
            proxyEnv.ToArray(),
            effectiveProxy);
    }

    private List<string> BuildHints(List<ProbeResult> probes, DiagEnvironment env, int? clockSkew)
    {
        var hints = new List<string>();
        ProbeResult? Find(string target, string kind, string requestContains) =>
            probes.FirstOrDefault(p => p.Target == target && p.Kind == kind && p.Request.Contains(requestContains));

        bool Is403(ProbeResult? p) => p?.StatusCode == 403;
        bool IsOk(ProbeResult? p) => p?.StatusCode is >= 200 and < 400;

        var api11 = Find("API", "HTTP version", "HTTP/1.1");
        var api20 = Find("API", "HTTP version", "HTTP/2");
        var apiGame = Find("API", "Game-like", "HTTP/2");
        if (Is403(api11) && IsOk(api20))
        {
            hints.Add("HTTP/1.1 rejected but HTTP/2 works: consistent with the known issue; the client already defaults to HTTP/2. If login still fails, attach this report and keep digging.");
        }
        if (IsOk(api11) && IsOk(api20) && Is403(apiGame))
        {
            hints.Add("Bare requests work but the same request with game headers (BestHTTP UA / ortega headers) is rejected: the server may be filtering by request fingerprint. Send this report to the developer for comparison.");
        }

        var tls12Api = Find("API", "TLS handshake", "TLS 1.2");
        var tlsDefaultApi = Find("API", "TLS handshake", "TLS default");
        // Only hint at middlebox interception when the default handshake fails but forced TLS 1.2 works.
        // If the default row negotiated fine, a failed forced-TLS-1.3 row just means the server doesn't offer 1.3.
        if (tlsDefaultApi?.Error != null && tls12Api?.TlsProtocol != null)
        {
            hints.Add("Default TLS handshake to API failed but forced TLS 1.2 succeeded: a proxy, antivirus or legacy middlebox is likely intercepting TLS 1.3. Try disabling the proxy or switching networks.");
        }

        var tlsRows = probes.Where(p => p.Kind == "TLS handshake" && p.Note != null && p.Note.Contains("Validation:") && !p.Note.EndsWith("Validation: None")).ToList();
        if (tlsRows.Count > 0)
        {
            hints.Add($"Certificate validation errors detected ({tlsRows[0].Target} {tlsRows[0].Request}): possible man-in-the-middle proxy, wrong system clock or root CA problem. See the TLS rows for details.");
        }

        var v6 = probes.FirstOrDefault(p => p.Kind == "IPv6");
        if (v6?.Error != null)
        {
            hints.Add($"{v6.Target} IPv6 connection failed: try disabling IPv6 or check the router IPv6 settings.");
        }

        var perIp = probes.Where(p => p.Kind == "Per-IP").ToList();
        if (perIp.Count > 1 && perIp.Any(p => p.StatusCode != 200) && perIp.Any(p => p.StatusCode == 200))
        {
            hints.Add("Different IP nodes of the same hostname give different results: a single bad ELB node may cause intermittent failures. Attach this report when opening an issue.");
        }

        var controls = probes.Where(p => p.Kind == "Control").ToList();
        if (controls.Count > 0 && controls.All(p => p.Error != null) && Is403(api20))
        {
            hints.Add("The control sites (official site / GitHub) are also unreachable: this is a local network egress/proxy problem, not the game servers.");
        }
        else if (controls.Count > 0 && controls.Any(p => IsOk(p)) && (api20?.Error != null || Is403(api20)) && (tls12Api?.TlsProtocol != null))
        {
            hints.Add("Control sites work but the game hostname fails while its TLS handshake succeeds: the local network likely filters this target specifically (SNI/IP). Verify on another network.");
        }

        if (clockSkew is >= 300 or <= -300)
        {
            hints.Add($"Local clock differs from the server time by {clockSkew}s, which can break certificate validation. Please sync the system clock and retry.");
        }

        if (!env.MasterDataReady)
        {
            hints.Add("Master data version info is not ready (MasterVersion/MasterUriFormat missing): a failed login bootstrap probe can also cause login failures. See the Real API row.");
        }

        var authApi = Find("Auth", "Real API", "getDataUri");
        if (authApi != null && (authApi.Error != null || authApi.StatusCode != 200 || !(authApi.Note?.Contains("ortegastatuscode=0") ?? false)))
        {
            hints.Add("The real login bootstrap API (auth getDataUri) is failing: even if the root path works, login will still fail. See the Real API row.");
        }

        if (hints.Count == 0)
        {
            hints.Add("No obvious anomaly found: DNS/TLS/HTTP layers all look fine. If login still fails, attach this report and state which stage fails (login / entering world / automation tasks).");
        }
        return hints;
    }

    private static int? ComputeClockSkewSeconds(List<ProbeResult> probes) =>
        probes.FirstOrDefault(p => p.ClockSkewSeconds != null)?.ClockSkewSeconds;

    private string BuildTextReport(NetworkDiagReport r)
    {
        var sb = new StringBuilder();
        sb.AppendLine("MementoMori network diagnostics report");
        sb.AppendLine($"Generated (UTC): {r.GeneratedAtUtc:yyyy-MM-dd HH:mm:ss}");
        sb.AppendLine($"Tool/game version: {r.Environment.ToolVersion} / {r.Environment.GameAppVersion}");
        sb.AppendLine($"OS: {r.Environment.OsDescription} ({r.Environment.Architecture}) | .NET: {r.Environment.FrameworkDescription} | Running in container: {(r.Environment.RunningInContainer ? "yes" : "no")}");
        sb.AppendLine($"Master data ready: {(r.Environment.MasterDataReady ? "yes" : "no")} | MasterUriHost: {r.Environment.MasterUriHost ?? "-"}");
        sb.AppendLine($"Effective proxy (Auth): {r.Environment.EffectiveProxyForAuth}");
        sb.AppendLine($"Proxy env vars: {(r.Environment.ProxyEnv.Length == 0 ? "(none)" : string.Join("; ", r.Environment.ProxyEnv))}");
        if (r.ClockSkewSeconds != null) sb.AppendLine($"Clock skew (s): {r.ClockSkewSeconds}");

        sb.AppendLine();
        sb.AppendLine("== DNS ==");
        foreach (var d in r.Dns)
        {
            sb.AppendLine(d.Error != null
                ? $"{d.Host}: resolution failed ({d.ResolveMs}ms) {d.Error}"
                : $"{d.Host}: {string.Join(", ", d.Addresses)} ({d.ResolveMs}ms)");
        }

        sb.AppendLine();
        sb.AppendLine("== TLS handshake ==");
        foreach (var p in r.Probes.Where(p => p.Kind == "TLS handshake"))
        {
            sb.AppendLine(p.Error != null
                ? $"{p.Target} {p.Request}: ERR TCP={(p.TcpMs?.ToString() ?? "-")}ms TLS={(p.TlsMs?.ToString() ?? "-")}ms {p.Error}"
                : $"{p.Target} {p.Request}: {p.TlsProtocol} Cipher={p.Cipher} ALPN={p.Alpn ?? "-"} TCP={p.TcpMs}ms TLS={p.TlsMs}ms | {p.Note}");
        }

        sb.AppendLine();
        sb.AppendLine("== HTTP probes ==");
        sb.AppendLine("Target | Type | Request | Status | Actual | ms | Server | CF-Ray | Note/Error");
        foreach (var p in r.Probes.Where(p => p.Kind != "TLS handshake"))
        {
            var code = p.StatusCode?.ToString() ?? "ERR";
            sb.AppendLine($"{p.Target} | {p.Kind} | {p.Request} | {code} | {p.ActualVersion ?? "-"} | {p.ElapsedMs} | {p.Server ?? "-"} | {p.CfRay ?? "-"} | {p.Error ?? p.Note ?? ""}");
        }

        sb.AppendLine();
        sb.AppendLine("== Hints ==");
        foreach (var h in r.Hints) sb.AppendLine($"- {h}");
        sb.AppendLine();
        sb.AppendLine("Please copy or save this text and send it to the developer (the report contains no account credentials; DNS IPs are the local resolver's answers).");
        return sb.ToString();
    }

    private static async ValueTask<Stream> ConnectStreamToAsync(IPAddress ip, int port, CancellationToken ct)
    {
        var socket = new Socket(ip.AddressFamily, SocketType.Stream, ProtocolType.Tcp);
        try
        {
            await socket.ConnectAsync(new IPEndPoint(ip, port), ct);
            return new NetworkStream(socket, ownsSocket: true);
        }
        catch
        {
            socket.Dispose();
            throw;
        }
    }

    private static string? Header(HttpResponseMessage response, string name) =>
        response.Headers.TryGetValues(name, out var values) ? string.Join(", ", values) : null;

    private static async Task<string> ReadSnippetAsync(HttpResponseMessage response, CancellationToken ct)
    {
        try
        {
            await using var stream = await response.Content.ReadAsStreamAsync(ct);
            var buffer = new byte[4096];
            var read = await stream.ReadAsync(buffer, ct);
            if (read == 0) return "";
            var text = Encoding.UTF8.GetString(buffer, 0, read);
            if (text.Contains('\0') || text.Contains('\ufffd')) return ""; // non-UTF8 payload (UTF-16/binary): no snippet
            return Truncate(Regex.Replace(text, @"\s+", " ").Trim(), 60);
        }
        catch
        {
            return "";
        }
    }

    private static string Flatten(Exception ex)
    {
        var parts = new List<string>();
        var first = true;
        for (var e = ex; e != null; e = e.InnerException)
        {
            if (!string.IsNullOrWhiteSpace(e.Message))
            {
                var msg = TranslateKnownMessage(e.Message.Trim());
                // Inner exceptions carry the real cause (e.g. Schannel errors behind a generic
                // "Authentication failed"); keep type + HRESULT (language-neutral) even when the
                // OS-localized message itself has no known translation. Win32Exception also
                // exposes the native error code (the SEC_E_* / WSAErr number), which is the
                // most specific part for TLS failures.
                var prefix = e is System.ComponentModel.Win32Exception win32
                    ? $"{e.GetType().Name}#{win32.NativeErrorCode} (0x{unchecked((uint)e.HResult):X8})"
                    : $"{e.GetType().Name} (0x{unchecked((uint)e.HResult):X8})";
                parts.Add(first ? msg : $"{prefix}: {msg}");
            }
            first = false;
        }
        return string.Join(" | ", parts);
    }

    // OS-level (Schannel/WinSock) messages come back in the system language regardless of
    // CurrentUICulture; translate the common TLS/network ones, keep anything else as-is.
    private static string TranslateKnownMessage(string s) => s
        .Replace("上下文已过期，不能再用了", "The security context has expired and cannot be used")
        .Replace("远程主机强迫关闭了一个现有的连接", "The remote host forcibly closed an existing connection")
        .Replace("由于目标计算机积极拒绝，无法连接", "Connection refused (target actively refused the connection)")
        .Replace("无法找到主机", "Unknown host")
        .Replace("。", ".");

    private static string Redact(string s) => Regex.Replace(s, @":[^:\s@/]+@", ":***@");

    private static string Truncate(string s, int max) => s.Length <= max ? s : s[..max] + "...";
}
