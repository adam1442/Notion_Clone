import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson41.code";

const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson41: Lesson = {
  id: "41-distort-perspective-warp",
  order: 41,
  title: "Distort، Perspective و Warp: هموگرافی ۳×۳، بازنمونه‌گیری پرسپکتیو و مش بزیه",
  subtitle:
    "Free Transform درس ۲۹ فقط تبدیل «آفین» می‌داد: خطوط موازی موازی می‌مانند. این درس سه حالت تازه به همان جلسه‌ی Ctrl+T اضافه می‌کند — Distort (چهار گوشه‌ی آزاد)، Perspective (یک نقطه‌ی گریز) و Warp (۱۶ نقطه‌ی کنترل) — بدون اینکه Undo، انتخاب، پیش‌نمایش و لغو را دوباره بنویسد: همه‌ی آن‌ها پشت یک رابط کوچک به نام `IPixelWarp` می‌نشینند. همه‌چیز روی CPU و روی لینوکس تست شده؛ هیچ‌چیز روی ویندوز یا GPU اجرا نشده.",
  minutes: 110,
  tags: ["homography", "perspective", "distort", "warp", "bezier patch", "barycentric", "inverse mapping", "IPixelWarp", "WPF", "core-tested", "mutation test"],
  problem: {
    story: [
      "**وضعیت:** `FreeTransformController` (درس ۲۹) یک ماتریس `Affine2` را ویرایش می‌کند. هر ماتریس آفین مستطیل را به متوازی‌الاضلاع می‌برد؛ پس «کشیدن یک گوشه‌ی مستطیل به‌تنهایی»، نمای پرسپکتیو یک تابلو، یا خم‌کردن یک پرچم با آن شدنی نیست. Adobe این‌ها را در همان Free Transform آورده است: با Ctrl کشیدن دستگیره = Distort آزاد، Ctrl+Alt+Shift روی گوشه = Perspective، و دکمه‌ی «Switch Between Free Transform And Warp Modes» = Warp با نقطه‌های کنترل (منبع: صفحه‌ی راهنمای Adobe، آدرس در منابع).",
      "**چرا ساده نیست:** (۱) پرسپکتیو یک تبدیل خطی نیست؛ برای هر پیکسل یک **تقسیم** لازم دارد و نقطه‌ای که «پشت افق» می‌افتد تصویر ندارد. (۲) Warp تابع صریح معکوس ندارد. (۳) همه‌ی این‌ها باید در همان جلسه‌ی Ctrl+T با همان پیش‌نمایش روی لایه، همان Cancel بایت‌به‌بایت و همان **یک** مرحله‌ی Undo کار کنند — یعنی نباید جلسه یا فرمان Undo را دوباره بنویسیم.",
      "**آنچه این درس می‌سازد:** ریاضی (`Homography` ۳×۳، `Quad`، شبکه‌ی ۴×۴ بزیه)، دو بازنمونه‌گیر CPU، دو کنترلر اشاره‌گر، یک رابط `IPixelWarp` که `LayerTransform` را بدون بازنویسی گسترش می‌دهد، `TransformSession.SetKind` با قواعد روشن جابه‌جایی بین حالت‌ها، و در پنجره‌ی WPF یک انتخابگر نوع و دکمه‌ی Reset shape. **آنچه نمی‌سازد:** میانبرهای صفحه‌کلید Adobe (Ctrl+Alt+Shift)، presetهای Warp (Arc، Flag…)، mip-map برای کوچک‌کردن شدید، و نسخه‌ی GPU (فقط طراحی).",
    ],
    goals: [
      "`Homography` ۳×۳: ساخت از چهار گوشه (حل دستگاه ۸×۸)، وارون، ترکیب، و رد نقطه‌های پشت افق.",
      "`Quad` با تشخیص محدب‌بودن (بدون گوشه‌ی فرورفته یا پاپیونی) تا ماتریس هیچ‌وقت قطب داخل کادر نداشته باشد.",
      "بازنمونه‌گیری پرسپکتیو (نگاشت معکوس برای هر پیکسل مقصد) و مش Warp (مثلث‌بندی ورقه‌ی بزیه و رسترایز با مختصات بری‌سنتریک).",
      "کنترلرهای Distort/Perspective (دستگیره‌ی گوشه و لبه، Shift، Alt، چرخش) و Warp (۱۶ نقطه) با Undo داخل جلسه و Reset.",
      "افزودن بدون بازنویسی: `IPixelWarp` — فرمان Undo، پیش‌نمایش، انتخاب و Cancel همان کد درس ۲۱ب/۳۲ب هستند.",
      "قواعد جابه‌جایی Free ↔ Distort ↔ Perspective ↔ Warp که تصویر را نپراند.",
      "پنجره: انتخابگر نوع، Reset shape، کشیدن شبکه‌ی کنترل و نقطه‌های Warp، یک مورد SelfCheck (`distort-warp`) و یک مورد چک‌لیست ویندوز.",
    ],
  },
  prerequisites: [
    "درس ۲۱ب (`Resampler`، `LayerTransform`، `SelectionTransform`) و ۲۹ (`FreeTransformController`، `FreeTransformMath`)",
    "درس ۳۲ب (`TransformSession`، `TransformPreview`، `TransformOverlay`، پنل و `MainWindow.FreeTransform`)",
    "درس ۳۵ب (`SelfCheck`، `ManualChecklist`)",
    "جبر خطی مقدماتی: ماتریس ۳×۳، ضرب، وارون",
  ],
  solutions: [
    {
      name: "راه‌حل الف: چهارضلعی را به دو مثلث آفین ببُرید",
      description: "چهار گوشه را با یک قطر به دو مثلث تقسیم کنید و هر مثلث را با یک نگاشت آفین جدا (همان رسترایز مثلثی) پر کنید. برای Warp هم همین.",
      pros: ["فقط یک ابزار لازم است (رسترایز مثلث) برای هر سه حالت", "روی GPU هم همان مثلث‌ها را رسم می‌کنیم"],
      cons: [
        "پرسپکتیو را **غلط** نشان می‌دهد: درون هر مثلث نگاشت آفین است، پس خط‌های شبکه روی قطر «می‌شکنند» و بافت با شیب ناپیوسته کش می‌آید (مشهور به «PS1 texture warp»)",
        "نتیجه به انتخاب قطر بستگی دارد؛ دو قطر دو تصویر متفاوت می‌دهند",
        "با تقسیم بیشتر بهتر می‌شود ولی هیچ‌وقت دقیق نیست و ریاضی «کجا قرار می‌گیرد» ساده نمی‌ماند",
      ],
    },
    {
      name: "راه‌حل ب: یک هموگرافی با نگاشت معکوس برای Distort/Perspective + مش مثلثی فقط برای Warp (انتخاب‌شده)",
      description: "`Homography.TryFromQuad` ماتریس ۳×۳ را از چهار گوشه می‌سازد؛ هر پیکسل مقصد با وارون ماتریس به منبع می‌رود. Warp ورقه‌ی بزیه ۴×۴ است که به ۱۶×۱۶ خانه (۵۱۲ مثلث) مثلث‌بندی و با مختصات بری‌سنتریک پر می‌شود. هر دو پشت `IPixelWarp`.",
      chosen: true,
      pros: [
        "پرسپکتیو **دقیق** است: چهار گوشه دقیقاً روی چهار گوشه‌ی چهارضلعی می‌نشینند و خط راست راست می‌ماند (هر دو تست‌شده)",
        "هر پیکسل مقصد دقیقاً یک مقدار می‌گیرد (بدون سوراخ)، مثل `Resampler` درس ۲۱ب و با همان `SampleAt`",
        "Warp بدون معکوس‌کردن معادله‌ی بزیه (که فرمول بسته ندارد) کار می‌کند",
        "هر نوع تبدیل بعدی (مثلاً Puppet Warp) فقط یک پیاده‌سازی تازه‌ی `IPixelWarp` است",
      ],
      cons: [
        "هر پیکسل یک تقسیم دارد (کندتر از آفین؛ اندازه‌گیری نشده)",
        "لبه‌ی بیرونی Warp «دندانه‌دار» است (پیکسل یا درون مثلث است یا نیست) و لبه‌ی پرسپکتیو فقط نیم‌پیکسل محو می‌شود",
        "بدون mip-map، کوچک‌کردن شدید (لبه‌ی دورِ پرسپکتیو قوی) alias می‌دهد (بدهی ۱۹۰)",
      ],
    },
    {
      name: "راه‌حل ج: شیدر GPU (وارون هموگرافی در fragment shader)",
      description: "تصویر منبع تکسچر شود؛ یک مستطیل با چهار رأس رسم شود و GPU درون‌یابی «پرسپکتیو‌درست» را خودش انجام دهد.",
      pros: ["سریع‌ترین برای پیش‌نمایش زنده‌ی تصویر بزرگ", "فیلترینگ و mip-map رایگان‌اند"],
      cons: [
        "**اجرا نشد**: هیچ ویندوز/GPUای در این محیط نیست؛ هر ادعای سرعت یا درستی قابل‌اثبات نیست",
        "پیکسل‌دقیق‌بودن نسبت به CPU باید با تلورانس سنجیده شود (درس ۳۹) و CPU برای Commit و تست همیشه لازم است",
      ],
    },
  ],
  decision:
    "راه‌حل ب. دلیل: فقط آن‌ها که «پرسپکتیو» را درست می‌دهند (الف نمی‌دهد) و در لینوکس تست‌پذیرند (ج نیست). GPU همان ریاضی را در شیدر تکرار می‌کند و CPU مرجع تست می‌ماند؛ شیدر زیر فقط طراحی است و اجرا نشده.",
  design: {
    text: [
      "**تعریف و فرمول (طراحی ما؛ Adobe فرمول داخلی را مستند نکرده).** هموگرافی `H` با `w = M20·x + M21·y + M22`، `x' = (M00·x + M01·y + M02)/w`، `y' = (M10·x + M11·y + M12)/w`. اگر `M20 = M21 = 0` و `M22 = 1` باشد دقیقاً همان `Affine2` است. برای چهار گوشه‌ی `(0,0), (W,0), (W,H), (0,H) → P0…P3` دو معادله به‌ازای هر گوشه داریم: `M00·x + M01·y + M02 − X·(M20·x + M21·y) = X` و مشابه برای `Y`؛ با `M22 = 1` هشت مجهول و هشت معادله می‌ماند که با حذف گاوسی و محورگیری جزئی حل می‌شود (`TryFromQuad`).",
      "**بازه‌ها:** مختصات `|x| < 10⁷` (بیرونش `Quad.IsFinite` نادرست است)؛ `w > 10⁻⁹` در هر چهار گوشه (وگرنه «پشت افق»)؛ `|det| ≥ 10⁻¹⁴` برای وارون؛ هر «چرخش» (turn) چهارضلعی `> 10⁻⁶` و هم‌علامت. چون `w` روی کادر یک تابع خطی است، مثبت‌بودن در چهار گوشه یعنی مثبت در همه‌جا.",
      "**چرا محدب؟** اگر چهارضلعی فرورفته یا پاپیونی باشد، افق از داخل کادر می‌گذرد: بخشی از تصویر پشت دوربین است. `IsStrictlyConvex` این را پیش از ساخت ماتریس رد می‌کند. کنترلر قاعده‌ی «چسبیدن» دارد: اگر موقعیت اشاره‌گر شکل نامعتبر بدهد، چهارضلعی در آخرین شکل معتبر می‌ماند و با برگشتن اشاره‌گر دوباره دنبالش می‌آید (تست `AnUnusableShape_IsIgnored…`).",
      "**Perspective (طراحی ما):** حرکت گوشه روی **محور غالب** قفل می‌شود؛ حرکت افقی گوشه‌ی بالا-چپ به اندازه‌ی `dx`، گوشه‌ی بالا-راست را `−dx` می‌برد (همان لبه)؛ حرکت عمودی همسایه‌ی روی همان ضلع (چپ/راست) را `−dy` می‌برد. از مستطیل شروع کنید، ذوزنقه‌ی متساوی‌الساقین (یک نقطه‌ی گریز) می‌شود. Adobe می‌گوید Perspective «دستگیره‌ی مقابل را در جهت مخالف می‌برد»، ولی منبع رسمی آن را برای **همسایه‌ی هم‌لبه** تصریح نکرده؛ این انتخاب طراحی ماست. **Distort:** گوشه آزاد؛ دستگیره‌ی لبه هر دو سرش را می‌برد؛ Shift محور را قفل می‌کند؛ Alt گوشه‌ی مقابل را قرینه می‌کند (در Adobe Alt «نسبت به مرکز» است: مشابه، نه یکسان).",
      "**Warp (طراحی ما):** ورقه‌ی بزیه‌ی دومکعبی `S(u,v) = Σᵢ Σⱼ Bᵢ(u)·Bⱼ(v)·P[i,j]` با `B₀=(1−t)³، B₁=3t(1−t)²، B₂=3t²(1−t)، B₃=t³`. چهار گوشه روی سطح‌اند و ۱۲ نقطه‌ی دیگر مثل دستگیره‌ی منحنی بزیه سطح را می‌کشند. نقطه‌های هم‌فاصله روی شبکه‌ی راست دقیقاً نگاشت خطی می‌دهند، پس شبکه‌ی دست‌نخورده هیچ تغییری نمی‌دهد (تست `AFlatMesh_EqualsAPlainMove` بایت‌به‌بایت). Adobe شبکه‌ی ۳×۳ و presetها دارد؛ ما فقط شبکه‌ی ۴×۴ نقطه داریم.",
      "**ترتیب در pipeline:** (۱) `LayerTransform.Begin` پیکسل‌های انتخاب را «بلند می‌کند» (lift). (۲) اشاره‌گر → کنترلرِ نوع فعلی → `Quad` یا `WarpGrid` تازه. (۳) `TransformSession.Refresh`: `_transform.Warp = CurrentWarp()`؛ سپس `TransformPreview.Update` (اول Restore، بعد Render، بعد نوشتن). (۴) `Render`: سوراخ = قبل − بلندشده؛ نتیجه = نگاشت‌شده + باقی‌مانده·(۱ − آلفا). (۵) Enter: Restore، یک `TransformCommand` با انتخاب. پیش از اشاره‌گر، `SetKind` فقط قواعد را می‌سنجد.",
      "**اثر متقابل:** (الف) کیفیت `Nearest` هنگام کشیدن و `Bilinear` پس از رها کردن، مثل Free. (ب) انتخاب با همان نگاشت (روی ماسک ۱ کاناله) تبدیل می‌شود، پس پیکسل و انتخاب هم‌خوان می‌مانند (تست `TheSelection_IsDistortedWithThePixels`). (ج) Flip و اعداد W/H/زاویه فقط در Free‌اند. (د) پیکسل‌های بیرون از بوم بُریده می‌شوند (همان قاعده‌ی Footprint). (ه) هیچ تصادفی در این درس نیست؛ تست‌ها با `new Random(41)` (seed ثابت) چهارضلعی‌های دلخواه می‌سازند تا تکرارپذیر باشند.",
      "**قواعد جابه‌جایی (طراحی ما):** Free → هر نوع همیشه شدنی است (متوازی‌الاضلاع). Distort ↔ Perspective همیشه (چهارضلعی حفظ می‌شود). رفتن به Free یا Warp فقط اگر چهارضلعی متوازی‌الاضلاع باشد (Free نقطه‌ی گریز ندارد؛ شبکه‌ی Warp از یک شبکه‌ی آفین شروع می‌شود). ترک Warp فقط اگر شبکه هنوز تخت باشد. وگرنه `SetKind` نادرست برمی‌گرداند و هیچ‌چیز عوض نمی‌شود؛ پنجره پیام می‌دهد و «Reset shape» راه برگشت است. هنگام جابه‌جایی تصویر روی لایه نمی‌پرد (تست `SwitchingFromFree_DoesNotChange…`).",
      "**دو روش پیاده‌سازی (CPU و GPU) و دلیل انتخاب:** CPU (اینجا): نگاشت معکوس برای هر پیکسل با یک تقسیم؛ قطعی و بایت‌به‌بایت تست‌پذیر؛ هزینه ∝ مساحت ردپا (اندازه‌گیری نشد). GPU (**اجرا نشد**): fragment shader با `uInvH`؛ برای مش، رأس‌ها با مختصات بافت و درون‌یابی سخت‌افزار. شیدر در گام ۷ آمده است. CPU برای Commit و مرجع تست می‌ماند.",
      "**نکات کارایی:** `Footprint` کوچک‌ترین مستطیل را می‌دهد تا فقط همان بازنمونه شود؛ مش ۱۶×۱۶ یعنی ۵۱۲ مثلث و هر مثلث فقط جعبه‌ی خودش را می‌پیماید (جمع ≈ مساحت سطح)؛ هر ضربه‌ی کشیدن یک بار در فریم رندر می‌شود (`OnFrame`، درس ۳۲ب). `stackalloc` برای پایه‌ی برنشتاین؛ بدون تخصیص در حلقه‌ی پیکسل.",
      "**افزودن پارامتر/نوع تازه بدون بازنویسی:** یک نوع تبدیل = یک کلاس `IPixelWarp` + (اختیاری) یک کنترلر + یک مقدار `TransformKind`. `LayerTransform`، `TransformCommand`، `SelectionTransform` و `TransformPreview` دست نمی‌خورند.",
    ],
    diagram: `   pointer (canvas px)
        │
        ▼
 ┌───────────────┐  Free        ┌─────────────────────┐
 │ TransformSession│──────────▶ │ FreeTransformController│─▶ Affine2 (Matrix)
 │   Kind = ?     │  Distort/    ├─────────────────────┤
 │   SetKind()    │  Perspective │ QuadController       │─▶ Quad ─▶ Homography ─▶ ProjectiveWarp ─┐
 │                │  Warp        │ WarpController       │─▶ WarpGrid (4×4) ──────▶ MeshWarp ──────┤
 └───────┬────────┘              └─────────────────────┘                                          │
         │ Refresh(): _transform.Warp = CurrentWarp()                                              ▼
         ▼                                                                               IPixelWarp  (IsIdentity · CanRender · Footprint · Resample)
 TransformPreview.Update ──▶ LayerTransform.Render()  (lift − hole + warped·(1−α))  ◀────────────┘
         │                         │ Commit: ONE TransformCommand (pixels + selection)
         ▼                         ▼
   layer pixels (preview)    UndoStack`,
    diagramCaption: "نمودار جریان درس ۴۱: سه نوع تازه فقط یک `IPixelWarp` تولید می‌کنند؛ مسیر Free (ماتریس آفین) دست‌نخورده می‌ماند.",
  },
  steps: [
    {
      title: "گام ۱ — ریاضی: `Homography` و `Quad`",
      body: [
        "`Homography` یک `readonly record struct` با نه عدد است (برابری مقداری رایگان می‌آید؛ منبع در منابع). `TryApply` نقطه‌ی «پشت افق» را رد می‌کند؛ بدون این قاعده، نگاشت معکوس در آن‌سوی افق یک تصویر قرینه می‌کشد (تست `BehindTheHorizon_NothingIsPainted`). `Then` ضرب ماتریس است و ترتیبش (اول این، بعد بعدی) تست شده.",
        "`Quad` چهار گوشه است با ترتیب ثابت TL، TR، BR، BL. `IsStrictlyConvex` چهار «چرخش» (ضرب خارجی لبه‌های متوالی) را می‌سنجد؛ آینه‌شده هم معتبر است (علامت‌ها همه منفی‌اند). `TryToAffine` راه برگشت به Free را می‌دهد.",
      ],
      files: [f("src/PaintApp.Core/Geometry/Homography.cs", "جدید"), f("src/PaintApp.Core/Geometry/Quad.cs", "جدید")],
      figures: [
        {
          src: "figures/l41-distort-warp.png",
          alt: "چهار پنل: تصویر اصلی، Distort، Perspective و Warp",
          caption: "قبل/بعد (مرجع CPU، نه عکس برنامه و نه Photoshop): از چپ — اصلی؛ Distort با چهار گوشه‌ی آزاد؛ Perspective (ذوزنقه‌ی متساوی‌الساقین، خطوط شبکه به نقطه‌ی گریز می‌روند و لبه‌ی نزدیک کشیده/محو است)؛ Warp با شش نقطه‌ی کشیده‌شده. تولید با `Figures41.cs` و دیده‌شده با چشم.",
        },
      ],
      callouts: [
        { kind: "info", title: "چرا M22 = 1؟", text: "ماتریس هموگرافی تا یک ضریب مقیاس یکتاست؛ ثابت‌کردن `M22 = 1` هشت مجهول می‌دهد. حالت منحط (همه‌ی `w` صفر در `(0,0)`) در این قرارداد نمی‌گنجد، ولی ما `w(0,0) = 1` را هر بار می‌سنجیم و `TryFromQuad` برای چنین چهارضلعی «نادرست» برمی‌گرداند." },
      ],
    },
    {
      title: "گام ۲ — بازنمونه‌گیرها: `IPixelWarp`، پرسپکتیو و مش",
      body: [
        "`Resampler.SampleAt` همان دو نمونه‌گیر خصوصی درس ۲۱ب را (با یک تابع `internal`) به اشتراک می‌گذارد تا آفین، پرسپکتیو و مش دقیقاً یک جور نمونه بگیرند. `IPixelWarp` چهار چیز می‌پرسد: آیا تغییری می‌دهد؟ آیا قابل‌رسم است؟ کجای بوم را لمس می‌کند؟ پیکسل‌هایش را بده.",
        "`ProjectiveResampler` برای هر مرکز پیکسل مقصد، `back.TryApply` را صدا می‌زند؛ `false` = پشت افق = شفاف. `MeshResampler` سطح را به n×n خانه و هر خانه را به دو مثلث می‌شکند و هر مثلث را با مختصات بری‌سنتریک `λ₀، λ₁، λ₂` می‌پیماید؛ شرط درون‌بودن `λ ≥ −10⁻⁹` است (لبه‌ی مشترک دو مثلث را هر دو می‌پوشانند، پس سوراخ نیست؛ مثلث بعدی مثلث قبلی را رونویسی می‌کند — قطعی). `WarpGrid` ورقه‌ی بزیه را ارزیابی و `IsFlat` می‌سنجد.",
      ],
      files: [
        f("src/PaintApp.Core/Transforms/Resampler.cs", "تغییر: `SampleAt` (internal) افزوده شد؛ بقیه بدون تغییر"),
        f("src/PaintApp.Core/Transforms/ProjectiveResampler.cs", "جدید: `IPixelWarp`، `ProjectiveResampler`، `ProjectiveWarp`"),
        f("src/PaintApp.Core/Transforms/WarpGrid.cs", "جدید: `WarpGrid`، `MeshResampler`، `MeshWarp`"),
      ],
      callouts: [
        { kind: "warn", title: "لبه‌ی Warp دندانه‌دار است", text: "در مش هر پیکسل یا درون مثلث است یا نیست؛ نیم‌پیکسل محوشدگی بیلینیر که `Resampler` و `ProjectiveResampler` دارند اینجا نیست. راه‌حل (ابرنمونه‌گیری ۴×۴ لبه) پیاده نشد؛ بدهی ۱۹۰." },
      ],
    },
    {
      title: "گام ۳ — اتصال به `LayerTransform` و به انتخاب",
      body: [
        "فقط یک ویژگی افزوده شد: `LayerTransform.Warp`. وقتی تهی است همه‌چیز مثل درس ۲۱ب است؛ وقتی پر است، `Footprint`، شرط «تغییر نمی‌دهد» و بازنمونه از آن می‌آیند و `Commit` انتخاب را با همان نگاشت می‌برد. `SelectionTransform.Apply` یک سربار با `IPixelWarp` گرفت. هر دو ستون «سوراخ + مقصد» و `TransformCommand` همان‌اند، پس Undo بایت‌به‌بایت تست‌شده‌ی قبلی بی‌تغییر کار می‌کند.",
      ],
      files: [
        f("src/PaintApp.Core/Transforms/LayerTransform.cs", "تغییر: ویژگی `Warp`؛ `Footprint`، `Render` و `Commit` آن را می‌شناسند"),
        f("src/PaintApp.Core/Transforms/SelectionTransform.cs", "تغییر: سربار `Apply(mask, IPixelWarp, mode)`"),
      ],
    },
    {
      title: "گام ۴ — ریاضی کشیدن و کنترلرها",
      body: [
        "`QuadMath` توابع خالص است (مثل `FreeTransformMath`): خروجی فقط تابع (چهارضلعی شروع کشیدن، اشاره‌گر شروع، اشاره‌گر اکنون، کلیدها)؛ پس یک موقعیت اشاره‌گر همیشه یک چهارضلعی می‌دهد. کنترلرها حرکت را **نسبی** می‌گیرند: اگر یک پیکسل کنار گوشه کلیک کنید گوشه نمی‌پرد (تست `DraggingACorner_FollowsThePointerMovement…`).",
        "`QuadController` شکل نامعتبر را نمی‌پذیرد و «می‌چسبد» (به توضیح طراحی نگاه کنید). `WarpController` هر موقعیت متناهی را می‌پذیرد، چون تاشدن Warp انتخاب خلاقانه است. هر دو Undo/Redo داخل جلسه (فهرستی از چهارضلعی/شبکه‌ی تغییرناپذیر) و Reset (خودش یک مرحله) دارند.",
      ],
      files: [
        f("src/PaintApp.Core/Transforms/QuadMath.cs", "جدید"),
        f("src/PaintApp.Core/Transforms/QuadController.cs", "جدید"),
        f("src/PaintApp.Core/Transforms/WarpController.cs", "جدید"),
      ],
    },
    {
      title: "گام ۵ — جلسه: `SetKind` و مسیردهی",
      body: [
        "`TransformSession` یک `Kind` گرفت و هر عملیات اشاره‌گر به کنترلر همان نوع می‌رود. `Refresh` پیش از هر پیش‌نمایش `Warp` را روی `LayerTransform` می‌گذارد (برای Free تهی). `Commit` برای Free همان `_controller.Commit` است و برای بقیه `_transform.Commit(history, selection, \"Distort\" …)`؛ در هر دو **یک** مرحله‌ی Undo. `FreeTransformController.ReplaceMatrix` برگشت از چهارضلعی متوازی‌الاضلاع به Free را (به‌صورت یک مرحله) می‌دهد. `TransformOverlay` سه بخش اختیاری گرفت (`ShowPivot`، `Lines`، `ControlPoints`) تا فراخوانی‌های قدیمی همان‌طور کامپایل شوند.",
      ],
      files: [
        f("src/PaintApp.Core/Transforms/FreeTransformController.cs", "تغییر: `ReplaceMatrix`"),
        f("src/PaintApp.Core/Transforms/TransformOverlay.cs", "تغییر: سه عضو اختیاری"),
        f("src/PaintApp.Core/Transforms/TransformSession.cs", "تغییر: `TransformKind`، `Kind`، `SetKind`، `ResetShape`، مسیردهی همه‌ی عملیات، `Describe`"),
      ],
    },
    {
      title: "گام ۶ — پنجره‌ی WPF (کامپایل‌شده، اجرا نشده)",
      body: [
        "پنل Free Transform یک `ComboBox` نوع و دکمه‌ی «Reset shape» گرفت؛ کادرهای عددی و Flip در غیرِ Free غیرفعال‌اند (`ShowKind`). `MainWindow.FreeTransform.cs` رویداد `KindChanged` را به `SetKind` وصل می‌کند و اگر رد شد، نوع را در کنترل برمی‌گرداند و علت را در نوار وضعیت می‌گوید. رسم: چهارضلعی/خط‌های شبکه‌ی کنترل (`Polyline`)، مربع‌های دستگیره و دایره‌های ۱۶ نقطه‌ی Warp؛ محور (pivot) فقط در Free کشیده می‌شود.",
        "**کاربرد:** رسم چند خط → Ctrl+T → در پنل نوع را انتخاب کنید → دستگیره‌ها را بکشید → Enter. **میانبر Adobe (Ctrl+Alt+Shift) پیاده نشد**؛ انتخاب از پنل است (بدهی ۱۹۱).",
      ],
      files: [
        f("src/PaintApp.Wpf/Panels/FreeTransformPanel.xaml", "تغییر: انتخابگر نوع، Reset shape، نام‌گذاری ردیف‌ها"),
        f("src/PaintApp.Wpf/Panels/FreeTransformPanel.xaml.cs", "تغییر: `KindChanged`، `ResetShapeRequested`، `ShowKind`"),
        f("src/PaintApp.Wpf/MainWindow.FreeTransform.cs", "تغییر: اتصال رویدادها، رسم شبکه/نقطه‌ها، `ShowPivot`"),
      ],
      callouts: [
        { kind: "unverified", title: "آزمایش نشده روی ویندوز", text: "XAML و کد WPF فقط با `-warnaserror` کامپایل شد. `ComboBox.SelectionChanged` با `IsLoaded`، `Polyline` روی `Canvas` و هم‌خوانی رنگ‌ها اجرا نشدند. اگر پس از جابه‌جایی نوع، پنل با نوع نادرست مانده بود، اول `ShowKind` را ببینید." },
      ],
    },
    {
      title: "گام ۷ — تست، تشخیص، تصویر و طراحی GPU",
      body: [
        "۵۹ تست تازه (`DistortWarpTests`، ۱۱۲۵ ← ۱۱۸۴): ریاضی هموگرافی (از جمله خاصیتی که کپی فرمول نمی‌تواند جعل کند: مرکز کادر روی تقاطع قطرها می‌نشیند)، رد چهارضلعی‌های ناجور، بازنمونه‌گیرها، کنترلرها و رفتار کامل جلسه (پیش‌نمایش، Cancel بایت‌به‌بایت، یک مرحله Undo، انتخاب، قواعد جابه‌جایی). `SelfCheck` یک مورد `distort-warp` گرفت (اکنون ۱۳ مورد) و چک‌لیست ویندوز مورد ۴۱.",
        "**شیدر GPU (فقط طراحی؛ اجرا و کامپایل نشده، در پروژه نیست):** وارون هموگرافی را به‌صورت `mat3` می‌فرستید و در fragment shader مختصات منبع را می‌سازید. چون تقسیم بر `w` در خود شیدر است، به `w` درست مثل CPU نیاز است و `w ≤ 0` باید دور ریخته شود.",
      ],
      files: [
        f("tests/PaintApp.Core.Tests/DistortWarpTests.cs", "جدید: ۵۹ تست"),
        f("src/PaintApp.Core/Diagnostics/SelfCheck.cs", "تغییر: بررسی `distort-warp`"),
        f("src/PaintApp.Core/Diagnostics/ManualChecklist.cs", "تغییر: مورد ۴۱"),
        f("tools/PaintApp.Preview/Figures41.cs", "جدید: تصویر قبل/بعد"),
        {
          path: "shaders/homography.frag",
          lang: "glsl",
          snippetOnly: true,
          note: "طراحی؛ اجرا نشده",
          code: `#version 330 core
// آزمایش نشده — طراحی برای درس ۴۰/۳۹. uInvH = وارون هموگرافی (منبع محلی ← بوم) به‌صورت ستونی.
uniform sampler2D uSource;     // پیکسل‌های بلندشده، premultiplied
uniform mat3 uInvH;            // canvas px -> source px
uniform vec2 uSourceSize;
in vec2 vCanvas;               // مرکز پیکسل مقصد، بر حسب پیکسل بوم
out vec4 outColor;

void main()
{
    vec3 p = uInvH * vec3(vCanvas, 1.0);
    if (p.z <= 1e-9) discard;                     // پشت افق، مثل Homography.TryApply
    vec2 uv = p.xy / p.z / uSourceSize;
    if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) discard;
    outColor = texture(uSource, uv);              // GL_LINEAR ~ Bilinear (نیم‌پیکسل لبه با CPU فرق دارد)
}
`,
        },
      ],
    },
  ],
  changes: [
    "جدید: `Geometry/Homography.cs`، `Geometry/Quad.cs`، `Transforms/ProjectiveResampler.cs` (شامل `IPixelWarp`)، `Transforms/WarpGrid.cs` (شامل `MeshResampler`)، `Transforms/QuadMath.cs`، `Transforms/QuadController.cs`، `Transforms/WarpController.cs`، `tests/DistortWarpTests.cs`، `tools/PaintApp.Preview/Figures41.cs`، تصویر `l41-distort-warp.png`.",
    "تغییر: `Resampler` (`SampleAt`)، `LayerTransform` (`Warp`)، `SelectionTransform` (سربار)، `TransformOverlay` (سه عضو اختیاری)، `FreeTransformController` (`ReplaceMatrix`)، `TransformSession` (`Kind`، `SetKind`…)، `SelfCheck` (۱۳ بررسی)، `ManualChecklist` (۲۱ مورد)، پنل Free Transform و `MainWindow.FreeTransform.cs`.",
    "حذف: هیچ فایل یا درسی حذف نشد. مسیر Free (ماتریس آفین) و انجین براش دست نخورد؛ ۱۱۲۵ تست قبلی بدون تغییر سبزند.",
  ],
  testing: {
    manual: [
      "ویندوز: Help ▸ Self-check… ← سیزده خط PASS، از جمله `distort-warp`.",
      "چند خط بکشید، Ctrl+T، در پنل Distort را بزنید؛ گوشه‌ها، لبه‌ها، داخل و بیرون کادر را بکشید؛ Shift و Alt را امتحان کنید.",
      "Perspective: گوشه‌ی بالا را کنار بکشید؛ سعی کنید یک گوشه را از روی گوشه‌ی مقابل رد کنید (باید روی آخرین جای معتبر بماند). سپس Free را بزنید (باید رد شود و علت را بگوید)، Reset shape و دوباره Free.",
      "Warp: نقطه‌ها و داخل سطح را بکشید؛ Ctrl+Z داخل جلسه دو بار، Ctrl+Y یک بار؛ Enter؛ Ctrl+Z و Ctrl+Y روی سند.",
      "با یک انتخاب مستطیلی Perspective را اعمال کنید و Ctrl+Z بزنید؛ انتخاب باید با پیکسل‌ها برگردد.",
    ],
    automated: [
      "`dotnet test`: ۱۱۸۴ تست، همه موفق (۱۱۲۵ ← ۱۱۸۴؛ ۵۹ تازه در `DistortWarpTests`). SDK `11.0.101` روی لینوکس.",
      "ساخت کل solution (Core، Rendering، Wpf با XAML، Preview و تست‌ها) با `-warnaserror` موفق.",
      "SelfCheck روی هر دو سطح (`tiled` و `cpu`) با تست‌های موجود `SelfCheckTests` اجرا می‌شود و `distort-warp` را هم می‌گیرد.",
      "جهش: ۱۲ از ۱۲ گرفته شد؛ M9 (`ReplaceMatrix` ماتریس را نگذارد) ابتدا **جان به در برد** و با افزودن تأیید `PivotCanvas` و برابری پیکسل‌ها به تست `ADistortThatIsAParallelogram…` گرفته شد. بقیه: همسایه‌ی Perspective قرینه نشود، `w` منفی پذیرفته شود، چهارضلعی آینه‌شده رد شود، شکل نامعتبر پذیرفته شود، انتخاب از نگاشت بی‌خبر باشد، هر چهارضلعی «متوازی‌الاضلاع» حساب شود، وزن برنشتاین غلط، علامت Perspective عمودی، علامت بری‌سنتریک، تغییرنکردن هم Commit شود، Alt قرینه نکند.",
    ],
    commonErrors: [
      { error: "پشت افق یک تصویر قرینه‌ی شبح‌وار دیده می‌شود", cause: "نگاشت معکوس با `w ≤ 0` هم مختصات می‌دهد", fix: "`TryApply` باید `w > 10⁻⁹` را بخواهد؛ تست `BehindTheHorizon_NothingIsPainted`." },
      { error: "گوشه با کلیک می‌پرد", cause: "گوشه را مطلق روی اشاره‌گر گذاشته‌اید", fix: "حرکت را نسبی (`to − from`) بگیرید." },
      { error: "سوراخ بین مثلث‌های مش", cause: "شرط درون‌بودن با `> 0` به‌جای `≥ −ε`", fix: "`ε = 10⁻⁹` و رونویسی مثلث بعدی." },
      { error: "تصویر بعد از جابه‌جایی نوع می‌پرد", cause: "چهارضلعی پس از جابه‌جایی از ماتریس درست ساخته نشده", fix: "`Quad.Transform(Box, Matrix)` را بسازید و `Refresh` را یک بار بزنید؛ تست `SwitchingFromFree…`." },
      { error: "پیش‌نمایش روی لایه جا می‌ماند", cause: "`Render` پیکسل‌های پیش‌نمایش را «قبل» خوانده است", fix: "`TransformPreview.Update` همیشه اول Restore می‌کند؛ `Commit` هم." },
    ],
    debug: [
      "`session.Describe()` چهار گوشه یا وضعیت Warp را چاپ می‌کند؛ `Overlay(1)` را بنویسید و با چشم مقایسه کنید.",
      "`Homography.TryFromQuad(w, h, quad, out h)` را روی چهارضلعی مشکوک جدا اجرا کنید؛ `false` یعنی محدب نیست یا یک گوشه پشت افق است.",
      "برای مش: `MeshResampler.Footprint` را با مستطیل رسم‌شده مقایسه کنید؛ باید همه‌ی پیکسل‌های غیرشفاف داخلش باشند (تست `TheMesh_IsDeterministic…`).",
    ],
  },
  projectManagement: {
    title: "افزودن پارامتر یا عملیات جدید بدون بازنویسی انجین",
    points: [
      "انجین براش در این درس دست نخورد؛ هر ده گروه نقشه‌ی براش با همان ۱۱۲۵ تست قبلی سبز ماندند (`PaintApp.Core/Brushes` بدون تفاوت با درس ۳۷).",
      "تبدیل جدید (مثلاً Puppet Warp یا Arc preset): یک کلاس `IPixelWarp`، یک کنترلر، یک مقدار `TransformKind`؛ `LayerTransform`، Undo و انتخاب بدون تغییر.",
      "پارامتر جدید براش همچنان فقط یک فیلد در `BrushSettings` + یک مرحله در pipeline است (درس ۱۶)؛ این درس آن را عوض نکرد.",
      "قاعده‌ی جابه‌جایی نوع در `SetKind` متمرکز است؛ پنجره هیچ قاعده‌ای ندارد و فقط پیام می‌دهد.",
    ],
  },
  exercises: [
    {
      q: "مستطیل ۴۰×۳۰ در (۲۰، ۱۰) است. در حالت Perspective گوشه‌ی بالا-چپ را ۶ پیکسل به راست و ۲ پیکسل به پایین بکشید. چهار گوشه چیست؟",
      hint: "محور غالب افقی است؛ حرکت عمودی نادیده گرفته می‌شود.",
      answer: "`P0 = (26، 10)`، `P1 = (54، 10)` (همسایه‌ی هم‌لبه ۶ پیکسل به چپ)، `P2 = (60، 40)`، `P3 = (20، 40)`. تست `Perspective_HasNoSideHandles_AndMirrorsCornerMoves` همین را می‌سنجد.",
    },
    {
      q: "چرا مرکز مستطیل منبع بعد از Distort روی تقاطع دو قطر چهارضلعی می‌نشیند، نه روی میانگین چهار گوشه؟",
      answer: "هموگرافی خط راست را راست نگه می‌دارد، پس قطرها قطر می‌مانند و مرکز (تقاطع قطرهای مستطیل) روی تقاطع قطرهای تصویر می‌افتد. میانگین گوشه‌ها فقط برای متوازی‌الاضلاع همان است. تست `FromQuad_TheCenterLandsWhereTheDiagonalsCross`.",
    },
    {
      q: "تمرین: لبه‌ی دندانه‌ی Warp را با ابرنمونه‌گیری ۴×۴ نرم کنید. چه چیزی در `MeshResampler` عوض می‌شود و کدام تست باید ثابت بماند؟ (پاسخ آزمایش نشده است.)",
      answer: "برای پیکسلی که مرکزش بیرون است ولی ۱۶ زیرنمونه‌اش بعضی درون‌اند، آلفا را به نسبت آن‌ها کم کنید. `AFlatMesh_EqualsAPlainMove` (مقایسه با `Nearest`) باید برای پیکسل‌های درون ثابت بماند و فقط حلقه‌ی لبه عوض شود؛ تست تازه: جمع آلفای لبه به مساحت مثلث‌ها نزدیک باشد.",
    },
  ],
  resources: [
    { title: "Adobe Help — Use the Free Transform command (Ctrl = Distort آزاد، Alt = نسبت به مرکز، Ctrl+Alt+Shift روی گوشه = Perspective، دکمه‌ی Warp؛ متن از نتیجه‌ی web_search خوانده شد، بازیابی مستقیم صفحه انجام نشد)", url: "https://helpx.adobe.com/photoshop/using/free-transformations-images-shapes-paths.html", kind: "official", verified: true },
    { title: "Microsoft Learn — Records (C# reference): `readonly record struct`، برابری مقداری، عبارت `with`", url: "https://learn.microsoft.com/dotnet/csharp/language-reference/builtin-types/record", kind: "official", verified: true },
    { title: "Paul Heckbert — Fundamentals of Texture Mapping and Image Warping (۱۹۸۹؛ مرجع کلاسیک نگاشت مربع↔چهارضلعی؛ باز نشد)", url: "https://www.cs.cmu.edu/~ph/texfund/texfund.pdf", kind: "community", verified: false },
  ],
  dotnetNotes: [],
  dotnetNoNewNote:
    "قابلیت تازه‌ی .NET 10/11 لازم نشد. از `readonly record struct`، عبارت‌های مجموعه `[..]`، تطبیق الگو و `ArgumentOutOfRangeException.ThrowIfLessThan` استفاده شده؛ همه قدیمی‌ترند (C# 9–12 / .NET 8) و فقط برای کامل‌بودن ذکر می‌شوند.",
};
