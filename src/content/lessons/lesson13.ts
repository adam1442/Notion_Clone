import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson13.code";

const r = String.raw;
/** فایل کامل و کامپایل‌شده‌ی درس (از lesson13.code.ts) با یادداشت اختیاری. */
const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson13: Lesson = {
  id: "13-texture",
  order: 13,
  title: "Texture: دانه‌ی کاغذ و بوم روی هر مهر",
  subtitle: "الگوی کاشی‌شونده، Scale، Brightness، Contrast، Depth، Depth Jitter، Mode و Invert",
  minutes: 120,
  tags: ["Texture", "pattern", "scale", "brightness", "contrast", "depth", "depth jitter", "multiply", "subtract", "invert", "texture each tip"],
  problem: {
    story: [
      "ضربه‌های ما هنوز «پلاستیکی»‌اند: لبه‌ی نرم دارند ولی هیچ دانه‌ای ندارند. نقاش‌ها می‌خواهند مثل مداد روی کاغذ زبر یا قلم‌مو روی بوم، رنگ در برجستگی‌های سطح بنشیند و در فرورفتگی‌ها نه. در Photoshop این کار پنل Texture است: یک الگو (pattern) با Scale، Brightness، Contrast، Invert، Mode و Depth (با Depth Jitter).",
      "دو نکته‌ی طراحی اصلی: (۱) الگو باید به **بوم** بچسبد، نه به مهر؛ وگرنه با حرکت قلم دانه می‌لغزد و بافت از بین می‌رود. (۲) اثر باید در هر پیکسلِ هر مهر حساب شود، پس هم CPU مرجع و هم شیدر همان ریاضی را می‌خواهند و تنها داده‌ی «هر مهر» یک عدد است: عمق.",
    ],
    goals: [
      "`TexturePattern`: ظرف تک‌کاناله‌ی کاشی‌شونده + سه الگوی ساخته‌شده (Noise، Weave، Dots) با seed.",
      "`TextureMath`: Tone (invert، brightness، contrast) و Modulate (Multiply، Subtract) به‌صورت توابع خالص و تست‌پذیر.",
      "`TextureBrush` (Order=۶۰۰) فقط عمق هر مهر را (Depth × DepthControl) می‌سازد؛ `Dab.TextureDepth` جدید.",
      "پیاده‌سازی هم‌ارز در `CpuStrokeRaster` و fragment shader؛ UI و تصاویر قبل/بعد.",
    ],
  },
  prerequisites: ["درس ۷ (`TipMask`، بافت R8)", "درس ۸ (`DynamicValue`)", "درس ۱۲ (گسترش `Dab`، ساختار رندرر)"],
  solutions: [
    {
      name: "راه‌حل الف: نویز رویه‌ای (procedural) کاملاً در fragment shader",
      description: "هیچ تصویری نیست؛ شیدر با hash موقعیت پیکسل، دانه می‌سازد.",
      pros: ["بدون بافت اضافه", "Scale پیوسته"],
      cons: ["فقط نویز؛ نه الگوی دلخواه کاربر", "CPU مرجع باید همان hash را عیناً بازتولید کند (دو پیاده‌سازی نویز)"],
    },
    {
      name: "راه‌حل ب: الگوی R8 ساخته‌شده در CPU، نمونه‌برداری nearest در شیدر؛ عمق هر مهر به‌صورت ویژگی instance",
      description: "`TexturePattern` در Core ساخته/بارگذاری می‌شود و یک‌بار به GPU می‌رود (`Repeat`، `Nearest`). شیدر فقط Tone/Modulate را اجرا می‌کند.",
      pros: ["هر الگوی دلخواه (از جمله تصویر و بعداً «ساخت از انتخاب»)", "CPU و GPU یک texel را می‌خوانند ⇒ تست‌پذیر", "هزینه‌ی GPU: یک نمونه‌برداری"],
      cons: ["بافت و uniformهای بیشتر", "Nearest یعنی Scale غیرصحیح دانه‌ی پله‌ای می‌دهد"],
      chosen: true,
    },
    {
      name: "راه‌حل ج: اعمال بافت در لحظه‌ی commit روی کل ضربه (Texture Each Tip خاموش)",
      description: "بافر ضربه بدون بافت ساخته و فقط در commit/پیش‌نمایش با الگو ضرب شود.",
      pros: ["دانه با هم‌پوشانی از بین نمی‌رود", "یک پاس به‌جای تأثیر روی هر مهر"],
      cons: ["Depth Jitter هر مهر معنا ندارد", "شیدر commit و پیش‌نمایش هر دو عوض می‌شوند (سه کپی فرمول)", "در این درس پیاده نشد؛ در تمرین ۴"],
    },
    {
      name: "راه‌حل د: پختن الگو در ماسک نوک (tip × pattern در CPU)",
      description: "برای هر ضربه ماسک نوک تازه‌ای با الگو ساخته شود.",
      pros: ["شیدر بدون تغییر"],
      cons: ["الگو به مهر می‌چسبد، نه بوم (دانه می‌لغزد)", "با اندازه/زاویه‌ی متغیر هر مهر باید دوباره ساخته شود"],
    },
  ],
  decision:
    "راه‌حل ب، چون با اصل دوره (CPU ویژگی هر مهر را می‌سازد، GPU فقط می‌کشد) سازگار است و CPU و GPU دقیقاً یک texel می‌خوانند. «Texture Each Tip» در Photoshop هم همین رفتار هر مهر است؛ حالت دیگر (راه‌حل ج) پیاده نشده.",
  design: {
    text: [
      "**ترتیب در pipeline**: `TextureBrush` با Order=۶۰۰ آخر از همه‌ی پارامترهای فعلی اجرا می‌شود و فقط `dab.TextureDepth` را می‌نویسد؛ هندسه، Flow، Opacity و رنگ را تغییر نمی‌دهد (تست `Texture_DoesNotChangeGeometryOrFlow`).",
      "**عمق هر مهر (طراحی ما)**: `d = Depth · f` و `f = Min + (1 − Min)·curve(source)·(1 − J·u)` از `DynamicValue`. بازه‌ی `[Depth·Min, Depth]` ⊂ [۰,۱]. `Min` همان «Minimum Depth» و `J` همان «Depth Jitter» است. `TextureDepth = 0` یعنی بدون بافت.",
      "**فرمول Tone (طراحی ما)** برای texel خام `t₀ ∈ [0,1]`: `t₁ = Invert ? 1 − t₀ : t₀`؛ `t₂ = t₁ + b` (`b ∈ [−1,1]`)؛ `t = clamp((t₂ − 0٫5)·k + 0٫5, 0, 1)` با گین `k = (1 + c) / (1 − min(c, 0٫99))` و `c ∈ [−1,1]`. بنابراین `c = 0` ⇒ `k = 1`؛ `c = −1` ⇒ `k = 0` (خاکستری یکنواخت)؛ `c → 1` ⇒ آستانه‌گذاری.",
      "**فرمول Modulate**: با `m = d·(1 − t)`: **Multiply**: `α' = α·(1 − m)`؛ **Subtract**: `α' = max(0, α − m)`. `α = coverage · flow · alpha_brush`. سپس `α'` مثل قبل با «over» در بافر ضربه ترکیب می‌شود. بافت روی α اثر می‌گذارد، نه روی رنگ.",
      "**نمونه‌برداری**: texel پیکسل `(x, y)` برابر `pattern[⌊(x+½)/s⌋ mod W, ⌊(y+½)/s⌋ mod H]` است (`s` = Scale). چون مختصات **بوم** است، دو مهر هم‌پوشان در یک پیکسل یک texel می‌خوانند (تست `Raster_TextureIsAnchoredToTheCanvas...`).",
      "**اثر متقابل**: چون هر مهر جداگانه بافت می‌خورد، با Spacing کم دانه «شسته» می‌شود: پیکسلی با `t=0` هرگز رنگ نمی‌گیرد (α=۰) ولی پیکسل با `t=0٫5` پس از n مهر به `1−(1−α)ⁿ` می‌رسد. برای بافت دیدنی با spacing کم، Flow را کم بگیرید (تصاویر با Flow=۰٫۳). Depth Jitter هم هر texel را سرانجام «یک مهر کم‌عمق» می‌دهد و تباین را کم می‌کند (شکل ۳). این رفتار Photoshop را تقلید نمی‌کند؛ طراحی ماست.",
      "**اثر روی Opacity Jitter درس ۱۲**: بافت فقط α رنگ را تغییر می‌دهد؛ «مالکیت پیکسل» برای سقف هر مهر از پوشش نوک تعیین می‌شود نه از بافت (در CPU و شیدر).",
      "**CPU در برابر GPU**: دو پیاده‌سازی از یک فرمول: C# (`TextureMath`) و GLSL (تابع `textured`). مرجع CPU است. GPU: الگو R8، `GL_REPEAT`، `GL_NEAREST`؛ مختصات `vCanvas / (patternSize · scale)`. **کارایی**: یک `texture()` به‌ازای هر پیکسل مهرهای دارای عمق > ۰؛ شاخه‌ی `uTexOn` برای بقیه رایگان است. اندازه‌ی instance از ۱۲ به ۱۶ float (یک vec4 دیگر) رفت.",
      "**محدودیت ثبت‌شده**: وقتی `(x+½)/s` دقیقاً عدد صحیح شود (مثلاً `s=0٫5`) انتخاب texel در GPU روی مرز است و ممکن است با CPU یک texel فرق کند؛ آزموده نشده. برای Scale ≥ ۱ و مقدارهای معمول مشکلی نیست (استدلال، نه آزمایش).",
      "**افزودن پارامتر بدون بازنویسی موتور**: موتور (`DabPipeline`، `ParameterSet`) دست نخورد؛ یک کلاس پارامتر + یک پنل + گسترش `Dab` (فیلد اختیاری انتهایی) و هم‌زمان دو رندرر.",
    ],
    diagram: r`
 TextureBrush.Apply (Order 600):  dab.TextureDepth = Depth * f(control, jitter)

 per pixel (CPU reference == fragment shader):
   t0 = pattern[ floor((x+.5)/s) mod W , floor((y+.5)/s) mod H ]     (canvas-anchored)
   t  = clamp(( (invert ? 1-t0 : t0) + b - .5) * k + .5, 0, 1)       k = (1+c)/(1-min(c,.99))
   m  = depth * (1 - t)
   a' = Multiply: a*(1-m)      Subtract: max(0, a-m)
   stroke buffer = over(a', buffer)
`,
    diagramCaption: "هر مهر فقط یک عدد (عمق) می‌برد؛ الگو و پارامترهای tone در سطح براش‌اند.",
  },
  steps: [
    {
      title: "گام ۱ — الگو و ریاضی بافت (تست‌اول)",
      body: [
        "`TexturePattern` یک آرایه‌ی بایت با دسترسی `At(x, y)` است که در هر دو جهت (حتی منفی) wrap می‌شود. سازنده‌ی `Noise` روی شبکه‌ی wrap‌شده hash می‌کند تا کاشی‌شونده باشد و با seed تکرارپذیر؛ نتیجه به بازه‌ی کامل ۰..۲۵۵ کشیده می‌شود. `TextureMath` فرمول‌های بالا را به‌صورت توابع خالص دارد.",
      ],
      files: [f("src/PaintApp.Core/Brushes/Patterns/TexturePattern.cs", "جدید."), f("src/PaintApp.Core/Brushes/Patterns/TextureMath.cs", "جدید.")],
    },
    {
      title: "گام ۲ — Dab.TextureDepth و پارامتر TextureBrush",
      body: ["`Dab` و `DabDraft` یک فیلد اختیاری انتهایی `TextureDepth` می‌گیرند (پیش‌فرض ۰). `Preset` با `field` الگوی جدید می‌سازد؛ `Custom` الگوی تخصیص‌داده‌شده را نگه می‌دارد (راه ورود تصویر کاربر و «ساخت براش از انتخاب» در درس‌های بعد)."],
      files: [f("src/PaintApp.Core/Brushes/Dab.cs", "تغییر: `TextureDepth`."), f("src/PaintApp.Core/Brushes/Engine/DabDraft.cs", "تغییر: `TextureDepth`."), f("src/PaintApp.Core/Brushes/Dynamics/TextureBrush.cs", "جدید.")],
    },
    {
      title: "گام ۳ — مرجع CPU و شیدر GPU (آزمایش‌نشده روی GPU)",
      body: ["در `CpuStrokeRaster` بافت پیش از «over» روی α اعمال می‌شود. در `BrushRenderer` یک `vec4` دیگر به instance اضافه شد (`aExtra.x` = عمق)، `vCanvas` از رأس می‌آید و تابع `textured` همان فرمول‌هاست. بافت الگو روی واحد ۱ و بافت نوک روی واحد ۰ است."],
      files: [f("src/PaintApp.Core/Preview/CpuStrokeRaster.cs", "تغییر: بافت پیش از over."), f("src/PaintApp.Rendering/BrushRenderer.cs", "تغییر: ۱۶ float، `textured`، بافت الگو.")],
      callouts: [{ kind: "unverified", title: "شیدر و بافت الگو اجرا نشده‌اند", text: "فقط کامپایل C# انجام شد. فرض‌های آزموده‌نشده: ردیف ۰ الگو با ردیف ۰ بوم هم‌راستاست (`TexImage2D` ردیف اول را در v=۰ می‌گذارد)، nearest/repeat، و `UnpackAlignment=1` برای R8." }],
    },
    {
      title: "گام ۴ — UI، تست‌ها و تصاویر",
      body: ["`TexturePanel` دو `ComboBox` (الگو و Mode)، چهار slider و `DynamicValueEditor` برای عمق دارد. ۲۲ تست جدید: الگو (wrap، seed، کاشی‌شدن، بازه)، فرمول‌ها (مقدارهای دقیق)، پارامتر (عمق، jitter، clone، preset) و رسترایزر (مقدار پیکسل دقیقاً برابر tone، چسبیدن به بوم، معادل بودن با خاموش)."],
      files: [
        f("src/PaintApp.Wpf/Panels/TexturePanel.xaml", "جدید."),
        f("src/PaintApp.Wpf/Panels/TexturePanel.xaml.cs", "جدید."),
        f("src/PaintApp.Wpf/Panels/BrushPanels.xaml", "تغییر: افزودن `TexturePanel`."),
        f("tests/PaintApp.Core.Tests/TextureTests.cs", "جدید: ۲۲ تست."),
        f("tools/PaintApp.Preview/Figures13.cs", "جدید."),
      ],
      figures: [
        { src: "figures/l13-texture.png", alt: "قبل: بدون بافت؛ بعد: بافت Noise با Depth=۱", caption: "شکل ۱ — Flow=۰٫۳، spacing=۰٫۱۲. چپ: بدون بافت. راست: الگوی Noise (مرجع CPU)." },
        { src: "figures/l13-scale.png", alt: "قبل: Scale=۱؛ بعد: Scale=۴", caption: "شکل ۲ — Scale: چپ ۱ (دانه‌ی ریز)، راست ۴ (هر texel چهار پیکسل)." },
        { src: "figures/l13-depth-jitter.png", alt: "قبل: Depth ثابت؛ بعد: Depth Jitter=۱", caption: "شکل ۳ — Depth Jitter: چپ ثابت، راست jitter=۱؛ تباین کم می‌شود چون هر texel سرانجام مهر کم‌عمقی می‌بیند." },
        { src: "figures/l13-mode-invert.png", alt: "قبل: Weave در Multiply؛ بعد: Weave با Invert و Subtract و Contrast=۰٫۴", caption: "شکل ۴ — الگوی Weave (به‌دلیل جمع دو سینوس شبیه شبکه‌ی نقطه‌ای است). چپ: Multiply. راست: Invert + Subtract + Contrast." },
      ],
    },
  ],
  changes: [
    "جدید (Core): `TexturePattern`، `TextureMath`، `TextureBrush`. تغییر: `Dab` و `DabDraft` (TextureDepth)، `CpuStrokeRaster`.",
    "تغییر (Rendering): `BrushRenderer` (۱۶ float، بافت الگو، تابع `textured`).",
    "جدید (Wpf): `TexturePanel`؛ تغییر: `BrushPanels.xaml`. جدید: `Figures13.cs`، `TextureTests` (۲۲).",
    "رفتار برای کاربر: با Texture خاموش (یا Depth=۰) هیچ چیز عوض نمی‌شود (تست `Raster_DepthZeroOrDisabled...`).",
  ],
  testing: {
    manual: [
      "(ویندوز، آزمایش نشده) Texture روشن، Noise، Flow=۰٫۳: ضربه باید دانه‌دار شود و با کشیدن قلم دانه نلغزد (چسبیده به بوم).",
      "Scale=۴: دانه‌ها درشت و بلوکی (nearest).",
      "Invert را روشن کنید: نواحی پررنگ و کم‌رنگ جابه‌جا شوند.",
      "خروجی GPU را با `figures/l13-*.png` از نظر الگوی کلی مقایسه کنید (نه پیکسل‌به‌پیکسل؛ مقایسه‌ی GPU/CPU هنوز انجام نشده).",
    ],
    automated: [
      "TextureTests (۲۲): wrap و طول داده‌ی الگو، Noise (seed، بازه‌ی کامل، بدون درز)، الگوهای داخلی، Tone (هویت، invert، brightness، contrast، clamp)، Modulate (دو حالت)، Sample با Scale، Depth و jitter و Minimum، عدم تغییر هندسه، Preset/Custom، Clone، و ۴ تست رسترایزر.",
      "۱۴۰ تست قبلی بدون تغییر (جمع ۱۶۲).",
    ],
    commonErrors: [
      { error: "بافت با حرکت قلم می‌لغزد", cause: "مختصات الگو از موقعیت مهر ساخته شده، نه از مختصات بوم.", fix: "از `vCanvas` (پیکسل بوم) استفاده کنید، نه `vLocal`." },
      { error: "بافت اصلاً دیده نمی‌شود", cause: "با spacing کم و Flow زیاد، انباشت مهرها دانه را می‌شوید.", fix: "Flow را کم کنید یا spacing را بزرگ‌تر بگیرید." },
      { error: "ردیف‌های الگو وارونه‌اند", cause: "قرارداد جهت ردیف‌ها بین CPU و بافت GPU یکی نیست.", fix: "ردیف ۰ الگو = ردیف ۰ بوم؛ با الگوی نامتقارن آزمایش کنید." },
      { error: "کل ضربه ناپدید می‌شود", cause: "Subtract با Depth=۱ و Contrast زیاد برای α کوچک.", fix: "Depth یا Contrast را کم کنید؛ α کم کاملاً حذف می‌شود (طبق فرمول)." },
    ],
    debug: [
      "الگو را مستقیم به‌صورت تصویر خاکستری روی بوم بکشید (Depth=۱، Hardness=۱، Flow=۱ و یک مهر بزرگ) و با `TexturePattern.At` مقایسه کنید.",
      "اگر CPU و GPU فرق داشتند: Scale=۱ و یک مهر سخت؛ مقدار یک پیکسل باید برابر `Tone(At(x,y))` باشد (تست `Raster_HardDabWithFullDepth...`).",
    ],
  },
  projectManagement: {
    title: "گسترش مدل و قرارداد الگو",
    points: [
      "**ADR-0010**: «بافت هر مهر، الگوی چسبیده به بوم، Nearest». پیامد: Scale غیرصحیح پله‌ای است؛ حالت «کل ضربه» در برنامه نیست.",
      "**اندازه‌ی instance**: ۶۴ بایت در هر dab (۱۶ float)؛ سنجش واقعی انجام نشد. اگر گلوگاه شد، فیلدها فشرده (half) شوند.",
      "**قرارداد برای پریست‌ها (درس ۱۶)**: الگوهای داخلی با نام و seed ذخیره می‌شوند؛ الگوی Custom با داده‌ی بایت.",
    ],
    example: {
      path: "commands/13-git.sh",
      lang: "bash",
      snippetOnly: true,
      code: r`
git switch -c feature/13-texture
git add -A && git commit -m "test: texture pattern and math"
git add -A && git commit -m "feat(core): TextureBrush (order 600), Dab.TextureDepth"
git add -A && git commit -m "feat(rendering): per-pixel texture in dab shader"
node scripts/course.mjs figures 13
git tag lesson-13
`,
    },
  },
  exercises: [
    {
      q: "Flow=۰٫۳، Depth=۱، Multiply، و texel با tone=۰٫۵. بعد از ۱۰ مهر هم‌مکان آلفا چقدر است؟ برای tone=۰ و tone=۱ چطور؟",
      answer: "α هر مهر: `0٫3·(1−0٫5)=0٫15` ⇒ `1−0٫85¹⁰ ≈ 0٫80`. tone=۰: α=۰ همیشه ⇒ ۰. tone=۱: `1−0٫7¹⁰ ≈ 0٫97`. پس اختلاف texelهای روشن (۰٫۹۷) و میانه (۰٫۸) با تعداد مهرها کم می‌شود؛ فقط texel کاملاً سیاه هرگز رنگ نمی‌گیرد: دانه «شسته» می‌شود.",
    },
    {
      q: "یک Mode «Darken» بنویسید که α را فقط وقتی کم کند که tone تاریک‌تر از آستانه‌ی ۰٫۵ باشد.",
      answer: "یک case دیگر در `TextureMath.Modulate`: `tone < 0.5f ? alpha * (1 - depth * (0.5f - tone) * 2f) : alpha` (کامپایل نشده). همان را در تابع `textured` و enum و UI اضافه کنید؛ سه جا همزمان.",
    },
    {
      q: "چرا `Sample` از `(x + 0.5)` استفاده می‌کند؟",
      answer: "مرکز پیکسل در `x+0٫5` است؛ GPU هم مختصات مرکز fragment را می‌دهد. بدون آن CPU و GPU در مرز texelها یک texel فرق می‌کردند.",
    },
    {
      q: "برای «Texture Each Tip خاموش» چه تغییری لازم است؟",
      hint: "کدام مرحله‌ها α کل ضربه را می‌بینند؟",
      answer: "تابع Modulate باید روی α **انباشته‌ی بافر ضربه** در commit و پیش‌نمایش اجرا شود و `uOpacity` بعد از آن بیاید؛ رنگ premultiplied با نسبت `α'/α` scale شود (مثل `CapScale` درس ۱۲). Depth Jitter در این حالت بی‌معناست. پیاده‌سازی نشده و آزمایش نشده است.",
    },
  ],
  resources: [
    { title: "Photoshop — Texture options (Scale، Brightness، Contrast، Texture Each Tip، Mode، Depth، Minimum Depth، Depth Jitter؛ helpx با ابزار این محیط باز نشد: 403)", url: "https://helpx.adobe.com/photoshop/using/brush-settings.html", kind: "official", verified: false },
    { title: "OpenGL Wiki — Texture (GL_REPEAT، GL_NEAREST؛ فقط از دانش عمومی؛ صفحه بررسی نشد)", url: "https://www.khronos.org/opengl/wiki/Texture", kind: "official", verified: false },
  ],
  dotnetNotes: [
    { version: "10", feature: "کلیدواژه‌ی `field` در property (C# 14)", usedWhere: "`TextureBrush.Preset/Scale/Depth` و `Scale` با clamp در setter", url: "https://learn.microsoft.com/en-us/dotnet/csharp/whats-new/csharp-14" },
  ],
};
