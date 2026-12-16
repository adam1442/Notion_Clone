import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson38.code";

const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson38: Lesson = {
  id: "38-render-buffers",
  order: 38,
  title: "رندر بافرها: ping-pong، استخر هدف‌ها، PBO و اطلس کاشی — اولین بار با اجرای واقعی شیدر",
  subtitle:
    "تا درس ۳۷ هیچ خطی از OpenGL در پروژه اجرا نشده بود؛ همه‌ی مسیر GPU «فقط کامپایل‌شده» بود. این درس چهار ساختار رندر بافر را می‌سازد، منطق آن‌ها را از GL جدا می‌کند تا بدون GPU تست شود، و برای اولین بار شیدرها را اجرا می‌کند: روی Mesa llvmpipe (رسترایزر نرم‌افزاری، لینوکس) در آزمایشگاه درس و روی GPU خود شما از «Help ▸ GPU lab».",
  minutes: 100,
  tags: ["FBO", "ping-pong", "PBO", "fence sync", "texture atlas", "LRU", "render target pool", "GpuChecks", "llvmpipe", "core-tested", "GPU-run-on-software-GL"],
  problem: {
    story: [
      "**وضعیت:** `RenderTarget` (تکسچر + FBO) از درس ۶ هست و `GpuTreeCompositor` و `BrushRenderer` از درس‌های ۱۸ب و ۷ ساخته شده‌اند، ولی چهار نیاز تکرارشونده هنوز جواب ندارند: (۱) یک پاس شیدر نمی‌تواند از همان تکسچری بخواند که در آن می‌نویسد؛ Smudge، Blend با بک‌دراپ و هر پردازش تکراری (blur) باید دو هدف داشته باشند و نقش‌شان را عوض کنند. (۲) ساختن FBO + تکسچر گران است و `GpuTreeCompositor` هر بار `new RenderTarget` می‌سازد. (۳) `glReadPixels` معمولی CPU را تا پایان همه‌ی کارهای صف GPU متوقف می‌کند (برای Undo، Export و هیستوگرام). (۴) لایه‌ی ۱۶K×۱۶K را نمی‌شود کامل در یک تکسچر گذاشت؛ فقط کاشی‌های دیدنی باید در GPU باشند.",
      "**واقعیت ناخوشایند که این درس درست می‌کند:** در جدول وضعیت می‌نوشتیم «GPU: شیدر فقط کامپایل شده». پنجره‌ی اصلی هیچ GL ندارد (جست‌وجوی `GLWpfControl` در `PaintApp.Wpf` هیچ نتیجه‌ای نمی‌داد)، پس حتی روی ویندوز هم کاربر نمی‌توانست کد GPU را اجرا کند. این درس یک «آزمایشگاه» می‌سازد: `GpuChecks` — مجموعه‌ای از بررسی‌ها که هر کدام روی GPU می‌کشند، همان را با مرجع CPU حساب می‌کنند و اختلاف را به‌صورت «سطح ۸ بیتی» گزارش می‌دهند. همین بررسی‌ها هم در تست واحد (روی رسترایزر نرم‌افزاری) و هم در پنجره‌ی «GPU lab» برنامه (روی GPU خودتان) اجرا می‌شوند.",
      "**صداقت درباره‌ی اجرا:** آنچه در این درس «اجراشده» می‌خوانید روی `llvmpipe (LLVM 15.0.6) / OpenGL 4.5 Core Mesa 22.3.6` اجرا شده، زیر Xvfb روی لینوکس. این یک رسترایزر نرم‌افزاری است، **نه GPU واقعی و نه ویندوز**. درستی منطق شیدر را ثابت می‌کند، نه سرعت، نه رفتار درایور NVIDIA/AMD/Intel، نه هم‌پوشانی واقعی PBO.",
    ],
    goals: [
      "کلاس `PingPong<T>` (عمومی) با `PingPongTarget` (دو `RenderTarget`) و یک blur جعبه‌ای شش‌پاسه که روی GPU و CPU یکی است.",
      "`TargetPool<T>` با `GlTargetPool`: اجاره و بازگشت هدف‌ها، حداکثر بیکار، شمارنده‌ها.",
      "`ReadbackRing` (ماشین حالت خالص) و `PboReadbackRing` (GL): خواندن غیرهمزمان با PBO و fence، ترتیب تضمین‌شده، رد کردن فریم وقتی حلقه پر است.",
      "`TileResidency` (LRU) و `TileAtlas`: فقط کاشی‌های لازم در یک تکسچر اطلس.",
      "`GpuChecks` و `ImageDiff` و `GpuHost`/`[GpuFact]`: اجرای تست GPU یا «Skipped» صادقانه وقتی GL نیست.",
    ],
  },
  prerequisites: [
    "درس ۶ و ۷ (`RenderTarget`، `ShaderProgram`، `BrushRenderer`)، درس ۱۸ب (`GpuTreeCompositor`)",
    "درس ۳۱ تا ۳۵ (کاشی‌ها و `TiledSurface`) برای فهم «اطلس کاشی»",
    "درس ۴۲ (میز کارایی) برای اینکه بدانید زمان‌ها فقط اطلاعاتی‌اند",
  ],
  solutions: [
    {
      name: "راه‌حل الف: هر پاس یک FBO تازه و `glReadPixels` همزمان",
      description: "برای هر کار موقت `new RenderTarget` بسازیم، بخوانیم، دور بریزیم. خواندن پیکسل با `GL.ReadPixels` به آرایه.",
      pros: ["کمترین کد", "همان چیزی که `GpuLayerSurface.ReadPixels` الان دارد"],
      cons: ["ساخت و حذف FBO در هر فریم", "هر خواندن CPU را تا پایان صف GPU متوقف می‌کند", "هیچ راهی برای لایه‌های بزرگ نیست"],
    },
    {
      name: "راه‌حل ب: منطق خالص + چهار پوسته‌ی GL (ping-pong، استخر، حلقه‌ی PBO، اطلس)",
      description: "هر ساختار یک کلاس بدون GL در Core دارد که تست‌پذیر است (`PingPong<T>`، `TargetPool<T>`، `ReadbackRing`، `TileResidency`) و یک پوسته‌ی نازک در Rendering که همان را با شیء GL به‌کار می‌برد. بررسی‌های GPU مشترک بین تست و برنامه‌اند.",
      pros: ["بیشترین بخش منطق بدون GPU تست می‌شود (۱۷ تست خالص، شامل تست مدل با ۴۰۰۰ درخواست تصادفی)", "پوسته‌ی GL آن‌قدر نازک است که اجرای واقعی چند ثانیه طول می‌کشد", "همان بررسی‌ها روی ویندوز اجرا می‌شود"],
      cons: ["چهار کلاس بیشتر", "منطق خالص تضمین نمی‌کند که درایور واقعی همان رفتار را بدهد (نیازمند اجرا روی ویندوز)"],
      chosen: true,
    },
    {
      name: "راه‌حل ج: حذف ping-pong با `glTextureBarrier` / خواندن از framebuffer",
      description: "اگر بشود همان تکسچر را خواند و نوشت، یک هدف کافی است.",
      pros: ["نصف حافظه"],
      cons: ["در OpenGL 3.3 core (نسخه‌ای که هدف گرفته‌ایم) موجود نیست؛ آزموده نشد و مستندش باز نشد", "رفتار خواندن/نوشتن هم‌زمان بدون barrier تعریف‌نشده است"],
    },
  ],
  decision:
    "راه‌حل ب. دلیل: ارزش اصلی این درس «دانستن» است، نه فقط «ساختن»: تا منطق نگه‌داری هدف‌ها و ترتیب نتایج را از GL جدا نکنیم، هر خطای آن فقط روی ماشین GPU‌دار دیده می‌شود. ج را کنار گذاشتیم چون به نسخه‌ی بالاتر GL وابسته است و نمی‌توانیم اجرایش کنیم. **مقایسه‌ی CPU و GPU برای هر ساختار:** ping-pong روی CPU با `byte[]` و روی GPU با دو تکسچر؛ هر دو را همان `PingPong<T>` می‌چرخاند. PBO روی CPU معادل ندارد (`GL.ReadPixels` همزمان معادل آن است).",
  design: {
    text: [
      "**ping-pong (طراحی ما):** دو منبع A و B. پاس i از `Read` می‌خواند، در `Write` می‌نویسد و `Swap()` نقش‌ها را عوض می‌کند. پس از n پاس نتیجه در `Read` است (اگر n فرد باشد در B). شمار swapها = شمار پاس‌ها (تست می‌کند).",
      "**استخر:** کلید = (عرض، ارتفاع). `Lease` آخرین هدف برگشته‌ی هم‌اندازه را برمی‌دارد، وگرنه می‌سازد. `Return` تا `maxIdle` نگه می‌دارد و قدیمی‌ترین بیکار را نابود می‌کند. محتوای هدف اجاره‌شده تعریف‌نشده است: باید پاک یا کامل بازنویسی شود.",
      "**حلقه‌ی PBO:** `Request` یک خانه‌ی آزاد می‌گیرد، `glReadPixels` را با PBO بسته به آفست ۰ صدا می‌زند (فقط صف می‌شود)، `glFenceSync` می‌گذارد و `Flush` می‌کند. `TryCollect` از fence می‌پرسد؛ اگر علامت داد `glMapBufferRange` و کپی. **نتیجه‌ها فقط به ترتیب درخواست تحویل داده می‌شوند:** نتیجه‌ی تمام‌شده‌ی جدیدتر پشت قدیمیِ ناتمام می‌ماند. اگر همه‌ی خانه‌ها مشغول باشند `Begin` مقدار ۱- می‌دهد و فریم رد می‌شود (به‌جای انتظار).",
      "**اطلس:** `capacity = ستون × ردیف` خانه. `Request(key)`: اگر هست و کثیف نیست ← بدون آپلود؛ اگر نیست و خانه‌ی خالی هست ← بگیر؛ وگرنه کم‌استفاده‌ترین کاشی (LRU با ساعت اکیداً صعودی) بیرون می‌رود. `Invalidate` علامت می‌گذارد که CPU کاشی را عوض کرده است.",
      "**اثر متقابل با بقیه‌ی خط لوله:** `GpuTreeCompositor` الان خودش `Slot` دارد (استخر ساده)؛ جایگزینی آن با `GlTargetPool` ممکن است ولی در این درس انجام نشد (بدهی ۲۲۲). Smudge GPU (درس ۲۰) هنوز CPU است؛ `PingPongTarget` آماده‌ی آن است.",
    ],
    diagram: `   پاس ۰            پاس ۱            پاس ۲
  Read=A  ──►  Write=B      Read=B ──► Write=A     ...
  [A] ─shader─►[B]          [B] ─shader─►[A]
        Swap()                  Swap()

  PBO ring (3 slots)              ReadbackRing (خالص)       TileResidency (خالص)
  Request ─► glReadPixels(PBO)    Free ─Begin─► InFlight    key ─► slot (LRU)
          ─► FenceSync            InFlight ─Poll─► Ready    miss ─► upload / evict
  TryCollect ─► ClientWaitSync    Ready ─TryTake(order)─►   Invalidate ─► stale
            ─► MapBufferRange     Release ─► Free`,
    diagramCaption: "منطق (جعبه‌های خالص) از GL جدا است؛ پوسته‌ی GL فقط شیء‌ها را می‌سازد و صدا می‌زند.",
  },
  steps: [
    {
      title: "گام ۱ — `PingPong<T>` و `TargetPool<T>`: منطق خالص",
      body: [
        "`PingPong<T>` دو شیء را با `Swap()` جابه‌جا می‌کند و `Run(passes, pass)` چرخه را می‌چرخاند. چون `T` هر چیزی است، تست با `List<int>` و GPU با `RenderTarget` کار می‌کند.",
        "`TargetPool<T>` با دو نماینده (`create`، `destroy`) ساخته می‌شود؛ تست‌ها یک `Fake` می‌سازند که فقط `Dead` دارد. `Return` شیء بیگانه را رد می‌کند (`InvalidOperationException`) و `Lease` اندازه‌ی غیرمثبت را.",
      ],
      files: [f("src/PaintApp.Core/Gpu/PingPong.cs"), f("src/PaintApp.Core/Gpu/TargetPool.cs")],
    },
    {
      title: "گام ۲ — `ReadbackRing` و `TileResidency`: ماشین حالت و LRU",
      body: [
        "`ReadbackRing` سه حالت دارد (Free، InFlight، Ready) و یک صف ترتیب. `TryTake` فقط سر صف را می‌دهد و فقط اگر Ready باشد؛ این همان «هیچ‌وقت جدیدتر قبل از قدیمی‌تر» است.",
        "`TileResidency` با یک ساعت اکیداً صعودی LRU را بدون گره تساوی تعریف می‌کند. `Request` یک `ResidencyResult(slot, needsUpload, evicted)` می‌دهد.",
      ],
      files: [f("src/PaintApp.Core/Gpu/ReadbackRing.cs"), f("src/PaintApp.Core/Gpu/TileResidency.cs")],
      callouts: [{ kind: "tip", title: "تست مدل", text: "`TileResidency_MatchesANaiveModel_OnRandomRequests` چهار هزار درخواست تصادفی (seed = ۷۷) را با یک مدل ساده‌ی `List` مقایسه می‌کند؛ و `ReadbackRing_RandomSchedule_PreservesOrderAndLosesNothing` پنج هزار گام تصادفی را. random با seed ثابت است و هر اجرا همان توالی را می‌دهد." }],
    },
    {
      title: "گام ۳ — کمک‌کننده‌های GL: `FullscreenQuad`، `GpuImage`، `PingPongTarget`، `GlTargetPool`",
      body: [
        "`GpuImage` تنها جایی است که ردیف‌ها برعکس می‌شوند: Core همیشه «ردیف ۰ = بالا» است و GL «ردیف ۰ = پایین». `FullscreenQuad` یک چهارضلعی تمام‌صفحه و رأس‌شیدر مشترک می‌دهد. `PingPongTarget.Pass` هدف نوشتن را bind می‌کند، تکسچر خواندن را روی واحد ۰ می‌گذارد، blending را خاموش می‌کند (پاس رنگ نهایی می‌نویسد) و بعد swap می‌کند.",
      ],
      files: [f("src/PaintApp.Rendering/FullscreenQuad.cs"), f("src/PaintApp.Rendering/GpuImage.cs"), f("src/PaintApp.Rendering/PingPongTarget.cs"), f("src/PaintApp.Rendering/GlTargetPool.cs")],
    },
    {
      title: "گام ۴ — `PboReadbackRing` و `TileAtlas`",
      body: [
        "در OpenTK 4.9.4 نوع `GL.FenceSync` برابر `IntPtr` است (نه `GLSync`؛ اولین کامپایل همین را گفت) و `MapBufferRange` با `MapBufferAccessMask` است، چون overload قدیمی `[Obsolete]` است و `-warnaserror` فعال است.",
        "`Request` بدون `GL.Flush()` ممکن است fence هیچ‌وقت به GPU نرسد؛ برای همین بعد از `FenceSync` فلاش می‌کنیم. `Dispose` fenceهای باقی‌مانده را حذف می‌کند.",
        "`TileAtlas.Touch(key, provider)` تنها وقتی `provider` را صدا می‌زند که آپلود لازم باشد؛ پس کاشی resident هزینه‌ی CPU ندارد.",
      ],
      files: [f("src/PaintApp.Rendering/PboReadbackRing.cs"), f("src/PaintApp.Rendering/TileAtlas.cs")],
      callouts: [{ kind: "unverified", title: "هم‌پوشانی واقعی PBO اندازه‌گیری نشد", text: "روی llvmpipe «glReadPixels همزمان» ۰٫۰۲ms طول کشید چون GPU و CPU یکی‌اند؛ هیچ عددی درباره‌ی سودِ PBO روی GPU واقعی نداریم. صفحه‌های Khronos (Pixel Buffer Object، Sync Object) با curl خطای ۴۰۳ یا بی‌پاسخ دادند و باز نشدند؛ رفتار fence را از کامپایل و اجرای همین کد می‌دانیم، نه از مستند." }],
    },
    {
      title: "گام ۵ — `GpuChecks`: مقایسه با CPU و گزارش به‌صورت سطح ۸ بیتی",
      body: [
        "`ImageDiff.Compare` بیشینه، میانگین، تعداد پیکسل متفاوت و بدترین پیکسل را می‌دهد. `GpuChecks.Execute` استثنا و خطای GL معوق را به خط FAIL تبدیل می‌کند تا آزمایشگاه هرگز نیفتد. درس‌های ۳۹ و ۴۰ بررسی‌هایشان را در فایل خودشان با دو متد `static partial void` اضافه می‌کنند؛ این فایل دیگر ویرایش نمی‌شود.",
        "**ping-pong:** blur ۳×۳ با لبه‌ی clamp، شش پاس. نسخه‌ی CPU عدد صحیح `(sum + 4) / 9` است؛ چون ۹ فرد است هرگز نیمه‌دقیق نمی‌شود و گردکردن GL و CPU یکی است. نتیجه‌ی اجرا: **اختلاف ۰** و ۶ swap در هر دو.",
        "**PBO:** دوازده فریم متفاوت (seed = شماره‌ی فریم) با حلقه‌ی ۳ خانه‌ای؛ همه به ترتیب و با اختلاف ۰ رسیدند.",
      ],
      files: [f("src/PaintApp.Core/Gpu/GpuCheckResult.cs"), f("src/PaintApp.Core/Gpu/ImageDiff.cs"), f("src/PaintApp.Core/Gpu/TestPattern.cs"), f("src/PaintApp.Rendering/Diagnostics/GpuCheck.cs"), f("src/PaintApp.Rendering/Diagnostics/GpuChecks.cs")],
      figures: [{ src: "figures/l38-gpu-pingpong-blur.png", alt: "نویز پس از شش پاس blur روی GPU", caption: "شش پاس ping-pong blur روی نویز با seed ثابت؛ خروجی GPU (llvmpipe) برابر مرجع CPU. این تصویر از اجرای واقعی شیدر است، نه مرجع CPU." }],
    },
    {
      title: "گام ۶ — میزبان GL در تست: `GpuHost` و `[GpuFact]`",
      body: [
        "context یک OpenGL به یک نخ تعلق دارد و xunit تست‌ها را روی استخر نخ می‌چرخاند؛ پس `GpuHost` یک نخ اختصاصی با `NativeWindow` پنهان (GL 3.3 core) می‌سازد و هر تست کارش را با `GpuHost.Run` به آن می‌فرستد. اگر context ساخته نشود (بدون نمایشگر) `[GpuFact]` تست را **Skipped** گزارش می‌کند، نه سبز: «اجرا نشد» باید دیده شود.",
        "روی لینوکس: `xvfb-run -a dotnet test`. روی ویندوز بدون هیچ کاری اجرا می‌شود. با `PAINTAPP_GPU_TESTS=0` عمداً خاموش می‌شود.",
      ],
      files: [f("tests/PaintApp.Core.Tests/Gpu/GpuHost.cs"), f("tests/PaintApp.Core.Tests/Gpu/GpuBufferTests.cs")],
      callouts: [{ kind: "warn", title: "Skipped ≠ passed", text: "بدون Xvfb تست‌های GPU این درس Skipped گزارش می‌شوند (نه سبز). اعداد «همه موفق» این درس با Xvfb و llvmpipe گرفته شده‌اند." }],
    },
  ],
  changes: [
    "جدید در Core: `Gpu/PingPong`، `TargetPool`، `ReadbackRing`، `TileResidency`، `ImageDiff`، `TestPattern`، `GpuCheckResult`.",
    "جدید در Rendering: `FullscreenQuad`، `GpuImage`، `PingPongTarget`، `GlTargetPool`، `PboReadbackRing`، `TileAtlas`، `Diagnostics/GpuCheck` و `GpuChecks` (چهار بررسی).",
    "جدید در تست: `GpuHost`، `GpuFactAttribute`، `GpuBufferTests` (۲۱ تست: ۱۷ خالص + ۴ GPU).",
    "هیچ فایل قبلی ویرایش نشد.",
  ],
  testing: {
    manual: [
      "روی ویندوز: برنامه را اجرا کنید ← Help ▸ GPU lab… ← «Run all checks». سطرهای مربوط به ۳۸ باید PASS باشند (ping-pong، PBO، atlas، pool). متن را با «Copy report» بفرستید. (منوی GPU lab با درس ۴۰ وصل می‌شود؛ بررسی‌های ۳۸ از همان ابتدا در `GpuChecks` هستند.)",
      "اگر لپ‌تاپ دو GPU دارد، یک بار با گرافیک مجتمع و یک بار با مجزا اجرا کنید و `GL_RENDERER` را مقایسه کنید.",
    ],
    automated: [
      "`dotnet test` (زیر `xvfb-run -a` روی لینوکس): ۱۷ تست خالص (ping-pong، استخر، ring، residency، ImageDiff، Noise، BoxBlurCpu) و ۴ تست GPU.",
      "اجرای واقعی روی llvmpipe: ping-pong اختلاف ۰؛ PBO ۱۲ از ۱۲ فریم به ترتیب؛ atlas ۹ آپلود و ۲ تخلیه؛ استخر: ۳ ساخته، ۱ استفاده‌ی مجدد، ۲ نابود.",
    ],
    commonErrors: [
      { error: "`CS0246: GLSync` پیدا نشد", cause: "در OpenTK 4.9.4 نوع sync برابر `IntPtr` است.", fix: "`IntPtr` به‌جای `GLSync`." },
      { error: "`CS0618: MapBufferRange ... obsolete`", cause: "overload با `BufferAccessMask` منسوخ است.", fix: "`MapBufferAccessMask.MapReadBit`." },
      { error: "`xvfb-run: xauth command not found`", cause: "بسته‌ی xauth نصب نیست.", fix: "`apt-get install xauth` (در Debian)." },
      { error: "تصویر GPU وارونه است", cause: "ردیف‌های GL از پایین‌اند.", fix: "همیشه از `GpuImage` بخوانید/بنویسید." },
    ],
    debug: ["`GL.GetError()` را پس از هر بررسی صدا بزنید (`Execute` می‌زند).", "تفاوت را با `ImageDiff.HeatMap` ببینید.", "اگر fence هرگز علامت نمی‌دهد فراموشی `GL.Flush()` را بررسی کنید."],
  },
  projectManagement: {
    title: "هر ادعای «GPU» باید بگوید روی چه چیزی اجرا شده",
    points: [
      "سه برچسب: «اجرا روی llvmpipe»، «اجرا روی GPU واقعی ویندوز» (فقط پس از دریافت گزارش شما)، «فقط کامپایل».",
      "تست GPU هرگز بی‌صدا سبز نشود: Skipped.",
      "منطق را از GL جدا کنید؛ هر چه بدون GPU قابل تست است بدون GPU تست شود.",
    ],
  },
  exercises: [
    { q: "اگر `ReadbackRing` با ۱ خانه باشد، `PboReadbackRing` چگونه رفتار می‌کند و چه چیزی از دست می‌رود؟", answer: "هر درخواست باید قبل از بعدی جمع شود؛ هم‌پوشانی CPU/GPU از بین می‌رود و حلقه به خواندن همزمان نزدیک می‌شود (ولی درست کار می‌کند)." },
    { q: "یک پاس ping-pong فرد چرا نتیجه را در B می‌گذارد؟", answer: "هر پاس یک swap دارد؛ پس از پاس اول Read = B. پس از n پاس Read برابر B است اگر n فرد باشد." },
    { q: "در `TargetPool` چرا آخرین برگشته را اول می‌دهیم؟", answer: "احتمالاً حافظه‌اش هنوز در کش GPU است («گرم»)؛ این حدس است و اندازه‌گیری نشده." },
    { q: "تست ساده‌ای برای `Invalidate` روی کاشی غیر resident بنویسید.", answer: "`Invalidate` را صدا بزنید و بعد `Request` کنید: باید آپلود لازم باشد (چون resident نیست) و `Contains` قبل از Request نادرست باشد؛ در تست `TileResidency_ResidentTileNeedsNoUpload_UntilInvalidated` همین هست." },
  ],
  resources: [
    { title: "OpenTK — آموزش و مستندات (آدرس پاسخ ۲۰۰ داد؛ محتوای صفحه برای ادعای API خوانده نشد)", url: "https://opentk.net/learn/index.html", kind: "official", verified: false },
    { title: "Khronos wiki — Pixel Buffer Object (HTTP 403؛ باز نشد)", url: "https://www.khronos.org/opengl/wiki/Pixel_Buffer_Object", kind: "official", verified: false },
    { title: "Khronos wiki — Sync Object (بی‌پاسخ؛ باز نشد)", url: "https://www.khronos.org/opengl/wiki/Sync_Object", kind: "official", verified: false },
    { title: "Mesa — llvmpipe (آدرس پاسخ ۲۰۰ داد؛ فقط برای نام رسترایزر نرم‌افزاری)", url: "https://docs.mesa3d.org/drivers/llvmpipe.html", kind: "official", verified: false },
    { title: "Microsoft Learn — BlockingCollection<T> (برای نخ میزبان GL؛ آدرس ۲۰۰ داد)", url: "https://learn.microsoft.com/en-us/dotnet/api/system.collections.concurrent.blockingcollection-1", kind: "official", verified: false },
  ],
  dotnetNotes: [],
  dotnetNoNewNote: "قابلیت تازه‌ی .NET 10/11 به‌کار نرفت؛ فقط سازنده‌ی اصلی (primary constructor) و collection expression از C# 12 و `MinBy`/`Order` از LINQ.",
};
