using System.Buffers;
using System.Runtime.CompilerServices;
using System.Text;
using System.Windows.Threading;

namespace ShopDemo;

record Order(int Id, int CustomerId, decimal Total);
record Customer(int Id, string Name);

class ShopWindow(Dispatcher ui)
{
    readonly List<Customer> _customers = Enumerable.Range(0, 9000).Select(i => new Customer(i, "Customer " + i)).ToList();
    readonly List<Order> _orders = Enumerable.Range(0, 12000).Select(i => new Order(i, i * 7 % 9000, i % 500)).ToList();

    // Button "Sales report"
    [MethodImpl(MethodImplOptions.NoInlining)]
    public void ShowSalesReport()
    {
        if (Fixes.All) Task.Run(() => JoinOrdersFast());
        else JoinOrdersSlow();
    }

    [MethodImpl(MethodImplOptions.NoInlining)]
    decimal JoinOrdersSlow()

    {
        decimal sum = 0;
        for (var pass = 0; pass < 3; pass++)
            foreach (var order in _orders)
                if (FindCustomer(order.CustomerId) != null) sum += order.Total;
        return sum;
    }

    [MethodImpl(MethodImplOptions.NoInlining)]
    Customer FindCustomer(int id)
    {
        foreach (var c in _customers)      // linear search for every order
            if (c.Id == id) return c;
        return null;
    }

    [MethodImpl(MethodImplOptions.NoInlining)]
    decimal JoinOrdersFast()
    {
        var byId = _customers.ToDictionary(c => c.Id);
        decimal sum = 0;
        foreach (var order in _orders)
            if (byId.ContainsKey(order.CustomerId)) sum += order.Total;
        return sum;
    }

    // Button "Import prices": half of the lines are not numbers
    [MethodImpl(MethodImplOptions.NoInlining)]
    public void ImportPrices()
    {
        for (var i = 0; i < 1500; i++)
        {
            var line = i % 2 == 0 ? i.ToString() : "n/a";
            if (Fixes.All) int.TryParse(line, out _);
            else ParsePrice(line);
        }
    }

    [MethodImpl(MethodImplOptions.NoInlining)]
    static int ParsePrice(string line)
    {
        try { return int.Parse(line); }
        catch (FormatException) { return 0; }   // exceptions as control flow
    }

    // Button "Export orders"
    [MethodImpl(MethodImplOptions.NoInlining)]
    public void ExportOrders()
    {
        if (Fixes.All) Task.Run(() => BuildCsvFast());
        else BuildCsvSlow();
    }

    [MethodImpl(MethodImplOptions.NoInlining)]
    int BuildCsvSlow()
    {
        var csv = "";
        foreach (var o in _orders.Take(2500))
            csv += o.Id + ";" + o.CustomerId + ";" + o.Total + "\n";   // a new big string each time
        for (var i = 0; i < 300; i++)
        {
            var buffer = new byte[200_000];       // large object every time
            buffer[0] = 1;
        }
        GC.Collect();                             // "to free memory"
        return csv.Length;
    }

    [MethodImpl(MethodImplOptions.NoInlining)]
    int BuildCsvFast()
    {
        var csv = new StringBuilder(64_000);
        foreach (var o in _orders.Take(2500))
            csv.Append(o.Id).Append(';').Append(o.CustomerId).Append(';').Append(o.Total).Append('\n');
        var buffer = ArrayPool<byte>.Shared.Rent(200_000);
        for (var i = 0; i < 300; i++) buffer[0] = 1;
        ArrayPool<byte>.Shared.Return(buffer);
        return csv.Length;
    }

    // Button "Product page": opens a page and closes it again
    [MethodImpl(MethodImplOptions.NoInlining)]
    public void OpenProductPage()
    {
        for (var i = 0; i < 10; i++)
        {
            var page = new ProductPage();
            page.Close();
        }
    }

    // Button "Sync stock": workers hold a lock, the UI thread waits for it
    readonly object _stockLock = new();

    [MethodImpl(MethodImplOptions.NoInlining)]
    public void SyncStock()
    {
        for (var i = 0; i < 3; i++)
            new Thread(UpdateStockInBackground) { IsBackground = true, Name = "Stock " + i }.Start();
        Thread.Sleep(20);
        ReadStock();                               // UI thread needs the same lock
    }

    [MethodImpl(MethodImplOptions.NoInlining)]
    void UpdateStockInBackground()
    {
        lock (_stockLock) Thread.Sleep(150);        // slow work inside the lock
    }

    [MethodImpl(MethodImplOptions.NoInlining)]
    int ReadStock()
    {
        lock (_stockLock) return _orders.Count;
    }

    // Button "Load thumbnails": blocks many thread-pool threads
    [MethodImpl(MethodImplOptions.NoInlining)]
    public void LoadThumbnails()
    {
        for (var i = 0; i < 40; i++) Task.Run(DownloadThumbnailBlocking);
    }

    [MethodImpl(MethodImplOptions.NoInlining)]
    static void DownloadThumbnailBlocking() => Task.Delay(700).Wait();

    // Button "Refresh"
    [MethodImpl(MethodImplOptions.NoInlining)]
    public async void RefreshFromServer()
    {
        if (Fixes.All) await DownloadAsync();
        else DownloadAsync().Wait();              // blocks the UI thread
    }

    static Task DownloadAsync() => Task.Delay(900);
}

static class Theme
{
    public static event EventHandler Changed;
    public static void Raise() => Changed?.Invoke(null, EventArgs.Empty);
}

class ProductPage
{
    readonly byte[] _picture = new byte[20_000];

    public ProductPage() => Theme.Changed += OnThemeChanged;

    void OnThemeChanged(object sender, EventArgs e) => _picture[0] = 0;

    public void Close()
    {
        if (Fixes.All) Theme.Changed -= OnThemeChanged;
    }
}
