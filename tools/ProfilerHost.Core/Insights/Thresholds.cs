namespace ProfilerHost.Core.Insights;

/// <summary>
/// Every number a rule compares against, in ONE place. They are opinions, not laws: each has a comment saying where it comes from.
/// Keep docs/profiler/INSIGHTS.md in step (the doc lists the same values).
/// </summary>
public static class T
{
    // ---- general
    /// <summary>Shorter recordings say too little (a single GC or one slow click dominates).</summary>
    public const double MinDurationMs = 5_000;
    /// <summary>Above this share of lost events the numbers cannot be trusted (INSIGHTS.md).</summary>
    public const double MaxLostRatio = 0.05;

    // ---- allocation / GC
    /// <summary>Allocation rate that is "a lot" for a desktop app; sustained for AllocHighSeconds (INSIGHTS.md).</summary>
    public const double AllocHighBytesPerSec = 100.0 * 1024 * 1024;
    public const int AllocHighSeconds = 2;
    /// <summary>Gen0 collections per second. Healthy apps do a few per second at most; > 10/s means a very high allocation rate.</summary>
    public const double Gen0PerSecond = 10;
    public const int Gen0MinCount = 30;
    /// <summary>One gen2 per 10 s or more often (INSIGHTS.md).</summary>
    public const double Gen2PerSecond = 0.1;
    public const int Gen2MinCount = 3;
    public const double LohBytesPerSec = 20.0 * 1024 * 1024;
    public const long LohObjectBytes = 85_000;
    public const int LohMinLargeObjects = 10;
    /// <summary>Pause that a user can notice as a stutter (a frame at 60 Hz is 16 ms; 100 ms is the classic "feels slow" limit).</summary>
    public const double LongPauseMs = 100;
    public const double CriticalPauseMs = 500;
    public const double GcShareWarnPercent = 10;
    public const double GcShareCriticalPercent = 20;
    public const int InducedGcMax = 2;
    public const double HealthyGcSharePercent = 3;
    public const double HealthyGcPauseMs = 50;

    // ---- memory
    public const int GrowthMinGen2 = 3;
    public const double GrowthMinRatio = 1.20;
    public const long GrowthMinBytes = 8L * 1024 * 1024;
    public const double HealthyMemoryBand = 0.10;
    public const double NativeGapRatio = 3.0;
    public const long NativeGapMinBytes = 300L * 1024 * 1024;
    public const double LargeTypePercent = 30;

    // ---- UI
    public const double UiBlockedMs = 100;
    public const double UiBlockedCriticalMs = 500;
    public const double UiSyncIoMs = 50;

    // ---- exceptions
    public const double ExceptionsPerSecond = 50;
    public const int ExceptionStormSeconds = 2;
    public const int ExceptionSiteCount = 100;
    public const double HealthyExceptionsPerSecond = 1;

    // ---- threads
    public const double LockWaitWarnPercent = 5;
    public const double HealthyLockPercent = 1;

    // ---- CPU
    public const double HotSpotSelfPercent = 30;
    public const double HotSpotCriticalPercent = 60;
    public const double BusyIdleCpuPercent = 25;
    public const int BusyIdleSeconds = 5;
    public const double UiIdleShare = 0.9;
    public const double WaitMostlyPercent = 80;
    public const double CpuEfficientRunningPercent = 50;

    // ---- startup
    public const double SlowStartMs = 3_000;
    public const double JitSharePercent = 25;
    public const double JitMinMs = 300;
}
