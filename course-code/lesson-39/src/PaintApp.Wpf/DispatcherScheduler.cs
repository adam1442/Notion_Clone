using System.Windows.Threading;
using PaintApp.Core.Threading;

namespace PaintApp.Wpf;

/// <summary>Lesson 34: "run on the UI thread" = Dispatcher.BeginInvoke (asynchronous: the caller, the worker thread, never waits for the UI).</summary>
internal sealed class DispatcherScheduler(Dispatcher dispatcher) : IUiScheduler
{
    public void Post(Action action) => dispatcher.BeginInvoke(DispatcherPriority.Normal, action);
}
