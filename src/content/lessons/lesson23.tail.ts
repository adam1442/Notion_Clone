import type { Lesson } from "../types";

const r = String.raw;

/** بخش‌های پایانی درس ۲۳ (تغییرات، تست، مدیریت پروژه، تمرین، منابع). */
export const tail: Pick<Lesson, "changes" | "testing" | "projectManagement" | "exercises" | "resources" | "dotnetNotes" | "dotnetNoNewNote"> = {
  changes: [
    "جدید: `Vector/VectorPath.cs` (+`PathBuilder`، `Polyline`)، `ShapeFactory.cs`، `ContourFill.cs`، `Stroker.cs` (+`Dasher`)، `VectorModel.cs` (`VectorColor`، `VectorStyle`، `VectorObject`، `VectorScene`)، `VectorSceneEditor.cs`، `VectorRenderer.cs`، `ShapeSdf.cs`؛ `Rendering/VectorSdfGlsl.cs`؛ `Panels/VectorPanel.xaml(.cs)`؛ `VectorTests.cs`؛ `Figures23.cs`؛ `scripts/mutate23.py`.",
    "**هیچ فایل موجودی تغییر نکرد.** (این بار بدون Refactor: `SelectionMask`، `FillRule`، `PixelCompositor`، `PixelPatchCommand`، `UndoStack`، `Affine2` همان‌طور که بودند به کار رفتند.)",
    "**هیچ فایل موتور براش، پریست، Smudge، Transform، آرت‌بورد یا قالب `.paintdoc` تغییر نکرد.** قالب فایل هنوز اشیای وکتور را نمی‌شناسد (بدهی).",
    "تست‌های تجمعی: ۵۶۷ ← ۶۰۲ (+۳۵). ۵۶۷ تست قبلی بدون ویرایش سبز ماندند.",
  ],
  testing: {
    manual: [
      "(ویندوز و GPU لازم؛ **اجرا نشده**) پس از سیم‌کشی: یک ستاره بسازید، ضخامت خط دور را عوض کنید، Ctrl+Z بزنید؛ هر تغییر یک گام باشد و بوم بدون لکه برگردد.",
      "(**اجرا نشده**) Rasterize را بزنید؛ شکل باید روی لایه‌ی فعال بنشیند و Ctrl+Z یک‌جا آن را بردارد. لایه‌ی قفل‌شده باید رد کند.",
      "(**اجرا نشده**) رنگ نامعتبر مثل `#12` در پنل: پیام خطا و بدون تغییر در صحنه.",
    ],
    automated: [
      "`dotnet test tests/PaintApp.Core.Tests -c Release` ⇒ ۶۰۲ تست؛ در این نوبت اجرا شد و همه سبز بود (۵۶۷ تست قبلی بدون ویرایش).",
      "`dotnet build src/PaintApp.Wpf -warnaserror` و ابزار Preview بدون خطا ساخته شدند (همان `node scripts/course.mjs verify 23`).",
      "**جهش (mutation) دستی، ۱۴ مورد، اسکریپت `scripts/mutate23.py`:** در اولین اجرا ۱۳ گرفته شد. زنده‌مانده: «الگوی فرد دوبرابر نشود» (تست قبلی فقط الگوی تک‌عضوی را می‌دید که با دوبرابرسازی یا بدون آن همان نتیجه را می‌دهد). تست [۵،۱۰،۵] با offset ۲۰ افزوده شد و در اجرای دوم **۱۴ از ۱۴** گرفته شد. شکارشده‌ها: سمت بیرونی join وارونه، مقایسه‌ی miter limit، κ غلط، ثابت Wang ده برابر کوچک، قاعده‌ی fill وارونه، حلقه‌ی phase خط‌چین، جابه‌جایی آرگومان‌های Over، تغییر Id در Update، cap مربع کوتاه، قفل لایه نادیده، rampِ SDF جابه‌جا، ضخامت دوبرابر، شعاع clamp نشده.",
    ],
    commonErrors: [
      { error: "گوشه‌ی خط دور سوراخ یا ناقص است", cause: "سمت بیرونی join اشتباه انتخاب شده (علامت cross)", fix: "تست `Stroke_JoinsAddTheExpectedCornerArea` را اجرا کنید؛ مساحت ۳۶۰/۳۵۵٫۵/۳۵۸ را می‌دهد" },
      { error: "گوشه‌های تیز خیلی بلند می‌شوند", cause: "miter limit بزرگ یا اعمال‌نشده", fix: "مقدار ۴ پیش‌فرض است؛ نسبت ۱/sin(θ/۲) را با limit مقایسه کنید" },
      { error: "دایره از دور «چندضلعی» دیده می‌شود", cause: "tolerance بزرگ (مثل تصویر ۱ سمت چپ) یا سقف ۵۱۲ به مختصات خیلی بزرگ خورده", fix: "tolerance ≤ ۰٫۱ برای نمایش؛ برای مختصات بسیار بزرگ ابتدا clip کنید" },
      { error: "خط‌چین هیچ‌چیز نمی‌کشد", cause: "الگوی همه صفر یا شامل عدد منفی/NaN؛ الگو نادیده و خط ممتد می‌شود. اگر cap گرد نباشد dash صفرطول نامرئی است", fix: "الگو را بررسی کنید؛ برای نقطه، `LineCap.Round` بگذارید" },
      { error: "پس از Rasterize شکل دو برابر پررنگ می‌شود", cause: "اشیا حذف نشده‌اند و Rasterize دوباره زده شد (Over روی Over)", fix: "پس از Commit اشیا را حذف کنید یا فقط یک بار Commit کنید" },
      { error: "کلیک روی خط نازک نمی‌خورد", cause: "tolerance hit-test صفر", fix: "tolerance ≥ ۲ پیکسل (پیش‌فرض)" },
    ],
    debug: [
      "خروجی `RenderStraight` را مثل `Figures23` به PNG بنویسید؛ join یا cap اشتباه، نقطه‌ی گمشده‌ی خط‌چین و ترتیب اشیا همان‌جا پیداست.",
      "`Path.Flatten(...)` را چاپ کنید و تعداد نقطه‌ها را با Wang مقایسه کنید؛ n بزرگ یعنی tolerance کوچک یا مختصات بزرگ.",
      "برای مقایسه‌ی SDF و اسکن‌لاین، تفاوت `ShapeSdf.Coverage` و `mask[x, y]/255` را در یک تصویر خاکستری ببینید (مثل تست آخر).",
    ],
  },
  projectManagement: {
    title: "ADR کوتاه: وکتور ماندگار و تغییرناپذیر، رندر CPU مرجع، ضخامت غیرمقیاس‌پذیر",
    points: [
      "**وضعیت: پذیرفته‌شده (این نوبت).** مدل = مسیر محلی + `Affine2` + سبک؛ همه تغییرناپذیر. Undo = دو مرجع. رندر مرجع CPU؛ GPU بعداً با مقایسه‌ی عددی.",
      "**پیامد مثبت:** افزودن شکل = یک تابع؛ هیچ فایل قبلی تغییر نکرد؛ ماسک پوشش = `SelectionMask`.",
      "**بدهی‌ها:** ذخیره در `.paintdoc` (نسخه‌ی ۳)، ماسک محدود به جعبه‌ی شیء (کارایی)، ابزار کشیدن روی بوم و دستگیره، Blend Mode و Opacity برای شیء وکتور، ترکیب بولی مسیرها (Union/Subtract)، ویرایش نقطه‌ی مسیر (درس ۲۴ Pen)، متن، گرادیان پر کردن، یکی‌کردن `ContourFill` با `SelectionShapes.Polygon`.",
      "**ریسک:** ضخامت غیرمقیاس‌پذیر با رفتار Photoshop/Illustrator مقایسه نشد (آن‌ها گزینه‌ی «Scale Strokes» دارند؛ این را از حافظه می‌دانم و تأیید نکرده‌ام).",
      "**قاعده‌ی کار:** درس‌های بعد (Pen، Export) روی همین `VectorPath` سوار می‌شوند؛ تغییر قرارداد `VectorPath` یا `VectorStyle` نیازمند ADR جدید است.",
    ],
    example: {
      path: "docs/adr/0023-vector-shapes.md",
      lang: "text",
      snippetOnly: true,
      note: "نمونه‌ی ADR (فقط نمایشی).",
      code: r`
# ADR-0023: وکتور ماندگار و تغییرناپذیر
وضعیت: پذیرفته‌شده
زمینه: طراح باید شکل را بعد از ترسیم ویرایش کند و Undo ارزان باشد.
تصمیم: VectorPath + Affine2 + VectorStyle، تغییرناپذیر؛ رندر مرجع CPU؛ ضخامت پس از transform ساخته می‌شود.
پیامد: شکل جدید = تابع تازه؛ ذخیره‌ی فایل و GPU بدهی‌اند.
`,
    },
  },
  exercises: [
    {
      q: "ماسک پوشش هر شیء اکنون به اندازه‌ی کل بوم است و ۵۰ مستطیل کوچک ۱۶۳ms می‌گیرد. `ContourFill` را طوری تغییر دهید که فقط جعبه‌ی شیء را بپیماید و ماسک کوچک بسازد. چه چیزی در `Paint` و `Commit` باید عوض شود؟",
      hint: "جعبه‌ی contourها را بگیرید، به بوم clip کنید و یک `PixelRect` به همراه ماسک برگردانید.",
      answer: "ابتدا minX/maxX/minY/maxY همه‌ی نقطه‌ها (clip به بوم)؛ آرایه‌ی `data` به اندازه‌ی جعبه و مختصات هر لبه نسبت به گوشه‌ی جعبه. خروجی باید همراه با `PixelRect` باشد تا `Paint` و `Commit` ماسک را در مکان درست بنویسند؛ `SelectionMask` فعلی کل بوم است، پس یا نوع جدید (`CroppedMask`) می‌خواهد یا هنگام نیاز به انتخاب با `Crop` درس ۲۱ برگردد. هزینه از O(بوم) به O(جعبه) می‌رسد. (پاسخ کدی آزمایش نشده.)",
      answerCode: r`
// طرح — آزمایش نشده
public readonly record struct CroppedMask(PixelRect Rect, byte[] Coverage);

public static CroppedMask FillCropped(int width, int height, IReadOnlyList<Vector2[]> contours, FillRule rule)
{
    // ۱) جعبه‌ی نقطه‌ها را حساب کنید و با (0,0,width,height) تقاطع بگیرید
    // ۲) همان الگوریتم Fill با y' = y - rect.Y و x' = x - rect.X روی آرایه‌ای به اندازه‌ی rect
}
`,
    },
    {
      q: "یک `ArcTo` به سبک SVG (کمان بیضوی) بنویسید که به مکعبی‌ها تبدیل شود. حداکثر زاویه‌ی هر تکه چقدر باشد و فاصله‌ی کنترل چه؟",
      hint: "برای زاویه‌ی θ: k = ⁴⁄₃·tan(θ/۴) (Pomax). با θ = ۹۰° به κ می‌رسید.",
      answer: "کمان را به تکه‌هایی با زاویه‌ی حداکثر ۹۰° بشکنید (n = ⌈|Δ|/(π/۲)⌉ و θ = Δ/n)؛ برای هر تکه فاصله‌ی کنترل k·r با k = ⁴⁄₃·tan(θ/۴). تبدیل پارامترهای مرکز-زاویه‌ی SVG پیچیده است (بخش F.6 مشخصات SVG)؛ آن را نخوانده‌ام و اینجا فقط ریاضی تکه‌ی کمان آمده. (آزمایش نشده.)",
    },
    {
      q: "گزینه‌ی «Scale Strokes» اضافه کنید: اگر روشن بود، ضخامت با transform scale شود. کجا و چگونه بدون تغییر `Stroker`؟",
      hint: "`Stroker` فقط در پیکسل کار می‌کند؛ ضخامت مؤثر را قبل از آن حساب کنید.",
      answer: "در `VectorRenderer.Rasterize` ضخامت مؤثر را به‌صورت `StrokeWidth · √|det|` (برای scale یکنواخت: عامل scale) به `StrokeGeometry` بدهید. برای scale ناهمسان یک خط دور بیضی‌شکل لازم است و این روش درست نیست (باید خط دور را در فضای محلی ساخت و بعد تبدیل کرد). تصمیم «یکنواخت» طراحی ما بود؛ رفتار Photoshop را نسنجیده‌ام. (آزمایش نشده.)",
      answerCode: r`
// طرح — آزمایش نشده
double scale = Math.Sqrt(Math.Abs(obj.Transform.Determinant));
StrokeGeometry g = obj.Style.Geometry with { Width = obj.Style.StrokeWidth * (float)scale };
`,
    },
    {
      q: "`ContourFill.Fill` و `SelectionShapes.Polygon` تقریباً کد یکسان‌اند. چگونه آن‌ها را یکی کنید که ۵۶۷ تست قبلی بدون ویرایش سبز بماند؟",
      hint: "`Polygon` را به `ContourFill.Fill` با یک contour واگذار کنید.",
      answer: "`SelectionShapes.Polygon(w, h, points, rule)` فقط `ContourFill.Fill(w, h, [points.ToArray()], rule)` را صدا بزند. چون الگوریتم یکی است (۴ خط نمونه، پوشش افقی دقیق)، خروجی باید بایت‌به‌بایت برابر باشد؛ تست‌های درس ۲۱ همین را می‌سنجند. ریسک: وابستگی `Selection` به `Vector`؛ برای وارونه نشدن لایه‌ها `ContourFill` را در پوشه‌ی مشترک (مثلاً `Geometry`) بگذارید. (آزمایش نشده.)",
    },
  ],
  resources: [
    { title: "W3C — SVG 1.1 Painting: fill-rule (nonzero/evenodd)، stroke-linejoin، stroke-miterlimit (miterLength/strokeWidth = 1/sin(θ/2))", url: "https://www.w3.org/TR/SVG11/painting.html", kind: "official", verified: true },
    { title: "WHATWG — HTML Canvas: lineCap، lineJoin، miterLimit، setLineDash (تعریف miter length و الگوی فرد)", url: "https://html.spec.whatwg.org/multipage/canvas.html", kind: "official", verified: true },
    { title: "Pomax — A Primer on Bézier Curves: دایره با مکعبی (κ = ۴/۳·tan(θ/۴)، ۰٫۵۵۲۲۸)", url: "https://pomax.github.io/bezierinfo/#circles_cubic", kind: "community", verified: true },
    { title: "Inigo Quilez — 2D distance functions (sdRoundedBox و sdSegment)", url: "https://iquilezles.org/articles/distfunctions2d/", kind: "community", verified: true },
    { title: "Microsoft Learn — System.Numerics.Vector2 (صفحه با curl باز شد، متن آن را نخواندم)", url: "https://learn.microsoft.com/en-us/dotnet/api/system.numerics.vector2", kind: "official", verified: false },
    { title: "Adobe — Draw shapes in Photoshop (با ابزار این محیط ۴۰۳ داد؛ رفتار Photoshop بررسی نشد)", url: "https://helpx.adobe.com/photoshop/using/drawing-shapes.html", kind: "official", verified: false },
  ],
  dotnetNotes: [],
  dotnetNoNewNote:
    "هیچ قابلیت اختصاصی .NET 10/11 در این درس به کار نرفت. فقط ویژگی‌های C# 12 (collection expressions مثل `[.. list]`، سازنده‌ی اصلی `VectorSceneEditor(UndoStack ...)`) که از درس‌های قبل در دوره هست و در .NET 8 معرفی شده‌اند؛ نسخه‌ی دقیق شروع آن‌ها را در مستندات نخوانده‌ام.",
};
