import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson32b.code";

const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson32b: Lesson = {
  id: "32b-free-transform-wired",
  order: 32.1,
  title: "اتصال Free Transform (Ctrl+T) به پنجره: دستگیره‌ها روی بوم، پیش‌نمایش زنده و جعبه‌ی محتوا",
  subtitle:
    "درس ۲۹ ریاضی و کنترلر Ctrl+T را داشت ولی هیچ‌چیز به پنجره وصل نبود: ابزار Transform فقط چند اسلایدر و یک چهارضلعی خط‌چین نشان می‌داد. این درس یک شیء `TransformSession` در Core می‌سازد (پیش‌نمایش روی لایه، Cancel بایت‌به‌بایت، یک مرحله‌ی Undo)، و پنجره را به آن وصل می‌کند: دستگیره‌ها، مکان‌نما، Enter/Esc، کلیدهای جهت‌دار، جعبه‌ی W/H/زاویه/اریب. چیزی که روی ویندوز اجرا نشده است «آزمایش نشده» علامت خورده.",
  minutes: 150,
  tags: ["Ctrl+T", "free transform", "TransformSession", "WPF", "preview", "content bounds", "undo", "performance", "core-tested", "ui-untested"],
  problem: {
    story: [
      "پس از درس ۲۹ در HANDOFF نوشته بودیم «اتصال ❌». کاربر هم همین را می‌دید: با Ctrl+T فقط تب اسلایدرهای درس ۲۱ب باز می‌شد، هیچ دستگیره‌ای روی بوم نبود، و تصویر در حین کار تغییر نمی‌کرد (فقط یک چهارضلعی زرد کشیده می‌شد).",
      "**اندازه‌گیری پیش از ساخت (لینوکس، ۲ هسته، Release):** اگر جعبه‌ی تبدیل را کل بوم بگیریم، هر پیش‌نمایش روی لایه‌ی ۱۰۲۴² حدود ۴۴–۶۰ms، روی ۲۰۴۸² حدود ۱۵۰–۲۰۰ms و روی ۴۰۹۶² حدود ۵۰۰–۱۰۰۰ms طول می‌کشد (چون `Render` کل مستطیل را می‌خواند، کپی می‌کند و دوباره‌نمونه‌برداری می‌کند). این برای درگ روان قابل‌قبول نیست؛ و جعبه‌ای به اندازه‌ی کل بوم هم دستگیره‌ها را دور از نقاشی می‌گذارد.",
      "**خطای رایج ۱:** پیش‌نمایش را روی لایه بنویسیم ولی پیش از رندر بعدی اصل را برنگردانیم. `LayerTransform.Render` لایه را به‌عنوان «قبل» می‌خواند؛ پیش‌نمایش قبلی را اصل می‌پندارد و پشت هر حرکت یک «شبح» می‌ماند.",
      "**خطای رایج ۲:** Save یا Export وسط جلسه. اگر پیش‌نمایش هنوز روی لایه باشد، فایل با پیکسل‌های نیمه‌کاره ذخیره می‌شود.",
    ],
    goals: [
      "یک جلسه‌ی Ctrl+T که پنجره فقط مستطیل تغییرکرده را از آن می‌گیرد و آن را تازه می‌کند.",
      "پیش‌نمایش زنده روی لایه؛ Cancel پیکسل‌ها را **بایت‌به‌بایت** برمی‌گرداند؛ Commit دقیقاً **یک** مرحله‌ی Undo سند است.",
      "جعبه = محتوای لایه (نه کل بوم)؛ هزینه‌ی پیش‌نمایش با اندازه‌ی نقاشی می‌آید نه بوم.",
      "دستگیره‌ها، مکان‌نمای درست (حتی روی جعبه‌ی چرخیده)، Enter/Esc، کلیدهای جهت‌دار، Ctrl+Z داخل جلسه، جعبه‌های عددی.",
      "Save/Export و عوض‌شدن لایه‌ی فعال هرگز پیش‌نمایش را ذخیره نکنند.",
    ],
  },
  prerequisites: ["درس ۲۹ (`FreeTransformController`)", "درس ۲۱ب (`LayerTransform`)", "درس ۲۵ب (پنجره‌ی اصلی، `RedrawOverlay`)", "درس ۲۶ (پیش‌نمایش بدون بازسازی کل تصویر)"],
  solutions: [
    {
      name: "راه‌حل الف: `TransformSession` در Core؛ پنجره فقط مسیریاب و نقاش است",
      description:
        "هر عمل یک مستطیل کثیف برمی‌گرداند. پیش‌نمایش روی خود لایه نوشته و بایت‌به‌بایت برگردانده می‌شود. همه‌ی قواعد (کدام دستگیره چه می‌کند، چه چیزی نوشته می‌شود) بدون WPF تست می‌شوند.",
      pros: ["قواعد با xUnit تست می‌شوند؛ اجرای ویندوز فقط باید مسیریابی را نشان دهد", "پنجره فقط مسیریاب و نقاش است و منطق پیکسلی ندارد", "همان الگوی `CpuStrokeRunner` درس ۲۶: نوشتن پیش‌نمایش و برگرداندن اصل"],
      cons: ["پیش‌نمایش روی لایه می‌نشیند: باید Save/Export و تعویض لایه را مراقبت کنیم", "هزینه‌ی هر پیش‌نمایش ∝ مساحت جعبه"],
      chosen: true,
    },
    {
      name: "راه‌حل ب: پیش‌نمایش در یک `Image` جدا روی بوم (لایه دست‌نخورده)",
      description: "نتیجه‌ی `Render` در یک `WriteableBitmap` جدا با `MatrixTransform` نشان داده می‌شود؛ لایه تا Commit کاملاً دست‌نخورده می‌ماند.",
      pros: ["هیچ خطری برای Save/Export وسط جلسه", "درگ می‌تواند فقط ماتریس WPF را عوض کند (بدون بازرندر) و پس از رها کردن کیفیت را بالا ببرد"],
      cons: ["ترکیب با لایه‌های بالا/پایین، ماسک، حالت‌های ترکیب و آرت‌بورد را باید دوباره حل کرد (پیش‌نمایش لایه‌ی میانی باید زیر لایه‌های بالاتر دیده شود)", "یک مسیر نمایش دوم که با `DocumentRaster` تفاوت می‌کند", "نوشته نشد؛ بدهی ۱۳۱"],
    },
  ],
  decision: "الف. هر لایه‌ی ترکیب‌شده‌ی صفحه همین حالا از `DocumentRaster` می‌آید؛ پیش‌نمایشی که روی لایه می‌نشیند خودبه‌خود با ماسک، مود ترکیب و آرت‌بورد درست دیده می‌شود. خطر Save/Export را با `CommitOpenTransform` می‌بندیم.",
  design: {
    text: [
      "**ترتیب هر به‌روزرسانی پیش‌نمایش (طراحی ما):** ۱) `Restore()`: پیکسل‌های اصل را روی لایه برگردان؛ ۲) `Render()`: ماتریس فعلی را از لایه‌ی **اصل** رندر کن؛ ۳) `patch.Before` را به‌عنوان اصل بعدی نگه دار؛ ۴) `patch.After` را بنویس. اگر ۱ و ۲ جابه‌جا شوند، شبح می‌ماند (تست `MovingTwiceInOneDrag_LeavesNoGhost…`).",
      "**جعبه = محتوا:** بدون انتخاب، `ContentBounds.Of` کوچک‌ترین مستطیل با آلفا > ۰ را می‌یابد (در نوارهای ۱۲۸ ردیفی، تا ۶۴ مگابایت کپی نشود) و `LayerTransform.Begin(..., region)` فقط همان را بلند می‌کند. دو پیکسل حاشیه‌ی شفاف اضافه می‌شود تا لبه‌ی bilinear/bicubic مثل بلندکردن کل بوم باشد. نتیجه با بلندکردن کل بوم برای هر چهار حالت نمونه‌برداری **حداکثر ۱ سطح** فرق دارد (مبدأ مختصات نمونه‌برداری فرق می‌کند؛ تست آن را قفل کرده).",
      "**مکان‌نمای درست:** جهت دستگیره روی بوم = قسمت خطی ماتریس اعمال‌شده بر علامت محلی دستگیره؛ زاویه به نزدیک‌ترین یکی از چهار محور (۰°، ۴۵°، ۹۰°، ۱۳۵°) گرد می‌شود. پس روی جعبه‌ی ۹۰° چرخیده، دستگیره‌ی «بالا» فلش شرق–غرب می‌گیرد.",
      "**یک فریم، یک رندر:** رویداد ماوس فقط آخرین موقعیت را نگه می‌دارد و `OnFrame` (`CompositionTarget.Rendering`) یک بار `PointerMove` را اعمال می‌کند؛ نرخ ماوس هرچه باشد، رندر در هر فریم حداکثر یک بار است. هنگام درگ از `Nearest` استفاده می‌شود و با رها کردن دکمه یک بار با مود کاربر دوباره رندر می‌شود.",
      "**Undo:** در جلسه، Ctrl+Z = برگشت آخرین درگ (پشته‌ی خصوصی کنترلر)؛ Commit یک `TransformCommand` در تاریخچه‌ی سند می‌گذارد. این رفتار «طراحی ما»ست؛ صفحه‌ی Adobe باز نشد (HTTP خطا) و رفتار فتوشاپ ادعا نمی‌شود.",
    ],
    diagram: `  mouse ──► OnViewMouse*  ──► MainWindow.FreeTransform ──► TransformSession (Core)
                                   |  _ftPointer (last point)      |
  every frame ──► OnFrame ---------+                               |
                                                                   v
                      Restore() -> Render(matrix) -> Write(After) on the layer
                                                                   |
                       <------- dirty rectangle (PixelRect) -------+
   RefreshRect(dirty) · SyncPanel() · Status(Describe()) · RedrawOverlay()

  Enter: Restore -> LayerTransform.Commit  => ONE TransformCommand
  Esc  : Restore (byte for byte)           => no undo step`,
    diagramCaption: "پنجره هیچ پیکسلی را نمی‌خواند و نمی‌نویسد؛ فقط مستطیلی را که Core برمی‌گرداند تازه می‌کند.",
  },
  steps: [
    {
      title: "گام ۱: جعبه‌ی محتوا (`ContentBounds`) و بلندکردن منطقه‌ای",
      body: [
        "`ContentBounds.Of` لایه را در نوارهای ۱۲۸ ردیفی می‌خواند. ترتیب ردیف سطح (`TopFirst`/`BottomFirst`) در محاسبه‌ی `y` لحاظ می‌شود.",
        "`LayerTransform.Begin` پارامتر اختیاری `region` گرفت: `source = (انتخاب یا بوم) ∩ region`. کد قدیمی بدون تغییر کار می‌کند.",
      ],
      files: [f("src/PaintApp.Core/Transforms/ContentBounds.cs", "فایل جدید."), f("src/PaintApp.Core/Transforms/LayerTransform.cs", "عوض شد: پارامتر `region`.")],
    },
    {
      title: "گام ۲: پیش‌نمایش روی لایه، با بازگشت دقیق",
      body: ["`TransformPreview.Update` همیشه **اول** `Restore` و **بعد** `Render` می‌کند و اصل بعدی را از `patch.Before` برمی‌دارد. ترتیب ردیف سطح از `PixelRows.Convert` می‌آید (همان که `Commit` می‌کند)."],
      files: [f("src/PaintApp.Core/Transforms/TransformPreview.cs", "فایل جدید (internal).")],
    },
    {
      title: "گام ۳: `TransformSession`، مکان‌نما، اورلی و جعبه‌های عددی",
      body: [
        "هر عمل یک `PixelRect` کثیف برمی‌گرداند (خالی یعنی هیچ تغییری نشد). `Commit` ابتدا اصل را برمی‌گرداند و بعد `LayerTransform.Commit` را صدا می‌زند؛ برای ماتریس همانی هیچ مرحله‌ای ثبت نمی‌شود.",
        "`TransformFields` متن جعبه‌ها را با فرهنگ **Invariant** می‌خواند («1.5» نه «1,5») و `%`/`°` را می‌پذیرد. اریب بر حسب درجه نشان داده می‌شود: `Shear = tan(tilt)·ScaleY` و برعکس `tilt = atan(Shear/ScaleY)`.",
        "`FreeTransformController.FinalMode` تازه است تا پنل بتواند کیفیت نمونه‌برداری را وسط جلسه عوض کند.",
      ],
      files: [
        f("src/PaintApp.Core/Transforms/TransformSession.cs", "فایل جدید."),
        f("src/PaintApp.Core/Transforms/TransformOverlay.cs", "فایل جدید: داده‌ی رسم و مکان‌نما."),
        f("src/PaintApp.Core/Transforms/TransformFields.cs", "فایل جدید."),
        f("src/PaintApp.Core/Transforms/FreeTransformController.cs", "عوض شد: `FinalMode`."),
      ],
      callouts: [
        { kind: "warn", title: "حاشیه‌ی دو پیکسلی", text: "اگر جعبه دقیقاً روی لبه‌ی نقاشی باشد، نمونه‌برداری bilinear لبه را به‌جای «شفاف» با پیکسل خودش پر می‌کند و لبه‌ی نتیجه با بلندکردن کل بوم فرق می‌کند. دو پیکسل حاشیه‌ی شفاف این را حل می‌کند؛ تست برای هر چهار حالت نمونه‌برداری اجرا شد." },
      ],
    },
    {
      title: "گام ۴: پنجره (آزمایش نشده روی ویندوز)",
      body: [
        "`MainWindow.FreeTransform.cs`: مسیریابی ماوس/کلید، `OnFrame`، رسم دستگیره‌ها (مربع ۸px)، لنگر (حلقه + نقطه)، همگام‌سازی پنل. `Drag.Transform` به enum اضافه شد.",
        "`FreeTransformPanel` جایگزین `TransformPanel`ِ درس ۲۱ب در تب شد (فایل قدیمی برای درس ۲۱ب باقی ماند). Enter داخل جعبه فقط همان جعبه را تأیید می‌کند.",
        "`BakeVectors` (که Save و Export صدا می‌زنند) اول `CommitOpenTransform` را اجرا می‌کند. تعویض لایه‌ی فعال هم جلسه را Commit می‌کند.",
        "Esc وسط درگ: برگشت به شروع همان درگ؛ Esc بدون درگ: Cancel و بازگشت به ابزار قبلی. Enter: Commit.",
      ],
      files: [
        f("src/PaintApp.Wpf/MainWindow.FreeTransform.cs", "فایل جدید."),
        f("src/PaintApp.Wpf/MainWindow.Tools.cs", "عوض شد: `Drag.Transform`، مسیریابی، `OnFrame`، کلیدها؛ بخش قدیمی «transform» و `DrawTransformQuad` حذف شد."),
        f("src/PaintApp.Wpf/MainWindow.xaml.cs", "عوض شد: Undo/Redo داخل جلسه، `ActiveChanged`."),
        f("src/PaintApp.Wpf/MainWindow.Vector.cs", "عوض شد: `BakeVectors` اول جلسه را Commit می‌کند."),
        f("src/PaintApp.Wpf/MainWindow.xaml", "عوض شد: `FreeTransformPanel` در تب Transform."),
        f("src/PaintApp.Wpf/Panels/FreeTransformPanel.xaml", "فایل جدید."),
        f("src/PaintApp.Wpf/Panels/FreeTransformPanel.xaml.cs", "فایل جدید."),
      ],
      callouts: [
        { kind: "unverified", title: "آزمایش نشده", text: "XAML و C# پنجره فقط با `dotnet build -warnaserror` (EnableWindowsTargeting روی لینوکس) ساخته شد؛ هیچ‌وقت اجرا نشد. مکان‌نمای چرخش `UpArrow` موقت است (مکان‌نمای اختصاصی نیاز به منبع `.cur` دارد)." },
      ],
    },
    {
      title: "گام ۵: تست‌ها",
      body: [
        "۴۶ تست جدید (تجمعی ۸۶۰): پیش‌نمایش بدون شبح، Cancel بایت‌به‌بایت، Esc وسط درگ، رها کردن دکمه = کیفیت کاربر، یک مرحله‌ی Undo، برابری با `LayerTransform` درس ۲۱ب (با ±۱ سطح برای جعبه‌ی محتوا)، انتخاب، Nudge، Flip با تصویر نامتقارن، مکان‌نما برای جعبه‌ی چرخیده، اورلی، متن جعبه‌ها در فرهنگ de-DE.",
      ],
      files: [f("tests/PaintApp.Core.Tests/TransformSessionTests.cs", "فایل جدید.")],
      callouts: [
        { kind: "info", title: "تصحیح خودمان در حین ساخت", text: "دو شکست اول تست خطای خود تست بود: (الف) نقطه‌ی فشار روی مرکز جعبه همان دستگیره‌ی لنگر است نه بدنه؛ (ب) تصویر متقارن با Flip تغییر دیده‌نشدنی دارد، پس تصویر قرمز/آبی گذاشتیم. شکست سوم واقعی بود: برابری بیت‌به‌بیت با بلندکردن کل بوم برقرار نیست (۱ سطح) و ادعای تست به «حداکثر یک سطح» تغییر کرد." },
      ],
    },
  ],
  changes: [
    "`TransformSession`، `TransformPreview`، `TransformOverlay`/`TransformCursors`، `TransformFields`، `ContentBounds` تازه‌اند؛ `LayerTransform.Begin(region)` و `FreeTransformController.FinalMode` اضافه شدند.",
    "پنجره: دستگیره‌ها، مکان‌نما، پیش‌نمایش زنده، Enter/Esc/جهت‌ها، Ctrl+Z داخل جلسه، `FreeTransformPanel`. `TransformPanel` ۲۱ب دیگر در پنجره استفاده نمی‌شود.",
    "تجمعی: ۸۶۰ تست (۸۱۴ + ۴۶). هیچ درسی حذف نشد.",
  ],
  testing: {
    manual: [
      "(ویندوز، انجام‌نشده) یک نقاشی روی لایه بکشید، Ctrl+T بزنید: دستگیره‌ها باید دور **نقاشی** باشند نه دور کل بوم.",
      "(ویندوز، انجام‌نشده) گوشه را بکشید؛ تصویر باید همزمان تغییر کند. Esc وسط درگ: برگشت به شروع آن درگ.",
      "(ویندوز، انجام‌نشده) Enter بزنید و Ctrl+Z: باید کل تبدیل با یک بار Undo برگردد.",
      "(ویندوز، انجام‌نشده) وسط جلسه Ctrl+S یا Export: فایل باید تبدیل اعمال‌شده را داشته باشد، نه نیمه‌کاره.",
    ],
    automated: ["`TransformSessionTests` (۴۶ مورد)؛ مجموع ۸۶۰ سبز با `-warnaserror`."],
    commonErrors: [
      { error: "پشت هر حرکت یک شبح از تصویر می‌ماند", cause: "`Render` پیش از `Restore` صدا زده شده و پیش‌نمایش قبلی را اصل پنداشته", fix: "فقط از `TransformPreview.Update` استفاده کنید؛ ترتیب Restore ← Render ← Write ثابت است." },
      { error: "Cancel تصویر را کمی عوض می‌کند", cause: "برگرداندن اصل برای مستطیل قدیمی انجام نشده و فقط مستطیل جدید برگشته", fix: "`Restore` همیشه کل `_shown` قبلی را می‌نویسد؛ مستطیل‌ها را ادغام کنید (`dirty.Union`)." },
      { error: "فایل ذخیره‌شده تصویر نیمه‌کاره دارد", cause: "Save وسط جلسه بدون Commit", fix: "`CommitOpenTransform()` در ابتدای `BakeVectors`." },
      { error: "دستگیره‌ی «بالا» روی جعبه‌ی چرخیده فلش اشتباه دارد", cause: "مکان‌نما از علامت محلی ساخته شده، نه از جهت روی بوم", fix: "`TransformCursors.For(handle, matrix)`." },
    ],
    debug: ["`session.Describe()` را در نوار وضعیت ببینید؛ مقدار W/H/∠ باید با دستگیره‌ها یکی باشد.", "اگر درگ کند است، اندازه‌ی `SourceRect` را چاپ کنید: هزینه با مساحت آن می‌آید."],
  },
  projectManagement: {
    title: "UI نازک، Core قطعی، و ادعا فقط با اندازه‌گیری",
    points: [
      "هر عملی که پیکسل را عوض می‌کند مستطیل کثیف برمی‌گرداند؛ پنجره هیچ‌وقت «کل تصویر» را حدس نمی‌زند.",
      "هر «اتصال ❌» در HANDOFF یک بدهی با شماره است؛ این درس بدهی ۱۲۲ (اتصال Ctrl+T) را بست، ولی نه «اجرا شد» بلکه «ساخته و تست Core شد».",
      "عدد سرعت با شرح ماشین و اندازه‌ی نقاشی می‌آید؛ همه‌ی اعداد زیر لینوکس، ۲ هسته، Release و یک اجرا هستند.",
    ],
    example: {
      path: "docs/measurements-32b.txt",
      lang: "text",
      snippetOnly: true,
      code: `
# Linux, 2 cores, Release, single run. Milliseconds per preview while dragging the body.
box = whole canvas (before):  1024²: 44-60 | 2048²: 149-203 | 4096²: 492-1009
box = content (after):        canvas 4096² with drawing 500²: 7-23 | 1500²: 89-143 | 4000²: 359-426
Begin (content scan + lift) on 4096²:  500²: 64 ms | 1500²: 186 ms | 4000²: 363 ms
# Result: up to ~50x faster for small drawings; a 4000² drawing still does not drag smoothly (debt 132).
`,
    },
  },
  exercises: [
    { q: "چرا `TransformSession.Commit` پیش از `LayerTransform.Commit`، `Restore()` را صدا می‌زند؟", hint: "`Render` لایه را از کجا می‌خواند؟", answer: "چون `Render` «قبل» را از خود لایه می‌خواند. اگر پیش‌نمایش هنوز روی لایه باشد، «قبل» در `TransformCommand` همان پیش‌نمایش می‌شود و Undo به تصویر نیمه‌کاره برمی‌گردد نه به اصل." },
    { q: "یک بهینه‌سازی برای درگ روی نقاشی ۴۰۰۰² پیشنهاد دهید که کیفیت نهایی را عوض نکند.", hint: "هنگام درگ لازم نیست همه‌ی پیکسل‌ها دیده شوند.", answer: "پیش‌نمایش روی نسخه‌ی کوچک‌شده (مثلاً ۱/۴ در هر بعد، mipmap) رندر شود و فقط با رها کردن دکمه یک بار با کیفیت کامل. این ۱۶ برابر ارزان‌تر است. نوشته نشد (بدهی ۱۳۲)." },
    { q: "چرا اریب در جعبه‌ی «Skew (°)» با `atan(Shear/ScaleY)` نمایش داده می‌شود و نه `atan(Shear)`؟", answer: "چون `Shear` فاصله‌ی جانبی محور دوم است (linear = R·[[sx,k],[0,sy]]) و زاویه‌ی خود لبه‌ی عمودی `atan(k/sy)` است؛ بدون تقسیم بر `sy` با تغییر مقیاس عمودی زاویه تغییر می‌کرد." },
    { q: "تست «برابری با بلندکردن کل بوم» چرا فقط ±۱ سطح را قول می‌دهد؟", answer: "مبدأ مختصات نمونه‌برداری (۵۸ در برابر ۰) فرق می‌کند و پیکسلی که دقیقاً روی مرز گرد‌کردن می‌افتد می‌تواند یک سطح متفاوت شود. بیشتر از آن باگ واقعی است." },
  ],
  resources: [
    { title: "Adobe — Transform objects in Photoshop (رفتار مرجع؛ در این نوبت باز نشد)", url: "https://helpx.adobe.com/photoshop/using/transforming-objects.html", kind: "official", verified: false },
    { title: "Microsoft Learn — CompositionTarget.Rendering", url: "https://learn.microsoft.com/en-us/dotnet/api/system.windows.media.compositiontarget.rendering", kind: "official", verified: false },
    { title: "Microsoft Learn — Cursors Class", url: "https://learn.microsoft.com/en-us/dotnet/api/system.windows.input.cursors", kind: "official", verified: false },
    { title: "Microsoft Learn — Large object heap (LOH) on Windows", url: "https://learn.microsoft.com/en-us/dotnet/standard/garbage-collection/large-object-heap", kind: "official", verified: true },
  ],
  dotnetNotes: [],
  dotnetNoNewNote: "قابلیت تازه‌ی .NET 10/11 لازم نبود. کد از `ReadOnlySpan<byte>` و collection expression استفاده می‌کند که از قبل در دوره بودند.",
};
