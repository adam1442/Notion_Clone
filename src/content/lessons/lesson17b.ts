import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson17b.code";

const r = String.raw;
/** فایل کامل و کامپایل‌شده‌ی درس (از lesson17b.code.ts) با یادداشت اختیاری. */
const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson17b: Lesson = {
  id: "17b-commit-point",
  order: 17.1,
  title: "۱۷ب — Refactor: یک نقطه برای فرمول commit (CPU و GPU)",
  subtitle: "بررسی اینکه معماری براش از همه‌ی پارامترهای نقشه پشتیبانی می‌کند؛ نتیجه: Blend Mode نه. `PixelCompositor` و `GpuBlendState` فرمول «قراردادن پیکسل منبع روی مقصد» را از چند جا به یک جا می‌آورند، بدون تغییر حتی یک عدد",
  minutes: 45,
  tags: ["refactor", "architecture review", "PixelCompositor", "GpuBlendState", "premultiplied alpha", "regression tests"],
  problem: {
    story: [
      "پیش از نوشتن هر پارامتر تازه، پرسش درخواست دوره این بود: آیا معماری براش از همه‌ی پارامترهای نقشه (۱۰ گروه) پشتیبانی می‌کند؟ این بررسی را این‌بار با **خواندن دوباره‌ی کد** انجام دادیم، نه از روی حافظه‌ی HANDOFF. نتیجه در جدول بخش طراحی آمده است: گروه‌های ۱ تا ۸ و ۱۰ با `ParameterSet`، سه نقطه‌ی الحاق درس ۱۵ب و پریست‌های درس ۱۶ جا می‌شوند. **Blend Mode** جا نمی‌شود؛ نه به‌خاطر خود انجین dab، بلکه به‌خاطر مرحله‌ی commit.",
      "دلیل: فرمول «پیکسل ضربه را روی پیکسل لایه بگذار» اکنون در چند جای جدا نوشته شده است: `LayerCompositor.Over` (CPU)، یک عبارت درون‌خطی در `LayerPainter.Commit` (CPU)، دو `GL.BlendFunc` در `StrokePainter.Commit` و `GpuLayerCompositor.Flatten` (GPU)، و یک نسخه‌ی GLSL درون شیدر پیش‌نمایش `CanvasRenderer`. Blend Mode باید در همه‌ی این‌ها دست ببرد و هر کدام که جا بماند، پیش‌نمایش با نتیجه‌ی نهایی فرق می‌کند. پس طبق قاعده‌ی دوره، اول یک درس Refactor می‌نویسیم.",
      "قول مهندسی: **رفتار تغییر نکند.** این درس هیچ تصویر قبل/بعد ندارد، چون خروجی باید پیکسل‌به‌پیکسل همان باشد؛ شاهد ما تست‌های قدیمی (که باید بدون ویرایش سبز بمانند) و پنج تست جدید است.",
    ],
    goals: [
      "بررسی مکتوب پشتیبانی معماری از ۱۰ گروه پارامتر و ثبت نتیجه.",
      "`PixelCompositor`: تنها جای فرمول Over/Erase در CPU.",
      "`GpuBlendState`: تنها جای `GL.BlendFunc` برای commit و ترکیب لایه‌ها.",
      "همه‌ی ۲۶۴ تست قبلی بدون تغییر سبز؛ پنج تست جدید برای قفل‌کردن فرمول‌ها.",
    ],
  },
  prerequisites: ["درس ۱۷ (`LayerPainter`، `LayerCompositor`، `GpuLayerCompositor`)", "درس ۵ (بافر ضربه و commit در `StrokePainter`)", "درس ۱۵ب (نمونه‌ی قبلی Refactor با حفظ رفتار)"],
  solutions: [
    {
      name: "راه‌حل الف: Blend Mode را مستقیم در هر چهار–پنج جا اضافه کنیم",
      description: "هر جا که فرمول هست، یک `switch` روی مود می‌گذاریم.",
      pros: ["تغییر کمتر در همین لحظه"],
      cons: ["فرمول در پنج جا کپی می‌شود و کپی‌ها از هم دور می‌شوند", "تست واحد همه‌ی کپی‌های GPU را نمی‌گیرد", "افزودن مود بعدی دوباره پنج ویرایش است"],
    },
    {
      name: "راه‌حل ب: یک نقطه‌ی CPU (`PixelCompositor`) و یک نقطه‌ی GPU (`GpuBlendState`)",
      description: "همه‌ی فراخوان‌های CPU از یک کلاس ایستا رد می‌شوند؛ همه‌ی تنظیم‌های blend ثابت-تابع GPU از یک کلاس. کار درس بعد (مودها) فقط در همین دو نقطه (و یک متن GLSL) انجام می‌شود.",
      pros: ["رفتار فعلی را حفظ می‌کند و با تست قدیمی قابل اثبات است", "نقطه‌ی الحاق روشن برای درس ۱۸", "کپی‌های CPU عملاً حذف می‌شوند"],
      cons: ["شیدر پیش‌نمایش هنوز یک عبارت GLSL مستقل دارد (در درس ۱۸ با تابع مشترک GLSL جمع می‌شود)", "GPU اجرا نشده؛ فقط کامپایل"],
      chosen: true,
    },
    {
      name: "راه‌حل پ: همه‌چیز (حتی Normal) را با شیدر و کپی بک‌دراپ انجام دهیم",
      description: "کنار گذاشتن blend ثابت-تابع برای یکنواختی.",
      pros: ["یک مسیر کد"],
      cons: ["هر commit ساده یک کپی بافر می‌خواهد (کندتر)", "رفتار تست‌شده‌ی فعلی GPU را بی‌دلیل تغییر می‌دهد"],
    },
  ],
  decision:
    "راه‌حل ب. کمترین تغییر که مسئله‌ی واقعی را حل می‌کند: «فرمول در یک جا». مسیر Normal/Erase روی GPU همان blend ثابت-تابع می‌ماند (سریع و قبلاً طراحی‌شده)؛ فقط حالا از یک کلاس می‌آید. مودهای دیگر در درس ۱۸ از مسیر شیدر می‌آیند.",
  design: {
    text: [
      "**بررسی معماری (با خواندن کد درس ۱۷):** ۱) شکل نوک، ۲) Shape Dynamics، ۳) منابع کنترل، ۴) Scattering، ۵) Transfer، ۶) Color Dynamics، ۷) Texture، ۸) Dual Brush: هر کدام یک `BrushParameter<T>` است و در `ParameterSet` ثبت می‌شود ⇒ پشتیبانی ✅. ۹) smoothing و symmetry: `StrokeSession`؛ wet edges، build-up، noise، protect texture، brush pose: نقطه‌های الحاق ۱۵ب/۱۵پ ⇒ ✅. ۱۰) پریست: بازتابی، پارامتر تازه خودکار ذخیره می‌شود ⇒ ✅. **Blend Mode ❌** (به‌خاطر نقطه‌ی commit). «ساخت براش از انتخاب» ❌ تا درس انتخاب (۲۱)؛ ظرفش (`TipMask`) آماده است.",
      "**چه چیزی تغییر می‌کند:** فقط پنج فایل موجود + دو فایل تازه. `LayerCompositor.Over` به‌عنوان نام قدیمی می‌ماند ولی فقط به `PixelCompositor.Over` می‌رسد تا کد و تست‌های قبلی نشکنند.",
      "**فرمول‌ها (قرارداد، همه premultiplied):** Paint: `out = s + d·(1 − s.a)`. Erase: `out = d·(1 − s.a)`. این‌ها «طراحی ما» نیستند؛ همان Porter–Duff source-over است که در W3C Compositing and Blending Level 1 (بخش ۵.۱) آمده: `co = cs + cb·(1 − αs)`.",
    ],
    diagram: r`
 BEFORE (lesson 17)                                     AFTER (lesson 17b)
 LayerCompositor.Over   s + d(1-s.a)  ---+              LayerCompositor.Over ----+
 LayerPainter (inline)  s + d(1-s.a)  ---+-- 4 copies   LayerPainter ------------+--> PixelCompositor.Apply(mode, s, d)   (CPU: one place)
 StrokePainter  GL.BlendFunc(...)     ---+              StrokePainter ----------+
 GpuLayerCompositor GL.BlendFunc(...) ---+              GpuLayerCompositor -----+--> GpuBlendState.Apply(mode)            (GPU: one place)
`,
    diagramCaption: "چهار کپی پراکنده‌ی فرمول به دو نقطه‌ی مرکزی تبدیل می‌شود. رفتار تغییر نمی‌کند.",
  },
  steps: [
    {
      title: "گام ۱ — `PixelCompositor` و دو فراخوان CPU",
      body: ["کلاس ایستای کوچک با `Over`، `Erase` و `Apply(BrushMode, …)` که مود ناشناخته را با استثنا رد می‌کند (نه «بی‌صدا Paint»). `LayerCompositor.Over` و `LayerPainter` فقط به آن ارجاع می‌دهند."],
      files: [f("src/PaintApp.Core/Compositing/PixelCompositor.cs", "جدید"), f("src/PaintApp.Core/Layers/LayerCompositor.cs", "تغییر: Over به PixelCompositor.Over می‌رسد"), f("src/PaintApp.Core/Layers/LayerPainter.cs", "تغییر: یک خط فرمول درون‌خطی با PixelCompositor.Apply عوض شد")],
    },
    {
      title: "گام ۲ — `GpuBlendState` و دو فراخوان GPU",
      body: ["همان دو تنظیم `BlendFunc` (`ONE, ONE_MINUS_SRC_ALPHA` و `ZERO, ONE_MINUS_SRC_ALPHA`) اکنون در `GpuBlendState` هستند. `StrokePainter.Commit` و `GpuLayerCompositor.Flatten` آن را صدا می‌زنند. `Off()` هم برای خاموش‌کردن blend."],
      files: [f("src/PaintApp.Rendering/GpuBlendState.cs", "جدید"), f("src/PaintApp.Rendering/StrokePainter.cs", "تغییر: بلوک Enable/BlendFunc و Disable با GpuBlendState"), f("src/PaintApp.Rendering/GpuLayerCompositor.cs", "تغییر: Enable/BlendFunc/Disable با GpuBlendState")],
      callouts: [{ kind: "unverified", title: "GPU اجرا نشده", text: "این دو فایل فقط روی لینوکس کامپایل شدند (`-warnaserror`). چون مقدار ثابت‌های `BlendFunc` عیناً منتقل شد خطر کم است، ولی «آزمایش نشده» است." }],
    },
    {
      title: "گام ۳ — تست‌های قفل‌کننده",
      body: ["پنج تست: مقدار معلوم Over، برابری با فرمول قدیمی و فرمول آلفای اسکالر `AlphaMath.Over` برای ۵۰۰ جفت پیکسل (seed ثابت ۱۷۰۱)، رفتار Erase، انتخاب فرمول و رد مود ناشناخته، و یک تست انتها‌به‌انتها که `LayerPainter` همان عددی را می‌دهد که `PixelCompositor` می‌گوید. ۲۶۴ تست قبلی بدون ویرایش اجرا شدند."],
      files: [f("tests/PaintApp.Core.Tests/PixelCompositorTests.cs", "جدید")],
    },
  ],
  changes: [
    "جدید: `PixelCompositor` (Core)، `GpuBlendState` (Rendering)، `PixelCompositorTests`.",
    "تغییر (بدون تغییر رفتار): `LayerCompositor`، `LayerPainter`، `StrokePainter`، `GpuLayerCompositor`.",
    "تست‌ها: ۲۶۴ → ۲۶۹. هیچ تست قدیمی ویرایش نشد.",
    "بدهی باقی‌مانده: شیدر پیش‌نمایش `CanvasRenderer` هنوز `o + c*(1-o.a)` را درون‌خطی دارد (در درس ۱۸ جمع می‌شود).",
  ],
  testing: {
    manual: ["(روی ویندوز، پس از سیم‌کشی لایه‌ها) با براش معمولی و پاک‌کن بکشید؛ ظاهر باید دقیقاً مثل درس ۱۷ باشد. **این بررسی انجام نشده است.**"],
    automated: ["`dotnet test`: ۲۶۹ تست (۲۶۴ قبلی + ۵)، همه موفق.", "قاعده‌ی Refactor: اگر یک تست قدیمی لازم شد ویرایش شود، یعنی رفتار عوض شده و این Refactor نیست."],
    commonErrors: [
      { error: "پاک‌کن ناگهان رنگ می‌گذارد", cause: "در `GpuBlendState.Apply` شاخه‌ی Erase اشتباه به `UseOver` رفته.", fix: "تست `Apply_PicksTheFormulaByBrushMode…` برای CPU؛ برای GPU فقط مرور کد چون اجرا نشده." },
      { error: "ضربه‌ی بعد از commit نیمه‌شفاف می‌ماند", cause: "`GpuBlendState.Off()` فراخوانی نشده و blend فعال مانده.", fix: "بعد از هر پاس که `Apply/UseOver` زده، `Off()` بزنید." },
    ],
    debug: ["اگر شک دارید کپی جدیدی از فرمول وارد کد شده: `grep -rn \"OneMinusSrcAlpha\" src` باید فقط `GpuBlendState` را (و شیدرها را) نشان دهد.", "برای مقایسه‌ی عددی، تست انتها‌به‌انتهای `LayerPainter` را با `Opacity` دیگر تکرار کنید."],
  },
  projectManagement: {
    title: "Refactor در یک commit جدا، با تست قدیمی به‌عنوان گواه",
    points: [
      "Refactor و قابلیت تازه را در یک commit نیاورید؛ اگر چیزی خراب شد معلوم باشد کدام.",
      "گواه Refactor = تست‌های قدیمی بدون ویرایش + چند تست قفل‌کننده برای نقطه‌ی تازه.",
      "نام قدیمی (`LayerCompositor.Over`) را نگه دارید تا diff کوچک بماند؛ حذفش کار جداست.",
    ],
    example: {
      path: "commands/17b-git.sh",
      lang: "bash",
      snippetOnly: true,
      code: r`
git switch -c refactor/17b-commit-point
git add -A && git commit -m "refactor(core): PixelCompositor is the only Over/Erase formula (no behaviour change)"
git add -A && git commit -m "refactor(render): GpuBlendState owns glBlendFunc for commit and layers (not run)"
git tag lesson-17b
`,
    },
  },
  exercises: [
    {
      q: "چرا `Apply` برای مود ناشناخته استثنا می‌اندازد و به Paint برنمی‌گردد؟",
      hint: "فکر کنید یک مود تازه به enum اضافه شود و یادمان برود `switch` را کامل کنیم.",
      answer: "اگر پیش‌فرض Paint باشد، مود فراموش‌شده بی‌صدا مثل Normal رفتار می‌کند و خطا ماه‌ها پنهان می‌ماند. استثنا همان لحظه در تست یا اجرا دیده می‌شود.",
    },
    {
      q: "چرا `GpuBlendState` فقط «Over» و «Erase» دارد و `Multiply` ندارد؟",
      answer: "چون blend ثابت-تابع OpenGL فقط ترکیب خطی ضرایب منبع و مقصد را می‌تواند. Multiply و بقیه‌ی مودها به رنگ مقصد به‌عنوان ورودی فرمول نیاز دارند؛ راه‌حلش در درس ۱۸ است.",
    },
  ],
  resources: [
    { title: "W3C — Compositing and Blending Level 1 (بخش ۵.۱ Simple alpha compositing)", url: "https://www.w3.org/TR/compositing-1/", kind: "official", verified: true },
    { title: "Khronos OpenGL Wiki — Blending", url: "https://www.khronos.org/opengl/wiki/Blending", kind: "official", verified: false },
  ],
  dotnetNotes: [],
  dotnetNoNewNote: "این درس قابلیت تازه‌ی .NET 10/11 به‌کار نبرد؛ فقط `switch` expression و کلاس ایستا.",
};
