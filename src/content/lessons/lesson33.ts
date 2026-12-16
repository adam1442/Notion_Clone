import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson33.code";

const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson33: Lesson = {
  id: "33-tiled-display",
  order: 33,
  title: "نمایش کاشی‌ای بوم: فقط کاشی‌هایی که عوض شده‌اند دوباره ترکیب و آپلود شوند",
  subtitle:
    "تا درس ۳۲ت، هر تغییر یک مستطیل (union) بود. با آینه‌کاری، اجتماع چهار نقطه‌ی دور از هم تقریباً کل بوم است. این درس `TileGrid`، `DirtyTileSet` و `DisplayCompositor` را می‌سازد، رانر را وادار می‌کند هر dab را جداگانه گزارش کند، و پنجره را به «علامت‌گذاری کاشی در طول فریم + یک Flush در پایان فریم» تغییر می‌دهد. ۲۴ تست تازه (تجمعی ۹۱۶). زمان اجرا روی ویندوز اندازه‌گیری نشده؛ فقط تعداد پیکسل‌های بازترکیب‌شده (قطعی) شمرده شده است.",
  minutes: 110,
  tags: ["tiles", "dirty rectangles", "WriteableBitmap", "AddDirtyRect", "CompositionTarget.Rendering", "display", "mirror", "core-tested"],
  problem: {
    story: [
      "وضعیت قبل (درس ۲۶ تا ۳۲ت): `RefreshRect(rect)` همان لحظه `DocumentRaster.Refresh` را روی `rect` اجرا می‌کرد و بعد `WriteableBitmap.WritePixels`. رانر فقط **یک** مستطیل برمی‌گرداند: اجتماع همه‌ی dabهای آن فریم (`touched.Union(...)`).",
      "**مشکل ۱ (قابل‌اندازه‌گیری، قطعی):** آینه‌ی Quad روی بوم ۵۱۲² با براش ۱۲ پیکسل: چهار نسخه‌ی ضربه در چهار گوشه‌اند؛ اجتماع آن‌ها بیش از ۴۰۰×۴۰۰ پیکسل است. تست `MirroredStroke_MarksFarFewerTilesThanItsUnionRectangle` همین را می‌گیرد: کمتر از ۲۱ کاشی از ۶۴ کاشی علامت می‌خورد. مستطیل اجتماع، همه‌ی پیکسل‌های وسط را هم ترکیب و آپلود می‌کرد.",
      "**مشکل ۲:** هر منبع تغییر (ضربه، Undo، لایه، Transform) خودش همان لحظه ترکیب و آپلود می‌کرد؛ اگر در یک فریم سه منبع تغییر می‌کرد، سه بار `WritePixels` (هرکدام Lock/Unlock) داشتیم. طبق مستندات Microsoft Learn، `AddDirtyRect` فقط بین `Lock` و `Unlock` صدا زده می‌شود و ناحیه‌های کثیف انباشته می‌شوند؛ یعنی یک Lock برای چند مستطیل کافی است.",
      "**چیزی که ادعا نمی‌کنیم:** «چند برابر سریع‌تر شد». روی ویندوز و با GPU واقعی هیچ زمانی سنجیده نشد. فقط شمار پیکسل‌های بازترکیب‌شده را می‌شمریم (عدد قطعی، مستقل از ماشین).",
    ],
    goals: [
      "`TileGrid` (حساب کاشی‌ها)، `DirtyTileSet` (کدام کاشی‌ها عوض شده‌اند، با ادغام کاشی‌های مجاور یک ردیف)، `DisplayCompositor` (بافر BGRA + `Invalidate` + `Flush`).",
      "**تصویر دقیقاً برابر Refresh کامل** بعد از هر دنباله‌ی تغییر (تست تصادفی با seed).",
      "رانر هر dab را جدا گزارش کند (`DabTouched`) و تست ثابت کند هر پیکسلِ تغییرکرده در یک کاشی علامت‌خورده است (حتی با آینه، Wet Edges و Scatter).",
      "پنجره: علامت‌گذاری کاشی در طول فریم؛ یک `FlushDisplay` در `CompositionTarget.Rendering`؛ یک `Lock/Unlock` و چند `AddDirtyRect`؛ شمارنده‌ی «tiles · runs · kpx» در نوار وضعیت برای بررسی روی ویندوز.",
    ],
  },
  prerequisites: ["درس ۲۶ (`LastChange` در `UndoStack`، دسته‌ی ورودی در هر فریم)", "درس ۲۵ب و ۲۵پ (پنجره‌ی اصلی و `WriteableBitmap`)", "درس ۳۲پ (آینه‌کاری)", "درس ۳۲ت (رانر و پیش‌نمایش)"],
  solutions: [
    {
      name: "راه‌حل الف: مجموعه‌ی کاشی‌های کثیف + یک Flush در هر فریم (CPU)",
      description: "هر تغییر فقط کاشی‌های زیرش را علامت می‌زند (`bool[]`). در پایان فریم، کاشی‌های کثیف به ردیف‌هایی از کاشی‌های مجاور ادغام می‌شوند؛ هر «ران» با همان `DocumentRaster.Refresh` ترکیب و در یک `Lock` آپلود می‌شود.",
      pros: ["هزینه متناسب با آنچه واقعاً عوض شده، نه با جعبه‌ی دورش", "ترکیب پیکسلی همان کد قبلی است، پس تصویر یکسان است (تست)", "چند منبع تغییر در یک فریم یک آپلود می‌شوند", "بدون وابستگی به GPU؛ در Core قابل‌تست"],
      cons: ["هر Flush کل `bool[]` را می‌پیماید (برای ۴۰۹۶² فقط ۴۰۹۶ عنصر؛ ناچیز، ولی اندازه‌گیری نشد)", "کاشی کثیفِ نیمه‌خالی کل کاشی را دوباره ترکیب می‌کند (ریزدانگی ۶۴ پیکسل)", "قرارداد «هر تغییر باید invalidate کند»؛ فراموشی = کاشی کهنه (تست نشان می‌دهد)"],
      chosen: true,
    },
    {
      name: "راه‌حل ب: یک مستطیل اجتماع (روش قبلی)",
      description: "فقط یک `PixelRect` که با `Union` بزرگ می‌شود.",
      pros: ["بسیار ساده", "برای ضربه‌ی معمولی (یک خط کوتاه در هر فریم) تقریباً همان نتیجه‌ی کاشی‌ها"],
      cons: ["آینه، پراکنش زیاد و تغییر همزمان در دو گوشه = تقریباً کل بوم", "هر منبع جداگانه آپلود می‌کرد"],
    },
    {
      name: "راه‌حل ج: نمایش روی GPU (تکسچر و `glTexSubImage2D` برای هر کاشی)",
      description: "کاشی‌های کثیف به تکسچر منتقل شوند و ترکیب لایه‌ها در شیدر انجام شود (درس ۳۹).",
      pros: ["ترکیب لایه‌ها هم از CPU برداشته می‌شود"],
      cons: ["**نوشته و اجرا نشد**؛ نیاز به ویندوز/GPU", "شیدرهای دوره هنوز روی GPU اجرا نشده‌اند"],
    },
  ],
  decision:
    "الف. همان منطق پیکسل را نگه می‌داریم (کم‌خطر) و فقط «کجا» و «چه زمانی» را عوض می‌کنیم. ج در درس ۳۹ برمی‌گردد؛ آنجا همین قرارداد `Invalidate` مفید است چون GPU هم به «کدام کاشی» نیاز دارد.",
  design: {
    text: [
      "**فرمول کاشی (طراحی ما):** `Columns = ⌈W/T⌉`، `Rows = ⌈H/T⌉`، `index = ty·Columns + tx`. برای مستطیل `r` (بعد از برش به بوم): `tx0 = r.X / T`، `tx1 = (r.Right − 1) / T` و همین برای y. کاشی‌های لبه کوچک‌ترند (`TileRect` برش می‌خورد). T = ۶۴ حدس مهندسی ماست (کاشی ۶۴×۶۴ BGRA = ۱۶KB)؛ روی چند ماشین اندازه‌گیری نشد.",
      "**ادغام ران‌ها:** در هر ردیف کاشی، کاشی‌های کثیفِ پشت‌سرهم یک مستطیل می‌شوند. ادغام عمودی نکردیم (ساده‌تر؛ برای ضربه‌ی افقی کافی است). هزینه‌ی آپلود = تعداد ران × ثابت + پیکسل‌ها.",
      "**ترتیب در فریم:** `FlushStroke` (نقطه‌ها ← رانر ← `DabTouched` ← علامت‌گذاری) ← `FlushTransformDrag` ← `FlushDisplay`. پس همه‌ی تغییرهای همان فریم در یک Flush دیده می‌شوند. `RefreshRect` و `RefreshAll` نام و امضای قبلی را نگه داشتند ولی فقط علامت می‌زنند (لایه‌ها، Undo، Transform بدون تغییر کار می‌کنند).",
      "**پایان ضربه:** نتیجه‌ی دقیق (`End`: Wet Edges، Build-up …) با پیش‌نمایش فرق دارد، پس پنجره همه‌ی کاشی‌های ضربه (`_strokeTiles`) را دوباره علامت می‌زند. اجتماعِ `outcome.Dirty` دیگر استفاده نمی‌شود. چرا کافی است؟ پیکسل‌هایی که ضربه عوض می‌کند همیشه داخل کادر یکی از dabهاست (تست «هر پیکسل تغییرکرده در کاشی علامت‌خورده» با سه نوع براش و آینه).",
      "**اثر متقابل:** Undo/Redo از `LastChange` (مستطیل) می‌آید و همان `Invalidate` است؛ ساختار لایه‌ها (`LastChange == null`) = `InvalidateAll`. Transform با `RefreshRect(dirty)`. انتخاب (Selection) فقط پیکسل‌های کمتری عوض می‌کند، پس علامت اضافه‌ی ما بی‌خطر است (ابرمجموعه).",
      "**آنچه ننوشتیم:** کش ترکیب هر لایه و mipmap برای زوم‌اوت (در طرح درس ۳۳ بودند). `WriteableBitmap` با `BitmapScalingMode.Linear` کوچک‌نمایی را انجام می‌دهد؛ کیفیت و هزینه‌ی آن اندازه‌گیری نشد. هر دو در بدهی ۱۴۳.",
    ],
    diagram: `  رانر (هر dab)  ──DabTouched(rect)──►  DirtyTileSet.Mark   (+ _strokeTiles)
  Undo/Layer/Transform ──RefreshRect──►  DirtyTileSet.Mark
                                               │   (همه در طول فریم؛ ارزان)
  CompositionTarget.Rendering ─► FlushDisplay: TakeRuns ─► برای هر ران:
        DocumentRaster.Refresh(run) ─► Marshal.Copy ─► AddDirtyRect(run)     (یک Lock / Unlock)`,
    diagramCaption: "علامت‌گذاری ارزان در طول فریم؛ کار گران فقط برای کاشی‌های کثیف و فقط یک بار در پایان فریم.",
  },
  steps: [
    {
      title: "گام ۱: `TileGrid` و `DirtyTileSet`",
      body: [
        "`TileGrid` فقط حساب است. `DirtyTileSet.Mark` مستطیل را به بوم می‌برد و کاشی‌های زیرش را `true` می‌کند (شمارنده‌ی `Count` هر کاشی را یک بار می‌شمرد). `TakeRuns` ردیف‌به‌ردیف ران می‌سازد و مجموعه را خالی می‌کند. `MarkAll(other)` برای ادغام مجموعه‌ی ضربه با مجموعه‌ی نمایش.",
      ],
      files: [f("src/PaintApp.Core/Display/TileGrid.cs", "فایل جدید."), f("src/PaintApp.Core/Display/DirtyTileSet.cs", "فایل جدید.")],
    },
    {
      title: "گام ۲: `DisplayCompositor`",
      body: [
        "نگه‌دارنده‌ی بافر BGRA، مجموعه‌ی کثیف و شمارنده‌ی `FlushStats`. در ساخت، `MarkAll` می‌شود (هیچ‌چیز تا حالا ترکیب نشده). `Flush(upload)`: ران‌ها را می‌گیرد، برای هرکدام `DocumentRaster.Refresh` را صدا می‌زند و سپس `upload(run)`. **ترکیب پیکسلی تغییر نکرد**؛ فقط شمار و شکل مستطیل‌ها.",
      ],
      files: [f("src/PaintApp.Core/Display/DisplayCompositor.cs", "فایل جدید.")],
    },
    {
      title: "گام ۳: رانر هر dab را گزارش می‌کند",
      body: [
        "رویداد `DabTouched(PixelRect)` برای هر dab (بعد از برش به بوم). مسیر Smudge هم همین را می‌دهد (مستطیلی که `Apply` برمی‌گرداند). مقدار بازگشتی `Extend/Tick/End` تغییر نکرد؛ پس همه‌ی تست‌ها و استفاده‌های قبلی می‌مانند.",
      ],
      files: [f("src/PaintApp.Core/App/CpuStrokeRunner.cs", "عوض شد: `DabTouched`.")],
    },
    {
      title: "گام ۴: پنجره",
      body: [
        "`MainWindow.Display.cs` (فایل جدید): `CreateDisplay`، `OnDabTouched`، `InvalidateStrokeTiles`، `FlushDisplay` (یک `Lock`، آپلود هر ران با `Marshal.Copy` ردیف‌به‌ردیف روی `BackBuffer`، `AddDirtyRect`، یک `Unlock`) و نوشتن `tiles · runs · kpx` در `TileText`. در `MainWindow.xaml.cs` فیلد `_buffer` حذف و `RefreshRect` فقط علامت می‌زند. در `MainWindow.Tools.cs`: `Begin/Extend/Tick` دیگر `RefreshRect` صدا نمی‌زنند، `PointerUp` و `CancelStroke` کاشی‌های ضربه را دوباره علامت می‌زنند، و `OnFrame` در آخر `FlushDisplay` را صدا می‌زند.",
      ],
      files: [
        f("src/PaintApp.Wpf/MainWindow.Display.cs", "فایل جدید."),
        f("src/PaintApp.Wpf/MainWindow.xaml.cs", "عوض شد: `_buffer` حذف، `RefreshRect` تنبل، ثبت `DabTouched`."),
        f("src/PaintApp.Wpf/MainWindow.Tools.cs", "عوض شد: فریم و پایان ضربه."),
        f("src/PaintApp.Wpf/MainWindow.xaml", "عوض شد: `TileText` در نوار وضعیت."),
      ],
      callouts: [
        { kind: "unverified", title: "آزمایش نشده", text: "فقط ساخت با `-warnaserror` (با `EnableWindowsTargeting` روی لینوکس) و تست‌های Core. اجرای پنجره روی ویندوز انجام نشد: اینکه `AddDirtyRect` با چند ران و `Marshal.Copy` تصویر درست نشان می‌دهد، که کاشی کهنه‌ای در زوم/پن یا Undo نمی‌ماند، و که شمارنده‌ی نوار وضعیت اعداد معقول می‌دهد، باید روی ویندوز دیده شود." },
      ],
    },
    {
      title: "گام ۵: تست‌ها (۲۴ تست؛ تجمعی ۹۱۶)",
      body: [
        "`TileGrid`: گرد کردن به بالا و کاشی‌های لبه، پوشش دقیق بوم (جمع مساحت‌ها)، بازه‌ی کاشی (Theory با چهار حالت و حالت‌های بیرون از بوم). `DirtyTileSet`: شمارش یک‌باره، ادغام ران‌ها، `MarkAll`. `DisplayCompositor`: اولین Flush = Refresh کامل؛ Flush بدون کثیف هیچ‌کاری نمی‌کند؛ ۲۵ فریم تغییر تصادفی روی دو لایه = Refresh کامل بعد از هر فریم؛ **تغییر بدون invalidate دیده نمی‌شود** (عمداً)؛ قطر ۴۰ تغییر کوچک روی ۱۰۲۴²: ۴۰ کاشی = ۱۶۳٬۸۴۰ پیکسل در برابر ۱٬۰۰۸٬۰۱۶ پیکسل جعبه‌ی دورش (۱۶٪)؛ Undo/Redo با `LastChange`. رانر: برای سه براش و سه آینه، هر پیکسل تغییرکرده در کاشی علامت‌خورده است؛ لغو ضربه کاشی کهنه نمی‌گذارد.",
        "**جهش دستی (درس ۳۴ همین کار را برای رانر کرد):** حذف هر دو `DabTouched?.Invoke` باعث شکست تست‌های ثابت‌پیکسل-کاشی شد.",
      ],
      files: [f("tests/PaintApp.Core.Tests/DisplayTests.cs", "فایل جدید.")],
    },
  ],
  changes: [
    "`PaintApp.Core.Display`: `TileGrid`، `DirtyTileSet`، `DisplayCompositor`. `CpuStrokeRunner.DabTouched`.",
    "پنجره: نمایش کاشی‌ای (علامت‌گذاری در طول فریم، یک `FlushDisplay`)، `TileText` در نوار وضعیت. `DocumentRaster` بدون تغییر ماند و هنوز تنها محل فرمول ترکیب برای صفحه است.",
    "تجمعی: ۹۱۶ تست (۸۹۲ + ۲۴). هیچ درسی حذف نشد.",
  ],
  testing: {
    manual: [
      "(ویندوز، انجام‌نشده) آینه‌ی Quad یا Mandala روشن؛ چند ضربه‌ی کوتاه. در نوار وضعیت `tiles` باید کم و `kpx` کوچک بماند. اگر `kpx` نزدیک کل بوم است، `DabTouched` به پنجره وصل نیست.",
      "(ویندوز، انجام‌نشده) ضربه، Undo، Redo، تغییر دید لایه، Ctrl+T و Esc وسط ضربه: هیچ لکه‌ی کهنه‌ای نباید روی بوم بماند.",
      "(ویندوز، انجام‌نشده) زوم ۲۵٪ و ۴۰۰٪ هنگام کشیدن.",
    ],
    automated: ["`DisplayTests` (۲۴ مورد با Theoryها)؛ مجموع ۹۱۶ سبز."],
    commonErrors: [
      { error: "کاشی کهنه: پیکسلی روی بوم عوض نمی‌شود تا زوم/پن کنیم", cause: "منبع تغییر `RefreshRect` را صدا نزد", fix: "هر کدی که پیکسل لایه را تغییر می‌دهد باید `RefreshRect(مستطیل)` یا `InvalidateAll` بزند؛ تست «غیر invalidate شده دیده نمی‌شود» همین قرارداد است." },
      { error: "پس از پایان ضربه، لبه‌ی Wet Edges نمایش داده نمی‌شود", cause: "کاشی‌های ضربه دوباره علامت نخوردند", fix: "`InvalidateStrokeTiles` در `PointerUp` و `CancelStroke`." },
      { error: "`IndexOutOfRange` در `UploadRun`", cause: "stride بیت‌مپ با `width * 4` فرق دارد و از آن استفاده شد", fix: "`BackBufferStride` برای مقصد، `width * 4` فقط برای بافر خودمان." },
    ],
    debug: ["`DisplayCompositor.LastFlush` را در نوار وضعیت ببینید.", "برای یافتن منبع کاشی کهنه: موقتاً بعد از هر `Flush` همه را `InvalidateAll` کنید؛ اگر مشکل رفت، یک منبع invalidate نمی‌کند."],
  },
  projectManagement: {
    title: "قرارداد روشن به‌جای ترکیب پنهان: «هر که تغییر می‌دهد، اعلام می‌کند»",
    points: [
      "کش و علامت‌گذاری همیشه یک قرارداد دارند؛ قرارداد را با تست نشان بدهید، از جمله حالت خراب (کاشی کهنه).",
      "اندازه‌ی کاشی، آستانه‌ها و «کدام بهتر است» را بدون اندازه‌گیری روی چند ماشین ادعا نکنید؛ عدد قطعی (پیکسل‌های بازترکیب‌شده) و عدد زمانی را جدا بنویسید.",
      "نام و امضای API قدیمی (`RefreshRect`) را نگه دارید و رفتارش را عوض کنید؛ حجم تغییر در پنجره کوچک می‌ماند.",
    ],
  },
  exercises: [
    { q: "چرا `_strokeTiles` لازم است و `outcome.Dirty` کافی نیست؟", hint: "آینه‌ی Quad روی بوم ۵۱۲².", answer: "`outcome.Dirty` اجتماع همه‌ی dabهاست و با آینه تقریباً کل بوم است؛ `_strokeTiles` فقط کاشی‌هایی را دارد که واقعاً dab رویشان افتاده." },
    { q: "ادغام عمودی ران‌ها را اضافه کنید: چه چیزی بهتر و چه چیزی بدتر می‌شود؟", answer: "تعداد `AddDirtyRect` و `Marshal.Copy` کم می‌شود، ولی وقتی دو ردیف همعرض نباشند باید پیکسل اضافه ترکیب شود یا الگوریتم پیچیده‌تر شود. اندازه‌گیری روی ویندوز لازم است." },
    { q: "اگر `DocumentRaster.Refresh` به‌جای مستطیل، کاشی‌به‌کاشی صدا زده شود (بدون ادغام) چه می‌شود؟", answer: "نتیجه‌ی پیکسلی یکی است ولی `Parallel.For` برای ۶۴ ردیف کوچک سربار دارد و `AddDirtyRect` زیاد می‌شود؛ برای همین ران‌ها ادغام می‌شوند." },
  ],
  resources: [
    { title: "Microsoft Learn — WriteableBitmap.AddDirtyRect", url: "https://learn.microsoft.com/en-us/dotnet/api/system.windows.media.imaging.writeablebitmap.adddirtyrect", kind: "official", verified: true },
    { title: "Microsoft Learn — WriteableBitmap.Lock", url: "https://learn.microsoft.com/en-us/dotnet/api/system.windows.media.imaging.writeablebitmap.lock", kind: "official", verified: false },
    { title: "Microsoft Learn — CompositionTarget.Rendering", url: "https://learn.microsoft.com/en-us/dotnet/api/system.windows.media.compositiontarget.rendering", kind: "official", verified: false },
  ],
  dotnetNotes: [],
  dotnetNoNewNote: "قابلیت تازه‌ی .NET 10/11 لازم نبود. صفحه‌ی `AddDirtyRect` باز شد: جمله‌های «فقط بین Lock و Unlock» و «ناحیه‌ها انباشته می‌شوند، نه لزوماً کمینه» از آن گرفته شد. صفحه‌های Adobe باز نشد و هیچ رفتار Photoshop ادعا نشده است؛ همه‌ی قواعد «طراحی ما»ست.",
};
