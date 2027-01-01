using MementoMori.Api.Autopilot;
using MementoMori.Api.Models;

namespace MementoMori.Api.Automation;

/// <summary>
/// 账号级统一自动化策略集合: 每日收菜、定时收菜、自动成长、限时玩法及用户自定义策略全部统一为 AutomationRoutine。
/// </summary>
public sealed class AutomationRoutineSet
{
    public const string SettingKey = "routines";
    public const int CurrentVersion = 1;

    public int Version { get; set; } = CurrentVersion;
    public List<AutomationRoutine> Routines { get; set; } = new();
}

/// <summary>
/// 单条自动化策略 = 触发时间 (Cron) + 有序动作列表 + 策略独立参数。
/// 开箱白名单 (ItemsConfig) 与角色保护名单 (CharacterProtectionService) 仍全局共享。
/// </summary>
public sealed class AutomationRoutine
{
    public string Id { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    /// <summary>内置策略的多语言标题 Key; 用户重命名后可清空以显示 Name。</summary>
    public string? NameKey { get; set; }
    /// <summary>分类: routine (收菜) | growth (成长) | timed (限时玩法) | custom (自定义)</summary>
    public string Category { get; set; } = "custom";
    public bool Enabled { get; set; } = true;
    public string Cron { get; set; } = "0 30 * ? * *";
    /// <summary>按顺序执行的 ActionKey 列表（支持任意已注册的 IGameActionHandler）。</summary>
    public List<string> Steps { get; set; } = new();
    /// <summary>推图/爬塔后追加重跑的成长步骤（仅对 Steps 中已包含的可重复步骤生效）。</summary>
    public List<string> RepeatAfterClimb { get; set; } = new();
    /// <summary>执行完成后是否记录成长进度快照（用于首页/成长曲线）。</summary>
    public bool RecordSnapshot { get; set; }
    /// <summary>本策略独立的步骤参数。</summary>
    public AutopilotStepOptions StepOptions { get; set; } = new();
    /// <summary>可选: 对设置页账号默认配置进行策略级覆写 (null = 自动继承账号默认配置)。</summary>
    public RoutineActionOverrides? ActionOverrides { get; set; }
    /// <summary>来源模板 ID（仅用于标识展示）。</summary>
    public string? TemplateId { get; set; }
}

/// <summary>
/// 策略级可选覆写: 仅当某项非 null 时覆盖设置页的账号默认配置；为 null 时自动继承账号默认。
/// </summary>
public sealed class RoutineActionOverrides
{
    public GameConfig.LocalRaidConfig? LocalRaid { get; set; }
    public PvpOption? ArenaPvp { get; set; }
    public PvpOption? LegendLeague { get; set; }
}

public sealed record RoutineActionCatalogItem(
    string Key,
    string Category,
    bool HasOptions,
    bool Repeatable,
    bool Risky,
    bool SupportsOverride = false,
    string? SettingsTab = null);

public sealed record RoutineTemplateInfo(
    string Id,
    string Category,
    string Risk,
    string NameKey,
    string DescriptionKey,
    string DefaultCron,
    List<string> Steps,
    List<string> RepeatAfterClimb,
    bool RecordSnapshot,
    AutopilotStepOptions? StepOptions = null);
