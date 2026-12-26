namespace ProfilerPlayground.Scenarios;

/// <summary>One button of the main window. Run(fix) is called on the UI thread.</summary>
public sealed record Scenario(string Id, string Title, string Description, Func<bool, Task> Run);

public static class ScenarioList
{
    public static IReadOnlyList<Scenario> All { get; } =
    [
        new("slow-report", "Slow report", "Building a report makes the window stop responding.", SlowReport.RunAsync),
        new("leaky-window", "Leaky window", "Closed preview windows stay in memory.", LeakyWindow.RunAsync),
        new("forgotten-timer", "Timer that never stops", "Removed panels keep ticking.", ForgottenTimer.RunAsync),
        new("allocation-storm", "Allocation storm", "Creates a lot of garbage every second.", AllocationStorm.RunAsync),
        new("exception-flow", "Exceptions as control flow", "Uses try/catch to test for numbers.", ExceptionControlFlow.RunAsync),
        new("sync-over-async", "Waiting on async code", "Blocks the window while data loads.", SyncOverAsync.RunAsync),
        new("healthy", "Healthy baseline", "The same kind of work, done well.", HealthyBaseline.RunAsync),
    ];
}
