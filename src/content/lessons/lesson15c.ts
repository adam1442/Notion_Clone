import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson15c.code";

const r = String.raw;
/** فایل کامل و کامپایل‌شده‌ی درس (از lesson15c.code.ts) با یادداشت اختیاری. */
const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson15c: Lesson = {
  id: "15c-wet-edges-build-up",
  order: 15.2,
  title: "۱۵پ — Wet Edges، Build-up، Noise، Brush Pose و Protect Texture",
  subtitle: "پنج پارامتر «سایر» روی نقطه‌های الحاق درس ۱۵ب؛ فرمول، ترتیب اعمال، CPU و GPU، پنل UI و تصاویر قبل/بعد (Blend Mode به درس لایه‌ها موکول شد)",
  minutes: 150,
  tags: ["wet edges", "build-up", "airbrush", "noise", "brush pose", "protect texture", "summed-area table", "GLSL", "DispatcherTimer"],
  problem: {
    story: [
      "در Photoshop زیر گروه «Other» پنل Brush Settings چند گزینه‌ی «روشن/خاموش» هست: Noise، Wet Edges، Build-up (Airbrush)، Smoothing، Protect Texture، و در بخش جدا Brush Pose. Smoothing را در درس ۱۵ ساختیم. اینجا بقیه را می‌سازیم، هرکدام روی نقطه‌ی الحاق مناسب خودش (درس ۱۵ب).",
      "رفتار Photoshop را از **منابع دست‌دوم** می‌دانیم، نه از صفحه‌ی Adobe (صفحه‌ی helpx با ابزار این محیط باز نشد): Noise «تصادفی بودن بیشتر به نوک‌های جداگانه می‌دهد و روی نوک‌های نرم مؤثرتر است»؛ Wet Edges «رنگ را کنار لبه‌ی ضربه انباشته می‌کند و وسط را شفاف‌تر می‌گذارد (اثر آبرنگ)»؛ Build-up «با دکمه‌ی Airbrush نوار گزینه‌ها یکی است و رنگ را تدریجی انباشته می‌کند»؛ Protect Texture «یک الگو و مقیاس را برای همه‌ی پریست‌هایی که تکسچر دارند نگه می‌دارد»؛ Brush Pose شامل Tilt X/Y، Rotation، Pressure و گزینه‌های Override است. **همه‌ی فرمول‌های این درس «طراحی ما» هستند**؛ فرمول داخلی Photoshop عمومی نیست.",
      "Blend Mode (حالت ترکیب ضربه با لایه) در این درس **نیست**: ترکیب غیرجداشدنی (Overlay، Soft Light و …) به خواندن رنگ بوم در حین رسم و به لایه‌ها نیاز دارد (درس ۱۷ و ۱۸). این تصمیم عمداً در جدول وضعیت ثبت شده است.",
    ],
    goals: [
      "Noise: فیلد `NoiseSeed` در `Dab`، `NoiseMath` (CPU) و کپی GLSL.",
      "Wet Edges: `IStrokeAlphaFilter` با میانگین پنجره‌ای (جدول مجموع‌های جزئی) و کپی GLSL در شیدر کامیت و پیش‌نمایش.",
      "Build-up: `IHeldDabSource` و تغذیه‌ی `Tick` از `DispatcherTimer`.",
      "Brush Pose: `IInputFilter` برای override فشار، tilt و چرخش.",
      "Protect Texture: `BrushSelector` که الگو و مقیاس را هنگام عوض کردن براش نگه می‌دارد.",
      "۱۹ تست، ۴ تصویر قبل/بعد، `FinishPanel`.",
    ],
  },
  prerequisites: ["درس ۱۵ب (سه نقطه‌ی الحاق)", "درس ۱۳ (Texture) و ۱۴ (هش `DualMath.Hash` که Noise هم استفاده می‌کند)", "درس ۱۲ (سقف Opacity که پیش از Wet Edges اعمال می‌شود)"],
  solutions: [
    {
      name: "راه‌حل الف (Wet Edges): منحنی روی خود آلفای هر پیکسل (بدون همسایگی)",
      description: "`α' = lerp(α, bump(α), w)`؛ فقط از مقدار همان پیکسل استفاده می‌کند.",
      pros: ["ساده، یک خط GLSL، بدون خواندن همسایه"],
      cons: ["برای براش سخت (آلفا ۰ یا ۱) کاری نمی‌کند: لبه فقط ۱ پیکسل است", "«لبه» را با «آلفای متوسط» اشتباه می‌گیرد: ضربه‌ی کم‌فلو هم لبه به نظر می‌رسد"],
    },
    {
      name: "راه‌حل ب (Wet Edges): میانگین آلفا در پنجره‌ی (2r+1)² و مقیاس‌کردن درون ضربه",
      description: "`ρ = میانگین پنجره`؛ `scale = 1 − w·0.65·smoothstep(0.5, 1, ρ)`. در لبه‌ی مستقیم ρ=۰٫۵ (مقیاس ۱)، عمیق‌تر از r پیکسل داخل ρ=۱ (کمترین مقیاس).",
      pros: ["با هر براش (سخت یا نرم) کار می‌کند", "پهنای حاشیه = r پیکسل (قابل فهم برای کاربر)", "CPU با SAT در O(N) مستقل از r؛ GPU با حلقه‌ی r² فقط روی پیکسل‌های دارای رنگ"],
      cons: ["GPU: تا ۲۸۹ خواندن بافت برای هر پیکسل رنگی (r=۸)؛ نسخه‌ی جداپذیر دو‌پاسه سریع‌تر است (ثبت‌شده برای درس ۲۶)", "کپی GLSL باید دستی با C# هماهنگ بماند"],
      chosen: true,
    },
    {
      name: "راه‌حل پ (Wet Edges): فاصله‌ی دقیق تا لبه (distance transform) و پروفایل دلخواه",
      description: "برای هر پیکسل فاصله‌ی دقیق تا بیرون ضربه حساب شود؛ پروفایل چگالی تابعی از فاصله.",
      pros: ["دقیق‌ترین و قابل‌تنظیم‌ترین شکل لبه"],
      cons: ["نیاز به یک پاس چندمرحله‌ای/jump flooding در GPU", "برای یک درس آموزشی بیش‌ازحد؛ فایده‌ی بصری در r کوچک اندک"],
    },
  ],
  decision:
    "راه‌حل ب برای Wet Edges. برای بقیه نیز دو روش سنجیده شد. **Noise**: (الف) بافت نویز از پیش ساخته (حافظه‌ی GPU، کاشی‌بندی دیده می‌شود) در برابر (ب) هش عددی روی مختصات پیکسل و seed هر dab — ب انتخاب شد: همان تابع `DualMath.Hash` در C# و GLSL، بدون حافظه، و تست قطعی. **Build-up**: (الف) تایمر مستقل از ضربه که dab می‌سازد، در برابر (ب) `Tick` روی `StrokeSession` با زمان ورودی — ب: قطعی، تست‌پذیر، بدون رقابت بین نخ‌ها. **Brush Pose**: (الف) تغییر `DabContext` در مرحله‌ها در برابر (ب) فیلتر ورودی پیش از همه‌چیز — ب (درس ۱۵ب).",
  design: {
    text: [
      "**ترتیب کلی** (به‌روز شده): `IInputFilter` (Pose، Order=۵۰ فقط مستندسازی) ← stabilizer ← interpolator ← مراحل Order: ۱۰۰ نوک، ۲۰۰ Shape، ۳۰۰ Scatter، ۴۰۰ Transfer، ۵۰۰ رنگ، ۶۰۰ Texture، **۶۵۰ Noise**، ۷۰۰ Dual، ۸۰۰ Wet Edges (بدون اثر روی dab)، ۹۰۰ Build-up (بدون اثر روی dab) ← symmetry ← رسم ← سقف Opacity ← **Wet Edges** ← Opacity براش. پیکسل‌به‌پیکسل: `a = پوشش·Flow·آلفای رنگ ← Texture ← Dual ← Noise`.",
      "**Noise (طراحی ما)**: `a' = clamp(a + A·(2u−1)·4a(1−a), 0, 1)` با `A ∈ [0,1]` و `u = Hash(seedِ dab, x, y) ∈ [0,1)`. وزن `4a(1−a)` در `a=۰` و `a=۱` صفر است و در `a=۰٫۵` برابر ۱: **فقط پیکسل‌های نیمه‌پوشیده (لبه‌ی نرم) دانه می‌گیرند**، پیکسل کاملاً پر یا خالی دست‌نخورده می‌ماند و نویز هرگز رنگی جایی که رنگ نبود نمی‌گذارد (تست). بیشترین تغییر `±A`. هر dab seed خودش را دارد (`context.Rand`)، پس دانه‌ها با dabها فرق دارند؛ با spacing خیلی کم میانگین‌گیری می‌شوند و دانه کم‌رنگ می‌شود (برخلاف Texture که به بوم چسبیده است).",
      "**Wet Edges (طراحی ما)**: ρ میانگین آلفای **مؤثر** (پس از سقف Opacity) در پنجره‌ی مربعی `(2r+1)²`؛ بیرون بوم = ۰. `scale = 1 − w·0.65·smoothstep(0.5, 1, ρ)` با `w ∈ [0,1]` و `r ∈ {1…8}`. آلفا و رنگ پیش‌ضرب‌شده هر دو در `scale` ضرب می‌شوند. نتایج ریاضی: روی لبه‌ی مستقیم ρ=۰٫۵ پس scale=۱ (حاشیه سالم)؛ عمق ≥ r پس ρ=۱ و scale=`1−0.65w`؛ رنگ کم‌فلو (ρ<۰٫۵ در همه‌جا) **دست‌نخورده** می‌ماند (تست)؛ هیچ‌وقت آلفا زیاد نمی‌شود (تست). محاسبه‌ی میانگین با جدول مجموع‌های جزئی (SAT): `O(W·H)` مستقل از r.",
      "**Build-up (طراحی ما)**: در ایستادن قلم، بعد از `Delay` ثانیه، نرخ `Rate` dab بر ثانیه. اثر تجمعی روی یک پیکسل با پوشش ۱: پس از n dab با Flow f آلفا `1 − (1−f)ⁿ` است (تست با `AlphaMath.Accumulate`). اگر Flow=۱ اولین dab اشباع است و Build-up چیزی اضافه نمی‌کند. در Photoshop دکمه‌ی Airbrush همین گزینه است؛ **الگوریتم زمان‌بندی آن مستند عمومی ندارد** و مال ما طراحی خودمان است.",
      "**Brush Pose (طراحی ما)**: برای هر کانال (فشار، tilt، چرخش) یک `Override` و یک مقدار. Tilt ما یک عدد ۰..۱ است (Photoshop Tilt X و Y جدا با بازه‌ی −۱۰۰..۱۰۰ دارد؛ از منابع دست‌دوم). چرخش درجه‌ی ساعتگرد روی صفحه، به رادیان تبدیل می‌شود و دور ۳۶۰ می‌پیچد.",
      "**Protect Texture**: `BrushSelector.Select(preset)` اگر `ProtectTexture` روشن باشد و تکسچر براش جدید فعال باشد، `Preset`، `Pattern` و `Scale` را از براش فعلی می‌گیرد و بقیه‌ی تنظیمات تکسچر (Depth، Mode، Brightness…) را از براش جدید نگه می‌دارد. براش جدید بدون تکسچر، تکسچر نمی‌گیرد. نکته‌ی پیاده‌سازی: setter `Preset` الگو را بازتولید می‌کند، پس ابتدا `Preset` و **بعد** `Pattern` تنظیم می‌شود. Photoshop قفل‌های جدا برای هر پنل هم دارد؛ ما پیاده نکردیم.",
      "**اثر متقابل**: Wet Edges پس از سقف Opacity اجرا می‌شود (همسایه‌ها هم با سقف حساب می‌شوند)؛ Noise قبل از انباشت در بافر ضربه است، پس Flow کم دانه‌ها را میانگین می‌گیرد؛ Pose قبل از stabilizer است، پس با Smoothing هم فشار ثابت می‌ماند؛ Symmetry کپی‌های Build-up را هم می‌سازد.",
      "**کارایی**: Noise یک هش به‌ازای پیکسل dab (چند ALU)؛ Wet Edges CPU `O(W·H)` با آرایه‌ی `double` به اندازه‌ی `(W+1)(H+1)` (اندازه‌گیری نشد)؛ Wet Edges GPU: `(2r+1)²` خواندن بافت فقط برای پیکسل‌های دارای رنگ؛ `With<T>` کش‌شده است؛ `Tick` بدون تخصیص مگر ساخت dab.",
    ],
    diagram: r`
 Pose --(IInputFilter)--> Stabilizer --> Interpolator --> stages 100..700 (Noise = 650 sets Dab.NoiseSeed) --> Symmetry --> Dab[]
                                              ^
 Tick(dt) --(IHeldDabSource: Build-up)--------+   (idle > Delay -> EmitHeld at Rate)

 pixel of one dab :  a = coverage * flow * alpha  -> texture -> dual -> NOISE: a' = a + A*(2u-1)*4a(1-a)
 stroke buffer    :  premultiplied "over" accumulation  -> opacity ceiling
 whole stroke     :  rho = mean alpha in (2r+1)^2 window ;  scale = 1 - w*0.65*smoothstep(0.5,1,rho)   (WET EDGES)
 commit           :  * brush Opacity  -> canvas
`,
    diagramCaption: "هر پارامتر به نقطه‌ی الحاق خودش وصل است؛ ریاضی پیکسلی در Core و کپی GLSL.",
  },
  steps: [
    {
      title: "گام ۱ — فیلد NoiseSeed در Dab و DabDraft",
      body: [
        "الگوی ثابت پارامترهای پیکسلی: فقط یک فیلد انتهایی اختیاری. `NoiseSeed` (۰..۱، مضرب `۲⁻²⁴`؛ منفی = بدون نویز) در `Dab` و `DabDraft` اضافه شد؛ همه‌ی ساخت‌های قبلی بدون تغییر کامپایل می‌شوند.",
      ],
      files: [f("src/PaintApp.Core/Brushes/Dab.cs", "تغییر: `NoiseSeed`"), f("src/PaintApp.Core/Brushes/Engine/DabDraft.cs", "تغییر: `NoiseSeed` و `ToDab`")],
    },
    {
      title: "گام ۲ — Noise: ریاضی و پارامتر",
      body: ["`NoiseMath` تابع خالص است (هش، seed، اغتشاش). `NoiseBrush` فقط seed را به هر dab می‌دهد و اگر `Amount=0` چیزی نمی‌نویسد."],
      files: [f("src/PaintApp.Core/Brushes/Patterns/NoiseMath.cs", "جدید"), f("src/PaintApp.Core/Brushes/Dynamics/NoiseBrush.cs", "جدید")],
      figures: [{ src: "figures/l15b-noise.png", alt: "نوک‌های نرم بدون نویز و با نویز", caption: "چپ: بدون Noise. راست: Amount=۱. دانه فقط روی لبه‌ی نرم؛ مرکز پر دست‌نخورده. (مرجع CPU، نه Photoshop)" }],
    },
    {
      title: "گام ۳ — Wet Edges",
      body: [
        "`WetEdgesMath.Neighborhood` میانگین پنجره‌ای را با SAT می‌سازد؛ `Scale` فرمول بالا را اعمال می‌کند. `WetEdges` همان `IStrokeAlphaFilter` است. بدون اثر روی dab (`Apply` خالی).",
      ],
      files: [f("src/PaintApp.Core/Brushes/Finish/WetEdges.cs", "جدید: ریاضی + پارامتر")],
      figures: [{ src: "figures/l15b-wet-edges.png", alt: "ضربه‌ی نرم بدون و با Wet Edges", caption: "چپ: ضربه‌ی عادی. راست: Wet Edges با Strength=۱ و r=۵؛ حاشیه پررنگ‌تر و وسط شفاف‌تر (مرجع CPU)." }],
    },
    {
      title: "گام ۴ — Build-up و Brush Pose",
      body: ["هر دو فقط یک رابط پیاده می‌کنند و `Apply` خالی دارند. بدون هیچ تغییری در `StrokeSession` که در ۱۵ب نوشته شد."],
      files: [f("src/PaintApp.Core/Brushes/Dynamics/BuildUp.cs", "جدید"), f("src/PaintApp.Core/Brushes/Dynamics/BrushPose.cs", "جدید")],
      figures: [
        { src: "figures/l15b-buildup.png", alt: "ضربه‌ی کم‌فلو با و بدون Build-up", caption: "قلم ۱٫۵ ثانیه در انتهای ضربه می‌ایستد. چپ: فقط خط کم‌رنگ. راست: Build-up (۲۰ dab بر ثانیه) لکه‌ی تیره می‌سازد." },
        { src: "figures/l15b-pose.png", alt: "فشار متغیر و فشار ثابت با Pose", caption: "چپ: ضخامت از فشار (۰٫۱ تا ۱). راست: Override Pressure=۰٫۵ ضخامت ثابت می‌دهد." },
      ],
    },
    {
      title: "گام ۵ — Protect Texture با BrushSelector",
      body: ["`BrushSelector` وضعیت «براش فعلی» و سوئیچ Protect را نگه می‌دارد. پریست ورودی هرگز تغییر نمی‌کند (کلون می‌شود). درس ۱۶ از همین کلاس برای اعمال پریست استفاده می‌کند."],
      files: [f("src/PaintApp.Core/Brushes/BrushSelector.cs", "جدید")],
    },
    {
      title: "گام ۶ — مرجع CPU: Noise در رسترایز",
      body: ["`CpuStrokeRaster.Draw` پس از Dual و پیش از انباشت، `NoiseMath.Perturb` را اعمال می‌کند (سقف آلفا و ترتیب همان‌طور که در دیاگرام است)."],
      files: [f("src/PaintApp.Core/Preview/CpuStrokeRaster.cs", "تغییر نسبت به ۱۵ب: بلوک Noise")],
    },
    {
      title: "گام ۷ — GPU: Noise در شیدر dab و Wet Edges در کامیت و پیش‌نمایش",
      body: [
        "`BrushRenderer`: `NoiseSeed` در `aExtra.z` (دو float آزاد همان instance؛ stride تغییر نکرد)، uniform `uNoise` و همان `dualHash`. `WetEdgesGlsl` یک متن GLSL مشترک است که با `Replace` در شیدر کامیت (`StrokePainter`) و پیش‌نمایش (`CanvasRenderer`) گذاشته می‌شود، تا دو نسخه از هم دور نشوند.",
        "پارامترهای sampler در تابع GLSL به‌صورت آرگومان داده شده‌اند تا هر دو شیدر (با نام‌های `uBuffer` و `uOverlay`) از یک تابع استفاده کنند.",
      ],
      files: [
        f("src/PaintApp.Rendering/WetEdgesGlsl.cs", "جدید"),
        f("src/PaintApp.Rendering/BrushRenderer.cs", "تغییر: Noise"),
        f("src/PaintApp.Rendering/StrokePainter.cs", "تغییر: Wet Edges در کامیت و `StrokePreview`"),
        f("src/PaintApp.Rendering/CanvasRenderer.cs", "تغییر: Wet Edges در پیش‌نمایش"),
      ],
      callouts: [
        { kind: "unverified", title: "شیدرها اجرا نشده‌اند", text: "کد C# این فایل‌ها با `-warnaserror` کامپایل شد، ولی **هیچ‌کدام از شیدرهای این گام روی GPU/ویندوز اجرا نشده‌اند**. موارد مشکوک: رفتار `texelFetch` با sampler پاس‌داده‌شده به تابع، جهت y در `floor(uv * size)`، و هم‌ترازی دقیق CPU/GPU لبه (مقایسه‌ی عددی CPU/GPU انجام نشده)." },
      ],
    },
    {
      title: "گام ۸ — UI: تایمر Build-up و پنل Finish",
      body: [
        "`MainWindow` یک `DispatcherTimer` (۱۶ میلی‌ثانیه) دارد که با شروع ضربه روشن و با پایان ضربه خاموش می‌شود و زمان سپری‌شده را به `Tick` می‌دهد. طبق مستندات Microsoft، `DispatcherTimer` در صف Dispatcher اجرا می‌شود و تضمین دقت ندارد (ممکن است دیرتر اجرا شود)؛ به همین دلیل `Tick` عدد زمان واقعی می‌گیرد، نه «۱۶ms ثابت».",
        "`FinishPanel` روی `FinishViewModel` bind می‌شود. **این پنل در XAML پنجره میزبانی نشده**؛ فراخوانی `Bind(brush, selector)` و گذاشتن پنل در چیدمان باقی مانده است.",
      ],
      files: [
        f("src/PaintApp.Wpf/MainWindow.xaml.cs", "تغییر: `_hold` و `OnHoldTick`"),
        f("src/PaintApp.Wpf/Panels/FinishViewModel.cs", "جدید"),
        f("src/PaintApp.Wpf/Panels/FinishPanel.xaml", "جدید"),
        f("src/PaintApp.Wpf/Panels/FinishPanel.xaml.cs", "جدید"),
      ],
    },
    {
      title: "گام ۹ — ابزار تصویر و تست‌ها",
      body: ["`Figure` فیلد `HoldSeconds` گرفت تا Build-up در تصویر دیده شود. ۱۹ تست جدید: ۷ Wet Edges، ۴ Noise، ۲ Build-up، ۳ Pose، ۳ Protect."],
      files: [
        f("tools/PaintApp.Preview/Program.cs", "تغییر: `HoldSeconds`"),
        f("tools/PaintApp.Preview/Figures15b.cs", "جدید: ۴ تصویر"),
        f("tests/PaintApp.Core.Tests/BrushFinishTests.cs", "جدید"),
      ],
    },
  ],
  changes: [
    "جدید در Core: `NoiseMath`، `NoiseBrush`، `WetEdges` (+`WetEdgesMath`)، `BuildUp`، `BrushPose`، `BrushSelector`؛ `Dab`/`DabDraft` یک فیلد انتهایی اختیاری گرفتند.",
    "رندرر: Noise در `BrushRenderer`؛ Wet Edges در `StrokePainter` و `CanvasRenderer` با متن GLSL مشترک.",
    "UI: تایمر در `MainWindow`، `FinishPanel` + `FinishViewModel`.",
    "بدون تغییر: `DabPipeline`، `StrokeInterpolator` (نسبت به ۱۵ب)، همه‌ی پارامترهای قبلی.",
    "تست: ۲۱۲ → ۲۳۱.",
  ],
  testing: {
    manual: [
      "(ویندوز، آزمایش نشده) Wet Edges را با براش نرم و Flow=۱ روشن کنید: حاشیه پررنگ‌تر و وسط شفاف‌تر؛ پیش‌نمایش حین کشیدن و بعد از کامیت باید یکی باشد.",
      "(آزمایش نشده) Build-up با Flow=۱۰٪: قلم را ثابت نگه دارید؛ باید لکه تدریجاً پررنگ شود و با حرکت دوباره متوقف شود.",
      "(آزمایش نشده) Noise=۱ با Spacing=۸۰٪: دانه روی لبه‌ی هر dab؛ با Spacing=۵٪ دانه کم‌رنگ می‌شود.",
      "(آزمایش نشده) Protect Texture: دو پریست با تکسچر متفاوت؛ با Protect روشن، الگو و مقیاس تغییر نکند.",
    ],
    automated: [
      "`BrushFinishTests` (۱۹ تست): SAT برابر محاسبه‌ی مستقیم (با لبه‌های بوم)، Strength=۰ هویت، لبه سالم/وسط نازک با عدد دقیق، کم‌فلو دست‌نخورده، آلفا هیچ‌گاه زیاد نمی‌شود، یکنوایی `Scale`؛ نویز: پیکسل خالی/پر بدون تغییر، حد ±Amount، هش یکنواخت (میانگین ≈۰٫۵)، seed متفاوت برای هر dab، نویز رنگ جایی که رنگ نبود نمی‌گذارد، تکرارپذیری؛ Build-up برابر `Accumulate(0.2, 11)`؛ Pose؛ Protect.",
      "مجموع: ۲۳۱ تست اجراشده، همه موفق (عدد از `verification.json`).",
    ],
    commonErrors: [
      { error: "Wet Edges روی براش سخت اثری ندارد", cause: "ضربه‌ی تک‌dab با Flow پایین یا شعاع بزرگ‌تر از ضربه: ρ هرگز به ۱ نمی‌رسد.", fix: "r را کوچک‌تر کنید یا ضربه را پهن‌تر؛ برای کم‌فلو اثرگذاری عمداً صفر است (تست)." },
      { error: "بافت الگو پس از Protect Texture عوض می‌شود", cause: "`Pattern` پیش از `Preset` تنظیم شد؛ setter Preset الگو را بازتولید می‌کند.", fix: "ابتدا `Preset` بعد `Pattern` (در `BrushSelector` همین است)." },
      { error: "Build-up در Flow=۱ اثری نمی‌گذارد", cause: "آلفا همان dab اول اشباع شده.", fix: "Flow را کم کنید." },
      { error: "پیش‌نمایش و کامیت Wet Edges فرق دارند", cause: "دو شیدر با دو متن متفاوت.", fix: "هر دو از `WetEdgesGlsl.Source` می‌آیند؛ هر تغییر باید یکجا و همراه فرمول C# باشد." },
    ],
    debug: [
      "برای دیدن فقط Wet Edges: `raster.FinalAlpha()` را به تصویر خاکستری تبدیل کنید و با آلفای مؤثر مقایسه کنید.",
      "برای اشکال‌یابی Noise: Spacing=۲ و Hardness=۰ تا هر dab جدا دیده شود.",
    ],
  },
  projectManagement: {
    title: "بستن «سایر پارامترها» و بدهی باقی‌مانده",
    points: [
      "**تصمیم**: Blend Mode به درس ۱۸ منتقل شد (نیاز به خواندن بوم / لایه). در جدول وضعیت ❌ با دلیل نوشته شده.",
      "**ADR-0014**: «ریاضی پیکسلی در Core و کپی GLSL از یک متن مشترک (برای Wet Edges)». بدهی: Noise و Texture هنوز متن GLSL دستی دارند.",
      "**بدهی**: مقایسه‌ی عددی CPU/GPU؛ Wet Edges جداپذیر؛ `FinishPanel` میزبانی نشده؛ قفل‌های هر پنل (Photoshop) ندارد.",
    ],
    example: {
      path: "commands/15c-git.sh",
      lang: "bash",
      snippetOnly: true,
      code: r`
git switch -c feature/15c-other-params
git add -A && git commit -m "feat(core): NoiseSeed, NoiseBrush"
git add -A && git commit -m "feat(core): WetEdges (SAT), BuildUp, BrushPose, BrushSelector"
git add -A && git commit -m "feat(render): noise + wet edges shaders"
node scripts/course.mjs figures 15.2
git tag lesson-15c
`,
    },
  },
  exercises: [
    {
      q: "با Flow=۰٫۲ و پوشش کامل، پس از ۱۱ dab (۱ + ۱۰ نگه‌داشته) آلفا چند است؟",
      answer: "`1 − 0.8¹¹ ≈ 0.9141` (تست `BuildUp_StillPointer_…` همین را می‌سنجد).",
    },
    {
      q: "چرا در Wet Edges پیکسل بیرون بوم صفر حساب می‌شود و نه «تکرار لبه»؟",
      answer: "رنگ بیرون بوم وجود ندارد. با صفر، ضربه‌ای که به لبه‌ی بوم می‌رسد در همان لبه مثل یک لبه‌ی واقعی حاشیه‌ی پررنگ می‌گیرد؛ با «تکرار لبه» حاشیه‌ی بوم نمی‌گیرد و ضربه از بوم بیرون‌زده به نظر می‌رسد. هر دو قابل‌دفاع‌اند؛ رفتار Photoshop بررسی نشد و این انتخاب ماست.",
    },
    {
      q: "Wet Edges جداپذیر دو‌پاسه چه تفاوتی در ρ ایجاد می‌کند؟ (کدنویسی لازم نیست)",
      hint: "میانگین مربعی جداپذیر است.",
      answer: "هیچ؛ میانگین پنجره‌ی مربعی دقیقاً برابر دو میانگین یک‌بعدی پشت‌سرهم است. فقط ۲(2r+1) خواندن به‌جای (2r+1)² و نیاز به بافت میانی. (آزمایش نشده)",
    },
    {
      q: "چگونه «Noise ثابت روی بوم» (مثل Texture) می‌سازید؟",
      answer: "seed را از `Dab` برندارید و در شیدر/CPU یک seed ثابت برای کل ضربه بگذارید (یا از `NoiseSeed=0` برای همه‌ی dabها). آن‌گاه dabهای هم‌پوشان یک دانه‌ی یکسان می‌بینند. (آزمایش نشده)",
    },
  ],
  resources: [
    { title: "Photoshop Brush panel options (dummies.com؛ بازنشر توضیح Wet Edges/Noise/Build-up/Protect Texture/Brush Pose)", url: "https://www.dummies.com/article/technology/software/adobe-products/photoshop/photoshop-ccs-brush-panel-options-164327/", kind: "community", verified: false },
    { title: "راهنمای مبتدی پنل براش Photoshop (کتابخانه‌ی Curry؛ متن بازنشرشده‌ی Adobe: Tilt X/Y، Rotation، Pressure، Override)", url: "https://www.currypubliclibrary.org/wp-content/uploads/2023/04/PS-4-BRUSH_PANELS.pdf", kind: "community", verified: false },
    { title: "Adobe Photoshop — Brush options (helpx؛ با ابزار این محیط باز نشد)", url: "https://helpx.adobe.com/photoshop/using/brush-options.html", kind: "official", verified: false },
    { title: "DispatcherTimer — Microsoft Learn (خوانده شد: تضمین دقت ندارد؛ هم‌نخ Dispatcher)", url: "https://learn.microsoft.com/en-us/dotnet/api/system.windows.threading.dispatchertimer", kind: "official", verified: true },
    { title: "Summed-area table — Wikipedia (تعریف SAT؛ صفحه بررسی نشد)", url: "https://en.wikipedia.org/wiki/Summed-area_table", kind: "community", verified: false },
  ],
  dotnetNotes: [
    { version: "10", feature: "کلیدواژه‌ی `field` در property (C# 14)", usedWhere: "`NoiseBrush.Amount`، `WetEdges.Strength/Radius`، `BuildUp`، `BrushPose` (clamp در setter)", url: "https://learn.microsoft.com/en-us/dotnet/csharp/whats-new/csharp-14" },
  ],
};
