import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson15b.code";

const r = String.raw;
/** فایل کامل و کامپایل‌شده‌ی درس (از lesson15b.code.ts) با یادداشت اختیاری. */
const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson15b: Lesson = {
  id: "15b-engine-hooks",
  order: 15.1,
  title: "۱۵ب — Refactor: سه نقطه‌ی الحاق برای ورودی، زمان و کل ضربه",
  subtitle: "بررسی اینکه انجین براش از همه‌ی پارامترهای نقشه پشتیبانی می‌کند یا نه؛ سه رابط `IInputFilter`، `IHeldDabSource` و `IStrokeAlphaFilter`، و `ParameterSet.With<T>()`",
  minutes: 90,
  tags: ["refactor", "extension point", "IInputFilter", "IHeldDabSource", "IStrokeAlphaFilter", "StrokeSession.Tick", "ParameterSet"],
  problem: {
    story: [
      "پیش از نوشتن «سایر پارامترها» (wet edges، build-up، noise، protect texture، brush pose) باید صادقانه بپرسیم: **آیا معماری فعلی از این‌ها پشتیبانی می‌کند؟** پاسخ را با خواندن کد درس ۱۵ دادیم، نه حدس.",
      "انجین تا اینجا یک الگوی واحد دارد: `StrokePoint ← StrokeInterpolator ← DabPipeline (مرحله‌های Order) ← Dab ← رندر`. هر پارامتر فقط می‌تواند **یک dab را در لحظه‌ی ساخت** تغییر دهد (`Apply(ref DabDraft, in DabContext)`). همه‌ی گروه‌های ۱ تا ۸ نقشه (نوک، Shape Dynamics، کنترل‌ها، Scatter، Transfer، Color، Texture، Dual) و Smoothing/Symmetry با همین الگو یا در `StrokeSession` جا شدند.",
      "سه مورد از پارامترهای باقی‌مانده در این الگو **جا نمی‌شوند**: (۱) Brush Pose باید **ورودی خام** (فشار/tilt/چرخش) را پیش از هر محاسبه عوض کند، ولی `DabContext` فقط‌خواندنی است و نقطه‌ی ورودی‌ای وجود ندارد. (۲) Build-up باید وقتی **زمان می‌گذرد و قلم حرکت نمی‌کند** dab بسازد، ولی `StrokeSession` فقط با رویداد حرکت کار می‌کند و هیچ ساعتی ندارد. (۳) Wet Edges تابعی از **همسایگی پیکسل‌های کل ضربه** است، نه یک dab؛ در خط‌لوله جایی برای «پس از ضربه» نیست.",
      "نتیجه: طبق قاعده‌ی دوره، **اول یک درس Refactor**. هدف: سه نقطه‌ی الحاق کوچک بسازیم، بدون اینکه رفتار هیچ براش موجود تغییر کند (با تنظیمات پیش‌فرض خروجی باید دقیقاً قبلی باشد).",
    ],
    goals: [
      "جدول صادقانه‌ی «کدام پارامتر نقشه با معماری فعلی جا می‌شود؟»",
      "رابط‌های `IInputFilter`، `IHeldDabSource`، `IStrokeAlphaFilter` و `AlphaPlane`.",
      "`ParameterSet.With<T>()`: پیدا کردن گروه‌ها بر اساس «قابلیت» با کش و ترتیب قطعی.",
      "`StrokeSession.Tick(seconds, …)`: زمان به‌صورت عدد وارد می‌شود، نه از ساعت سیستم (قابل تست).",
      "`CpuStrokeRaster.FinalAlpha()`: مرجع CPU برای فیلتر کل ضربه.",
      "۱۱ تست جدید؛ هیچ تست قبلی تغییر نکند.",
    ],
  },
  prerequisites: ["درس ۶ (`IBrushParameter`، `ParameterSet`، `DabPipeline`)", "درس ۱۲ (سقف Opacity و `CpuStrokeRaster`)", "درس ۱۵ (`StrokeSession`)"],
  solutions: [
    {
      name: "راه‌حل الف: هر پارامتر جدید یک `if` در `StrokeSession` / `CpuStrokeRaster` / رندرر",
      description: "برای wet edges، build-up و pose مستقیم در کلاس‌های موجود شرط بنویسیم (`TryGet<WetEdges>()` و ...).",
      pros: ["سریع‌ترین راه برای سه پارامتر امروز", "هیچ رابط جدیدی لازم نیست"],
      cons: ["هر پارامتر بعدی یعنی ویرایش موتور (مخالف قرارداد «افزودن پارامتر = یک کلاس»)", "پیش‌نمایش، کامیت و CPU هر کدام باید جداگانه از وجود پارامتر خبر داشته باشند", "تست‌پذیری ضعیف: برای تست باید پارامتر واقعی ساخت"],
    },
    {
      name: "راه‌حل ب: سه رابط «قابلیت» کوچک؛ هر گروه پارامتر هر تعداد از آن‌ها را اضافه پیاده می‌کند",
      description: "`IInputFilter` (پیش از stabilizer)، `IHeldDabSource` (زمان)، `IStrokeAlphaFilter` (پس از ضربه). موتور فقط رابط‌ها را می‌شناسد، نه کلاس‌های مشخص.",
      pros: ["پارامتر جدید با یک کلاس + پنل کار می‌کند؛ موتور بعداً عوض نمی‌شود", "هر رابط را می‌توان با کلاس آزمایشی (fake) تست کرد، بدون پارامتر واقعی", "ترتیب قطعی (به ترتیب Key) و کش‌شده"],
      cons: ["سه رابط جدید برای یاد گرفتن", "فیلتر کل ضربه فقط مرجع CPU است؛ دوقلوی GPU هنوز باید دستی (در شیدر) هماهنگ شود (بخش «محدودیت»)"],
      chosen: true,
    },
    {
      name: "راه‌حل پ: همه‌چیز را به یک «گراف پردازش» عمومی ببریم (مثل node graph)",
      description: "مراحل ورودی، dab، پس‌ضربه و زمان همگی گره‌های یک گراف با زمان‌بند مشترک باشند.",
      pros: ["انعطاف‌پذیرترین"],
      cons: ["برای یک نرم‌افزار آموزشی بیش‌ازحد بزرگ؛ تست و اشکال‌یابی سخت‌تر", "هزینه‌ی کارایی مسیر داغ (هر dab)"],
    },
  ],
  decision:
    "راه‌حل ب. سه نقطه‌ی الحاق دقیقاً همان سه خلأی هستند که در بررسی معماری پیدا شد؛ بیشتر از آن اضافه نشد (YAGNI). تصمیم مهم دیگر: ترتیب اجرای hookها فقط «بر اساس Key» است (قطعی)، چون امروز از هر نوع فقط یک گروه داریم؛ اگر دو گروه هم‌نوع ترتیب خاص خواستند، یک `Order` به رابط اضافه می‌کنیم (بدهی ثبت‌شده).",
  design: {
    text: [
      "**بررسی ظرفیت معماری (نتیجه‌ی خواندن کد):** ✅ جا می‌شود با خط‌لوله‌ی موجود: شکل نوک (گرد، مربع، تصویر)، size، hardness، roundness، angle، flip، spacing، درون‌یابی؛ Shape Dynamics و jitterها؛ منابع کنترل و منحنی پاسخ؛ Scattering؛ Transfer؛ Color Dynamics؛ Texture؛ Dual Brush؛ smoothing و symmetry (در `StrokeSession`). ❌ جا نمی‌شود: Brush Pose (ورودی)، Build-up (زمان)، Wet Edges (کل ضربه). ⚠️ نیاز به دو کار جدا: Noise (یک فیلد جدید در `Dab`، الگوی درس ۱۱–۱۴)، Protect Texture (منطق انتخاب براش، نه پیکسل). ⏳ Blend Mode به لایه‌ها وابسته است (درس ۱۷–۱۸) و عمداً عقب افتاد. ⏳ «ساخت براش از انتخاب» منتظر درس انتخاب (۲۱) است.",
      "**IInputFilter** — `StrokePoint Filter(StrokePoint)`. اجرا: روی هر نمونه‌ی خام، **پیش از** stabilizer. دلیل: pose باید قبل از هموارسازی و قبل از `Interpolator` اعمال شود تا فشار ثابت واقعاً ثابت باشد (اگر بعد از stabilizer بود، `lerp` فشار بین نمونه‌ها هنوز مقدار خام را می‌دید).",
      "**IHeldDabSource** — `RatePerSecond` و `DelaySeconds`. `StrokeSession.Tick(dt)` زمان را جمع می‌کند: `idle += dt`؛ اگر `idle > Delay` آنگاه `owed += min(dt, idle − Delay) × Rate` و `floor(owed)` dab در همان موقعیت ساخته می‌شود (حداکثر ۳۲ در هر Tick؛ باقی‌مانده‌ی بیش از ۱ دور ریخته می‌شود تا پس از یک وقفه‌ی طولانی «انفجار» dab نداشته باشیم). حرکت بیش از ۰٫۵ پیکسل `idle` و `owed` را صفر می‌کند. هر dab نگه‌داشته `Index` تازه می‌گیرد، پس jitterهایش جدید و تکرارپذیرند.",
      "**IStrokeAlphaFilter** — `Apply(AlphaPlane)` روی صفحه‌ی آلفای نهایی. ترتیب: dabها → سقف Opacity (درس ۱۲) → **فیلترهای کل ضربه** → Opacity براش (کامیت). فیلتر فقط آلفا را عوض می‌کند؛ رنگ هم‌نسبت با آن مقیاس می‌شود (`filterScale = α_بعد / α_قبل`).",
      "**`ParameterSet.With<T>()`**: همه‌ی گروه‌هایی که رابط `T` را هم پیاده کرده‌اند، مرتب بر حسب `Key` (ترتیب قطعی)، در یک `Dictionary<Type, object>` کش می‌شود و با `Set` یا ساخت گروه جدید پاک می‌شود. بعد از اولین فراخوانی بدون تخصیص حافظه است (روی مسیر هر نمونه‌ی ورودی اجرا می‌شود). مانند `Stages`، thread-safe نیست: هر ضربه کپی خودش (`Clone`) را دارد.",
      "**حفظ رفتار قبلی**: بدون هیچ گروه hook، `With<T>()` آرایه‌ی خالی می‌دهد، `Tick` صفر برمی‌گرداند و `FinalAlpha` برابر آلفای مؤثر قبلی است. تست‌های `…_Disabled_…` همین را با خروجی دقیقاً برابر می‌سنجند.",
      "**محدودیت (صادقانه)**: `IStrokeAlphaFilter` فقط مرجع CPU را باز می‌کند؛ GPU هنوز باید شیدر همان فرمول را داشته باشد (درس ۱۵پ). پس برای «کل ضربه» افزودن پارامتر بدون تغییر رندرر ممکن نیست؛ فقط تغییر محدود و مشخص است. این را عمداً پنهان نمی‌کنیم.",
    ],
    diagram: r`
 raw StrokePoint
      |
      v
 IInputFilter*  --->  PositionStabilizer ---> StrokeInterpolator ---> DabPipeline (Order 100..700) ---> SymmetryMath ---> List<Dab> ---> GPU
 (Brush Pose)                                      ^
                                                   | EmitHeld()
 StrokeSession.Tick(dt) --- IHeldDabSource* (Build-up) ... idle time > Delay -> dabs at the last position

 stroke buffer --> opacity ceiling --> IStrokeAlphaFilter* (Wet Edges) --> brush Opacity --> canvas
                                       (CPU: FinalAlpha, GPU: same formula in 2 shaders)

 * = found with ParameterSet.With<T>(), cached, sorted by Key
`,
    diagramCaption: "سه نقطه‌ی الحاق جدید (ستاره‌دار). مسیر قبلی دست‌نخورده می‌ماند.",
  },
  steps: [
    {
      title: "گام ۱ — رابط‌ها و AlphaPlane",
      body: [
        "یک فایل کوچک: سه رابط و `AlphaPlane`. `AlphaPlane.At` بیرون از صفحه صفر برمی‌گرداند (رنگ بیرون از بوم وجود ندارد)؛ فیلترهای همسایگی بعداً به همین تکیه می‌کنند.",
      ],
      files: [f("src/PaintApp.Core/Brushes/Engine/StrokeHooks.cs", "جدید")],
    },
    {
      title: "گام ۲ — ParameterSet.With<T>()",
      body: [
        "فقط دو خط به `Get`/`Set` اضافه شد (پاک‌کردن کش) و متد `With<T>`. این تنها تغییر در مدل پارامتر است؛ `IBrushParameter`، `Stages` و `DabPipeline` دست‌نخورده‌اند.",
      ],
      files: [f("src/PaintApp.Core/Brushes/Engine/Parameters.cs", "تغییر: `_capabilities` و `With<T>()`")],
    },
    {
      title: "گام ۳ — StrokeSession و Interpolator",
      body: [
        "`StrokeSession` اکنون: فیلتر ورودی ← stabilizer ← interpolator ← symmetry، و `Tick`. `StrokeInterpolator.EmitHeld` یک dab در آخرین موقعیت می‌سازد (بدون جابه‌جایی؛ `Index` جلو می‌رود).",
        "ثابت‌های طراحی ما: آستانه‌ی حرکت ۰٫۵ پیکسل، سقف ۳۲ dab در هر Tick. هر دو «طراحی ما» هستند؛ از Photoshop نیامده‌اند.",
      ],
      files: [
        f("src/PaintApp.Core/Brushes/StrokeSession.cs", "تغییر: `ApplyInputFilters`، `Tick`، ردگیری حرکت"),
        f("src/PaintApp.Core/Brushes/StrokeInterpolator.cs", "تغییر: فقط `EmitHeld` اضافه شد"),
      ],
      callouts: [{ kind: "warn", title: "زمان را از بیرون بدهید", text: "`Tick` از `DateTime.Now` استفاده نمی‌کند. UI زمان سپری‌شده را می‌دهد (درس ۱۵پ با `DispatcherTimer`). به همین دلیل تست‌ها بدون `Thread.Sleep` و کاملاً قطعی‌اند." }],
    },
    {
      title: "گام ۴ — مرجع CPU: FinalAlpha و ToRgba",
      body: [
        "`CpuStrokeRaster.Draw` فیلترهای فعال را از `brush.Parameters.With<IStrokeAlphaFilter>()` می‌گیرد. `FinalAlpha()` آلفای مؤثر (پس از سقف) را کپی می‌کند و فیلترها را اجرا می‌کند؛ `ToRgba` رنگ را با نسبت آلفای بعد به قبل مقیاس می‌دهد. بدون فیلتر، نسبت ۱ است و خروجی مثل قبل.",
      ],
      files: [f("src/PaintApp.Core/Preview/CpuStrokeRaster.cs", "تغییر: `_filters`، `FinalAlpha()`، `ToRgba` با `filterScale`")],
    },
    {
      title: "گام ۵ — تست با کلاس‌های آزمایشی (fake)",
      body: [
        "برای هر رابط یک گروه پارامتر کوچک داخل خود فایل تست ساخته‌ایم (`FixedPressure`، `Hold`، `HalveAlpha`). این‌ها ثابت می‌کنند که نقطه‌های الحاق **مستقل از پارامترهای واقعی** کار می‌کنند. اعداد زمان عمداً توان دو هستند (۰٫۱۲۵ و ۰٫۲۵) تا مقایسه‌ی اعشاری دقیق باشد.",
      ],
      files: [f("tests/PaintApp.Core.Tests/StrokeHooksTests.cs", "جدید: ۱۱ تست")],
    },
  ],
  changes: [
    "جدید: `StrokeHooks.cs` (سه رابط + `AlphaPlane`).",
    "تغییر: `Parameters.cs` (فقط `With<T>`)، `StrokeSession.cs` (فیلتر ورودی، `Tick`)، `StrokeInterpolator.cs` (`EmitHeld`)، `CpuStrokeRaster.cs` (`FinalAlpha`).",
    "بدون تغییر: `DabPipeline`، `Dab`، `BrushRenderer`، همه‌ی پارامترهای موجود، همه‌ی تست‌های قبلی.",
    "تست: ۲۰۱ → ۲۱۲.",
  ],
  testing: {
    manual: [
      "(ویندوز، آزمایش نشده) این درس رفتار دیداری ندارد؛ اگر براش‌های قبلی هنوز مثل قبل رسم می‌شوند، refactor موفق بوده است.",
    ],
    automated: [
      "`StrokeHooksTests` (۱۱ تست): `With<T>` (فیلتر، کش، جدایی کلون‌ها)، فیلتر ورودی خاموش = بدون تغییر / روشن = اثر پیش از خط‌لوله، `Tick` (تأخیر، نرخ، ریست با حرکت، تکرارپذیری، سقف)، فیلتر آلفا (تغییر `FinalAlpha`، هویت در حالت خاموش).",
      "مجموع: ۲۱۲ تست اجراشده، همه موفق (عدد از `verification.json`).",
    ],
    commonErrors: [
      { error: "`With<T>()` پس از اضافه کردن یک گروه جدید آن را نشان نمی‌دهد", cause: "کش پاک نشده است.", fix: "`Get`/`Set` باید `_capabilities.Clear()` را صدا بزنند (در کد هست؛ تست `With_ReturnsOnlyMatchingGroups_…`)." },
      { error: "dabهای نگه‌داشته پس از یک وقفه‌ی طولانی یک‌باره زیاد می‌شوند", cause: "`owed` بدون سقف انباشته شد.", fix: "سقف ۳۲ در هر Tick و `owed = min(owed − count, 1)`." },
      { error: "فیلتر ورودی فشار را عوض می‌کند ولی اندازه‌ی dab تغییر نمی‌کند", cause: "فیلتر پس از `Interpolator` اجرا شده بود.", fix: "فیلترها را پیش از stabilizer در `Begin` و `Extend` اجرا کنید (تست `InputFilter_Enabled_ActsBeforeTheDabPipeline`)." },
    ],
    debug: [
      "برای دیدن ترتیب hookها در یک ضربه، موقتاً در `ApplyInputFilters` نام `filters[i].GetType().Name` را لاگ کنید.",
      "اگر `Tick` چیزی نمی‌سازد، سه شرط را بررسی کنید: ضربه فعال است؟ گروه `Enabled` است؟ `idle > Delay`؟",
    ],
  },
  projectManagement: {
    title: "Refactor بدون تغییر رفتار",
    points: [
      "**قاعده**: در یک commit فقط ساختار عوض شود و در commit دیگر رفتار. این درس فقط ساختار است؛ تست‌های درس ۱ تا ۱۵ بدون تغییر سبز ماندند.",
      "**ADR-0013**: «قابلیت‌ها با رابط، پیدا کردن با `With<T>()`». پیامد: هر رابط جدید یعنی یک فهرست کش‌شده‌ی دیگر.",
      "**بدهی ثبت‌شده**: ترتیب hookها فقط بر اساس Key است؛ دوقلوی GPU فیلتر کل ضربه دستی است.",
    ],
    example: {
      path: "commands/15b-git.sh",
      lang: "bash",
      snippetOnly: true,
      code: r`
git switch -c refactor/15b-engine-hooks
git add -A && git commit -m "refactor(core): IInputFilter, IHeldDabSource, IStrokeAlphaFilter, ParameterSet.With"
git add -A && git commit -m "test: hooks with fake parameters"
git tag lesson-15b
`,
    },
  },
  exercises: [
    {
      q: "چرا `Tick` زمان را به‌صورت آرگومان می‌گیرد و خودش ساعت نمی‌خواند؟",
      answer: "تست قطعی (بدون خواب)، بازپخش ضربه با همان زمان‌ها، و جدا نگه داشتن Core از وابستگی به ساعت/Dispatcher (Core به WPF وابسته نیست).",
    },
    {
      q: "با `Rate=8` و `Delay=0.25`، پس از ۰٫۷۵ ثانیه ایستادن چند dab نگه‌داشته ساخته شده است؟",
      hint: "فقط زمان پس از تأخیر حساب می‌شود.",
      answer: "(۰٫۷۵ − ۰٫۲۵) × ۸ = ۴ dab (اگر Tickها ریز باشند و خطای اعشاری نباشد).",
    },
    {
      q: "برای افزودن «ترتیب» بین دو `IInputFilter` چه چیز را عوض می‌کنید؟",
      answer: "یک ویژگی `int InputOrder` به رابط اضافه کنید و `With<T>` را با یک `keySelector` مرتب کنید؛ تست `With_…` باید ترتیب را بسنجد. (آزمایش نشده)",
    },
  ],
  resources: [
    { title: "DispatcherTimer — Microsoft Learn (برای تغذیه‌ی Tick در درس ۱۵پ؛ صفحه خوانده شد)", url: "https://learn.microsoft.com/en-us/dotnet/api/system.windows.threading.dispatchertimer", kind: "official", verified: true },
  ],
  dotnetNotes: [],
  dotnetNoNewNote: "این درس از قابلیت تازه‌ی .NET 10/11 استفاده نکرد؛ فقط C# معمولی (رابط، generic، collection expression).",
};
