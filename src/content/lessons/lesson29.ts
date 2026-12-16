import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson29.code";

const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson29: Lesson = {
  id: "29-free-transform",
  order: 29,
  title: "Free Transform (Ctrl+T): دستگیره‌ها، چرخش، Skew، محور چرخش و گام‌های Undo داخل جلسه",
  subtitle:
    "درس ۲۱ب «موتور» Transform را داد (ماتریس، بازنمونه‌گیری، یک گام Undo). این درس «ابزار» را می‌سازد: هشت دستگیره، چرخش با کشیدن بیرون کادر، نقطه‌ی محور قابل‌جابه‌جایی، Shift/Alt/Ctrl، جعبه‌ی عددی و Enter/Esc.",
  minutes: 150,
  tags: ["transform", "free transform", "ctrl+t", "handles", "affine", "pivot", "skew", "FreeTransformController", "core-tested", "ui-not-wired"],
  problem: {
    story: [
      "پس از درس ۲۱ب می‌توان یک ماتریس به `LayerTransform.Matrix` داد، اما کاربر ماتریس نمی‌کشد؛ دستگیره می‌کشد. چیزی که Photoshop با Ctrl+T می‌دهد یک «ماشین حالت» است: کجا کلیک شد؟ (دستگیره، بدنه، بیرون کادر، محور) ← چه ماتریسی از موقعیت اشاره‌گر ساخته شود ← چه زمانی یک گام ثبت شود.",
      "**طراحی ما.** هیچ فرمول داخلی Photoshop ادعا نمی‌شود (صفحه‌ی Adobe از این محیط HTTP 403 داد). قواعد این درس: کشیدن گوشه = scale روی محورهای **خود کادر** (کادر چرخیده هم درست scale می‌شود)؛ Shift = نسبت ثابت؛ Alt = حول محور به‌جای لبه‌ی مقابل؛ Ctrl روی دستگیره‌ی لبه = Skew؛ کشیدن کمی بیرون کادر = چرخش (Shift: گرد به ۱۵°)؛ کشیدن فراتر از لبه‌ی مقابل = وارونگی (flip).",
      "**اصل مهندسی.** هر تابع، یک تابع **خالص** از (ماتریس لحظه‌ی شروع، اشاره‌گر شروع، اشاره‌گر فعلی، کلیدها) است، نه از رویداد قبلی. پس نتیجه به تعداد رویدادهای میانی بستگی ندارد، خطای گرد‌شدن جمع نمی‌شود و تست‌پذیر است (تست `Drag_ResultDependsOnlyOnTheLastPointerPosition`).",
    ],
    goals: [
      "منطق دستگیره‌ها بدون هیچ UI، تست‌شده.",
      "Scale/Skew/Rotate/Move/Flip با ماتریس آفین و بدون انباشت خطا.",
      "محور چرخش قابل جابه‌جایی؛ مقدارهای عددی (scale، زاویه، shear) برای نوار گزینه‌ها.",
      "پیش‌نمایش ارزان هنگام کشیدن (Nearest) و کیفیت کامل هنگام رها کردن.",
      "کل جلسه = یک گام Undo در تاریخچه‌ی سند؛ Esc بدون پاک‌سازی.",
    ],
  },
  prerequisites: ["درس ۲۱ب (`Affine2`، `Resampler`، `LayerTransform`)", "درس ۳ (`UndoStack`)", "درس ۲۸ (ایده‌ی «پیش‌نمایش جدا + یک فرمان»)"],
  solutions: [
    {
      name: "راه‌حل الف: ریاضی خالص + کنترلر نازک روی LayerTransform (CPU)",
      description: "`FreeTransformMath` توابع خالص دارد؛ `FreeTransformController` فقط حالت درگ، محور و پشته‌ی گام‌ها را نگه می‌دارد و `LayerTransform.Matrix` را عوض می‌کند.",
      pros: ["همه‌چیز بدون پنجره تست می‌شود", "حفظ تضمین درس ۲۱ب: پیکسل اصلی تا Enter دست‌نخورده", "همین ماتریس بعداً به شیدر GPU هم داده می‌شود"],
      cons: ["پیش‌نمایش CPU روی لایه‌ی بسیار بزرگ کند است (راه‌حل: Nearest هنگام درگ؛ در درس‌های بعد کاشی‌ها)"],
      chosen: true,
    },
    {
      name: "راه‌حل ب: پیش‌نمایش روی GPU با تکسچر و ماتریس در شیدر",
      description: "لایه‌ی بلند‌شده یک تکسچر است و ماتریس به vertex shader می‌رود؛ فقط هنگام Enter روی CPU بازنمونه می‌شود.",
      pros: ["پیش‌نمایش ۶۰fps حتی روی ۱۶ مگاپیکسل"],
      cons: ["روی این ماشین اجرا و تست نشد؛ باید با CPU مقایسه شود تا هر دو یک نتیجه بدهند", "منطق دستگیره در هر دو حالت لازم است"],
    },
  ],
  decision: "الف. منطق دستگیره مستقل از نمایش است؛ GPU فقط جایگزین «نمایش پیش‌نمایش» می‌شود و بعداً (درس‌های رندر بافر) بدون تغییر کنترلر اضافه می‌شود.",
  design: {
    text: [
      "**مختصات.** «محلی» = مختصات بوم **پیش از** تبدیل. ماتریس M نقطه‌ی محلی را به بوم می‌برد؛ همان `LayerTransform.Matrix`. کادر = `SourceRect` در فضای محلی؛ گوشه‌های روی بوم = `M.Apply(گوشه)`.",
      "**Scale.** با علامت دستگیره `(hx, hy) ∈ {−1,0,1}²`: دستگیره‌ی محلی `h`، لنگر `a` (لبه‌ی مقابل، یا محور با Alt). اشاره‌گر را با `M₀⁻¹` به فضای محلی می‌بریم: `q`. `kx = (q.x − a.x)/(h.x − a.x)`، `ky` مشابه (برای دستگیره‌ی لبه‌ی افقی `kx=1`). `M = Scale(kx, ky, a).Then(M₀)`. چون Scale در فضای **محلی** است، لنگر روی بوم ثابت می‌ماند و دستگیره دقیقاً زیر اشاره‌گر می‌آید، حتی اگر کادر چرخیده باشد. |k| کوچک‌تر از `0.001` بریده می‌شود تا ماتریس تکین نشود؛ k منفی = وارونگی.",
      "**Skew.** برای لبه‌ی بالا/پایین با فاصله‌ی `d = h.y − a.y` از لبه‌ی لنگر: `t = (q.x − h.x)/d` و ماتریس محلی `x' = x + t(y − a.y)` یعنی `Affine2(1,0,t,1,−t·a.y,0)`؛ برای لبه‌ی چپ/راست به‌طور متقارن. دستگیره دنبال اشاره‌گر می‌آید و لبه‌ی مقابل ثابت است.",
      "**چرخش.** `Δ = atan2(to − c) − atan2(from − c)` حول مرکز `c = M₀(pivot)`، به بازه‌ی `(−180, 180]` برده می‌شود (کوتاه‌ترین راه). با Shift **زاویه‌ی نهایی** `θ₀ + Δ` به نزدیک‌ترین مضرب ۱۵° گرد می‌شود، نه خود Δ؛ یعنی کادری که از قبل ۱۰° چرخیده با ۴۰° چرخش بیشتر روی ۴۵° می‌نشیند.",
      "**اعداد نوار گزینه‌ها.** `AffineParts`: `A = sx·cos r`، `B = sx·sin r`، `C = k·cos r − sy·sin r`، `D = k·sin r + sy·cos r`؛ `sx ≥ 0` و آینه‌شدن همیشه با `sy < 0` نشان داده می‌شود (یکتا). `SetParts` ماتریس خطی تازه را می‌سازد و ترجمه را طوری می‌گذارد که **محور روی بوم تکان نخورد**.",
      "**ترتیب با بقیه‌ی خط‌لوله.** انتخاب (درس ۲۱) ← `LayerTransform.Begin` (لایه بلند می‌شود، پوشش انتخاب ضرب می‌شود) ← این درس فقط ماتریس را می‌سازد ← `Commit`: یک `TransformCommand` که پیکسل و انتخاب را با هم برمی‌گرداند. Undo داخل جلسه (Ctrl+Z با دستگیره‌ها) جدا و خصوصی است و به `UndoStack` سند نمی‌رسد.",
    ],
    diagram: `  PointerDown ─► HitTest: Pivot > گوشه > لبه > Body(داخل) > Rotate(حلقه‌ی ۲۸px) > None
        │ دستگیره‌ای گرفته شد
        ▼
  _dragStart = (M₀, pivot₀)      Mode = Nearest        (پیش‌نمایش ارزان)
  PointerMove ─► M = f(M₀, from, to, Shift/Alt/Ctrl)   (خالص؛ از M قبلی ساخته نمی‌شود)
  PointerUp   ─► Mode = کیفیت کاربر؛ اگر تغییر کرد: _undo.Push(M₀, pivot₀)
  Enter ─► LayerTransform.Commit  → یک TransformCommand در UndoStack سند
  Esc   ─► Matrix = Identity؛ لایه هرگز دست نخورد`,
    diagramCaption: "ماشین حالت Free Transform؛ پیکسل‌های لایه تا Enter دست نمی‌خورند.",
  },
  steps: [
    {
      title: "گام ۱: اعداد قابل‌نمایش (AffineParts)",
      body: ["تجزیه‌ی ماتریس به scale/rotation/shear و برعکس. تجزیه برای ماتریس تکین `false` می‌دهد. تست: ۳۰۰ ماتریس تصادفی (با آینه و Shear) دوباره ساخته می‌شوند و باید برابر باشند."],
      files: [f("src/PaintApp.Core/Transforms/AffineParts.cs", "فایل جدید.")],
    },
    {
      title: "گام ۲: ریاضی خالص دستگیره‌ها",
      body: ["`Scale`، `Skew`، `Rotate`، `Move` و کمکی‌ها. هیچ حالتی نگه نمی‌دارند؛ ورودی همان چیزی است که در لحظه‌ی شروع ثبت شده."],
      files: [f("src/PaintApp.Core/Transforms/FreeTransformMath.cs", "فایل جدید.")],
    },
    {
      title: "گام ۳: کنترلر (HitTest، درگ، محور، گام‌ها، Commit)",
      body: [
        "`HitTest` شعاع‌ها را بر حسب پیکسل **صفحه** می‌گیرد و بر `zoom` تقسیم می‌کند تا اندازه‌ی دستگیره روی صفحه ثابت بماند. دستگیره‌های لبه وقتی ضلع روی صفحه کوتاه‌تر از ۳ دستگیره باشد نمایش/گرفته نمی‌شوند (روی کادر کوچک بدنه را نمی‌پوشانند).",
        "هنگام درگ `Mode = Nearest` و هنگام رها کردن حالت کاربر برمی‌گردد. `Commit` از `LayerTransform.Commit` استفاده می‌کند؛ بنابراین یک گام Undo و تبدیل انتخاب همراه آن را مجانی داریم.",
      ],
      files: [f("src/PaintApp.Core/Transforms/FreeTransformController.cs", "فایل جدید.")],
      callouts: [
        {
          kind: "unverified",
          title: "اتصال به پنجره: آزمایش نشده / نوشته نشد",
          text: "ابزار Transform، کلید Ctrl+T، رسم دستگیره‌ها روی بوم و نشانگرهای ماوس به `MainWindow` وصل نشد (فقط Core). الگوی وصل‌کردن همان `MainWindow.VectorEdit.cs` درس ۲۸ است: `PointerDown/Move/Up` ← کنترلر؛ `Corners()` و `VisibleHandles(zoom)` ← رسم؛ Enter ← `Commit(history, selectionState)`؛ Esc ← `CancelDrag()` یا `Cancel()`. این اتصال هنوز نوشته و اجرا نشده است؛ مسئولیت درس‌های بعدی/ایجنت بعدی است.",
        },
      ],
    },
    {
      title: "گام ۴: تست‌ها",
      body: ["۳۱ تست: ویژگی‌های تصادفی (گوشه زیر اشاره‌گر و لنگر ثابت، حتی با کادر چرخیده)، Shift/Alt/لبه/وارونگی/بریدن، چرخش (۹۰°، گام ۱۵°، شاخه‌ی ±۱۸۰°)، Skew، اولویت HitTest، ثابت‌بودن اندازه با zoom، قطع جلسه با Esc، Undo/Redo داخلی، Flip دوبار = هویت، `SetParts`، و ادغام واقعی با لایه و `UndoStack`."],
      files: [f("tests/PaintApp.Core.Tests/FreeTransformTests.cs", "فایل جدید؛ ۳۱ تست.")],
    },
  ],
  changes: ["`AffineParts`، `FreeTransformMath`، `FreeTransformController` (Core، بدون تغییر فایل قبلی).", "تجمعی: ۷۶۷ تست (۷۳۶ + ۳۱)."],
  testing: {
    manual: [
      "(ویندوز، انجام‌نشده) انتخاب ← Ctrl+T ← کشیدن گوشه با Shift/Alt ← چرخش از بیرون کادر ← Enter ← Ctrl+Z (باید یک گام برگردد).",
      "با zoom ۴۰۰٪ مطمئن شوید دستگیره‌ها روی صفحه همان اندازه‌اند.",
    ],
    automated: ["`FreeTransformTests` (۳۱)؛ مجموع ۷۶۷ سبز با `-warnaserror`. مبنای اجرا: SDK 11.0.101، لینوکس، CPU."],
    commonErrors: [
      { error: "کادر چرخیده کج scale می‌شود", cause: "scale در محور بوم انجام شده", fix: "اشاره‌گر را با `M₀⁻¹` به فضای محلی ببرید و `Scale(...).Then(M₀)` بسازید." },
      { error: "چرخش با Shift پرش می‌کند", cause: "Δ گرد شده، نه زاویه‌ی نهایی", fix: "`round((θ₀+Δ)/15)·15 − θ₀`." },
      { error: "ماتریس پس از کشیدن روی لنگر تکین می‌شود", cause: "k = 0", fix: "`ClampScale` با `MinScale = 0.001` و حفظ علامت." },
      { error: "پس از چند حرکت لبه‌ها «می‌لغزند»", cause: "ماتریس هر رویداد از ماتریس رویداد قبلی ساخته شده", fix: "همیشه از `_dragStart` شروع کنید." },
    ],
    debug: ["`Corners()` و `HandlePoint(h)` را چاپ کنید؛ پس از Scale گوشه‌ی مقابل باید دقیقاً همان مختصات قبلی را داشته باشد.", "اگر Skew کار نکرد بررسی کنید دستگیره‌ی لبه است و `Ctrl` در `mods` هست."],
  },
  projectManagement: {
    title: "ابزار تعاملی: ریاضی خالص جدا، حالت فقط در یک کلاس",
    points: [
      "هر قاعده‌ی کلید (Shift/Alt/Ctrl) باید یک تست داشته باشد؛ رفتار تعاملی را با چشم نمی‌شود پایدار نگه داشت.",
      "قاعده‌های «طراحی ما» را در مستندات بنویسید تا کسی فرض نکند عین Photoshop است.",
      "بدهی: Distort و Perspective (نیاز به ماتریس ۳×۳ و بازنمونه‌گیری پرسپکتیو)، Warp، اتصال UI، پیش‌نمایش GPU.",
    ],
  },
  exercises: [
    { q: "چرا Shift در چرخش «زاویه‌ی نهایی» را گرد می‌کند و نه Δ را؟", answer: "چون کاربر انتظار دارد کادر روی ۰°، ۱۵°، ۳۰°… بایستد، نه اینکه از زاویه‌ی ناهمواری که قبلاً داشته ۱۵° گام بردارد." },
    { q: "اگر محور چرخش را به گوشه‌ی بالا-چپ ببریم و Scale با Alt بکشیم، چه چیزی ثابت می‌ماند؟", answer: "همان گوشه (محور). Alt لنگر را از «لبه‌ی مقابل» به «محور» عوض می‌کند. تست `PivotDrag_ChangesOnlyThePivot...` مسیر مشابهی را برای چرخش می‌رود." },
    { q: "چرا Perspective با `Affine2` شدنی نیست؟", answer: "آفین خطوط موازی را موازی نگه می‌دارد؛ پرسپکتیو به ماتریس ۳×۳ (هموگرافی) و تقسیم بر w نیاز دارد. بخشی از درس آینده است." },
  ],
  resources: [
    { title: "Adobe — Transform objects (Photoshop)", url: "https://helpx.adobe.com/photoshop/using/transforming-objects.html", kind: "official", verified: false },
    { title: "Microsoft Learn — Matrix struct (WPF affine transforms)", url: "https://learn.microsoft.com/en-us/dotnet/api/system.windows.media.matrix", kind: "official", verified: false },
  ],
  dotnetNotes: [],
  dotnetNoNewNote: "قابلیت تازه‌ی .NET 10/11 لازم نبود. صفحه‌ی Adobe با HTTP 403 باز نشد؛ رفتار Photoshop بررسی نشد و همه‌ی قواعد «طراحی ما»ست. صفحه‌ی Matrix مایکروسافت در این نوبت باز نشد (verified: false).",
};
