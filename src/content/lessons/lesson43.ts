import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson43.code";

const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson43: Lesson = {
  id: "43-pen-channels",
  order: 43,
  title: "کانال‌های قلم، Initial Direction و Stylus Wheel: منبع کنترل تازه بدون بازنویسی انجین",
  subtitle:
    "جدول وضعیت می‌گفت «Initial Direction و Stylus Wheel ❌» و «tilt و چرخش قلم ✅ (قلم واقعی آزموده نشده)». ممیزی این درس نشان داد جمله‌ی دوم خوش‌بینانه بود: تابع خواندن tilt و چرخش از درس ۸ هیچ‌جا صدا زده نمی‌شد. این درس قلم را واقعاً به انجین وصل می‌کند، دو منبع کنترل تازه می‌افزاید و سوئیچ بسته‌ی منابع را به جدولی تبدیل می‌کند که منبع بعدی را بدون دست‌زدن به انجین می‌پذیرد.",
  minutes: 90,
  tags: ["control source", "Initial Direction", "Stylus Wheel", "pen tilt", "pen rotation", "registry", "seed", "WPF stylus", "core-tested", "mutation test"],
  problem: {
    story: [
      "**وضعیت:** در درس ۸ منبع‌های `Pressure`، `Tilt`، `PenRotation`، `Direction` و `Fade` ساخته شدند و تست شدند، ولی تستشان با `StrokePoint` دست‌ساز بود. پنجره‌ی اصلی فقط `PressureFactor` را از `StylusPoint` می‌خواند و `new StrokePoint(canvas, pressure)` می‌ساخت. یعنی **با قلم واقعی Tilt و PenRotation همیشه صفر بودند** و تنها راه چرخاندنشان «Brush pose» بود. تابع `StylusPointReader.ReadTiltAndRotation` نوشته شده بود و کسی صدایش نمی‌زد؛ این را با `grep` پیدا کردیم، نه با اجرا روی ویندوز.",
      "**یک اشکال کوچک‌تر در همان محل:** نقطه‌ی پایان هر ضربه همیشه `new StrokePoint(canvas, 1f)` بود؛ یعنی آخرین پاره‌خط به سمت «فشار ۱، بدون tilt» درون‌یابی می‌شد، حالتی که هیچ‌کس نگرفته بود.",
      "**آنچه Adobe می‌گوید:** در مرجع رسمی «Photoshop brush dynamics reference» برای زاویه (Angle) گزینه‌های Control این‌هاست: Off، Fade، Pen Pressure، Pen Tilt، Stylus Wheel، Rotation، **Initial Direction** («زاویه بر پایه‌ی جهت اولیه‌ی ضربه») و **Direction** («بر پایه‌ی جهت جاری ضربه»). برای اندازه: Pen Pressure، Pen Tilt و Stylus Wheel. Adobe هیچ فرمول داخلی نمی‌دهد؛ **همه‌ی فرمول‌های این درس «طراحی ما»ست.** (متن صفحه از نتیجه‌ی ابزار جستجو بازیابی شد؛ صفحه‌ی کامل جداگانه باز نشد.)",
      "**بررسی معماری (خواسته‌ی دوره):** همه‌ی ده گروه نقشه‌ی براش از قبل یک درس و پارامتر دارند و ۱۲۳۵ تست پیشین پس از این تغییر هم سبزند؛ پس درس refactor جداگانه لازم نبود. ولی یک نقص ساختاری هست: `ControlSources.Read` یک `switch` بسته بود؛ هر منبع تازه یعنی ویرایش فایل مرکزی و هیچ افزونه‌ای نمی‌توانست منبع بیفزاید. این درس همان را در گام ۲ و با «تست برابری با سوئیچ قدیمی» اصلاح می‌کند، پیش از افزودن منبع تازه.",
    ],
    goals: [
      "کانال تازه‌ی `Wheel` در `StrokePoint` و ساختار `PenSample` (چهار کانال دستگاه) که از `StylusPoint` تا `DabContext` بی‌افت می‌رسند، به‌همراه درون‌یابی در هر دو مسیر مستقیم و هموار.",
      "منبع کنترل `InitialDirection` با `InitialDirectionTracker` (قفل پس از ۴ پیکسل، طراحی ما) و `Wheel`؛ هر دو برای هر `DynamicValue` (اندازه، زاویه، گردی، opacity، flow، رنگ و ...) بی‌هیچ تغییر دیگر کار می‌کنند.",
      "جدول `ControlSources` با `Register/Unregister/IsRegistered` به‌جای `switch`: منبع بعدی = یک مقدار enum + یک خط ثبت؛ با تست برابری ۲۰۰۰ زمینه‌ی تصادفی با سوئیچ قدیمی و تست هم‌زمانی.",
      "`BrushPose` با `OverrideWheel` و `Wheel` تا با ماوس هم بشود براشِ کنترل‌شده با چرخ را آزمود؛ پنل Brush pose دو خط تازه گرفت.",
      "اتصال واقعی به پنجره: `StylusPointReader.ReadPen` و `Describe`، `PenText` در نوار وضعیت (P، T، R، W و tooltip توانایی‌های دستگاه)، و درست‌کردن نقطه‌ی پایان ضربه.",
      "SelfCheck پانزدهم `pen-controls`، مورد ۴۳ چک‌لیست ویندوز، دو تصویر قبل/بعد با مرجع CPU و ۱۶ جهش.",
    ],
  },
  prerequisites: [
    "درس‌های ۴ (درون‌یابی ضربه)، ۶ (`BrushParameter`، `DabContext`)، ۸ (`DynamicValue` و منابع کنترل) و ۹ (Shape Dynamics)",
    "درس ۱۵پ (`BrushPose`، `IInputFilter`)، ۱۶ (پریست‌ها) و ۳۵ب (`SelfCheck`، `ManualChecklist`)",
    "درس ۳۴ (`StrokeWorker`) برای اینکه بدانید نقطه‌ها از کدام مسیر به انجین می‌رسند",
  ],
  solutions: [
    {
      name: "راه‌حل الف: دو مقدار enum و دو شاخه‌ی تازه در همان `switch`",
      description: "ساده‌ترین کار: `InitialDirection` و `Wheel` را به enum اضافه کنیم و دو خط به `switch` بیفزاییم.",
      pros: ["کمترین کد", "همان سبک درس ۸"],
      cons: ["منبع بعدی هم دوباره ویرایش فایل مرکزی است", "افزونه یا تست نمی‌تواند منبع موقتی بسازد", "هیچ تضمینی نیست که شاخه‌ی تازه شاخه‌های قدیمی را نشکند"],
    },
    {
      name: "راه‌حل ب: جدول خواننده‌ها (`ControlReader`) + enum برای نام",
      description: "هر منبع یک نماینده (delegate) خالص است که در آرایه‌ای به اندیس مقدار enum ثبت می‌شود. `Read` فقط اندیس می‌زند. enum می‌ماند چون پریست‌ها **نام** منبع را ذخیره می‌کنند و ویرایشگر WPF از `Enum.GetValues` پر می‌شود.",
      pros: ["منبع تازه = یک مقدار enum + یک خط `Register`", "تست می‌تواند منبع موقت ثبت و حذف کند", "برابری با سوئیچ قدیمی را می‌شود با تست ثابت کرد", "ویرایشگر و پریست بدون تغییر کار می‌کنند"],
      cons: ["یک فراخوانی غیرمستقیم به‌جای `switch` (اندازه‌گیری نشد)", "شناسه‌ی ثبت‌شده‌ی بیرون از enum در پریست ذخیره نمی‌شود (طراحی ما؛ بدهی)"],
      chosen: true,
    },
    {
      name: "راه‌حل ج: رابط `IControlSource` با نام رشته‌ای در پریست",
      description: "منبع‌ها اشیایی با نام رشته‌ای باشند و پریست نام را ذخیره کند؛ enum حذف شود.",
      pros: ["کامل‌ترین مدل افزونه", "شناسه‌ی عددی لازم نیست"],
      cons: ["`PresetCodec` و ویرایشگر باید بازنویسی شوند", "همه‌ی تست‌ها و پریست‌های ذخیره‌شده‌ی قبلی باید مهاجرت شوند", "برای دو منبع تازه زیادی بزرگ است"],
    },
  ],
  decision:
    "راه‌حل ب. دلیل: همان فایده‌ی «افزودن بدون بازنویسی» را می‌دهد و پریست‌های موجود و ویرایشگر را دست‌نخورده می‌گذارد؛ جدول را هم با یک تست برابری روی سوئیچ قدیمی (که در فایل تست نگه داشته شده) ثابت می‌کنیم. ج را برای وقتی می‌گذاریم که بخواهیم منبع را از افزونه‌ی بیرونی بخوانیم. **مقایسه‌ی CPU و GPU برای Initial Direction:** مقدار کنترل هنگام ساخت `Dab` روی CPU حل می‌شود و رسترایزر (مرجع CPU یا GPU) فقط زاویه‌ی نهایی را می‌گیرد؛ پس شیدر تازه‌ای لازم نیست. این را از ساختار کد نتیجه گرفتیم و **مسیر GPU اجرا نشده است.** اگر روزی ساخت dab به GPU برود، `InitialDirectionTracker` باید به‌صورت یک uniform برای هر ضربه به آن‌جا برود.",
  design: {
    text: [
      "**کانال‌ها (طراحی ما):** `Pressure ∈ [0,1]`، `Tilt ∈ [0,1]` (۰ = عمود، ۱ = خوابیده)، `Rotation ∈ [0, 2π)` رادیان، `Wheel ∈ [0,1]`. دستگاهی که کانالی را گزارش نمی‌کند مقدار «ماوس» می‌گیرد: فشار ۱، tilt ۰، چرخش ۰، **چرخ ۱** (اثر کامل؛ مانند فشار ماوس). `PenSample.Sanitized()` بازه‌ها را بریده و `NaN`/بی‌نهایت را به مقدار ماوس برمی‌گرداند. توجه: `default(PenSample)` همه‌ی کانال‌ها را صفر می‌کند (فشار ۰!)؛ پس `PenSample.Mouse` را صریح می‌سازیم. تست این اشتباه را در همین درس گرفت.",
      "**فرمول کنترل:** منبع‌ها مقدار خام `c ∈ [0,1]` می‌دهند. `Wheel: c = clamp(w, 0, 1)`. `InitialDirection: c = frac(θ₀ / 2π)` که `θ₀` رادیان است و `frac` برای منفی‌ها هم در [0,1) می‌ماند (−π/2 ← ۰٫۷۵). سپس همان فرمول درس ۸: ضریب `f = Min + (1 − Min)·curve(c)·(1 − J·u)`، و برای زاویه `Δθ = 2π·curve(c) + π·J·(2u−1)`. هیچ‌یک از این‌ها عوض نشد.",
      "**`θ₀` چگونه ساخته می‌شود (طراحی ما):** تا وقتی طول قوس ضربه به `L = 4` پیکسل نرسیده، `θ₀` برابر جهت آخرین پاره‌خط است؛ در همان گام که طول قوس به `L` رسید (`≥`) قفل می‌شود و تا پایان ضربه ثابت می‌ماند. چرا قفل دیرتر از اولین پیکسل؟ لرزش یک‌پیکسلی ماوس نباید زاویه‌ی کل ضربه را تعیین کند. کتاب «Photoshop CS2 Bible» می‌نویسد Photoshop حدود ۲ پیکسل پس از شروع قفل می‌کند؛ Adobe عددی مستند نکرده؛ پس ۴ انتخاب ماست نه کپی. **اولین dab (index صفر)** پیش از هر حرکت ساخته می‌شود و `θ₀ = 0` دارد؛ این نقطه‌ضعف را ثبت می‌کنیم.",
      "**ترتیب در pipeline و اثر متقابل:** نمونه‌ی دستگاه ← `BrushPose.Filter` (Order 50؛ کانال‌های انتخاب‌شده را با عدد ثابت عوض می‌کند، حالا شامل چرخ) ← `StrokeInterpolator` (کانال‌ها را روی پاره‌خط خطی درون‌یابی می‌کند: فشار، tilt و چرخ با `float.Lerp`، چرخش با `AngleMath.Lerp` که از کوتاه‌ترین قوس می‌رود؛ و `θ₀` را نگه می‌دارد) ← `DabContext` (فقط‌خواندنی؛ حالا `InitialDirection` هم دارد) ← پارامترها به ترتیب `Order` (نوک ۱۰۰، شکل ۲۰۰، ...) که هرکدام `ControlSources.Read` را از راه `DynamicValue` صدا می‌زنند ← منحنی پاسخ ← jitter ← کمینه. چون Pose پیش از درون‌یابی است، «Override wheel» یک مقدار ثابت در کل ضربه می‌دهد. jitter روی هر منبع سوار می‌شود (مثلاً زاویه با InitialDirection + jitter ۵۰٪ چرخش تصادفی دور زاویه‌ی ثابت می‌دهد).",
      "**تکرارپذیری:** هیچ منبع تازه‌ای از `Random` استفاده نمی‌کند؛ مقدار کنترل تابعی از `DabContext` است. اعداد تصادفی همچنان از `DabRandom` (seed + index + copy + channel) می‌آیند. قرارداد `ControlReader`: **تابع خالص**؛ هر منبع ثبت‌شده‌ی خارجی که از ساعت یا `Random.Shared` بخواند، بازپخش ضربه با seed را می‌شکند.",
      "**بازه‌ها:** شناسه‌ی منبع `1..255` (آرایه‌ی اندیس‌دار)؛ `Off = 0` قابل‌ثبت نیست و همیشه ۱ می‌دهد؛ شناسه‌ی ثبت‌نشده هم ۱ می‌دهد (مثل `_ => 1f` قبلی). `Wheel` در `BrushPose` بریده می‌شود به [0,1].",
    ],
    diagram: `دستگاه (StylusPoint / ماوس)
   │  StylusPointReader.ReadPen  →  PenSample(P, T, R, W)   (مقادیر نبوده = مقدار ماوس)
   ▼
BrushPose.Filter ── (اختیاری) P/T/R/W را با عدد ثابت عوض می‌کند
   ▼
StrokeInterpolator ── Lerp(P,T,W)  AngleLerp(R)  InitialDirectionTracker(θ₀)
   ▼
DabContext(Point, Direction, Distance, Index, Rng, Copy, InitialDirection)
   ▼
پارامتر براش (Order) → DynamicValue → ControlSources.Read(table[id]) → منحنی → jitter → Min
   ▼
Dab (زاویه، اندازه، ... نهایی) → رسترایزر CPU یا GPU`,
    diagramCaption: "مسیر چهار کانال قلم و θ₀ تا dab. فقط ستون‌های `StrokePoint` و `DabContext` و جدول `ControlSources` تغییر کردند؛ پارامترهای براش و رسترایزرها دست نخوردند.",
  },
  steps: [
    {
      title: "گام ۱ — کانال چرخ و `PenSample`",
      body: [
        "`StrokePoint` پنجمین مولفه‌ی `Wheel` را با مقدار پیش‌فرض ۱ گرفت. چون در انتهای فهرست و با پیش‌فرض است، هیچ فراخوانی قدیمی (`new StrokePoint(pos, p, t, r)`) تغییر نمی‌خواهد.",
        "`PenSample` چهار کانال دستگاه را بی‌موقعیت نگه می‌دارد تا پنجره‌ی WPF و هسته با یک نوع حرف بزنند. `ToPoint(position)` آن را به `StrokePoint` می‌برد و `PenReadout.Format` متن نوار وضعیت را (مستقل از فرهنگ، با `InvariantCulture`) می‌سازد؛ تست با فرهنگ `de-DE` که ممیز دهگان دارد این را می‌سنجد.",
        "**اشتباهی که تست گرفت:** نسخه‌ی اول `PenSample.Mouse` را `default` گذاشته بود. `default` یک struct همه‌ی فیلدها را صفر می‌کند و مقدارهای پیش‌فرض پارامترها فقط وقتی اعمال می‌شوند که سازنده را صدا بزنیم. نتیجه: با ماوس فشار ۰ و ضربه‌ها نامرئی می‌شدند. دو تست (`PenSample_Mouse_...` و `Readout_...`) آن را قرمز کردند؛ در جهش M13 هم همین اشتباه عمداً برمی‌گردد.",
      ],
      files: [f("src/PaintApp.Core/Input/StrokePoint.cs", "تغییر: کانال `Wheel`"), f("src/PaintApp.Core/Input/PenSample.cs", "جدید: `PenSample` و `PenReadout`")],
      callouts: [{ kind: "warn", title: "default(struct)", text: "مقدار پیش‌فرض پارامترهای سازنده‌ی `record struct` با `default(T)` یکی نیست. هر «حالت خنثی» را با یک عضو static صریح بسازید و تست کنید." }],
    },
    {
      title: "گام ۲ — از `switch` به جدول: `ControlSources` و `DabContext.InitialDirection`",
      body: [
        "`ControlSource` دو مقدار تازه **در انتها** گرفت (پریست‌ها نام را می‌نویسند، پس ترتیب مهم نیست؛ با این حال انتها امن‌تر است). `ControlReader` یک delegate با پارامتر `in DabContext` است تا ساختار بزرگ کپی نشود.",
        "جدول یک آرایه‌ی `ControlReader?[]` است. `Register` آرایه را **کپی و جایگزین** می‌کند (`Volatile.Write`) و `Read` آرایه را یک‌بار با `Volatile.Read` برمی‌دارد؛ پس خواننده هرگز جدول نیمه‌نوشته نمی‌بیند و روی مسیر داغ قفل نیست. قفل (`System.Threading.Lock`) فقط میان نویسنده‌ها است. نکته‌ی `Unregister`: منبع داخلی را نمی‌شود برداشت (`Enum.IsDefined`)، چون آن وقت `Read` یک منبع شناخته‌شده را بی‌صدا ۱ می‌داد.",
        "`DabContext` پارامتر هفتم `InitialDirection` را (با پیش‌فرض صفر) گرفت. تست `TheTable_AgreesWithTheOldSwitch_...` همان `switch` قدیمی را در فایل تست نگه داشته و روی ۲۰۰۰ زمینه‌ی تصادفی (فشار و tilt حتی بیرون بازه، چرخش‌های منفی، `FadeSteps` تصادفی) برابری را می‌سنجد؛ چون refactor بدون چنین تستی فقط یک «باور» است.",
      ],
      files: [
        f("src/PaintApp.Core/Brushes/Dynamics/ControlSource.cs", "تغییر: enum + جدول + `Register`"),
        f("src/PaintApp.Core/Brushes/Engine/DabDraft.cs", "تغییر: `DabContext.InitialDirection`"),
      ],
      callouts: [{ kind: "unverified", title: "هزینه‌ی جدول اندازه‌گیری نشد", text: "یک فراخوانی غیرمستقیم به‌جای `switch` در هر `Read`. ادعای «بدون اثر» نمی‌کنیم؛ `lab` درس ۴۲ می‌تواند baseline پیش و پس را مقایسه کند (تمرین ۴)." }],
    },
    {
      title: "گام ۳ — Initial Direction: `InitialDirectionTracker` و درون‌یاب",
      body: [
        "ردیاب یک `struct` کوچک است با `Observe(جهت پاره‌خط، طول قوس تا انتهای پاره‌خط)`؛ تا قفل، جهت آخرین پاره‌خط؛ از `≥ 4` پیکسل به بعد ثابت. درون‌یاب در `Walk` پس از محاسبه‌ی `_direction` و **پیش از ساخت dabهای آن پاره‌خط** `Observe` را صدا می‌زند؛ پس dabهای همان پاره‌خطی که قفل را می‌بندد هم جهت قفل‌شده را می‌گیرند. `Begin` ردیاب را `Reset` می‌کند تا ضربه‌ی دوم جهت ضربه‌ی اول را به ارث نبرد.",
        "در مسیر هموار (`PathInterpolation.Smooth`) پاره‌خط‌های ۳ پیکسلی از همان `Walk` می‌گذرند؛ پس دو پاره‌خط برای قفل کافی‌اند و کد دوم لازم نبود.",
        "تست «لرزش کوتاه‌تر از فاصله‌ی قفل»: ۲ پیکسل به راست و بعد مستقیم پایین. انتظار: قفل روی «پایین» می‌افتد و همه‌ی dabهای پایین (حتی اولین‌ها) زاویه‌ی π/2 دارند، در حالی‌که dabهای ۲ پیکسل اول زاویه ۰.",
      ],
      files: [
        f("src/PaintApp.Core/Brushes/Engine/InitialDirectionTracker.cs", "جدید"),
        f("src/PaintApp.Core/Brushes/StrokeInterpolator.cs", "تغییر: ردیاب، درون‌یابی چرخ در دو مسیر"),
      ],
      figures: [
        { src: "figures/l43-initial-direction.png", alt: "چپ: زاویه‌ی نوک با Direction دنبال منحنی؛ راست: با Initial Direction ثابت", caption: "چپ (قبل): Angle Control = Direction؛ نوک بیضی با هر پیچ می‌چرخد. راست (بعد): Initial Direction؛ زاویه‌ی ≈ ۴۶° همان چند پیکسل اول تا آخر می‌ماند (نقطه‌ی اول، پیش از حرکت، افقی است). تصویر با مرجع CPU ساخته شده، نه عکس برنامه." },
      ],
    },
    {
      title: "گام ۴ — چرخ در درون‌یاب و `BrushPose`",
      body: [
        "چرخ با همان `float.Lerp` فشار درون‌یابی می‌شود، هم در مسیر مستقیم و هم هموار. یک اشکال ظریف: وقتی نقطه‌ی تازه روی نقطه‌ی قبلی است (طول ۰)، درون‌یاب فقط `_last` را به‌روز می‌کند. اگر این به‌روزرسانی `Wheel` را فراموش کند، پاره‌خط بعدی از چرخ **قدیمی** شروع می‌شود؛ تست `AMoveWithoutDistance_StillUpdatesTheWheel` و جهش M5 همین را می‌گیرند.",
        "`BrushPose` دو ویژگی `OverrideWheel` و `Wheel` گرفت. چون `PresetCodec` با بازتاب (reflection) ویژگی‌ها را می‌خواند، پریست بدون هیچ تغییری آن‌ها را ذخیره می‌کند؛ تست رفت‌وبرگشت پریست همین را ثابت می‌کند (از جمله خود نام `InitialDirection` در JSON).",
        "پنل Brush pose در `FinishPanel.xaml` یک چک‌باکس و یک ParamSlider تازه گرفت (UI اجرا نشد).",
      ],
      files: [f("src/PaintApp.Core/Brushes/Dynamics/BrushPose.cs", "تغییر: `OverrideWheel`، `Wheel`"), f("src/PaintApp.Wpf/Panels/FinishPanel.xaml", "تغییر: دو خط تازه در Brush pose")],
      figures: [
        { src: "figures/l43-wheel-size.png", alt: "چپ: اندازه‌ی ثابت؛ راست: اندازه با چرخ", caption: "چپ (قبل): بدون کنترل. راست (بعد): Size Control = Wheel با Minimum = ۱۵٪ و چرخی که از ۱ به ≈ ۰٫۱۵ می‌افتد و برمی‌گردد. تصویر با مرجع CPU ساخته شده." },
      ],
    },
    {
      title: "گام ۵ — اتصال به پنجره: `ReadPen`، نوار وضعیت و نقطه‌ی پایان",
      body: [
        "`StylusPointReader.ReadPen(point, smoothedPressure)` اکنون `ReadTiltAndRotation` را واقعاً صدا می‌زند و چرخ را از `TangentPressure` و در نبودش `ButtonPressure` می‌خواند (نرمال‌شده با کمینه و بیشینه‌ی دستگاه). `Describe` فهرست کانال‌هایی را که توصیف دستگاه دارد می‌دهد و در tooltip نوار وضعیت می‌آید.",
        "`MainWindow.Tools.cs`: `PointerDown/PointerMove` به‌جای `float pressure` یک `PenSample` می‌گیرند؛ ماوس `PenSample.Mouse` می‌دهد. `_lastPen` و `PenText` («pen  P 0.62  T 0.30  R 120°  W 1.00») یک‌بار در هر فریم به‌روز می‌شوند، نه در هر نقطه. و نقطه‌ی پایان ضربه به‌جای `StrokePoint(canvas, 1f)` حالا `_lastPen.ToPoint(canvas)` است.",
        "**منابع رسمی و آنچه تأیید نشد:** Wacom در «Windows Developer FAQ» می‌نویسد داده‌ی چرخ انگشتی قلم ایربراش در Wintab به‌صورت tangent pressure برمی‌گردد. Microsoft Learn برای `StylusPointProperties.TangentPressure` فقط «فشار نوک قلم در امتداد صفحه‌ی سطح» می‌گوید. اینکه درایور شما در WPF چرخ را زیر `TangentPressure` بگذارد **تأیید نشده** و روی ویندوز دیده نشده است؛ tooltip نوار وضعیت دقیقاً برای همین است. اگر قلم شما چرخ ندارد، `W` همیشه ۱٫۰۰ می‌ماند و با Brush pose می‌توانید رفتار منبع را بیازمایید.",
      ],
      files: [
        f("src/PaintApp.Wpf/StylusPointReader.cs", "تغییر: `ReadPen`، `ReadWheel`، `Describe`"),
        f("src/PaintApp.Wpf/MainWindow.Tools.cs", "تغییر: `PenSample` در ورودی اشاره‌گر، `ShowPen`، نقطه‌ی پایان"),
        f("src/PaintApp.Wpf/MainWindow.xaml", "تغییر: `PenText` در نوار وضعیت"),
      ],
      callouts: [{ kind: "unverified", title: "نگاشت چرخ آزمایش نشده", text: "هیچ قلم Wacom Airbrush یا ویندوزی در این محیط نیست. نگاشت `TangentPressure` ← چرخ از FAQ شرکت Wacom (برای Wintab) استنباط شده، نه از مستند WPF." }],
    },
    {
      title: "گام ۶ — تست، SelfCheck، چک‌لیست و شکل‌ها",
      body: [
        "`PenControlTests`: بازه‌ها و `NaN`، چرخش در نزدیکی `-1e-9` (که در float دقیقاً به 2π گرد می‌شود و باید در [0,2π) بماند)، ردیاب، برابری جدول با سوئیچ قدیمی، ثبت و حذف و خطاها، ثبت هم‌زمان ۳۰ شناسه هنگام خواندن در ۶۰ تکرار موازی، درون‌یاب (قفل، لرزش، ضربه‌ی تازه، چرخ در دو مسیر، حرکت بدون فاصله)، seed یکسان با jitter، Pose، و رفت‌وبرگشت پریست.",
        "SelfCheck پانزدهم `pen-controls` روی ماشین شما همان سناریوی کوچک را اجرا می‌کند (دو پاره‌خط، چرخ می‌افتد، یک منبع ثبت‌شده‌ی موقت با شناسه‌ی ۲۰۰). حین نوشتن، آستانه‌ی اولیه‌ی من (`> 20` dab) غلط بود: مسیر ۱۱۷ پیکسل با فاصله‌ی ۶ پیکسل فقط ۲۰ dab می‌دهد؛ تست قرمز شد و آستانه را درست کردم، نه کد را.",
        "`ManualChecklist` مورد ۴۳ را گرفت (چهار گام: SelfCheck، Direction در برابر InitialDirection با قلاب، چرخ با Pose، و قلم واقعی با نوار وضعیت). `Figures43` و تغییر کوچک `Program.cs` (پارامتر `Wheel` در `Figure`) تصاویر بالا را می‌سازند.",
      ],
      files: [
        f("tests/PaintApp.Core.Tests/PenControlTests.cs", "جدید"),
        f("src/PaintApp.Core/Diagnostics/SelfCheck.cs", "تغییر: بررسی `pen-controls`"),
        f("src/PaintApp.Core/Diagnostics/ManualChecklist.cs", "تغییر: مورد ۴۳"),
        f("tools/PaintApp.Preview/Figures43.cs", "جدید"),
        f("tools/PaintApp.Preview/Program.cs", "تغییر: `Figure.Wheel`"),
      ],
    },
  ],
  changes: [
    "جدید: `Input/PenSample.cs`، `Brushes/Engine/InitialDirectionTracker.cs`، `tests/.../PenControlTests.cs`، `tools/PaintApp.Preview/Figures43.cs`، `scripts/mutate43.py`.",
    "تغییر: `StrokePoint` (+`Wheel`)، `ControlSource.cs` (جدول)، `DabContext` (+`InitialDirection`)، `StrokeInterpolator`، `BrushPose`، `SelfCheck` (پانزده بررسی)، `ManualChecklist` (۲۳ مورد)، `StylusPointReader`، `MainWindow.Tools.cs`، `MainWindow.xaml`، `FinishPanel.xaml`، `Preview/Program.cs`.",
    "حذف: هیچ فایل یا درسی حذف نشد. رفتار قدیمی (۱۲۳۵ تست پیشین) همه‌جا سبز ماند.",
    "تغییر رفتار آگاهانه: آخرین نقطه‌ی ضربه‌ی پنجره دیگر «فشار ۱، بدون tilt» نیست و آخرین نمونه‌ی واقعی را تکرار می‌کند.",
  ],
  testing: {
    manual: [
      "ویندوز: Help ▸ Self-check… ← پانزده خط PASS، از جمله `pen-controls` (**اجرا نشد**).",
      "تب Shape Dynamics: نوک باریک، Angle control = Direction و بعد InitialDirection، با یک قلاب با ماوس (مورد ۴۳ چک‌لیست).",
      "Size control = Wheel و Brush pose ▸ Override wheel با اسلایدر ۱، ۰٫۵ و ۰٫۱؛ سه ضربه باید نازک‌تر شوند.",
      "قلم واقعی: نوار وضعیت را ببینید و روی آن نگه دارید تا tooltip توانایی‌ها را بخوانید؛ اگر قلم ایربراش دارید چرخ را حین کشیدن بچرخانید.",
    ],
    automated: [
      "`PenControlTests` (۳۷ مورد تازه با ردیف‌های Theory؛ ۱۲۳۵ → ۱۲۷۲) + SelfCheck `pen-controls` روی هر دو سطح `cpu` و `tiled` + ۱۲۳۵ تست پیشین: ۱۲۷۲ تست، همه موفق.",
      "جهش: `scripts/mutate43.py` (۱۶ جهش): ۱۶ از ۱۶ گرفته شد (اجرای واقعی، هر جهش یک ساخت و اجرای `PenControlTests` و `SelfCheckTests`). هیچ جهش زنده‌ای نماند؛ ولی جهش‌ها را بعد از نوشتن تست‌ها ساختم و تستِ M13 همان اشتباه `default` است که پیش‌تر خودم مرتکب شده بودم.",
    ],
    commonErrors: [
      { error: "با ماوس هیچ‌چیز کشیده نمی‌شود (فشار ۰).", cause: "`PenSample.Mouse` را `default` گرفتید.", fix: "`new(1f, 0f, 0f, 1f)`؛ تست `PenSample_Mouse_IsTheMouseValuesOfEveryChannel`." },
      { error: "`InvalidOperationException: control source 201 is already registered` در تست.", cause: "تست دیگری همان شناسه را ثبت کرده و `Unregister` نکرده؛ جدول سراسری پردازه است.", fix: "هر تست شناسه‌ی خودش را بگیرد و در `finally` حذف کند." },
      { error: "با قلم واقعی `W` همیشه ۱٫۰۰ است.", cause: "درایور چرخ را زیر `TangentPressure`/`ButtonPressure` نمی‌گذارد یا قلمتان چرخ ندارد.", fix: "tooltip نوار وضعیت را بخوانید؛ برای آزمودن منبع از Brush pose ▸ Override wheel استفاده کنید. نگاشت تأییدنشده است." },
      { error: "اولین dab با InitialDirection زاویه‌ی دیگری دارد.", cause: "پیش از حرکت ساخته می‌شود و `θ₀ = 0`.", fix: "این طراحی فعلی است (بدهی)؛ راه: اولین dab را تا دیدن جهت اولیه عقب انداخت." },
      { error: "پریستی با منبع ثبت‌شده‌ی بیرونی باز نمی‌شود.", cause: "`PresetCodec` نام‌های بیرون از enum را رد می‌کند (`Enum.IsDefined`)؛ فقط از خواندن کد نتیجه‌گیری شد.", fix: "شناسه‌ی افزونه را به enum بیفزایید یا راه‌حل ج را بسازید." },
    ],
    debug: [
      "نوار وضعیت (`PenText`) همان چیزی است که موتور می‌گیرد، **پیش از** Brush pose نیست: مقدار پس از Pose در `StrokeSession` عوض می‌شود؛ برای دیدن آن یک breakpoint در `BrushPose.Filter` بگذارید.",
      "برای تکرار یک ضربه‌ی مشکوک seed را نگه دارید (`StrokeInterpolator.Seed`) و همان `StrokePoint[]` را در یک تست بدهید؛ `Stroke(brush, points)` در `PenControlTests` الگوست.",
    ],
  },
  projectManagement: {
    title: "افزودن منبع کنترل تازه (دستور کار)",
    points: [
      "۱) یک مقدار در انتهای `ControlSource`. ۲) یک خط `table[...] = static (in DabContext c, int fade) => ...` در `BuiltIns`. ۳) اگر به داده‌ی تازه‌ی هر ضربه نیاز دارد، یک فیلد با پیش‌فرض به `DabContext` (یا `StrokePoint`) و پرکردنش در `StrokeInterpolator`. ۴) دو تست: مقدار خام و یکی با `DynamicValue`. ویرایشگر، پریست و پارامترهای براش نیازی به تغییر ندارند.",
      "منبع موقت یا آزمایشی: `Register` با شناسه‌ی ≥ ۱۰۰ در تست و `Unregister` در `finally`. چنین منبعی در پریست ذخیره نمی‌شود.",
      "هر ستون تازه‌ی `StrokePoint` را **آخر** و با پیش‌فرض بگذارید تا کد و تست‌های قدیمی بدون تغییر کامپایل شوند.",
    ],
  },
  exercises: [
    {
      q: "مسیر: ۳ پیکسل به راست، بعد ۳ پیکسل پایین، بعد راست. `θ₀` چیست و چرا؟",
      hint: "طول قوس را در پایان هر پاره‌خط بنویسید.",
      answer: "قوس‌ها ۳ و ۶ و ... هستند؛ پاره‌خط اول (قوس ۳ < ۴) قفل نمی‌کند و جهتش ۰ است. پاره‌خط دوم قوس ۶ ≥ ۴ می‌شود و قفل می‌شود: `θ₀ = π/2` تا پایان ضربه؛ پس کل ضربه به‌جز dabهای پاره‌خط اول زاویه‌ی π/2 دارد.",
    },
    {
      q: "چرا `Unregister` برای منبع داخلی `false` می‌دهد و نه حذف؟",
      answer: "اگر حذف می‌شد، پارامتری که `Control = Pressure` دارد بی‌صدا مقدار ۱ می‌گرفت (اثر کامل) و هیچ خطایی دیده نمی‌شد؛ `false` یک خطای قابل‌تست است.",
    },
    {
      q: "یک منبع `Distance` بسازید: ۰ در شروع تا ۱ در ۲۰۰ پیکسل. چند خط لازم است و چه فایل‌هایی را عوض نمی‌کند؟",
      answer: "یک مقدار enum و یک خط جدول؛ `DabContext` از قبل `Distance` دارد. ویرایشگر WPF، پریست، `DynamicValue` و همه‌ی پارامترها بدون تغییرند.",
      answerCode: `table[(int)ControlSource.Distance] = static (in DabContext c, int _) => Math.Clamp(c.Distance / 200f, 0f, 1f);`,
    },
    {
      q: "هزینه‌ی جدول را اندازه بگیرید: `lab --save` را روی `lesson-42` و `lab --compare` را روی `lesson-43` اجرا کنید و ماشین ثابت نگه دارید. نتیجه را چطور گزارش می‌کنید؟",
      answer: "با قواعد درس ۴۲: فقط اگر اثر انگشت ماشین برابر باشد زمان مقایسه می‌شود؛ تخصیص باید «بدون تغییر» باشد. عددی که درس ۴۳ نمی‌دهد (چون اندازه‌گیری نشد) خروجی این تمرین است.",
    },
  ],
  resources: [
    { title: "Adobe — Photoshop brush dynamics reference (Control: Pen Pressure, Pen Tilt, Stylus Wheel, Rotation؛ Initial Direction؛ Direction) — متن از نتیجه‌ی ابزار جستجو بازیابی شد، صفحه‌ی کامل جداگانه باز نشد", url: "https://helpx.adobe.com/photoshop/desktop/apply-painting-techniques/fill-objects-selections-layers/brush-dynamics-settings.html", kind: "official", verified: true },
    { title: "Wacom Windows Developer FAQ — «The airbrush fingerwheel data is returned as tangent pressure» (Wintab)", url: "https://www.wacomeng.com/windows/docs/wacomwindevfaq.html", kind: "official", verified: true },
    { title: "Microsoft Learn — StylusPointProperties.TangentPressure («pressure along the plane of the surface»؛ چرخ را نام نمی‌برد)", url: "https://learn.microsoft.com/en-us/dotnet/api/system.windows.input.styluspointproperties.tangentpressure", kind: "official", verified: true },
    { title: "Microsoft Learn — StylusPointProperties (فهرست ButtonPressure، TangentPressure، NormalPressure ...)", url: "https://learn.microsoft.com/en-us/dotnet/api/system.windows.input.styluspointproperties", kind: "official", verified: true },
    { title: "Photoshop CS2 Bible، Brush Dynamics (کتاب جامعه؛ ادعای «قفل پس از حدود ۲ پیکسل» از همین‌جاست و رسمی نیست)", url: "https://flylib.com/books/en/2.816.1.13/1/", kind: "community", verified: true },
    { title: "Wacom Community — The Complete Guide To Photoshop Brushes Pt. 3 (توصیف Initial Direction و Direction؛ جامعه)", url: "https://community.wacom.com/en-us/complete-guide-to-photoshop-brushes-pt-3/", kind: "community", verified: true },
  ],
  dotnetNotes: [],
  dotnetNoNewNote:
    "قابلیت تازه‌ی .NET 10/11 لازم نشد. از `System.Threading.Lock` (نسخه‌ی ۹؛ صفحه‌ی Learn این درس باز نشد)، `field` (ویژگی نیمه‌خودکار، C# 14)، لامبدای `static` با پارامتر `in`، `record struct` و `Volatile.Read/Write` استفاده شد؛ نسخه‌ی عرضه‌ی هرکدام را از منبع رسمی تأیید نکرده‌ایم.",
};
