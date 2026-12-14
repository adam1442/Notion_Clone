import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson15.code";

const r = String.raw;
/** فایل کامل و کامپایل‌شده‌ی درس (از lesson15.code.ts) با یادداشت اختیاری. */
const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson15: Lesson = {
  id: "15-smoothing-symmetry",
  order: 15,
  title: "سایر پارامترها (بخش ۱): هموارسازی مسیر و Symmetry",
  subtitle: "پایدارساز نمایی بر حسب طول قوس، Catch-up، آینه‌ی عمودی/افقی/چهارگانه و Radial؛ و نقطه‌ی الحاق `StrokeSession`",
  minutes: 100,
  tags: ["smoothing", "stabilizer", "symmetry", "mirror", "radial", "StrokeSession", "catch up", "reflection"],
  problem: {
    story: [
      "درس ۱۵ در نقشه‌ی دوره هشت موضوع داشت: smoothing، wet edges، build-up، noise، protect texture، brush pose، blend mode و symmetry. هشت موضوع در یک درس کامل نمی‌شود؛ پس این درس را **دو بخش** کردیم. این بخش دو مورد را کامل می‌کند که هر دو یک چیز مشترک می‌خواهند: **نقطه‌ی الحاق پیش و پس از `StrokeInterpolator`** (HANDOFF درس‌های قبل آن را «هنوز وجود ندارد» خوانده بود).",
      "Smoothing (stabilizer) باید موقعیت خام قلم را پیش از فاصله‌گذاری هموار کند؛ Symmetry باید هر dab را بعد از خط‌لوله‌ی پارامترها تکثیر کند. باقی‌مانده‌ی درس ۱۵ (wet edges، build-up، noise، protect texture، brush pose، blend mode) در این نوبت **انجام نشد** و در HANDOFF با نام «۱۵ب» ثبت شده است.",
    ],
    goals: [
      "`PositionStabilizer`: فرمول نمایی بر حسب طول قوس، مستقل (تقریباً) از نرخ نمونه‌برداری.",
      "`SymmetryMath`: آینه‌ی عمودی/افقی، چهارگانه و Radial با اثبات «آینه = چرخش + flip».",
      "`StrokeSession`: ترتیب stabilizer ← interpolator ← symmetry؛ با تنظیمات پیش‌فرض دقیقاً مثل قبل.",
      "تست‌های عددی و تصاویر؛ سیم‌کشی `MainWindow` (کامپایل‌شده، اجرانشده).",
    ],
  },
  prerequisites: ["درس ۴ (فشار و نمونه‌های قلم)", "درس ۷ (`StrokeInterpolator`، تبدیل محلی نوک)", "درس ۱۲ تا ۱۴ (رفتار dabهای متقارن با Opacity/Texture/Dual)"],
  solutions: [
    {
      name: "راه‌حل الف: EMA به‌ازای هر نمونه + کپی‌های symmetry در GPU (uniform ماتریس‌ها)",
      description: "`p ← lerp(p, raw, k)` با k ثابت؛ برای symmetry هر batch چند بار با ماتریس متفاوت کشیده شود.",
      pros: ["کد کم"],
      cons: ["اثر هموارسازی به نرخ نمونه‌برداری قلم/ماوس وابسته است (قلم ۲۰۰ هرتز با ماوس ۶۰ هرتز فرق می‌کند)", "تکثیر در GPU: CPU و پیش‌نمایش/dirty rect/Undo دیگر از dabهای متقارن خبر ندارند"],
    },
    {
      name: "راه‌حل ب: stabilizer نمایی بر حسب طول قوس + تکثیر dab در Core (`Expand`)",
      description: "`a = 1 − exp(−d/L)` برای هر نمونه‌ای که d پیکسل حرکت کرده؛ symmetry پس از `DabPipeline` dabهای جدید می‌سازد.",
      pros: ["اثر به فاصله بستگی دارد نه نرخ؛ پارامتر L معنی فیزیکی (پیکسل) دارد", "dabهای متقارن واقعی‌اند: dirty rect، Undo، ذخیره و پیش‌نمایش بدون تغییر کار می‌کنند", "همه‌چیز در Core و تست‌پذیر؛ GPU بدون تغییر"],
      cons: ["تعداد dab (و هزینه‌ی GPU) N برابر می‌شود", "تأخیر بصری (lag) ذاتی stabilizer؛ با Catch-up در انتها جبران می‌شود"],
      chosen: true,
    },
    {
      name: "راه‌حل پ: هموارسازی کل مسیر پس از پایان ضربه (Chaikin/Catmull) و آینه‌کردن پیکسل‌ها",
      description: "ضربه خام رسم شود؛ پس از رها کردن قلم مسیر هموار و دوباره رسم شود.",
      pros: ["هموارتر (به آینده هم نگاه می‌کند)"],
      cons: ["بازخورد زنده ندارد", "نیاز به بازپخش ضربه و حذف نسخه‌ی خام", "آینه‌ی پیکسلی با نوک‌های نامتقارن و رنگ‌های متغیر درست کار نمی‌کند"],
    },
  ],
  decision:
    "راه‌حل ب. فرمول stabilizer و فرمول symmetry هر دو **طراحی ما** هستند؛ الگوریتم «Smoothing» در Photoshop مستند عمومی ندارد (صفحه‌ی Adobe باز نشد). Symmetry ما بر dab عمل می‌کند نه بر پیکسل، پس برای نوک‌های تصویری هم درست است.",
  design: {
    text: [
      "**ترتیب**: نمونه‌ی خام ← `PositionStabilizer` (فقط موقعیت؛ فشار/tilt/rotation دست‌نخورده) ← `StrokeInterpolator` (spacing، جهت، فاصله، `DabPipeline`) ← `SymmetryMath.Expand`. چون Expand بعد از pipeline است، هر کپی همان Opacity، Flow، رنگ، `TextureDepth` و `DualSeed` را دارد؛ با seed یکسان، کپی‌ها تکرارپذیرند.",
      "**فرمول Stabilizer (طراحی ما)**: نقطه‌ی هموار `s` و نمونه‌ی خام جدید `x` که از نمونه‌ی خام قبلی `d` پیکسل فاصله دارد: `a = 1 − e^(−d/L)`؛ `s ← s + (x − s)·a`. بازه‌ی `L ∈ [0, 200]` پیکسل. ویژگی‌های ثابت‌شده با تست: `L=0` ⇒ هویت؛ `d=0` ⇒ `a=0` (قلم ساکن، براش را نمی‌لغزاند)؛ روی مسیر مستقیم با گام ثابت `d`، تأخیر پایدار `d/(e^(d/L) − 1)` است که همیشه `< L` است و برای `d ≪ L` تقریباً `L`.",
      "**نرخ نمونه‌برداری**: اگر نمونه‌ها نصف شوند (d نصف)، `a` تقریباً نصف می‌شود؛ تأخیر تقریباً ثابت می‌ماند (نسبت تأخیر گام ۲ به ۸ پیکسل در تست ۰٫۹ تا ۱٫۱۵ است). این وابستگی ضعیف باقی می‌ماند، صفر نیست.",
      "**Catch-up**: در `End`، اگر تأخیر > ۰٫۰۱ پیکسل باشد، مسیر مستقیم تا آخرین نمونه‌ی خام ادامه می‌یابد (برای خطی که قلم را بلند می‌کنید و می‌خواهید دقیقاً همان‌جا تمام شود). با خاموش بودن آن، ضربه کوتاه‌تر از مسیر قلم تمام می‌شود (تست).",
      "**آینه = چرخش + flip (اثبات کوتاه)**: بازتاب `R` حول خط عمودی در مختصات محلی نسبت به محور: `R·Rot(θ) = Rot(−θ)·R`. پس dab بازتاب‌شده زاویه‌ی `−θ` دارد و مختصات محلی نوک `lx` به `−lx` می‌رود، یعنی `FlipX` عوض می‌شود. برای محور افقی: زاویه `−θ` و `FlipY` عوض می‌شود. چرخش حول مرکز به اندازه‌ی φ: موقعیت با ماتریس چرخش (همان قرارداد «ساعت‌گرد روی صفحه» با y رو به پایین) و `Angle += φ`. آینه‌ی «هر دو» = ۴ dab: اصلی، دو آینه و چرخش ۱۸۰°.",
      "**تست اثبات**: برای نوک تصویری نامتقارن، پوشش dab اصلی در هر پیکسل `q` برابر پوشش کپی در `M(q)` است (تست‌های `Mirror…`، `Rotate…`). این از هر آزمایش با نوک گرد قوی‌تر است چون flipها را واقعاً می‌سنجد.",
      "**ترتیب dabها**: `Expand` dab-major است (اصلی، کپی‌هایش، اصلی بعدی). قاعده‌ی «آخرین مهر برنده» در سقف Opacity (درس ۱۲) به ترتیب بافر وابسته است؛ این ترتیب هر dab را با کپی‌هایش کنار هم نگه می‌دارد.",
      "**اثر متقابل**: Texture (درس ۱۳) و Dual «هر ضربه» (درس ۱۴) به بوم چسبیده‌اند، پس کپی‌های متقارن **همان الگوی بوم** را می‌بینند، نه الگوی آینه‌شده (هر دو ضربه روی همان دانه‌ی کاغذ می‌نشینند)؛ این انتخاب آگاهانه است. Scatter، Color Dynamics و Jitterها برای کپی‌ها دوباره قرعه نمی‌خورند؛ کپی‌ها آینه‌ی دقیق‌اند (مثل ابزار آینه‌ی Photoshop؟ — رفتار Photoshop بررسی نشد).",
      "**کارایی**: stabilizer یک `exp` به‌ازای هر نمونه. Symmetry: N برابر dab؛ سقف عملی `RadialCount=32`. تخصیص: `Expand` یک آرایه‌ی موقت به اندازه‌ی dabهای همان نمونه می‌سازد (کوچک؛ اندازه‌گیری نشد).",
      "**افزودن پارامتر بدون بازنویسی موتور**: این‌ها عمداً `IBrushParameter` نیستند؛ تنظیمات سند/ابزارند (در پریست ذخیره نمی‌شوند). `DabPipeline`، `ParameterSet` و رندرر تغییر نکردند.",
    ],
    diagram: r`
 raw StrokePoint --> PositionStabilizer --> StrokeInterpolator --> DabPipeline --> SymmetryMath.Expand --> List<Dab> --> GPU
                     a = 1 - exp(-d/L)       spacing, direction      (params 100..700)   mirror / rotate copies
                     (position only)

 vertical mirror:   pos.x' = 2*ax - pos.x,  angle' = -angle,  FlipX toggled
 horizontal mirror: pos.y' = 2*ay - pos.y,  angle' = -angle,  FlipY toggled
 rotation phi:      pos' = c + Rot(phi)(pos - c),  angle' = angle + phi
`,
    diagramCaption: "ورودی خام از stabilizer می‌گذرد؛ symmetry بعد از ساخت dab تکثیر می‌کند.",
  },
  steps: [
    {
      title: "گام ۱ — تنظیمات و stabilizer (تست‌اول)",
      body: ["`StrokeAssist` تنظیمات سند را نگه می‌دارد و به UI bind می‌شود (`SmoothingLength`، `CatchUp`، نوع symmetry، محور، تعداد radial). `PositionStabilizer` یک `struct` کوچک است: `Reset`، `Next`، `Lag`."],
      files: [f("src/PaintApp.Core/Brushes/Assist/StrokeAssist.cs", "جدید."), f("src/PaintApp.Core/Brushes/Assist/PositionStabilizer.cs", "جدید.")],
    },
    {
      title: "گام ۲ — Symmetry و StrokeSession",
      body: ["`SymmetryMath` سه تبدیل و `Expand` را دارد. `StrokeSession` این‌ها را با `StrokeInterpolator` ترکیب می‌کند و همان API (`Begin/Extend/End`) را دارد؛ تنها تفاوت: `End(brush, output)` ممکن است dab بدهد (Catch-up)."],
      files: [f("src/PaintApp.Core/Brushes/Assist/SymmetryMath.cs", "جدید."), f("src/PaintApp.Core/Brushes/StrokeSession.cs", "جدید.")],
    },
    {
      title: "گام ۳ — سیم‌کشی MainWindow، پنل و ابزار تصویر (آزمایش‌نشده)",
      body: ["`MainWindow` به‌جای `StrokeInterpolator` از `StrokeSession` استفاده می‌کند و `Assist` را عمومی می‌کند؛ `EndStroke` دابهای Catch-up را **پیش از commit** به GPU می‌فرستد. `AssistPanel` فقط یک `Bind(StrokeAssist)` دارد. میزبانی پنل در `MainWindow.xaml` دو خط دستی است (متن زیر) که در این نوبت اضافه و اجرا نشد."],
      files: [
        f("src/PaintApp.Wpf/MainWindow.xaml.cs", "تغییر: `StrokeSession`، `Assist`، Catch-up پیش از commit."),
        f("src/PaintApp.Wpf/Panels/AssistPanel.xaml", "جدید."),
        f("src/PaintApp.Wpf/Panels/AssistPanel.xaml.cs", "جدید."),
        { path: "commands/15-wiring.txt", lang: "text", snippetOnly: true, code: "\n1) MainWindow.xaml، زیر <p:BrushPanels />:\n       <p:AssistPanel x:Name=\"AssistControls\" />\n2) MainWindow.xaml.cs، بعد از InitializeComponent():\n       AssistControls.Bind(Assist);\n(نه کامپایل شده و نه اجرا شده)\n", note: "سیم‌کشی دستی پنل — آزمایش‌نشده." },
      ],
      callouts: [{ kind: "unverified", title: "رابط کاربری اجرا نشده", text: "حتی ساخت `MainWindow` فقط روی لینوکس (با EnableWindowsTargeting) کامپایل شد. اینکه رویدادهای ماوس/قلم همان نقطه‌ی `Extend` را با نرخ مورد انتظار صدا می‌زنند و Catch-up با Undo درست کار می‌کند، آزموده نشده." }],
    },
    {
      title: "گام ۴ — تست‌ها و تصاویر",
      body: ["۲۳ تست: stabilizer (هویت، ساکن، تأخیر پایدار با دو گام، نرخ نمونه‌برداری، عبور فشار)، session (برابری با interpolator، Catch-up، کاهش لرزش، تکرارپذیری)، symmetry (تعداد کپی‌ها و ترتیب، خواص حفظ‌شده، سه اثبات تصویر نامتقارن، چهارگانه، radial، clamp، مسیر کامل). ابزار تصویر یک پارامتر `Assist` گرفت که فقط روی پنل «بعد» اعمال می‌شود."],
      files: [
        f("tests/PaintApp.Core.Tests/StrokeAssistTests.cs", "جدید: ۲۳ تست."),
        f("tools/PaintApp.Preview/Program.cs", "تغییر: `Figure.Assist`، رسم با `StrokeSession`."),
        f("tools/PaintApp.Preview/Figures15.cs", "جدید."),
      ],
      figures: [
        { src: "figures/l15-smoothing.png", alt: "قبل: مسیر لرزان؛ بعد: Smoothing=۳۰", caption: "شکل ۱ — چپ: مسیر خام با لرزش. راست: Smoothing=۳۰ پیکسل (با Catch-up)." },
        { src: "figures/l15-symmetry.png", alt: "قبل: بدون symmetry؛ بعد: آینه‌ی عمودی", caption: "شکل ۲ — آینه‌ی عمودی حول x=۱۸۰: ضربه‌ی سمت راست در سمت چپ بازتاب می‌شود." },
        { src: "figures/l15-radial.png", alt: "قبل: بدون symmetry؛ بعد: Radial با ۶ بخش", caption: "شکل ۳ — Radial با ۶ بخش حول (۱۸۰، ۵۵). بخشی از کپی‌ها از پنل ۳۶۰×۱۱۰ بیرون می‌افتد." },
      ],
    },
  ],
  changes: [
    "جدید (Core): `StrokeAssist`، `PositionStabilizer`، `SymmetryMath`، `StrokeSession`. بدون تغییر: `StrokeInterpolator`، `DabPipeline`، رندرر.",
    "تغییر (Wpf): `MainWindow.xaml.cs` (جایگزینی interpolator با session). جدید: `AssistPanel`.",
    "تغییر (ابزار): `Program.cs` (`Figure.Assist`)؛ جدید: `Figures15.cs`، `StrokeAssistTests` (۲۳).",
    "رفتار برای کاربر: با Smoothing=۰ و Symmetry=None هیچ چیز عوض نمی‌شود (تست `Session_WithDefaultAssist_EqualsTheBareInterpolator`).",
  ],
  testing: {
    manual: [
      "(ویندوز، آزمایش نشده) Smoothing=۳۰: با دست لرزان خطی بکشید؛ باید هموارتر شود و با رها کردن قلم دقیقاً به نقطه‌ی پایانی برسد.",
      "(آزمایش نشده) آینه‌ی عمودی با محور وسط بوم: ضربه‌ی راست باید در چپ بازتاب شود، حتی با نوک تصویری نامتقارن.",
      "Undo یک ضربه‌ی متقارن باید همه‌ی کپی‌ها را یک‌جا بردارد (یک command، چون یک ضربه است).",
      "پیش‌نمایش حین کشیدن: dabهای Catch-up نباید پس از رها کردن قلم ناگهان ظاهر شوند (در حد ۱ فریم قابل قبول).",
    ],
    automated: ["StrokeAssistTests (۲۳) + ۱۷۸ تست قبلی = ۲۰۱ تست، همه موفق."],
    commonErrors: [
      { error: "خط با Smoothing زیاد کوتاه‌تر از مسیر قلم تمام می‌شود", cause: "Catch-up خاموش است.", fix: "`CatchUp=true` (پیش‌فرض)." },
      { error: "نوک تصویری در آینه وارونه نیست", cause: "FlipX/FlipY عوض نشده، فقط زاویه تغییر کرده.", fix: "آینه = زاویه‌ی `−θ` **و** toggle محور؛ تست‌های Mirror را اجرا کنید." },
      { error: "نقطه‌ی Radial در جای نادرست می‌نشیند", cause: "محور (`Axis`) صفر مانده است.", fix: "محور را با مرکز بوم مقدار دهید؛ پیش‌فرض (۰،۰) است." },
      { error: "dabهای Catch-up هرگز دیده نمی‌شوند", cause: "پس از `commit` به GPU فرستاده شده‌اند.", fix: "`EnqueueDabs` پیش از commit در `EndStroke` (در کد هست)." },
    ],
    debug: [
      "برای دیدن stabilizer: Spacing را بزرگ کنید تا هر dab دیده شود و مسیر خام را جداگانه با خط نازک رسم کنید.",
      "برای symmetry: نوک تصویری شبیه حرف «F» بسازید؛ آینه و چرخش را با چشم بررسی کنید.",
    ],
  },
  projectManagement: {
    title: "تقسیم درس ۱۵ و بدهی باقی‌مانده",
    points: [
      "**تصمیم**: درس ۱۵ دو بخش شد. ۱۵الف (همین درس) = smoothing + symmetry. ۱۵ب = wet edges، build-up، noise، protect texture، brush pose، blend mode (blend mode به لایه‌ها وابسته است).",
      "**ADR-0012**: «symmetry روی dab و در Core، نه در GPU». پیامد: N برابر dab.",
      "**ریسک**: `Axis` پیش‌فرض (۰،۰) است؛ UI باید آن را با مرکز سند مقدار دهد (انجام نشد).",
    ],
    example: {
      path: "commands/15-git.sh",
      lang: "bash",
      snippetOnly: true,
      code: r`
git switch -c feature/15a-smoothing-symmetry
git add -A && git commit -m "test: stabilizer and symmetry"
git add -A && git commit -m "feat(core): StrokeSession (stabilizer, symmetry expand)"
git add -A && git commit -m "feat(wpf): use StrokeSession; assist panel"
node scripts/course.mjs figures 15
git tag lesson-15
`,
    },
  },
  exercises: [
    {
      q: "با L=۴۰ و گام ۴ پیکسل، تأخیر پایدار چقدر است؟",
      answer: "`4/(e^0٫1 − 1) = 4/0٫10517 ≈ 38٫03` پیکسل (کمی کمتر از ۴۰).",
    },
    {
      q: "آینه‌ی قطری (حول خط y=x) را چگونه اضافه می‌کنید؟",
      hint: "بازتاب = چرخش + flip.",
      answer: "موقعیت: `(x, y) → (cx + (y−cy), cy + (x−cx))`؛ زاویه: `θ' = π/2 − θ` و flip یک محور محلی (مثل بخش اثبات). باید با تست نوک نامتقارن (مثل `MirrorVertical…`) اثبات شود. نوشته نشده و آزمایش نشده است.",
    },
    {
      q: "چرا stabilizer فشار را هموار نمی‌کند؟",
      answer: "فشار منحنی/هموارساز خودش را دارد (`PressureSmoother` درس ۴)؛ دو هموارساز روی هم تأخیر را جمع می‌کنند.",
    },
    {
      q: "چرا `Expand` پس از `DabPipeline` اجرا می‌شود و نه پیش از آن؟",
      answer: "اگر پیش از آن بود، هر کپی jitter مستقل می‌گرفت (اندازه/رنگ متفاوت) و تقارن شکسته می‌شد؛ همچنین `Index` dab عوض می‌شد و تکرارپذیری با seed به هم می‌خورد.",
    },
  ],
  resources: [
    { title: "Photoshop — Smoothing و Painting symmetry (helpx با ابزار این محیط باز نشد: 403)", url: "https://helpx.adobe.com/photoshop/using/painting-symmetry.html", kind: "official", verified: false },
    { title: "Reflection (mathematics) — Wikipedia (ماتریس بازتاب و ترکیب با چرخش)", url: "https://en.wikipedia.org/wiki/Reflection_(mathematics)", kind: "community", verified: false },
  ],
  dotnetNotes: [
    { version: "10", feature: "کلیدواژه‌ی `field` در property (C# 14)", usedWhere: "`StrokeAssist.SmoothingLength` و `RadialCount` با clamp در setter", url: "https://learn.microsoft.com/en-us/dotnet/csharp/whats-new/csharp-14" },
  ],
};
