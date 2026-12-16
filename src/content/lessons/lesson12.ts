import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson12.code";

const r = String.raw;
/** فایل کامل و کامپایل‌شده‌ی درس (از lesson12.code.ts) با یادداشت اختیاری. */
const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson12: Lesson = {
  id: "12-transfer",
  order: 12,
  title: "Transfer: Flow Jitter و Opacity Jitter",
  subtitle: "تغییر تصادفی یا کنترل‌شده‌ی شدت رنگ هر مهر؛ و مدل «سقف شفافیت برای هر مهر»",
  minutes: 110,
  tags: ["Transfer", "flow jitter", "opacity jitter", "minimum flow", "minimum opacity", "stroke buffer", "opacity ceiling", "cap pass"],
  problem: {
    story: [
      "تا درس ۱۱ هر مهر با همان `Flow` براش رسم می‌شد و `Opacity` فقط یک سقف برای کل ضربه بود (درس ۵). نقاش‌ها برای ذغال، آبرنگ و گرد و غبار می‌خواهند شدت هر مهر کمی عوض شود: یا با تصادف (jitter) یا با فشار/جهت/Fade. در Photoshop این گروه «Transfer» نام دارد.",
      "Flow Jitter ساده است: ضریبی روی `dab.Flow`. دشواری در **Opacity Jitter** است: در مدل ما `Opacity` سقف **کل ضربه** است و در لحظه‌ی commit اعمال می‌شود؛ مفهومی به نام «شفافیت یک مهر» وجود ندارد. اگر آن را هم ضریبی روی Flow بگیریم، فقط یک Flow Jitter دوم داریم که با هم‌پوشانی مهرها از بین می‌رود (تصویر چپِ شکل ۲).",
    ],
    goals: [
      "پارامتر `TransferDynamics` (Order=۴۰۰) با دو `DynamicValue`: Flow و Opacity (هر کدام کنترل، منحنی، jitter و حداقل).",
      "گسترش مدل خروجی با `Dab.Opacity` (فیلد اختیاری انتهایی، پیش‌فرض ۱) و `DabDraft.Opacity`.",
      "تعریف دقیق و تست‌پذیر «سقف هر مهر» در مرجع CPU و پیاده‌سازی هم‌ارز آن در GPU (پاس دوم، بدون MRT).",
      "UI، تصویر قبل/بعد، تست‌هایی که تکرارپذیری با seed و بی‌اثر بودن حالت خاموش را ثابت کنند.",
    ],
  },
  prerequisites: ["درس ۵ (بافر ضربه، Opacity/Flow)", "درس ۶ و ۸ (`BrushParameter`، `DynamicValue`)", "درس ۱۱ (گسترش `Dab`)"],
  solutions: [
    {
      name: "راه‌حل الف: Opacity Jitter = ضریب دیگری روی Flow",
      description: "`dab.Flow *= opacityFactor`. هیچ تغییری در رندرر لازم نیست.",
      pros: ["صفر کد GPU", "ساده‌ترین تست"],
      cons: ["از Flow Jitter قابل‌تمایز نیست", "با spacing کم، هم‌پوشانی مهرها آن را به ۱ نزدیک می‌کند و اثر محو می‌شود (شکل ۲، چپ)"],
    },
    {
      name: "راه‌حل ب: سقف = بیشینه‌ی Opacity مهرهای پوشاننده (blend از نوع MAX)",
      description: "برای هر پیکسل `cap = max(o_d)` روی مهرهایی که آن را می‌پوشانند؛ `alpha = min(A, cap)`.",
      pros: ["مستقل از ترتیب مهرها"],
      cons: ["با هم‌پوشانی زیاد، بیشینه‌ی چند عدد تصادفی به ۱ میل می‌کند ⇒ باز هم اثر محو می‌شود", "نیاز به `glBlendEquation(GL_MAX)` (تعریف آن در منابع آمده؛ متن صفحه فقط از نتیجه‌ی جست‌وجو دیده شد)"],
    },
    {
      name: "راه‌حل پ: سقف = Opacity «آخرین مهرِ صاحب» پیکسل (بدون blend)",
      description: "مهر پیکسلی را «صاحب» است که پوشش نوک آن ≥ ۰٫۵ باشد. هر مهر صاحب، سقف پیکسل را **بازنویسی** می‌کند (آخری برنده است). `alpha = min(A, cap)`؛ پیکسل بدون صاحب سقف ندارد.",
      pros: ["اثر با هم‌پوشانی زیاد محو نمی‌شود", "فقط یک پاس اضافه‌ی بدون blend", "ریاضی ساده و کاملاً در Core تست‌پذیر (`AlphaMath.Capped`)"],
      cons: ["لبه‌ی دایره‌ی هر مهر دیده می‌شود (شکل ۲، راست؛ ضعف شناخته‌شده)", "یک رندرتارگت اضافه (۴ بایت در پیکسل)", "وابسته به ترتیب مهرها (ترتیب رسترایز instanceها در یک draw call آزموده نشده)"],
      chosen: true,
    },
    {
      name: "راه‌حل ت: بافر موقت برای هر مهر (هر مهر جدا با Opacity خودش ترکیب شود)",
      description: "هر مهر در بافر جدا رسم و با ضریب Opacity روی بافر ضربه ترکیب شود.",
      pros: ["نزدیک‌ترین به شهود «شفافیت هر مهر»"],
      cons: ["یک پاس و یک بازنویسی بافر برای هر مهر: بسیار گران", "بدون سنجش GPU توجیه نمی‌شود"],
    },
  ],
  decision:
    "راه‌حل پ، چون تنها گزینه‌ای است که با spacing کم هم اثر دیدنی دارد، فقط یک پاس بدون blend می‌خواهد و در Core دقیقاً تست می‌شود. این **طراحی ماست** و فرمول Photoshop نیست (صفحه‌ی Adobe با ابزار این محیط باز نشد). بهای آن لبه‌ی دیده‌شونده‌ی دایره‌هاست؛ راه‌حل ت درست‌تر است ولی گران، و برای درس بهینه‌سازی می‌ماند.",
  design: {
    text: [
      "**ترتیب در pipeline**: `TransferDynamics` با Order=۴۰۰ بعد از شکل و پراکندگی و قبل از رنگ اجرا می‌شود. هیچ ویژگی هندسی را عوض نمی‌کند (تست `Transfer_DoesNotMoveOrResizeDabs`)؛ پس spacing، Scatter و Size دست‌نخورده می‌مانند.",
      "**فرمول Flow (طراحی ما)**: `Flow' = Flow · f_F` و `f_F = Min_F + (1 − Min_F)·curve(source)·(1 − J_F·u₁)` با `u₁ ∈ [0,1)`. بازه‌ی نتیجه `[Min_F, 1]` است؛ پس Flow هرگز از مقدار پایه بیشتر نمی‌شود. Control=Off و J=۰ ⇒ `f_F = 1`.",
      "**فرمول Opacity (طراحی ما)**: `o = f_O` با همان شکل (`u₂` از کانال مستقل `transfer.opacity`). `o` در `Dab.Opacity` می‌نشیند و `ToDab` آن را به [۰,۱] می‌برد.",
      "**سقف هر پیکسل**: `cap(x) = o` برای آخرین مهری که `coverage(x) ≥ 0٫5` و `Flow > 0` داشته باشد؛ در غیر این صورت سقف نامحدود. سپس `alpha(x) = min(A(x), cap(x))` و رنگ premultiplied با `k = cap / A` (وقتی `A > cap`) ضرب می‌شود تا رنگ و آلفا سازگار بمانند (`AlphaMath.CapScale`).",
      "**اثر متقابل با Opacity درس ۵**: دو سقف مستقل‌اند و پشت‌سرهم اعمال می‌شوند: اول سقف هر مهر (`min(A, cap)`)، بعد در commit ضرب در `brush.Opacity`. اگر Transfer خاموش باشد، همه‌ی `Dab.Opacity = 1` است و رفتار دقیقاً مثل درس ۱۱ است (تست `Raster_DabsWithOpacityOne_BehaveLikeLesson11`).",
      "**CPU در برابر GPU**: تصمیم دوره ثابت است؛ CPU مقدار `Opacity` را می‌سازد. GPU دو کار می‌کند: (۱) رنگ را مثل قبل در بافر ضربه می‌ریزد؛ (۲) اگر ضربه حداقل یک مهر با سقف < ۱ داشته باشد، **همان draw call instanced** را یک بار دیگر با `uPass=1` به تارگت دومی می‌زند که `r=سقف` و `g=۱ (صاحب دارد)` می‌نویسد، بدون blend. در commit و پیش‌نمایش همان فرمول `min` در شیدر تکرار می‌شود.",
      "**چرا MRT نه؟** MRT یک پاس کم می‌کند ولی `RenderTarget` و FBO درس ۳ را عوض می‌کند. پاس دوم فقط وقتی لازم است که Opacity Jitter روشن باشد؛ هزینه‌ی صفر برای بقیه. سنجش واقعی انجام نشد.",
      "**کارایی**: CPU: دو `DynamicValue.Evaluate` برای هر dab (بدون تخصیص). GPU: یک پاس دوم فقط در صورت نیاز؛ حافظه: یک تارگت RGBA8 هم‌اندازه‌ی بوم. `_capUsed` وقتی true شد تا commit می‌ماند؛ مهرهای بعدی (حتی با Opacity=۱) هم در تارگت سقف می‌نویسند چون ممکن است سقف قدیمی را بازنویسی کنند.",
      "**تکرارپذیری**: هر دو کانال تصادفی از `DabRandom` (بدون حالت) می‌آیند؛ تغییر jitter یکی، اعداد دیگری را جابه‌جا نمی‌کند (تست `FlowAndOpacityUseIndependentRandomNumbers`).",
      "**افزودن پارامتر بدون بازنویسی موتور**: `DabPipeline` و `ParameterSet` تغییر نکردند؛ فقط یک کلاس و یک پنل اضافه شد. تنها گسترش مدل خروجی لازم بود (`Dab.Opacity`) که طبق قاعده‌ی درس ۱۱ هم‌زمان در رندرر GPU و رسترایزر CPU آمد.",
    ],
    diagram: r`
 Control --> DynamicValue(Flow)    --> dab.Flow    --+
 Control --> DynamicValue(Opacity) --> dab.Opacity --+   (Order 400)
                                                     v
 CPU: A(x) = over(coverage * flow * alpha)
      cap(x) = Opacity of the LAST dab with coverage(x) >= 0.5   (none -> no cap)
 GPU: pass 0: stroke buffer (premultiplied RGBA)
      pass 1: cap target (r = cap, g = owned flag), no blending
                                                     v
 final(x) = min(A(x), cap(x)) * strokeOpacity   (color scaled by cap/A when A > cap)
`,
    diagramCaption: "Flow روی انباشت اثر می‌گذارد؛ Opacity سقف جداگانه می‌سازد و بعد از آن Opacity کل ضربه اعمال می‌شود.",
  },
  steps: [
    {
      title: "گام ۱ — مدل داده و ریاضی سقف (تست‌اول)",
      body: [
        "`Dab` یک فیلد اختیاری انتهایی `Opacity = 1` می‌گیرد؛ `DabDraft` همین را با مقدار اولیه‌ی ۱ و clamp در `ToDab`. در `AlphaMath` سه چیز اضافه می‌شود: ثابت `OwnerCoverage = 0٫5` (قرارداد «صاحب پیکسل»)، `Capped` و `CapScale`. فراخوانی‌های قدیمی بدون تغییر کامپایل می‌شوند چون پارامتر جدید آخر است و پیش‌فرض دارد.",
      ],
      files: [f("src/PaintApp.Core/Brushes/Dab.cs", "تغییر: فیلد `Opacity`."), f("src/PaintApp.Core/Brushes/Engine/DabDraft.cs", "تغییر: `Opacity` و clamp."), f("src/PaintApp.Core/Compositing/AlphaMath.cs", "تغییر: `OwnerCoverage`، `Capped`، `CapScale`.")],
      callouts: [{ kind: "tip", title: "قرارداد «بدون صاحب»", text: "در CPU سقف `-1` یعنی «هیچ مهری مالک این پیکسل نیست». در GPU همین مفهوم با `g = 0` در تارگت سقف کد می‌شود، چون بافر RGBA8 مقدار منفی ندارد." }],
    },
    {
      title: "گام ۲ — پارامتر TransferDynamics",
      body: [
        "کلاس کوچک زیر تمام کار پارامتر است. `Clone` هر دو `DynamicValue` را عمیقاً کپی می‌کند (چون قابل‌ویرایش‌اند و به UI bind می‌شوند؛ تست `Clone_DoesNotShareDynamicValues`).",
      ],
      files: [f("src/PaintApp.Core/Brushes/Dynamics/TransferDynamics.cs", "جدید.")],
    },
    {
      title: "گام ۳ — رسترایزر مرجع CPU",
      body: ["`CpuStrokeRaster` برای هر پیکسل `_cap` نگه می‌دارد (مقدار اولیه‌ی `-1`)؛ ایندکسر و `TotalAlpha` و `ToRgba` همه آلفای **پس از سقف** را برمی‌گردانند. اگر هیچ مهری Opacity < ۱ نداشته باشد، نتیجه مثل درس ۱۱ است."],
      files: [f("src/PaintApp.Core/Preview/CpuStrokeRaster.cs", "تغییر: آرایه‌ی `_cap` و محاسبه‌ی آلفای مؤثر.")],
    },
    {
      title: "گام ۴ — GPU: پاس دوم، commit و پیش‌نمایش (آزمایش‌نشده روی GPU)",
      body: [
        "`BrushRenderer` مقدار `Opacity` را در float دوازدهم هر dab می‌فرستد (قبلاً بلااستفاده بود؛ اندازه‌ی instance عوض نمی‌شود). با `uPass=1` همان fragment shader فقط `(opacity, 1, 0, 1)` می‌نویسد و پیکسل‌هایی را که پوشش < ۰٫۵ دارند `discard` می‌کند. `StrokePainter` تارگت سقف را دارد، در commit همان فرمول را اعمال و سپس آن را پاک می‌کند. `CanvasRenderer` پیش‌نمایش را با همان فرمول می‌سازد (تابع `strokeAt`)؛ دو کپی از یک فرمول باید با هم عوض شوند.",
      ],
      files: [
        f("src/PaintApp.Rendering/BrushRenderer.cs", "تغییر: `uPass`، `vOpacity`، پاس دوم."),
        f("src/PaintApp.Rendering/StrokePainter.cs", "تغییر: تارگت سقف، `_capUsed`، commit."),
        f("src/PaintApp.Rendering/CanvasRenderer.cs", "تغییر: پیش‌نمایش با سقف."),
      ],
      callouts: [
        { kind: "unverified", title: "هیچ‌کدام از این شیدرها روی GPU اجرا نشده‌اند", text: "فقط کامپایل C# (با `-warnaserror`) انجام شد. دو فرض آزموده‌نشده: (۱) ترتیب رسترایز instanceها در یک draw call همان ترتیب بافر است (مشخصات OpenGL ترتیب primitiveها را حفظ می‌کند؛ درس ۲ آن را «رفتار رایج» خوانده بود)؛ (۲) شماره‌ی واحدهای بافت ۰/۱/۲ در `CanvasRenderer` و `StrokePainter`." },
      ],
    },
    {
      title: "گام ۵ — UI، تست‌ها و تصاویر",
      body: ["پنل Transfer همان `DynamicValueEditor` درس ۸ را دوبار به‌کار می‌برد و با `ParameterPanel.Bind<TransferDynamics>` به براش وصل می‌شود. ۱۵ تست جدید در `TransferDynamicsTests` و سه شکل در `Figures12` (خروجی مرجع CPU)."],
      files: [
        f("src/PaintApp.Wpf/Panels/TransferPanel.xaml", "جدید."),
        f("src/PaintApp.Wpf/Panels/TransferPanel.xaml.cs", "جدید."),
        f("src/PaintApp.Wpf/Panels/BrushPanels.xaml", "تغییر: افزودن `TransferPanel`."),
        f("tests/PaintApp.Core.Tests/TransferDynamicsTests.cs", "جدید: ۱۵ تست."),
        f("tools/PaintApp.Preview/Figures12.cs", "جدید."),
      ],
      figures: [
        { src: "figures/l12-flow-jitter.png", alt: "قبل: بدون Flow Jitter؛ بعد: Flow Jitter=۱ با حداقل ۰٫۱۵", caption: "شکل ۱: Flow Jitter با spacing بزرگ — هر مهر شدت متفاوت دارد (چپ: خاموش، راست: روشن)." },
        { src: "figures/l12-flow-vs-opacity.png", alt: "چپ: Flow Jitter با spacing کم؛ راست: Opacity Jitter با spacing کم", caption: "شکل ۲: spacing = ۰٫۰۸. چپ: Flow Jitter — هم‌پوشانی زیاد اثر را کاملاً محو می‌کند. راست: Opacity Jitter (سقف آخرین مهر) — اثر می‌ماند، ولی لبه‌ی دایره‌ها دیده می‌شود. این ضعف طراحی است، نه خطای رسم." },
        { src: "figures/l12-opacity-pressure.png", alt: "قبل: بدون کنترل؛ بعد: Opacity با فشار", caption: "شکل ۳: Opacity با کنترل فشار؛ فشار در طول مسیر از ۰ تا ۱ می‌رود." },
      ],
    },
  ],
  changes: [
    "جدید (Core): `TransferDynamics`. تغییر: `Dab` (Opacity)، `DabDraft`، `AlphaMath` (`OwnerCoverage`، `Capped`، `CapScale`)، `CpuStrokeRaster` (سقف هر پیکسل).",
    "تغییر (Rendering): `BrushRenderer` (پاس سقف)، `StrokePainter` (تارگت سقف)، `CanvasRenderer` (پیش‌نمایش).",
    "جدید (Wpf): `TransferPanel`؛ تغییر: `BrushPanels.xaml`. جدید (ابزار): `Figures12.cs`. جدید (تست): `TransferDynamicsTests` (۱۵).",
    "رفتار برای کاربر: با Transfer خاموش هیچ چیز عوض نمی‌شود.",
  ],
  testing: {
    manual: [
      "(ویندوز، آزمایش نشده) Transfer روشن، Flow Jitter=۱، spacing=۰٫۶: مهرها شدت‌های متفاوت داشته باشند.",
      "(آزمایش نشده) Opacity Jitter=۱ با spacing=۰٫۰۸: الگوی خروجی GPU باید شبیه شکل ۲ (راست) باشد، از جمله لبه‌ی دایره‌ها.",
      "پیش‌نمایش حین کشیدن و نتیجه‌ی بعد از رها کردن قلم باید یکسان باشند (دو کپی از فرمول سقف).",
      "Undo/Redo: نتیجه تغییر نکند (به seed ضربه وابسته است).",
    ],
    automated: [
      "TransferDynamicsTests (۱۵): خاموش=بی‌اثر، پیش‌فرض=هم‌ارزی، بازه و میانگین Flow Jitter، حداقل Opacity، کنترل فشار، seed، کانال‌های مستقل، عدم تغییر هندسه، Clone، clamp در ToDab، فرمول‌های `Capped/CapScale`، سقف CPU، «آخرین صاحب»، سازگاری با درس ۱۱، پیکسل بدون صاحب.",
      "۱۲۵ تست قبلی بدون تغییر.",
    ],
    commonErrors: [
      { error: "Opacity Jitter اثری ندارد", cause: "`TransferDynamics.Enabled=false` یا `Opacity.Jitter=0` و Control=Off.", fix: "پنل را فعال و Jitter یا Control را تنظیم کنید." },
      { error: "اثر Opacity Jitter فقط در لبه‌ی مهرها دیده می‌شود", cause: "Flow پایه کم است و `A < cap`؛ سقف وقتی اثر دارد که A از آن بیشتر باشد.", fix: "Flow=۱ بگذارید یا spacing را کم کنید." },
      { error: "رنگ حاشیه‌ها تیره‌تر می‌شود", cause: "رنگ premultiplied در سقف scale نشده (فقط alpha کم شده).", fix: "`CapScale` را روی کل RGBA اعمال کنید (در شیدر: `b *= cap / b.a`)." },
      { error: "همه‌ی ضربه سقف ۰ می‌گیرد", cause: "تارگت سقف بدون بررسی `g>0.5` خوانده شده یا بعد از commit پاک نشده است.", fix: "فقط وقتی `g>0.5` است از `r` استفاده کنید؛ بعد از commit تارگت را پاک کنید." },
    ],
    debug: [
      "تارگت سقف را مستقیم روی صفحه نشان دهید (خروجی `r`) تا ببینید کدام مهر صاحب کدام ناحیه است.",
      "اگر CPU و GPU فرق داشتند، دو مهر هم‌مرکز با Opacity=۰٫۳ و سپس ۰٫۹ رسم کنید؛ نتیجه باید ۰٫۹ باشد و برعکس ۰٫۳ (تست `Raster_LastOwnerWins...`).",
    ],
  },
  projectManagement: {
    title: "ثبت تصمیم و ریسک",
    points: [
      "**ADR-0009**: «Opacity Jitter = سقف آخرین مهر صاحب پیکسل». جایگزین‌های ردشده: الف، ب، ت. پیامد: یک پاس اضافه و لبه‌ی دیده‌شونده‌ی مهرها.",
      "**ریسک**: ظاهر با Photoshop متفاوت است و ترتیب instanceها آزموده نشده. اگر ناکافی بود، راه‌حل ت (بافر موقت) فقط برای ضربه‌های Opacity Jitter فعال شود.",
      "**قاعده‌ی سه کپی**: فرمول سقف سه جا دارد (CPU، commit، پیش‌نمایش). هر تغییر باید سه‌جا اعمال و در تست دستی ثبت شود.",
    ],
    example: {
      path: "commands/12-git.sh",
      lang: "bash",
      snippetOnly: true,
      code: r`
git switch -c feature/12-transfer
git add -A && git commit -m "test: transfer dynamics and opacity ceiling"
git add -A && git commit -m "feat(core): Dab.Opacity, TransferDynamics (order 400)"
git add -A && git commit -m "feat(rendering): per-dab opacity ceiling pass"
node scripts/course.mjs figures 12
git tag lesson-12
`,
    },
  },
  exercises: [
    {
      q: "با `Min_F=0٫3` و `J_F=۱` و Control=Off، بازه‌ی ضریب Flow چیست؟",
      answer: "`f = 0٫3 + 0٫7·(1−u)` ⇒ بین `0٫3` و `1٫0` (ضرب در Flow پایه).",
    },
    {
      q: "یک پیکسل مالک دو مهر پشت‌سرهم با Opacity ۰٫۸ و ۰٫۲ است و `A = 0٫9`. آلفای نهایی چقدر است؟ اگر ترتیب برعکس باشد؟",
      answer: "آخرین مهر برنده است: ترتیب (۰٫۸ سپس ۰٫۲) ⇒ `min(0٫9, 0٫2) = 0٫2`. ترتیب برعکس ⇒ `min(0٫9, 0٫8) = 0٫8` (تست `Raster_LastOwnerWins...` همین را نشان می‌دهد).",
    },
    {
      q: "چرا آستانه‌ی صاحب‌بودن ۰٫۵ است و نه «هر پوششی بزرگ‌تر از صفر»؟",
      answer: "با آستانه‌ی صفر، لبه‌ی بسیار کم‌رنگ هر مهر سقف ناحیه‌ای را بازنویسی می‌کرد که مال آن نیست. ۰٫۵ عددی قراردادی (طراحی ما) است؛ تست `Raster_PixelsWithoutOwner_KeepTheirAlpha` رفتارش را ثابت می‌کند.",
    },
    {
      q: "برای حذف لبه‌ی دیده‌شونده‌ی دایره‌ها چه تغییری می‌کنید؟",
      hint: "کدام فرض «مالکیت ۰ یا ۱» است؟",
      answer: "مالکیت نرم: سقف را با وزن پوشش درون‌یابی کنید (`cap' = lerp(cap_old, o, w)` که `w` تابع نرم پوشش است). این کار خواندن تارگت سقف در شیدر یا blend ویژه می‌خواهد. پیاده‌سازی نشد و آزمایش نشده است.",
    },
  ],
  resources: [
    { title: "OpenGL Wiki — Blending (GL_MIN/GL_MAX؛ متن فقط از نتیجه‌ی جست‌وجو دیده شد، صفحه با ابزار باز نشد)", url: "https://www.khronos.org/opengl/wiki/Blending", kind: "official", verified: false },
    { title: "glBlendEquation — man page بازنشرشده (فقط نتیجه‌ی جست‌وجو)", url: "https://www.dei.isep.ipp.pt/~matos/cg/docs/manual/glBlendEquation.3G.html", kind: "community", verified: false },
    { title: "Photoshop — Transfer options (Opacity Jitter، Flow Jitter؛ helpx با ابزار این محیط باز نشد: 403)", url: "https://helpx.adobe.com/photoshop/using/brush-settings.html", kind: "official", verified: false },
  ],
  dotnetNotes: [],
  dotnetNoNewNote: "قابلیت تازه‌ای از .NET 10/11 لازم نبود؛ از `field`، record struct و پارامتر اختیاری انتهایی استفاده شد.",
};
