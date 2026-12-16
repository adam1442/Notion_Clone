import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson14.code";

const r = String.raw;
/** فایل کامل و کامپایل‌شده‌ی درس (از lesson14.code.ts) با یادداشت اختیاری. */
const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson14: Lesson = {
  id: "14-dual-brush",
  order: 14,
  title: "Dual Brush: نوک دوم که نوک اول را می‌بُرد",
  subtitle: "Mode، Size، Spacing، Scatter و Count برای یک شبکه‌ی تحلیلی از مهرهای دوم؛ و یک اشکال واقعی در hash که تست گرفت",
  minutes: 120,
  tags: ["Dual Brush", "mask", "cell lattice", "scatter", "count", "multiply", "subtract", "hash", "per tip", "per stroke"],
  problem: {
    story: [
      "قلم‌موی خشک، ذغال و سبیله‌ی مداد را نمی‌توان با یک نوک ساخت: ظاهر آن‌ها از «نوک دوم» می‌آید که فقط بخش‌هایی از نوک اول را رنگ می‌کند. Photoshop این را Dual Brush می‌نامد: یک نوک دوم با Mode، Size، Spacing، Scatter و Count که با نوک اصلی ترکیب می‌شود.",
      "در Photoshop نوک دوم روی مسیر خودش با فاصله‌ی خودش مهر می‌شود (مکانیزم داخلی آن مستند عمومی ندارد؛ صفحه‌ی Adobe باز نشد). پیاده‌سازی عین آن در معماری ما یعنی یک بافر ماسک دوم با مسیر و spacing مستقل که در هر batch باید پیش از مهرهای اصلی کشیده شود و مهرهای اصلی از آن نمونه بخوانند. این درس راه ساده‌تری می‌رود که CPU و GPU را دقیقاً هم‌ارز نگه می‌دارد.",
    ],
    goals: [
      "`DualMath`: ماسک تحلیلی شبکه‌ی مهرها (hash عدد صحیح، یکسان در C# و GLSL).",
      "`DualBrush` (Order=۷۰۰) با Mode، Size، Spacing، Scatter، Count، Hardness و «هر نوک / هر ضربه».",
      "`Dab.DualSeed` و پیاده‌سازی هم‌ارز در `CpuStrokeRaster` و شیدر؛ UI و تصاویر.",
      "تست‌هایی که ریاضی، تکرارپذیری و هم‌ارزی را ثابت کنند — و یک نقص hash را که تست پیدا کرد توضیح دهیم.",
    ],
  },
  prerequisites: ["درس ۱۰ (Scatter، Count)", "درس ۱۱ (`PerTip` در برابر هر ضربه)", "درس ۱۳ (`vCanvas`، الگوی پارامتر پیکسلی)"],
  solutions: [
    {
      name: "راه‌حل الف: مسیر دوم با `StrokeInterpolator` جدا و بافر ماسک GPU",
      description: "نوک دوم همان‌طور که Photoshop می‌کند روی مسیر خودش مهر شود، در یک رندرتارگت ماسک؛ مهرهای اصلی ماسک را بخوانند.",
      pros: ["نزدیک‌ترین به مفهوم Photoshop", "spacing مستقل واقعی"],
      cons: ["یک تارگت و پاس جدید، ترتیب‌دهی batchها (ماسک باید پیش از مهر اصلی کامل باشد)", "مهر اصلی که پیش از رسیدن مهرهای دوم کشیده شد ناقص بریده می‌شود", "CPU مرجع هم باید دو مسیر را شبیه‌سازی کند"],
    },
    {
      name: "راه‌حل ب: ماسک تحلیلی شبکه‌ی سلولی (نیم‌شبکه‌ی hash) در هر پیکسل — CPU و GPU یک کد",
      description: "فضا به سلول‌هایی به اندازه‌ی `2·Size·Spacing` تقسیم می‌شود؛ هر سلول `Count` مهر دایره‌ای در مکان hash‌شده دارد؛ ماسک = بیشینه روی ۳×۳ سلول مجاور.",
      pros: ["بدون بافر جدید؛ هم‌ارزی دقیق CPU/GPU و تست‌پذیری کامل", "Scatter و Count مفاهیم روشن (جابه‌جایی در سلول، تعداد مهر)", "حالت «هر ضربه» = شبکه‌ی ثابت روی بوم؛ «هر نوک» = شبکه‌ی تازه برای هر مهر"],
      cons: ["Spacing فقط ≥ ۰٫۵ (بیشتر از همسایگی ۳×۳ نمی‌بینیم)", "مهرها دایره‌اند و روی یک شبکه‌ی سلولی‌اند، نه روی یک منحنی؛ الگوی «مسیر دنبال‌کننده» ندارد", "هزینه‌ی هر پیکسل: ۹×Count دایره"],
      chosen: true,
    },
    {
      name: "راه‌حل ج: پختن نوک دوم در `TipMask` برای هر مهر در CPU",
      description: "ماسک ترکیبی نوک اول × نوک دوم برای هر مهر به‌عنوان تصویر ساخته و آپلود شود.",
      pros: ["شیدر بدون تغییر"],
      cons: ["ساخت و آپلود یک تصویر برای هر مهر: بسیار پرهزینه", "اندازه/زاویه‌ی هر مهر متفاوت است"],
    },
  ],
  decision:
    "راه‌حل ب، چون با اصل دوره (CPU مرجع و تست‌پذیر؛ GPU همان فرمول) می‌خواند و بدون بافر و ترتیب‌دهی اضافه کار می‌کند. این **طراحی ماست** و الگوریتم Photoshop نیست؛ «Dual Brush» ما یک ماسک نیمه‌منظم است. پیامد: Spacing ≥ ۰٫۵ و نبود مهر دوم تصویری. راه‌حل الف برای درس بهینه‌سازی/بعد از لایه‌ها می‌ماند.",
  design: {
    text: [
      "**ترتیب در pipeline**: `DualBrush` با Order=۷۰۰ آخر است و فقط `dab.DualSeed` را می‌دهد؛ هندسه، Flow، Opacity، بافت و رنگ را عوض نمی‌کند (تست `Dual_DoesNotMoveResizeOrReflowDabs`). ماسک روی α اعمال می‌شود، بعد از بافت و پیش از «over». «مالکیت پیکسل» درس ۱۲ از پوشش نوک اصلی می‌آید و به ماسک دوم وابسته نیست.",
      "**فضا (طراحی ما)**: همه‌ی فاصله‌ها بر حسب **شعاع نوک اصلی**‌اند. `Size = ρ` (شعاع مهر دوم)، `Spacing = s ≥ 0٫5` (کسری از قطر مهر دوم)، پس اندازه‌ی سلول `g = 2·ρ·s`. نقطه‌ی `p`: «هر نوک» ⇒ مختصات محلی نوک (همان `vLocal`، با زاویه/roundness/flip)؛ «هر ضربه» ⇒ `pixel / R` (بوم، ثابت).",
      "**ماسک**: برای سلول `(cx, cy)` و `k = 0 … Count−1`: `offset = (h(·) − ½)·σ_k` که `σ_0 = Scatter` و `σ_k = 1` برای `k ≥ 1`؛ مرکز `= (c + ½ + offset)·g`؛ `m = max over circles smoothstep-edge(|p − center| / ρ)` روی ۳×۳ سلول. لبه: `t = clamp((1 − d)/max(1 − hardness, 0٫05))`، `m = t²(3 − 2t)`. `Scatter=۰` ⇒ شبکه‌ی منظم و ماسک دوره‌ای (تست).",
      "**چرا ۳×۳ کافی است**: مرکز هر مهر در سلول خودش است و `ρ ≤ g` (چون `s ≥ 0٫5`)، پس مهری که پیکسل را بپوشاند حداکثر یک سلول آن‌طرف‌تر است. به همین دلیل `Spacing` در `[0٫5, 4]` clamp می‌شود.",
      "**Mode**: `Multiply`: `α' = α·m` (نوک اصلی فقط داخل مهرهای دوم). `Subtract`: `α' = α·(1 − m)` (فقط بیرون آن‌ها). این دو مکمل‌اند: `α·m + α·(1−m) = α` (تست `Raster_MultiplyPlusSubtract...`). مدهای دیگر Photoshop (Overlay، Color Dodge…) پیاده نشده‌اند.",
      "**تکرارپذیری**: seed هر مهر `k/2²⁴` است (`DabRandom`)، پس در float32 دقیق است و `uint(seed·2²⁴)` در C# و GLSL یکی است؛ hash فقط عدد صحیح است. «هر ضربه» seed را مثل Color Dynamics با `Index=0` می‌گیرد، پس همه‌ی مهرها یک شبکه می‌بینند.",
      "**اشکال واقعی که تست یافت**: نخستین hash `cx·A ^ cy·B ^ …` بود. تست `Hash_IsDeterministicInRangeAndVaried` نشان داد از ۴۰ ورودی فقط ۲۱ خروجی متمایز دارد (برخورد ساختاری XOR ضرب‌ها). به hash زنجیره‌ای تغییر کرد: `h = Mix(h ^ cx); h = Mix(h + cy); h = Mix(h ^ k·C)` با `Mix` دوسویی. توجه: همین الگوی XOR در `TexturePattern.Cell` درس ۱۳ هم هست؛ آن‌جا روی شبکه‌ی کوچک ۸×۸ فقط برای ساخت نویز به‌کار می‌رود و تست‌هایش (بازه‌ی کامل، بدون درز، seed) سبزند، ولی کیفیت آماری‌اش سنجیده نشده است.",
      "**«هر نوک» در برابر «هر ضربه» و شست‌وشو**: با هر نوک، هر مهر شبکه‌ی تازه دارد و مهرهای هم‌پوشان آن را پر می‌کنند ⇒ دانه ناپدید می‌شود (شکل ۴). بنابراین پیش‌فرض «هر ضربه» است.",
      "**CPU در برابر GPU**: C#: `DualMath` (مرجع). GLSL: توابع `dualMix/dualHash/dualMask` با همان ثابت‌ها. **کارایی**: تا ۹×۴=۳۶ دایره‌ی لبه‌دار برای هر پیکسل (فقط وقتی روشن است). بدون سنجش GPU؛ اگر کند بود: پیش‌پخت ماسک در بافت یا کم‌کردن `Count`.",
      "**افزودن پارامتر بدون بازنویسی موتور**: موتور دست نخورد؛ یک پارامتر + پنل + گسترش `Dab` (فیلد اختیاری) + یک uniform ivec3 جدید در `ShaderProgram`.",
    ],
    diagram: r`
 DualBrush.Apply (Order 700):  dab.DualSeed = k / 2^24   (per stroke: always the dab-0 value)

 per pixel (CPU reference == fragment shader):
   p  = perTip ? local(tip space) : canvasPixel / primaryRadius
   g  = 2 * size * spacing                    (cell edge, spacing >= 0.5)
   m  = max over 3x3 cells, k < count of
          edge( |p - ((cell + .5 + (hash-.5)*scatter_k) * g)| / size )
   a' = Multiply: a * m        Subtract: a * (1 - m)
`,
    diagramCaption: "ماسک دوم یک شبکه‌ی سلولی hash‌شده است؛ هر مهر فقط یک seed می‌برد.",
  },
  steps: [
    {
      title: "گام ۱ — ریاضی ماسک و hash (تست‌اول)",
      body: ["`DualMath` شامل `Hash` زنجیره‌ای، `Space`، `Mask` و `Apply` است. `DualParams` بسته‌ی تنظیمات به‌صورت `record struct` است که هم CPU و هم رندرر می‌خوانند."],
      files: [f("src/PaintApp.Core/Brushes/Dual/DualMath.cs", "جدید.")],
    },
    {
      title: "گام ۲ — Dab.DualSeed و پارامتر DualBrush",
      body: ["`DualSeed` منفی یعنی «بدون Dual». پارامتر فقط seed می‌دهد. مقدارها clamp می‌شوند (`Spacing ≥ 0٫5`، `Count ∈ 1..4`)."],
      files: [f("src/PaintApp.Core/Brushes/Dab.cs", "تغییر: `DualSeed`."), f("src/PaintApp.Core/Brushes/Engine/DabDraft.cs", "تغییر: `DualSeed`."), f("src/PaintApp.Core/Brushes/Dynamics/DualBrush.cs", "جدید.")],
    },
    {
      title: "گام ۳ — مرجع CPU و شیدر (آزمایش‌نشده روی GPU)",
      body: ["`CpuStrokeRaster` ماسک را پس از بافت اعمال می‌کند. در `BrushRenderer` از همان `aExtra` (کانال y) برای seed استفاده می‌شود (بدون افزایش اندازه‌ی instance)، `vRadius` برای فضای بوم اضافه شد و یک متد `SetIntVector3` به `ShaderProgram`."],
      files: [f("src/PaintApp.Core/Preview/CpuStrokeRaster.cs", "تغییر: ماسک دوم."), f("src/PaintApp.Rendering/ShaderProgram.cs", "تغییر: `SetIntVector3`."), f("src/PaintApp.Rendering/BrushRenderer.cs", "تغییر: `dualMask`.")],
      callouts: [{ kind: "unverified", title: "شیدر اجرا نشده", text: "حلقه‌های تو‌در‌توی GLSL، عملیات `uint` با سرریز (باید modulo 2³² باشد؛ طبق مشخصات GLSL، اما اینجا آزموده نشد) و `ivec3` برای uniform فقط کامپایل C# شده‌اند. مقایسه‌ی عددی CPU/GPU انجام نشده." }],
    },
    {
      title: "گام ۴ — UI، تست‌ها و تصاویر",
      body: ["۱۶ تست جدید: hash (تکرارپذیر، بازه، تنوع)، دقت seed، ماسک (بازه، وابستگی به seed، مرکز/گوشه، دوره‌ای بودن، سطح پوشش ≈ π/4، Count)، Mode مکمل، clamp، seed هر ضربه/هر نوک، عدم تغییر هندسه، رسترایزر (مکمل بودن دو mode، بی‌اثری، ثبات شبکه روی بوم) و Clone."],
      files: [
        f("src/PaintApp.Wpf/Panels/DualBrushPanel.xaml", "جدید."),
        f("src/PaintApp.Wpf/Panels/DualBrushPanel.xaml.cs", "جدید."),
        f("src/PaintApp.Wpf/Panels/BrushPanels.xaml", "تغییر: افزودن `DualBrushPanel`."),
        f("tests/PaintApp.Core.Tests/DualBrushTests.cs", "جدید: ۱۶ تست."),
        f("tools/PaintApp.Preview/Figures14.cs", "جدید."),
      ],
      figures: [
        { src: "figures/l14-dual.png", alt: "قبل: بدون Dual؛ بعد: Multiply با Size=۰٫۱۶، Spacing=۱٫۲", caption: "شکل ۱ — چپ: ضربه‌ی ساده. راست: Dual Multiply — نوک اصلی فقط داخل مهرهای دوم باقی می‌ماند." },
        { src: "figures/l14-dual-subtract.png", alt: "قبل: Multiply؛ بعد: Subtract", caption: "شکل ۲ — چپ Multiply، راست Subtract (مکمل)." },
        { src: "figures/l14-dual-count.png", alt: "قبل: Count=۱؛ بعد: Count=۴", caption: "شکل ۳ — Count: چپ ۱، راست ۴ مهر در هر سلول (Spacing=۲)." },
        { src: "figures/l14-dual-per-tip.png", alt: "قبل: هر ضربه؛ بعد: هر نوک", caption: "شکل ۴ — چپ: یک شبکه‌ی ثابت روی بوم. راست: هر نوک — شبکه‌ی هر مهر عوض می‌شود و با هم‌پوشانی دانه تقریباً پر می‌شود." },
      ],
    },
  ],
  changes: [
    "جدید (Core): `DualMath`، `DualBrush`. تغییر: `Dab`/`DabDraft` (DualSeed)، `CpuStrokeRaster`.",
    "تغییر (Rendering): `BrushRenderer` (ماسک دوم)، `ShaderProgram` (`SetIntVector3`).",
    "جدید (Wpf): `DualBrushPanel`؛ تغییر: `BrushPanels.xaml`. جدید: `Figures14.cs`، `DualBrushTests` (۱۶).",
    "رفتار برای کاربر: با Dual Brush خاموش هیچ چیز عوض نمی‌شود (تست `Raster_NoSeedOrDisabled...`).",
  ],
  testing: {
    manual: [
      "(ویندوز، آزمایش نشده) Dual روشن، Size=۰٫۱۶، Spacing=۱٫۲، Hardness=۰٫۹: ضربه باید شبیه شکل ۱ (راست) دانه‌دار شود.",
      "«Per tip» را روشن کنید: دانه باید در طول حرکت پر شود (شکل ۴).",
      "Undo/Redo: الگوی نقطه‌ها نباید تغییر کند (به seed ضربه وابسته است).",
      "ضربه‌ی کند و تند: الگوی «هر ضربه» نباید با سرعت تغییر کند (چسبیده به بوم).",
    ],
    automated: [
      "DualBrushTests (۱۶) + ۱۶۲ تست قبلی = ۱۷۸ تست، همه موفق.",
      "تست `Hash_IsDeterministicInRangeAndVaried` اشکال اولیه‌ی hash را گرفت و پس از رفع سبز شد.",
    ],
    commonErrors: [
      { error: "نقطه‌ها روی خطوط راست شبکه ردیف می‌شوند", cause: "Scatter=۰ (شبکه‌ی منظم).", fix: "Scatter را بالا ببرید." },
      { error: "مهرهای دوم بریده‌ی صاف دیده می‌شوند", cause: "Spacing < ۰٫۵ در کد شخصی؛ جست‌وجوی ۳×۳ مهرهای دورتر را نمی‌بیند.", fix: "Spacing را ≥ ۰٫۵ نگه دارید (در پارامتر clamp می‌شود)." },
      { error: "CPU و GPU الگوی متفاوت دارند", cause: "hash با سرریز `uint` یا seed با گرد شدن float فرق می‌کند.", fix: "seed را `k/2²⁴` نگه دارید و ثابت‌های hash را بین دو زبان مقایسه کنید." },
      { error: "الگو با Undo عوض می‌شود", cause: "seed ضربه ذخیره نشده است.", fix: "`StrokeInterpolator.Seed` را ذخیره و بازپخش کنید." },
    ],
    debug: [
      "یک مهر بزرگ (قطر ۲۰۰) با Size=۰٫۰۵ بکشید و ماسک را با `DualMath.Mask` روی همان نقاط مقایسه کنید.",
      "برای دیدن خود ماسک: Mode=Multiply و Hardness مهر اصلی=۱ و Flow=۱؛ خروجی همان ماسک است.",
    ],
  },
  projectManagement: {
    title: "ثبت تصمیم و دین فنی",
    points: [
      "**ADR-0011**: «Dual Brush = ماسک تحلیلی سلولی، نه مسیر دوم». پیامد: Spacing ≥ ۰٫۵، فقط مهر گرد، فقط دو Mode.",
      "**دین فنی**: Photoshop-style Dual (مسیر مستقل، مهر تصویری، مدهای بیشتر) پیاده نشده؛ در جدول وضعیت «جزئی».",
      "**درس گرفته‌شده**: hash را همیشه با تست «تعداد خروجی‌های متمایز» بسنجید؛ تست آماری ساده یک نقص ساختاری را زود گرفت.",
    ],
    example: {
      path: "commands/14-git.sh",
      lang: "bash",
      snippetOnly: true,
      code: r`
git switch -c feature/14-dual-brush
git add -A && git commit -m "test: dual mask math and hash"
git add -A && git commit -m "feat(core): DualBrush (order 700), Dab.DualSeed"
git add -A && git commit -m "feat(rendering): dual mask in dab shader"
node scripts/course.mjs figures 14
git tag lesson-14
`,
    },
  },
  exercises: [
    {
      q: "با Size=۰٫۲ و Spacing=۱ اندازه‌ی سلول و سطح پوشش (بدون Scatter) چقدر است؟",
      answer: "`g = 2·0٫2·1 = 0٫4`؛ مهرها مماس‌اند ⇒ پوشش `π·0٫2² / 0٫4² = π/4 ≈ 0٫785` (تست آن را در بازه‌ی ۰٫۷–۰٫۸ می‌گیرد؛ لبه‌ی نرم کمی کم می‌کند).",
    },
    {
      q: "چرا `Count > 1` مهرهای اضافه را همیشه «آزادانه در سلول» می‌گذارد؟",
      answer: "اگر `Scatter=۰` برای همه‌ی k یک نقطه می‌داد، چند مهر روی هم می‌افتادند و Count اثری نداشت. قرارداد: مهر نخست تابع Scatter است و بقیه آزادند (طراحی ما).",
    },
    {
      q: "برای پشتیبانی از Spacing < ۰٫۵ چه باید کرد؟",
      answer: "جست‌وجو باید به `⌈ρ/g⌉+1` سلول در هر جهت گسترش یابد (حلقه‌های متغیر در شیدر)، یا ρ ≤ g با کوچک کردن مهر حفظ شود. پیاده‌سازی نشده و آزمایش نشده است.",
    },
    {
      q: "حالت Overlay را برای Dual چگونه می‌افزایید؟",
      hint: "کدام نقطه‌ها باید دست‌نخورده بمانند؟",
      answer: "یک case دیگر در `DualMath.Apply` و GLSL (مثلاً `α·(0٫5 + m)` با سقف ۱)، یک مقدار enum و آیتم ComboBox؛ تعریف دقیق Overlay در Photoshop را باید از مستند Adobe خواند (در این محیط باز نشد). کامپایل‌نشده.",
    },
  ],
  resources: [
    { title: "Photoshop — Dual Brush options (Mode، Size، Spacing، Scatter، Count؛ helpx با ابزار این محیط باز نشد: 403)", url: "https://helpx.adobe.com/photoshop/using/brush-settings.html", kind: "official", verified: false },
    { title: "Chris Wellons — Hash Prospector (منبع الهام ثابت‌های mixer؛ بررسی نشد)", url: "https://nullprogram.com/blog/2018/07/31/", kind: "community", verified: false },
  ],
  dotnetNotes: [
    { version: "10", feature: "کلیدواژه‌ی `field` در property (C# 14)", usedWhere: "`DualBrush.Size/Spacing/Scatter/Count/Hardness` با clamp در setter", url: "https://learn.microsoft.com/en-us/dotnet/csharp/whats-new/csharp-14" },
  ],
};
