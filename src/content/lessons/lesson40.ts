import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson40.code";

const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson40: Lesson = {
  id: "40-gpu-mirror-transform",
  order: 40,
  title: "GPU برای آینه و Free Transform: instancing، ماتریس mat3 و «GPU lab» داخل برنامه",
  subtitle:
    "آینه (درس ۱۵ و ۳۰) را به‌صورت داده درمی‌آوریم (`SymmetryCopy`) تا GPU هر dab را فقط یک بار بگیرد و نسخه‌های متقارن را با instancing بسازد؛ و پیش‌نمایش تبدیل (درس ۲۹ و ۴۱) را با تکسچر و ماتریس معکوس در شیدر می‌کشیم. بعد همه‌ی بررسی‌های ۳۸ تا ۴۰ را در پنجره‌ی «Help ▸ GPU lab» برنامه وصل می‌کنیم تا روی GPU ویندوز خودتان اجرا شوند.",
  minutes: 110,
  tags: ["instancing", "VertexAttribDivisor", "SymmetryMath", "mat3", "Homography", "texelFetch", "GLWpfControl", "GPU lab", "core-tested", "GPU-run-on-software-GL"],
  problem: {
    story: [
      "**وضعیت:** `SymmetryMath.Expand` (درس ۱۵ و ۳۰) هر dab را در CPU به ۲ تا ۶۴ نسخه تبدیل می‌کند و لیست بزرگ را به GPU می‌فرستد. برای کالیدوسکوپ ۳۲ بخشی هر dab ۶۴ برابر می‌شود و باید ۶۴ برابر آپلود شود. پیش‌نمایش Free Transform (درس ۲۹) و Warp/Perspective (درس ۴۱) هم کاملاً CPU است (`ProjectiveResampler`).",
      "**هدف:** (۱) آینه به‌صورت «ماتریس + زاویه + flip» برای هر نسخه، تا GPU با instancing بکشد: `dab × copy` نمونه. (۲) ماتریس معکوس `Homography` به شیدر برود و تکسچر لایه با bilinear دستی نمونه‌برداری شود. (۳) همه‌ی این‌ها (و بررسی‌های ۳۸ و ۳۹) در برنامه‌ی ویندوز قابل اجرا و دیدن باشد.",
      "**صداقت:** اجرای این درس روی llvmpipe بود (نرم‌افزاری، لینوکس)؛ هنوز هیچ‌یک از شیدرها روی GPU واقعی ویندوز دیده نشده‌اند. پنجره‌ی GPU lab فقط **کامپایل شده** است و WPF/GLWpfControl روی ویندوز اجرا نشد.",
    ],
    goals: [
      "`SymmetryCopy`/`SymmetryCopies.Build`: هر قاعده‌ی `SymmetryMath` به‌صورت داده، ثابت‌شده برابر `Expand` برای شش نوع تقارن.",
      "`BrushRenderer.Draw(..., copies)`: `uCopies`، جدول‌های uniform و `VertexAttribDivisor = N`؛ ترتیب dab-major حفظ می‌شود.",
      "`Mat3`، `GpuTransformMath.InverseMat3`، `TransformReference` و `GpuTransformRenderer` (bilinear/nearest با `texelFetch`).",
      "`GpuLabWindow` و منوی «GPU lab…» از کد.",
      "گزارش وضعیت همه‌ی پارامترها در HANDOFF (جدول).",
    ],
  },
  prerequisites: ["درس‌های ۱۵، ۳۰ (آینه)، ۲۹ (`Affine2`، `Resampler`)، ۷ (`BrushRenderer`)، ۳۸ و ۳۹. **درس ۴۱ (Homography) بعد از این درس است؛ این درس عمداً به آن وابسته نیست** (توضیح در گام ۱)"],
  solutions: [
    {
      name: "راه‌حل الف: همان `Expand` روی CPU و آپلود لیست بزرگ",
      description: "هیچ تغییری؛ GPU فقط dabهای زیادتر می‌کشد.",
      pros: ["صفر کد تازه", "قبلاً تست‌شده"],
      cons: ["آپلود و حافظه‌ی N برابر", "CPU برای هر ضربه N برابر کار می‌کند"],
    },
    {
      name: "راه‌حل ب: instancing با جدول `SymmetryCopy` (uniform) و divisor = N",
      description: "dabها یک بار آپلود می‌شوند. `glVertexAttribDivisor(attr, N)` یعنی ویژگی هر N نمونه یک‌بار جلو می‌رود؛ `gl_InstanceID % N` شماره‌ی نسخه، و رأس‌شیدر همان فرمول `SymmetryCopy.Apply` را اجرا می‌کند. `DrawArraysInstanced(count × N)`.",
      pros: ["آپلود ثابت", "ترتیب dab-major بدون کار اضافه", "تست برابری با `Expand` ممکن است"],
      cons: ["حداکثر ۶۴ نسخه (اندازه‌ی آرایه‌ی uniform)", "pass دوم opacity-cap هم باید همین تعداد نمونه بکشد"],
      chosen: true,
    },
    {
      name: "راه‌حل ج: Geometry shader یا transform feedback برای تکثیر",
      description: "تکثیر را در GPU اما در مرحله‌ی هندسه انجام دهیم.",
      pros: ["انعطاف بیشتر"],
      cons: ["پیچیده‌تر و کندتر روی بسیاری از درایورها (ادعای عمومی؛ اندازه‌گیری نشد)", "آزموده نشد"],
    },
  ],
  decision:
    "راه‌حل ب. **مقایسه‌ی CPU/GPU:** CPU نسخه‌ها را با `Expand` می‌سازد و GPU یک dab را N بار می‌کشد؛ بررسی `mirror by instancing = expanded dabs` هر دو مسیر را با **همان شیدر** و برابر هم می‌کشد (بیشینه اختلاف ۰ برای پنج نوع و ۱ برای کالیدوسکوپ).",
  design: {
    text: [
      "**ریاضی (طراحی ما، از درس ۳۰):** نسخه‌ی k: `p' = c + M·(p − c)`؛ `a' = s·a + o`؛ `flipX ^= tx`، `flipY ^= ty`. عمودی: M = diag(−1, 1)، s = −1، o = 0، tx. افقی: diag(1, −1)، s = −1، ty. دوران φ: M = Rot(φ)، s = +1، o = φ. بازتاب روی خط θ: M = [[cos2θ, sin2θ],[sin2θ, −cos2θ]]، s = −1، o = 2θ − π، tx. کالیدوسکوپ k: Reflection∘Rotation(φ_k): M = R·Rot، s = −1، o = 2θ − π − φ_k.",
      "**تعداد نسخه‌ها:** None ۱، عمودی/افقی/خط ۲، Both ۴، Radial N، Kaleidoscope ۲N (حداکثر ۶۴ برای N = ۳۲).",
      "**instancing:** نمونه‌ی i ← dab `i / N`، نسخه‌ی `i % N`. چون divisor خصیصه‌های ۱ تا ۴ را عوض می‌کند، در هر `Draw` دوباره تنظیم می‌شود (حالت VAO).",
      "**تبدیل (`Mat3` ← ماتریس ۳×۳ روی (x, y, 1)):** برای هر پیکسل مقصد (مرکز، بالا-چپ) `uBack · (x, y, 1)`؛ w ≤ ۱e‑۹ ← شفاف. nearest: `floor`. bilinear: `f = uv − 0.5`، چهار `texelFetch` با «بیرون = شفاف» و `mix` دوگانه. `mat3` ستون‌محور است: `m[col·3 + row]`.",
      "**چرا bilinear دستی:** سخت‌افزار لبه را با clamp می‌چسباند و وزن‌ها دقت ۸ بیتی دارند؛ CPU مرجع بیرون را شفاف می‌گیرد (لبه ۰٫۵ پیکسل محو می‌شود).",
    ],
    diagram: `dabs (یک‌بار) ──► VBO   divisor = N
instance i ─► dab = i / N , copy = i % N
vertex:  pos = c + M·(p−c) ; angle = s·a + o ; flip ^= toggles

تبدیل:  fragment(x,y) ─► uBack·(x,y,1) ─► /w ─► texelFetch×4 ─► mix`,
    diagramCaption: "آینه به‌صورت داده و تبدیل با ماتریس معکوس؛ هر دو در شیدر.",
  },
  steps: [
    {
      title: "گام ۱ — آینه به‌صورت داده (Core)",
      body: ["`SymmetryCopies.Build` ترتیب `Expand` را دقیقاً دنبال می‌کند. تست `Copies_EqualSymmetryMathExpand...` برای ۱۲ ترکیب (انواع، زاویه‌ی خط، RadialCount تا ۳۲) روی ۲۵ dab تصادفی موقعیت (خطای < ۲e‑۳)، زاویه (بیشینه ۲e‑۴ پیمانه‌ی ۲π)، flipها و سایر فیلدها را با `Expand` مقایسه می‌کند. `InverseMat3` با فرمول شیدر در C# روی ۳۰۰ ماتریس تصادفی با `Mat3.TryApply` سنجیده شد. **اشتباه من و درسی که گرفتم:** در نسخه‌ی اول این درس از `Homography` (درس ۴۱) استفاده کردم؛ `node scripts/course.mjs verify 40` ساخت را رد کرد، چون درس‌ها تجمعی به‌ترتیب شماره ساخته می‌شوند و ۴۱ هنوز نیست. راه‌حل: `Mat3` (همان چیدمان سطری M00..M22) در همین درس و `TransformReference` به‌عنوان مرجع CPU برای پرسپکتیو؛ برابری آن با `Resampler` درس ۲۹ در حالت آفاین تست شد (`TransformReference_Affine_EqualsTheLesson29Resampler`). برابری با `ProjectiveResampler` درس ۴۱ جداگانه تست نشده است (بدهی ۲۲۶)."],
      files: [f("src/PaintApp.Core/Gpu/SymmetryCopies.cs"), f("src/PaintApp.Core/Gpu/GpuTransformMath.cs")],
    },
    {
      title: "گام ۲ — `BrushRenderer` با instancing (فایل کامل)",
      body: ["تغییر نسبت به قبل: یک پارامتر اختیاری `copies`، سه آرایه‌ی uniform، تغییر رأس‌شیدر (`dabPos`، `dabAngle`، `flipXv/flipYv`) و `BindCopies` که divisor را تنظیم می‌کند. بدون `copies` یک نسخه‌ی همانی ثبت می‌شود و رفتار قبلی دست‌نخورده است."],
      files: [f("src/PaintApp.Rendering/BrushRenderer.cs", "تغییر: copies / instancing؛ بقیه مثل قبل.")],
      callouts: [{ kind: "unverified", title: "شکل بدون تأثیر flip", text: "بررسی GPU با نوک گرد-بیضوی است که تقارن آینه‌ای دارد؛ پس flipها را فقط تست Core (برابری دقیق با `Expand`) می‌سنجد، نه تصویر GPU." }],
    },
    {
      title: "گام ۳ — `GpuTransformRenderer` و بررسی‌ها",
      body: ["اجرا روی llvmpipe: چرخش + مقیاس bilinear بیشینه ۱؛ پرسپکتیو bilinear بیشینه ۱؛ چرخش ۹۰° nearest **۰**؛ آینه: عمودی، افقی، Both، Radial، Line بیشینه ۰ و کالیدوسکوپ (۱۰ نسخه) بیشینه ۱ (گرد شدن ۸ بیتی در همپوشانی). ۱ سطح = حد انتخابی ما (`ResampleTolerance`) و اندازه‌گیری آن را رد نکرد."],
      files: [f("src/PaintApp.Rendering/GpuTransformRenderer.cs"), f("src/PaintApp.Rendering/Diagnostics/GpuChecks.Transforms.cs"), f("tests/PaintApp.Core.Tests/Gpu/GpuTransformTests.cs"), f("tests/PaintApp.Core.Tests/Gpu/GpuReportTests.cs")],
      figures: [
        { src: "figures/l40-gpu-kaleidoscope.png", alt: "کالیدوسکوپ پنج‌بخشی با instancing", caption: "کالیدوسکوپ RadialCount = 5 (۱۰ نسخه) با instancing روی GPU (llvmpipe)." },
        { src: "figures/l40-gpu-perspective.png", alt: "نویز با پرسپکتیو", caption: "پرسپکتیو bilinear با ماتریس معکوس در شیدر؛ اختلاف با `TransformReference` (مرجع CPU همین درس) بیشینه ۱." },
      ],
    },
    {
      title: "گام ۴ — پنجره‌ی «GPU lab» در برنامه",
      body: [
        "`GpuLabWindow` پنجره‌ای بدون XAML است با `GLWpfControl` (`Start(new GLWpfControlSettings { MajorVersion = 3, MinorVersion = 3 })` طبق README رسمی، که خوانده شد) و سه نما: صحنه‌ی آرت‌بورد (۳۹)، Free Transform با لغزنده‌ی چرخش/پرسپکتیو (۴۰)، کالیدوسکوپ با لغزنده‌ی تعداد بخش (۴۰). چرخ ماوس زوم و کشیدن pan می‌کند. «Run all checks» همان `GpuChecks.RunAll()` را روی GPU شما اجرا و گزارش را نشان می‌دهد؛ «Copy report» آن را کپی می‌کند.",
        "منوی Help ▸ GPU lab… **از کد** اضافه می‌شود (`MainWindow.GpuLab.cs`) و `WireGpuLab()` فقط یک خط در سازنده‌ی `MainWindow` است؛ چون `MainWindow.xaml` در درس‌های ۴۱ تا ۴۳ بازنویسی شده و روش overlay دوره فایل‌ها را کامل جایگزین می‌کند.",
      ],
      files: [f("src/PaintApp.Wpf/GpuLabWindow.cs"), f("src/PaintApp.Wpf/MainWindow.GpuLab.cs"), f("src/PaintApp.Wpf/MainWindow.xaml.cs", "تغییر: فقط خط WireGpuLab() پس از WireMirror().")],
      callouts: [
        { kind: "unverified", title: "WPF و GLWpfControl اجرا نشد", text: "پنجره روی لینوکس ساخته (کامپایل) شد ولی هرگز اجرا نشد. نام ویژگی‌های `FrameBufferWidth/Framebuffer` و رفتار `RenderContinuously` را کامپایل تأیید کرد، نه اجرا. اگر خطایی رخ دهد پنجره آن را در متن گزارش نشان می‌دهد." },
      ],
    },
  ],
  changes: [
    "جدید: `SymmetryCopies`، `GpuTransformMath` (`Mat3`، `TransformReference`)، `GpuTransformRenderer`، `GpuChecks.Transforms`، `GpuLabWindow`، `MainWindow.GpuLab`.",
    "ویرایش‌شده (فایل کامل): `BrushRenderer` (instancing اختیاری)، `MainWindow.xaml.cs` (یک خط).",
    "تست: ۲۳ تست تازه (۱۷ خالص + ۴ GPU + ۲ گزارش). تجمعی تا ۴۰ روی llvmpipe با Xvfb: ۱۱۷۹ و تجمعی تا ۴۳: ۱۳۲۶ (۱۲۷۲ + ۵۴).",
  ],
  testing: {
    manual: [
      "ویندوز: Help ▸ GPU lab… ← Run all checks: ۱۲ سطر. هر FAIL را همراه `GL_RENDERER` بفرستید.",
      "نمای Free Transform: لغزنده را بکشید؛ تصویر باید نرم بچرخد و لبه‌ها محو شوند.",
      "نمای کالیدوسکوپ: تعداد بخش‌ها را عوض کنید؛ نقش باید متقارن باشد.",
    ],
    automated: ["۱۷ تست خالص (برابری با Expand، ماتریس‌ها، `Mat3`، `TransformReference`) و ۴ تست GPU و ۲ تست گزارش؛ `GpuReportTests` اگر `PAINTAPP_GPU_REPORT` و `PAINTAPP_FIGURES_DIR` تنظیم باشد گزارش و تصاویر را می‌نویسد."],
    commonErrors: [
      { error: "تصویر تبدیل‌شده آینه‌ی قطری می‌شود", cause: "ماتریس سطری به‌جای ستونی.", fix: "`m[col*3+row]`؛ تست `InverseMat3_IsColumnMajor...`." },
      { error: "تعداد نسخه از ۶۴ بیشتر", cause: "Kaleidoscope با RadialCount > 32", fix: "`StrokeAssist` آن را در ۳۲ بریده است؛ `BindCopies` استثنا می‌دهد." },
      { error: "فقط نسخه‌ی اول دیده می‌شود", cause: "divisor روی ۱ مانده یا `count × N` فراموش شده.", fix: "`BindCopies` پس از `BindVertexArray`." },
    ],
    debug: ["نسخه‌ها را با `SymmetryCopies.Build(...).Count` شمارید.", "برای تبدیل، ابتدا nearest و ۹۰° را بسنجید (باید دقیقاً ۰ باشد)."],
  },
  projectManagement: {
    title: "تحویل چیزی که کاربر خودش بتواند اجرا کند",
    points: ["هر درس GPU یک بررسی در `GpuChecks` و یک نما در GPU lab دارد.", "گزارش «Copy report» قالب ثابت دارد تا مقایسه‌ی ماشین‌ها ممکن باشد.", "منوی افزوده‌شده از کد، تا درس بعدی فایل XAML را بازنویسی کند چیزی نشکند."],
  },
  exercises: [
    { q: "برای `StrokeAssist` با `Both` سه ردیف از جدول `SymmetryCopy` را بنویسید.", answer: "ردیف ۱: diag(−1,1)، s=−1، o=0، toggleX. ردیف ۲: diag(1,−1)، s=−1، o=0، toggleY. ردیف ۳: دوران π: M = [[−1,0],[0,−1]]، s=+1، o=π." },
    { q: "چرا `abs(flag − toggle)` در شیدر xor است؟", answer: "برای مقادیر ۰ و ۱: |0−0|=0، |1−0|=1، |0−1|=1، |1−1|=0." },
    { q: "مش Warp را با همین رندر چطور می‌کشید؟", answer: "برای هر خانه‌ی مش یک quad با UVهای منبع؛ یا شیدر نمونه‌برداری با اطلاعات مش. آزموده نشد." },
  ],
  resources: [
    { title: "GitHub — opentk/GLWpfControl (README: Start با GLWpfControlSettings؛ Render event)", url: "https://github.com/opentk/GLWpfControl", kind: "official", verified: true },
    { title: "OpenTK — آموزش", url: "https://opentk.net/learn/index.html", kind: "official", verified: false },
    { title: "Khronos wiki — Vertex Specification (glVertexAttribDivisor؛ بی‌پاسخ، باز نشد)", url: "https://www.khronos.org/opengl/wiki/Vertex_Specification", kind: "official", verified: false },
  ],
  dotnetNotes: [],
  dotnetNoNewNote: "قابلیت تازه‌ی .NET 10/11 به‌کار نرفت.",
};
