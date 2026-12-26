using System.Buffers;
using System.Runtime.CompilerServices;
using System.Text;
using System.Windows.Threading;
using ShopDemo;

Console.WriteLine($"ShopDemo started (fixed: {Fixes.All})");
var ui = new Dispatcher();
var shop = new ShopWindow(ui);

new Thread(() =>
{
    Thread.Sleep(1000);
    var clock = System.Diagnostics.Stopwatch.StartNew();
    for (var round = 1; clock.Elapsed.TotalSeconds < 900; round++)
    {
        Console.WriteLine($"round {round}");
        ui.Post(shop.ShowSalesReport);    Thread.Sleep(1500);
        ui.Post(shop.ImportPrices);       Thread.Sleep(600);
        ui.Post(shop.ExportOrders);       Thread.Sleep(600);
        ui.Post(shop.OpenProductPage);    Thread.Sleep(300);
        ui.Post(shop.RefreshFromServer);  Thread.Sleep(1200);
        if (!ShopDemo.Fixes.All) ui.Post(shop.SyncStock); Thread.Sleep(900);
        if (!ShopDemo.Fixes.All && round % 3 == 1) ui.Post(shop.LoadThumbnails);
    }
    ui.Shutdown();
}) { IsBackground = true, Name = "User" }.Start();

ui.Run();
