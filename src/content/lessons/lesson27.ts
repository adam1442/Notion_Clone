import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson27.code";

const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson27: Lesson = {
  id: "27-pen-canvas",
  order: 27,
  title: "ابزار Pen روی بوم: کنترلر، لایه‌ی وکتور زنده و تبدیل به پیکسل هنگام ذخیره/خروجی",
  subtitle:
    "گزارش کاربر: «ابزار Pen غیرفعال است.» در درس ۲۵ب فقط در کاتالوگ بود (`NotWired`). اینجا به بوم وصل می‌شود: کلیک = گوشه، کشیدن = منحنی، کلیک روی نقطه‌ی اول = بستن، Enter = پایان، Backspace = حذف آخرین نقطه، Esc = لغو.",
  minutes: 90,
  tags: ["pen", "bezier", "vector layer", "wpf", "overlay", "PenCanvasController", "compiled-not-run"],
  problem: {
    story: [
      "ماشین حالت Pen (درس ۲۴: `PenTool`) و افزودن مسیر به صحنه (`AddPenPath`) تست‌شده بود، ولی پنجره‌ی اصلی آن را وصل نکرده بود و دکمه‌اش خاکستری بود. دو مشکل دیگر هم بود: (۱) صحنه‌ی وکتور `VectorSceneEditor` هرگز روی صفحه کشیده نمی‌شد (شکل‌ها بلافاصله به پیکسل تبدیل می‌شدند)، (۲) شعاع «بستن مسیر» به پیکسل بوم بود، نه صفحه؛ در زوم ۴۰۰٪ نیم‌پیکسل می‌شد.",
      "**طراحی ما (نه رفتار Photoshop).** مستندات Adobe از این محیط با HTTP 403 باز نشد؛ پس شبیه‌سازی رفتار Photoshop را ادعا نمی‌کنیم. قواعد این درس: مسیر باز بدون پر شدن؛ مسیر بسته با سبک جاری؛ بستن با کلیک روی نقطه‌ی اول؛ تغییر ابزار مسیر باز را تمام می‌کند.",
      "**مسیر نمایش.** اشیای وکتور به‌صورت هندسه‌ی WPF (`StreamGeometry`) روی `Overlay` کشیده می‌شوند. این رندر را خود WPF (Direct3D) روی GPU انجام می‌دهد؛ ما شیدر نمی‌نویسیم. اشیای وکتور «معلق» بالای همه‌ی لایه‌ها هستند تا با «Rasterize»، ذخیره یا خروجی به پیکسل لایه‌ی فعال تبدیل شوند (`BakeVectors`).",
    ],
    goals: [
      "Pen فعال: کلیک/کشیدن/بستن/Enter/Backspace/Esc.",
      "شعاع بستن بر حسب پیکسل صفحه (به زوم وابسته).",
      "هر مسیر = یک شیء با لنگرهای قابل‌ویرایش = یک گام Undo.",
      "نمایش زنده‌ی صحنه‌ی وکتور و پیش‌نمایش «کش لاستیکی» با دستگیره‌ها.",
      "ذخیره/خروجی بدون از دست رفتن اشیای وکتور.",
    ],
  },
  prerequisites: ["درس ۲۴ (`PenTool`، `AnchorPath`، `AddPenPath`)", "درس ۲۳ (`VectorScene`)", "درس ۲۵ب (MainWindow)"],
  solutions: [
    {
      name: "راه‌حل الف: کنترلر Core بدون WPF + لایه‌ی وکتور زنده روی Overlay",
      description: "`PenCanvasController` منطق را دارد (تست‌پذیر)؛ پنجره فقط مختصات را می‌فرستد و هندسه‌ی WPF می‌کشد.",
      pros: ["همه‌ی قواعد تست خودکار دارند", "اشیا تا Rasterize قابل ویرایش می‌مانند", "نمایش را WPF/GPU انجام می‌دهد"],
      cons: ["اشیای وکتور هنوز در ترتیب لایه‌ها شرکت نمی‌کنند (همیشه بالا)", "ذخیره‌ی `.paintdoc` اشیای وکتور را نگه نمی‌دارد؛ هنگام ذخیره به پیکسل تبدیل می‌شوند"],
      chosen: true,
    },
    {
      name: "راه‌حل ب: Pen مستقیم به پیکسل (Rasterize در هر کلیک)",
      description: "هر قطعه همان لحظه به لایه‌ی فعال نوشته شود.",
      pros: ["ساده", "با لایه‌ها یکپارچه"],
      cons: ["هیچ ویرایش بعدی ممکن نیست (دقیقاً شکایت کاربر)", "هر کلیک یک گام Undo"],
    },
  ],
  decision: "الف. ویرایش‌پذیری دلیل وجود Pen است. هزینه‌اش «معلق‌بودن» اشیای وکتور تا Rasterize است که در درس ۲۸ و بخش بدهی‌ها ثبت شد.",
  design: {
    text: [
      "`PenCanvasController(editor)` یک `PenTool` می‌سازد وقتی مسیر جدید شروع می‌شود با `closeRadius = 8/zoom` و `dragThreshold = 2/zoom` (پیکسل صفحه ← پیکسل بوم). `Finish(style)`: کمتر از دو لنگر ← `null` و هیچ تغییری؛ مسیر باز: `Fill = null`، `Stroke = style.Stroke ?? style.Fill ?? Black`، پهنا ≥ ۱؛ مسیر بسته: سبک همان‌طور که هست. سپس `editor.AddPenPath` ← یک گام Undo.",
      "نمایش: هر شیء ← `StreamGeometry`: نقاط محلی با `obj.Transform` به بوم و با `ViewTransform.CanvasToScreen` به صفحه می‌روند؛ `Cubic` ← `BezierTo`، `Close` ← `isClosed`. ضخامت خط = `StrokeWidth × √|det(Transform)| × Zoom`.",
    ],
    diagram: `  ماوس/قلم ─► MainWindow.PointerDown/Move/Up
                   │  (مختصات بوم)
                   ▼
            PenCanvasController ─► PenTool (لنگرها، دستگیره‌ها)
                   │ Finish(style)
                   ▼
            VectorSceneEditor.AddPenPath  ──► UndoStack (یک گام)
                   │ Changed
                   ▼
            MainWindow.RedrawOverlay ─► VectorOverlay.ToGeometry ─► Path در Overlay (GPU خود WPF)
   ذخیره/خروجی ─► BakeVectors ─► VectorRenderer.Commit ─► پیکسل لایه‌ی فعال`,
    diagramCaption: "منطق در Core، نمایش در WPF.",
  },
  steps: [
    {
      title: "گام ۱: کنترلر Pen و حذف آخرین نقطه",
      body: ["به `PenTool` متد `RemoveLast` اضافه شد (Backspace). `PenCanvasController` تازه است."],
      files: [f("src/PaintApp.Core/Vector/PenTool.cs", "متد RemoveLast."), f("src/PaintApp.Core/Vector/PenCanvasController.cs", "فایل جدید.")],
    },
    {
      title: "گام ۲: تبدیل شیء وکتور به هندسه‌ی WPF",
      body: ["`VectorOverlay` فقط ترجمه می‌کند: `ToGeometry`، `FillBrush`، `StrokePen` (cap/join/dash). نام‌های `FillRule` و `LineCap` Core و WPF هم‌نام‌اند و با alias جدا شدند."],
      files: [f("src/PaintApp.Wpf/VectorOverlay.cs", "فایل جدید.")],
    },
    {
      title: "گام ۳: وصل‌کردن به پنجره",
      body: [
        "`NotWired` خالی شد. `PointerDown/Move/Up` حالت `Drag.Pen` دارند؛ هنگام حرکت بدون دکمه، کش لاستیکی دنبال اشاره‌گر می‌آید. `MainWindow.Vector.cs`: `FinishPen`، `BakeVectors`، `HandleVectorKey`، `DrawVectorLayer`، `DrawPenInProgress`. `OnSave/OnSaveAs/OnExport/OnExportAll` ابتدا `BakeVectors()` را صدا می‌زنند.",
      ],
      files: [
        f("src/PaintApp.Wpf/MainWindow.Vector.cs", "فایل جدید."),
        f("src/PaintApp.Wpf/MainWindow.Tools.cs", "Pen در PointerDown/Move/Up، SelectTool، RedrawOverlay."),
        f("src/PaintApp.Wpf/MainWindow.Files.cs", "BakeVectors پیش از ذخیره/خروجی."),
        f("src/PaintApp.Wpf/MainWindow.xaml.cs", "ساخت PenCanvasController."),
      ],
      callouts: [{ kind: "unverified", title: "اجرا نشده", text: "XAML/C# فقط کامپایل شد (`-warnaserror`)؛ رفتار ماوس، قلم و دقت شعاع بستن روی ویندوز دیده نشده است." }],
    },
    {
      title: "گام ۴: تست‌ها",
      body: ["هفت تست: سه کلیک + Finish ← یک شیء و یک گام Undo؛ بستن با کلیک روی نقطه‌ی اول؛ شعاع بستن در زوم‌های ۴ و ۰٫۲۵؛ کشیدن = نقطه‌ی نرم، کشیدن ناچیز = گوشه؛ کمتر از دو نقطه؛ حذف آخرین نقطه و پیش‌نمایش؛ نام‌گذاری."],
      files: [f("tests/PaintApp.Core.Tests/PenCanvasTests.cs", "فایل جدید؛ ۷ تست.")],
    },
  ],
  changes: ["`PenTool.RemoveLast`، `PenCanvasController`، `VectorOverlay`.", "`MainWindow`: Pen فعال، لایه‌ی وکتور زنده، `BakeVectors`.", "تجمعی: ۷۱۷ تست."],
  testing: {
    manual: ["(ویندوز، انجام‌نشده) Pen: سه کلیک، Enter ← خط باز؛ کلیک روی نقطه‌ی اول ← شکل بسته با پرشدگی.", "کشیدن بعد از کلیک ← دستگیره‌ها؛ Backspace؛ Esc.", "Ctrl+Z اشیا را یکی‌یکی برمی‌دارد؛ Export تصویر شامل مسیر است."],
    automated: ["`PenCanvasTests` (۷ تست)؛ مجموع ۷۱۷ سبز."],
    commonErrors: [
      { error: "نمی‌شود مسیر را بست", cause: "شعاع بستن به پیکسل بوم داده شده", fix: "`closeRadiusScreenPx / zoom`." },
      { error: "پس از Export مسیر نیست", cause: "BakeVectors صدا زده نشده", fix: "همه‌ی ورودی‌های ذخیره/خروجی را از یک تابع رد کنید." },
    ],
    debug: ["`_pen.Current.Anchors` را در Watch ببینید.", "اگر مسیر دیده نمی‌شود: `IsDrawable` و `Transform.IsFinite`."],
  },
  projectManagement: {
    title: "ابزار = منطق تست‌شده + چسب نازک",
    points: ["قاعده‌های ابزار (شعاع، سبک مسیر باز) در Core تست می‌شوند.", "پنجره فقط مختصات می‌فرستد و می‌کشد.", "هر مسیر خروج (ذخیره/خروجی) باید یک نقطه‌ی عبور مشترک داشته باشد."],
  },
  exercises: [
    { q: "چرا مسیر باز Fill ندارد؟", answer: "انتخاب طراحی ماست: پر شدن مسیر باز یک سطح ناخواسته می‌سازد؛ کاربر می‌تواند بعداً با بستن مسیر پر کند. رفتار Photoshop بررسی نشد." },
    { q: "با زوم ۰٫۲۵ و `closeRadiusScreenPx = 8` شعاع بوم چند است؟", answer: "۸ / ۰٫۲۵ = ۳۲ پیکسل بوم." },
  ],
  resources: [
    { title: "Microsoft Learn — StreamGeometry", url: "https://learn.microsoft.com/en-us/dotnet/api/system.windows.media.streamgeometry", kind: "official", verified: true },
    { title: "Adobe — Drawing with the Pen tools", url: "https://helpx.adobe.com/photoshop/using/drawing-pen-tools.html", kind: "official", verified: false },
  ],
  dotnetNotes: [],
  dotnetNoNewNote: "قابلیت تازه‌ی .NET 10/11 لازم نبود. لینک Adobe با HTTP 403 باز نشد (verified: false)؛ رفتار Photoshop بررسی و ادعا نشد.",
};
