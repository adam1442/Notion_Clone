import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson25b.code";

const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson25b: Lesson = {
  id: "25b-main-window",
  order: 25.1,
  title: "پنجره‌ی اصلی: ابزارها، لایه‌ها، آرت‌بورد، زوم/پن، سند جدید، رنگ با PixiEditor.ColorPicker و Export",
  subtitle:
    "همه‌ی Coreهای ۱۷ تا ۲۵ به یک برنامه‌ی واقعی وصل می‌شوند: جعبه‌ابزار (براش، پاک‌کن، Smudge، انتخاب، شکل‌ها، Pan/Zoom، Move، Transform، آرت‌بورد)، پنل لایه‌ی درختی، دیالوگ سند جدید با اندازه‌های آماده، پریست‌ها، دیالوگ Export و انتخاب رنگ با بسته‌ی PixiEditor.ColorPicker. نقاشی با `CpuStrokeRunner` روی لایه‌ی CPU و نمایش با `WriteableBitmap`.",
  minutes: 180,
  tags: ["wpf", "main window", "toolbox", "layers panel", "artboards", "zoom/pan", "new document", "PixiEditor.ColorPicker", "CpuStrokeRunner", "WriteableBitmap", "compiled-not-run"],
  problem: {
    story: [
      "تا درس ۲۴ تقریباً هر قطعه‌ی برنامه (لایه، گروه، ماسک، انتخاب، Transform، آرت‌بورد، وکتور، Smudge، پریست) در Core ساخته و تست شده بود، اما `MainWindow` همچنان همان پنجره‌ی درس ۸ بود: یک بوم OpenGL و چند اسلایدر. هیچ ابزاری برای انتخاب، شکل، Pan، لایه‌ی جدید، سند با اندازه‌ی دلخواه یا Export روی صفحه نبود. این درس «چسب» است: هر تصمیمی که ممکن بود در Core و تست‌پذیر گذاشته شد؛ فقط وصل‌کردن به کنترل‌های WPF در پنجره ماند.",
      "**بررسی معماری براش (پیش از درس).** روش و نتیجه مثل درس ۲۵: جدول وضعیت + ۶۲۱ تست سبز + خواندن APIهای `CpuStrokeRaster`/`StrokeSession`/`BrushSettings`/`SmudgeBrush`. همه‌ی پارامترهای نقشه (گروه ۱ تا ۱۰) پشتیبانی می‌شوند و Refactor لازم نبود. تنها شکاف: `CpuStrokeRaster` فقط «کل بوم» را به رنگ تبدیل می‌کرد؛ برای پیش‌نمایش زنده‌ی ناحیه‌ای متد `PreviewPremultiplied(opacity, rect)` اضافه شد (یک متد، بدون تغییر رفتار قبلی).",
      "**تصمیم مهم: نمایش روی CPU.** مسیر GPU (`GpuTreeCompositor`، `GpuSmudge`) هنوز آرت‌بورد ندارد یا نوشته نشده و روی GPU اجرا نشده است. پس پنجره‌ی اصلی مستقیم از Core تست‌شده‌ی CPU استفاده می‌کند: `ArtboardCompositor` برای ترکیب، `CpuStrokeRunner` برای نقاشی، و `WriteableBitmap` برای نمایش. مسیر OpenGL در پروژه‌ی Rendering می‌ماند (درس ۲۶).",
      "**رنگ:** طبق درخواست هر جا رنگ لازم است، بسته‌ی PixiEditor.ColorPicker استفاده شده: رنگ پیش‌زمینه/پس‌زمینه (دو `PortableColorPicker`)، تب Color (`StandardColorPicker` متصل به همان رنگ پیش‌زمینه)، رنگ زمینه‌ی سند جدید، رنگ Matte در Export، پس‌زمینه‌ی آرت‌بورد و رنگ Fill/Stroke پنل شکل‌ها.",
      "**هشدار صداقت (مهم).** در این محیط (لینوکس) **هیچ چیز از UI اجرا نشد**. همه‌ی XAML و C# با `dotnet build -warnaserror` (با `EnableWindowsTargeting`) فقط **کامپایل** شد. منطق Core پشت آن (۶۹ تست جدید در درس‌های ۲۵ و ۲۵ب (۲۶ + ۴۳)) اجرا و تست شد. فهرست آنچه اجرا نشده در بخش «بدهی‌ها».",
    ],
    goals: [
      "جعبه‌ی ابزار: Move، Pan، Zoom، سه ابزار انتخاب، Brush، Eraser، Smudge، شش ابزار شکل، Artboard، Transform (Pen فقط در کاتالوگ؛ غیرفعال).",
      "سند جدید با اندازه‌های آماده (HD، 4K، A4/A3/A5 در dpiهای مختلف…)، اندازه‌ی دلخواه، چرخش، رنگ زمینه، آرت‌بورد کامل‌بوم.",
      "پنل لایه‌ها (درخت): افزودن/حذف لایه و گروه، ترتیب، دید، قفل، شفافیت، Blend، ماسک، تغییر نام؛ پنل آرت‌بوردها.",
      "زوم با چرخ ماوس حول مکان اشاره‌گر، Pan با Space/دکمه‌ی وسط/ابزار Hand، Fit و 100٪.",
      "پریست‌ها، ساخت نوک از انتخاب، Smudge با Strength، پنل‌های پارامتر براش.",
      "Export یک آرت‌بورد یا همه (PNG/JPEG)، ذخیره/بازکردن `.paintdoc`.",
    ],
  },
  prerequisites: [
    "درس‌های ۱۷ تا ۲۵ (لایه‌ها، ذخیره، Smudge، انتخاب، Transform، آرت‌بورد، وکتور، Export)",
    "درس ۱۶ (پریست و `PresetPanel`) و درس ۸ تا ۱۴ (پنل‌های پارامتر)",
    "آشنایی پایه با WPF/XAML",
  ],
  solutions: [
    {
      name: "راه‌حل الف: بوم OpenGL (`GLWpfControl`) + ترکیب‌کننده‌ی GPU",
      description: "ادامه‌ی مسیر درس ۸: لایه‌ها روی GPU، نمایش با OpenGL.",
      pros: ["سریع برای بوم‌های بزرگ", "سازگار با مسیر شیدرها"],
      cons: ["`GpuTreeCompositor` آرت‌بورد ندارد و `GpuSmudge` نوشته نشده؛ ابزارهای Core تست‌شده را نمی‌توان مستقیم وصل کرد", "هیچ شیدری روی GPU اجرا نشده؛ خطای وصل‌کردن را نمی‌توان از خطای شیدر جدا کرد"],
    },
    {
      name: "راه‌حل ب: ترکیب CPU + `WriteableBitmap` با به‌روزرسانی ناحیه‌ای (انتخاب شد)",
      description: "`DocumentRaster` فقط مستطیل تغییرکرده را از `ArtboardCompositor` می‌سازد (موازی روی ردیف‌ها)؛ نقاشی با `CpuStrokeRunner`.",
      pros: ["همه‌ی منطق قبلی (۶۹۰ تست) بی‌تغییر استفاده می‌شود", "پنجره روی هر ویندوزی بدون وابستگی OpenGL کار می‌کند", "Undo/Redo، آرت‌بورد، ماسک و Blend همه فعال‌اند"],
      cons: ["برای بوم‌های خیلی بزرگ کند است؛ Undo کل بوم را دوباره می‌سازد", "`CpuStrokeRaster` برای هر ضربه یک بافر هم‌اندازه‌ی بوم می‌سازد (درس ۲۶)"],
      chosen: true,
    },
    {
      name: "راه‌حل پ: هر لایه یک `Image` در درخت بصری WPF",
      description: "WPF خودش ترکیب کند.",
      pros: ["بدون کد ترکیب"],
      cons: ["Blend Mode، ماسک، Pass Through و کلیپ آرت‌بورد ما را ندارد", "نتیجه‌ی ترکیب با Export فرق می‌کند"],
    },
  ],
  decision:
    "راه‌حل ب. دلیل: تنها راهی که همه‌ی قابلیت‌های ساخته‌شده را همین امروز و با کد تست‌شده زنده می‌کند. ضعف سرعت را با ناحیه‌ی تغییرکرده، موازی‌سازی و (در درس ۲۶) بهینه‌سازی جبران می‌کنیم؛ مسیر GPU کنار می‌ماند و حذف نشده است.",
  design: {
    text: [
      "**چه چیز در Core است (تست‌شده):** `DocumentPresets`/`NewDocumentSpec`/`DocumentFactory` (سند جدید)، `ToolCatalog` (فهرست ابزار، کلید میان‌بر، چرخه‌ی Shift+کلید)، `ViewportMath` (زوم حول نقطه: `c = (P − O)/z`، `O′ = P − c·z′`)، `ShapeDrag` (Shift = مربع/دایره یا زاویه‌ی ۴۵°، Alt = از مرکز)، `DocumentRaster` (BGRA + شطرنجی)، `ColorPair`، `CpuStrokeRunner`.",
      "**چه چیز در WPF است (فقط کامپایل):** `MainWindow` (چهار فایل partial)، `LayerTreePanel`، سه دیالوگ، `ColorSync` و `Theme.xaml`. هر دستور WPF به یک تابع Core می‌رسد؛ هیچ قاعده‌ی کسب‌وکاری در Code-behind نیست.",
      "**`CpuStrokeRunner`:** شروع: عکس کامل لایه ذخیره می‌شود (`_original`). هر دسته نقطه ⇒ dabها در `CpuStrokeRaster` رسم می‌شوند و مستطیل لمس‌شده **از روی نسخه‌ی اصلی** دوباره ترکیب می‌شود (هیچ‌وقت روی حالت قبلاً ترکیب‌شده نه، وگرنه دو بار blend می‌شود). پایان: اصل پیکسل‌ها برمی‌گردد و `LayerPainter.Commit` نتیجه‌ی دقیق (wet edges، build-up…) را یک‌بار می‌نویسد؛ `SelectionClip.Restrict` اثر را به انتخاب محدود می‌کند و یک `PixelPatchCommand` می‌ماند = یک گام Undo. Smudge درجا کار می‌کند و `SmudgeEngine` خودش فرمان را می‌دهد.",
      "**ترتیب رویدادهای ورودی:** ماوس (`StylusDevice == null`) و قلم جدا گرفته می‌شوند تا ضربه دو بار شمرده نشود؛ هر دو به `PointerDown/Move/Up` می‌رسند که ابزار فعلی را اجرا می‌کند. فشار قلم از `StylusPoint.PressureFactor` و `PressureSmoother` می‌آید (آزموده‌نشده روی قلم واقعی).",
      "**نمایش و زوم:** بیت‌مپ ۹۶ dpi است (۱ پیکسل = ۱ DIP). زوم/پن فقط یک `MatrixTransform` روی `Image` است؛ از ۲۰۰٪ به بالا `NearestNeighbor` (پیکسل‌های واضح). لایه‌ی `Overlay` در **فضای صفحه** رسم می‌شود تا خط‌ها در هر زوم یک پیکسل ضخامت داشته باشند.",
      "**Undo و بازرسم:** `History.Changed` بوم را کامل بازسازی می‌کند، مگر کدی که خودش ناحیه را تازه کرده باشد (`Quiet`). پس ضربه‌ی قلم فقط مستطیل خودش را بازرسم می‌کند.",
    ],
    diagram: `MainWindow (WPF, فقط کامپایل)
 ├─ ToolCatalog ─ کلیدها
 ├─ PointerDown/Move/Up ──► CpuStrokeRunner ─► CpuLayerSurface ─┐
 │                      ├─► SelectionState / ShapeDrag+VectorRenderer
 │                      ├─► ArtboardEditor / LayerTransform
 ├─ LayerTreePanel ─────────► LayerTreeEditor (Undo)             │
 ├─ PortableColorPicker ───► ColorPair                           │
 └─ WriteableBitmap ◄── DocumentRaster.Refresh(rect) ◄───────────┘
                         (ArtboardCompositor.FlattenPixel)`,
    diagramCaption: "پنجره‌ی اصلی فقط ورودی را به Core می‌دهد و مستطیل تغییرکرده را روی بیت‌مپ می‌نویسد.",
  },
  steps: [
    {
      title: "گام ۱: بسته‌ها",
      body: [
        "`PixiEditor.ColorPicker` نسخه‌ی `3.4.2.3` (NuGet) به `Directory.Packages.props` و پروژه‌ی Wpf اضافه شد. نام فضا `ColorPicker` و کنترل‌ها `StandardColorPicker` و `PortableColorPicker` هستند (README رسمی بسته). رویداد `ColorChanged` و ویژگی‌های `SelectedColor` و `ColorState` از همان README است؛ تم تیره‌ی آن با `DefaultColorPickerStyle.xaml` در `App.xaml` بارگذاری شد.",
      ],
      files: [
        f("Directory.Packages.props", "فقط یک خط PackageVersion اضافه شد."),
        f("src/PaintApp.Wpf/PaintApp.Wpf.csproj", "فقط PackageReference تازه."),
      ],
      callouts: [{ kind: "unverified", title: "آزموده نشده", text: "که ظاهر تم PixiEditor روی .NET 11 درست نمایش داده می‌شود دیده نشد؛ فقط کامپایل XAML موفق بود." }],
    },
    {
      title: "گام ۲: Core پنجره (سند جدید، ابزارها، زوم، شکل، رنگ، صفحه‌نمایش)",
      body: [
        "شش فایل کوچک و کاملاً تست‌پذیر. مثال: اندازه‌ی A4 در ۳۰۰ dpi برابر `round(210/25.4·300) × round(297/25.4·300) = 2480 × 3508` است و تست آن را می‌سنجد. `NewDocumentSpec.Validate` سقف هر ضلع (۱۶۳۸۴) و سقف ۶۴ میلیون پیکسل را اعمال می‌کند چون هر لایه‌ی CPU چهار بایت بر پیکسل است.",
      ],
      files: [
        f("src/PaintApp.Core/App/NewDocumentSpec.cs", "فایل جدید."),
        f("src/PaintApp.Core/App/ToolCatalog.cs", "فایل جدید."),
        f("src/PaintApp.Core/App/ViewportMath.cs", "فایل جدید."),
        f("src/PaintApp.Core/App/ShapeDrag.cs", "فایل جدید."),
        f("src/PaintApp.Core/App/ColorPair.cs", "فایل جدید."),
        f("src/PaintApp.Core/App/DocumentRaster.cs", "فایل جدید."),
      ],
    },
    {
      title: "گام ۳: نقاشی زنده روی لایه (`CpuStrokeRunner`)",
      body: [
        "یک متد به `CpuStrokeRaster` اضافه شد (کل فایل آمده؛ بقیه بدون تغییر). `CpuStrokeRunner` همه‌ی ابزارهای نقطه‌ای را یکسان اجرا می‌کند: براش، پاک‌کن (همان براش با `Mode = Erase`)، و Smudge (`SmudgeEngine`).",
      ],
      files: [
        f("src/PaintApp.Core/Preview/CpuStrokeRaster.cs", "تغییر: متد `PreviewPremultiplied(opacity, rect)`."),
        f("src/PaintApp.Core/App/CpuStrokeRunner.cs", "فایل جدید."),
      ],
    },
    {
      title: "گام ۴: تست‌های Core",
      body: ["۴۳ تست: اندازه‌ها و سقف‌ها، چرخه‌ی کلید میان‌بر، ثابت‌ماندن نقطه‌ی زیر اشاره‌گر هنگام زوم (حتی با clamp)، Shift/Alt شکل‌ها، شطرنجی و ترتیب BGR، جفت رنگ، و `CpuStrokeRunner` (Undo/Redo، پیش‌نمایش، تعیین‌گرایی با seed، پاک‌کن، لایه‌ی قفل/پنهان، انتخاب، لغو، Smudge)."],
      files: [f("tests/PaintApp.Core.Tests/AppShellTests.cs", "فایل جدید.")],
    },
    {
      title: "گام ۵: تم، `App.xaml` و `ColorSync`",
      body: [
        "`ColorSync.Link` یک `PortableColorPicker` را با جعبه‌ی هگز `#RRGGBBAA` همگام می‌کند. چرا؟ پنل‌های درس ۲۲ و ۲۳ همین جعبه‌های متنی را می‌خوانند و تست‌های Core دور آن‌ها نوشته شده؛ به‌جای بازنویسی پنل، یک سوییچ رنگ کنارش گذاشتیم و متن همچنان راه صفحه‌کلید است.",
      ],
      files: [
        f("src/PaintApp.Wpf/ColorSync.cs", "فایل جدید."),
        f("src/PaintApp.Wpf/App.xaml", "تغییر: ادغام `DefaultColorPickerStyle` و `Theme.xaml`."),
        f("src/PaintApp.Wpf/Theme.xaml", "فایل جدید."),
      ],
    },
    {
      title: "گام ۶: دیالوگ‌ها (سند جدید، Export، پرسش نام)",
      body: ["اعتبارسنجی داخل Core است (`NewDocumentSpec.Validate`، `ExportOptions.Validate`)؛ دیالوگ‌ها فقط پیام را نشان می‌دهند. دکمه‌ی «Create» تا زمانی که مشخصات معتبر نیست غیرفعال است."],
      files: [
        f("src/PaintApp.Wpf/Dialogs/PromptDialog.cs", "فایل جدید."),
        f("src/PaintApp.Wpf/Dialogs/NewDocumentDialog.xaml", "فایل جدید."),
        f("src/PaintApp.Wpf/Dialogs/NewDocumentDialog.xaml.cs", "فایل جدید."),
        f("src/PaintApp.Wpf/Dialogs/ExportDialog.xaml", "فایل جدید."),
        f("src/PaintApp.Wpf/Dialogs/ExportDialog.xaml.cs", "فایل جدید."),
      ],
    },
    {
      title: "گام ۷: پنل لایه‌ی درختی و پنل‌های آرت‌بورد/شکل با انتخاب‌گر رنگ",
      body: [
        "پنل درس ۱۷ (`LayerPanel`) به `LayerStack` تخت وصل بود. پنل جدید روی `LayerTreeEditor` کار می‌کند؛ عمق گره‌ها با حاشیه نشان داده می‌شود و فهرست «بالاترین لایه اول» است. هر عمل یک گام Undo است چون از `LayerTreeEditor` می‌گذرد. دو پنل موجود (`ArtboardPanel`، `VectorPanel`) فقط یک انتخاب‌گر رنگ کنار جعبه‌ی هگز گرفتند (کل فایل‌ها آمده‌اند).",
      ],
      files: [
        f("src/PaintApp.Wpf/Panels/LayerTreePanel.xaml", "فایل جدید."),
        f("src/PaintApp.Wpf/Panels/LayerTreePanel.xaml.cs", "فایل جدید."),
        f("src/PaintApp.Wpf/Panels/ArtboardPanel.xaml", "تغییر: `PortableColorPicker` برای پس‌زمینه."),
        f("src/PaintApp.Wpf/Panels/ArtboardPanel.xaml.cs", "تغییر: `ColorSync.Link` در سازنده."),
        f("src/PaintApp.Wpf/Panels/VectorPanel.xaml", "تغییر: انتخاب‌گر Fill و Stroke."),
        f("src/PaintApp.Wpf/Panels/VectorPanel.xaml.cs", "تغییر: `ColorSync.Link` ×۲."),
      ],
    },
    {
      title: "گام ۸: `MainWindow`",
      body: [
        "چهار فایل partial: `MainWindow.xaml` (چیدمان: منو، نوار گزینه‌ها، جعبه‌ابزار + دو رنگ، بوم، تب‌های راست، نوار وضعیت)، `MainWindow.xaml.cs` (چرخه‌ی عمر سند، بیت‌مپ، زوم، ویرایش، رنگ‌ها)، `MainWindow.Brush.cs` (برش برای هر ابزار)، `MainWindow.Tools.cs` (ورودی، ابزارها، overlay، کلیدها) و `MainWindow.Files.cs` (جدید/باز/ذخیره/Export). نکته‌های طراحی:",
        "• `BrushForTool()` برای هر ضربه یک **کپی** از براش می‌سازد؛ تنظیم Smudge و Erase روی کپی است و براش زنده (که پنل‌ها ویرایش می‌کنند) دست‌نخورده می‌ماند.",
        "• اعمال پریست `BrushPanels` را دوباره می‌سازد چون `ParameterPanel.Bind` پارامترها را هنگام Loaded می‌گیرد.",
        "• میان‌بر حرف‌ها فقط وقتی کار می‌کنند که فوکوس روی `TextBox`/`ComboBox` نیست؛ `Shift+کلید` بین ابزارهای هم‌کلید می‌چرخد (مثلاً `U`: مستطیل، گرد، بیضی، چندضلعی، ستاره، خط).",
        "• `Esc` ضربه یا Transform را لغو می‌کند؛ `[` و `]` اندازه را ±۱۵٪ می‌کنند؛ `X`/`D` رنگ‌ها را عوض/بازنشانی می‌کنند.",
      ],
      files: [
        f("src/PaintApp.Wpf/MainWindow.xaml", "بازنویسی کامل (قبلاً GLWpfControl)."),
        f("src/PaintApp.Wpf/MainWindow.xaml.cs", "بازنویسی کامل."),
        f("src/PaintApp.Wpf/MainWindow.Brush.cs", "بازنویسی؛ همان `IBrushHost.Brush` + منطق براش هر ابزار."),
        f("src/PaintApp.Wpf/MainWindow.Tools.cs", "فایل جدید."),
        f("src/PaintApp.Wpf/MainWindow.Files.cs", "فایل جدید."),
      ],
      callouts: [
        { kind: "unverified", title: "اجرا نشده", text: "هیچ‌یک از این فایل‌ها روی ویندوز اجرا نشد: رفتار قلم، سرعت `WritePixels` روی بوم بزرگ، همگام‌سازی `ColorState` میان `StandardColorPicker` و `PortableColorPicker`، و ظاهر نهایی تم فقط از روی مستندات استنباط شده‌اند." },
        { kind: "tip", title: "کجا بروید اگر اجرا شد و خراب بود", text: "اول `Status(...)` نوار پایین (دلیل رد ضربه)، سپس `CpuStrokeRunner` در تست `Runner_*` را با همان ورودی بازتولید کنید؛ اگر تست سبز است مشکل از سیم‌کشی WPF است." },
      ],
    },
  ],
  changes: [
    "جدید در Core: `App/NewDocumentSpec.cs`، `ToolCatalog.cs`، `ViewportMath.cs`، `ShapeDrag.cs`، `ColorPair.cs`، `DocumentRaster.cs`، `CpuStrokeRunner.cs`؛ تست `AppShellTests.cs` (۴۳ تست).",
    "**تغییر در فایل‌های موجود Core: فقط `Preview/CpuStrokeRaster.cs`** (یک متد عمومی اضافه شد؛ هیچ رفتار قبلی تغییر نکرد).",
    "WPF: `MainWindow` بازنویسی شد؛ `MainWindow.Brush.cs` نگه داشته شد (همان `IBrushHost`)؛ `App.xaml`، `Theme.xaml`، `ColorSync.cs`، `Dialogs/*`، `Panels/LayerTreePanel.*` جدید؛ `ArtboardPanel` و `VectorPanel` یک انتخاب‌گر رنگ گرفتند. `GLWpfControl` دیگر در `MainWindow` نیست (پروژه‌ی Rendering باقی است).",
    "بسته‌ی جدید: `PixiEditor.ColorPicker 3.4.2.3`.",
    "تست‌های تجمعی: 647 ← 690 (+43). همه‌ی تست‌های قبلی بدون ویرایش سبز ماندند.",
  ],
  testing: {
    manual: [
      "(ویندوز لازم؛ **اجرا نشده**) File ▸ New ▸ «A4 · 300 dpi» ▸ Create: بوم ۲۴۸۰×۳۵۰۸ با یک آرت‌بورد سفید؛ عنوان پنجره «A4 · 300 dpi — PaintApp».",
      "(**اجرا نشده**) B را بزنید، با ماوس بکشید ⇒ خط رنگ پیش‌زمینه؛ Ctrl+Z یک‌بار کل ضربه را برگرداند.",
      "(**اجرا نشده**) E (پاک‌کن)، S (Smudge روی مرز دو رنگ)، M (انتخاب مستطیلی) و سپس B: رنگ فقط داخل انتخاب بنشیند.",
      "(**اجرا نشده**) چرخ ماوس: بوم حول اشاره‌گر زوم شود؛ Space+کشیدن یا دکمه‌ی وسط: Pan؛ Ctrl+0 / Ctrl+1: Fit / 100٪.",
      "(**اجرا نشده**) تب Layers: «＋ Layer» لایه‌ی جدید بالای فعال؛ «＋ Group»؛ ▲▼؛ چشم؛ دوبار کلیک = تغییر نام؛ Opacity/Blend.",
      "(**اجرا نشده**) U (شکل‌ها): Shift = مربع، Alt = از مرکز. A (Artboard): کشیدن یک مستطیل، نام روی بوم بیاید. T: Transform از تب Transform.",
      "(**اجرا نشده**) رنگ: کلیک روی مربع پیش‌زمینه ⇒ انتخاب‌گر PixiEditor باز شود؛ تب Color همان رنگ را نشان دهد. File ▸ Export… (PNG/JPEG).",
    ],
    automated: [
      "`dotnet test tests/PaintApp.Core.Tests -c Release` ⇒ 690 تست؛ در این نوبت اجرا شد و همه سبز بود (`node scripts/course.mjs verify 25.1`).",
      "`dotnet build src/PaintApp.Wpf -warnaserror` (شامل کامپایل XAML) و ابزار Preview بدون خطا ساخته شدند. **این فقط ثابت می‌کند که کد کامپایل می‌شود، نه این‌که درست کار می‌کند.**",
      "اولین ساخت دو خطا داد: نام `LayerRow` با پنل قدیمی برخورد داشت (به `TreeRow` تغییر کرد) و `Polyline` میان `System.Windows.Shapes` و `PaintApp.Core.Vector` مبهم بود (نام کامل). یک تست اول سبز بود بدون اصلاح.",
    ],
    commonErrors: [
      { error: "رنگ ضربه با رنگ انتخاب‌گر یکی نیست", cause: "`brush.Color` فقط هنگام `ApplyUiToBrush` به‌روز می‌شود", fix: "`BrushForTool()` را برای هر ضربه صدا بزنید (همین‌طور است)" },
      { error: "پس از Undo بوم تازه نمی‌شود", cause: "`Quiet` فعال ماند یا رویداد History جدا شد", fix: "`LoadSession` اشتراک `History.Changed` سند قبلی را لغو و برای سند جدید ثبت می‌کند" },
      { error: "کلید حرف در جعبه‌ی نام ابزار عوض می‌کند", cause: "فوکوس روی TextBox نیست", fix: "`OnPreviewKeyDown` برای `TextBox`/`ComboBox` برمی‌گردد" },
      { error: "ضربه روی گروه کار نمی‌کند", cause: "گروه لایه‌ی پیکسلی ندارد", fix: "پیام «Select a layer first» را نوار وضعیت می‌دهد؛ یک لایه انتخاب کنید" },
      { error: "XAML: کنترل `cp:PortableColorPicker` پیدا نمی‌شود", cause: "فضای نام یا بسته", fix: "`xmlns:cp=\"clr-namespace:ColorPicker;assembly=ColorPicker\"` و `PackageReference` به `PixiEditor.ColorPicker`" },
    ],
    debug: [
      "برای هر ابزار همین ورودی را در تست `CpuStrokeRunner` بسازید؛ اگر تست سبز است خطا در سیم‌کشی WPF است.",
      "`Status(...)` پایین پنجره دلیل رد شدن ضربه (قفل، پنهان، بیرون از انتخاب) را می‌گوید.",
    ],
  },
  projectManagement: {
    title: "ADR کوتاه: نمایش CPU با WriteableBitmap، GPU بعداً",
    points: [
      "**وضعیت: پذیرفته‌شده (این نوبت).** پنجره‌ی اصلی روی Core تست‌شده‌ی CPU؛ OpenGL کنار گذاشته‌ی موقت، نه حذف.",
      "**بدهی‌ها (صریح):** (۱) هیچ UI اجرا نشد. (۲) ابزار Pen در کاتالوگ هست ولی روی بوم وصل نیست (Core درس ۲۴). (۳) شکل‌ها بلافاصله rasterize می‌شوند (پنل Shapes شیء قابل‌ویرایش دارد ولی ابزار بوم آن را نمی‌سازد) و انتخاب را رعایت نمی‌کنند. (۴) Smudge محدود به انتخاب نیست. (۵) خط انتخاب فقط جعبه‌ی محدوده است، نه خط متحرک واقعی. (۶) دستگیره‌ی بوم برای Transform نیست؛ فقط پنل عددی. (۷) یک سند در یک زمان (بدون تب). (۸) Duplicate/Merge لایه‌ی درختی نیست. (۹) Export همگام روی thread رابط. (۱۰) `CpuStrokeRaster` برای هر ضربه بافر هم‌اندازه‌ی بوم می‌سازد.",
      "**ریسک:** عملکرد روی بوم‌های بزرگ (مثلاً ۸۰۰۰×۸۰۰۰) اندازه‌گیری نشده؛ حد ۶۴ میلیون پیکسل از روی حافظه‌ی چهار بایت/پیکسل انتخاب شد، نه از روی آزمایش.",
    ],
  },
  exercises: [
    {
      q: "چرا `PreviewPremultiplied` فیلتر wet edges را اعمال نمی‌کند؟ چه زمانی ظاهر ضربه با نتیجه‌ی نهایی فرق می‌کند؟",
      hint: "wet edges به همسایگی کل ضربه نیاز دارد.",
      answer: "فیلتر باید آلفای کل ضربه را بداند (`AlphaPlane`) و هر بار اجرایش روی کل بوم گران است؛ پیش‌نمایش آن را کنار می‌گذارد و در `End` نتیجه‌ی دقیق (`LayerPainter.Commit`) نوشته می‌شود. در حین کشیدن لبه‌ی براش wet-edges روشن هنوز تیره نشده و پس از رها کردن ماوس می‌شود.",
    },
    {
      q: "فرمول `ZoomAt` را از `ScreenToCanvas(P) = (P − O)/z` برای ثابت‌ماندن نقطه‌ی زیر اشاره‌گر استخراج کنید.",
      answer: "می‌خواهیم `(P − O′)/z′ = c` که `c = (P − O)/z`. پس `O′ = P − c·z′`. اگر `z′` را clamp کنیم باید `O′` را با همان زوم نهایی حساب کنیم (کد، `view.Zoom` را بعد از clamp می‌خواند).",
    },
    {
      q: "ابزار «Duplicate Layer» را برای `LayerTreePanel` طراحی کنید (نیازی به نوشتن نیست).",
      answer: "یک فرمان در `LayerTreeEditor`: لایه‌ی جدید با `factory.Create(w, h)`، کپی `ReadPixels/WritePixels` کامل، کپی خواص (دید، شفافیت، Blend، ماسک)، درج بالای اصلی با `AddLayerCommand` در یک `CompositeCommand` تا یک گام Undo بماند. تست: Undo همه را برمی‌گرداند و پیکسل‌ها برابرند.",
    },
  ],
  resources: [
    { title: "PixiEditor/ColorPicker — README (کنترل‌ها، SelectedColor، ColorState، تم تیره)", url: "https://github.com/PixiEditor/ColorPicker/blob/master/src/ColorPicker/README.md", kind: "official", verified: true },
    { title: "NuGet — PixiEditor.ColorPicker 3.4.2.3", url: "https://www.nuget.org/packages/PixiEditor.ColorPicker", kind: "official", verified: false },
    { title: "Microsoft Learn — WriteableBitmap.WritePixels", url: "https://learn.microsoft.com/en-us/dotnet/api/system.windows.media.imaging.writeablebitmap.writepixels", kind: "official", verified: true },
    { title: "Microsoft Learn — OpenFolderDialog (Microsoft.Win32)", url: "https://learn.microsoft.com/en-us/dotnet/api/microsoft.win32.openfolderdialog", kind: "official", verified: true },
    { title: "Microsoft Learn — JpegBitmapEncoder", url: "https://learn.microsoft.com/en-us/dotnet/api/system.windows.media.imaging.jpegbitmapencoder", kind: "official", verified: true },
    { title: "Adobe — Artboards در Photoshop (رفتار مرجع؛ باز نشد)", url: "https://helpx.adobe.com/photoshop/using/create-artboards.html", kind: "official", verified: false },
  ],
  dotnetNotes: [],
  dotnetNoNewNote: "قابلیت اختصاصی .NET 10/11 لازم نبود؛ `OpenFolderDialog` (WPF) و `field` (C# 14، در `ColorPair`) استفاده شدند ولی ویژگی جدید پلتفرم نیستند که ارزش یادداشت جدا داشته باشد.",
};
