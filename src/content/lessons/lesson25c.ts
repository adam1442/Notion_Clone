import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson25c.code";

const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson25c: Lesson = {
  id: "25c-viewport-fix",
  order: 25.2,
  title: "رفع عیب «فقط بخشی از بوم دیده می‌شود»: Viewport، کلیپ چیدمان WPF و ClampPan",
  subtitle:
    "گزارش کاربر: «بوم و آرت‌بورد هر اندازه باشند فقط بخشی از آن‌ها دیده می‌شود و بقیه انگار وجود ندارد، ولی کادر آرت‌بورد نشان می‌دهد بوم بزرگ‌تر است.» علت، ابزار تشخیص، اصلاح XAML و تستی که دیگر برنگردد.",
  minutes: 45,
  tags: ["wpf", "viewport", "layout clip", "canvas", "zoom/pan", "bugfix", "compiled-not-run"],
  problem: {
    story: [
      "در درس ۲۵ب تصویر بوم یک `Image` بود که مستقیم داخل یک `Grid` به نام `ViewHost` گذاشته شد؛ اندازه‌ی `Image` برابر اندازه‌ی سند (مثلاً ۱۹۲۰×۱۰۸۰) و زوم/پن با یک `MatrixTransform` روی `RenderTransform` انجام می‌شد. کادر آبی آرت‌بورد در `Overlay` جداگانه با همان ماتریس محاسبه می‌شد و درست بود؛ اما خود تصویر فقط گوشه‌ی بالا-چپ را نشان می‌داد.",
      "**فرضیه‌ی علت (استدلالی، روی ویندوز اجرا نشده).** در WPF هر عنصر یک «اسلات چیدمان» از والد می‌گیرد. اگر اندازه‌ی خواستهٔ عنصر از اسلات بزرگ‌تر باشد، چیدمان آن را به اسلات **کلیپ** می‌کند. این کلیپ در مختصات محلی عنصر اعمال می‌شود، پس `RenderTransform` همان کلیپ کوچک را هم می‌برد: فقط مستطیل «اندازه‌ی ویوپورت» از گوشه‌ی بالا-چپ تصویر دیده می‌شود، هر قدر زوم کنید یا پن بزنید. این دقیقاً با نشانه‌ها می‌خواند: بخشی از بوم، مستقل از اندازه‌ی سند، و کادر آرت‌بورد (که تصویر نیست) درست. `Canvas` برخلاف `Grid` فرزندانش را با اندازه‌ی خودشان می‌چیند و اسلات محدودکننده نمی‌دهد.",
      "**هشدار صداقت.** این محیط لینوکس است و WPF اجرا نمی‌شود؛ پس ادعای «رفع شد» روی ویندوز تأیید نشده است. چیزی که واقعاً اجرا و تست شد منطق Core است: `VisibleCanvasRect`، `VisibleFraction` و `ClampPan` (۱۱ تست). دکمه‌ی نهایی تأیید برای شما: برنامه را اجرا کنید، یک سند ۴۰۹۶×۴۰۹۶ بسازید، `Ctrl+0` بزنید؛ کل کادر بوم باید دیده شود.",
      "یک عیب مرتبط هم بود: هیچ سقفی روی پن نبود؛ با چرخ ماوس + Shift می‌شد بوم را کاملاً از صفحه بیرون برد و گم کرد. `ClampPan` این را می‌بندد (دست‌کم ۶۴ پیکسل صفحه‌ای از بوم همیشه در ویوپورت می‌ماند).",
    ],
    goals: [
      "تشخیص: چرا فقط بخشی از بوم دیده می‌شود، با فرضیه‌ی روشن و راه آزمودن آن.",
      "اصلاح: `Image` داخل `Canvas` (بدون کلیپ چیدمان).",
      "Core تست‌پذیر: `VisibleCanvasRect`، `VisibleFraction`، `ClampPan` و تست «بعد از Fit همه‌ی بوم دیده می‌شود، برای هر اندازه‌ای».",
      "پن بی‌خطر: بوم هرگز کاملاً گم نشود.",
    ],
  },
  prerequisites: ["درس ۲۵ب (MainWindow، `ViewTransform`، `ViewportMath`)", "درس ۲۲ (آرت‌بورد)", "آشنایی با چیدمان WPF (Measure/Arrange)"],
  solutions: [
    {
      name: "راه‌حل الف: `Image` را داخل `Canvas` بگذاریم (اصلاح ریشه)",
      description: "`Canvas` فرزند را با اندازه‌ی خودش می‌چیند؛ چیدمان کلیپ نمی‌کند و `RenderTransform` کل بوم را جابه‌جا و بزرگ می‌کند.",
      pros: ["یک تغییر کوچک در XAML", "هیچ هزینه‌ی کارایی", "همان معماری قبلی (یک ماتریس)"],
      cons: ["باید بدانیم چرا لازم است، وگرنه کسی دوباره Image را بیرون می‌آورد (برای همین تست و کامنت)"],
      chosen: true,
    },
    {
      name: "راه‌حل ب: `Width/Height` ویوپورت را به Image بدهیم و فقط ناحیه‌ی دیدنی را رسم کنیم",
      description: "بوم مجازی: Image به اندازه‌ی ویوپورت و محتوا هر بار از ناحیه‌ی دیدنی ساخته شود.",
      pros: ["حافظه‌ی صفحه ثابت", "برای بوم‌های بسیار بزرگ مناسب‌تر"],
      cons: ["هر پن/زوم باید ناحیه را دوباره بسازد", "پیچیده‌تر و بدون اندازه‌گیری روی ویندوز زودرس"],
    },
  ],
  decision:
    "الف. علت یک خط XAML است؛ بازنویسی نمایش لازم نیست. راه‌حل ب مال درس بهینه‌سازی/GPU است (نمایش بر پایه‌ی بافت و شیدر که ناحیه‌ی دیدنی را نمونه می‌گیرد، درس ۲۶ بخش GPU).",
  design: {
    text: [
      "رابطه‌ها (طراحی ما، از `ViewTransform`): `screen = canvas * Zoom + Offset`. ناحیه‌ی دیدنی در مختصات بوم: `c0 = ScreenToCanvas(0,0)` و `c1 = ScreenToCanvas(viewport)`؛ `visible = [c0,c1] ∩ [0,W]×[0,H]`. `VisibleFraction = area(visible) / (W·H)`؛ بعد از Fit باید دقیقاً ۱ باشد.",
      "`ClampPan`: برای هر محور `w = W·Zoom` (اندازه‌ی بوم روی صفحه) و `k = min(keep, w)`؛ `Offset ∈ [k − w, viewport − k]`. یعنی دست‌کم k پیکسل از بوم داخل ویوپورت می‌ماند ولی می‌شود تا لبه‌ها هم بیرون رفت. `ApplyView()` همیشه آن را صدا می‌زند، پس زوم، چرخ، Fit و درگ همه پوشش داده می‌شوند.",
    ],
    diagram: `  قبل (Grid):                         بعد (Canvas):
  ViewHost (Grid, ClipToBounds)       ViewHost (Grid, ClipToBounds)
   └ Image 1920×1080                   └ Canvas  (اسلات = اندازه‌ی ویوپورت)
       اسلات = ویوپورت 1000×700            └ Image 1920×1080  ← با اندازه‌ی خودش چیده می‌شود
       ⇒ کلیپ 1000×700 در مختصات Image          RenderTransform: Scale(zoom) + Translate(offset)
       ⇒ RenderTransform همان کلیپ را می‌برد    ⇒ همه‌ی بوم قابل دیدن است`,
    diagramCaption: "کلیپ چیدمان قبل از RenderTransform اعمال می‌شود؛ Canvas آن را حذف می‌کند.",
  },
  steps: [
    {
      title: "گام ۱: منطق ناحیه‌ی دیدنی و ClampPan در Core",
      body: [
        "به `ViewportMath` سه چیز اضافه شد: `CanvasRectF`، `VisibleCanvasRect`، `VisibleFraction` و `ClampPan`. ریاضی در بخش طراحی است. اگر `viewport` صفر یا بوم نامعتبر باشد `ClampPan` کاری نمی‌کند (پنجره‌ی جمع‌شده).",
      ],
      files: [f("src/PaintApp.Core/App/ViewportMath.cs", "کل فایل؛ نسبت به درس ۲۵ب فقط بخش «lesson 25.2» اضافه شد.")],
    },
    {
      title: "گام ۲: اصلاح XAML و فراخوانی ClampPan",
      body: [
        "`Image` از `Grid` به یک `Canvas` به نام `CanvasHost` رفت (با `Canvas.Left/Top = 0`). در کد، `ApplyView()` پیش از ساخت ماتریس `ViewportMath.ClampPan(...)` را صدا می‌زند. فایل‌ها کامل آمده‌اند؛ تغییرها با کامنت «lesson 25.2» مشخص‌اند.",
      ],
      files: [f("src/PaintApp.Wpf/MainWindow.xaml", "Image داخل Canvas."), f("src/PaintApp.Wpf/MainWindow.xaml.cs", "ClampPan در ApplyView.")],
      callouts: [
        {
          kind: "unverified",
          title: "روی ویندوز اجرا نشده",
          text: "علت «کلیپ چیدمان» از رفتار شناخته‌شده‌ی WPF استنباط شده و با اجرای برنامه تأیید نشده است. اگر بعد از این تغییر هنوز بخشی از بوم بریده می‌شود، `ClipToBounds` را روی `Canvas` و `Image` بررسی کنید و با ابزار Snoop یا Live Visual Tree اندازه‌ی واقعی Image و `ClipGeometry` را ببینید.",
        },
      ],
    },
    {
      title: "گام ۳: تست‌های رگرسیون",
      body: [
        "تست اصلی نظریه‌ای نیست: برای شش اندازه‌ی بوم (از ۶۴×۴۸ تا ۱۶۳۸۴×۴۰۹۶ و نوارهای باریک) بعد از `FitToViewport` باید `VisibleFraction == 1` باشد. تست‌های دیگر: ناحیه‌ی دیدنی در ۱۰۰٪، دنبال‌کردن پن، خالی‌بودن وقتی بوم بیرون است، ClampPan و پایداری نقطه‌ی زیر اشاره‌گر هنگام زوم.",
      ],
      files: [f("tests/PaintApp.Core.Tests/ViewportFixTests.cs", "فایل جدید؛ ۱۱ تست.")],
    },
  ],
  changes: ["`ViewportMath`: `CanvasRectF`، `VisibleCanvasRect`، `VisibleFraction`، `ClampPan`.", "`MainWindow.xaml`: `Image` داخل `Canvas`.", "`MainWindow.xaml.cs`: `ApplyView` ← `ClampPan`.", "تجمعی: ۷۰۱ تست (۶۹۰ + ۱۱)."],
  testing: {
    manual: [
      "(روی ویندوز، انجام‌نشده) سند ۱۹۲۰×۱۰۸۰ و سند ۴۰۹۶×۴۰۹۶ و سند ۱۶۳۸۴×۴۰۹۶: `Ctrl+0` ← کل کادر دیده شود.",
      "زوم ۱۰۰٪ و پن تا لبه‌ی راست-پایین: باید به انتهای بوم برسید (نه فقط به گوشه‌ی بالا-چپ).",
      "پن شدید با Shift+چرخ: بوم باید دست‌کم ۶۴ پیکسل در ویوپورت بماند.",
    ],
    automated: ["`dotnet test` (۱۱ تست جدید): Fit برای هر اندازه، VisibleCanvasRect، ClampPan، زوم حول اشاره‌گر."],
    commonErrors: [
      { error: "هنوز فقط بالا-چپ دیده می‌شود", cause: "Image دوباره مستقیم داخل Grid یا StackPanel رفته", fix: "Image را داخل Canvas نگه دارید؛ کامنت XAML را نخوانده حذف نکنید." },
      { error: "بوم بعد از زوم می‌پرد", cause: "ClampPan قبل از ZoomAt صدا زده شده", fix: "ClampPan بعد از ZoomAt و داخل ApplyView." },
    ],
    debug: ["`VisibleFraction` را در نوار وضعیت چاپ کنید؛ بعد از Fit باید ۱ باشد.", "با Live Visual Tree اندازه‌ی `CanvasImage` را با اندازه‌ی `ViewHost` مقایسه کنید."],
  },
  projectManagement: {
    title: "هر عیب گزارش‌شده یک تست رگرسیون می‌گیرد",
    points: ["علت را بنویسید، حتی اگر فقط فرضیه است، و بگویید چگونه آزموده می‌شود.", "بخش قابل‌تست (ریاضی ویوپورت) را از بخش غیرقابل‌تست (کلیپ WPF) جدا کنید.", "کامنت کنار خط XAML نگه دارید تا کسی «تمیزکاری» نکند."],
  },
  exercises: [
    { q: "با `keep = 64`، بوم ۱۰۰×۱۰۰ در زوم ۰٫۰۲: بازه‌ی Offset.X چیست؟", hint: "w = 2 پس k = 2.", answer: "k = min(64,2) = 2؛ Offset.X ∈ [2−2, viewport−2] = [0, viewport−2]." },
    { q: "چرا `ClampPan` را در `ApplyView` گذاشتیم و در هر ابزار جدا نه؟", answer: "تا هر مسیر تغییر دید (چرخ، درگ، Fit، منوی زوم، ابزار Zoom) بدون یادآوری از آن رد شود؛ یک نقطه‌ی اعمال قانون." },
  ],
  resources: [
    { title: "Microsoft Learn — Canvas (WPF)", url: "https://learn.microsoft.com/en-us/dotnet/api/system.windows.controls.canvas", kind: "official", verified: true },
    { title: "Microsoft Learn — Layout (WPF)", url: "https://learn.microsoft.com/en-us/dotnet/desktop/wpf/advanced/layout", kind: "official", verified: true },
    { title: "Microsoft Learn — UIElement.ClipToBounds", url: "https://learn.microsoft.com/en-us/dotnet/api/system.windows.uielement.cliptobounds", kind: "official", verified: true },
  ],
  dotnetNotes: [],
  dotnetNoNewNote: "این درس قابلیت تازه‌ای از .NET 10/11 لازم نداشت؛ کد با ویژگی‌های C# مثل درس‌های قبل نوشته شده است. صفحه‌های Microsoft Learn بالا باز شدند (HTTP 200)؛ جمله‌ی «Canvas اسلات محدودکننده نمی‌دهد» در متن صفحه عیناً جست‌وجو و تأیید نشد و استنباط ماست.",
};
