import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson35.code";

const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson35: Lesson = {
  id: "35-tiled-surface",
  order: 35,
  title: "سطح لایه‌ی کاشی‌ای (TiledSurface): حافظه به‌اندازه‌ی نقاشی‌شده، نه به‌اندازه‌ی بوم",
  subtitle:
    "تا درس ۳۴ هر لایه یک آرایه‌ی تخت `byte[]` بود: بوم ۱۶۳۸۴² یعنی دقیقاً یک گیگابایت برای هر لایه، حتی خالی. این درس `ICpuPixels` را از `CpuLayerSurface` بیرون می‌کشد تا موتور CPU به کلاس مشخص وابسته نباشد، سپس `TiledSurface` را می‌سازد: کاشی‌های ۱۲۸² که فقط جایی وجود دارند که چیزی نقاشی شده، با روش golden master (بایت‌به‌بایت برابر سطح تخت). ۲۷ تست تازه (تجمعی ۹۶۰)، سه جهش دستی، و اتصال پنجره به همین سطح. سرعت روی ویندوز اندازه‌گیری نشده.",
  minutes: 120,
  tags: ["TiledSurface", "ICpuPixels", "sparse memory", "golden master", "refactor", "LOH", "Span<T>", "core-tested"],
  problem: {
    story: [
      "وضعیت: `CpuLayerSurface` یک آرایه‌ی `byte[]` به اندازه‌ی `عرض × ارتفاع × ۴` است. یک لایه‌ی ۱۹۲۰×۱۰۸۰ برابر ۸٬۲۹۴٬۴۰۰ بایت (≈ ۷٫۹ MiB) است؛ ده لایه ≈ ۷۹ MiB. سقف `NewDocumentSpec.MaxSide` برابر ۱۶۳۸۴ است و ۱۶۳۸۴×۱۶۳۸۴×۴ دقیقاً ۲³⁰ بایت (یک گیگابایت) برای یک لایه است (در تست به‌صورت محاسبه‌ی عددی ثابت شده، نه اندازه‌گیری).",
      "**مشکل ۱ — حافظه ∝ مساحت بوم:** لایه‌ی خالی هم همان‌قدر حافظه می‌خواهد. **مشکل ۲ — اتصال به کلاس مشخص:** کامپوزیتور، رانر براش، `LayerPainter`، ادغام لایه و رندر وکتور همگی `CpuLayerSurface` را مستقیم cast می‌کردند (`AsCpu`، `CpuPixels`، `is not CpuLayerSurface`)؛ هر سطح دیگری (کاشی‌ای، بعداً بی‌نهایت) باید همه‌ی این‌ها را بازنویسی می‌کرد.",
      "**چیزی که باید درست بماند:** هر عملیات روی `TiledSurface` همان بایت‌های `CpuLayerSurface` را بدهد (براش، Undo، ذخیره، ترکیب لایه‌ها). پس **پیش از Refactor** باید یک golden master داشت: ۹۳۳ تست درس ۳۴ همان کار را می‌کند و تست‌های تازه‌ی این درس هر دو سطح را با یک دنباله‌ی تصادفی‌ی ثابت (seed) مقایسه می‌کنند.",
      "**یک یافته‌ی جانبی:** هنگام اجرای پایه‌ی ۹۳۳ تست، تست `ADisplayThreadThatKeepsReading…` از درس ۳۴ وقتی تنها اجرا می‌شد (۴ بار از ۴) شکست می‌خورد؛ در اجرای کامل گاهی می‌گذشت. علت: `Assert.True(reads + skipped > 0)` به این بستگی داشت که نخ خواننده پیش از پایان ضربه شروع شده باشد. در این درس با یک `ManualResetEventSlim` قطعی شد (توضیح در گام ۴).",
    ],
    goals: [
      "`ICpuPixels`: قرارداد «پیکسل در حافظه» (`Pixel`، `SetPixel`، `Fill`، `WritePixels(span)`) و جایگزینی همه‌ی castها.",
      "`TiledSurface`: کاشی‌های `۲ⁿ × ۲ⁿ`؛ کاشی تخصیص‌نیافته = همه‌ی بایت‌ها صفر؛ نوشتن صفر روی صفر تخصیص نمی‌دهد؛ نوشتنی که کاشی را کاملاً صفر کند آن را آزاد می‌کند.",
      "برابری بایتی با `CpuLayerSurface` (golden master تصادفی با seed) و با موتور (براش ×۳، Undo، Cancel، `TileSnapshot`، ترکیب لایه‌ها، ذخیره/باز کردن).",
      "`SurfaceFactories` و متغیر محیطی `PAINTAPP_SURFACE` (پیش‌فرض `tiled`؛ `cpu` راه برگشت).",
      "پنجره همه‌ی لایه‌ها را با همین کارخانه می‌سازد.",
    ],
  },
  prerequisites: [
    "درس ۳۴ (کارگر غیرهمزمان؛ قفل `Gate` که خواندن/نوشتن سطح را هماهنگ می‌کند)",
    "درس ۳۲ت (آستانه‌ی LOH و بافرهای مشترک)",
    "درس ۳۱ (روش golden master پیش از Refactor)",
    "درس ۲۶ (`PixelPatchCommand`: Undo با نوشتن بایت‌های قبل/بعد)",
  ],
  solutions: [
    {
      name: "راه‌حل الف: همان آرایه‌ی تخت؛ فقط هنگام ذخیره فشرده شود",
      description: "هیچ کلاس تازه‌ای نیست. `.paintdoc` خالی‌ها را فشرده می‌کند و RAM همان می‌ماند.",
      pros: ["هیچ ریسکی برای موتور", "ساده‌ترین دسترسی (یک ضرب و جمع)"],
      cons: ["حافظه ∝ مساحت بوم؛ لایه‌ی ۱۶K = یک گیگابایت", "آرایه‌ی بالای ۸۵٬۰۰۰ بایت روی LOH می‌رود و فقط با GC نسل ۲ جمع می‌شود", "بوم بی‌نهایت (درس ۳۶) با آن ممکن نیست"],
    },
    {
      name: "راه‌حل ب: `Dictionary<(int,int), byte[]>` از مختصات کاشی به کاشی",
      description: "فقط کاشی‌های موجود در دیکشنری‌اند. مختصات منفی و بوم بی‌نهایت طبیعی است.",
      pros: ["اندازه‌ی نامحدود", "کاشی منفی بدون کار اضافه"],
      cons: ["هر دسترسی به پیکسل یک hash است؛ مسیر داغ (کامپوزیتور) کند می‌شود", "تخصیص گره‌های دیکشنری و ترتیب نامشخص پیمایش (برای تست و ذخیره باید مرتب شود)"],
    },
    {
      name: "راه‌حل ج: آرایه‌ی ثابت شاخص `byte[]?[]` با کاشی ۲ⁿ (انتخاب‌شده)",
      description: "اندیس کاشی = `(y >> n) * ستون‌ها + (x >> n)`؛ جای پیکسل در کاشی = `((y & m) << n) + (x & m)`. خانه‌ی `null` یعنی کاملاً شفاف.",
      pros: ["دسترسی O(1) فقط با شیفت و ماسک، بدون hash", "ترتیب پیمایش قطعی (ردیف‌به‌ردیف)", "هزینه‌ی شاخص ۸ بایت به ازای هر کاشی (۱۶۳۸۴² با کاشی ۱۲۸ = ۱۶٬۳۸۴ خانه ≈ ۱۲۸ KB)"],
      cons: ["اندازه‌ی سطح ثابت است (درس ۳۶ باید به دیکشنری یا شاخص قابل رشد برسد)", "کاشی‌های لبه‌ی راست/پایین کامل ذخیره می‌شوند (کمی هدررفت)"],
      chosen: true,
    },
    {
      name: "راه‌حل د: فایل نگاشت‌شده به حافظه (memory-mapped) یا فایل صفحه‌بندی",
      description: "پیکسل‌ها روی دیسک و فقط بخش‌های لازم در RAM.",
      pros: ["مستقل از RAM"],
      cons: ["پیچیدگی عمر فایل، قفل و خطای I/O در مسیر داغ", "در این درس بررسی و اجرا نشد"],
    },
  ],
  decision:
    "ج. تنها راه‌حلی است که هزینه‌ی دسترسی را (مثل آرایه‌ی تخت) ثابت نگه می‌دارد و حافظه را به مساحت نقاشی‌شده وابسته می‌کند. محدودیت اندازه‌ی ثابت آگاهانه پذیرفته شد؛ در درس ۳۶ که بوم بی‌نهایت می‌خواهیم، همین قرارداد `ICpuPixels` اجازه می‌دهد پیاده‌سازی عوض شود بی‌آنکه موتور عوض شود.",
  design: {
    text: [
      "**قاعده‌های طراحی ما (نه رفتار فتوشاپ؛ صفحه‌های Adobe باز نشد):** (۱) کاشی تخصیص‌نیافته ≡ همه‌ی بایت‌ها صفر. (۲) `ReadPixels` هرگز تخصیص نمی‌دهد. (۳) `WritePixels` که فقط صفر بنویسد روی کاشی خالی، چیزی تخصیص نمی‌دهد. (۴) `WritePixels` که کاشی موجود را کاملاً صفر کند، آن را آزاد می‌کند؛ پس Undo اولین ضربه روی لایه‌ی خالی به «صفر کاشی» برمی‌گردد. (۵) `SetPixel` هرگز آزاد نمی‌کند (برای مسیر داغ)؛ `Trim()` این کار را صریحاً می‌کند. `Fill` با رنگ صفر مثل `WritePixels` آزاد می‌کند. (۶) هیچ قفل داخلی نیست؛ هماهنگی با خواننده‌ی نمایش با `Gate` درس ۳۴ است.",
      "**فرمول‌ها:** با `T = ۲ⁿ` و `m = T − ۱`: `tx = x >> n`، `ty = y >> n`، `index = ty·C + tx` که `C = ⌈W/T⌉`؛ بایت‌های هر کاشی `T²·۴`؛ حافظه‌ی مصرفی `A · T² · ۴` که `A` شمار کاشی‌های تخصیص‌یافته است. بدترین حالت `⌈W/T⌉·⌈H/T⌉·T²·۴` است که از آرایه‌ی تخت کمی بزرگ‌تر است (مثلاً ۱۳۰×۷۰ با `T = ۶۴`: ۶ کاشی × ۱۶ KB = ۹۶ KiB در برابر ۳۵٫۶ KiB). برای ضربه‌ی ۵۰۰×۵۰۰ در مختصات (۸۰۰۰، ۸۰۰۰) با `T = ۱۲۸`: کاشی‌های ۶۲ تا ۶۶ در هر محور ⇒ `A = ۲۵` و ۲۵ × ۶۵٬۵۳۶ = ۱٬۶۳۸٬۴۰۰ بایت (در تست ثابت شده).",
      "**چرا ۱۲۸؟** `۱۲۸×۱۲۸×۴ = ۶۵٬۵۳۶` بایت، زیر آستانه‌ی ۸۵٬۰۰۰ بایت؛ صفحه‌ی Microsoft Learn می‌گوید شیء با اندازه‌ی «بزرگ‌تر یا برابر ۸۵٬۰۰۰ بایت» روی LOH می‌رود (و همان صفحه یادآوری می‌کند که LOH فقط با GC نسل ۲ جمع می‌شود). کاشی ۲۵۶ برابر ۲۶۲٬۱۴۴ بایت و روی LOH می‌رفت. ۱۲۸ با `TileSnapshot` هم‌اندازه است، ولی **این دو شبکه‌ی کاشی مستقل‌اند** (به‌علاوه‌ی کاشی ۶۴ نمایش در درس ۳۳): سطح می‌تواند کاشی ۶۴ باشد و `TileSnapshot` ۱۲۸ بماند و نتیجه همان است (در تست‌ها کاشی ۱۶، ۳۲، ۶۴، ۱۲۸ امتحان شد).",
      "**ترتیب در خط‌لوله:** تغییری در ترتیب نیست. رانر همان `WritePixels(span)` و `ReadPixels` را صدا می‌زند؛ فقط نوع پشت اینترفیس عوض می‌شود. `GpuLayerSurface` عمداً `ICpuPixels` نیست؛ کامپوزیتور CPU روی آن هنوز `NotSupportedException` می‌دهد (پیام خطا عوض شد).",
      "**انتخاب سطح:** `SurfaceFactories.FromEnvironment()` یک بار هنگام ساخت پنجره. مقدار نامعتبر متغیر محیطی برنامه را از کار نمی‌اندازد و به `tiled` برمی‌گردد (تست شده)؛ `FromName` با نام نامعتبر استثنا می‌دهد.",
    ],
    diagram: `  موتور (کامپوزیتور · رانر · LayerPainter · Merge · VectorRenderer · TileSnapshot)
                         │ فقط ICpuPixels / ILayerSurface
        ┌────────────────┴────────────────┐
  CpuLayerSurface (آرایه‌ی تخت)     TiledSurface (شاخص byte[]?[])
                                      x → tx = x >> n ─► tile? ─► ((y&m)<<n)+(x&m)
                                      null = شفاف ؛ نوشتن صفر → آزاد
  پنجره:  SurfaceFactories.FromEnvironment() ─► DocumentFactory.Create / DocumentFileService / LayerTreeEditor`,
    diagramCaption: "موتور فقط قرارداد را می‌شناسد؛ سطح تخت و سطح کاشی‌ای پشت آن عوض‌شدنی‌اند.",
  },
  steps: [
    {
      title: "گام ۱: `ICpuPixels` و جایگزینی castها (Refactor)",
      body: [
        "ابتدا ۹۳۳ تست درس ۳۴ روی کد دست‌نخورده اجرا شد و همه سبز بود (این golden master است). سپس قرارداد `ICpuPixels` (اینترفیسی که `ILayerSurface` را گسترش می‌دهد) ساخته شد و `CpuLayerSurface` آن را پیاده کرد؛ هیچ کد دیگری در آن فایل عوض نشد.",
        "هفت جا cast به `CpuLayerSurface` به `ICpuPixels` عوض شد: `LayerCompositor.AsCpu`، `TreeCompositor.CpuPixels`، `LayerPainter`، `CpuLayerMerge` (دو متغیر)، `VectorRenderer`، `CpuStrokeRunner` (فیلد و بررسی در `Begin`). `TileSnapshot` فقط `ReadPixels` می‌خواست و به `ILayerSurface` رسید. طبق قاعده‌ی دوره هر فایل کامل آمده است؛ در `note` نوشته شده چه چیزی عوض شد.",
        "**آزمایش‌شده:** کل ۹۳۳ تست قدیمی پس از همه‌ی تغییرهای درس (نه پس از همین گام تنها) سبز ماندند. `-warnaserror` برای Core، Wpf و `tools/PaintApp.Preview` بدون هشدار ساخته شد.",
      ],
      files: [
        f("src/PaintApp.Core/Layers/ICpuPixels.cs", "فایل جدید."),
        f("src/PaintApp.Core/Layers/CpuLayerSurface.cs", "تغییر: فقط `: ICpuPixels` به‌جای `: ILayerSurface`."),
        f("src/PaintApp.Core/Layers/LayerCompositor.cs", "تغییر: `AsCpu` به `ICpuPixels` برمی‌گردد."),
        f("src/PaintApp.Core/Layers/TreeCompositor.cs", "تغییر: `CpuPixels` به `ICpuPixels` برمی‌گردد."),
        f("src/PaintApp.Core/Layers/LayerPainter.cs", "تغییر: نوع متغیر محلی."),
        f("src/PaintApp.Core/Layers/CpuLayerMerge.cs", "تغییر: نوع دو متغیر محلی."),
        f("src/PaintApp.Core/Vector/VectorRenderer.cs", "تغییر: نوع متغیر محلی."),
        f("src/PaintApp.Core/App/TileSnapshot.cs", "تغییر: سازنده `ILayerSurface` می‌گیرد."),
        f("src/PaintApp.Core/App/CpuStrokeRunner.cs", "تغییر: فیلد `_surface` و بررسی نوع در `Begin`."),
      ],
    },
    {
      title: "گام ۲: `TiledSurface`، `TiledSurfaceFactory` و `SurfaceFactories`",
      body: [
        "`TiledSurface` سه کار اصلی دارد: `ReadPixels` (کاشی‌های `null` صفر می‌دهند)، `WritePixels(span)` (کاشی‌ی خالی فقط وقتی تخصیص می‌یابد که داده‌ی ورودی غیرصفر باشد؛ پس از نوشتن روی کاشی موجود بررسی می‌شود که کاشی صفر نشده باشد) و `Fill`/`SetPixel`/`Pixel`. بررسی «همه صفر» با `IndexOfAnyExcept((byte)0)` انجام می‌شود که طبق مستندات Microsoft اگر همه‌ی مقدارها برابر آن مقدار باشند `-۱` برمی‌گرداند و برای بایت‌ها برداری است.",
        "چون `lambda` نمی‌تواند `ReadOnlySpan` را بگیرد، `WritePixels` با حلقه‌ی ساده نوشته شد و `ForEachTile` (با delegate) فقط برای `ReadPixels` و `Fill` است. `AllocatedTileRects()` فهرست کاشی‌های پر را (بریده‌شده به مرز سطح) می‌دهد؛ هنوز کسی از آن استفاده نمی‌کند ولی ذخیره‌ی پراکنده در `.paintdoc` (بدهی ۱۵۳) به آن نیاز دارد.",
        "`SurfaceFactories` فقط نام‌گذاری و انتخاب است. **کد آزمایش‌شده با تست‌های گام ۴.**",
      ],
      files: [f("src/PaintApp.Core/Layers/TiledSurface.cs", "فایل جدید."), f("src/PaintApp.Core/Layers/SurfaceFactories.cs", "فایل جدید.")],
    },
    {
      title: "گام ۳: اتصال به سند و پنجره",
      body: [
        "`DocumentFactory.Create(spec, surfaces = null)`: پارامتر اختیاری (پیش‌فرض همان `CpuLayerSurfaceFactory` تا تست‌های قدیمی دست نخورند) و پر کردن پس‌زمینه از `ICpuPixels.Fill`. پنجره یک فیلد `_surfaces = SurfaceFactories.FromEnvironment()` دارد و سه جا از آن استفاده می‌کند: `DocumentFileService` (Open)، `LoadSession` (ویرایشگرهای لایه و آرت‌بورد) و `DocumentFactory.Create` (سند جدید و سند آغازین).",
        "**آزمایش نشده روی ویندوز:** پنجره ساخته شد (`dotnet build` با `-warnaserror` روی لینوکس با `EnableWindowsTargeting`) ولی اجرا نشد. تأثیر روی روانی (دسترسی با شیفت/ماسک به‌جای ضرب) اندازه‌گیری نشد؛ اگر کند بود `PAINTAPP_SURFACE=cpu` راه برگشت است.",
      ],
      files: [f("src/PaintApp.Core/App/NewDocumentSpec.cs", "تغییر: پارامتر `surfaces` و `ICpuPixels.Fill`."), f("src/PaintApp.Wpf/MainWindow.xaml.cs", "تغییر: فیلد `_surfaces` و سه استفاده."), f("src/PaintApp.Wpf/MainWindow.Files.cs", "تغییر: `DocumentFactory.Create(spec, _surfaces)`.")],
    },
    {
      title: "گام ۴: تست‌ها (۲۷ تست تازه؛ تجمعی ۹۶۰) و اصلاح تست زمان‌محور درس ۳۴",
      body: [
        "**golden master تصادفی** (۴ حالت: کاشی ۱۶، ۳۲، ۱۲۸ با seedهای مختلف): ۳۰۰ عملیات تصادفی (نوشتن داده‌ی نیمه‌شفاف، نوشتن صفر، `SetPixel`، `Fill` که بیرون از مرز هم می‌رود، `Trim`) روی هر دو سطح؛ هر ۲۰ گام کل بایت‌ها، یک زیرمستطیل و ۲۰ `Pixel` مقایسه می‌شوند. **پراکندگی:** سطح تازه صفر کاشی دارد؛ نوشتن شفاف تخصیص نمی‌دهد؛ یک پیکسل یک کاشی و گوشه‌ی چهار کاشی؛ نوشتن صفر کاشی را آزاد می‌کند؛ `AllocatedTileRects` بریده می‌شود؛ بوم ۱۶۳۸۴² در سازنده کمتر از ۱٬۰۰۰٬۰۰۰ بایت تخصیص می‌دهد و ضربه‌ی ۵۰۰² دقیقاً ۲۵ کاشی.",
        "**موتور:** سه براش (ساده، scatter، wet edges) روی هر دو سطح بایت‌بایت برابر؛ Undo ضربه روی لایه‌ی خالی به صفر کاشی برمی‌گردد و Redo همان بایت‌ها را می‌آورد؛ `Cancel` لایه را برمی‌گرداند؛ `TileSnapshot`؛ ترکیب سه لایه‌ی نیمه‌شفاف؛ ذخیره و بازکردن `.paintdoc` با سطح کاشی‌ای؛ سند جدید با پس‌زمینه‌ی سفید؛ نام‌های کارخانه و بازگشت متغیر محیطی.",
        "**جهش دستی (۳ مورد، همه گرفته شد؛ روی ۳۴ تست `TiledSurfaceTests` و `SelfCheckTests`):** ۱) حذف آزادسازی کاشی بعد از `WritePixels` ← ۳ تست شکست. ۲) خراب‌کردن بررسی «همه صفر» ← ۱۳ شکست. ۳) خطا در انحراف خواندن و عرض کاشی ← ۱۴ شکست.",
        "**اصلاح درس ۳۴:** در تست `ADisplayThreadThatKeepsReading…` یک `ManualResetEventSlim` اضافه شد که خواننده پس از اولین دور حلقه `Set` می‌کند و آزمون پیش از `Begin` صبر می‌کند. پس از آن سه اجرای جداگانه‌ی آن تست و اجرای کامل سبز بود. همان تغییر در `lesson34.code.ts` و `course-code/lesson-34` هم اعمال شد (فایل کامل در درس ۳۴؛ این‌جا تکرار نشد).",
      ],
      files: [f("tests/PaintApp.Core.Tests/TiledSurfaceTests.cs", "فایل جدید.")],
    },
  ],
  changes: [
    "`PaintApp.Core.Layers`: `ICpuPixels`، `TiledSurface`، `TiledSurfaceFactory`، `SurfaceFactories`؛ موتور CPU به `ICpuPixels` وابسته شد؛ `DocumentFactory.Create` پارامتر کارخانه گرفت؛ پنجره همه‌ی لایه‌ها را با `FromEnvironment()` می‌سازد (پیش‌فرض کاشی‌ای).",
    "تجمعی: ۹۶۰ تست (۹۳۳ + ۲۷)، همه سبز. تست زمان‌محور درس ۳۴ اصلاح شد (بدون آن، ۹۳۳ هم در اجرای تکی شکست می‌خورد).",
    "هیچ درسی حذف نشد. `GpuLayerSurface` و مسیر GPU تغییر نکردند.",
  ],
  testing: {
    manual: [
      "(ویندوز، انجام‌نشده) برنامه را بدون متغیر محیطی اجرا کنید؛ منوی Help ▸ Surface info (درس ۳۵ب) باید `tiled` و «۰ کاشی» برای سند خالی بگوید؛ پس از یک خط چند کاشی.",
      "(ویندوز، انجام‌نشده) با `PAINTAPP_SURFACE=cpu` اجرا و همان خط را بکشید؛ ظاهر باید یکی باشد.",
      "(ویندوز، انجام‌نشده) سند ۸۰۰۰×۸۰۰۰ بسازید (سقف `MaxPixels` = ۶۴ میلیون پیکسل): پس از ساخت، Task Manager را ببینید. توجه: پس‌زمینه‌ی سفید همه‌ی کاشی‌ها را تخصیص می‌دهد؛ برای دیدن صرفه‌جویی پس‌زمینه را شفاف بگذارید.",
    ],
    automated: ["`TiledSurfaceTests` (۲۷ حالت). تجمعی ۹۶۰ سبز."],
    commonErrors: [
      { error: "`InvalidCastException` یا `NotSupportedException` با پیام «ICpuPixels»", cause: "لایه سطح GPU دارد (`GpuLayerSurface`) و به کامپوزیتور CPU رسیده", fix: "برای GPU از `GpuTreeCompositor` استفاده شود؛ در پنجره‌ی فعلی همه‌ی سطح‌ها CPU‌اند." },
      { error: "`ArgumentOutOfRangeException` از سازنده‌ی `TiledSurface`", cause: "اندازه‌ی کاشی توان ۲ نیست یا خارج از ۱۶ تا ۱۰۲۴ است، یا تعداد کاشی‌ها از `MaxTiles` بیشتر است", fix: "اندازه‌ی ۱۲۸ را نگه دارید." },
      { error: "حافظه با سطح کاشی‌ای هم زیاد است", cause: "پس‌زمینه‌ی غیرشفاف یا Fill روی کل بوم همه‌ی کاشی‌ها را تخصیص می‌دهد؛ یا `SetPixel` با رنگ صفر (آزاد نمی‌کند)", fix: "`Trim()` یا نوشتن صفر با `WritePixels`/`Fill`." },
    ],
    debug: ["`SurfaceInfo.Describe` (درس ۳۵ب) یا `surface.AllocatedTiles` را در دیباگر ببینید.", "برای مقایسه با مرجع، `PAINTAPP_SURFACE=cpu` را بگذارید و همان توالی را تکرار کنید."],
  },
  projectManagement: {
    title: "پیش از Refactor، رفتار فعلی را قفل کنید؛ بعد جایگزین را با همان قفل بسنجید",
    points: [
      "اینترفیس را از نیاز واقعی مصرف‌کننده‌ها بیرون بکشید (`Pixel`، `SetPixel`، `Fill`، `WritePixels(span)`)، نه از روی کلاس موجود.",
      "یک «راه برگشت» (متغیر محیطی) برای قابلیتی که روی ویندوز دیده نشده بگذارید.",
      "تست ناپایدار را پنهان نکنید: علتش را پیدا کنید (این‌جا زمان‌بندی نخ) و ناوردا (invariant) بنویسید.",
    ],
  },
  exercises: [
    { q: "چرا `SetPixel` کاشی را آزاد نمی‌کند ولی `WritePixels` می‌کند؟", hint: "هزینه‌ی بررسی «همه صفر» هر کاشی.", answer: "بررسی کاشی ۶۴ KB پیمایش می‌کند؛ در `WritePixels` یک بار به ازای یک نوشتن بزرگ است، ولی در `SetPixel` به ازای هر پیکسل می‌شد. `Trim()` همین کار را وقتی لازم است انجام می‌دهد." },
    { q: "با کاشی ۲۵۶ چه می‌شد؟", answer: "هر کاشی ۲۶۲٬۱۴۴ بایت و روی LOH بود؛ الگوی تخصیص/آزادسازی کاشی‌ها فشار GC نسل ۲ ایجاد می‌کرد (بر پایه‌ی مستندات؛ اندازه‌گیری نشده)." },
    { q: "یک تست بنویسید که ثابت کند `ReadPixels` تخصیص نمی‌دهد.", hint: "`AllocatedTiles` قبل و بعد.", answer: "`var s = new TiledSurface(300, 200); s.ReadPixels(new PixelRect(0,0,300,200)); Assert.Equal(0, s.AllocatedTiles);` (آزمایش نشده؛ تست `FreshSurface_OwnsNoTiles…` همین را برای `Pixel` و کل `ReadPixels` دارد).", answerCode: "var s = new TiledSurface(300, 200);\n_ = s.ReadPixels(new PixelRect(0, 0, 300, 200));\nAssert.Equal(0, s.AllocatedTiles);" },
    { q: "برای بوم بی‌نهایت (درس ۳۶) کدام بخش `TiledSurface` باید عوض شود؟", answer: "فقط شاخص: آرایه‌ی ثابت با دیکشنری یا شاخص قابل رشد با مبدأ منفی. موتور به `ICpuPixels` وابسته است و دست نمی‌خورد." },
  ],
  resources: [
    { title: "Microsoft Learn — Large object heap (LOH) on Windows", url: "https://learn.microsoft.com/en-us/dotnet/standard/garbage-collection/large-object-heap", kind: "official", verified: true },
    { title: "Microsoft Learn — MemoryExtensions.IndexOfAnyExcept", url: "https://learn.microsoft.com/en-us/dotnet/api/system.memoryextensions.indexofanyexcept", kind: "official", verified: true },
    { title: "Microsoft Learn — BitOperations.IsPow2", url: "https://learn.microsoft.com/en-us/dotnet/api/system.numerics.bitoperations.ispow2", kind: "official", verified: false },
    { title: "Microsoft Learn — Environment.GetEnvironmentVariable", url: "https://learn.microsoft.com/en-us/dotnet/api/system.environment.getenvironmentvariable", kind: "official", verified: false },
  ],
  dotnetNotes: [],
  dotnetNoNewNote:
    "قابلیت تازه‌ی .NET 10/11 لازم نبود. از امکانات قدیمی‌تر استفاده شد: `IndexOfAnyExcept` (.NET 8؛ صفحه باز شد و بازگشت `-۱` و رفتار آن تأیید شد)، `BitOperations.IsPow2/Log2`، سازنده‌ی اصلی کلاس (C# 12). صفحه‌ی LOH باز شد (آستانه‌ی ۸۵٬۰۰۰ بایت؛ توجه: آن صفحه خودش می‌گوید فقط LOH روی ویندوز را شرح می‌دهد). صفحه‌های `IsPow2` و `GetEnvironmentVariable` باز نشدند (`verified: false`). هیچ ادعایی درباره‌ی ساختار حافظه‌ی فتوشاپ نشده.",
};
