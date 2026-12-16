import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson26.code";

const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson26: Lesson = {
  id: "26-optimization",
  order: 26,
  title: "بهینه‌سازی: اندازه‌گیری، ناحیه‌ی تغییر، کاشی‌ها، استخر رستر و دسته‌ی نقطه‌ها (و حقیقت درباره‌ی GPU)",
  subtitle:
    "گزارش کاربر: «چرا برنامه کند است؟ مطمئن شو همه‌چیز روی GPU اجرا می‌شود.» اول اندازه می‌گیریم، بعد تنگنا را درست می‌کنیم، بعد صادقانه می‌گوییم چه چیزی هنوز روی CPU است.",
  minutes: 120,
  tags: ["performance", "profiling", "tiles", "dirty rect", "undo", "object pool", "gpu", "compiled-not-run"],
  problem: {
    story: [
      "**اندازه‌گیری واقعی (این محیط: لینوکس، ۲ هسته، Release، `Stopwatch`).** پیش از هر تغییر، مسیر CPU پنجره‌ی اصلی (درس ۲۵ب) را روی بوم‌های ۱۹۲۰×۱۰۸۰ و ۳۸۴۰×۲۱۶۰ سنجیدیم: بازسازی کل تصویر صفحه (`DocumentRaster.Refresh` تمام بوم) ≈ **۳۱۰ms** و ≈ **۸۸۰–۱۰۵۰ms**؛ شروع هر ضربه (ساخت `CpuStrokeRaster` هم‌اندازه‌ی بوم + کپی کل لایه) ≈ **۴۲ms** و **۷۰ms**؛ هر حرکت ماوس (Extend + Refresh ناحیه‌ی کوچک) ≈ **۱ms** — یعنی خود قلم‌زدن سریع بود.",
      "**تشخیص.** تنگنا قلم‌زدن نبود؛ «هر کاری که کل بوم را از نو می‌سازد» بود: `OnHistoryChanged` بعد از هر Undo/Redo `RefreshAll` می‌زد (۳۰۰ms تا ۱ثانیه روی نخ UI، هر بار)، و هر ضربه دست‌کم ۴۱MB (۱۰۸۰p) تا ۱۶۵MB (4K) تخصیص/کپی می‌کرد که GC را پر می‌کرد. به‌علاوه WPF هم رویداد Mouse و هم Stylus می‌دهد و هر رویداد یک بار `Extend` + `WritePixels` می‌ساخت.",
      "**درباره‌ی GPU — جواب صادقانه.** درخواست «همه‌ی ویژگی‌ها روی GPU» در این محیط **قابل تحقق و قابل تأیید نیست**: GPU/OpenGL/ویندوز در دسترس نیست و هیچ شیدر دوره (۱۲ تا ۲۰) تا امروز اجرا نشده است. در درس ۲۵ب نمایش را عمداً به CPU بردیم چون `GpuTreeCompositor` آرت‌بورد ندارد و `GpuSmudge` نوشته نشده. این درس فقط چیزی را عوض می‌کند که **اندازه‌گیری و تست‌شده** است (CPU). نقشه‌ی راه GPU و جدول «هر ویژگی کجا اجرا می‌شود» در HANDOFF بخش ۱۰ه آمده است. چیزی که الان GPU دارد: ترسیم هندسه‌ی وکتور و بیت‌مپ صفحه توسط خود WPF (رندر Direct3D خودش)، نه شیدرهای ما.",
    ],
    goals: [
      "اندازه‌گیری تکرارپذیر پیش و پس از تغییر (اعداد بالا؛ برنامه‌ی سنجش در متن).",
      "Undo/Redo فقط ناحیه‌ی تغییر را دوباره می‌کشد (`IHistoryCommand.DirtyRect`، `UndoStack.LastChange`).",
      "شروع ضربه بدون تخصیص هم‌اندازه‌ی بوم: `TileSnapshot` (کپی هنگام اولین لمس) و استخر `CpuStrokeRaster` با `Clear(rect)`.",
      "یک بار Extend و یک بار نوشتن بیت‌مپ در هر فریم: `StrokePointBuffer` + `CompositionTarget.Rendering`.",
      "هر بهینه‌سازی تست «همان پیکسل‌ها» دارد.",
    ],
  },
  prerequisites: ["درس ۲۵ب (`CpuStrokeRunner`، `DocumentRaster`)", "درس ۳ (Undo)", "درس ۱۷ (لایه‌ها)"],
  solutions: [
    {
      name: "راه‌حل الف: CPU هوشمند — ناحیه‌ی تغییر، کاشی کپی‌هنگام‌لمس، استخر، دسته‌ی ورودی",
      description: "هزینه را متناسب با مساحت تغییر کنیم، نه اندازه‌ی بوم؛ همه‌چیز با CPU مرجع تست می‌شود.",
      pros: ["اندازه‌گیری و تست‌شده روی همین محیط", "کد ساده، بدون وابستگی به درایور", "بوم‌های بزرگ را هم می‌کشد (۱۰۸۰p: شروع ضربه ۴۲ → ۰٫۷ms)"],
      cons: ["ترکیب لایه‌ها هنوز CPU است (بازسازی کامل ≈ ۳۰۰ms روی ۱۰۸۰p)", "`End()` هنوز یک `AlphaPlane` هم‌اندازه‌ی بوم می‌سازد (۴۲ تا ۸۱ms)"],
      chosen: true,
    },
    {
      name: "راه‌حل ب: همه‌چیز روی GPU (لایه = بافت، ترکیب با شیدر، قلم با instancing، Undo با کپی ناحیه)",
      description: "مسیر درس‌های ۸–۲۰: `GpuTreeCompositor`، `StrokePainter`، `GpuSmudge`.",
      pros: ["ترکیب هزاران پیکسل موازی؛ زوم/پن تقریباً رایگان", "پایه‌ی کار حرفه‌ای (بوم بزرگ، بلندبرش)"],
      cons: ["اینجا اجرا و تأیید نشدنی است (بدون ویندوز/GPU)", "آرت‌بورد، ماسک، Smudge و Blend در مسیر GPU هنوز کامل نیست", "برابری با مرجع CPU باید با تست مقایسه‌ی تصویر ثابت شود (فقط روی ماشین GPU‌دار)"],
    },
  ],
  decision:
    "الف برای این درس، چون فقط آن قابل اندازه‌گیری و تست است و نتیجه‌ی ملموس می‌دهد (Undo از ۳۰۰ms به ۲۰ms؛ شروع ضربه از ۴۲ به ۰٫۷ms). راه‌حل ب مسیر بعدی است، ولی باید اول روی ماشین ویندوز با GPU اجرا شود: ابتدا `GpuTreeCompositor` + آرت‌بورد، سپس تست مقایسه‌ی GPU با `CpuStrokeRaster` (تلورانس ۱/۲۵۵). تا آن‌وقت ادعای «همه‌چیز روی GPU» ننوشته‌ایم.",
  design: {
    text: [
      "**ناحیه‌ی تغییر (طراحی ما).** `IHistoryCommand.DirtyRect` یک عضو پیش‌فرض است: `null` یعنی «نامشخص یا غیرپیکسلی» (لایه‌ی تازه، پنهان‌شدن، جابه‌جایی در درخت) و پنجره همه‌چیز را از نو می‌کشد؛ `PixelPatchCommand` مستطیل خودش را می‌دهد. `UndoStack.LastChange` پس از `Push/Undo/Redo` مقدار می‌گیرد و داخل رویداد `Changed` معتبر است. درستی: ترکیب هر پیکسل فقط به همان پیکسل لایه‌ها وابسته است، پس تغییر پیکسل‌های داخل یک مستطیل فقط همان مستطیل صفحه را عوض می‌کند.",
      "**کپی هنگام اولین لمس.** `TileSnapshot` کاشی‌های ۱۲۸×۱۲۸ لایه را فقط وقتی ضربه برای نخستین‌بار روی آن می‌نویسد، پیش از نوشتن، ذخیره می‌کند. قرارداد: `Capture(rect)` پیش از هر نوشتن روی `rect`. کاشی‌ای که ذخیره نشده هرگز تغییر نکرده و `Crop` آن را مستقیم از لایه می‌خواند. هزینه ∝ مساحت ضربه.",
      "**استخر رستر.** `CpuStrokeRaster` ≈ ۲۰ بایت برای هر پیکسل بوم دارد. به‌جای ساخت دوباره، ران‌نر رستر ضربه‌ی قبل را نگه می‌دارد و فقط مستطیل لمس‌شده را با `Clear(rect)` پاک می‌کند. آزمون «رستر استفاده‌شده‌ی دوباره = رستر نو» تضمین می‌کند چیزی نشت نمی‌کند.",
      "**دسته‌ی نقطه‌ها.** `StrokePointBuffer` نقاط را به‌ترتیب جمع می‌کند و `CompositionTarget.Rendering` (یک بار در هر فریم رسم) آن‌ها را یک‌جا می‌دهد. هیچ نقطه‌ای حذف یا جابه‌جا نمی‌شود؛ آزمون «دسته‌ای = تک‌تک» برابری پیکسل‌ها را ثابت می‌کند.",
    ],
    diagram: `  قبل:  Undo ─► History.Changed ─► RefreshAll (کل بوم, 300–1000ms)
        شروع ضربه ─► new CpuStrokeRaster(W×H) + ReadPixels(کل لایه)

  بعد:  Undo ─► History.Changed ─► LastChange = مستطیل ضربه ─► RefreshRect (≈ 20ms)
        شروع ضربه ─► استخر (Clear فقط مستطیل قبلی) + TileSnapshot (کاشی‌های لمس‌شده)
        ماوس/قلم ─► StrokePointBuffer ─► یک Extend و یک WritePixels در هر فریم`,
    diagramCaption: "هزینه از «اندازه‌ی بوم» به «اندازه‌ی تغییر» منتقل شد.",
  },
  steps: [
    {
      title: "گام ۱: ناحیه‌ی تغییر در تاریخچه",
      body: ["`DirtyRect` به رابط فرمان افزوده شد (عضو پیش‌فرض: فرمان‌های قدیمی بدون ویرایش کار می‌کنند). `PixelPatchCommand` مستطیلش را برمی‌گرداند و `UndoStack.LastChange` را هر بار تنظیم می‌کند."],
      files: [f("src/PaintApp.Core/History/IHistoryCommand.cs"), f("src/PaintApp.Core/History/PixelPatchCommand.cs"), f("src/PaintApp.Core/History/UndoStack.cs")],
    },
    {
      title: "گام ۲: کاشی کپی‌هنگام‌لمس، استخر رستر و ران‌نر",
      body: ["`TileSnapshot` و `StrokePointBuffer` فایل‌های جدیدند. `CpuStrokeRaster.Clear(rect)` اضافه شد. در `CpuStrokeRunner` فیلد `_original` از `byte[]` کامل به `TileSnapshot` تغییر کرد، `Preview` پیش از نوشتن `Capture` می‌کند و `Reset` رستر را پاک و برای ضربه‌ی بعد نگه می‌دارد."],
      files: [f("src/PaintApp.Core/App/TileSnapshot.cs", "فایل جدید."), f("src/PaintApp.Core/App/StrokePointBuffer.cs", "فایل جدید."), f("src/PaintApp.Core/Preview/CpuStrokeRaster.cs", "متد Clear."), f("src/PaintApp.Core/App/CpuStrokeRunner.cs", "TileSnapshot + استخر.")],
      callouts: [{ kind: "warn", title: "باقی‌مانده", text: "`LayerPainter.Commit` هنوز با `FinalAlpha()` یک `AlphaPlane` هم‌اندازه‌ی بوم می‌سازد؛ `End()` روی ۱۰۸۰p ≈ ۴۲ms و روی 4K ≈ ۸۱ms است. اصلاح (فیلتر آلفا روی مستطیل) بدهی بعدی است." }],
    },
    {
      title: "گام ۳: اتصال به پنجره",
      body: ["`OnHistoryChanged` اگر `LastChange` مستطیل باشد فقط آن را تازه می‌کند. `PointerMove` نقطه را در `StrokePointBuffer` می‌گذارد و `OnFrame` (از `CompositionTarget.Rendering`) یک‌جا `Extend` می‌زند؛ `PointerUp` و تایمر نگه‌داشتن، ابتدا بافر را خالی می‌کنند تا ترتیب حفظ شود."],
      files: [f("src/PaintApp.Wpf/MainWindow.xaml.cs", "OnHistoryChanged، _pending، Rendering."), f("src/PaintApp.Wpf/MainWindow.Tools.cs", "OnFrame/FlushStroke.")],
    },
    {
      title: "گام ۴: تست‌ها",
      body: ["نه تست جدید: کاشی فقط کاشی‌های لمس‌شده را می‌گیرد؛ گرفتن دوباره نسخه‌ی اول را نگه می‌دارد؛ ران‌نر با رستر استفاده‌شده همان پیکسل‌های ران‌نر نو را می‌دهد؛ Undo و Cancel پس از استفاده‌ی دوباره درست‌اند؛ `Clear` فقط مستطیل را خالی می‌کند؛ `LastChange` برای فرمان بدون مستطیل `null` است؛ بافر ترتیب را حفظ می‌کند؛ دسته‌ای = تک‌تک؛ هزینه‌ی شروع ضربه با اندازه‌ی بوم رشد نمی‌کند (تعداد کاشی، نه زمان)."],
      files: [f("tests/PaintApp.Core.Tests/PerformanceTests.cs", "فایل جدید؛ ۹ تست.")],
    },
  ],
  changes: ["`IHistoryCommand.DirtyRect`، `UndoStack.LastChange`.", "`TileSnapshot`، `StrokePointBuffer`، `CpuStrokeRaster.Clear`.", "`CpuStrokeRunner`: کاشی و استخر.", "`MainWindow`: تازه‌سازی ناحیه‌ای، دسته‌ی نقطه‌ها.", "تجمعی: ۷۱۰ تست."],
  testing: {
    manual: ["(ویندوز، انجام‌نشده) بوم 4K؛ چند ضربه‌ی بلند؛ Undo/Redo باید لحظه‌ای باشد.", "قلم با فشار: مسیر باید دقیقاً مثل قبل باشد (تست برابری روی CPU انجام شد، قلم واقعی نه)."],
    automated: ["۹ تست جدید در `PerformanceTests`؛ مجموع ۷۱۰ سبز با `-warnaserror`.", "سنجش (نه تست): اعداد بخش «مسئله» با یک برنامه‌ی کنسولی Release؛ روی ماشین شما فرق می‌کنند."],
    commonErrors: [
      { error: "لکه‌ی ضربه‌ی قبل در ضربه‌ی بعد دیده می‌شود", cause: "`Clear` فقط بخشی از مستطیل لمس‌شده را پاک کرده", fix: "مستطیل پاک‌کردن = اتحاد `Bounds` همه‌ی مهرها (نه مستطیل بریده‌شده با انتخاب)." },
      { error: "Undo بخشی از تصویر را کهنه می‌گذارد", cause: "فرمانی که `DirtyRect` را کوچک‌تر از ناحیه‌ی واقعی گزارش می‌دهد", fix: "نامطمئن؟ `null` برگردانید (تازه‌سازی کامل)." },
    ],
    debug: ["شمارنده‌ی `TileSnapshot.CapturedTiles` را بعد از هر ضربه ببینید.", "مستطیل `LastChange` را در overlay به‌صورت کادر قرمز بکشید تا ببینید چه چیزی تازه می‌شود."],
  },
  projectManagement: {
    title: "اول اندازه بگیر، بعد بهینه کن",
    points: ["هر ادعای کندی با عدد (ms، MB) ثبت شود و پس از تغییر دوباره سنجیده شود.", "بهینه‌سازی بدون تست «همان نتیجه» ممنوع.", "نداشتن GPU در محیط توسعه یعنی ادعای GPU نداریم؛ بدهی را در جدول وضعیت می‌نویسیم."],
    example: {
      path: "bench/Program.cs",
      lang: "csharp",
      snippetOnly: true,
      code: `// سنجش (فقط نمایشی، جزو پروژه‌ی ساخته‌شده نیست): Release، Stopwatch
var sw = Stopwatch.StartNew();
DocumentRaster.Refresh(doc, new PixelRect(0, 0, w, h), buffer);   // 1920×1080 ≈ 310 ms (2 هسته)
sw.Restart();
runner.Begin(layer, brush, new StrokePoint(new Vector2(100, 100)), null, seed: 1);
Console.WriteLine(sw.ElapsedMilliseconds);                       // اولین ضربه ≈ 31–44 ms؛ ضربه‌ی دوم ≈ 0.7 ms`,
    },
  },
  exercises: [
    { q: "چرا `Capture` باید پیش از نوشتن صدا زده شود و نه بعد؟", answer: "چون پس از نوشتن، پیکسل‌های اصلی از بین رفته‌اند و Undo/Cancel دیگر نمی‌توانند آن‌ها را بازگردانند؛ کاشی ذخیره‌نشده فقط وقتی «اصلی» است که هنوز لمس نشده باشد." },
    { q: "یک فرمان جدید (تغییر Opacity لایه) چه `DirtyRect`ی باید بدهد؟", answer: "`null` یا کل ناحیه‌ی لایه؛ چون هر پیکسل ترکیب را عوض می‌کند و ما مستطیل دقیق نمی‌دانیم." },
    { q: "راه‌حل پیشنهادی برای `End()` که `AlphaPlane` هم‌اندازه‌ی بوم می‌سازد؟", hint: "مستطیل r را به فیلترها بدهید.", answer: "ساخت `AlphaPlane` فقط برای `r` به‌علاوه‌ی حاشیه‌ی شعاع فیلتر (wet edges)؛ آزموده نشده." },
  ],
  resources: [
    { title: "Microsoft Learn — CompositionTarget.Rendering", url: "https://learn.microsoft.com/en-us/dotnet/api/system.windows.media.compositiontarget.rendering", kind: "official", verified: true },
    { title: "Microsoft Learn — Optimizing performance: taking advantage of hardware (WPF)", url: "https://learn.microsoft.com/en-us/dotnet/desktop/wpf/advanced/optimizing-performance-taking-advantage-of-hardware", kind: "official", verified: true },
    { title: "OpenTK GLWpfControl", url: "https://github.com/opentk/GLWpfControl", kind: "official", verified: true },
  ],
  dotnetNotes: [],
  dotnetNoNewNote: "قابلیت تازه‌ی .NET 10/11 استفاده نشد: `default interface member` (C# 8) و سازنده‌ی اصلی (C# 12) پیش‌تر وجود داشتند. صفحه‌های بالا باز شدند (HTTP 200) ولی متن آن‌ها درباره‌ی رفتار دقیق Rendering در هر فریم یا سطح سخت‌افزار خوانده و تحلیل نشد.",
};
