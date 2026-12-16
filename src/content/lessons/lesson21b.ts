import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson21b.code";

const r = String.raw;
/** فایل کامل و کامپایل‌شده‌ی درس (از lesson21b.code.ts) با یادداشت اختیاری. */
const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson21b: Lesson = {
  id: "21b-transform",
  order: 21.1,
  title: "Transform: ماتریس آفین، بازنمونه‌گیری و تبدیل محتوا و انتخاب",
  subtitle:
    "`Affine2` (جابه‌جایی، مقیاس، چرخش، Skew، ترکیب و وارون)، `Resampler` با نگاشت معکوس و دو روش Nearest/Bilinear روی داده‌ی premultiplied، `SelectionTransform`، و `LayerTransform`: بلند کردن پیکسل‌ها، پیش‌نمایش خالص، یک commit با یک گام Undo.",
  minutes: 130,
  tags: ["transform", "affine", "matrix", "resampling", "bilinear", "nearest", "inverse mapping", "premultiplied", "selection", "undo", "reference CPU"],
  problem: {
    story: [
      "در درس ۲۱ انتخاب ساختیم، ولی انتخاب فقط «کجا» را مشخص می‌کند؛ هنوز نمی‌شود محتوای انتخاب‌شده را **جابه‌جا، بزرگ/کوچک یا بچرخاند**. این درس همان بخشی است که در درس ۲۱ به‌عنوان «۲۱ب» جدا شد. هر برنامه‌ی نقاشی جدی Free Transform دارد؛ مسئله‌ی اصلی آن ریاضی ماتریس نیست، بلکه **بازنمونه‌گیری** است: پیکسل‌های مقصد روی مرکز پیکسل‌های مبدأ نمی‌افتند و باید مقدارشان ساخته شود.",
      "**بررسی معماری براش (پیش از درس).** نقشه‌ی ده‌گروهی براش در درس‌های ۷ تا ۲۱ هر کدام یک درس دارند (جدول بخش ۱۰ در HANDOFF). این نوبت کد موتور براش را دوباره نخواندم؛ نتیجه فقط بر پایه‌ی جدول HANDOFF و ۴۵۹ تست سبز قبلی است که با SDK 11.0.101 دوباره اجرا شد. این درس موتور براش را اصلاً لمس نمی‌کند (هیچ فایل موجودی تغییر نکرد)، پس Refactor لازم نبود. موارد ❌ باقی‌مانده در نقشه‌ی براش همان‌ها هستند: Brush Projection، Initial Direction، Stylus Wheel/Dial و Texture «کل ضربه»؛ هیچ‌کدام مانع این درس نیستند.",
      "**شش مشکل واقعی:** (۱) نقش‌ها: ماتریس به کدام فضا نگاشت می‌کند (منبع→مقصد) و ترتیب ضرب چیست؛ (۲) forward mapping سوراخ می‌سازد، باید معکوس بگیریم؛ (۳) مرکز پیکسل در ۰٫۵ است و یک نیم‌پیکسل خطا یعنی تصویر لرزان؛ (۴) درون‌یابی رنگ باید روی داده‌ی premultiplied باشد وگرنه دور لبه‌ی شفاف هاله‌ی تیره می‌افتد؛ (۵) Preview باید بدون نوشتن باشد و Commit دقیقاً یک گام Undo بسازد، همراه با انتخاب؛ (۶) تبدیل پشت‌سرهم نباید تصویر را هر بار تارتر کند.",
      "**هشدار صداقت.** همه‌ی ریاضی و منطق Core با **۴۹ تست جدید** (مجموع ۴۵۹ ← ۵۰۸) اجرا و سبز شد و روی کد، هشت جهش (mutation) دستی امتحان شد (بخش تست). **هیچ شیدر و هیچ GPU اجرا نشده**؛ `TransformPanel` فقط کامپایل شد؛ هیچ دستگیره‌ی روی بوم (handle) و هیچ سیم‌کشی به `MainWindow` نداریم. رفتار Free Transform فتوشاپ از مستندات Adobe بررسی نشد (صفحه باز نشد)؛ فرمول‌ها «طراحی ما» هستند.",
    ],
    goals: [
      "`Affine2`: ماتریس ۲×۳ با جابه‌جایی، مقیاس، چرخش، Skew حول یک محور، `Then`، `Compose` با ترتیب ثابت، `TryInvert` و `TransformedBounds`.",
      "`Resampler`: نگاشت معکوس با Nearest و Bilinear، یک و چهار کانال، `Footprint` برای محاسبه‌ی ناحیه‌ی اثر.",
      "`SelectionTransform`: تبدیل ماسک انتخاب (فقط روی Bounds کار می‌کند).",
      "`LayerTransform`: Begin (بلند کردن با ضرب پوشش)، Render (پیش‌نمایش خالص)، Commit (یک گام Undo برای پیکسل و انتخاب)، Cancel.",
      "۴۹ تست جدید، دو تصویر مرجع CPU، و `TransformPanel` (فقط کامپایل‌شده).",
    ],
  },
  prerequisites: [
    "درس ۲۱ (`SelectionMask`، `SelectionState`، `SelectionOp.Replace`) و درس ۳ (`UndoStack`، `IHistoryCommand`)",
    "درس ۱۷ و ۱۹ (`ILayerSurface`، `CpuLayerSurface`، `SurfaceRowOrder`، `PixelRows`)",
    "آشنایی ابتدایی با ماتریس ۲×۲ و ضرب ماتریس",
  ],
  solutions: [
    {
      name: "راه‌حل الف: استفاده از `System.Windows.Media.Matrix` و `MatrixTransform` در WPF",
      description: "ماتریس آماده با Append/Prepend/RotateAt/ScaleAt/Invert و `HasInverse` (در Microsoft Learn دیده و خوانده شد).",
      pros: ["کد ماتریس را ننویسیم", "کنار خود WPF جور است"],
      cons: [
        "Core باید به WPF (فقط ویندوز) وابسته شود؛ تست‌ها دیگر روی لینوکس/CI نمی‌ساختند",
        "WPF بردار را **سطری** می‌گیرد (Learn: «vectors are expressed as row-vectors»)؛ اتصال به GLSL و SVG که ستونی‌اند ضرب جابه‌جایی لازم دارد",
        "بازنمونه‌گیری بایت‌های RGBA را نمی‌دهد؛ آن بخش در هر صورت باید نوشته شود",
      ],
    },
    {
      name: "راه‌حل ب: `Affine2` خودمان (double، ستونی، مثل `matrix(a b c d e f)`) + `Resampler` CPU",
      description: "یک `readonly record struct` شش‌تایی بدون وابستگی؛ بازنمونه‌گیری روی آرایه‌ی بایت؛ GPU فقط همان ماتریس وارون را به‌عنوان uniform می‌گیرد.",
      pros: ["Core خالص و روی لینوکس تست‌پذیر", "همان قرارداد SVG/CSS (a b c d e f) و y رو به پایین", "نتیجه‌ی مرجع قطعی برای مقایسه با GPU در درس ۲۶"],
      cons: ["کد ماتریس را خودمان می‌نویسیم و باید تست کنیم (۱۵ تست‌مورد)", "Bilinear روی CPU کند است (اندازه‌گیری در بخش طراحی)"],
      chosen: true,
    },
    {
      name: "راه‌حل پ: فقط GPU (کشیدن یک quad با بافت)",
      description: "لایه به بافت تبدیل می‌شود، quad با ماتریس رسم می‌شود و فیلتر سخت‌افزار `GL_LINEAR` کار بازنمونه‌گیری را می‌کند.",
      pros: ["بسیار سریع حتی در ۸K", "پیش‌نمایش زنده بدون هزینه"],
      cons: ["کسرهای وزن سخت‌افزار ۸ بیتی‌اند و نتیجه‌ی بایت‌به‌بایت قابل‌تست نیست", "Undo و ذخیره نیاز به خواندن برگشتی دارند", "این محیط GPU و ویندوز ندارد؛ نمی‌توانستم هیچ‌چیز را اجرا کنم"],
    },
  ],
  decision:
    "راه‌حل ب برای مرجع و commit. دلیل: Core باید بی‌وابستگی و قطعی بماند تا جهش‌ها و تست‌ها کار کنند؛ چیزی که تست‌ناپذیر باشد در درس ۲۶ نمی‌تواند مبنای مقایسه‌ی GPU باشد. راه‌حل پ را برای **پیش‌نمایش** زنده طراحی کردیم (یک شیدر کوچک در بخش طراحی؛ نوشته و اجرا نشد) و commit همچنان از مرجع CPU می‌آید، همان قاعده‌ی «CPU حساب می‌کند، GPU فقط می‌کشد» درس‌های قبل. راه‌حل الف رد شد چون وابستگی ویندوز به Core می‌آورد.",
  design: {
    text: [
      "**تعریف ۱: `Affine2` (طراحی ما، با قرارداد SVG/CSS).** نقطه ستونی است: x' = A·x + C·y + E و y' = B·x + D·y + F. محور y رو به پایین است، پس **زاویه‌ی مثبت ساعت‌گرد روی صفحه** است؛ در W3C CSS Transforms 1 هم محور y رو به پایین و `rotate` ساعت‌گرد تعریف شده (متن صفحه خوانده شد). ضرب ماتریس: `a.Then(b)` یعنی اول a بعد b (ماتریس b·a). W3C هم ماتریس نهایی را با «post-multiply» از چپ به راست می‌سازد. ماتریس‌ها double‌اند چون یک‌بار در هر حرکت ساخته می‌شوند و دقت مهم‌تر از اندازه است.",
      "**تعریف ۲: ترکیب ثابت `Compose`.** Compose(pivot، sx، sy، زاویه، حرکت) = Scale حول pivot ← Rotation حول pivot ← Translation. چون ترتیب ثابت است، اسلایدرهای رابط کاربری از هم مستقل‌اند و ترتیب لمس‌کردنشان نتیجه را عوض نمی‌کند. بازه‌ها در UI ما: مقیاس ۱۰٪ تا ۴۰۰٪، زاویه −۱۸۰ تا ۱۸۰، حرکت ±۵۰۰ پیکسل (انتخاب ماست). ماتریس singular (|det| < 10⁻¹²) یا غیرمتناهی **رد** می‌شود، نه این‌که بی‌صدا تصویر خالی بدهد.",
      "**تعریف ۳: بازنمونه‌گیری با نگاشت معکوس.** ماتریس forward مبدأ→مقصد است. برای هر پیکسل مقصد (x،y) مرکزش (x+۰٫۵، y+۰٫۵) را با وارون ماتریس به مبدأ می‌بریم: (u،v). **Nearest:** پیکسل ⌊u⌋،⌊v⌋ (بیرون مبدأ = شفاف). **Bilinear:** fu = u−۰٫۵ و fv = v−۰٫۵ (چون مقدار پیکسل i در مرکزش i+۰٫۵ است)، x₀ = ⌊fu⌋، tx = fu−x₀ و همین برای y؛ مقدار = Σ وزن·همسایه با وزن‌های (۱−tx)(۱−ty)، tx(۱−ty)، (۱−tx)ty، tx·ty. بیرون از مبدأ صفر (شفاف) حساب می‌شود، پس لبه‌ی شیء نیم‌پیکسل نرم می‌شود و آن را `Footprint` با یک پیکسل حاشیه پوشش می‌دهد. گرد کردن: ⌊مقدار+۰٫۵⌋ و clamp به ۰..۲۵۵.",
      "**چرا premultiplied.** وزن‌ها مثبت و جمعشان ۱ است، یعنی ترکیب محدب. اگر رنگ straight را درون‌یابی کنیم، رنگ (نامربوط) پیکسل شفاف وارد می‌شود و دور لبه هاله‌ی تیره/روشن می‌افتد. روی داده‌ی premultiplied نتیجه همان رنگ با آلفای کمتر است (تست: قرمز مات کنار شفاف، نیمه‌ی راه = (۱۲۸،۰،۰،۱۲۸)). مزیت دوم: ترکیب محدب ناوردایی «رنگ ≤ آلفا» را حفظ می‌کند و گرد کردن یکنوا است (تست خاصیت با داده‌ی تصادفی ثابت‌seed).",
      "**تعریف ۴: بلند کردن، سوراخ و جاگذاری (`LayerTransform`).** Begin: lifted = پیکسل لایه × پوشش انتخاب (`Mul`، با گرد کردن؛ بدون انتخاب = کل لایه). Render/Commit: after = before؛ سپس سوراخ remaining = before − lifted روی مستطیل مبدأ؛ سپس T = بازنمونه‌گیری lifted با ماتریس؛ و نتیجه = T + remaining·(۱−T.alpha) (source-over روی premultiplied). **تبدیل همیشه به lifted اصلی اعمال می‌شود**، نه نتیجه‌ی قبلی؛ پس بزرگ‌کردن و کوچک‌کردن پشت‌سرهم تارتر نمی‌شود چون هر پیش‌نمایش از اول ساخته می‌شود.",
      "**محدودیت شناخته‌شده (تست شده).** روی پیکسل‌های **نیمه‌پوشش** (لبه‌ی Feather) با ماتریس تقریباً همانی، پیکسل مات با پوشش c دوباره به‌صورت ۱−c+c² مات برمی‌گردد؛ کمبود آلفا حداکثر ۲۵۵·c(۱−c) ≤ ۶۴ سطح (≈ ۲۵٪) است. روی پیکسل‌های کاملاً داخل یا خارج دقیق است. تست `SoftSelection_AlmostIdentity…` همین حد را قفل می‌کند. راه‌حل دقیق‌تر در تمرین ۳ است. معنی‌اش برای کاربر: جابه‌جایی چند پیکسلی انتخاب نرم روی خودش کمی «ردپا» می‌گذارد.",
      "**تعریف ۵: تبدیل انتخاب.** ماسک مثل تصویر یک‌کاناله است؛ فقط Bounds برش و بازنمونه‌گیری می‌شود. با Bilinear لبه‌ی تیز یک‌پیکسلی نرم می‌شود (تست: وجود مقادیر میانی)، با Nearest دودویی می‌ماند (تست). مساحت با چرخش ۳۷° در ۲٪ و با مقیاس ۲× در ۴ برابر ±۲٪ می‌ماند (تست). چهار چرخش ۹۰° با Nearest ماسک را **بایت‌به‌بایت** برمی‌گرداند. `SelectionState` بدون تغییر می‌ماند: `TransformCommand` خودش مرجع قبلی/بعدی ماسک را نگه می‌دارد و `Restore` (internal) را صدا می‌زند تا پیکسل و انتخاب با یک Ctrl+Z برگردند.",
      "**ترتیب در خط‌لوله و اثر متقابل.** Transform بعد از همه‌ی ابزارهای رسم و روی لایه‌ی فعال اجرا می‌شود؛ با انتخاب (درس ۲۱) ورودی‌اش را تعیین می‌کند؛ با Blend Mode و ماسک لایه (درس ۱۸) کاری ندارد چون فقط پیکسل‌های همان لایه را عوض می‌کند. **اثر روی پارامترهای براش: هیچ**؛ براش، پریست و موتور دست‌نخورده‌اند. محتوای بیرون‌رفته از بوم **بریده می‌شود** (تست `ContentMovedOutsideTheCanvas…`؛ Undo برش را برمی‌گرداند چون before کل ناحیه را دارد).",
      "**تکرارپذیری و seed.** در این درس هیچ عدد تصادفی در کد تولیدی نیست؛ همه‌چیز قطعی است (تست `SameInputs_GiveTheSameBytes_Twice`). تصادف فقط در تست‌ها برای ساختن داده است و همیشه با `new Random(seed)` ثابت (۷، ۱۱، ۹۹، ۲۰۲۴ و غیره).",
      "**دو پیاده‌سازی: CPU یا GPU.** CPU (انتخاب‌شده): بالا. GPU (طرح، **نوشته‌ی اجرا نشده**): یک شیدر قطعه که وارون ماتریس را uniform می‌گیرد، بافت لایه را با `texture()` و فیلتر `GL_LINEAR` می‌خواند و با مرز شفاف (clamp-to-border) برمی‌گرداند؛ کد طرح در گام ۵ آمده است. تفاوت: وزن‌های سخت‌افزار ثابت‌نقطه‌اند و با CPU دقیقاً برابر نمی‌شوند؛ پس CPU مرجع و commit است و GPU فقط پیش‌نمایش.",
      "**کارایی (اندازه‌گیری‌شده همین sandbox: لینوکس، ۲ هسته، Release، میانگین ۳ اجرا پس از گرم‌شدن، بوم ۲۰۴۸×۲۰۴۸ RGBA مات، چرخش ۱۷°، یک نخ).** Nearest ≈ ۲۸ms، Bilinear ≈ ۲۱۵ms. Bilinear کند است چون هر کانال ۴ بار با بررسی مرز می‌خواند؛ بهینه‌سازی (مسیر داخلی بدون بررسی مرز، `Parallel.For` روی ردیف‌ها که چون ردیف‌ها مستقل‌اند نتیجه را عوض نمی‌کند) به درس ۲۶ و تمرین ۴ موکول شد و اندازه‌گیری نشد. **کوچک‌کردن زیاد (مثلاً ۰٫۲×) alias می‌دهد** چون فیلتر قبلی (mipmap/box) نداریم؛ این محدودیت تست نشده و در تمرین ۵ است.",
    ],
    diagram: r`
  اسلایدرها / دستگیره‌ها ──► TransformPanel ──► Compose(pivot, scale, angle, move) ──► Affine2 (ستونی، y پایین)
                                                                                        │
         ┌──────────────────────────────────────────────────────────────────────────────┤
         ▼                                                                              ▼
   LayerTransform.Begin(layer, order, selection)                          SelectionTransform.Apply(mask, Affine2, mode)
     lifted = پیکسل × پوشش  (Bounds)                                         crop(Bounds) → Resampler(1 کانال) → ماسک تازه
         │
   Render()  (خالص: before/after، بدون نوشتن)  ◄── Matrix، Mode تغییر می‌کنند
         │            hole: remaining = before − lifted
         │            T = Resampler(lifted, ToCanvas)  →  out = T + remaining·(1 − T.a)
   Commit(history, selectionState)
         ▼
   WritePixels(rect, after)  +  Restore(ماسک جدید)  +  UndoStack.Push(TransformCommand)   ← یک گام
`,
    diagramCaption: "ماتریس یک‌بار ساخته می‌شود و دو مصرف‌کننده دارد: پیکسل‌های لایه و ماسک انتخاب. هیچ‌کدام موتور براش را تغییر نمی‌دهند و Cancel هیچ نوشتنی ندارد.",
  },
  steps: [
    {
      title: "گام ۱: `Affine2`",
      body: [
        "یک `readonly record struct` با شش double. `Then` ضرب «چپ اول» است؛ `Rotation/Scale/Skew` همه حول یک نقطه کار می‌کنند و آن نقطه ثابت می‌ماند (تست‌ها این را برای چند زاویه می‌سنجند). `TryInvert` فقط وقتی دترمینان ≥ ۱۰⁻¹² و همه‌چیز متناهی باشد جواب می‌دهد. `TransformedBounds` کادر چهار گوشه را برمی‌گرداند که برای `Footprint` لازم است.",
      ],
      files: [f("src/PaintApp.Core/Geometry/Affine2.cs", "فایل جدید.")],
    },
    {
      title: "گام ۲: `Resampler`",
      body: [
        "قلب درس. حلقه روی پیکسل‌های **مقصد** است؛ یک نمونه‌گیر Nearest و یک Bilinear. `channels` فقط ۱ یا ۴ است (ماسک یا RGBA). `Footprint` ناحیه‌ای را می‌دهد که می‌تواند غیرصفر باشد؛ تست «هر پیکسل غیرصفر داخل Footprint است» با حذف `Inflate(1)` شکست می‌خورد (جهش M7).",
        "در تصویر: چپ اصل، وسط Nearest (لبه‌های پله‌ای، حرف F ناصاف)، راست Bilinear (نرم، ولی کمی تار). هر تایل ۶× بزرگ‌نمایی شده است.",
      ],
      files: [f("src/PaintApp.Core/Transforms/Resampler.cs", "فایل جدید.")],
      figures: [
        { src: "figures/l21b-resample.png", alt: "سه تایل: اصل، Nearest و Bilinear برای چرخش ۲۵ درجه و مقیاس ۱٫۱۵", caption: "یک اسپرایت ۲۰×۲۰ با چرخش ۲۵° و مقیاس ۱٫۱۵ حول مرکز. چپ: اصل. وسط: Nearest (پله‌ای). راست: Bilinear (نرم؛ لبه نیم‌پیکسل محو می‌شود). خروجی مرجع CPU، نه عکس برنامه و نه Photoshop؛ با چشم دیده شد." },
      ],
    },
    {
      title: "گام ۳: `SelectionTransform`",
      body: [
        "ماسک بریده‌شده به Bounds با ماتریس `Translation(bounds).Then(matrix)` بازنمونه‌گیری و به بوم کامل برگردانده می‌شود؛ مرز بوم برش می‌دهد. ماتریس singular صریحاً خطا می‌دهد (نه ماسک خالی بی‌صدا؛ این را تست `SingularMatrix_IsRejected` گرفت: بدون بررسی صریح، `Footprint` تهی می‌شد).",
      ],
      files: [f("src/PaintApp.Core/Transforms/SelectionTransform.cs", "فایل جدید.")],
      figures: [
        { src: "figures/l21b-selection.png", alt: "سه تایل: بیضی انتخاب، تبدیل Nearest و تبدیل Bilinear", caption: "آبی = انتخاب‌شده. چپ: بیضی اصلی. وسط: چرخش ۳۰° و مقیاس ۱٫۳ با Nearest (لبه‌ی دندانه‌دار، ماسک همچنان دودویی). راست: Bilinear (لبه‌ی نرم). خروجی مرجع CPU؛ با چشم دیده شد." },
      ],
    },
    {
      title: "گام ۴: `LayerTransform` و `TransformCommand`",
      body: [
        "`Begin` بلند می‌کند، `Render` فقط محاسبه می‌کند (پیش‌نمایش)، `Commit` یک‌بار می‌نویسد. ترتیب سطرها با `SurfaceRowOrder` مثل درس ۲۱ مدیریت می‌شود (تست با یک سطح BottomFirst ساختگی همان تصویر را می‌دهد). `TransformCommand` پیکسل و انتخاب را با هم برمی‌گرداند. چون در همان assembly است، `SelectionState.Restore` (internal) را بدون تغییر `SelectionState` صدا می‌زند.",
      ],
      files: [f("src/PaintApp.Core/Transforms/LayerTransform.cs", "فایل جدید.")],
      callouts: [
        { kind: "info", title: "یک اشتباه طراحی که قبل از نوشتن گرفتم", text: "اول می‌خواستم Commit را با «تغییر روی SelectionState.Apply(Replace)» بنویسم. آن‌گاه دو گام Undo ساخته می‌شد (یکی انتخاب، یکی پیکسل) و کاربر باید دوبار Ctrl+Z می‌زد. تست `Commit_TransformsTheSelectionToo…` همین را با `UndoCount` قفل می‌کند." },
        { kind: "warn", title: "محدودیت: بدون انتخاب کل لایه حرکت می‌کند", text: "محتوایی که از بوم بیرون برود بریده می‌شود و تا Undo برنمی‌گردد. نگه‌داشتن آن (لایه‌ی بزرگ‌تر از بوم) از این درس بیرون است." },
      ],
    },
    {
      title: "گام ۵: پنل و طرح شیدر پیش‌نمایش (اجرا نشده)",
      body: [
        "`TransformPanel` فقط اسلایدر را به `Affine2.Compose` تبدیل می‌کند و رویداد می‌فرستد؛ سند را نمی‌شناسد. سیم‌کشی در `commands/21b-wiring.txt` توضیح داده شده و **انجام نشده**. دستگیره‌های روی بوم، پیش‌نمایش overlay و کلیدهای جهت‌دار نوشته نشده‌اند.",
        "طرح شیدر پیش‌نمایش در پایین فقط برای نشان‌دادن مرز CPU/GPU است؛ **نه کامپایل شده و نه اجرا**. شیدر وارون ماتریس را می‌گیرد و فیلتر خطی سخت‌افزار جای Bilinear را می‌گیرد.",
      ],
      files: [
        f("src/PaintApp.Wpf/Panels/TransformPanel.xaml", "فایل جدید؛ فقط کامپایل‌شده."),
        f("src/PaintApp.Wpf/Panels/TransformPanel.xaml.cs", "فایل جدید؛ فقط کامپایل‌شده."),
        f("commands/21b-wiring.txt", "راهنمای سیم‌کشی (انجام نشده)."),
        {
          path: "sketch/transform.frag",
          lang: "glsl",
          snippetOnly: true,
          note: "طرح، آزمایش نشده: نه کامپایل شده نه اجرا. جهت y و تعریف مرز (clamp-to-border) باید روی GPU واقعی بررسی شود.",
          code: r`
#version 330 core
// uInverse = inverse of the forward matrix, columns: (A,B) (C,D) (E,F); coordinates in canvas pixels
uniform sampler2D uLifted;      // premultiplied RGBA, GL_LINEAR, border color (0,0,0,0)
uniform mat3 uInverse;
uniform vec2 uSourceSize;       // lifted patch size in pixels
in vec2 vCanvasPixel;           // destination pixel center
out vec4 fragColor;

void main()
{
    vec2 source = (uInverse * vec3(vCanvasPixel, 1.0)).xy;   // source pixels
    vec2 uv = source / uSourceSize;
    bool inside = all(greaterThanEqual(uv, vec2(0.0))) && all(lessThanEqual(uv, vec2(1.0)));
    fragColor = inside ? texture(uLifted, uv) : vec4(0.0);   // outside = transparent (like the CPU)
}
`,
        },
      ],
    },
    {
      title: "گام ۶: تست‌ها (۴۹ تست جدید)",
      body: [
        "**AffineTests (۱۵ تست‌مورد):** همانی، جابه‌جایی، چرخش ۹۰° ساعت‌گرد، ثابت‌ماندن pivot (چهار زاویه)، Flip، Skew، ترتیب `Then`، شرکت‌پذیری و برابری با اعمال گام‌به‌گام (۱۰۰ ماتریس با seed ۲۰۲۴)، رفت‌وبرگشت وارون (۲۰۰ ماتریس با seed ۷)، رد ماتریس singular/NaN، `Compose`، کادر محیطی.",
        "**ResamplerTests:** همانی بایت‌به‌بایت در هر دو حالت، جابه‌جایی صحیح دقیق، چرخش ۹۰° = جایگشت دقیق، مقیاس ۲× = بلوک‌های ۲×۲، نیم‌پیکسل: [۰،۵۰،۱۵۰،۱۰۰]، premultiplied بدون هاله، ناوردایی رنگ ≤ آلفا، دور از مبدأ = صفر، `Footprint` همه‌ی پیکسل‌های غیرصفر را می‌پوشاند، خطاهای ورودی، تکرارپذیری.",
        "**LayerTransformTests و SelectionTransformTests:** حرکت دقیق و سوراخ، پوشاندن پس‌زمینه‌ی مات، همانی/singular بدون Undo، Render/Cancel بدون نوشتن، Undo/Redo بایت‌به‌بایت (انتخاب بیضی، ۳۰°)، **سطح BottomFirst = TopFirst**، چرخش ۹۰° دقیق، حد خطای نیمه‌پوشش، انتخاب+پیکسل = یک گام، برش بیرون بوم، چهار چرخش ۹۰° = ماسک اولیه، مساحت، دودویی‌ماندن Nearest.",
        "**جهش‌های دستی (۸ مورد):** بدون شیفت نیم‌پیکسل (۷ تست شکست)، بدون گرد کردن (۱)، بدون سوراخ (۳)، علامت چرخش (۱۰)، `ceil` به‌جای `floor` در Nearest (۱۱)، بدون `Inflate(1)` (۱)، بدون پوشاندن (۱). **یک جهش (جابه‌جایی عملوندهای ضرب در `Then`) جان سالم به‌در برد؛ چون معادل است** (ضرب جابه‌جاپذیر: A·nA = nA·A) و تغییر رفتاری ندارد.",
      ],
      files: [
        f("tests/PaintApp.Core.Tests/AffineTests.cs", "فایل جدید."),
        f("tests/PaintApp.Core.Tests/ResamplerTests.cs", "فایل جدید."),
        f("tests/PaintApp.Core.Tests/LayerTransformTests.cs", "فایل جدید."),
        f("tests/PaintApp.Core.Tests/SelectionTransformTests.cs", "فایل جدید."),
      ],
      callouts: [
        { kind: "info", title: "هیچ تستی در اجرای اول شکست نخورد", text: "هر ۴۹ تست جدید در اجرای اول سبز شد که مشکوک است؛ برای همین جهش‌ها را اجرا کردم. هفت از هشت جهش گرفته شد و هشتمی معادل بود. این ثابت نمی‌کند کد بدون خطا است؛ فقط می‌گوید تست‌ها به این هفت دسته خطا حساس‌اند." },
      ],
    },
    {
      title: "گام ۷: ابزار تصویر (`Figures21b`)",
      body: ["بازتولید: `dotnet run --project tools/PaintApp.Preview -c Release -- <پوشه‌ی خروجی>` در `course-code/lesson-21.1`. (خروجی ۵۵ تصویر است؛ دو تصویر جدید `l21b-*` هستند.)"],
      files: [f("tools/PaintApp.Preview/Figures21b.cs", "فایل جدید.")],
    },
  ],
  changes: [
    "جدید: `Geometry/Affine2.cs`؛ `Transforms/Resampler.cs`، `SelectionTransform.cs`، `LayerTransform.cs` (شامل `TransformCommand`).",
    "جدید: `Panels/TransformPanel.xaml(.cs)`، `commands/21b-wiring.txt`، چهار فایل تست، `Figures21b.cs` و تصاویر `l21b-resample.png` و `l21b-selection.png`.",
    "**هیچ فایل موجودی تغییر نکرد.**",
    "تست‌های تجمعی: ۴۵۹ ← ۵۰۸ (+۴۹).",
  ],
  testing: {
    manual: [
      "(ویندوز و GPU لازم؛ **اجرا نشده**) پس از سیم‌کشی: بیضی بکشید، با اسلایدر ۳۰° بچرخانید؛ پیش‌نمایش لبه‌ی نرم داشته باشد؛ Apply بزنید؛ Ctrl+Z هم محتوا و هم انتخاب را برگرداند.",
      "با Scale ۴۰۰٪ و سپس ۱۰٪ و دوباره ۱۰۰٪ بازگردید؛ تصویر نباید تارتر از یک‌بار تبدیل باشد (تبدیل از lifted اصلی ساخته می‌شود).",
    ],
    automated: [
      "`dotnet test tests/PaintApp.Core.Tests -c Release` ⇒ ۵۰۸ تست؛ در این نوبت اجرا شد و همه سبز بود (۴۵۹ تست قبلی بدون ویرایش).",
      "`dotnet build src/PaintApp.Wpf -warnaserror` و ابزار Preview بدون خطا ساخته شدند.",
    ],
    commonErrors: [
      { error: "تصویر نیم‌پیکسل جابه‌جا یا لرزان است", cause: "فراموش‌کردن مرکز پیکسل (۰٫۵) یا شیفت −۰٫۵ در Bilinear", fix: "تست «نیم‌پیکسل» [۰،۵۰،۱۵۰،۱۰۰] را اجرا کنید؛ جهش M1 همین را می‌گیرد" },
      { error: "دور شیء هاله‌ی تیره می‌افتد", cause: "درون‌یابی رنگ straight به‌جای premultiplied", fix: "فقط روی داده‌ی premultiplied درون‌یابی کنید (گام ۲)" },
      { error: "تصویر وارونه‌ی عمودی روی GPU", cause: "ترتیب ردیف BottomFirst", fix: "`SurfaceRowOrder` درست به `Begin` بدهید" },
      { error: "خطای «transform is singular»", cause: "مقیاس صفر یا ماتریس NaN از اسلایدر", fix: "حداقل مقیاس ۱۰٪ در UI؛ در کد `TryInvert` را بررسی کنید" },
      { error: "دور انتخاب نرم ردپا می‌ماند", cause: "محدودیت «نیم‌پوشش» (حداکثر ≈ ۲۵٪ آلفا)", fix: "تمرین ۳" },
    ],
    debug: [
      "خروجی `Render()` را به PNG بنویسید (مثل `Figures21b`)؛ بیشتر خطاها (وارونگی، نیم‌پیکسل، هاله) آنجا پیداست.",
      "ماتریس را چاپ کنید و با نقطه‌های گوشه‌ی مبدأ بسنجید: `Apply(0,0)` و `Apply(w,h)`.",
    ],
  },
  projectManagement: {
    title: "ADR کوتاه: ستونی/double/y-پایین، و Transform از lifted اصلی",
    points: [
      "**قرارداد ماتریس** (ستونی، `matrix(a b c d e f)`، y پایین، زاویه ساعت‌گرد) بخشی از قرارداد عمومی Core است؛ فایل‌های آینده (آرت‌بورد، وکتور، Pen) باید همین را بگیرند تا بدون ضرب جابه‌جایی به SVG و GLSL وصل شوند.",
      "**تبدیل از lifted اصلی**: حافظه‌ی یک نسخه‌ی اضافه (اندازه‌ی Bounds انتخاب) در برابر عدم انباشت تاری. تا پایان Commit نگه داشته می‌شود.",
      "نوع بازنمونه‌گیری (Nearest/Bilinear) پارامتر session است نه سراسری، پس افزودن Bicubic یک گزینه‌ی enum و یک تابع نمونه‌گیر است و بقیه‌ی کد بی‌تغییر می‌ماند (تمرین ۱).",
      "بدهی‌ها: کارایی Bilinear، alias در کوچک‌کردن، دستگیره‌های بوم، سیم‌کشی، تبدیل لایه‌ی بزرگ‌تر از بوم، نیم‌پوشش.",
    ],
    example: {
      path: "commands/21b-git.sh",
      lang: "bash",
      snippetOnly: true,
      code: r`
git checkout -b lesson-21b-transform
git add src/PaintApp.Core/Geometry/Affine2.cs src/PaintApp.Core/Transforms src/PaintApp.Wpf/Panels/TransformPanel.* tests tools commands
git commit -m "feat(transform): affine matrix, resampler (nearest/bilinear), selection and layer transform with one undo step"
`,
    },
  },
  exercises: [
    {
      q: "Bicubic (Catmull-Rom) را اضافه کنید. چه چیزی عوض می‌شود و چه چیزی نه؟",
      hint: "۱۶ همسایه و وزن‌های منفی؛ نتیجه باید clamp شود.",
      answer: "یک مقدار enum و یک تابع `SampleBicubic` در `Resampler`؛ `LayerTransform` و `SelectionTransform` بدون تغییر می‌مانند چون فقط `ResampleMode` را عبور می‌دهند. وزن‌های منفی می‌توانند رنگ را از آلفا بزرگ‌تر کنند، پس باید پس از درون‌یابی هر کانال رنگ به آلفای گردشده clamp شود تا ناوردایی «رنگ ≤ آلفا» برقرار بماند (باید با تست خاصیت مثل `Bilinear_NeverBreaksThePremultipliedInvariant` ثابت شود). Footprint باید ۲ پیکسل متورم شود.",
    },
    {
      q: "چرا `Then` را «اول چپ» تعریف کردیم و مثل WPF بردار سطری نگرفتیم؟ یک مثال عددی بزنید.",
      answer: "با ستون‌بردار، ماتریس ترکیب «next·this» است و همان‌طور نوشته می‌شود که SVG/CSS و GLSL (`M * v`) می‌نویسند؛ پس ماتریس بی‌ضرب جابه‌جایی به شیدر می‌رود. مثال از تست: Translation(10,0).Then(Scale(2,2)) نقطه‌ی (1,1) را به (22,2) می‌برد؛ عکس آن (12,2). در WPF (بردار سطری، `Append`) ترتیب نوشتن همین است ولی ماتریس نهایی ترانهاده‌ی ماتریس ما است.",
    },
    {
      q: "ردپای نیم‌پوشش را برطرف کنید: ماتریس همانی با انتخاب نرم باید پیکسل را بدون تغییر برگرداند.",
      hint: "remaining را طوری بگیرید که T over remaining = before شود.",
      answer: "اگر lifted = c·b باشد و بخواهیم T over R = b در حالت همانی، R = b·(1−c)/(1−c·a_b) (برای c=۱ مقدار ۰ تعریف شود). برای پیکسل مات این یعنی R = b: در لبه‌ی نرم سوراخ باز نمی‌شود و یک حلقه‌ی «شبح» با آلفای کامل می‌ماند؛ بنابراین نمی‌شود هم همانیِ دقیق داشت و هم سوراخ نرم: مبادله‌ی واقعی است. باید با تست‌هایی مثل `SoftSelection_AlmostIdentity…` مقایسه و تصمیم گرفت (آزمایش نشده).",
      answerCode: r`
// per pixel, c = coverage 0..1, b = before (premultiplied 0..1), a = b.alpha
float denominator = 1f - c * a;
float remaining = c >= 1f || denominator <= 0f ? 0f : b * (1f - c) / denominator;
`,
    },
    {
      q: "`Resampler.Resample` را موازی کنید. چه چیزی را باید ثابت کنید؟",
      answer: "هر ردیف مقصد فقط به ورودی مشترک (فقط‌خواندنی) و ردیف خودش در خروجی می‌نویسد؛ پس `Parallel.For(0, height, …)` روی ردیف‌ها امن است و **همان بایت‌ها** را می‌دهد (تست `SameInputs…` را با نسخه‌ی سریالی مقایسه کنید). فقط سرعت را اندازه بگیرید؛ در این نوبت اندازه‌گیری نشد (کد آزمایش نشده).",
      answerCode: r`
Parallel.For(0, destination.Height, row =>
{
    // body of the current per-row loop; writes only into result[row * width * channels ..]
});
`,
    },
    {
      q: "یک تصویر ۲۰۴۸ پیکسلی را با Scale(۰٫۱) کوچک می‌کنیم. چرا نتیجه مارپیچ و دندانه‌دار (alias) است و چه باید کرد؟",
      answer: "هر پیکسل مقصد فقط ۴ نقطه از ۱۰۰ پیکسل زیرش را می‌بیند؛ بقیه حذف می‌شوند و فرکانس‌های بالا به پایین تا می‌خورند. راه‌حل: پیش‌فیلتر (فیلتر جعبه‌ای ۱/s یا mipmap، همان `BrushFromSelection` درس ۲۱ که کوچک‌کردن را با box filter می‌کند) و بعد Bilinear. این رفتار در کد این درس پیاده و تست نشده است.",
    },
  ],
  resources: [
    { title: "W3C — CSS Transforms Module Level 1 (صفحه باز و خوانده شد: محور y رو به پایین، rotate ساعت‌گرد، matrix(a b c d e f)، post-multiply)", url: "https://www.w3.org/TR/css-transforms-1/", kind: "official", verified: true },
    { title: "Microsoft Learn — Matrix Struct (System.Windows.Media) (صفحه باز و خوانده شد: ماتریس ۳×۳، بردار سطری، Append/Prepend/Invert/HasInverse)", url: "https://learn.microsoft.com/en-us/dotnet/api/system.windows.media.matrix", kind: "official", verified: true },
    { title: "Adobe — Transform objects (Photoshop) (با web_fetch باز نشد: خطا؛ رفتار فتوشاپ بررسی نشد)", url: "https://helpx.adobe.com/photoshop/using/transforming-objects.html", kind: "official", verified: false },
  ],
  dotnetNotes: [],
  dotnetNoNewNote:
    "این درس ویژگی تازه‌ی .NET 10/11 را به کار نبرد. از `readonly record struct` و `Span<T>` (قدیمی‌تر) و `ArgumentOutOfRangeException.ThrowIfNegativeOrZero` استفاده شده است؛ ادعایی درباره‌ی نسخه‌ی عرضه‌ی آن‌ها نمی‌کنیم.",
};
