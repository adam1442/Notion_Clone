import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson23.code";
import { tail } from "./lesson23.tail";

const r = String.raw;
/** فایل کامل و کامپایل‌شده‌ی درس (از lesson23.code.ts) با یادداشت اختیاری. */
const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson23: Lesson = {
  id: "23-vector-shapes",
  order: 23,
  title: "اشکال وکتور: مسیر، پُر کردن، خط دور و ویرایش با Undo",
  subtitle:
    "مدل وکتور ماندگار (`VectorPath`، `VectorObject`، `VectorScene` تغییرناپذیر)، تبدیل Bézier به خط شکسته با فرمول Wang، پُر کردن چندمسیره با NonZero/EvenOdd، `Stroker` (cap، join، miter limit)، `Dasher`، تست برخورد، `VectorSceneEditor` (Memento) و «Rasterize» به لایه‌ی پیکسلی. مرجع CPU تست‌شده؛ دوقلوی SDF برای GPU فقط به‌صورت متن.",
  minutes: 150,
  tags: ["vector", "bezier", "flatten", "scanline", "stroke", "cap", "join", "miter limit", "dash", "hit test", "memento", "undo", "sdf", "reference CPU"],
  problem: {
    story: [
      "تا درس ۲۲ هر چیزی که روی بوم می‌آمد «پیکسل» بود: یا ضربه‌ی براش یا نتیجه‌ی Transform. اما یک دایره، یک مستطیل گرد یا یک ستاره را طراح می‌خواهد **بعداً هم عوض کند**: شعاع را زیاد کند، رنگ خط دور را عوض کند، ضخامت را از ۲ به ۶ ببرد، بدون آن‌که لبه‌ها کم‌کم محو شوند. این یعنی باید «فرمول شکل» را نگه داریم، نه پیکسلش را.",
      "**بررسی معماری براش (پیش از درس).** دوباره از روی جدول وضعیت HANDOFF و اجرای واقعی نتیجه گرفتم: هر ده گروه نقشه‌ی موتور براش (شکل نوک، Shape Dynamics، منبع کنترل، Scattering، Transfer، Color Dynamics، Texture، Dual Brush، سایر، پریست) دست‌کم یک درس دارند و پارامترهای فهرست درخواستی همه پوشش داده شده‌اند؛ پس **Refactor لازم نیست**. شاهد این نوبت: پیش از نوشتن هر خط کد، ۵۶۷ تست قبلی را روی `course-code/lesson-22` اجرا کردم و همه سبز بودند. هنوز ❌‌ها (خارج از فهرست درخواستی): Brush Projection، Initial Direction، Stylus Wheel، Texture «کل ضربه». این بررسی از روی جدول و تست‌هاست، نه خواندن دوباره‌ی کد موتور.",
      "**هفت مشکل واقعی این درس:** (۱) منحنی را چگونه به پاره‌خط تبدیل کنیم که خطایش از حد معینی بیشتر نشود؟ (۲) چند شکل پایه (مستطیل گرد، بیضی، چندضلعی، ستاره) بدون یک کلاس جدا برای هر کدام؟ (۳) پُر کردن مسیر با سوراخ و خودبرخوردی (NonZero و EvenOdd). (۴) خط دور با ضخامت، cap، join و miter limit؛ و خط‌چین. (۵) ضخامت خط دور هنگام scale چه شود؟ (۶) انتخاب شکل با ماوس (hit-test). (۷) Undo: وکتور را چگونه ارزان نگه داریم؟",
      "**هشدار صداقت.** تمام منطق Core با **۳۵ تست جدید** (مجموع ۵۶۷ ← ۶۰۲) اجرا و سبز شد و روی کد ۱۴ جهش دستی امتحان شد (۱۴ گرفته شد؛ اسکریپت `scripts/mutate23.py` ذخیره شده است). **هیچ شیدر، هیچ GPU و هیچ ویندوز اجرا نشد.** `VectorPanel` فقط کامپایل شد و `VectorSdfGlsl` فقط یک رشته‌ی C# است که هیچ درایور GLSL نخوانده. رفتار Photoshop را از مستندات Adobe نتوانستم بخوانم (صفحه با ابزار این محیط ۴۰۳ داد)؛ همه‌ی قاعده‌های این درس «طراحی ما» هستند و فقط تعریف cap/join/fill-rule از W3C تأیید شد.",
    ],
    goals: [
      "`VectorPath` (Move/Line/Cubic/Close)، `PathBuilder` (شامل `QuadTo`)، `Flatten(transform, tolerance)` با فرمول Wang.",
      "`ShapeFactory`: مستطیل، مستطیل گرد، بیضی (چهار مکعبی با κ)، چندضلعی منتظم، ستاره، خط.",
      "`ContourFill`: پُر کردن چند contour با NonZero/EvenOdd و پوشش آنتی‌الیاس؛ خروجی `SelectionMask` (قابل استفاده به‌عنوان انتخاب).",
      "`Stroker` (Butt/Square/Round، Miter/Bevel/Round، miter limit) و `Dasher` (الگوی فرد، offset، نقطه با cap گرد).",
      "`VectorObject`/`VectorStyle`/`VectorScene` تغییرناپذیر و `VectorSceneEditor` با یک گام Undo برای هر عملیات.",
      "`VectorRenderer`: Rasterize، Render، `Commit` به لایه (یک گام Undo)، `HitTest`؛ `ShapeSdf` دوقلوی تست‌شده‌ی GPU.",
      "۳۵ تست جدید، ۱۴ جهش، دو تصویر مرجع CPU، `VectorPanel` (فقط کامپایل).",
    ],
  },
  prerequisites: [
    "درس ۲۱ (`SelectionMask`، `FillRule`، اسکن‌لاین چندضلعی با ۴ نمونه در هر ردیف) و ۲۱ب (`Affine2`)",
    "درس ۳ (`UndoStack`، `IHistoryCommand`) و ۱۷ب/۱۸ (`PixelCompositor.Over`، `PixelPatchCommand`)",
    "درس ۱۷ (`Layer`، `CpuLayerSurface`، premultiplied RGBA8) و `LayerPainter.Commit` به‌عنوان الگو",
  ],
  solutions: [
    {
      name: "راه‌حل الف: ابزار شکل مستقیم پیکسل می‌کشد (مثل براش)",
      description: "با کشیدن ماوس، دایره/مستطیل همان لحظه روی لایه‌ی فعال رسترایز می‌شود و Undo یک `PixelPatchCommand` است.",
      pros: ["هیچ مدل تازه‌ای نمی‌خواهد؛ همه‌چیز از قبل هست", "سریع‌ترین راه برای شروع"],
      cons: [
        "بعد از رها کردن ماوس نمی‌توان شعاع یا ضخامت را عوض کرد؛ فقط Undo و دوباره کشیدن",
        "scale/rotate بعدی (درس ۲۱ب) پیکسل را بازنمونه می‌کند و لبه‌ها نرم می‌شوند",
        "برای خروجی با وضوح بالاتر باید از اول دوباره کشید",
      ],
    },
    {
      name: "راه‌حل ب: مدل وکتور ماندگار + رندر CPU اسکن‌لاین؛ GPU فقط نمایش (انتخاب شد)",
      description: "شکل = مسیر + transform + سبک، همه تغییرناپذیر. رندر مرجع روی CPU (flatten ← fill/stroke ← coverage ← Over). «Rasterize» شکل را به لایه‌ی پیکسلی می‌برد.",
      pros: [
        "ویرایش بی‌اتلاف: هر بار از فرمول رسم می‌شود؛ هر وضوحی ممکن است",
        "Undo ارزان: دو مرجع به صحنه‌ی تغییرناپذیر (Memento)",
        "قابل تست دقیق (مساحت = فرمول بسته) و تکرارپذیر؛ همان قاعده‌ی دوره «CPU مرجع، GPU فقط می‌کشد»",
        "ماسک پوشش همان `SelectionMask` است: شکل مستقیم انتخاب یا نوک براش (درس ۲۱) می‌شود",
      ],
      cons: [
        "رندر CPU برای صحنه‌های بزرگ کند است (اعداد در بخش کارایی)؛ بهینه‌سازی (ماسک محدود) به درس ۲۶ سپرده شد",
        "ذخیره در `.paintdoc` هنوز نیست (بدهی ثبت‌شده)",
      ],
      chosen: true,
    },
    {
      name: "راه‌حل پ: همه‌چیز روی GPU (SDF برای هر شکل، یا stencil-then-cover برای مسیر دلخواه)",
      description: "هر شکل با یک شیدر: SDF برای مستطیل گرد/خط، یا ترسیم مسیر در استنسیل و سپس پوشاندن.",
      pros: ["بسیار سریع و مستقل از اندازه‌ی بوم", "SDF لبه‌ی آنتی‌الیاس مجانی می‌دهد"],
      cons: [
        "SDF دقیق فقط برای چند شکل ساده هست؛ مسیر دلخواه، سوراخ و خط‌چین SDF ساده ندارند",
        "stencil-then-cover آنتی‌الیاس خودکار ندارد (MSAA یا پاس اضافه) و روی این ماشین اجرا نمی‌شود",
        "برای hit-test و تست خودکار باز هم به نسخه‌ی CPU نیاز است",
      ],
    },
  ],
  decision:
    "راه‌حل ب. دلیل: ویرایش‌پذیری بی‌اتلاف و Undo ارزان فقط با مدل ماندگار ممکن است؛ و چون تنها محیط اجرای من CPU/لینوکس است، فقط رندر CPU را می‌توانم واقعاً تست کنم. SDF (راه‌حل پ) را به‌صورت یک تابع خالص تست‌شده در Core (`ShapeSdf`) و یک کپی GLSL اجرانشده آورده‌ام تا درس ۲۶ بتواند GPU را با مرجع مقایسه کند.",
  design: {
    text: [
      "**تعریف ۱: مسیر (طراحی ما).** `VectorPath` = آرایه‌ی فعل‌ها (`Move`، `Line`، `Cubic`، `Close`) + آرایه‌ی نقطه‌ها (۱، ۱، ۳، ۰ نقطه برای هر فعل). منحنی درجه‌ی ۲ هنگام ساخت به مکعبی برابر تبدیل می‌شود: C₁ = P₀ + ⅔(Q − P₀)، C₂ = P + ⅔(Q − P). پس بقیه‌ی موتور فقط سه فعل رسم می‌شناسد. مختصات محلی‌اند؛ transform جدا نگه داشته می‌شود.",
      "**تعریف ۲: Flatten.** ابتدا `Affine2` روی نقطه‌های کنترل اعمال می‌شود (منحنی Bézier نسبت به تبدیل آفین پایاست، پس نتیجه همان است که منحنی تبدیل‌شده بدهد). سپس هر مکعبی به n پاره‌خط بریده می‌شود: **n = ⌈ √( ¾ · M / tol ) ⌉**، با M = max(|P₀ − 2P₁ + P₂|، |P₁ − 2P₂ + P₃|) و tol = ۰٫۱ پیکسل. این همان فرمول Wang برای درجه‌ی ۳ است (d(d−1)/8 = ¾). بازه: n ∈ [۱، ۵۱۲] (سقف برای مختصات غول‌پیکر). اثبات تجربی: تست `Flatten_StaysWithinTolerance_ForRandomCubics` صد منحنی تصادفی (seed ثابت ۷) را با tol = ۰٫۲۵ می‌شکند و فاصله‌ی ۴۰۱ نقطه‌ی هر منحنی تا خط شکسته را می‌سنجد؛ هیچ‌کدام از حد نگذشت.",
      "**تعریف ۳: شکل‌ها.** بیضی = چهار مکعبی با فاصله‌ی کنترل κ·r، κ = ⁴⁄₃·tan(π/8) = ⁴⁄₃(√۲ − ۱) ≈ ۰٫۵۵۲۲۸۴۷۵۰. خطای شعاعی ≈ ۰٫۰۲۷٪ شعاع (تست: در r = ۱۰۰ همه‌ی رأس‌ها در [۹۹٫۹۵، ۱۰۰٫۰۵]). مستطیل گرد شعاع‌های rx و ry را جدا به نصف عرض/ارتفاع clamp می‌کند. ستاره با ۲n رأس روی دو شعاع؛ چندضلعی منتظم همان ستاره است بدون رأس‌های درونی. رأس اول بالا (−۹۰°) و زاویه‌ی مثبت ساعت‌گرد روی صفحه است (y رو به پایین). **افزودن شکل جدید = یک تابع که `VectorPath` برمی‌گرداند؛ رندر، hit-test و Undo عوض نمی‌شوند.**",
      "**تعریف ۴: پُر کردن (ContourFill).** همه‌ی contourها یک شمارش winding مشترک دارند. برای هر ردیف پیکسل ۴ خط نمونه (همان `SubScanlines` درس ۲۱)؛ روی هر خط نمونه تقاطع‌ها مرتب و دو به دو «بازه‌ی درون» می‌شوند؛ پوشش افقی دقیق است (کسر پیکسل)، پوشش عمودی ۴ سطحه. NonZero: winding ≠ ۰ ⇒ درون؛ EvenOdd: winding فرد ⇒ درون (تعریف W3C). مسیر باز برای fill خودبه‌خود بسته فرض می‌شود. نتیجه `SelectionMask` است؛ برای جلوگیری از جمع‌شدن پوشش پیکسل‌های هم‌پوشان، درون‌بودن با winding سنجیده می‌شود نه با جمع بازه‌ها.",
      "**تعریف ۵: خط دور (Stroker؛ طراحی ما، تعریف cap/join از W3C).** با نیم‌ضخامت h = w/۲: (الف) هر پاره‌خط یک مستطیل [a ± h·n، b ± h·n]؛ (ب) در هر رأس روی سمت **بیرونی** پیچ یک گوه: Bevel = مثلث (p، A، B)؛ Round = بادبزن با گام زاویه‌ی ۲·acos(۱ − ε/h)، ε = ۰٫۰۵ پیکسل؛ Miter = چهارضلعی (p، A، نوک، B) با نوک p + h(u₀+u₁)/(۱+cosφ) به شرط **نسبت miter = ۱/sin(θ/۲) = ۱/√((۱+cosφ)/۲) ≤ miterLimit** (θ زاویه‌ی بین دو پاره‌خط، φ = π − θ زاویه‌ی پیچ؛ پیش‌فرض ۴ مثل SVG) وگرنه Bevel؛ (پ) cap فقط برای مسیر باز: Square = مستطیل h × w بیرون سر، Round = نیم‌دایره. هر قطعه یک contour محدب با **جهت یکسان** است (در `Emit` جهت منفی برعکس می‌شود) و اجتماع آن‌ها با NonZero پر می‌شود؛ هم‌پوشانی فقط winding را زیاد می‌کند و هرگز حذف نمی‌کند. مساحت‌های بسته که تست می‌کنند: Butt = w·L، Square = w·(L+w)، Round = w·L + πw²/۴؛ گوشه‌ی ۹۰° با ضخامت ۶: Miter ۳۶۰، Bevel ۳۵۵٫۵، Round ≈ ۳۵۸٫۰۷.",
      "**تعریف ۶: خط‌چین.** الگوی «روشن، خاموش، …»؛ الگوی فرد دو بار پشت هم می‌آید (قاعده‌ی SVG/canvas)، پس offset بر پایه‌ی طول **دوبرابرشده** سنجیده می‌شود (تست [۵،۱۰،۵] با offset ۲۰). عدد منفی یا غیرمتناهی ⇒ الگو نادیده و خط ممتد. طول صفر + cap گرد = نقطه. حلقه‌ی بسته: خط‌چین‌ها باز می‌شوند و اولین و آخرین تکه به هم نمی‌چسبند (محدودیت شناخته‌شده).",
      "**تعریف ۷: ضخامت خط دور هنگام scale (طراحی ما).** ابتدا transform روی مسیر می‌نشیند و **بعد** در فضای پیکسل خط دور ساخته می‌شود؛ پس ضخامت scale نمی‌شود (مثل `vector-effect: non-scaling-stroke` در SVG). تست: خط به طول ۱۰ با Scale(۳) ⇒ مساحت ۳۰×۶ = ۱۸۰ نه ۳۰×۱۸. دلیل: یک ضخامت یکنواخت روی صفحه حتی با scale ناهمسان، و ساده‌تر بودن Stroker (فقط یک فضا).",
      "**ترتیب در خط‌لوله و اثر متقابل.** `Path → Flatten(Transform) → [Fill: ContourFill(rule)] و [Stroke: Dasher → Stroker → ContourFill(NonZero)] → coverage × رنگ → Over`، برای هر شیء ابتدا fill و بعد stroke، اشیا از پایین به بالا. با درس‌های قبل: (۱) **انتخاب:** `Rasterize(...).Fill` یک `SelectionMask` است؛ `Combine/Feather` و `BrushFromSelection` درس ۲۱ بی‌تغییر کار می‌کنند. (۲) **Transform (۲۱ب):** برای اشیای وکتور transform روی هندسه می‌نشیند، نه بازنمونه‌ی پیکسل، پس بی‌اتلاف است؛ فقط پس از Rasterize به لایه، همان بازنمونه‌ی پیکسلی گذشته اعمال می‌شود. (۳) **لایه و Blend (۱۸):** `Commit` فعلاً فقط Over (Normal) می‌کند؛ Blend Mode و Opacity لایه همان‌طور که قبلاً بودند در ترکیب نهایی لایه اعمال می‌شوند. (۴) **آرت‌بورد (۲۲):** کلیپ بعد از Commit و هنگام ترکیب لایه اتفاق می‌افتد؛ این درس به آن دست نمی‌زند. (۵) **Undo:** `Commit` = `PixelPatchCommand`؛ ویرایش وکتور = `SceneCommand` (دو مرجع).",
      "**تعریف ۸: Memento ارزان.** `VectorScene` و `VectorObject` و `VectorStyle` همه تغییرناپذیرند؛ `Update` یک شیء تازه با `with` می‌سازد و اشیای دیگر بین صحنه‌ی قبل و بعد **مشترک** می‌مانند. پس هر گام Undo فقط دو آرایه‌ی مرجع است (`SizeInBytes ≈ 64 + 8·تعداد`). ویرایش یکسان (`ReferenceEquals` یا برابری رکورد) گام نمی‌سازد و `Id` را ویرایش نمی‌تواند عوض کند.",
      "**تعریف ۹: hit-test (طراحی ما).** Fill: winding با پرتاب پرتو به راست روی خط‌های شکسته، با همان قاعده‌ی fill. Stroke: فاصله‌ی نقطه تا خط مرکزی (بدون خط‌چین) ≤ w/۲ + tolerance (پیش‌فرض ۲ پیکسل برای راحتی کلیک). تقریب: cap بدون‌لبه و miter مثل گرد محسوب می‌شوند. `VectorScene.HitTest` از بالا به پایین جستجو می‌کند.",
      "**تکرارپذیری و seed.** هیچ عدد تصادفی در کد تولیدی نیست؛ رندر کاملاً قطعی است (تست دو رندر یکسان). تست‌ها `Random(7)` با seed ثابت دارند. (پارامتر jitter در این درس نیست؛ اگر بعداً «jitter شکل» اضافه شود باید از `DabRandom` با seed بیاید.)",
      "**دو پیاده‌سازی: CPU یا GPU.** (۱) **CPU اسکن‌لاین (انتخاب‌شده، مرجع):** بالا. هزینه ≈ O(ردیف‌ها × لبه‌ها) و یک ماسک به اندازه‌ی کل بوم برای هر شیء. (۲) **GPU:** برای مستطیل گرد و خط گرد SDF: d = ‖max(|p|−b+r، ۰)‖ + min(max(qx، qy)، ۰) − r و پوشش = clamp(۰٫۵ − d، ۰، ۱). این فرمول در `ShapeSdf` هست و **تست می‌شود**: میانگین اختلاف با اسکن‌لاین روی مستطیل گرد ۶۴×۶۴ زیر ۰٫۰۱ و بیشینه زیر ۰٫۳ (اجرای واقعی؛ مقدار دقیق در گام تست). برای مسیر دلخواه روش استاندارد stencil-then-cover است (طرح، **اجرانشده**). دلیل انتخاب CPU: ویرایش‌پذیری، hit-test و تست خودکار به نسخه‌ی CPU نیاز دارند و فقط آن را می‌توانستم اجرا کنم.",
      "**کارایی (اندازه‌گیری‌شده؛ لینوکس، ۲ هسته، Release، میانگین ۳ اجرا پس از گرم‌کردن؛ فقط یک ماشین).** بیضی ۸۰۰×۶۰۰ با fill و خط ۸ پیکسل روی بوم ۱۰۲۴×۷۶۸: **۱۲٫۲ms**. ستاره‌ی ۱۲پر با خط گرد: **۹٫۸ms**. بیضی بزرگ خط‌چین ۴ پیکسل: **۳٫۷ms**. **ضعف:** صحنه‌ی ۵۰ مستطیل گرد کوچک: **۱۶۲٫۷ms** (حدود ۳٫۳ms برای هر شیء) چون هر شیء یک ماسک کل‌بوم می‌سازد و همه‌ی ردیف‌ها را می‌پیماید؛ راه‌حل (ماسک محدود به جعبه‌ی شیء) تمرین ۳ و درس ۲۶ است. hit-test روی ۵۰ شیء: ≈ ۰٫۱ms برای هر فراخوانی (۱۰٫۲ms برای ۱۰۰ فراخوانی).",
    ],
    diagram: r`
  VectorPanel ─► VectorSceneEditor ──► Apply(name, change) ──► SceneCommand(before, after) ─► UndoStack
                       │                    (VectorScene تغییرناپذیر؛ اشیای بدون تغییر مشترک)
                       ▼
                 VectorScene ── Objects[ VectorObject{ Path(local) , Transform(Affine2) , Style } ... ]
                       │
        ┌──────────────┴─────────────────────────────────────────────┐
        ▼                                                            ▼
  VectorRenderer.Rasterize(obj)                           VectorRenderer.HitTest(obj, p)
        │                                                   fill: winding   stroke: فاصله تا خط مرکزی
        ▼
  Path.Flatten(Transform, tol)  ── Wang: n = ceil( sqrt(0.75·M / tol) ) ──► Polyline[] (پیکسل)
        │                                   │
        ▼                                   ▼
  ContourFill(rule)                  Dasher ─► Stroker (قطعه‌ها + join + cap) ─► ContourFill(NonZero)
        │                                   │
        └──────────────► SelectionMask (0..255) ◄──────────────────────┘     (= انتخاب درس ۲۱ هم هست)
                       │
                       ▼   coverage × رنگ  →  Over (اشیا پایین → بالا؛ هر شیء: fill سپس stroke)
              Render / RenderStraight           Commit(layer) ──► PixelPatchCommand (یک گام Undo)
`,
    diagramCaption: "مدل وکتور ماندگار است و فقط در لحظه‌ی نمایش یا Rasterize به پیکسل تبدیل می‌شود. ماسک پوشش همان `SelectionMask` درس ۲۱ است.",
  },
  steps: [
    {
      title: "گام ۱: مسیر، سازنده و Flatten",
      body: [
        "`VectorPath` تغییرناپذیر است و فقط سه فعل رسم دارد. `PathBuilder` مقدار نامتناهی را رد می‌کند (`ArgumentOutOfRangeException`) و رسم پیش از `MoveTo` را هم؛ بعد از `Close` اگر دوباره خط بکشید، زیرمسیر تازه‌ای از نقطه‌ی شروع قبلی باز می‌شود (قاعده‌ی SVG/Canvas که `Flatten` هم همان را دارد).",
        "`Flatten` نقطه‌های متوالی برابر را حذف می‌کند، زیرمسیر فقط-`Move` را رد می‌کند اما زیرمسیری که پاره‌خط صفرطول دارد را نگه می‌دارد (cap گرد برایش نقطه می‌کشد). `CubicSteps` فرمول Wang است؛ سقف ۵۱۲ جلوی تخصیص عظیم با مختصات غول‌پیکر را می‌گیرد.",
        "منبع فرمول Wang را **از حافظه** نوشتم و در منبع رسمی نیافتم؛ به‌جایش تست تصادفی بالا درستی آن را تجربی نشان می‌دهد (برچسب: تأییدشده با اجرا، نه با منبع).",
      ],
      files: [f("src/PaintApp.Core/Vector/VectorPath.cs", "فایل جدید (شامل `PathBuilder` و `Polyline`).")],
    },
    {
      title: "گام ۲: شکل‌های پایه",
      body: [
        "همه‌ی شکل‌ها فقط توابعی‌اند که `VectorPath` برمی‌گردانند. اندازه‌ی غیرمثبت یا غیرمتناهی استثنا می‌دهد (بدون بررسی، `NaN` تا عمق رسترایز می‌رفت). برای بیضی κ = ۰٫۵۵۲۲۸۴۷۴۹۸؛ Pomax یادآوری می‌کند ثابت بهینه‌تر ۰٫۵۵۱۷۸۵ هست اما برای پیکسل تفاوتی ندارد.",
      ],
      files: [f("src/PaintApp.Core/Vector/ShapeFactory.cs", "فایل جدید.")],
    },
    {
      title: "گام ۳: پُر کردن چند contour",
      body: [
        "این الگوریتم همان `SelectionShapes.Polygon` است با یک تفاوت: لبه‌ی همه‌ی contourها در یک فهرست‌اند و یک winding مشترک دارند؛ برای هر ردیف فقط لبه‌هایی که ردیف را قطع می‌کنند بررسی می‌شوند. عمداً `SelectionShapes` را دست نزدم (هیچ تست قبلی عوض نشد)؛ یکی‌کردن این دو تمرین ۴ است.",
        "لبه‌ی غیرمتناهی نادیده گرفته می‌شود تا `NaN` ردیف‌ها را خراب نکند. خروجی `SelectionMask` است.",
      ],
      files: [f("src/PaintApp.Core/Vector/ContourFill.cs", "فایل جدید.")],
    },
    {
      title: "گام ۴: Stroker و Dasher",
      body: [
        "هر قطعه‌ی خط دور یک contour محدب است و در `Emit` جهتش یکسان می‌شود. سمت بیرونی پیچ از علامت cross دو جهت تعیین می‌شود (cross > ۰ ⇒ پیچ به سمت n ⇒ بیرون = −n). اگر دو پاره‌خط هم‌راستا باشند join لازم نیست؛ اگر برگشت ۱۸۰° باشد، Miter از حد می‌گذرد و Bevel می‌شود.",
        "در `Dasher` یک باگ واقعی را تست گرفت: نسخه‌ی اول با `while (phase >= cycle[index])` همان ابتدای الگوی [۰، ۱۰] را رد می‌کرد و نقطه‌ی اول گم می‌شد؛ شرط `phase > 0f &&` اضافه شد (جهش «dash phase loop reverted» حالا گرفته می‌شود). یک جهش هم در اولین اجرا زنده ماند (الگوی فرد بدون دوبرابرسازی)؛ تست [۵،۱۰،۵] با offset ۲۰ برایش نوشته شد.",
      ],
      files: [f("src/PaintApp.Core/Vector/Stroker.cs", "فایل جدید (شامل `StrokeGeometry`، `LineCap`، `LineJoin` و `Dasher`).")],
      figures: [
        {
          src: "figures/l23-stroke.png",
          alt: "چپ: سه ردیف خط شکسته با join های Miter، Bevel و Round؛ راست: سه cap و یک ستاره‌ی خط‌چین",
          caption: "چپ: همان مسیر با Miter (بالا)، Bevel (وسط) و Round (پایین)؛ خط سفید نازک خود مسیر است. راست: Butt، Square و Round و یک ستاره‌ی خط‌چین با cap و join گرد. مرجع CPU، نه عکس برنامه و نه Photoshop.",
        },
      ],
    },
    {
      title: "گام ۵: مدل و ویرایشگر با Undo",
      body: [
        "`VectorStyle` رکورد با ویژگی‌های `init` است: `style with { StrokeWidth = 4 }`. ضخامت NaN یا ≤ ۰ یعنی «بدون خط دور» (`HasStroke`). `VectorObject.IsDrawable` برای transform نامتناهی یا مسیر خالی `false` است و رندر بدون استثنا چیزی نمی‌کشد.",
        "`VectorSceneEditor.Apply` الگوی ثابت همه‌ی تغییرهاست: صحنه‌ی قبل را نگه دار، تغییر بده، اگر محتوا یکی بود گام نساز، وگرنه `SceneCommand` را push کن. برخلاف `ArtboardEditor` درس ۲۲ که ساختار درخت را capture می‌کرد، اینجا چون همه‌چیز تغییرناپذیر است Capture لازم نیست.",
      ],
      files: [
        f("src/PaintApp.Core/Vector/VectorModel.cs", "فایل جدید."),
        f("src/PaintApp.Core/Vector/VectorSceneEditor.cs", "فایل جدید (شامل `SceneCommand`)."),
      ],
    },
    {
      title: "گام ۶: رندر، Commit، hit-test و دوقلوی SDF",
      body: [
        "`Rasterize` دو ماسک می‌دهد (fill و stroke). `Render` آن‌ها را با `PixelCompositor.Over` روی هم می‌ریزد (premultiplied float). `Commit` همان `LayerPainter.Commit` است برای شکل: همان وضعیت‌های `StrokeCommitStatus` (قفل، مخفی، بدون لایه، بدون تغییر) و یک `PixelPatchCommand`. اگر اشیا را پس از Rasterize نگه دارید و دوباره Rasterize کنید، دو بار نقاشی می‌شوند؛ تصمیم با فراخواننده است.",
        "`ShapeSdf` و `VectorSdfGlsl` دو کپی یک فرمول‌اند. فقط کپی C# تست شد؛ رشته‌ی GLSL به هیچ درایوری نرسیده و مثل هر شیدر این دوره **اجرانشده** است.",
      ],
      files: [
        f("src/PaintApp.Core/Vector/VectorRenderer.cs", "فایل جدید."),
        f("src/PaintApp.Core/Vector/ShapeSdf.cs", "فایل جدید؛ دوقلوی تست‌شده‌ی GLSL."),
        f("src/PaintApp.Rendering/VectorSdfGlsl.cs", "فایل جدید؛ GLSL اجرانشده."),
      ],
      figures: [
        {
          src: "figures/l23-shapes.png",
          alt: "چپ: پنج شکل با چندضلعی‌سازی درشت (۶ پیکسل)؛ راست: همان‌ها با tolerance ۰٫۱",
          caption: "چپ: tolerance = ۶ پیکسل؛ بیضی هشت‌ضلعی‌وار و مستطیل گرد با گوشه‌های تخت دیده می‌شود. راست: tolerance پیش‌فرض ۰٫۱ پیکسل؛ هر پنج شکل نرم‌اند. مرجع CPU، نه عکس برنامه و نه Photoshop.",
        },
      ],
      callouts: [
        { kind: "unverified", title: "GLSL و GPU", text: "`VectorSdfGlsl` فقط یک رشته‌ی C# است. هیچ شیدر، `glReadPixels` یا جهت محور y روی GPU بررسی نشد. جهت محور y در `Vertex` به ترتیب ردیف هدف رندر بستگی دارد (درس ۳)." },
      ],
    },
    {
      title: "گام ۷: `VectorPanel` (فقط کامپایل‌شده)",
      body: [
        "پنل مثل بقیه چیزی را مالک نیست: `Editor` و `CanvasSize` از بیرون می‌آیند و هر دکمه یک متد ویرایشگر را صدا می‌زند. رنگ‌ها به شکل `#RRGGBB` یا `#RRGGBBAA`؛ ورودی نامعتبر پیام می‌دهد و چیزی تغییر نمی‌کند. ابزار کشیدن روی بوم (ماوس، دستگیره) **نوشته نشد**.",
        "سیم‌کشی به `MainWindow` فقط به‌صورت متن آمده و نه کامپایل شده نه اجرا.",
      ],
      files: [
        f("src/PaintApp.Wpf/Panels/VectorPanel.xaml", "فایل جدید."),
        f("src/PaintApp.Wpf/Panels/VectorPanel.xaml.cs", "فایل جدید."),
        {
          path: "commands/23-wiring.txt",
          lang: "text",
          snippetOnly: true,
          note: "سیم‌کشی پیشنهادی. اجرا و کامپایل نشده.",
          code: r`
MainWindow: پس از ساخت/باز کردن DocumentSession:
  var sceneEditor = new VectorSceneEditor(session.History);
  vectorPanel.Editor = sceneEditor;
  vectorPanel.CanvasSize = session.Document.Size;
  vectorPanel.RasterizeRequested += () =>
  {
      StrokeCommit c = VectorRenderer.Commit(activeLayer, sceneEditor.Scene);   // activeLayer: Layer روی CPU
      if (c.Command is not null) session.History.Push(c.Command);
      // سپس (تصمیم محصول) اشیا را پاک کنید تا دوباره Rasterize نشوند: sceneEditor.Remove(id) برای هرکدام
  };
نمایش روی بوم: VectorRenderer.RenderStraight(sceneEditor.Scene, w, h) را روی یک بافت overlay بارگذاری کنید (GPU: اجرا نشده).
`,
        },
      ],
    },
    {
      title: "گام ۸: تست، جهش و تصویر",
      body: [
        "۳۵ تست جدید: فرمول‌های بسته (مساحت مستطیل، بیضی πab، مستطیل گرد wh − (۴−π)r²، شش‌ضلعی، ستاره n·R·r·sin(π/n))، خط دور (cap/join/miter limit/بسته/صفر‌طول/غیرمقیاس‌پذیر)، خط‌چین، hit-test، صحنه و Undo، رندر و Over، Commit، و سازگاری با SDF.",
        "اجرای واقعی SDF در برابر اسکن‌لاین (مستطیل گرد ۶۴×۶۴، شعاع ۱۰): تست با آستانه‌های «میانگین اختلاف < ۰٫۰۱، بیشینه < ۰٫۳» سبز شد؛ مقدار دقیق چاپ نشد، فقط آستانه‌ها تأیید شدند. شکل ظاهری پوشش با SDF همان rampی ۱ پیکسلی است؛ نیم‌پیکسل خطا روی لبه‌های مورب طبیعی است.",
        "جهش‌های دستی (اسکریپت `scripts/mutate23.py`) هر کدام یک خط از کد Core را خراب می‌کنند و باید دست‌کم یک تست را بشکنند؛ نتیجه در بخش «تست» آمده است.",
      ],
      files: [
        f("tests/PaintApp.Core.Tests/VectorTests.cs", "فایل جدید؛ ۳۵ تست."),
        f("tools/PaintApp.Preview/Figures23.cs", "فایل جدید؛ دو تصویر مرجع."),
      ],
    },
  ],
  ...tail,
};
