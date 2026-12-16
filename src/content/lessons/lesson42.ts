import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson42.code";

const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson42: Lesson = {
  id: "42-performance-lab",
  order: 42,
  title: "میز کارایی: اندازه‌گیری تکرارپذیر، ماتریس هزینه‌ی گروه‌های براش، بودجه‌ی تخصیص و BenchmarkDotNet",
  subtitle:
    "۴۱ درس ادعا کرده‌اند «سریع‌تر» یا «بدون تخصیص». این درس ابزاری می‌سازد که آن ادعاها را هر وقت خواستید دوباره بسنجد: یک اجراکننده‌ی درون‌پردازه‌ای با seed، زمان و بایت‌های تخصیص‌یافته، فایل خط پایه (baseline) و مقایسه، بودجه‌ی تخصیص که در تست واحد قابل‌اتکاست، شمارنده‌ی زنده‌ی هر ضربه در نوار وضعیت، پنجره‌ی Help ▸ Performance lab برای ویندوز، و ابزار کنسول با BenchmarkDotNet روی همان سناریوها. خروجی اصلی: جدول هزینه‌ی هر گروه پارامتر براش.",
  minutes: 120,
  tags: ["performance", "benchmark", "BenchmarkDotNet", "allocation budget", "baseline", "stroke meter", "seed", "tiered JIT", "WPF", "core-tested", "mutation test"],
  problem: {
    story: [
      "**وضعیت:** درس‌های ۲۶، ۳۱، ۳۲، ۳۲ت و ۳۵ هر کدام ادعای سرعت یا کم‌تخصیصی داشتند («هزینه از مساحت ضربه می‌آید نه از بوم»، «هر گام ۰٫۶MB»). هر ادعا یک‌بار روی یک ماشین اندازه‌گیری شد و در متن درس ماند. هیچ ابزاری نیست که بعد از درس ۴۱ بپرسد «هنوز همین‌طور است؟». و یک سؤال ساده‌تر هم بی‌پاسخ است: **هر گروه پارامتر براش (درس ۶ تا ۱۵) چقدر هزینه دارد؟** Dual Brush را روشن کنم، ضربه چند برابر کند می‌شود؟",
      "**چرا ساده نیست:** (۱) زمان نویز دارد: JIT، GC، برنامه‌های دیگر. (۲) تخصیص برعکس قطعی است (همان کد، همان بایت)؛ پس باید آن را در تست واحد بسنجیم نه زمان را. (۳) اولین جدول خود ما **غلط بود**: اولین سناریو دو برابر کندتر از کدِ یکسانِ بعدی درآمد (اثر ترتیب/JIT؛ ببینید گام ۱). اندازه‌گیری هم مثل بقیه‌ی کد باید تست شود. (۴) باید روی ویندوزِ شما هم بدون ابزار اضافه اجرا شود، نه فقط روی لینوکس نویسنده.",
      "**آنچه این درس می‌سازد:** `PaintApp.Core.Perf` (آمار، `IPerfCase`، `PerfRunner`، `PerfCatalog`، `PerfBaseline`، `PerfComparer`، `PerfBudgets`، `PerfReport`، `PerfEnvironment`، `StrokeMeter`)، شمارنده‌ی `StrokeWorker.LastStroke`، ابزار `tools/PaintApp.Bench` (حالت `lab` و حالت `bdn`)، `PerfLabWindow`، مورد SelfCheck `perf-lab` و مورد ۴۲ چک‌لیست. هیچ فایل انجین براش تغییر نکرد.",
      "**صراحت درباره‌ی Photoshop:** این درس هیچ ادعایی درباره‌ی سرعت یا الگوریتم Photoshop نمی‌کند و صفحه‌ی Adobe برایش بازنشد؛ همه‌ی اعداد مال انجین CPU خودمان‌اند، روی ماشین نویسنده (لینوکس، ۲ هسته‌ی منطقی).",
    ],
    goals: [
      "اجراکننده‌ی `PerfRunner`: گرم‌کردن زمان‌محور، میانه/p95/کمینه، بایت‌های تخصیص‌یافته‌ی نخ جاری (`GC.GetAllocatedBytesForCurrentThread`)، شمار GC، و `Checksum` که ثابت می‌کند کار تکرارپذیر است.",
      "کاتالوگ سناریو با seed: **ماتریس هزینه**ی براش (یک گروه روشن در هر ردیف)، سطح کاشی‌ای، ذخیره‌ی پراکنده/متراکم `.paintdoc`. افزودن سناریو = یک خط.",
      "`PerfBaseline` (JSON نسخه‌دار)، `PerfComparer` (قواعد «بدتر شد؟» به‌صورت کد)، `PerfBudgets` (بودجه‌ی تخصیص قابل‌اتکا در تست)، گزارش متنی مستقل از فرهنگ (culture).",
      "`StrokeMeter` و `StrokeWorker.LastStroke`: همان دو شمارنده روی ضربه‌های واقعی برنامه، در نوار وضعیت.",
      "`tools/PaintApp.Bench`: `lab` برای CI (کد خروج ۰/۱/۲) و `bdn` برای BenchmarkDotNet، روی همان سناریوها.",
      "پنجره: Help ▸ Performance lab… (اجرا، لغو، فازهای ضربه، ذخیره/مقایسه‌ی baseline، کپی گزارش)، SelfCheck `perf-lab`، چک‌لیست ۴۲.",
      "مستندسازی صادقانه‌ی یافته‌ها: کجا زمان می‌رود (Dual: ≈ ۱۲ برابر مرحله‌ی `Extend`) و کجا بایت (۸۲٪ تخصیص یک ضربه‌ی ساده در `End`).",
    ],
  },
  prerequisites: [
    "درس‌های ۶ تا ۱۵ (گروه‌های پارامتر براش و `ParameterSet`) و ۳۱ تا ۳۵ (کاشی‌ها، `TiledSurface`، `CpuStrokeRaster`)",
    "درس ۳۴ (`StrokeWorker`، `IUiScheduler`) و ۳۵ب (`SelfCheck`، `ManualChecklist`)",
    "درس ۳۶پ (`DocumentSnapshot.Capture` با `PixelStorage`)",
    "آمار مقدماتی: میانه، صدک",
  ],
  solutions: [
    {
      name: "راه‌حل الف: فقط BenchmarkDotNet",
      description: "یک پروژه‌ی کنسول با `[Benchmark]` و `[MemoryDiagnoser]` برای هر چیزی که می‌خواهیم بسنجیم. استاندارد صنعتی است.",
      pros: [
        "آمار حرفه‌ای: فرایند جدا، تشخیص outlier، گرم‌کردن خودکار، بازه‌ی اطمینان",
        "ستون `Allocated` را خودش می‌دهد",
        "هیچ کدی از حلقه‌ی اندازه‌گیری را ما نمی‌نویسیم و تست نمی‌کنیم",
      ],
      cons: [
        "در تست واحد نمی‌شود اجرایش کرد (ثانیه تا دقیقه؛ فرایند جدا؛ Release لازم)",
        "در برنامه‌ی WPF و روی ویندوز شما بدون خط فرمان در دسترس نیست",
        "«بودجه‌ی تخصیص» در CI همچنان باید با ابزار دیگری ساخته شود",
        "هر کس نتیجه را فقط با چشم می‌خواند؛ مقایسه با baseline پیش‌فرض ندارد (خودمان باید بنویسیم)",
      ],
    },
    {
      name: "راه‌حل ب: میز درون‌پردازه‌ای (Stopwatch + شمارنده‌ی تخصیص) به‌عنوان هسته، و BenchmarkDotNet به‌عنوان ابزار پژوهشگر روی همان سناریوها (انتخاب‌شده)",
      description: "`PerfRunner` سناریوی `IPerfCase` را گرم می‌کند، چند بار می‌سنجد و `PerfResult` می‌دهد. تست‌ها، پنجره‌ی WPF و CI همه همین هسته را صدا می‌زنند. `tools/PaintApp.Bench` همان `PerfCatalog` را به BenchmarkDotNet هم می‌دهد.",
      chosen: true,
      pros: [
        "یک تعریف از سناریو برای چهار مصرف‌کننده (تست، پنجره، CI، BenchmarkDotNet)",
        "بایت‌های تخصیص در تست واحد قابل‌اتکاست و زمان هرگز در تست سفت‌گیری نمی‌شود",
        "روی ویندوز شما بدون نصب چیزی در برنامه اجرا می‌شود",
        "ابزار خودمان را می‌شود تست و جهش‌آزمایی کرد؛ و با BenchmarkDotNet اعتبارسنجی متقابل داریم (گام ۵)",
      ],
      cons: [
        "آمار ما ساده است: بدون فرایند جدا، بدون حذف outlier، بدون کنترل توان/فرکانس CPU. یک عدد ما «نشانه» است نه «حکم»",
        "شمارنده‌ی تخصیص فقط نخ جاری را می‌بیند (سناریوها عمداً تک‌نخی‌اند)",
        "کد بیشتری برای نگه‌داری",
      ],
    },
    {
      name: "راه‌حل ج: فقط نمایه‌ساز (profiler) هر وقت کند شد",
      description: "بدون زیرساخت؛ وقتی کسی گزارش «کند است» داد، با نمایه‌ساز نگاه می‌کنیم.",
      pros: ["جواب «چرا» را می‌دهد (کدام تابع، کدام تخصیص)", "هزینه‌ی نگه‌داری صفر"],
      cons: ["جواب «آیا بدتر شد؟» را نمی‌دهد", "دستی و تکرارناپذیر است", "پسرفت را بعد از ماه‌ها می‌فهمید"],
    },
  ],
  decision:
    "راه‌حل ب. دلیل: فقط ب هم در تست واحد (بایت‌های تخصیص)، هم در پنجره‌ی ویندوز، هم در CI و هم کنار BenchmarkDotNet از یک تعریف سناریو استفاده می‌کند. BenchmarkDotNet را کنار نگذاشتیم؛ آن را «ابزار تحقیق» کردیم، چون آمارش بهتر از ماست. نمایه‌ساز (ج) جایگزین نیست و مکمل است: میز می‌گوید «کجا بدتر شد»، نمایه‌ساز می‌گوید «چرا». **همتای GPU:** زمان GPU باید با شیء پرس‌وجوی زمان (timer query) خودِ OpenGL سنجیده شود، نه `Stopwatch` روی CPU (فرمان‌های GPU ناهمزمان‌اند)؛ این در درس‌های ۳۸ تا ۴۰ می‌آید و اینجا پیاده نشد.",
  design: {
    text: [
      "**تعریف‌ها و فرمول‌ها (طراحی ما، نه استاندارد):** میانه‌ی فهرست مرتب‌شده‌ی `n` عضوی: عضو وسط (n فرد) یا میانگین دو عضو وسط. p95 به‌روش «نزدیک‌ترین رتبه»: عضو شماره‌ی `⌈p·n⌉` (از ۱). عدد اصلی گزارش میانه است چون یک GC یا یک وقفه‌ی زمان‌بند میانگین را می‌برد، میانه را نه.",
      "**بازه‌ها:** `Iterations` از ۱ تا ۱۰۰۰ (پنجره)، `Warmup ≥ 0` اجرا، `WarmupMs ≥ 0` (پیش‌فرض ۲۵۰)، سقف ایمنی `MaxWarmupRuns = 2000`. seed هر عدد غیرمنفی `ulong`. `p ∈ [0, 1]` وگرنه استثنا.",
      "**مقایسه با baseline (طراحی ما):** `ratio = max(now, MinMs) / max(before, MinMs)` با `MinMs = 0٫05`. «کندتر» اگر `ratio > 1 + τ` (`τ = 0٫25`)، «سریع‌تر» اگر `ratio < 1/(1+τ)`. تخصیص «بیشتر» اگر `now > before·(1+ρ) + A` با `ρ = 0٫10` و `A = 4096` بایت. زمان فقط وقتی مقایسه می‌شود که اثر انگشت ماشین (`OS|runtime|معماری|هسته‌ها|release`) برابر باشد؛ تخصیص همیشه (به CPU بستگی ندارد).",
      "**ترتیب در pipeline و اثر متقابل با بقیه:** `Create(seed)` (بیرون از زمان: ساخت بوم، مسیر، قلم) ← گرم‌کردن (حداقل `Warmup` اجرا و حداقل `WarmupMs` میلی‌ثانیه) ← `GC.Collect` ← حلقه‌ی اندازه‌گیری (`GetAllocatedBytesForCurrentThread` و `Stopwatch.GetTimestamp` دور هر `Run`) ← `Checksum()` (بیرون از زمان) ← `Dispose`. هر `Run` ضربه را می‌کشد و **`Undo` می‌کند** تا اجرای بعدی از همان بوم خالی شروع شود؛ بنابراین عدد گزارش «Begin+Extend+End+Undo» است (Undo ≈ ۰٫۷ms و ۰ بایت).",
      "**اثر متقابل با گروه‌های براش:** هر گروه (ترتیب ۱۰۰ نوک، ۲۰۰ شکل، ۳۰۰ پخش، ۴۰۰ انتقال، ۵۰۰ رنگ، ۶۰۰ بافت، ۷۰۰ دوگانه، ۸۰۰ لبه‌ی خیس) یک ردیف دارد که فقط همان را روشن می‌کند؛ ردیف `brush.all` همه را با هم دارد تا ببینیم هزینه‌ها جمع می‌شوند یا نه. مسیر و seed ثابت‌اند، پس اختلاف دو ردیف فقط از آن گروه می‌آید. (ولی تعداد dab هر ردیف فرق می‌کند: Scatter ۲۰۶۶ و Shape ۱۱۸۷ در برابر ۸۹۰؛ برای همین ستون «µs به‌ازای واحد» هم هست.)",
      "**random با seed:** مسیر ضربه، پیکسل‌های سناریوی سطح و تکه‌های سند همه از `new Random(int)` با seed می‌آیند. صفحه‌ی Microsoft Learn می‌گوید seed یکسان دنباله‌ی یکسان می‌دهد؛ **قولی درباره‌ی ثابت‌ماندن الگوریتم بین نسخه‌ها در همان صفحه پیدا نشد**، پس هیچ `Checksum` ثابتی در کد نمی‌گذاریم و فقط «دو اجرا با یک seed برابرند» و «دو seed متفاوت‌اند» را تست می‌کنیم. موتور براش خودش از `DabRandom` (درس ۴) استفاده می‌کند.",
      "**افزودن پارامتر/سناریوی جدید بدون بازنویسی:** سناریوی جدید یک خط در `PerfCatalog.All` است (تست `ANewScenarioNeedsNoChangeAnywhereElse` با `PerfCatalog.With` همین را ثابت می‌کند). گروه براش جدید (درس ۶: «کلاس بیفزایید، `BrushSettings` را عوض نکنید») یک `BrushRow` جدید می‌خواهد و ردیف هزینه‌اش خودکار در پنجره، CI و BenchmarkDotNet می‌آید.",
    ],
    diagram: `            PerfCatalog.All  (Id, Group, Title, Create(seed) → IPerfCase)
                   │
   ┌───────────────┼──────────────────────────┬─────────────────────────┐
   ▼               ▼                          ▼                         ▼
 unit tests    PerfLabWindow             Bench  lab                Bench  bdn
 (xUnit)       (Help ▸ Performance lab)  (CI، exit 0/1/2)          (BenchmarkDotNet)
   │               │                          │
   └───────┬───────┴──────────────────────────┘
           ▼
   PerfRunner.Measure:  Create ▸ warm-up(≥ Warmup runs AND ≥ WarmupMs) ▸ GC ▸ N × [ bytes₀, t₀, Run, t₁, bytes₁ ] ▸ Checksum
           ▼
   PerfResult ──▶ PerfReport (text / markdown)
           ├────▶ PerfBaseline (JSON, schema 1) ──▶ PerfComparer ──▶ PerfDelta (Slower / More / Missing …)
           └────▶ PerfBudgets.Check (بایت‌ها: همه‌جا برابر، قابل‌تست)

 برنامه‌ی در حال اجرا:  StrokeWorker.Process ── StrokeMeter (همان دو شمارنده) ──▶ LastStroke ──▶ نوار وضعیت`,
    diagramCaption: "نمودار جریان درس ۴۲: یک کاتالوگ، یک اجراکننده، چهار مصرف‌کننده. شمارنده‌ی زنده‌ی برنامه جدا از کاتالوگ است ولی همان دو شمارنده را دارد.",
  },
  steps: [
    {
      title: "گام ۱ — آمار و اجراکننده: `PerfStats`، `IPerfCase`، `PerfRunner`",
      body: [
        "`PerfStats` فقط میانه، صدک نزدیک‌ترین‌رتبه و `Summarize` دارد. ورودی خالی و `p` بیرون از ۰..۱ (حتی `NaN`) استثنا می‌دهد؛ ساکت‌کردن این‌ها یعنی گزارش عددِ بی‌معنی.",
        "`IPerfCase` چهار چیز می‌گوید: `Units/UnitName` (چه چیزی را می‌شمارید: dab، پیکسل)، `Run()` (تنها چیزی که زمان‌گیری می‌شود) و `Checksum()` (هش نتیجه، بیرون از زمان). قاعده‌ی طلایی: `Run` دنیا را همان‌طور که یافت می‌گذارد، وگرنه اجرای دهم با اجرای اول یک کار نمی‌کند.",
        "**گرم‌کردن زمان‌محور:** نسخه‌ی اول ما فقط `Warmup = 2` اجرا داشت و اولین سناریو (`brush.baseline`) ≈ ۵۷–۶۴ms درآمد در حالی که سناریوهای بعدی که کار **بیشتری** می‌کردند ≈ ۳۱–۳۶ms بودند. Microsoft Learn می‌گوید JIT لایه‌ای ابتدا کد سریع‌ساز و بعداً در پس‌زمینه کد بهینه می‌سازد؛ آستانه‌ها را قولی نمی‌دهد. پس به آستانه تکیه نمی‌کنیم: تا `WarmupMs` میلی‌ثانیه (و حداقل `Warmup` اجرا) اجرا می‌کنیم، با سقف ایمنی ۲۰۰۰ اجرا. بعد از این تغییر میانه‌ی baseline به ≈ ۴۷ms رسید و کمینه‌اش به ≈ ۳۳ms؛ **اثر ترتیب کوچک شد ولی از بین نرفت** (علت جدا نشد: JIT، GC روی ۲ هسته، فرکانس CPU).",
        "`GC.GetAllocatedBytesForCurrentThread` طبق Microsoft Learn بایت‌های تخصیص‌یافته روی heap مدیریت‌شده در طول عمر نخ را می‌دهد، نه بایت‌های زنده‌مانده و نه حافظه‌ی بومی؛ برای «اختلاف بین دو لحظه» مناسب است. به همین دلیل سناریوها عمداً **تک‌نخی** هستند (`Parallelism = 1`): نخ‌های `Parallel.ForEach` شمرده نمی‌شدند.",
        "میانه‌ی بایت‌ها در `BytesPerRun` و بیشینه در `MaxBytesPerRun` می‌آید؛ اولین اجرای اندازه‌گیری‌شده اغلب یک بافر را بزرگ می‌کند (HANDOFF ۳۲ت دیده بود).",
      ],
      files: [
        f("src/PaintApp.Core/Perf/PerfStats.cs", "جدید"),
        f("src/PaintApp.Core/Perf/PerfScenario.cs", "جدید: `IPerfCase`، `IPhasedPerfCase`، `PerfScenario`"),
        f("src/PaintApp.Core/Perf/PerfRunner.cs", "جدید"),
      ],
      callouts: [
        { kind: "info", title: "منبع", text: "GC.GetAllocatedBytesForCurrentThread، Stopwatch.GetElapsedTime (Microsoft Learn) و «Compilation config settings» خوانده شد. BenchmarkDotNet ابتدا «Getting started» را خواندیم؛ درباره‌ی گرم‌کردنِ خودش چیزی ادعا نمی‌کنیم." },
        { kind: "warn", title: "ناقص بودن گرم‌کردن", text: "اثر ترتیب هنوز هست (baseline اول، کمینه ≈ ۳۳ms در برابر ≈ ۲۷ms در ردیف‌های بعدی با کار بیشتر). هیچ عددی را «حکم» ندانید؛ ردیف را دوباره اجرا کنید یا از `bdn` استفاده کنید." },
      ],
    },
    {
      title: "گام ۲ — سناریوها: ماتریس هزینه‌ی براش، سطح کاشی‌ای و فایل",
      body: [
        "`StrokeCase` یک ضربه‌ی کامل (`Begin` ← `Extend` ← `End`) روی `TiledSurface` ۱۰۲۴² می‌کشد و `Undo` می‌کند. مسیر: ۹۰ نقطه‌ی زیگزاگ با فشار تصادفی، همه از seed. تعداد dab یک‌بار بیرون از زمان با `StrokeSession` شمرده می‌شود تا ستون «µs/dab» معنا داشته باشد.",
        "ده ردیف `brush.*`: baseline، shape-dynamics، scatter، transfer، color، texture، dual، noise، wet-edges و all. به‌علاوه `brush.diameter-500` (قلم ۵۰۰ روی ۲۰۴۸²، ۱۲ نقطه: همان سناریوی «براش ۵۰۰» درس ۳۲ت)، `surface.tiled-write-read`، و دو ردیف `file.paintdoc-sparse/-dense` که ادعای درس ۳۶پ را به عدد تبدیل می‌کنند.",
        "**نتیجه‌ی اندازه‌گیری** (لینوکس، Debian 12، ۲ هسته‌ی منطقی Xeon 2.6GHz، .NET 11.0.1، Release، ۱۱ اجرا، یک بار؛ **نه ویندوز**): baseline ≈ ۴۷٫۶ms برای ۸۹۰ dab؛ shape ≈ ۳۶؛ transfer ≈ ۳۴؛ color ≈ ۳۱؛ noise ≈ ۴۰؛ texture ≈ ۴۲؛ wet ≈ ۳۹؛ scatter ≈ ۷۷ (۲۰۶۶ dab)؛ **dual ≈ ۲۲۷**؛ all ≈ ۳۶۲ (۲۷۵۴ dab). فایل: sparse ≈ ۳٫۷ms و ۱٫۵MiB، dense ≈ ۴۵ms و ۳۲MiB.",
        "**یافته ۱ — زمان:** Dual Brush بیش از هر گروه دیگر هزینه دارد: مرحله‌ی `Extend` از ≈ ۱۹ms به ≈ ۲۲۹ms می‌رود (≈ ۱۲ برابر) و کل ضربه ≈ ۴–۵ برابر می‌شود. دلیلش در طراحی درس ۱۴ است (ماسک سلولی برای هر پیکسل محاسبه می‌شود و ذخیره نمی‌شود)؛ **این توضیح فرضیه است**، با نمایه‌ساز تأیید نشد. این دقیقاً همان جایی است که GPU (درس ۱۴) برای آن طراحی شد.",
        "**یافته ۲ — بایت:** یک ضربه‌ی ساده ≈ ۲۵٫۶MB تخصیص می‌دهد و `--phases` نشان می‌دهد ≈ ۲۱MB آن در `End` است، ≈ ۴٫۴MB در `Extend`، ≈ ۰٫۲MB در `Begin` و ۰ در `Undo`. یعنی تخصیص با **مستطیل ضربه** می‌رود (۱۰ گروه بی‌هزینه‌ی دینامیک همه همان ≈ ۲۵٫۶MB؛ Scatter که جعبه را بزرگ می‌کند ≈ ۳۶MB؛ قلم ۵۰۰ ≈ ۱۳۵MB)، نه با تعداد dab. این آرایه‌ها بزرگ‌اند (بالای آستانه‌ی ۸۵٬۰۰۰ بایتی heap اشیای بزرگ) و در لاب حدود نیمی از اجراها یک GC نسل ۲ ساختند (ستون gen0/1/2: مثلاً ۸/۷/۶ در ۱۱ اجرا). **علت دقیق در `End` (بسته‌ی Undo؟ صفحه‌ی آلفای float؟) نمایه‌ساز تخصیص می‌خواهد و انجام نشد.** این یک بدهی است، نه رفع‌شده (تمرین ۴).",
        "**اندازه‌گیری برابر BenchmarkDotNet:** ستون `Allocated` آن برای هر دو سناریوی آزموده ۲۵٫۰۳MB (`1KB = 1024B`) است؛ میز ما ۲۵٬۶۲۹ KiB = ۲۵٫۰۳ MiB گزارش می‌دهد؛ دو ابزار مستقل یک عدد دادند.",
      ],
      files: [f("src/PaintApp.Core/Perf/PerfCatalog.cs", "جدید")],
      figures: [
        {
          src: "figures/l42-cost-matrix.svg",
          alt: "نمودار میله‌ای انباشته‌ی زمان و تخصیص هر ضربه به تفکیک Begin، Extend، End و Undo برای ده ردیف براش",
          caption: "اندازه‌ی واقعی `lab --phases` (لینوکس، ۲ هسته، Release، یک اجرای گرم‌شده برای هر ردیف). نمودار داده‌ی اندازه‌گیری‌شده است، نه عکس برنامه و نه Photoshop. ردیف dual در `Extend` و ردیف all در `Extend` بلندترین‌اند؛ تخصیص همه‌جا تقریباً به `End` تعلق دارد.",
        },
      ],
      callouts: [
        { kind: "unverified", title: "علت‌ها فرضیه‌اند", text: "چرا Dual در Extend کند است و چرا End ≈ ۲۱MB می‌گیرد، با نمایه‌ساز دیده نشد. جدول «کجا» را درست می‌دهد، «چرا» را نه." },
      ],
    },
    {
      title: "گام ۳ — baseline، مقایسه، بودجه و گزارش",
      body: [
        "`PerfBaseline` یک رکورد JSON با `schema` است؛ `FromJson` یا baseline کامل می‌دهد یا `FormatException` با جمله‌ای قابل‌فهم (فایل دیگر، schema دیگر، شناسه‌ی تکراری). هرگز نیمه‌خوانده برنمی‌گردد.",
        "`PerfComparer` قواعد را به کد تبدیل می‌کند و هر قاعده تست جدا دارد: زمان فقط روی ماشین یکسان، تخصیص همیشه، «گم‌شده» فقط وقتی خواسته شود (در پنجره اجرای جزئی عادی است)، «تازه» هرگز رگرسیون نیست.",
        "`PerfBudgets.Default` سقف بایت هر سناریو را دارد؛ هر عدد از اندازه‌گیری آمده و ۱٫۵ برابر جا دارد، با یک جمله «چه چیزی را حفظ می‌کند». چرا بایت و نه زمان؟ چون بایت روی هر ماشین یکی است و تست قرمزِ ناپایدار آدم‌ها را عادت می‌دهد قرمز را نادیده بگیرند. تست `TheRealBrushStrokesStayInsideTheirAllocationBudgets` همه‌ی سناریوهای بودجه‌دار را واقعاً اجرا می‌کند و تست دیگری مطمئن می‌شود بودجه‌ی یتیم (سناریوی حذف‌شده) نمی‌ماند.",
        "`PerfReport` از `CultureInfo.InvariantCulture` استفاده می‌کند: گزارشی که در یک باگ‌ریپورت می‌چسبانید روی هر ماشین یک‌جور خوانده شود (تست با فرهنگ `de-DE` آن را می‌آزماید). `PerfEnvironment.Warnings` دلیل‌های بی‌اعتمادی را فهرست می‌کند: Debug، دیباگر وصل، یک هسته، متغیر `PAINTAPP_SURFACE`.",
      ],
      files: [
        f("src/PaintApp.Core/Perf/PerfBaseline.cs", "جدید: `MachineInfo`، `BaselineEntry`، `PerfBaseline`"),
        f("src/PaintApp.Core/Perf/PerfComparer.cs", "جدید"),
        f("src/PaintApp.Core/Perf/PerfBudget.cs", "جدید"),
        f("src/PaintApp.Core/Perf/PerfReport.cs", "جدید"),
        f("src/PaintApp.Core/Perf/PerfEnvironment.cs", "جدید"),
      ],
      callouts: [
        { kind: "warn", title: "بودجه‌ها اعداد ما روی لینوکس‌اند", text: "روی ویندوز ممکن است تخصیص فرق کند (مثلاً تفاوت runtime). اگر تست بودجه آنجا قرمز شد، اول عدد واقعی را در گزارش ببینید؛ بالا بردن بودجه بدون فهمیدن دلیلش ممنوع است (فیلد `Why`)." },
      ],
    },
    {
      title: "گام ۴ — شمارنده‌ی زنده‌ی ضربه: `StrokeMeter` و `StrokeWorker.LastStroke`",
      body: [
        "لاب «سناریوی ساختگی» می‌سنجد؛ ولی کاربر ضربه‌ی واقعی می‌کشد. `StrokeMeter` همان دو شمارنده را دور هر گام کارگر درس ۳۴ می‌گذارد: زمان صرف‌شده **داخل** صدا زدن براش (نه انتظار برای قلم)، بدترین گام و بایت‌های تخصیص‌یافته‌ی نخ کارگر. ساعت‌ها قابل‌تزریق‌اند تا تست بگوید «این گام ۷ms بود».",
        "تغییر `StrokeWorker` فقط افزودنی است: `_meter` فقط زیر `_gate` و فقط از نخ کارگر لمس می‌شود؛ `Begin` و `Cancel` آن را ریست می‌کنند؛ `End` نتیجه را در `_lastStroke` می‌نویسد **پیش از** صف‌کردن `Finished` تا کنترل‌کننده‌ی رویداد همیشه عدد همین ضربه را ببیند.",
        "جهش M15 (انتشار بعد از صف‌کردن) ابتدا **جان به در برد**: با `ManualUiScheduler` رویداد تازه بعد از پایان کارگر اجرا می‌شود و رقابت دیده نمی‌شد. تست دوم با `InlineScheduler` (که عمداً قرارداد «پیش از بازگشت اجرا نکن» را می‌شکند تا ترتیب قابل‌مشاهده شود) آن را گرفت.",
        "محدودیت‌ها: نخ‌های `Parallel.ForEach` شمرده نمی‌شوند (در برنامه `Parallelism` پیش‌فرض هسته‌ها منهای یک است)، پس «MB allocated» نوار وضعیت **کران پایین** است؛ و برای Smudge/پاک‌کن عدد همین است ولی با لاب مقایسه نشده.",
      ],
      files: [
        f("src/PaintApp.Core/Perf/StrokeMeter.cs", "جدید"),
        f("src/PaintApp.Core/Threading/StrokeWorker.cs", "تغییر: `_meter`، `LastStroke`، اندازه‌گیری در `Process`؛ بقیه بدون تغییر"),
      ],
    },
    {
      title: "گام ۵ — ابزار کنسول: `lab` برای CI و `bdn` برای BenchmarkDotNet",
      body: [
        "`dotnet run -c Release --project tools/PaintApp.Bench -- lab --iterations 11 --save baseline.json` گزارش می‌دهد و baseline می‌نویسد؛ `--compare baseline.json` مقایسه می‌کند؛ `--budgets` بودجه را می‌سنجد؛ `--phases` فاز هر ضربه را چاپ می‌کند. کد خروج: ۰ سالم، ۱ رگرسیون یا نقض بودجه، ۲ آرگومان بد. این را می‌شود در هر CI گذاشت؛ **فایل workflow در این درس ننوشته شد** (بدهی).",
        "`bdn` بقیه‌ی آرگومان‌ها را به BenchmarkDotNet می‌دهد (`bdn --filter \"*brush.dual*\"`). از `InProcessEmitToolchain` استفاده کردیم تا پروژه‌ی تولیدی جداگانه ساخته نشود؛ هزینه‌ی آن (برخلاف فرایند جدا) اشتراک runtime با میزبان است. نسخه‌ی `BenchmarkDotNet 0.15.8` است و روی `net11.0` ریستور و ساخته شد.",
        "اجرای واقعی (ShortRun، N=۳، **بازه‌ی خطا بزرگ است**: ±۶۸ms برای baseline): baseline ≈ ۳۷٫۶ms، dual ≈ ۲۲۸٫۸ms، هر دو `Allocated = 25.03 MB`. این اجرای کوتاه فقط نسبت و تخصیص را تأیید می‌کند، نه عدد دقیق را. برای عدد دقیق `Job.Default` (بدون `ShortRun`) و ماشینِ ساکت لازم است؛ آن را اجرا نکردیم.",
      ],
      files: [
        f("Directory.Packages.props", "تغییر: `BenchmarkDotNet` 0.15.8 افزوده شد"),
        f("PaintApp.slnx", "تغییر: `tools/PaintApp.Bench` افزوده شد"),
        f("tools/PaintApp.Bench/PaintApp.Bench.csproj", "جدید"),
        f("tools/PaintApp.Bench/Program.cs", "جدید"),
        f("tools/PaintApp.Bench/LabCommand.cs", "جدید"),
        f("tools/PaintApp.Bench/BrushBenchmarks.cs", "جدید"),
      ],
      callouts: [
        { kind: "info", title: "منبع", text: "https://benchmarkdotnet.org/articles/guides/getting-started.html خوانده شد: بسته‌ی NuGet، `[Benchmark]`، `[MemoryDiagnoser]`، اجرا در Release. آنچه درباره‌ی `InProcessEmitToolchain` نوشتیم از کامپایل و اجرای خودمان است نه از آن صفحه." },
      ],
    },
    {
      title: "گام ۶ — اتصال به برنامه: پنجره، SelfCheck، چک‌لیست، نوار وضعیت",
      body: [
        "`PerfLabWindow` (کد بدون XAML، مثل `InfiniteWindow`) فهرست سناریوها را با چک‌باکس نشان می‌دهد، با `Task.Run` اجرا می‌کند (پنجره زنده می‌ماند)، پیشرفت را با `Progress<string>` می‌گیرد و لغو را با `CancellationToken` می‌فرستد. دکمه‌ها: Run selected، Cancel، **Phases of a stroke** (Begin/Extend/End/Undo هر ردیف براش)، Save baseline…، Compare with baseline…، Copy report. اگر Debug یا دیباگر وصل باشد، جعبه‌ی نارنجی هشدار می‌دهد.",
        "منو: Help ▸ Performance lab… (`OnPerfLab`، یک پنجره در هر زمان). نوار وضعیت: `PerfText` بعد از هر ضربه‌ی ثبت‌شده `LastStroke.ToStatusText()` را می‌نویسد.",
        "SelfCheck `perf-lab` (چهاردهمین خط): همان سناریوی baseline را دو بار با seed یکسان می‌سنجد (چک‌سام برابر)، بودجه را می‌سنجد، baseline را از JSON می‌خواند، «خودش» را رگرسیون نمی‌بیند و baselineِ دست‌کاری‌شده (ده برابر بهتر) را «Slower + More» می‌بیند. چک‌لیست ۴۲ مراحل دستی ویندوز را دارد.",
        "**همه‌ی چیزهای این درس در پروژه‌ی .NET استفاده می‌شوند:** `PerfRunner`/`PerfCatalog`/`PerfComparer` ← پنجره؛ `PerfBaseline`/`PerfBudgets` ← پنجره، `lab` و SelfCheck؛ `StrokeMeter` ← `StrokeWorker` ← نوار وضعیت؛ `PerfEnvironment` ← پنجره و `lab`. ⚠ **هیچ‌کدام از UIها روی ویندوز اجرا نشده**؛ فقط `dotnet build -warnaserror` (با `EnableWindowsTargeting`) موفق است.",
      ],
      files: [
        f("src/PaintApp.Wpf/PerfLabWindow.cs", "جدید"),
        f("src/PaintApp.Wpf/MainWindow.PerfLab.cs", "جدید"),
        f("src/PaintApp.Wpf/MainWindow.xaml", "تغییر: آیتم منوی Performance lab و `PerfText` در نوار وضعیت؛ بقیه بدون تغییر"),
        f("src/PaintApp.Wpf/MainWindow.Display.cs", "تغییر: `OnStrokeFinished` متن شمارنده را می‌نویسد؛ بقیه بدون تغییر"),
        f("src/PaintApp.Core/Diagnostics/SelfCheck.cs", "تغییر: مورد `perf-lab`؛ بقیه بدون تغییر"),
        f("src/PaintApp.Core/Diagnostics/ManualChecklist.cs", "تغییر: مورد ۴۲؛ بقیه بدون تغییر"),
      ],
    },
    {
      title: "گام ۷ — تست‌ها",
      body: [
        "`PerfLabTests` (۵۱ تست تازه در کل پروژه: ۱۱۸۴ ← ۱۲۳۵): آمار (میانه‌ی زوج/فرد، صدک، ورودی بد)؛ اجراکننده (تعداد اجرا، seed، setup خارج از زمان، زمان واقعی با `Sleep`، بایت‌های یک تخصیص شناخته‌شده ۱۰۰٬۰۰۰ بایت، اجرای خالی < ۲KiB، بیشینه‌ی جدا از میانه، لغو، گرم‌کردن زمان‌محور و سقف ایمنی)؛ کاتالوگ (شناسه یکتا، **هر سناریو با seed یکسان نتیجه‌ی یکسان**، seed دیگر کار دیگر، اجرای دهم = اجرای اول، سناریوی تازه بدون تغییر جای دیگر، **هر گروه براش پیکسل‌ها را واقعاً عوض می‌کند**)؛ فازها؛ بودجه (واقعی)؛ baseline و مقایسه (جدول‌های `Theory`)؛ گزارش با `de-DE`؛ محیط؛ `StrokeMeter`؛ و `StrokeWorker`.",
        "**جهش‌ها (۱۵؛ `scripts/mutate42.py`):** ۱۴ گرفته شد. M9 (ریست در `Cancel` برداشته شود) **معادل** است چون `Begin` هم ریست می‌کند؛ M15 ابتدا زنده ماند و پس از تست `InlineScheduler` گرفته شد.",
        "**چه چیزی عمداً تست نشد:** زمان واقعی بیش از «حدود ۳۰ms وقتی ۳۰ms خوابیده‌ایم»؛ هیچ تست واحدی نمی‌گوید «ضربه باید زیر X ms باشد».",
      ],
      files: [
        f("tests/PaintApp.Core.Tests/PerfLabTests.cs", "جدید"),
        f("tests/PaintApp.Core.Tests/SelfCheckTests.cs", "تغییر: فهرست درس‌های چک‌لیست شامل ۴۲؛ بقیه بدون تغییر"),
      ],
    },
  ],
  changes: [
    "جدید: `Perf/PerfStats.cs`، `PerfScenario.cs`، `PerfRunner.cs`، `PerfCatalog.cs`، `PerfBaseline.cs`، `PerfComparer.cs`، `PerfBudget.cs`، `PerfReport.cs`، `PerfEnvironment.cs`، `StrokeMeter.cs`؛ `tools/PaintApp.Bench/*` (۴ فایل + csproj)؛ `PerfLabWindow.cs`، `MainWindow.PerfLab.cs`؛ `PerfLabTests.cs`؛ `scripts/mutate42.py`؛ شکل `l42-cost-matrix.svg`.",
    "تغییر: `StrokeWorker` (`LastStroke`، اندازه‌گیری در `Process`)، `SelfCheck` (چهارده بررسی)، `ManualChecklist` (۲۲ مورد)، `MainWindow.xaml` (منو و `PerfText`)، `MainWindow.Display.cs`، `SelfCheckTests`، `Directory.Packages.props` (BenchmarkDotNet)، `PaintApp.slnx`.",
    "حذف: هیچ فایل یا درسی حذف نشد. **انجین براش (`PaintApp.Core/Brushes`) و `CpuStrokeRaster` بدون تغییر ماند**؛ ۱۱۸۴ تست قبلی بدون تغییر سبزند.",
  ],
  testing: {
    manual: [
      "ویندوز: Help ▸ Self-check… ← چهارده خط PASS، از جمله `perf-lab`.",
      "برنامه را **بدون دیباگر و در Release** اجرا کنید (`dotnet run -c Release --project src/PaintApp.Wpf`). Help ▸ Performance lab…: جعبه‌ی هشدار باید خالی باشد. Run selected را بزنید.",
      "Phases of a stroke را با ردیف‌های `brush.baseline`، `brush.dual` و `brush.scatter` تیک‌خورده بزنید؛ باید `End` بیشترین KiB و در dual `Extend` بیشترین ms را داشته باشد (روی لینوکس چنین بود؛ روی ویندوز اجرا نشده).",
      "Save baseline…، دوباره اجرا، Compare with baseline…: «No regression» یا حداکثر یک ردیف Slower (اگر کامپیوتر مشغول است دوباره اجرا کنید).",
      "یک ضربه‌ی بلند با قلم ۲۰۰ بکشید؛ سمت راست نوار وضعیت باید «brush: N steps, X ms busy …» بنویسد و با بزرگ‌ترکردن قلم رشد کند.",
    ],
    automated: [
      "`dotnet test`: ۱۲۳۵ تست، همه موفق (۱۱۸۴ ← ۱۲۳۵). SDK `11.0.101` روی لینوکس.",
      "ساخت کل solution (Core، Rendering، Wpf با XAML، Preview، Bench و تست‌ها) با `-warnaserror` موفق.",
      "SelfCheck روی هر دو سطح (`tiled` و `cpu`) با `SelfCheckTests` اجرا می‌شود و `perf-lab` را هم می‌گیرد.",
      "جهش: ۱۴ از ۱۵ گرفته شد، یکی معادل (M9)؛ M15 پس از افزودن تست `InlineScheduler`.",
      "BenchmarkDotNet (`bdn`) برای دو سناریو اجرا شد و موفق بود (ShortRun)؛ `Job.Default` اجرا نشد.",
    ],
    commonErrors: [
      { error: "اولین ردیف جدول بی‌دلیل کندتر از بقیه است", cause: "گرم‌کردن کوتاه؛ کد هنوز در لایه‌ی اول JIT است", fix: "`WarmupMs` را بالا ببرید؛ یا ردیف را دوباره اجرا کنید؛ یا `bdn`. اثر کاملاً حذف نمی‌شود." },
      { error: "تخصیص صفر یا بسیار کم در سناریویی که باید زیاد باشد", cause: "کار روی نخ دیگری انجام می‌شود و شمارنده فقط نخ جاری را می‌بیند", fix: "سناریو را تک‌نخی کنید (`Parallelism = 1`)." },
      { error: "تست بودجه روی ویندوز قرمز است", cause: "بودجه‌ها از اندازه‌گیری لینوکس‌اند", fix: "عدد واقعی را در گزارش ببینید، دلیل را بفهمید، بعد بودجه را با نوشتن `Why` عوض کنید." },
      { error: "baseline قدیمی همیشه «Slower» می‌گوید", cause: "نسخه‌ی OS/runtime یا تعداد هسته عوض شده؛ ولی اثر انگشت یکی است (یا عکس)", fix: "baseline را روی همین ماشین دوباره بگیرید؛ زمان بین ماشین‌ها مقایسه نمی‌شود." },
      { error: "Compare همه‌چیز را «MISSING» می‌کند", cause: "اجرای جزئی با `reportMissing: true`", fix: "پنجره `false` می‌فرستد؛ در CI فقط وقتی `--filter` ندارید." },
      { error: "گزارش روی ماشین ایرانی با ویرگول اعشار می‌آید", cause: "فرمت با فرهنگ جاری", fix: "همه‌جا `CultureInfo.InvariantCulture` (تست `de-DE` دارد)." },
    ],
    debug: [
      "`dotnet run -c Release --project tools/PaintApp.Bench -- lab --phases --filter brush.dual`: زمان و بایت هر فاز.",
      "`PerfCatalog.Find(id).Create(1).Checksum()` را دو بار صدا بزنید؛ اگر فرق کرد سناریو تکرارپذیر نیست (یک منبع تصادفی بدون seed).",
      "اگر بایت‌ها پایدار نیستند، `MaxBytesPerRun` را با `BytesPerRun` مقایسه کنید: اولین اجرا بافر بزرگ می‌کند؟",
      "برای «چرا»: نمایه‌ساز تخصیص روی همان سناریو؛ میز فقط می‌گوید «کجا».",
    ],
  },
  projectManagement: {
    title: "افزودن پارامتر یا سناریوی جدید بدون بازنویسی انجین؛ و CI",
    points: [
      "پارامتر براش جدید: کلاس `BrushParameter<T>` (درس ۶) + یک `BrushRow` در `PerfCatalog` + (در صورت نیاز) یک خط بودجه. پنجره، `lab`، `bdn` و SelfCheck تغییر نمی‌کنند.",
      "هر بودجه یک جمله‌ی «چرا» دارد. بودجه‌ای که نمی‌شود توضیح داد اولین‌بار که قرمز شود بالا برده می‌شود و ارزشش را از دست می‌دهد.",
      "`PerfBudgets` در تست واحد؛ `lab --compare` و زمان فقط روی ماشین ثابتی که baseline‌اش را دارد (یک runner اختصاصی)، نه روی CI مشترک.",
      "نام شناسه‌ی سناریو کلید فایل baseline است: عوض‌کردنش baseline‌های قدیمی را «Missing» می‌کند.",
    ],
  },
  exercises: [
    {
      q: "baseline: ۳۰ms، اندازه‌گیری تازه: ۴۰ms، `τ = 0٫25`، همان ماشین. حکم چیست؟ اگر تازه ۳۷٫۵ms بود چه؟",
      hint: "ratio = ۴۰ / ۳۰.",
      answer: "۴۰/۳۰ = ۱٫۳۳ > ۱٫۲۵ ⇒ Slower (رگرسیون). ۳۷٫۵/۳۰ = ۱٫۲۵ دقیقاً، و شرط `>` است نه `>=` ⇒ Same. (تست `Comparer_TimeVerdicts_FollowTheTolerance` همین مرز را دارد و جهش M7 آن را می‌گیرد.)",
    },
    {
      q: "چرا بودجه‌ی تخصیص در تست واحد می‌آید ولی «ضربه باید زیر ۵۰ms باشد» نه؟",
      answer: "بایت‌ها خاصیت کدند (و نسخه‌ی runtime) و روی هر ماشین یکی‌اند؛ زمان به CPU، بار ماشین، JIT و GC بستگی دارد. تست قرمز ناپایدار آدم را عادت می‌دهد قرمز را نادیده بگیرد. تست `Allocation_IsTheSameOnEveryRepeat` همین پایداری را اندازه‌ی ±۱۰٪ ثابت می‌کند.",
    },
    {
      q: "تمرین: یک ردیف `brush.texture-large` بیفزایید که بافت با `Scale = 8` و `Preset = Dots` داشته باشد. چه فایل‌هایی عوض می‌شوند؟",
      answer: "فقط `PerfCatalog.cs`: یک تابع پیکربندی و یک `BrushRow`. بودجه اختیاری است. تست کاتالوگ شناسه‌ی یکتا و تکرارپذیری را خودکار می‌گیرد؛ `Catalog_EveryScenarioIsRepeatable` ردیف تازه را هم می‌آزماید.",
      answerCode: `private static void TextureLarge(BrushSettings b)
{
    TextureBrush t = b.Get<TextureBrush>();
    t.Enabled = true;
    t.Preset = TexturePreset.Dots;
    t.Scale = 8f;
}
// در PerfCatalog.All:
BrushRow("texture-large", "Texture: dots, scale 8", TextureLarge),`,
    },
    {
      q: "تمرین ۴ (بدهی): فرضیه — ≈ ۸۲٪ تخصیص یک ضربه‌ی ساده در `End` بسته‌ی Undo و صفحه‌ی آلفا است. با یک نمایه‌ساز تخصیص آن را بیازمایید. اگر درست بود، چه چیزی را بازیافت (pool) می‌کنید و کدام تست باید ثابت بماند؟",
      answer: "نمایه‌ساز را روی `brush.baseline` اجرا کنید و بزرگ‌ترین تخصیص‌دهنده‌ها را در `CpuStrokeRunner.End` ببینید. اگر بافر پیکسل «قبل/بعد» و `AlphaPlane` بودند، می‌شود از `ArrayPool` یا بافر نگه‌داشته‌شده در runner (مثل `_pool` raster درس ۲۶) استفاده کرد. **بسته‌ی Undo باید تا وقتی در پشته‌ی Undo است زنده بماند**، پس فقط `AlphaPlane` را می‌شود بازیافت کرد. تست‌های طلایی (`GoldenMasterTests`) باید بایت‌به‌بایت سبز بمانند و بودجه‌ی `brush.baseline` را پایین بیاورید.",
    },
  ],
  resources: [
    { title: "Microsoft Learn — GC.GetAllocatedBytesForCurrentThread (بایت‌های تخصیص‌یافته‌ی نخ جاری در طول عمرش؛ حافظه‌ی بومی شمرده نمی‌شود؛ مناسب اندازه‌گیری اختلاف)", url: "https://learn.microsoft.com/en-us/dotnet/api/system.gc.getallocatedbytesforcurrentthread", kind: "official", verified: true },
    { title: "Microsoft Learn — Stopwatch.GetElapsedTime (GetTimestamp و اختلاف دو برچسب زمانی)", url: "https://learn.microsoft.com/en-us/dotnet/api/system.diagnostics.stopwatch.getelapsedtime", kind: "official", verified: true },
    { title: "Microsoft Learn — Compilation config settings (JIT لایه‌ای: لایه‌ی اول سریع‌ساز، لایه‌ی دوم بهینه در پس‌زمینه؛ Quick JIT؛ Dynamic PGO)", url: "https://learn.microsoft.com/en-us/dotnet/core/runtime-config/compilation", kind: "official", verified: true },
    { title: "Microsoft Learn — Random(Int32) (seed یکسان ⇒ دنباله‌ی یکسان؛ قول بین نسخه‌ها در همان صفحه نیامده)", url: "https://learn.microsoft.com/en-us/dotnet/api/system.random.-ctor", kind: "official", verified: true },
    { title: "BenchmarkDotNet — Getting started ([Benchmark]، [MemoryDiagnoser]، اجرا در Release، گزارش‌ها)", url: "https://benchmarkdotnet.org/articles/guides/getting-started.html", kind: "official", verified: true },
  ],
  dotnetNotes: [],
  dotnetNoNewNote:
    "قابلیت تازه‌ی .NET 10/11 لازم نشد. از سازنده‌ی اصلی (primary constructor)، عبارت‌های مجموعه `[..]`، `record`، تطبیق الگو و `Stopwatch.GetElapsedTime` استفاده شد؛ نسخه‌ی عرضه‌ی هر کدام را در این نوبت بررسی نکردیم و ادعایی درباره‌ی «تازه‌بودن»شان نمی‌کنیم. فقط می‌دانیم همه روی SDK `11.0.101` ساخته و تست شدند.",
};
