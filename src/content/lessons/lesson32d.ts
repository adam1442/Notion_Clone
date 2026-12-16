import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson32d.code";

const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson32d: Lesson = {
  id: "32d-big-brush-big-canvas",
  order: 32.3,
  title: "براش ۵۰۰ روی بوم ۴۰۹۶²: بافرهای قابل‌استفاده‌ی مجدد برای پیش‌نمایش، و اندازه‌گیری صادقانه",
  subtitle:
    "درس ۳۱ حافظه‌ی بافر ضربه و درس ۳۲ سایه‌زنی را درست کردند. این درس به بدهی ۱۲۳ می‌پردازد: پیش‌نمایش هر گام سه آرایه‌ی بزرگ (روی LOH) می‌ساخت. با بافر مشترک، تخصیص هر گام از ۸٫۶MB به ۰٫۶MB رسید و میانگین زمان `Extend` ۱۳ تا ۱۴٪ کمتر شد (یک ماشین، یک اجرا). پروفایل هم نشان داد که سقف اصلی هنوز سایه‌زنی dab‌هاست؛ آن را ادعا نمی‌کنیم که حل شده.",
  minutes: 120,
  tags: ["performance", "LOH", "GC", "scratch buffers", "4096", "brush 500", "golden master", "allocation budget", "core-tested"],
  problem: {
    story: [
      "درخواست کاربر: «بهبود پرفورمنس با براش سایز ۵۰۰ روی بوم ۴۰۹۶». بدهی ۱۲۳ (نوبت ۲۸) می‌گفت پیش‌نمایش هر گام آرایه‌ی تازه می‌سازد.",
      "**پروفایل پیش از تغییر (لینوکس، ۲ هسته، Release، براش ۵۰۰، هشت گام ۲۵۰ پیکسلی روی ۴۰۹۶²):** میانگین `Extend` ≈ ۳۳–۵۰ms؛ `End` ≈ ۷۵–۱۲۰ms؛ تخصیص هر گام ≈ **۸٫۶–۱۱٫۳ MB**. تفکیک یک گام در یک نخ: `Draw` (دو dab) ≈ ۲۶ms، `PreviewPremultiplied` ≈ ۲ms. یعنی بیشتر زمان همان سایه‌ی dab است (۴۰۰ هزار پیکسل برای دو dab) و پیش‌نمایش ارزان است، ولی **۶ مگابایت از آن ۸٫۶ مگابایت یک آرایه‌ی `Vector4[]` است** و هر آرایه‌ی بالای ۸۵٬۰۰۰ بایت روی LOH می‌رود.",
      "طبق مستندات Microsoft Learn، اشیای ≥ ۸۵٬۰۰۰ بایت روی LOH ساخته می‌شوند، فقط در جمع‌آوری نسل ۲ آزاد می‌شوند و توصیه‌ی رسمی «استخر اشیای بزرگ و استفاده‌ی مجدد» است. پس هر حرکت ماوس زمینه‌ی یک GC نسل ۲ می‌سازد؛ حتی اگر میانگین زمان خوب باشد، توقف‌های ناگهانی رابط را می‌پرانند.",
      "**خطای رایج:** بافر مشترک را بدون پاک‌کردن به `PreviewPremultipliedInto` بدهیم؛ پیکسل‌های گام قبلی (بزرگ‌تر) در گام فعلی (کوچک‌تر) می‌مانند و تصویر کثیف می‌شود. تست «با بافر کثیف و بزرگ‌تر» همین را می‌گیرد.",
    ],
    goals: [
      "پیش‌نمایش هر گام بدون آرایه‌ی تازه: بافر مشترک رشدی (grow-only) در `CpuStrokeRunner`.",
      "**نتیجه‌ی پیکسلی دقیقاً همان**: بعد از هر گام و بعد از `End`، با و بدون انتخاب، وقتی گام‌ها بزرگ و کوچک می‌شوند.",
      "بودجه‌ی تخصیص قابل‌تست: کمتر از ۱MB به‌ازای هر گام برای براش ۳۰۰ روی ۲۰۴۸².",
      "عدد قبل/بعد با شرح ماشین؛ و صریح گفتن اینکه چه چیز حل نشد.",
    ],
  },
  prerequisites: ["درس ۲۶ (پیش‌نمایش و `TileSnapshot`)", "درس ۳۱ (raster کاشی‌ای و golden master)", "درس ۳۲ (سایه‌زنی موازی)"],
  solutions: [
    {
      name: "راه‌حل الف: بافرهای مشترک رشدی داخل رانر (`*Into` APIها)",
      description:
        "سه بافر (`Vector4[]` و دو `byte[]`) فقط وقتی بزرگ‌تر می‌شوند که لازم باشد؛ APIهای `PreviewPremultipliedInto`، `CropInto` و `WritePixels(ReadOnlySpan<byte>)` فقط `width × height` اول را می‌خوانند/می‌نویسند.",
      pros: ["تغییر کوچک و محلی", "قابل‌اثبات با تست برابری و بودجه‌ی تخصیص", "API قدیمی (`PreviewPremultiplied`، `Crop`) برای تست‌ها و کدهای دیگر می‌ماند و خودش از نسخه‌ی جدید استفاده می‌کند (یک کد)"],
      cons: ["حالت میان‌گام: بافر بزرگ باقی می‌ماند (در `End` اگر بیش از ۴ میلیون پیکسل بود رها می‌شود)", "با انتخاب هنوز دو کپی دقیق‌اندازه لازم است (`Restrict`)", "رانر حالت بیشتری دارد (باید تک‌نخی‌بودن Begin/Extend/End را حفظ کند؛ هست)"],
      chosen: true,
    },
    {
      name: "راه‌حل ب: `ArrayPool<T>.Shared`",
      description: "هر گام `Rent` و `Return`. آرایه‌ی اجاره‌ای ممکن است بزرگ‌تر از لازم باشد و محتوای قبلی را داشته باشد.",
      pros: ["مدیریت عمر و تخلیه خودکار", "برای کد چندنخی ایمن‌تر از فیلد مشترک"],
      cons: ["`Rent` پاک نمی‌کند (باید خودمان پاک کنیم، همان خطای رایج)", "اندازه‌ی رزرو معمولاً توان ۲ است: برای پیش‌نمایش ۶MB تا ۸MB هدر می‌دهد", "رانر تک‌نخی است و چرخه‌ی عمر روشن دارد؛ پیچیدگی اضافه"],
    },
  ],
  decision: "الف. رانر یک مالک و یک نخ دارد؛ بافر مشترک ساده‌ترین چیز درست است. اگر روزی چند رانر هم‌زمان داشتیم، به `ArrayPool` یا بافر به‌ازای هر رانر مهاجرت می‌کنیم.",
  design: {
    text: [
      "**فرمول هزینه (طراحی ما):** برای گامی که مستطیل پیش‌نمایش `w × h` است، تخصیص قدیم ≈ `w·h·(16 + 4 + 4 + 4) = 28·w·h` بایت (`Vector4[]` + `before` + `after` + `Crop`)؛ جدید ≈ ۰ پس از گرم‌شدن. مثال: ۷۵۰×۵۰۰ → ≈ ۱۰٫۵MB (مطابق ۸٫۶–۱۱٫۳ اندازه‌گیری‌شده).",
      "**ترتیب در رانر:** `Capture(r)` ← `CropInto(before)` ← `PreviewPremultipliedInto(stroke)` ← `BlendInto(before, stroke, after)` ← `WritePixels(r, after[0..n])`. `BlendInto` اول `before` را در `after` کپی می‌کند و فقط پیکسل‌های با آلفای > ۰ را می‌نویسد؛ پس چیزی از گام قبل نمی‌ماند.",
      "**اثر متقابل:** با انتخاب (`SelectionClip.Restrict`) آرایه‌ی دقیق‌اندازه لازم است؛ آن مسیر کپی می‌کند (بدهی: overload با span). Smudge این مسیر را ندارد (درجا کار می‌کند). موازی‌سازی درس ۳۲ فقط داخل `Draw` است و به بافرها دست نمی‌زند.",
      "**آنچه حل نشد:** `Draw` ≈ ۲۶ms برای دو dab در یک نخ هنوز سقف است؛ `End` ≈ ۷۵–۱۲۰ms برای ضربه‌ی ۲۵۰۰×۵۰۰ (تخصیص ≈ ۴۴MB، متناسب با مساحت). این‌ها به GPU یا سایه‌زنی بهتر (SIMD، حذف پیکسل‌های بیرون دایره) نیاز دارند، نه بافر.",
    ],
    diagram: `  قبل (هر گام):  new Vector4[w*h]   new byte[w*h*4] x3     -> LOH, gen2 ها
  بعد (هر گام):  Grow(_strokeScratch) Grow(_beforeScratch) Grow(_afterScratch)
                 (فقط اگر بزرگ‌تر لازم است)
                 CropInto -> PreviewInto -> BlendInto -> WritePixels(span[0..n])
  پایان ضربه:    اگر بافر > 4M پیکسل بود رها شود`,
    diagramCaption: "همان محاسبه، بدون تخصیص تازه؛ فقط اندازه‌ی مفید (n) خوانده می‌شود.",
  },
  steps: [
    {
      title: "گام ۱: APIهای `*Into` (بدون تغییر رفتار API قدیمی)",
      body: [
        "`PreviewPremultiplied` حالا فقط یک آرایه می‌سازد و `PreviewPremultipliedInto` را صدا می‌زند؛ این یعنی یک کد، دو ورودی. `Into` اول `n` عنصر را پاک می‌کند.",
        "`TileSnapshot.Crop` نیز `CropInto` را صدا می‌زند. `CpuLayerSurface.WritePixels` یک overload با `ReadOnlySpan<byte>` گرفت (طول هنوز باید دقیق باشد).",
      ],
      files: [
        f("src/PaintApp.Core/Preview/CpuStrokeRaster.cs", "عوض شد: `PreviewPremultipliedInto`."),
        f("src/PaintApp.Core/App/TileSnapshot.cs", "عوض شد: `CropInto`."),
        f("src/PaintApp.Core/Layers/CpuLayerSurface.cs", "عوض شد: overload با span."),
      ],
    },
    {
      title: "گام ۲: رانر با بافر مشترک",
      body: ["`Preview` و `BlendInto` جدید؛ `TrimScratch` در `Reset`. `Parallelism` و بقیه‌ی رفتار بدون تغییر. مسیر انتخاب هنوز کپی دقیق‌اندازه می‌کند."],
      files: [f("src/PaintApp.Core/App/CpuStrokeRunner.cs", "عوض شد.")],
    },
    {
      title: "گام ۳: تست‌های برابری و بودجه‌ی تخصیص",
      body: [
        "۷ تست (تجمعی ۸۹۲): `Into` = قدیمی حتی در بافر کثیف و بزرگ‌تر؛ `CropInto` = `Crop`؛ span = آرایه (و طول غلط خطا می‌دهد)؛ رانر مشترک = رانر تازه **بعد از هر گام** و پس از `End`، با ۴ ضربه با قطرهای ۱۲۰، ۲۰، ۲۰۰ و ۸ (بافر رشد می‌کند و بعد داده‌ی کهنه می‌ماند)، هم بدون انتخاب و هم با انتخاب؛ و بودجه‌ی تخصیص.",
        "تست بودجه ابتدا شکست خورد چون ضربه‌ی اول کاشی‌های ۸۰KB تازه می‌گیرد (برای مساحت تازه لازم است) و بافر را رشد می‌دهد. تست را اصلاح کردیم تا ضربه‌ی دوم (همان نقاط، کاشی‌ها از استخر) را بسنجد: این هزینه‌ی خود پیش‌نمایش است.",
      ],
      files: [f("tests/PaintApp.Core.Tests/PreviewScratchTests.cs", "فایل جدید.")],
    },
    {
      title: "گام ۴: ممیزی پنل‌ها — `FinishPanel` و `BrushSelector` هرگز در پنجره نبودند",
      body: [
        "ممیزی خودکار (HANDOFF بخش ۱۰ز) نشان داد `FinishPanel` (Wet Edges، Build-up، Noise، Pose، Protect Texture) هیچ‌جا میزبانی نشده بود و `BrushSelector` هم استفاده نمی‌شد؛ پریست مستقیم `Clone` می‌شد. پس پنج پارامتر «سایر» با اینکه Core و تست داشتند از UI قابل‌دسترس نبودند و «Protect texture» بی‌اثر بود.",
        "اصلاح: `FinishPanel` در `BrushPanels` (تب Brush) آمد؛ پنجره یک `BrushSelector` می‌سازد و `ApplyPreset` از `_selector.Select(preset)` می‌گذرد؛ پس از هر ساخت دوباره‌ی `BrushPanels` پنل Finish با براش زنده بایند می‌شود.",
      ],
      files: [
        f("src/PaintApp.Wpf/Panels/BrushPanels.xaml", "عوض شد: `FinishPanel`."),
        f("src/PaintApp.Wpf/Panels/BrushPanels.xaml.cs", "عوض شد: `BindFinish`."),
        f("src/PaintApp.Wpf/MainWindow.Brush.cs", "عوض شد: `_selector`، `BindFinishPanel`."),
      ],
      callouts: [
        { kind: "unverified", title: "آزمایش نشده", text: "فقط ساخت با `-warnaserror` و ۸۹۲ تست Core. اینکه Build-up با نگه‌داشتن ماوس واقعاً رنگ اضافه می‌کند و Wet Edges هنگام رها کردن اعمال می‌شود روی ویندوز دیده نشده؛ منطق Core تست‌شده است." },
      ],
    },
  ],
  changes: [
    "`CpuStrokeRaster.PreviewPremultipliedInto`، `TileSnapshot.CropInto`، `CpuLayerSurface.WritePixels(ReadOnlySpan<byte>)`؛ رانر با بافر مشترک.",
    "پنجره: `FinishPanel` و `BrushSelector` برای اولین بار وصل شدند (Wet Edges، Build-up، Noise، Pose، Protect Texture).",
    "تجمعی: ۸۹۲ تست (۸۸۵ + ۷). هیچ درسی حذف نشد. `Draw` و `End` تغییر نکردند.",
  ],
  testing: {
    manual: [
      "(ویندوز، انجام‌نشده) بوم ۴۰۹۶×۴۰۹۶، براش ۵۰۰: یک ضربه‌ی سریع بکشید و در Performance Monitor شمارنده‌ی «# Gen 2 Collections» را قبل و بعد مقایسه کنید.",
      "(ویندوز، انجام‌نشده) همان ضربه با و بدون انتخاب مستطیلی: تصویر باید یکی باشد.",
    ],
    automated: ["`PreviewScratchTests` (۷ مورد، شامل یک Theory با دو حالت)؛ مجموع ۸۹۲ سبز با `-warnaserror`."],
    commonErrors: [
      { error: "لکه‌هایی از گام قبل در پیش‌نمایش می‌ماند", cause: "بافر مشترک پیش از نوشتن پاک نشده", fix: "`Array.Clear(destination, 0, count)` در `Into`؛ تست با بافر پر از `9`." },
      { error: "`ArgumentException` هنگام `WritePixels`", cause: "کل بافر مشترک (بزرگ‌تر از لازم) داده شده", fix: "`_afterScratch.AsSpan(0, pixels * 4)`." },
      { error: "تست تخصیص گاهی شکست می‌خورد", cause: "ضربه‌ی اول هم شمرده شده (کاشی‌های تازه + رشد بافر)", fix: "ضربه‌ی گرم‌کننده؛ فقط ضربه‌ی دوم اندازه‌گیری شود." },
    ],
    debug: ["`GC.GetAllocatedBytesForCurrentThread()` قبل و بعد از هر `Extend`؛ مقدار پایدار باید از چند صد کیلوبایت کمتر باشد.", "`GC.CollectionCount(2)` را قبل و بعد از ضربه بخوانید؛ دقت کنید که این عدد روی ماشین ما در چند اجرا نوسان داشت و نتیجه‌گیری از آن نمی‌کنیم."],
  },
  projectManagement: {
    title: "بهینه‌سازی با «قبل/بعد»، تست هم‌ارزی و صراحت درباره‌ی نتیجه‌ی ناقص",
    points: [
      "اول پروفایل (کجا می‌رود؟)، بعد تغییر. اینجا حدس اولیه «پیش‌نمایش کند است» غلط بود: `Draw` ۲۶ms و پیش‌نمایش ۲ms.",
      "هر بهینه‌سازی یک تست «همان پیکسل‌ها» دارد، و یک تست بودجه (تخصیص) تا پسرفت دیده شود.",
      "اندازه‌گیری GC پرنوسان است؛ تعداد gen2 را به‌عنوان مدرک ادعا نکنید مگر در چندین اجرا و ماشین.",
    ],
    example: {
      path: "docs/measurements-32d.txt",
      lang: "text",
      snippetOnly: true,
      code: `
# Linux, 2 cores, Release, brush 500 (hardness 0.5) on 4096x4096, 8 Extend steps of 250 px. Three rounds in one process.
BEFORE: round0 avg 50.2 ms (11.3 MB/step) | round1 avg 32.6 ms (8.6 MB/step) | round2 avg 34.1 ms (8.6 MB/step)   End 75-121 ms
AFTER : round0 avg 42.0 ms ( 5.9 MB/step) | round1 avg 28.2 ms (0.6 MB/step) | round2 avg 29.3 ms (0.6 MB/step)   End 62-78 ms
# One step on one thread: Draw(2 dabs) 26 ms, PreviewPremultiplied(625x500) 2 ms / 4 MB.
# GC gen2 count was 0-2 per round in both versions: too noisy to claim anything.
# Not measured: Windows, Debug vs Release on that machine, other CPUs, GPU.
`,
    },
  },
  exercises: [
    { q: "چرا بافر `after` را از `before` کپی می‌کنیم و بعد فقط پیکسل‌های با آلفای > ۰ را می‌نویسیم؟", answer: "چون پیکسل‌هایی که ضربه به آن‌ها دست نزده باید دقیقاً همان اصل بمانند؛ و چون بافر مشترک ممکن است داده‌ی گام قبل را داشته باشد، پایه باید هر بار از اصل پر شود." },
    { q: "اگر دو رانر هم‌زمان روی دو نخ کار کنند، بافر مشترک چه مشکلی ایجاد می‌کند؟", answer: "هر رانر بافر خودش را دارد (فیلد نمونه، نه static)، پس مشکلی نیست. ولی اگر بافر را `static` می‌کردیم race می‌شد؛ در آن حالت باید `ArrayPool` یا `[ThreadStatic]` استفاده شود." },
    { q: "یک راه برای کاهش `Draw` ≈ ۲۶ms پیشنهاد دهید که این درس انجام نداد.", hint: "پیکسل‌های گوشه‌ی مربع dab.", answer: "dab مربع ۵۰۰×۵۰۰ است ولی فقط ≈ ۷۸٪ آن (دایره) رنگ می‌گیرد؛ حلقه‌ی هر ردیف را به بازه‌ی x دایره محدود کنید (`x0..x1` از معادله‌ی دایره). این ≈ ۲۰٪ پیکسل‌ها را حذف می‌کند. اندازه‌گیری نشد." },
  ],
  resources: [
    { title: "Microsoft Learn — Large object heap (LOH) on Windows", url: "https://learn.microsoft.com/en-us/dotnet/standard/garbage-collection/large-object-heap", kind: "official", verified: true },
    { title: "Microsoft Learn — ArrayPool<T>", url: "https://learn.microsoft.com/en-us/dotnet/api/system.buffers.arraypool-1", kind: "official", verified: false },
    { title: "Microsoft Learn — GC.GetAllocatedBytesForCurrentThread", url: "https://learn.microsoft.com/en-us/dotnet/api/system.gc.getallocatedbytesforcurrentthread", kind: "official", verified: false },
  ],
  dotnetNotes: [],
  dotnetNoNewNote: "قابلیت تازه‌ی .NET 10/11 لازم نبود. `ReadOnlySpan<byte>` و `Span.CopyTo` از قبل در دوره بودند؛ صفحه‌ی LOH باز شد و جمله‌های آستانه‌ی ۸۵٬۰۰۰ بایت و توصیه‌ی استخر از آن گرفته شد (توجه: صفحه می‌گوید فقط LOH روی ویندوز را پوشش می‌دهد).",
};
