import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson39.code";

const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson39: Lesson = {
  id: "39-gpu-tree-artboards",
  order: 39,
  title: "GpuTreeCompositor با آرت‌بورد، ماسک و شیدر زوم/پن — و تلورانسی که ۱/۲۵۵ نبود",
  subtitle:
    "بدهی ۱۱۶ می‌گفت: ترکیب GPU درخت لایه با آرت‌بورد بسازید و با CPU در تلورانس ۱/۲۵۵ مقایسه کنید. ساختیم و اجرا کردیم (روی llvmpipe). نتیجه‌ی صادقانه: صحنه‌ی تخت تا ۲/۲۵۵ و صحنه‌ی تودرتو با آرت‌بورد تا ۳/۲۵۵ اختلاف دارد؛ ۱/۲۵۵ برقرار نیست و دلیلش را می‌دانیم.",
  minutes: 100,
  tags: ["GpuTreeCompositor", "artboard", "scissor", "mask", "pass through", "zoom/pan shader", "GlRect", "ReferenceScene", "tolerance", "GPU-run-on-software-GL"],
  problem: {
    story: [
      "**وضعیت:** `GpuTreeCompositor` (درس ۱۸ب) درخت لایه، ماسک و Pass Through را می‌کشد ولی از آرت‌بورد (درس ۲۲) خبر ندارد: `ArtboardCompositor` روی CPU می‌گوید یک آرت‌بورد (۱) فقط داخل `Bounds` دیده می‌شود، (۲) پس‌زمینه‌اش زیر محتوایش است، (۳) تیرگی/blend/ماسک گروه روی «پس‌زمینه + محتوا» با هم اعمال می‌شود و (۴) لایه‌های بیرون از آرت‌بورد بریده نمی‌شوند. و تا امروز هیچ مقایسه‌ی اجراشده‌ای بین GPU و CPU نداشتیم.",
      "**نمایش:** بوم اصلی CPU است (درس ۳۳). شیدر زوم/پن که بدهی ۱۱۶ می‌خواست هم نبود. این درس `GpuViewRenderer` را می‌سازد و در «GPU lab» می‌گذارد؛ جایگزین نمایش اصلی WPF نشده است (بدهی ۲۲۳).",
      "**درباره‌ی Photoshop:** صفحه‌های Adobe در این نوبت باز نشدند؛ هیچ رفتاری را به Photoshop نسبت نمی‌دهیم. فرمول‌های ترکیب آرت‌بورد «طراحی ما» هستند (همان `ArtboardCompositor` درس ۲۲).",
    ],
    goals: [
      "`GpuTreeCompositor.FlattenDocument(document, target)`: بدون آرت‌بورد مثل قبل؛ آرت‌بورد = گروه ایزوله با پس‌زمینه‌ی رنگی و `scissor` روی `Bounds`.",
      "`GlRect` (تبدیل مستطیل بالا-چپ به پایین-چپ) و `ViewUniforms` (نگاشت صفحه ← بوم، قاعده‌ی nearest از zoom ۲).",
      "`GpuViewRenderer`: شیدر زوم/پن با `texelFetch`، شطرنجی پشت شفافیت.",
      "`ReferenceScene`: یک صحنه‌ی seed‌دار که با سطح CPU و GPU ساخته می‌شود و `ImageDiff`.",
      "چهار بررسی GPU: تخت، تودرتو+آرت‌بورد، نمای زوم، خروجی یک آرت‌بورد.",
    ],
  },
  prerequisites: ["درس ۱۸ب، ۲۲ (آرت‌بورد)، ۳۳ (نمایش) و ۳۸ (`RenderTarget`، `GpuImage`، `ImageDiff`، `GpuChecks`)"],
  solutions: [
    {
      name: "راه‌حل الف: آرت‌بورد روی CPU، فقط نتیجه به GPU",
      description: "ترکیب را در CPU انجام دهیم و GPU فقط تکسچر نهایی را نمایش دهد.",
      pros: ["هیچ کد تازه‌ای نیست"],
      cons: ["هدف درس (ترکیب GPU) برآورده نمی‌شود", "هر ضربه‌ی براش باید کل ترکیب را در CPU تکرار کند"],
    },
    {
      name: "راه‌حل ب: آرت‌بورد = گروه ایزوله با کلید پس‌زمینه + scissor، داخل همان `GpuTreeCompositor`",
      description: "کار یک متد تازه (`FlattenDocument`) است که برای هر فرزند ریشه: اگر آرت‌بورد بود، work target را با رنگ پس‌زمینه پاک کن، فرزندانش را بکش، و یک quad با blend/opacity/mask گروه را فقط داخل `Bounds` (scissor) روی هدف بکش؛ وگرنه مثل قبل.",
      pros: ["از همان `DrawChildren` و `DrawQuad` استفاده می‌شود", "رفتار با `ArtboardCompositor` یک‌به‌یک قابل مقایسه است"],
      cons: ["هر آرت‌بورد یک هدف تمام‌بوم می‌خواهد (حافظه)", "رندر مرحله‌به‌مرحله در ۸ بیت گرد می‌شود"],
      chosen: true,
    },
    {
      name: "راه‌حل ج: هدف‌های RGBA16F برای میانی‌ها",
      description: "اختلاف گرد کردن را با دقت بیشتر در میانی‌ها کم کنیم.",
      pros: ["اختلاف با CPU (که float است) کمتر می‌شود"],
      cons: ["آزموده نشد", "دو برابر حافظه", "پشتیبانی `RenderTarget` و شیدرها باید عوض شود"],
    },
  ],
  decision:
    "راه‌حل ب. ج را به‌عنوان تمرین و بدهی می‌گذاریم چون اجرا نشد. **مقایسه‌ی CPU/GPU:** CPU در `Vector4` (float) برای هر پیکسل کل درخت را حل می‌کند؛ GPU بعد از هر لایه به ۸ بیت گرد می‌کند. پس اختلاف از نوع «گرد کردن» است نه «فرمول متفاوت»: میانگین اختلاف ۰٫۲–۰٫۳ سطح و بیشینه ۲ تا ۳.",
  design: {
    text: [
      "**ترتیب (طراحی ما):** برای هر فرزند ریشه (پایین به بالا): نامرئی/شفافیت صفر ← رد؛ آرت‌بورد ← `DrawArtboard`؛ وگرنه `DrawChildren([node], target, 0)`. `DrawArtboard`: work = Slot(0) را با `Background.Premultiplied` پاک کن؛ فرزندان با عمق ۱؛ `glScissor(GlRect.ToBottomLeft(Bounds))`؛ `DrawQuad(target, work, board.Group, board.Group.BlendMode)`؛ scissor خاموش.",
      "**چرا scissor و نه quad کوچک:** quad تمام‌بوم با blend mode (که از کپی بک‌دراپ می‌خواند) ساده‌تر است و clipping را سخت‌افزار انجام می‌دهد؛ `CopyTo` خودش scissor را موقتاً خاموش می‌کند (درس ۱۸ب).",
      "**مختصات:** Core بالا-چپ، GL پایین-چپ. `glScissor/glViewport/glReadPixels/glBlit` پایین-چپ‌اند. `GlRect.ToBottomLeft` تنها محل این تبدیل است و خودش وارون خودش است (تست با ۵۰۰ مستطیل تصادفی).",
      "**شیدر نما:** `canvas = (screen − offset) / zoom` با `screen = (fragX, viewportH − fragY)` (مرکز پیکسل). از zoom ≥ ۲ فقط `texelFetch` (nearest)، پایین‌تر `texture` خطی. بیرون بوم شفاف (یا خاکستری با شطرنجی). فرمول C# همان `ViewTransform.ScreenToCanvas` است.",
      "**چرا ۱/۲۵۵ برقرار نیست:** CPU کل درخت را در float حل می‌کند و فقط یک بار گرد می‌کند؛ GPU بعد از هر لایه (و هر گروه) در تکسچر ۸ بیتی گرد می‌کند. هر گردکردن تا ۰٫۵ سطح خطا می‌افزاید؛ پس خطای بدترین حالت با تعداد گذرها رشد می‌کند. صحنه‌ی ما چهار لایه‌ی تخت (بیشینه ۲) و در تودرتو بیشینه ۳ دارد. اگر ۱ را بخواهیم، یا باید میانی‌ها را RGBA16F کنیم (ج) یا CPU را هم در هر گام گرد کنیم.",
    ],
    diagram: `root.Children (پایین → بالا)
  لایه‌ی آزاد ───────────────► DrawChildren([node])         (بریده نمی‌شود)
  آرت‌بورد A ─► work.Clear(Background)
              ─► DrawChildren(board.Children, work, depth 1)
              ─► scissor(Bounds) ─► DrawQuad(target, work, group, blend)
  گروه ایزوله ─► work ─► DrawQuad     Pass Through ─► mix(base, full, k)

نما:  screen ──(−offset)/zoom──► canvas ──nearest/linear──► رنگ`,
    diagramCaption: "آرت‌بورد در GPU = گروه ایزوله با پس‌زمینه‌ی رنگی و scissor.",
  },
  steps: [
    {
      title: "گام ۱ — `GlRect`، `ViewUniforms` و `ReferenceScene` (Core، بدون GPU)",
      body: [
        "`ReferenceScene.Build(factory, order, full)` یک سند seed‌دار می‌سازد: ۴ لایه‌ی آزاد (Normal، Multiply ۰٫۸، Screen ۰٫۶، یک لایه‌ی ماسک‌دار) و در حالت `full` یک گروه ایزوله با ماسک و تیرگی ۰٫۷، یک گروه Pass Through با Difference و دو آرت‌بورد (A با پس‌زمینه‌ی آبی روشن، B شفاف با Multiply و تیرگی ۰٫۶). همان صحنه با `CpuLayerSurfaceFactory` (TopFirst) و `GpuLayerSurfaceFactory` (BottomFirst) ساخته می‌شود؛ `PixelRows.Convert` ردیف‌ها را درست می‌کند.",
        "`RenderCpu` مرجع است: `ArtboardCompositor.FlattenPixel` در هر پیکسل، premultiplied ۸ بیتی.",
      ],
      files: [f("src/PaintApp.Core/Gpu/GlRect.cs"), f("src/PaintApp.Core/Gpu/ReferenceScene.cs")],
    },
    {
      title: "گام ۲ — `GpuTreeCompositor.FlattenDocument` (فایل کامل)",
      body: ["نسبت به درس ۱۸ب: دو `using` تازه، متد `FlattenDocument` و `DrawArtboard`. بقیه‌ی فایل دست نخورده است. توجه: `DrawArtboard` از `Slot(0)` و فرزندانش از عمق ۱ (`Slot(2)`، `Slot(3)`) استفاده می‌کنند تا با هم برخورد نکنند."],
      files: [f("src/PaintApp.Rendering/GpuTreeCompositor.cs", "تغییر: FlattenDocument و DrawArtboard افزوده شد؛ بقیه مثل درس ۱۸ب.")],
    },
    {
      title: "گام ۳ — `GpuViewRenderer`: شیدر زوم و پن",
      body: ["نسخه‌ی nearest با `texelFetch(uCanvas, ivec2(floor(x), H − 1 − floor(y)))`: چون ردیف ۰ حافظه‌ی GL پایین است. نسخه‌ی خطی با `texture(...)` و `1 − y/H`. شطرنجی روی رنگ premultiplied: `c + checker·(1 − c.a)`."],
      files: [f("src/PaintApp.Rendering/GpuViewRenderer.cs")],
    },
    {
      title: "گام ۴ — بررسی‌ها و تست",
      body: [
        "چهار بررسی در فایل خودشان با `static partial void AddCompositionChecks` ثبت می‌شوند (فایل `GpuChecks.cs` درس ۳۸ دست نخورد).",
        "**نتایج اجراشده روی llvmpipe (Mesa 22.3.6، لینوکس، نه GPU واقعی):** تخت: بیشینه ۲، میانگین ۰٫۲۷۴؛ تودرتو + آرت‌بورد: بیشینه ۳، میانگین ۰٫۲۰۷؛ نمای زوم ۳ nearest: **دقیقاً ۰**؛ خروجی آرت‌بورد A (۴۰×۳۰): **دقیقاً ۰**.",
        "اولین اجرا با تلورانس ۱ **شکست خورد** (بیشینه ۲ در صحنه‌ی تخت)؛ تلورانس را بر پایه‌ی اندازه‌گیری و دلیل (گردکردن در هر لایه) به ۲ و ۳ رساندیم و در کد با ثابت‌های `FlatTolerance` و `NestedTolerance` ثبت کردیم؛ فرمول عوض نشد.",
      ],
      files: [f("src/PaintApp.Rendering/Diagnostics/GpuChecks.Compose.cs"), f("tests/PaintApp.Core.Tests/Gpu/GpuComposeTests.cs")],
      figures: [
        { src: "figures/l39-gpu-scene.png", alt: "صحنه‌ی مرجع کامل روی GPU", caption: "ترکیب GPU صحنه‌ی `full` (نویز): لایه‌ها، گروه ایزوله با ماسک، Pass Through و دو آرت‌بورد. خروجی واقعی llvmpipe." },
        { src: "figures/l39-gpu-view-zoom3.png", alt: "نمای zoom ۳ با شیدر", caption: "شیدر نما با zoom ۳ و pan: پیکسل‌ها دقیقاً nearest‌اند (اختلاف ۰ با مرجع CPU)." },
      ],
      callouts: [{ kind: "warn", title: "۱/۲۵۵ برقرار نشد", text: "هدف بدهی ۱۱۶ (تلورانس ۱/۲۵۵) در این اجرا ارضا نشد: ۲ و ۳. حکم «GPU برابر CPU» فقط در همین تلورانس‌ها و فقط برای همین صحنه‌ی seed‌دار درست است. هنوز روی GPU واقعی اجرا نشده." }],
    },
  ],
  changes: [
    "جدید: `Core/Gpu/GlRect`، `ViewUniforms`، `ReferenceScene`؛ `Rendering/GpuViewRenderer`، `Diagnostics/GpuChecks.Compose`.",
    "ویرایش‌شده (فایل کامل): `GpuTreeCompositor` (+`FlattenDocument`).",
    "تست: ۱۰ تست تازه (۶ خالص + ۴ GPU).",
  ],
  testing: {
    manual: ["Help ▸ GPU lab… ← نمای «Scene» را ببینید: با چرخ زوم کنید؛ از zoom ۲ به بالا پیکسل‌ها مربعی‌اند.", "«Run all checks»: چهار سطر ۳۹ باید PASS باشند؛ بیشینه‌ی اختلاف‌ها را با عددهای درس (۲، ۳، ۰، ۰) مقایسه کنید؛ روی GPU واقعی ممکن است کمی فرق کند."],
    automated: ["۶ تست خالص: `GlRect` (دو تست)، `ViewUniforms` برابر `ViewTransform`، صحنه‌ی مرجع قطعی و دارای دو آرت‌بورد.", "۴ تست GPU (با Xvfb): همه‌ی موفق، با اعداد بالا."],
    commonErrors: [
      { error: "آرت‌بورد در جای وارونه بریده می‌شود", cause: "scissor با مختصات بالا-چپ داده شده.", fix: "`GlRect.ToBottomLeft`." },
      { error: "لبه‌های روشن در blend mode", cause: "backdrop کپی نشده یا scissor هنگام کپی روشن بوده.", fix: "`CopyTo` scissor را خاموش می‌کند؛ از آن استفاده کنید." },
      { error: "تصویر GPU وارونه در نما", cause: "`texelFetch` با ردیف بالا-چپ.", fix: "`H − 1 − y` در شیدر." },
    ],
    debug: ["`ImageDiff.HeatMap` را ذخیره و ببینید اختلاف روی لبه‌ها یا همه‌جا است.", "هر لایه را جدا بسنجید (`Flat` را با یک لایه)."],
  },
  projectManagement: {
    title: "وقتی هدف عددی برآورده نشد",
    points: ["هدف را عوض نکنید تا دلیلش را اندازه نگرفته‌اید؛ ما اندازه گرفتیم و دلیل را نوشتیم.", "تلورانس را در ثابت نام‌دار با توضیح بگذارید، نه عدد جادویی.", "اجرا روی سخت‌افزار واقعی را جداگانه بخواهید (GPU lab)."],
  },
  exercises: [
    { q: "با RGBA16F برای هدف‌های میانی تلورانس چه می‌شود؟ (حدس بزنید و در صورت امکان اجرا کنید)", answer: "انتظار: اختلاف نزدیک ۱ یا کمتر، چون گردکردن میانی حذف می‌شود؛ آزموده نشد." },
    { q: "چرا `DrawArtboard` از `Slot(0)` و فرزندانش از عمق ۱ استفاده می‌کنند؟", answer: "هدف کاری آرت‌بورد نباید با هدف‌های کاری گروه‌های داخلش یکی باشد؛ عمق ۱ از `Slot(2)` شروع می‌کند." },
    { q: "اگر آرت‌بورد Locked باشد، ترکیب GPU باید فرق کند؟", answer: "خیر؛ Locked فقط ویرایش را محدود می‌کند، نه رسم را." },
  ],
  resources: [
    { title: "GLFW — Context guide (آدرس پاسخ ۲۰۰ داد؛ برای ساخت context پنهان)", url: "https://www.glfw.org/docs/latest/context_guide.html", kind: "official", verified: false },
    { title: "Khronos wiki — Framebuffer Object (بی‌پاسخ؛ باز نشد)", url: "https://www.khronos.org/opengl/wiki/Framebuffer_Object", kind: "official", verified: false },
    { title: "Adobe — Artboards در Photoshop (باز نشد؛ هیچ رفتاری ادعا نشد)", url: "https://helpx.adobe.com/photoshop/using/artboards.html", kind: "official", verified: false },
  ],
  dotnetNotes: [],
  dotnetNoNewNote: "قابلیت تازه‌ی .NET 10/11 به‌کار نرفت.",
};
