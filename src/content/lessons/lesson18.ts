import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson18.code";

const r = String.raw;
/** فایل کامل و کامپایل‌شده‌ی درس (از lesson18.code.ts) با یادداشت اختیاری. */
const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson18: Lesson = {
  id: "18-blend-modes",
  order: 18,
  title: "Blend Mode: حالت ترکیب براش و لایه",
  subtitle: "۱۶ حالت W3C (۱۱ جدا‌پذیر + ۴ ناجدا‌پذیر + Normal)، `BlendMath` و `PixelCompositor.Composite` در CPU، `StrokeBlend` به‌عنوان پارامتر براش (ذخیره در پریست بدون تغییر کد)، `Layer.BlendMode` با Undo، و شیدر GLSL با کپی بک‌دراپ (اجرا نشده)",
  minutes: 140,
  tags: ["blend mode", "multiply", "screen", "overlay", "soft light", "hue", "luminosity", "W3C compositing", "premultiplied alpha", "backdrop copy", "StrokeBlend", "GLSL"],
  problem: {
    story: [
      "تا درس ۱۷ هر ضربه و هر لایه فقط «روی هم» (source-over) قرار می‌گرفت. نقاش‌ها برای سایه، نور، رنگ‌آمیزی خط‌ها و بافت از حالت‌های ترکیب استفاده می‌کنند: Multiply تیره می‌کند، Screen روشن می‌کند، Overlay کنتراست می‌دهد، Color فقط رنگ را عوض می‌کند و روشنایی را نگه می‌دارد. دو جا لازم است: **براش** (ضربه هنگام commit با لایه‌ی فعال ترکیب شود) و **لایه** (لایه هنگام نمایش با آنچه زیرش است).",
      "ایراد ساختاری: فرمول مودها به **رنگ مقصد (backdrop) به‌عنوان ورودی** نیاز دارد، ولی blend ثابت-تابع OpenGL فقط ترکیب خطی ضرایب را می‌دهد. پس GPU باید رنگ مقصد را در شیدر بخواند، و چون شیدر نمی‌تواند از همان بافتی بخواند که در آن می‌نویسد، باید یک کپی بگیریم. این درس با Refactor ۱۷ب (یک نقطه‌ی commit) ممکن شد.",
      "این درس «ساخت براش از انتخاب» و «گروه/ماسک» را شامل نمی‌شود؛ گروه و ماسک به درس ۱۸ب منتقل شد (در گروه، مود Pass Through مطرح می‌شود که اینجا نیست).",
      "هشدار صداقت: فرمول‌های این درس از **W3C Compositing and Blending Level 1** خوانده شد و خروجی‌شان با Photoshop **مقایسه نشده است**. صفحه‌های راهنمای Adobe با ابزار این محیط باز نشد؛ فقط خلاصه‌ی نتیجه‌ی جست‌وجو دیده شد (verified: false). نام مودها یکی است، ولی نمی‌گوییم اعداد یکی‌اند. فرمول ترکیب پیکسل با آلفا و `Layer.Opacity` + مود «طراحی ما» است.",
    ],
    goals: [
      "`BlendMode` با ۱۶ مقدار و `BlendMath` (فرمول W3C §10) به‌عنوان مرجع CPU.",
      "`PixelCompositor.Composite` برای پیکسل premultiplied با آلفا؛ Normal دقیقاً Over قبلی.",
      "`StrokeBlend` (پارامتر براش) + `Layer.BlendMode` + `LayerEditor.SetBlendMode` با Undo + Merge Down با مود.",
      "نسخه‌ی GPU: `BlendGlsl`، کپی بک‌دراپ با `RenderTarget.CopyTo`، سه شیدر (commit، پیش‌نمایش، ترکیب لایه‌ها).",
      "UI: `BlendPanel` و ComboBox در `LayerPanel`.",
      "۳۸ تست جدید و دو تصویر (۱۶ مود، و براش Normal/Multiply).",
    ],
  },
  prerequisites: ["درس ۱۷ب (`PixelCompositor`، `GpuBlendState`)", "درس ۱۷ (لایه‌ها)", "درس ۵ و ۱۲ (بافر ضربه، سقف Opacity)", "درس ۱۵پ (Wet Edges؛ ترتیب Order)", "درس ۱۶ (پریست بازتابی)"],
  solutions: [
    {
      name: "راه‌حل الف: `KHR_blend_equation_advanced` (blend سخت‌افزاری پیشرفته)",
      description: "افزونه‌ی Khronos معادله‌های MULTIPLY_KHR، SCREEN_KHR، OVERLAY_KHR … HSL_LUMINOSITY_KHR را به `glBlendEquation` اضافه می‌کند؛ شیدر با `layout(blend_support_all_equations)` علامت می‌خورد.",
      pros: ["کپی بک‌دراپ لازم نیست", "درایور ممکن است بهینه کند"],
      cons: ["افزونه است و روی هر GPU/درایور تضمین نیست (باید در زمان اجرا بررسی و راه‌حل جایگزین هم نوشته شود)", "اگر یک پیکسل در یک پاس دو بار لمس شود نتیجه تعریف‌نشده است و `glBlendBarrierKHR` لازم است (طبق متن افزونه: «results … undefined if the sample … touched previously in the same pass»)", "دقت ممکن است ۱۶بیت اعشاری باشد", "با مرجع CPU ما یک‌به‌یک قابل مقایسه نیست و تست ندارد"],
    },
    {
      name: "راه‌حل ب: شیدر با کپی بک‌دراپ (انتخابی)",
      description: "قبل از commit یا ترکیب لایه، ناحیه‌ی مقصد را با `BlitFramebuffer` در یک بافت کمکی کپی می‌کنیم؛ شیدر فرمول `compositePremul` را (متن GLSL مشترک) با blend خاموش می‌نویسد. فقط وقتی مود Normal نیست.",
      pros: ["روی هر GPU با OpenGL 3.3 کار می‌کند", "همان فرمول CPU، یک‌به‌یک (و با تست متنی که هر مود در GLSL شاخه دارد)", "پیش‌نمایش و commit یک کد دارند ⇒ WYSIWYG", "مودهای تازه = یک شاخه در GLSL و یک در C#"],
      cons: ["یک کپی بافر برای هر commit/لایه‌ی غیر Normal (برای لایه‌ها تمام بوم)", "حافظه‌ی یک بافت اضافی", "شیدر اجرا نشده"],
      chosen: true,
    },
    {
      name: "راه‌حل پ: فقط CPU (خواندن پیکسل‌ها از GPU، ترکیب و بازنویسی)",
      description: "ناحیه را `glReadPixels` کنیم، با `PixelCompositor` ترکیب کنیم و بنویسیم.",
      pros: ["ساده و کاملاً قابل تست"],
      cons: ["هم‌گام‌سازی GPU→CPU در هر ضربه؛ برای پیش‌نمایش زنده کند", "با هدف دوره (رسم بر پایه‌ی GPU) نمی‌خواند"],
    },
  ],
  decision:
    "راه‌حل ب. مرجع CPU (`BlendMath` + `PixelCompositor`) برای تست و Undo است و شیدر همان را تکرار می‌کند؛ کپی بک‌دراپ هزینه‌ی روشن ولی کنترل‌شده است و فقط برای مودهای غیر Normal پرداخت می‌شود. راه‌حل الف می‌تواند در درس بهینه‌سازی (۲۶) به‌عنوان مسیر سریع اختیاری با بررسی افزونه برگردد.",
  design: {
    text: [
      "**تعریف.** مود ترکیب تعیین می‌کند رنگ منبع `Cs` با رنگ مقصد `Cb` چگونه مخلوط شود. تابع مخلوط `B(Cb, Cs)` روی رنگ **straight** (ضرب‌نشده در آلفا) با مقادیر ۰ تا ۱ است. جدا‌پذیر: هر کانال جدا (Multiply …)؛ ناجدا‌پذیر: هر سه کانال با هم (Hue، Saturation، Color، Luminosity).",
      "**فرمول‌ها (W3C §10، خوانده‌شده):** Multiply `Cb·Cs`؛ Screen `Cb+Cs−Cb·Cs`؛ HardLight: اگر `Cs≤0.5` آنگاه `Cb·2Cs` وگرنه `Screen(Cb, 2Cs−1)`؛ Overlay `HardLight(Cs, Cb)`؛ Darken/Lighten min/max؛ ColorDodge: `Cb=0 → 0`، `Cs=1 → 1`، وگرنه `min(1, Cb/(1−Cs))`؛ ColorBurn: `Cb=1 → 1`، `Cs=0 → 0`، وگرنه `1−min(1,(1−Cb)/Cs)`؛ SoftLight با `D(Cb)` (چندجمله‌ای تا ۰٫۲۵ و بعد `√Cb`)؛ Difference `|Cb−Cs|`؛ Exclusion `Cb+Cs−2CbCs`. ناجدا‌پذیر با `Lum = 0.3R+0.59G+0.11B`، `Sat = max−min`، `SetLum`، `SetSat`، `ClipColor`: Hue `SetLum(SetSat(Cs,Sat(Cb)),Lum(Cb))`، Saturation `SetLum(SetSat(Cb,Sat(Cs)),Lum(Cb))`، Color `SetLum(Cs,Lum(Cb))`، Luminosity `SetLum(Cb,Lum(Cs))`.",
      "**ترکیب با آلفا (premultiplied).** با `as` آلفای منبع و `ab` آلفای مقصد: `co = s.rgb·(1−ab) + d.rgb·(1−as) + as·ab·B(Cb,Cs)` و `ao = as + ab·(1−as)`. با `B = Cs` برابر Over می‌شود. دو نتیجه‌ی مهم: آلفای نتیجه **هرگز** به مود بستگی ندارد؛ و روی مقصد کاملاً شفاف (`ab = 0`) هر مود مثل Normal است. پس Multiply روی لایه‌ی خالی چیزی «ضرب» نمی‌کند؛ برای اثر روی تصویر زیرین باید **مود را روی لایه** گذاشت، نه روی براشی که روی لایه‌ی خالی می‌کشد.",
      "**بازه و دقت.** ورودی و خروجی `B` در ۰..۱ است (تست روی ۲۰۰۰ رنگ تصادفی برای هر ۱۶ مود). پیکسل ۸بیتی premultiplied هنگام un-premultiply در آلفای کم نویزی است؛ برای همین `Cs` و `Cb` به ۰..۱ گیر داده می‌شوند. برای آلفای خیلی کم، خطای ±۱ بیت در رنگ به چند بیت تبدیل می‌شود.",
      "**ترتیب در خط‌لوله و اثر متقابل.** (۱) dabها در بافر ضربه جمع می‌شوند، (۲) سقف Opacity هر مهر (درس ۱۲)، (۳) Wet Edges (درس ۱۵پ)، (۴) × `brush.Opacity`، (۵) **commit با `StrokeBlend` روی پیکسل‌های لایه‌ی فعال** (بک‌دراپ = همان لایه، نه تصویر ترکیب‌شده‌ی همه‌ی لایه‌ها؛ طراحی ما)، (۶) هنگام نمایش، `layer.Opacity` ضرب می‌شود و سپس `layer.BlendMode` با همه‌ی زیرین ترکیب می‌کند. Erase مود را نادیده می‌گیرد. چون `StrokeBlend` فقط در مرحله‌ی ۵ خوانده می‌شود و `Apply` خالی است، هیچ پارامتر dab را تغییر نمی‌دهد.",
      "**Random و seed.** خود Blend Mode تصادفی نیست و seed ندارد؛ هر ورودی یک خروجی. تست‌ها با `new Random(seed)` ثابت (۱۸ تا ۲۵) اجرا می‌شوند و ضربه‌ها با seed ۷ (مثل درس‌های قبل) ⇒ تکرارپذیر.",
      "**افزودن مود جدید بدون بازنویسی انجین.** (۱) یک مقدار به انتهای `BlendMode`، (۲) یک شاخه در `BlendMath.Channel/Blend`، (۳) یک شاخه در `BlendGlsl`. تست `Enum_IsContiguousFromZero_AndTheShaderHasABranchForEveryMode` اگر GLSL فراموش شود می‌شکند. نه `StrokeBlend`، نه پریست، نه `LayerPanel` تغییر نمی‌کنند. **افزودن پارامتر مشابه**: `StrokeBlend` یک کلاس معمولی است و ذخیره در پریست خودکار (تست `BrushBlendMode_IsSavedInPresets…`).",
      "**Merge Down با مود (تعریف ما).** لایه‌ی بالا با مود خودش روی لایه‌ی پایین ترکیب می‌شود (بک‌دراپ = فقط لایه‌ی پایین). اگر لایه‌ی پایین شفاف یا مود غیر Normal داشته باشد، نتیجه با تصویر ترکیب‌شده‌ی نمایشی **برابر نیست**؛ این برابری فقط در حالت Normal/کاملاً مات تست شده و برای حالت‌های دیگر ادعا نمی‌شود.",
    ],
    diagram: r`
 stroke buffer --cap--> --wet edges--> x brush.Opacity = s (premultiplied)
                                                  |
        StrokeBlend.ModeOf(brush)  (Normal if group missing/disabled; Erase ignores it)
                                                  v
 Layer.Surface (d) --> PixelCompositor.Apply(mode, blend, s, d) --> Layer.Surface    [CPU reference + undo patch]
                       GPU: Normal/Erase -> GpuBlendState (fixed function)
                            other        -> RenderTarget.CopyTo(backdrop) ; shader compositePremul(s, texture(backdrop), mode) ; blend OFF

 display:  for layer in bottom..top:  src = pixel * layer.Opacity ;  out = PixelCompositor.Composite(layer.BlendMode, src, out)
           GPU: same compositePremul, backdrop = copy of the target so far
 Composite:  co = s.rgb(1-ab) + d.rgb(1-as) + as*ab*B(Cb,Cs)     ao = as + ab(1-as)       B = BlendMath.Blend(mode, Cb, Cs)
`,
    diagramCaption: "مسیر commit و نمایش با Blend Mode. فرمول یکی است؛ فقط روش رسیدن رنگ مقصد به آن (CPU: پیکسل؛ GPU: کپی بافت) فرق می‌کند.",
  },
  steps: [
    {
      title: "گام ۱ — `BlendMode` و `BlendMath` (مرجع CPU)",
      body: ["enum با مقادیر عددی ثابت (قرارداد با GLSL؛ فایل پریست **نام** را ذخیره می‌کند نه عدد) و تابع‌های مخلوط. `SetSat` بدون مرتب‌سازی min/mid/max نوشته شد: `(c − min)·s/(max − min)` همان نتیجه‌ی تعریف W3C را می‌دهد. شکل زیر هر ۱۶ مود را روی یک دیسک نارنجی (آلفا ۰٫۹) نشان می‌دهد؛ نیمه‌ی بالای پس‌زمینه خاکستری و نیمه‌ی پایین رنگین‌کمان است."],
      files: [f("src/PaintApp.Core/Compositing/BlendMode.cs", "جدید"), f("src/PaintApp.Core/Compositing/BlendMath.cs", "جدید")],
      figures: [{ src: "figures/l18-modes.png", alt: "شبکه‌ی ۴×۴ از ۱۶ حالت ترکیب", caption: "ترتیب (ردیف به ردیف): Normal، Multiply، Screen، Overlay / Darken، Lighten، ColorDodge، ColorBurn / HardLight، SoftLight، Difference، Exclusion / Hue، Saturation، Color، Luminosity. خروجی مرجع CPU، نه GPU و نه Photoshop. در Hue و Saturation نیمه‌ی خاکستری بدون تغییر می‌ماند (بدون اشباع، تعریف W3C)؛ در Luminosity دیسک خاکستری است چون فقط روشنایی منبع می‌آید." }],
    },
    {
      title: "گام ۲ — ترکیب پیکسل با آلفا",
      body: ["`Composite` فرمول premultiplied بخش طراحی را اجرا می‌کند. Normal مستقیم به `Over` می‌رود (برای اینکه نتیجه‌ی قدیمی بیت‌به‌بیت همان بماند)، آلفای صفر منبع مقصد را برمی‌گرداند و مقصد شفاف منبع را. `Apply` با پارامتر مود برای Erase مود را نادیده می‌گیرد."],
      files: [f("src/PaintApp.Core/Compositing/PixelCompositor.cs", "تغییر: Composite و Apply(BrushMode, BlendMode, …) اضافه شد؛ بقیه مثل ۱۷ب")],
    },
    {
      title: "گام ۳ — سیم‌کشی CPU: براش، لایه، Merge",
      body: ["`StrokeBlend` یک پارامتر Order ۹۵۰ است که `Apply`اش خالی است (مثل Wet Edges، فقط commit آن را می‌خواند). `Layer.BlendMode` و `LayerEditor.SetBlendMode` (با همان `Change<T>` درس ۱۷: Undo و «بدون گام خالی» رایگان است؛ Duplicate مود را کپی می‌کند). `LayerCompositor`، `LayerPainter` و `CpuLayerMerge` از `PixelCompositor.Composite/Apply` استفاده می‌کنند. شکل زیر همان ضربه‌ی زرد را با Normal (چپ) و Multiply روی لایه‌ی دارای نوارهای رنگی (راست) نشان می‌دهد."],
      files: [
        f("src/PaintApp.Core/Brushes/Finish/StrokeBlend.cs", "جدید"),
        f("src/PaintApp.Core/Layers/Layer.cs", "تغییر: خصوصیت BlendMode"),
        f("src/PaintApp.Core/Layers/LayerEditor.cs", "تغییر: SetBlendMode؛ Duplicate مود را کپی می‌کند"),
        f("src/PaintApp.Core/Layers/LayerCompositor.cs", "تغییر: FlattenPixel با مود لایه"),
        f("src/PaintApp.Core/Layers/LayerPainter.cs", "تغییر: مود براش در commit"),
        f("src/PaintApp.Core/Layers/CpuLayerMerge.cs", "تغییر: Merge با مود لایه‌ی بالا"),
      ],
      figures: [{ src: "figures/l18-brush.png", alt: "ضربه‌ی زرد با Normal و Multiply روی نوارهای رنگی", caption: "چپ: Normal. راست: Multiply. روی سفید همان زرد؛ روی قرمز نارنجی‌قرمز؛ روی آبی سبز تیره (زرد×آبی)؛ روی خاکستری تیره‌تر. مرجع CPU، آزمایش‌شده با تست‌های درس." }],
    },
    {
      title: "گام ۴ — نسخه‌ی GPU (اجرا نشده)",
      body: ["`BlendGlsl.Source` همه‌ی توابع را از enum می‌سازد (شماره‌ی `case` از `(int)BlendMode.X` می‌آید، نه تایپ دستی). `RenderTarget.CopyTo` ناحیه را با `BlitFramebuffer` کپی می‌کند (scissor را موقتاً خاموش می‌کند چون blit هم تحت‌تأثیر آن است). `StrokePainter.Commit` فقط وقتی مود غیر Normal است کپی می‌گیرد و blend را خاموش می‌کند؛ `StrokePreview` مود را به شیدر نمایش می‌برد تا پیش‌نمایش و نتیجه‌ی نهایی از یک تابع بیایند؛ `GpuLayerCompositor` برای هر لایه‌ی غیر Normal تمام هدف را تا آن لحظه کپی می‌کند."],
      files: [
        f("src/PaintApp.Rendering/BlendGlsl.cs", "جدید"),
        f("src/PaintApp.Rendering/RenderTarget.cs", "تغییر: CopyTo"),
        f("src/PaintApp.Rendering/StrokePainter.cs", "تغییر: بک‌دراپ، uBlend، StrokePreview.Blend"),
        f("src/PaintApp.Rendering/CanvasRenderer.cs", "تغییر: پیش‌نمایش با compositePremul"),
        f("src/PaintApp.Rendering/GpuLayerCompositor.cs", "تغییر: مود هر لایه"),
      ],
      callouts: [
        { kind: "unverified", title: "اجرا نشده و مقایسه‌ی CPU/GPU انجام نشده", text: "این پنج فایل فقط روی لینوکس کامپایل شدند (`-warnaserror`). متن GLSL هیچ‌جا با کامپایلر GLSL یا روی GPU آزمایش نشد؛ فقط یک تست متنی می‌گوید برای هر مود شاخه دارد. سؤال‌های باز: جهت y در `BlitFramebuffer` (فرض: مبدأ پایین-چپ با تبدیل `Height − (y + h)`)، فرض `uBackdrop` با فیلتر Linear در نقطه‌ی دقیقاً همان texel (باید از `texelFetch` یا Nearest استفاده شود؛ ریسک ثبت شد)، و برابری عددی با CPU." },
        { kind: "warn", title: "هزینه", text: "هر لایه‌ی غیر Normal یک blit تمام‌بوم در هر بار ترکیب می‌خواهد. با N لایه‌ی blend، N blit در هر فریم. راه‌حل (کش‌کردن ترکیب لایه‌های زیرین) درس ۲۶." },
      ],
    },
    {
      title: "گام ۵ — UI",
      body: ["`BlendPanel` مثل بقیه‌ی پنل‌ها با `ParameterPanel.Bind<StrokeBlend>` به پارامتر وصل می‌شود: چک‌باکس Enabled و ComboBox مود. فهرست مودها قبل از `Bind` پر می‌شود تا انتخاب اولیه جا بیفتد. `LayerPanel` یک ComboBox برای لایه‌ی فعال دارد و تغییر آن از `SetBlendMode` (یک گام Undo) می‌گذرد."],
      files: [
        f("src/PaintApp.Wpf/Panels/BlendPanel.xaml", "جدید"),
        f("src/PaintApp.Wpf/Panels/BlendPanel.xaml.cs", "جدید"),
        f("src/PaintApp.Wpf/Panels/LayerPanel.xaml", "تغییر: ComboBox مود"),
        f("src/PaintApp.Wpf/Panels/LayerPanel.xaml.cs", "تغییر: پر کردن و انتخاب مود"),
        f("src/PaintApp.Wpf/Panels/BrushPanels.xaml", "تغییر: BlendPanel اضافه شد"),
      ],
      callouts: [{ kind: "unverified", title: "اجرا نشده", text: "XAML فقط کامپایل شد. `LayerPanel` هنوز (طبق درس ۱۷) در `MainWindow` سیم‌کشی نشده؛ بنابراین مود لایه در برنامه‌ی فعلی دیده نمی‌شود و `BlendPanel` فقط به لطف `BrushPanels` میزبانی می‌شود (آن هم اجرا نشده)." }],
    },
    {
      title: "گام ۶ — تست‌ها و ابزار تصویر",
      body: ["۳۸ تست (احتساب ردیف‌های `Theory`): مقدار دستی ۱۸ ردیف برای مودهای جدا‌پذیر؛ رنگ‌های خنثی (سفید برای Multiply …)؛ Overlay = HardLight جابه‌جا؛ بازه‌ی همه‌ی ۱۶ مود؛ وعده‌ی روشنایی در مودهای ناجدا‌پذیر؛ ترکیب آلفا (آلفای ثابت، رنگ ≤ آلفا، مقصد/منبع شفاف، مات روی مات = `B`)؛ مثال دستی Multiply؛ لایه، Undo، Duplicate، Merge؛ براش و Erase؛ پریست؛ و قرارداد enum ↔ GLSL. پروژه‌ی تست حالا `Rendering` را هم ارجاع می‌دهد تا متن GLSL را بخواند (هیچ تستی OpenGL صدا نمی‌زند)."],
      files: [
        f("tests/PaintApp.Core.Tests/PaintApp.Core.Tests.csproj", "تغییر: ارجاع به PaintApp.Rendering"),
        f("tests/PaintApp.Core.Tests/BlendTests.cs", "جدید"),
        f("tools/PaintApp.Preview/Figures18.cs", "جدید"),
      ],
      callouts: [{ kind: "info", title: "یک خطای واقعی در مسیر", text: "اولین اجرای تست‌ها با `CS0234` شکست خورد: پروژه‌ی تست فقط به `Core` ارجاع داشت و `BlendGlsl` در `Rendering` است. راه‌حل ارجاع بالا بود (جایگزین: انتقال متن GLSL به Core، که لایه‌بندی را خراب می‌کند). پس از آن همه‌ی ۳۰۷ تست در اولین اجرا موفق بودند." }],
    },
  ],
  changes: [
    "جدید در Core: `BlendMode`، `BlendMath`، `StrokeBlend`؛ تغییر: `PixelCompositor`، `Layer`، `LayerEditor`، `LayerCompositor`، `LayerPainter`، `CpuLayerMerge`.",
    "جدید در Rendering: `BlendGlsl`؛ تغییر: `RenderTarget`، `StrokePainter`، `CanvasRenderer`، `GpuLayerCompositor` (همه اجرا نشده).",
    "جدید در Wpf: `BlendPanel`؛ تغییر: `LayerPanel`، `BrushPanels`.",
    "تست‌ها: ۲۶۹ → ۳۰۷ (۳۸ جدید). ابزار تصویر: `Figures18`. پروژه‌ی تست به Rendering ارجاع می‌دهد.",
    "پیش‌نیاز مستند‌شده برای درس ۱۸ب: گروه + Pass Through، ماسک؛ پارامتر `StrokeBlend` بدون تغییر می‌ماند.",
  ],
  testing: {
    manual: [
      "(روی ویندوز، پس از سیم‌کشی `LayerPanel`) لایه‌ی رنگی بسازید، لایه‌ی دوم را Multiply کنید و ببینید تیره می‌شود؛ Screen روشن؛ Undo باید مود را برگرداند. **انجام نشده.**",
      "براش Multiply روی لایه‌ی خالی ظاهر Normal دارد (انتظار درست)؛ روی لایه‌ی دارای رنگ ضرب می‌شود.",
      "پیش‌نمایش حین کشیدن و نتیجه‌ی پس از رها کردن ماوس باید یکی باشند. **انجام نشده؛ اگر فرق داشت یک شیدر با دیگری ناسازگار است.**",
    ],
    automated: ["`dotnet test`: ۳۰۷ تست، همه موفق (۳۸ تازه).", "تست‌های آماری با seed ثابت‌اند و قطعی."],
    commonErrors: [
      { error: "Multiply روی لایه‌ی خالی هیچ اثری ندارد", cause: "مقصد شفاف است؛ فرمول W3C در `ab = 0` منبع را نگه می‌دارد.", fix: "مود را روی لایه‌ای که زیر آن رنگ هست بگذارید، نه براش روی لایه‌ی خالی." },
      { error: "لبه‌ی ضربه تیره/روشن‌تر می‌شود", cause: "فرمول روی رنگ premultiplied اجرا شد (نه straight).", fix: "اول تقسیم بر آلفا، بعد `B`، سپس ضرب مطابق `Composite`." },
      { error: "رنگ NaN در Color Dodge/Burn", cause: "تقسیم بر صفر وقتی `Cs = 1` یا `Cs = 0`.", fix: "شاخه‌های `Cb == 0 / Cs == 1` (و معکوس) قبل از تقسیم، مثل W3C." },
      { error: "GL_INVALID_OPERATION یا نتیجه‌ی تصادفی روی GPU", cause: "خواندن و نوشتن هم‌زمان از یک بافت (بدون کپی بک‌دراپ).", fix: "`CopyTo` قبل از پاس و blend خاموش. (GPU اجرا نشده؛ از متن مستندات.)" },
      { error: "مود جدید در شیدر Normal رفتار می‌کند", cause: "شاخه‌ی GLSL فراموش شد (پایان `bChannel` به `cs` برمی‌گردد).", fix: "تست قرارداد enum↔GLSL." },
    ],
    debug: ["برای یک پیکسل مشکوک، `PixelCompositor.Composite(mode, s, d)` را در یک تست با مقدارهای دقیق صدا بزنید و با خروجی GPU بخوانید (`glReadPixels`) مقایسه کنید.", "شیدر را با `blend off` و خروجی `vec4(texture(uBackdrop, vUv).rgb, 1)` امتحان کنید تا معلوم شود کپی بک‌دراپ درست است."],
  },
  projectManagement: {
    title: "مود جدید = یک مقدار enum + دو شاخه + یک تست",
    points: [
      "مقدارهای enum را هیچ‌وقت بازشماره نکنید؛ فقط به انتها اضافه کنید. فایل پریست نام را ذخیره می‌کند، ولی GLSL عدد را.",
      "هر بار که فرمولی را در دو زبان می‌نویسید، یک تست «دوقلو» (حداقل متنی) بگذارید.",
      "هزینه‌ی کارایی را در همان درس ثبت کنید (کپی بک‌دراپ)، نه در درس بهینه‌سازی فراموش‌شده.",
    ],
    example: {
      path: "commands/18-git.sh",
      lang: "bash",
      snippetOnly: true,
      code: r`
git switch -c feature/18-blend-modes
git add -A && git commit -m "feat(core): BlendMode, BlendMath (W3C 10), PixelCompositor.Composite"
git add -A && git commit -m "feat(core): StrokeBlend parameter, Layer.BlendMode with undo, merge with mode"
git add -A && git commit -m "feat(render): blend shader with backdrop copy (not run)"
git add -A && git commit -m "feat(wpf): BlendPanel and layer blend combo (not run)"
git tag lesson-18
`,
    },
  },
  exercises: [
    {
      q: "با دست حساب کنید: منبع قرمز (۱،۰،۰) با آلفا ۰٫۵ روی مقصد مات (۰٫۵،۰٫۵،۱) با Multiply. نتیجه چیست؟",
      hint: "`co = s.rgb·(1−ab) + d.rgb·(1−as) + as·ab·B`.",
      answer: "`B = (0.5, 0, 0)`؛ `s.rgb = (0.5,0,0)`، `ab = 1` ⇒ جمله‌ی اول صفر؛ جمله‌ی دوم `(0.25,0.25,0.5)`؛ سوم `0.5·B = (0.25,0,0)`. نتیجه `(0.5, 0.25, 0.5)` با آلفا ۱. (تست `Multiply_HalfTransparentRed…` همین را بررسی می‌کند.)",
    },
    {
      q: "چرا Soft Light با `Cs = 0.5` رنگ را عوض نمی‌کند؟",
      answer: "برای `Cs ≤ 0.5` فرمول `Cb − (1 − 2Cs)·Cb·(1 − Cb)` است؛ با `Cs = 0.5` جمله‌ی دوم صفر می‌شود و `B = Cb`. تست `NeutralColors_…` آن را برای ۳۰۰ مقدار تصادفی بررسی می‌کند.",
    },
    {
      q: "مود Dissolve (Photoshop) را چطور اضافه می‌کنید و چه مشکلی دارد؟",
      hint: "رندوم با seed و تکرارپذیری.",
      answer: "Dissolve هر پیکسل را به‌صورت تصادفی کاملاً منبع یا کاملاً مقصد می‌کند (احتمال = آلفا). باید از `DabRandom`-مانند «بدون حالت» با شناسه‌ی پیکسل و seed سند استفاده کرد تا Undo و ذخیره‌ی فایل نتیجه‌ی ثابت بدهند؛ این مود جدا‌پذیر نیست و بر خلاف بقیه به مختصات پیکسل نیاز دارد، پس امضای `BlendMath.Blend` باید گسترش یابد. این تمرین پیاده نشده و آزمایش نشده است.",
    },
    {
      q: "چرا `Composite` هنگام `ba <= 0` مستقیم `src` را برمی‌گرداند؟",
      answer: "چون در فرمول W3C با `ab = 0`: `s.rgb·1 + d.rgb·(1−as) + 0`، و `d.rgb = 0` (premultiplied با آلفای صفر) ⇒ همان `src`. شاخه فقط از تقسیم بر صفر هنگام un-premultiply مقصد جلوگیری می‌کند.",
    },
  ],
  resources: [
    { title: "W3C — Compositing and Blending Level 1 (§5.1، §9، §10: فرمول‌های مود)", url: "https://www.w3.org/TR/compositing-1/", kind: "official", verified: true },
    { title: "Khronos — KHR_blend_equation_advanced (متن افزونه؛ فقط از خلاصه‌ی جست‌وجو خوانده شد)", url: "https://registry.khronos.org/OpenGL/extensions/KHR/KHR_blend_equation_advanced.txt", kind: "official", verified: false },
    { title: "Adobe — Set layer opacity and blending modes in Photoshop (فقط از خلاصه‌ی جست‌وجو؛ صفحه باز نشد)", url: "https://helpx.adobe.com/photoshop/using/layer-opacity-blending.html", kind: "official", verified: false },
    { title: "Khronos OpenGL Wiki — Blending", url: "https://www.khronos.org/opengl/wiki/Blending", kind: "official", verified: false },
  ],
  dotnetNotes: [],
  dotnetNoNewNote: "این درس قابلیت تازه‌ی .NET 10/11 به‌کار نبرد؛ فقط raw string interpolated (`$$\"\"\"`، C# 11)، `switch` expression و `Enum.GetValues<T>()`.",
};
