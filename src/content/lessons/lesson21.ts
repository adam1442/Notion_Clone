import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson21.code";

const r = String.raw;
/** فایل کامل و کامپایل‌شده‌ی درس (از lesson21.code.ts) با یادداشت اختیاری. */
const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson21: Lesson = {
  id: "21-selection-brush",
  order: 21,
  title: "انتخاب (Selection) و ساخت براش از انتخاب",
  subtitle:
    "ماسک پوشش نرم `SelectionMask` (۰..۲۵۵ برای هر پیکسل)، شکل‌های مستطیل/بیضی/کمند با لبه‌ی anti-aliased، چهار عملیات ترکیب، Feather، محدودکردن نقاشی به انتخاب با یک تابع روی تکه‌ی commit، Undo با تعویض مرجع، و آخرین پارامتر نقشه‌ی براش: `BrushFromSelection` که از انتخاب و لایه یک `TipMask` می‌سازد (بدون دست‌زدن به هیچ فایل موجود). Transform به درس ۲۱ب موکول شد",
  minutes: 150,
  tags: ["selection", "mask", "feather", "even-odd", "non-zero", "scanline", "brush from selection", "TipMask", "box filter", "immutable", "undo", "reference CPU"],
  problem: {
    story: [
      "تا درس ۲۰ هر ضربه روی **همه‌ی** پیکسل‌های لایه می‌نشست. برنامه‌ی نقاشی واقعی دو چیز دیگر می‌خواهد: (۱) **محدودکردن ویرایش به یک ناحیه** (انتخاب)، و (۲) آخرین ردیف نقشه‌ی راه براش: **ساخت براش از انتخاب**: بخشی از تصویر را انتخاب می‌کنی و آن تبدیل به نوک براش می‌شود. مرجع Adobe این را «Define Brush Preset» می‌نامد: ناحیه را با ابزار انتخاب برمی‌گزینی، Feather لبه را نرم یا تیز می‌کند و رنگ به خاکستری تبدیل می‌شود (بخش منابع؛ متن صفحه فقط از خلاصه‌ی نتیجه‌ی جست‌وجو خوانده شد).",
      "**بررسی معماری براش (پیش از درس).** پروژه‌ی درس ۲۰ را ساختم و ۴۰۳ تست آن را اجرا کردم (همه سبز، SDK 11.0.101). نقشه‌ی ده‌گروهی شما یک مورد باز داشت: «ساخت براش از انتخاب». پرسش: آیا معماری براش آن را بدون Refactor پشتیبانی می‌کند؟ **بله.** دلیل: این ویژگی پارامتر جدیدی در `ParameterSet` نیست؛ فقط یک **سازنده‌ی `TipMask`** است و `TipShape` از درس ۷ همین‌حالا `Kind = Image` و `Image` را می‌شناسد، `PresetCodec` ماسک را ذخیره می‌کند (تست رفت‌وبرگشت بایت‌به‌بایت این درس) و `TipMath` نوک تصویری را می‌نمونه‌گیرد. در عمل: `diff` بین `course-code/lesson-20` و `lesson-21` **هیچ فایل موجودی را تغییر‌یافته** نشان نمی‌دهد؛ فقط فایل جدید اضافه شد. پس درس Refactor نوشته نشد. یک محدودیت واقعی کشف شد که باید بدانید: موتور تصویر نوک را روی مربع [−1،۱]² **کش می‌دهد**؛ تصویر غیرمربع کشیده می‌شود. راه‌حل ما: هنگام ساخت، تصویر را مربع می‌کنیم (padding شفاف).",
      "**شش مشکل واقعی:** (۱) لبه‌ی انتخاب باید نرم (anti-aliased) باشد وگرنه پله‌پله می‌شود؛ (۲) ترکیب Add/Subtract/Intersect روی لبه‌های نرم باید فرمول مشخص داشته باشد؛ (۳) محدودکردن نقاشی نباید موتور، فرمول commit و فرمان Undo را بازنویسی کند؛ (۴) Undo انتخاب نباید مگابایت‌ها حافظه بخورد؛ (۵) براش نمونه‌برداری‌شده از تصویر غیرمربع، زیاد بزرگ، تمام‌سفید یا با ردیف‌های وارونه‌ی GPU (`BottomFirst`) نباید خراب شود؛ (۶) تصویر نوک در پریست ذخیره می‌شود، پس بی‌حد بزرگ‌بودنش هم مشکل است (بدهی درس ۱۶).",
      "**هشدار صداقت.** همه‌ی ریاضی با **۵۶ تست جدید** (مجموع ۴۰۳ ← ۴۵۹) اجرا و سبز شد و برای تست‌ها هفت جهش دستی (mutation) امتحان شد (بخش تست). **هیچ شیدر و هیچ GPU در این درس نیست**؛ `DefineBrushPanel` فقط کامپایل شد، اجرا نشد؛ `MainWindow` به `SelectionState` وصل نیست (فقط دستور سیم‌کشی نوشته شد). ابزارهای انتخاب در UI، خط‌های متحرک (marching ants)، Magic Wand، Quick Selection، ذخیره‌ی انتخاب در `.paintdoc` و **Transform** (بخش دوم عنوان قدیمی این درس) انجام نشدند. Photoshop مقایسه‌ی عددی نشده؛ فرمول‌ها «طراحی ما»‌اند.",
    ],
    goals: [
      "`SelectionMask`: ماسک ۸بیتی immutable با Bounds، Invert، Combine (چهار عملیات) و Feather.",
      "`SelectionShapes`: Rectangle با پوشش دقیق مساحت، Ellipse (چندضلعی با خطای ≤ ۰٫۰۵ پیکسل) و Polygon با قاعده‌ی EvenOdd/NonZero.",
      "`SelectionClip.Restrict`: محدودکردن هر ویرایش به انتخاب با `lerp(before, after, coverage)` روی تکه‌ی commit، با پشتیبانی از ردیف‌های `BottomFirst`.",
      "`SelectionState` + `SelectionCommand`: انتخاب فعلی با Undo/Redo (تعویض مرجع).",
      "`BrushFromSelection`: سه منبع جوهر، مربع‌سازی، کوچک‌کردن با فیلتر جعبه‌ای، `TrimToInk`، `Invert` و خطاهای قابل‌فهم؛ `Apply` روی `BrushSettings`.",
      "۵۶ تست جدید، دو تصویر مرجع CPU و یک پنل WPF (فقط کامپایل‌شده).",
    ],
  },
  prerequisites: [
    "درس ۷ (`TipMask`، `TipShape`، `TipMath.Coverage`) و درس ۱۶ (`PresetJson`)",
    "درس ۳ (`UndoStack`، `IHistoryCommand`، `PixelPatchCommand`)",
    "درس ۱۷ و ۱۹ (`ILayerSurface`، `CpuLayerSurface`، `SurfaceRowOrder`، `PixelRows`)",
  ],
  solutions: [
    {
      name: "راه‌حل الف: انتخاب به‌صورت مسیر برداری (فهرست چندضلعی)",
      description: "فقط رأس‌ها ذخیره می‌شوند؛ هنگام نقاشی یا ساخت نوک، مسیر rasterize می‌شود.",
      pros: ["حافظه‌ی بسیار کم و مستقل از رزولوشن", "Transform انتخاب ساده است (ضرب ماتریس در رأس‌ها)"],
      cons: ["ترکیب بولی چندضلعی‌ها (Add/Subtract/Intersect) الگوریتم مستقل و پرخطا می‌خواهد", "Feather و انتخاب‌های نرم (Magic Wand، ماسک لایه به انتخاب) را نمی‌شود نمایش داد", "هر استفاده rasterize مجدد است"],
    },
    {
      name: "راه‌حل ب: ماسک پوشش ۸بیتی هم‌اندازه‌ی بوم (immutable)",
      description: "هر پیکسل یک بایت ۰..۲۵۵. شکل‌ها یک بار rasterize می‌شوند؛ ترکیب و Feather عملیات پیکسلی ساده‌اند؛ Undo تعویض مرجع است.",
      pros: ["همه‌ی عملیات (Add/Subtract/Intersect/Invert/Feather) یک حلقه‌ی ساده و قابل‌تست‌اند", "هر منبع (کمند، Magic Wand، ماسک لایه) به همان قالب می‌رسد", "Undo ارزان: مرجع نگه داشته می‌شود، نه کپی", "همان قالب آلفای `TipMask` (بایت، ردیف صفر = بالا)"],
      cons: ["حافظه ≈ عرض×ارتفاع بایت برای هر نسخه‌ی تاریخچه (۴ MB برای ۲۰۴۸²)", "Transform انتخاب نیازمند بازنمونه‌گیری است (درس ۲۱ب)"],
      chosen: true,
    },
    {
      name: "راه‌حل پ: ماسک ۱بیتی (لبه‌ی تیز) + خط متحرک",
      description: "فقط داخل/بیرون؛ ساده‌ترین نمایش.",
      pros: ["کوچک‌ترین حافظه", "مسیر خط متحرک مستقیماً از لبه‌ی ماسک درمی‌آید"],
      cons: ["لبه‌ی پله‌ای", "Feather ناممکن؛ ساخت براش نرم (مثل Feather در توضیح Adobe) ممکن نیست"],
    },
  ],
  decision:
    "راه‌حل ب. دلیل اصلی: Feather و براش نرم از انتخاب (الزام نقشه‌ی راه) پوشش پیوسته می‌خواهند، و یک قالب واحد همه‌ی ورودی‌های آینده (Magic Wand، ماسک لایه، Transform) را می‌پذیرد. immutable بودن Undo را تقریباً رایگان می‌کند. هزینه‌ی حافظه را پذیرفتیم و اندازه گرفتیم: Feather روی ۲۰۴۸² حدود ۲۰۰ms است (بخش کارایی)، نه چیزی که در تعامل زنده مشکل شود. راه‌حل الف رد شد چون ترکیب بولی چندضلعی بدون کتابخانه خطرناک است؛ پ رد شد چون Feather را از بین می‌برد.",
  design: {
    text: [
      "**تعریف ۱: SelectionMask.** تابعی از پیکسل به پوشش c ∈ [۰،۱] (ذخیره به‌صورت بایت c·۲۵۵). null یعنی «بدون انتخاب» (همه‌چیز قابل ویرایش)؛ ماسک **خالی** یعنی «انتخابی که هیچ پیکسلی ندارد» (هیچ‌چیز قابل ویرایش نیست). این دو را با هم قاطی نکنید؛ تست `DisjointIntersect_GivesAnEmptySelection_NotNull` این را ثابت می‌کند.",
      "**فرمول ترکیب (طراحی ما).** a پوشش فعلی، b پوشش شکل جدید: Replace: b. Add: ۱−(۱−a)(۱−b). Subtract: a(۱−b). Intersect: a·b. روی ماسک‌های ۰/۱ اینها دقیقاً اجتماع، تفاضل و اشتراک‌اند (تست با ۱۲۰۰ پیکسل تصادفی). روی لبه‌های نرم Add از max بزرگ‌تر است: دو لبه‌ی ۵۰٪ روی هم ۷۵٪ می‌شوند (تست: ۱۲۸ و ۱۲۸ ← ۱۹۲). Photoshop را برای این فرمول بررسی نکردم. «بدون انتخاب» + Subtract = «همه‌چیز مگر شکل».",
      "**تعریف ۲: شکل‌ها.** مستطیل: پوشش = مساحت هم‌پوشانی پیکسل [i،i+۱]×[j،j+۱] با مستطیل (دقیق). چندضلعی: ۴ خط نمونه در هر ردیف (`SubScanlines`)؛ در هر خط نقاط تقاطع با لبه‌ها (قاعده‌ی نیم‌باز y₀ ≤ y < y₁ تا رأس دوبار شمرده نشود) مرتب می‌شوند، با شمارنده‌ی winding بازه‌های داخلی طبق `FillRule` ساخته می‌شوند و **پوشش افقی هر بازه دقیق** روی پیکسل‌ها جمع می‌شود (وزن ۱/۴). قاعده‌ها طبق مستندات Microsoft: EvenOdd = پاریته‌ی تعداد عبور پرتو؛ Nonzero = جمع علامت‌دار عبورها ≠ ۰. پنج‌ضلعی ستاره‌ای با EvenOdd مرکز خالی دارد و با NonZero پر است (تست). بیضی = چندضلعی با رأس روی منحنی؛ تعداد ضلع n = ⌈π / arccos(۱ − ۰٫۰۵/r)⌉ (بین ۱۶ و ۴۰۹۶) تا فاصله‌ی وتر و منحنی از ۰٫۰۵ پیکسل بیشتر نشود. خطای عمودی چهار‌سطحی است: لبه‌ی افقی روی کسر y غیرمضرب ¼ حداکثر ⅛ خطا دارد (تست فقط لبه‌های مضرب ½ را دقیق می‌سنجد).",
      "**تعریف ۳: Feather (طراحی ما).** شعاع r پیکسل ⇒ گاوسی با σ = r/۲، با سه Box blur جداپذیر به عرض w = ⌊√(۴σ²+۱)⌋ (فرد). لبه‌ی بوم تکرار (replicate) می‌شود تا «انتخاب همه» نرم‌شده همچنان کامل بماند. بازه: r ≥ ۰؛ r = ۰ همان شیء را برمی‌گرداند. Photoshop تعریف r را متفاوت می‌گیرد یا نه؟ بررسی نشد.",
      "**تعریف ۴: محدودکردن ویرایش.** هر ویرایش (ضربه، Smudge، پر کردن) ابتدا مثل همیشه «after» را می‌سازد. نتیجه‌ی نهایی: result = before + (after − before)·c پیکسل‌به‌پیکسل و کانال‌به‌کانال روی RGBA **premultiplied** (lerp روی premultiplied درست است). c = ۰ ⇒ before، c = ۱ ⇒ after. چون محدودکردن روی «تکه‌ی commit» انجام می‌شود، **ترتیب در خط‌لوله** این است: تمام پارامترهای براش (شکل، دینامیک، رنگ، تکسچر، دوال، نویز، Wet Edges، Blend Mode، Opacity) ← فرمول commit ← `SelectionClip.Restrict` ← ساخت `PixelPatchCommand(before, final)`. اثر متقابل: با Blend Mode براش، Blend در after لحاظ شده و سپس با c ترکیب می‌شود؛ با ماسک لایه (۱۸ب) دو ماسک مستقل‌اند (ضرب آلفا در commit لایه، سپس انتخاب)؛ `ClippedRect` ناحیه‌ی Undo را به اشتراک تکه و Bounds انتخاب کوچک می‌کند. **Smudge** مستقیم روی لایه می‌نویسد و از این مسیر نمی‌گذرد؛ سیم‌کشی‌اش انجام نشد (تمرین).",
      "**تعریف ۵: ساخت براش از انتخاب.** ورودی: انتخاب S (یا null = کل لایه)، سطح لایه، گزینه‌ها. خروجی `TipMask` مربع. الگوریتم: (۱) B = Bounds(S) ∩ بوم؛ خالی ⇒ خطا. (۲) پیکسل‌های B خوانده و به ردیف‌های بالا‌اول برگردانده می‌شوند (`PixelRows.Convert`). (۳) برای هر پیکسل جوهر: **LayerLuminance** (پیش‌فرض، مطابق «تبدیل به خاکستری» در متن Adobe): رنگ premultiplied روی کاغذ سفید قرار می‌گیرد c′ = c + (۱−α)، سپس Y = ۰٫۲۱۲۶R′ + ۰٫۷۱۵۲G′ + ۰٫۰۷۲۲B′ روی مقادیر sRGB ذخیره‌شده (خطی‌سازی نمی‌کنیم) و ink = ۱ − Y؛ پس سیاه = کدر، سفید و شفاف = بی‌جوهر. **LayerAlpha**: ink = α. **SelectionShape**: ink = ۱. (۴) Invert اختیاری: ink = ۱−ink. (۵) alpha = ink·c(S). (۶) اگر همه‌ی alpha ها صفر ⇒ خطا. (۷) `TrimToInk` اختیاری حاشیه‌ی صفر را می‌برد. (۸) مربع‌سازی با padding صفر و مرکزی (تقسیم صحیح ⇒ ممکن است نیم‌پیکسل جابه‌جایی). (۹) اگر ضلع > MaxSize (بازه‌ی ۸..۴۰۹۶، پیش‌فرض ۱۰۲۴) با فیلتر جعبه‌ای (میانگین مساحتی با وزن کسری) کوچک می‌شود؛ بزرگ نمی‌شود. چرا فیلتر جعبه‌ای؟ برای کوچک‌کردن میانگین را حفظ می‌کند (تست) و ساده است؛ Lanczos تیزتر است ولی حلقه‌ی (ringing) ایجاد می‌کند (ادعای عمومی، اندازه‌گیری نشد).",
      "**ترتیب و اثر متقابل با پارامترهای نوک.** `BrushFromSelection` **پیش از خط‌لوله** کار می‌کند و فقط `TipShape.Image` را پر می‌کند؛ پس Size، Angle، Roundness، Flip، Spacing و همه‌ی Dynamics، Scatter، رنگ، تکسچر، دوال و نویز بی‌تغییر روی آن کار می‌کنند. **Hardness برای نوک تصویری اثر ندارد** (`TipMath.Coverage` شاخه‌ی Image را بدون Edge می‌نمونه‌گیرد)؛ سخت/نرمی را Feather هنگام ساخت می‌دهد، که با توضیح Adobe (نمونه‌برداری‌شده‌ها hardness ندارند؛ Feather لبه را تعیین می‌کند) سازگار است. `Apply(matchSize: true)` قطر را برابر ضلع نوک می‌گذارد تا یک مهر، ضبط را ۱:۱ بازتولید کند (تست پیکسل‌به‌پیکسل ±۱٫۵/۲۵۵). Spacing را **عوض نمی‌کنیم**؛ هشدار یک منبع دست‌دوم می‌گوید براش جدید تنظیمات قبلی را به ارث می‌برد و مهرهای بزرگ با spacing کم «گل» می‌شوند — در تمرین ۵.",
      "**تکرارپذیری و seed.** در این درس عدد تصادفی وجود ندارد: همه‌ی توابع خالص و قطعی‌اند، پس seed لازم نیست؛ `StrokeInterpolator.Seed` درس‌های قبل بی‌تغییر است. تنها منبع ناپایداری عددی ترتیب رأس‌های چندضلعی است (جمع float با ترتیب دیگر) که حداکثر ۱ بایت تفاوت می‌دهد (تست `Polygon_WindingDirectionDoesNotMatter_UpToFloatRounding`).",
      "**دو پیاده‌سازی: CPU یا GPU.** CPU (انتخاب‌شده): ماسک و ساخت نوک در Core؛ `ReadPixels` یک‌بار مستطیل انتخاب را می‌خواند. GPU (طرح، نوشته نشد): یک شیدر که بافت لایه و بافت ماسک را می‌نمونه‌گیرد، ink را حساب می‌کند و در یک `R8` رندر می‌کند؛ اما نتیجه باز هم باید به CPU برگردد چون پریست بایت می‌خواهد و تست‌پذیری هم. چون ساخت نوک یک‌بار و روی تصویر کوچک انجام می‌شود، سود GPU ناچیز و هزینه‌ی دو کپی فرمول بالاست. برای **اعمال** انتخاب روی GPU (محدودکردن ضربه)، ماسک را باید به‌صورت بافت `R8` بارگذاری و در شیدر commit در c ضرب کرد؛ این بخش، چون فرمول commit درس ۱۷ب تک‌نقطه است، یک ضرب اضافه می‌خواهد (اجرا نشده).",
      "**کارایی (اندازه‌گیری‌شده در همین sandbox: لینوکس، ۴ هسته، Release، میانگین ۳ اجرا پس از گرم‌شدن، بوم ۲۰۴۸×۲۰۴۸).** Rectangle ≈ ۱۹ms؛ Ellipse r=۹۰۰ ≈ ۲۷ms؛ کمند ۲۰۰ رأس ≈ ۲۸ms؛ Combine ≈ ۱۰ms؛ **Feather ≈ ۲۰۰ms** (به شعاع تقریباً وابسته نیست چون Box blur با مجموع لغزان است)؛ ساخت نوک از انتخاب بیضی ۱۸۰۰² با کوچک‌کردن به ۱۰۲۴ ≈ ۱۰۴ms و بدون کوچک‌کردن ≈ ۴۶ms؛ `Restrict` روی تکه‌ی ۵۱۲² ≈ ۳ms. این‌ها زمان CPU تک‌رشته‌ای‌اند؛ GPU اندازه‌گیری نشد. Feather بر کل بوم کار می‌کند؛ بهینه‌سازی با Bounds و حاشیه‌ی ۳w (درس ۲۶).",
    ],
    diagram: r`
  ابزار انتخاب (مستطیل / بیضی / کمند)           (Magic Wand: تمرین)
        │ rasterize  (SelectionShapes)
        ▼
   SelectionMask شکل ──Combine(op)──► SelectionState.Current ──► SelectionCommand ─► UndoStack
                                              │   (immutable؛ Undo = تعویض مرجع)
              ┌───────────────────────────────┼─────────────────────────────┐
              ▼                                                             ▼
   نقاشی:  after = commit(معمول)                          ساخت براش: BrushFromSelection.Create
           final = lerp(before, after, c)                  ink(LayerLuminance|Alpha|Shape) · c
           PixelPatchCommand(before, final)                crop → (trim) → مربع → box-filter ≤ MaxSize
              │                                                             │
              ▼                                                             ▼
        لایه‌ی فعال                                    TipMask ─► TipShape(Kind=Image) ─► پریست (JSON)
`,
    diagramCaption: "دو مصرف‌کننده‌ی یک ماسک: محدودکردن نقاشی (روی تکه‌ی commit) و ساخت نوک براش (پیش از خط‌لوله). هیچ‌کدام موتور براش را تغییر نمی‌دهند.",
  },
  steps: [
    {
      title: "گام ۱: `SelectionMask`، ترکیب، Invert و Feather",
      body: [
        "کلاس immutable است؛ سازنده داده را کپی می‌کند (مثل `TipMask`). `Bounds` تنبل محاسبه می‌شود. `Mul` ضرب ۸بیتی با گردکردن است و برای ۰ و ۲۵۵ دقیق می‌ماند. Feather سه بار Box blur افقی و عمودی روی آرایه‌ی float می‌کند؛ مرز با `Math.Clamp` تکرار می‌شود.",
      ],
      files: [f("src/PaintApp.Core/Selection/SelectionMask.cs", "فایل جدید.")],
    },
    {
      title: "گام ۲: شکل‌ها (مستطیل، بیضی، کمند)",
      body: [
        "`Polygon` قلب درس است: برای هر ردیف چهار خط نمونه؛ هر خط، تقاطع‌ها را می‌سازد و می‌چیند؛ بازه‌های داخلی طبق winding و `FillRule` به `AddSpan` می‌روند که سهم کسری پیکسل‌های ابتدا و انتهای بازه را جداگانه حساب می‌کند.",
      ],
      files: [f("src/PaintApp.Core/Selection/SelectionShapes.cs", "فایل جدید.")],
      figures: [
        { src: "figures/l21-selection-ops.png", alt: "شش پنل: مستطیل، دایره، اجتماع، تفاضل، اشتراک و اجتماع با Feather ۱۰", caption: "آبی = انتخاب‌شده. ردیف بالا: شکل جدید (مستطیل)، انتخاب فعلی (دایره)، Add. ردیف پایین: Subtract (دایره منهای مستطیل)، Intersect، و Add پس از Feather ۱۰. خروجی مرجع CPU (کد همین درس)، نه برنامه و نه Photoshop. با چشم دیده شد." },
      ],
    },
    {
      title: "گام ۳: محدودکردن نقاشی و Undo انتخاب",
      body: [
        "`SelectionClip.Restrict` تنها نقطه‌ی اعمال انتخاب است؛ ورودی‌اش دو تکه‌ی RGBA8 premultiplied است و ردیف‌ها را با `SurfaceRowOrder` می‌خواند: در `BottomFirst` ردیف i ام آرایه همان y = Bottom−1−i بوم است. (این فرض درباره‌ی مستطیل `WritePixels` در GPU فقط با استدلال نوشته شد و آزمایش نشده؛ تست با سطح ساختگی است.)",
        "`SelectionState` مرجع ماسک را نگه می‌دارد و هر تغییر را با `SelectionCommand` روی همان `UndoStack` درس ۳ می‌گذارد؛ پس Ctrl+Z انتخاب و نقاشی در یک تاریخچه‌اند. Invert بدون انتخاب کاری نمی‌کند (وارونه‌ی «همه» خالی می‌شود که مطلوب کاربر نیست).",
      ],
      files: [f("src/PaintApp.Core/Selection/SelectionClip.cs", "فایل جدید."), f("src/PaintApp.Core/Selection/SelectionState.cs", "فایل جدید.")],
    },
    {
      title: "گام ۴: `BrushFromSelection`",
      body: [
        "`Create` هیچ استثنایی برای خطای کاربر نمی‌اندازد؛ `TipFromSelectionResult` پیام فارسی می‌دهد. `Apply` فقط سه خصوصیت موجود `TipShape` و `Diameter` را مقدار می‌دهد. `BoxDownscale` عمومی است تا تست شود.",
      ],
      files: [f("src/PaintApp.Core/Brushes/Tip/BrushFromSelection.cs", "فایل جدید.")],
      figures: [
        { src: "figures/l21-brush.png", alt: "چپ: ضربه با براش گرد؛ راست: همان مسیر با نوک ستاره‌ای ساخته‌شده از انتخاب", caption: "قبل: براش گرد. بعد: نوک ستاره‌ی ۶۴×۶۴ با شیب خاکستری (کمند + Feather ۱٫۵ + TrimToInk، قطر ۳۰، spacing ۸۰٪). مرجع CPU؛ شیب خاکستری ← کدری کمتر پایین ستاره. با چشم دیده شد (نسخه‌ی اول ستاره‌ی EvenOdd توخالی بود و برای نمایش عوض شد)." },
      ],
      callouts: [
        { kind: "warn", title: "تصویر غیرمربع", text: "موتور هر تصویر نوک را روی مربع کش می‌دهد. بدون مربع‌سازی، انتخاب ۴۰×۱۰ به ۱:۱ تبدیل می‌شد. دو تست (پهن و بلند) این را قفل می‌کنند؛ جهش «side = width» فقط با تست بلند کشته شد." },
        { kind: "unverified", title: "Photoshop", text: "از متن صفحه‌ی Adobe (فقط خلاصه‌ی جست‌وجو): حداکثر ۲۵۰۰×۲۵۰۰، تبدیل رنگ به خاکستری، Feather = ۰ برای لبه‌ی تیز، ماسک لایه در تعریف براش اثر ندارد. یک آموزش جامعه می‌گوید سیاه = کدر، سفید = شفاف، حد ۵۰۰۰ در نسخه‌ی ۲۰۲۶ و حذف خودکار حاشیه‌ی سفید؛ با Adobe ناسازگار است و بررسی نشد. ما: حد پیش‌فرض ۱۰۲۴ و بیشینه ۴۰۹۶ (انتخاب خودمان). ماسک لایه را در ما اصلاً نمی‌خوانیم." },
      ],
    },
    {
      title: "گام ۵: پنل WPF (فقط کامپایل‌شده) و سیم‌کشی",
      body: [
        "پنل سند را نمی‌شناسد؛ سه delegate از پنجره می‌گیرد. دستور سیم‌کشی شامل جای `SelectionClip.Restrict` در پایان ضربه است. **اجرا نشده**.",
      ],
      files: [
        f("src/PaintApp.Wpf/Panels/DefineBrushPanel.xaml", "فایل جدید."),
        f("src/PaintApp.Wpf/Panels/DefineBrushPanel.xaml.cs", "فایل جدید."),
        { ...code["commands/21-wiring.txt"], snippetOnly: true, note: "فقط نمایشی (آزمایش نشده)." },
      ],
    },
    {
      title: "گام ۶: تست‌ها (۵۶ تست جدید)",
      body: [
        "**SelectionTests**: مستطیل صحیح و کسری، مساحت بیضی (۱٪)، EvenOdd/NonZero، چندضلعی = مستطیل، قطع بیرون بوم، فرمول‌های ترکیب (جدول معلوم + ۱۲۰۰ پیکسل تصادفی = جبر مجموعه‌ها)، Invert دوبار، Feather (کل پوشش حفظ می‌شود؛ لبه نیمه در مرز قبلی؛ یکنوا؛ عریض‌تر با شعاع بیشتر)، Restrict (بیرون، درون، لبه‌ی نرم، `BottomFirst`)، وضعیت و Undo.",
        "**BrushFromSelectionTests**: سه منبع (وزن‌های Rec.709 با قرمز و سبز خالص)، شفاف = کاغذ سفید، Invert، ضرب پوشش انتخاب، مربع‌سازی پهن و بلند، `TrimToInk`، کوچک‌کردن و حفظ میانگین، هرگز بزرگ نشدن، سه خطا، سطح `BottomFirst` ≡ `TopFirst`، `Apply`، **مهر ۱:۱ = آلفای ضبط‌شده پیکسل‌به‌پیکسل** و رفت‌وبرگشت پریست بایت‌به‌بایت.",
        "**جهش‌های دستی (mutation).** هفت تغییر عمدی در کد امتحان شد: Subtract با آرگومان‌های جابه‌جا، نادیده‌گرفتن `BottomFirst`، حذف مربع‌سازی، EvenOdd=NonZero، حذف «روی کاغذ سفید»، عرض Feather اشتباه، Subtract بدون انتخاب. شش مورد فوراً شکست خوردند. **یک مورد زنده ماند** (حذف مربع‌سازی فقط برای تصویر بلند، چون تست من فقط پهن بود)؛ تست `ATallSelection_IsPaddedOnTheLeftAndRight` افزوده شد و جهش کشته شد. این کار ابزار خودکار نیست؛ هفت مورد را خودم برگزیدم.",
      ],
      files: [f("tests/PaintApp.Core.Tests/SelectionTests.cs", "فایل جدید."), f("tests/PaintApp.Core.Tests/BrushFromSelectionTests.cs", "فایل جدید.")],
      callouts: [
        { kind: "info", title: "دو شکست واقعی هنگام نوشتن", text: "(۱) تست `ClippedRect` را با مستطیل اشتباه نوشته بودم و کد درست بود. (۲) تست «جهت winding اثر ندارد» با تساوی دقیق شکست خورد: ۶۸ در برابر ۶۷. علت: x تقاطع از سر دیگر لبه حساب می‌شود و گردشدن float فرق می‌کند. تست به «حداکثر ۱ بایت» تغییر کرد (و در مستندات بالا ثبت شد)؛ کد دست نخورد." },
      ],
    },
    {
      title: "گام ۷: ابزار تصویر (`Figures21`)",
      body: ["بازتولید: `dotnet run --project tools/PaintApp.Preview -c Release -- public/figures` در `course-code/lesson-21`."],
      files: [f("tools/PaintApp.Preview/Figures21.cs", "فایل جدید.")],
    },
  ],
  changes: [
    "جدید: `Selection/SelectionMask.cs`، `SelectionShapes.cs`، `SelectionClip.cs`، `SelectionState.cs`؛ `Brushes/Tip/BrushFromSelection.cs`.",
    "جدید: `Panels/DefineBrushPanel.xaml(.cs)`، `commands/21-wiring.txt`، دو فایل تست، `Figures21.cs` و تصاویر `l21-selection-ops.png` و `l21-brush.png`.",
    "**هیچ فایل موجودی تغییر نکرد** (`diff -rq lesson-20 lesson-21` فقط «Only in» نشان می‌دهد).",
    "تست‌های تجمعی: ۴۰۳ ← ۴۵۹ (+۵۶).",
  ],
  testing: {
    manual: [
      "(ویندوز و GPU لازم؛ **اجرا نشده**) پس از سیم‌کشی: بیضی بکشید، با براش از بیرون وارد شوید؛ رنگ فقط داخل بیضی بنشیند و لبه‌ی انتخاب نرم باشد.",
      "یک ستاره‌ی سیاه روی کاغذ سفید با کمند انتخاب کنید، «Create tip» بزنید و با spacing ۱۰۰٪ بکشید.",
      "Ctrl+Z: ابتدا ضربه، سپس انتخاب برگردد.",
    ],
    automated: [
      "`dotnet test tests/PaintApp.Core.Tests -c Release` ⇒ ۴۵۹ تست؛ در این نوبت اجرا شد و همه سبز بود.",
      "`OneStampAtTheNativeSize_ReproducesTheCapturedAlphaPixelForPixel` پل انتخاب ← نوک ← `CpuStrokeRaster` را می‌بندد.",
    ],
    commonErrors: [
      { error: "براش ساخته‌شده کشیده/پهن به‌نظر می‌رسد", cause: "تصویر غیرمربع روی مربع کش می‌آید", fix: "`BrushFromSelection` خودش مربع می‌کند؛ اگر `TipMask` را دستی ساختید، padding بدهید" },
      { error: "دور براش یک مربع کم‌رنگ دیده می‌شود", cause: "پس‌زمینه سفید خالص نیست (ink کوچک ولی صفر نیست)", fix: "Levels/Threshold قبل از ساخت، یا `Invert` و Feather؛ یا منبع `LayerAlpha` روی لایه‌ی شفاف" },
      { error: "«نوک خالی است»", cause: "همه‌ی پیکسل‌های انتخاب سفید یا شفاف‌اند (در LayerLuminance)", fix: "منبع را `LayerAlpha` یا `SelectionShape` کنید یا `Invert` بزنید" },
      { error: "روی GPU انتخاب وارونه‌ی عمودی اعمال می‌شود", cause: "ردیف‌های `BottomFirst`", fix: "`SurfaceRowOrder` درست به `Restrict` و `Create` بدهید" },
      { error: "براش جدید مهرهای روی‌هم‌افتاده و گل‌آلود می‌دهد", cause: "Spacing قبلی (۱۵٪) برای تصویر بزرگ کم است", fix: "Spacing را ۵۰ تا ۱۵۰٪ کنید (تمرین ۵)" },
    ],
    debug: [
      "ماسک را به PNG بنویسید (مثل `Figures21`) و با چشم ببینید؛ بیشتر خطاها (ردیف وارونه، مربع‌نشدن) آنجا پیداست.",
      "`SelectionMask.Bounds` را چاپ کنید؛ اگر انتخاب «خالی» است ولی روی صفحه چیزی می‌بینید، شکل بیرون بوم رفته است.",
    ],
  },
  projectManagement: {
    title: "ADR کوتاه: چرا انتخاب immutable و چرا Restrict روی تکه‌ی commit",
    points: [
      "**immutable:** Undo یعنی نگه‌داشتن مرجع؛ هزینه‌ی هر قدم = یک ماسک (۴ MB در ۲۰۴۸²). `UndoStack` با `SizeInBytes` سقف حافظه را می‌داند؛ `SelectionCommand` اندازه را درست گزارش می‌دهد (تست).",
      "**Restrict روی تکه:** تنها دو جای نیاز دارد (before و after) که قبلاً برای Undo وجود داشتند؛ موتور، فرمول commit و `PixelPatchCommand` بدون تغییر. هزینه: نیاز به خواندن before حتی وقتی ضربه کاملاً داخل انتخاب است (می‌شود با `Bounds` و c=۲۵۵ پرید؛ اندازه‌گیری نشد).",
      "حدود MaxSize (۱۰۲۴ پیش‌فرض، ۴۰۹۶ سقف) و ۰٫۰۵ پیکسل خطای بیضی انتخاب ما هستند و بر پایه‌ی منبع نیستند. بدهی: حد اندازه‌ی ورودی فایل پریست هنوز نیست (بند ۳۲ HANDOFF)، ولی از این درس به بعد نوک‌های ساخته‌شده ≤ ۴۰۹۶² (۱۶ MB) هستند.",
    ],
    example: {
      path: "commands/21-git.sh",
      lang: "bash",
      snippetOnly: true,
      code: r`
git checkout -b lesson-21-selection-brush
git add src/PaintApp.Core/Selection src/PaintApp.Core/Brushes/Tip/BrushFromSelection.cs src/PaintApp.Wpf/Panels/DefineBrushPanel.* tests tools commands
git commit -m "feat(selection): soft mask, shapes, combine, feather, clip, undo; brush from selection (no engine change)"
`,
    },
  },
  exercises: [
    {
      q: "Magic Wand را طراحی کنید: چه چیزی تولید می‌کند و چه چیزی در موتور باید عوض شود؟",
      hint: "خروجی باید به همان قالب برسد.",
      answer: "یک `SelectionMask` از flood fill (صف، مقایسه‌ی رنگ با تلورانس) روی `ReadPixels` لایه؛ لبه‌ی پله‌ای را می‌شود با `Feather(1)` نرم کرد. بعد با `SelectionState.Apply(mask, op)` همه‌چیز (ترکیب، Undo، محدودکردن، ساخت براش) کار می‌کند. در موتور چیزی عوض نمی‌شود؛ این دقیقاً مزیت قالب واحد است. **پاسخ کدی آزمایش نشده.**",
    },
    {
      q: "چرا Add را ۱−(۱−a)(۱−b) گرفتیم و max نگرفتیم؟ یک مثال عددی بزنید.",
      answer: "هر دو روی ۰/۱ اجتماع می‌دهند. روی لبه‌ی نرم، اگر دو ناحیه هر کدام نصف پیکسل را بپوشانند و مستقل باشند، احتمال پوشیده‌شدن ۱−۰٫۵·۰٫۵ = ۰٫۷۵ است؛ max فقط ۰٫۵ می‌دهد و یک شکاف در درز دو شکل می‌ماند. تست: ۱۲۸ و ۱۲۸ ← ۱۹۲. (فرض استقلال مدل ماست؛ اگر دو نیم‌پیکسل همان نیمه را بپوشانند max درست‌تر بود.)",
    },
    {
      q: "Feather کل بوم را پردازش می‌کند (۲۰۰ms برای ۲۰۴۸²). چگونه آن را به Bounds محدود می‌کنید؟",
      answer: "ناحیه‌ی کار = Bounds متورم‌شده به اندازه‌ی ۳·half (سه گذر، هر کدام half پیکسل نشت می‌دهند)، با آرایه‌ی کوچک‌تر و تکرار مرز **ماسک اصلی** نه مرز ناحیه. باید نتیجه با نسخه‌ی کامل برابر باشد (تست مقایسه‌ای). **آزمایش نشده.**",
    },
    {
      q: "چرا `SelectionClip.Restrict` یک ضربه‌ی موازی با Smudge را درست محدود نمی‌کند و راه‌حل چیست؟",
      answer: "`SmudgeEngine` پیکسل‌ها را همان لحظه روی لایه می‌نویسد؛ before و after ندارد. راه‌حل: Smudge را روی نسخه‌ی کاشی‌ها اجرا کنید و در `Finish` برای هر کاشی تغییر‌یافته `Restrict` بزنید (کاشی‌ها بایت‌های اصلی را دارند)، یا c را در حلقه‌ی deposit در m ضرب کنید.",
    },
    {
      q: "تابع `SuggestedSpacing(TipMask)` بنویسید که برای یک نوک تصویری spacing را از روی پر بودن ماسک پیشنهاد دهد.",
      hint: "نسبت پیکسل‌های با آلفای > ۱۲۸ به کل.",
      answer: "ایده: fill = نسبت پیکسل‌های پررنگ؛ اگر fill < ۰٫۳ (نقش پراکنده) spacing ≈ ۰٫۲۵، وگرنه حدود ۱٫۰ تا مهرها فقط کنار هم بنشینند. آستانه‌ها انتخابی‌اند؛ باید با چند تصویر واقعی سنجیده شوند. **آزمایش نشده.**",
      answerCode: r`
public static float SuggestedSpacing(TipMask tip)
{
    int ink = 0;
    foreach (byte a in tip.Alpha) if (a > 128) ink++;
    float fill = (float)ink / tip.Alpha.Length;
    return fill < 0.3f ? 0.25f : 1.0f;
}
`,
    },
  ],
  resources: [
    { title: "Adobe — Create brush tips from images in Photoshop (متن از خلاصه‌ی نتیجه‌ی جست‌وجو؛ خود صفحه با web_fetch باز نشد: خطا)", url: "https://helpx.adobe.com/photoshop/using/creating-modifying-brushes.html", kind: "official", verified: false },
    { title: "Microsoft Learn — FillRule Enum (System.Windows.Media): تعریف EvenOdd و Nonzero (صفحه باز و خوانده شد)", url: "https://learn.microsoft.com/en-us/dotnet/api/system.windows.media.fillrule", kind: "official", verified: true },
    { title: "MyPhotoshopBrushes — How to Create and Define Photoshop Brushes (جامعه؛ ادعای حد ۵۰۰۰ و حذف حاشیه‌ی سفید؛ فقط از خلاصه‌ی جست‌وجو)", url: "https://myphotoshopbrushes.com/tutorials/how-to-create-photoshop-brushes", kind: "community", verified: false },
    { title: "What's new in C# 14 (کلیدواژه‌ی field؛ در این نوبت دوباره باز نشد)", url: "https://learn.microsoft.com/en-us/dotnet/csharp/whats-new/csharp-14", kind: "official", verified: false },
  ],
  dotnetNotes: [],
  dotnetNoNewNote:
    "این درس ویژگی تازه‌ی .NET 10/11 را به کار نبرد. فقط `field` (C# 14) در `BrushSettings.Diameter` از درس‌های قبل استفاده می‌شود و `Apply` آن را مقدار می‌دهد؛ ادعایی درباره‌ی ویژگی جدید نمی‌کنیم.",
};
