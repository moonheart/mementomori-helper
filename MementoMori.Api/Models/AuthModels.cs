using TypeGen.Core.TypeAnnotations;

namespace MementoMori.Api.Models;

[ExportTsClass]
/// <summary>
/// 账号信息 DTO
/// </summary>
public class AccountDto
{
    public long UserId { get; set; }
    public string ClientKey { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public bool IsLoggedIn { get; set; }
    public DateTime? LastLoginTime { get; set; }
    public long? CurrentWorldId { get; set; }
    /// <summary>有值 = 这是另一个账号在固定世界单独跑的角色, 登录游戏用这个 UserId</summary>
    public long? GameUserId { get; set; }
}

[ExportTsClass]
public class AddAccountRequest
{
    public long UserId { get; set; }
    public string ClientKey { get; set; } = string.Empty;
    public string? Name { get; set; }
}
