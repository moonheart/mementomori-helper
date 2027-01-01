using MementoMori.Api.Handlers;
using MementoMori.Api.Services;

namespace MementoMori.Api.Autopilot;

/// <summary>
/// Autopilot 的装备继承步骤: 复用现有的圣装/魔装继承 Handler.
/// </summary>
[RegisterTransient]
[AutoConstructor]
public partial class AutoInheritanceHandler : IGameActionHandler
{
    private readonly LegendInheritanceHandler _legend;
    private readonly MatchlessInheritanceHandler _matchless;
    private readonly AutopilotCapabilityService _capabilities;
    public string ActionName => "Equip inheritance";

    public async Task ExecuteAsync(AccountContext context)
    {
        var config = AutopilotExecutionContext.Config
                     ?? await _capabilities.GetNormalizedConfigAsync(context.AccountInfo.UserId);
        var kinds = config.StepOptions.AutoInheritance.Kinds;
        if (kinds.Contains("Legend")) await _legend.ExecuteAsync(context);
        if (kinds.Contains("Matchless")) await _matchless.ExecuteAsync(context);
    }
}
