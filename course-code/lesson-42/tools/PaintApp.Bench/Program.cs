using BenchmarkDotNet.Configs;
using BenchmarkDotNet.Jobs;
using BenchmarkDotNet.Running;
using BenchmarkDotNet.Toolchains.InProcess.Emit;
using PaintApp.Bench;

// Lesson 42. Two modes, one set of scenarios (PaintApp.Core.Perf.PerfCatalog):
//   lab …  the in-process lab: quick, deterministic bytes, JSON baselines, exit code for CI (default)
//   bdn …  BenchmarkDotNet: slower, statistically careful; the rest of the arguments go to BenchmarkDotNet
if (args.Length > 0 && args[0] == "bdn")
{
    // InProcessEmit: no generated project is built (the generated-project toolchain must know the runtime moniker; ours is .NET 11).
    IConfig config = DefaultConfig.Instance.AddJob(Job.ShortRun.WithToolchain(InProcessEmitToolchain.Instance));
    BenchmarkSwitcher.FromAssembly(typeof(BrushBenchmarks).Assembly).Run(args[1..], config);
    return 0;
}

return LabCommand.Run(args is ["lab", ..] ? args[1..] : args);
