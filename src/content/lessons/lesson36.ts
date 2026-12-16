import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson36.code";

const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson36: Lesson = {
  id: "36-infinite-canvas",
  order: 36,
  title: "بوم بی‌نهایت: سطح کاشی‌ای با مختصات منفی، پنجره‌ی محدود، دوربین و پنجره‌ی WPF",
  subtitle:
    "تا درس ۳۵ هر لایه یک مستطیل ثابت Width × Height بود و هر چیز بیرون از آن بریده می‌شد. این درس «ورقه‌ی بی‌نهایت» را کنار سند می‌گذارد: پیکسل‌ها با مختصات جهانی (منفی هم) در کاشی‌های پراکنده ذخیره می‌شوند، همان انجین براش بدون تغییر از طریق یک «پنجره» روی آن نقاشی می‌کند، دوربین نمایش را می‌برد، و خروجی PNG فقط محتوای رنگ‌شده را می‌گیرد. در پروژه‌ی .NET از منوی View ▸ Infinite canvas… باز می‌شود.",
  minutes: 120,
  tags: ["infinite canvas", "sparse tiles", "negative coordinates", "camera", "window view", "export content", "WPF", "mutation test", "core-tested"],
  problem: {
    story: [
      "**وضعیت:** `TiledSurface` (درس ۳۵) فقط تا اندازه‌ی سند کاشی می‌سازد و موتور CPU (`CpuStrokeRunner`، `LayerPainter`، `TileSnapshot`، `SmudgeEngine`) همه‌جا به `[0, Width) × [0, Height)` برش می‌دهد. ضربه‌ای که از لبه‌ی بوم بیرون برود بریده می‌شود و هیچ‌وقت وجود نداشته است.",
      "**دامنه‌ی صادقانه‌ی این درس:** `PaintDocument.Size` و `CanvasSize` تغییرناپذیرند و لایه، ماسک، انتخاب، آرت‌بورد و وکتور (درس‌های ۱۷ تا ۲۸) همه به آن‌ها وابسته‌اند. بی‌نهایت‌کردن کل سند یک Refactor چندده‌فایلی است. در این درس **سند را بی‌نهایت نمی‌کنیم**؛ یک «ورقه‌ی بی‌نهایت» تک‌لایه می‌سازیم که در پنجره‌ی خودش باز می‌شود و از همان انجین براش استفاده می‌کند. لایه‌ها، ماسک و انتخاب روی ورقه‌ی بی‌نهایت بدهی‌اند (بخش بدهی در HANDOFF).",
      "**درباره‌ی Photoshop:** رفتار بوم و لایه‌های Photoshop در این درس بررسی نشد و چیزی از آن ادعا نمی‌شود. همه‌ی قراردادها (حدود، پنجره، دوربین، صادرکردن محتوا) **طراحی ما** هستند.",
    ],
    goals: [
      "`InfiniteSurface`: پیکسل با مختصات جهانی علامت‌دار؛ کاشی فقط جایی که رنگی هست؛ حافظه ∝ سطح رنگ‌شده، نه فاصله.",
      "`WindowSurface`: نمای مستطیلی محدود که `ICpuPixels` است، تا انجین دست‌نخورده کار کند و Undo به محل دوربین وابسته نباشد.",
      "`InfiniteStrokeRunner`: یک ضربه با `CpuStrokeRunner` موجود؛ نقطه‌ها به مختصات پنجره و مستطیل‌های تغییرکرده به مختصات جهانی ترجمه می‌شوند.",
      "`Camera`: pan، zoom حول مکان‌نما، مرکزکردن، قاب‌کردن یک مستطیل، مستطیل مرئی.",
      "محدوده‌ی محتوا (`ContentBounds`) در برابر قاب سند (`Frame`)؛ خروجی PNG از محتوا یا از قاب.",
      "رندر CPU مرجع برای نمایش دوربین؛ پنجره‌ی WPF؛ یک بررسی در SelfCheck و یک مورد در چک‌لیست دستی.",
      "جهش‌آزمایی: پنج جهش که باید همه گرفته شوند.",
    ],
  },
  prerequisites: [
    "درس ۳۵ (`ICpuPixels`، `TiledSurface`، `SurfaceFactories`)",
    "درس ۳۴ و ۳۱ (`CpuStrokeRunner`، `CpuStrokeRaster` کاشی‌ای)",
    "درس ۲۶ (`UndoStack`، `PixelPatchCommand`)",
    "درس ۲۵ (`PngEncoder`) و ۲۵ب (`ViewTransform`)",
    "درس ۳۵ب (`SelfCheck`، `ManualChecklist`)",
  ],
  solutions: [
    {
      name: "راه‌حل الف: بوم رشدکننده با جابه‌جایی مبدأ (Resize Canvas روی کل سند)",
      description: "وقتی ضربه به لبه می‌رسد، سند به همان سمت بزرگ می‌شود و همه‌ی لایه‌ها، ماسک‌ها، انتخاب، آرت‌بورد و اشیای وکتور به اندازه‌ی افزایش جابه‌جا می‌شوند.",
      pros: ["سند همچنان یک مستطیل است؛ هیچ کد برش‌دهنده تغییر نمی‌کند", "یک مدل ذهنی: «بوم بزرگ شد»"],
      cons: [
        "`CanvasSize` و `PaintDocument.Size` تغییرناپذیرند و به‌صورت مقدار در `LayerEditor`، `LayerTreeEditor`، خواننده‌ی فایل و … نگه داشته می‌شوند",
        "هر رشد باید یک فرمان Undo با همه‌ی لایه‌ها باشد و فرمان‌های قدیمی فقط به‌خاطر ترتیب LIFO درست می‌مانند",
        "ماسک و انتخاب هم‌اندازه‌ی سند‌اند: رشد یعنی تخصیص دوباره‌ی همه‌ی آن‌ها",
        "در این نوبت قابل‌انجام و قابل‌تست در حد درس نبود",
      ],
    },
    {
      name: "راه‌حل ب: یک `TiledSurface` بسیار بزرگ با مبدأ در مرکز",
      description: "سطح ۱۳۱۰۷۲ × ۱۳۱۰۷۲ می‌سازیم و مبدأ جهان را وسط می‌گذاریم؛ «منفی» یعنی نیمه‌ی اول.",
      pros: ["صفر کد جدید در سطح", "همه‌ی انجین مثل قبل"],
      cons: [
        "بی‌نهایت نیست؛ اندازه‌ی ثابت است و فهرست کاشی‌ها (`byte[]?[]`) از پیش ۸ مگابایت اشغال می‌کند",
        "ماسک، انتخاب، رندر و تبدیل‌ها آرایه‌هایی به اندازه‌ی Width × Height می‌گیرند: ۱۷ میلیارد پیکسل شدنی نیست (بدهی ۱۵۳ و ۱۵۷)",
        "هر مختصات در رابط باید با نیم اندازه‌ی سطح جابه‌جا شود",
      ],
    },
    {
      name: "راه‌حل ج: ذخیره‌ی پراکنده با مختصات جهانی + نمای محدود (پنجره) برای هر ضربه (انتخاب‌شده)",
      description: "پیکسل‌ها در `Dictionary<(tx, ty), byte[]>` با مختصات جهانی علامت‌دار؛ هر ضربه روی یک `WindowSurface` (مستطیل جهانی = ناحیه‌ی دیده‌شده + حاشیه) اجرا می‌شود؛ نقطه‌ها با کم‌کردن مبدأ پنجره به انجین می‌روند.",
      pros: [
        "انجین، فرمان Undo و بافر ضربه بدون یک خط تغییر کار می‌کنند: آن‌ها فقط «یک سطح Width × Height» می‌بینند",
        "Undo به محل دوربین وابسته نیست چون فرمان مختصات پنجره‌ی خودش را نگه می‌دارد",
        "حافظه ∝ سطح رنگ‌شده؛ دو ضربه با فاصله‌ی ۴۰۰ هزار پیکسل چند کاشی می‌گیرند",
        "قابل‌تست: همان ضربه روی سطح ساده باید بایت‌به‌بایت برابر باشد (golden master)",
      ],
      cons: [
        "پنجره در طول ضربه ثابت است؛ قلمی که از آن بیرون برود بریده می‌شود (حداکثر ۴۰۹۶ پیکسل در هر ضلع)",
        "هر چیزی که در مختصات سند تعریف شده (محورهای آینه، لنگر بافت) به پنجره بسته است، نه به جهان",
        "یک لایه؛ ادغام با مدل لایه و ماسک انجام نشد",
      ],
      chosen: true,
    },
  ],
  decision:
    "ج. تنها راهی است که هم‌زمان (۱) همه‌ی کد انجین را بدون تغییر نگه می‌دارد، (۲) حافظه را به رنگ‌شده‌ها بسته می‌کند و (۳) با یک golden master ساده ثابت می‌شود که نتیجه با سطح معمولی یکی است. راه‌حل الف درست‌ترین هدف نهایی است اما بزرگ‌تر از یک درس است؛ ج آن را سد نمی‌کند، چون ماژول `Infinite` به `PaintDocument` وابسته نیست. راه‌حل ب فقط تأخیر مشکل است.",
  design: {
    text: [
      "**ذخیره: کف، نه برش.** کاشی‌ها با `tx = floor(x / T)` شاخص می‌خورند. برای `x` منفی، تقسیم صحیح `/` به سمت صفر می‌رود (`-1 / 128 = 0`) و کاشی اشتباه می‌شود؛ شیفت حسابی `x >> log2(T)` کف می‌گیرد (`-1 >> 7 = -1`). درون کاشی: `x & (T−1)` همیشه نامنفی است (`-1 & 127 = 127`). جهش M5 (جایگزینی شیفت با تقسیم) دقیقاً با همین تست‌ها گرفته شد.",
      "**چرا حد ±۲²³؟** `float` ‏۲۳ بیت نگه می‌دارد (به‌علاوه‌ی بیت ضمنی ۱ در IEEE 754؛ جدول بیت‌ها در صفحه‌ی `System.Single` دیده شد). نقطه‌ی قلم `Vector2` است. تا ۲²⁴ همه‌ی عددهای صحیح دقیق‌اند و تا ۲²³ نیم‌پیکسل هم دقیق است. بیرون از آن نمی‌شود مرکز یک پیکسل را مشخص کرد. پس «بی‌نهایت» ما ±۸٬۳۸۸٬۶۰۸ پیکسل است و بیرونش `ArgumentOutOfRangeException` می‌دهد، نه خطای خاموش.",
      "**یافته‌ی تست:** هنگام نوشتن تست «همان ضربه‌ی دور» یک پیکسل با یک پله اختلاف دید. علت انجین نبود: در x ≈ ۱۰⁵ گام `float` برابر ۲⁻⁷ پیکسل است و «مسیر محلی + جابه‌جایی» گرد می‌شود. نقطه‌هایی روی شبکه‌ی ۱/۱۶ پیکسل در این فاصله دقیق‌اند (۱۲ + ۱۷ بیت < ۲۴) و تست روی همین‌ها نوشته شد. معنی عملی: هرچه از مبدأ دورتر شوید، دقت زیرپیکسلی قلم کمتر می‌شود. این از نوع داده‌ی `StrokePoint` می‌آید، نه از این درس.",
      "**پنجره.** `WindowSurface(world)` فقط ترجمه است: `local = world − (X, Y)`. پنجره از «ناحیه‌ی مرئی دوربین + ۶۴ پیکسل حاشیه» ساخته می‌شود و حداکثر ۴۰۹۶ در هر ضلع است (بزرگ‌تر شود، مربع ۴۰۹۶ حول اولین نقطه). بافر ضربه‌ی `CpuStrokeRaster` کاشی‌ای است (درس ۳۱)، پس پنجره‌ی بزرگ حافظه‌ی زیادی نمی‌گیرد؛ اما انجین هنوز Width × Height را می‌شناسد، پس سقف لازم است.",
      "**ترتیب در خط لوله:** دوربین ← `ChooseWindow` ← `Begin` (ترجمه‌ی نقطه‌ی اول) ← انجین کامل (شکل نوک، Shape Dynamics، Scattering، Transfer، Color Dynamics، Texture، Dual Brush، Finish، Blend: همه داخل انجین‌اند و بدون تغییر اعمال می‌شوند) ← نوشتن در پنجره ← کاشی‌ها ← رندر. seed یکسان یعنی پیکسل یکسان، **هر جای جهان** باشید (تست `TheSameStrokeMovedFarAway…`).",
      "**اثر متقابل با پارامترها.** ✅ همه‌ی پارامترهای نقشه‌ی ده‌گروهی، چون اجرای آن‌ها داخل انجین است. ⚠ دو چیز به مختصات سند بسته‌اند و در ورقه‌ی بی‌نهایت درست تعریف نمی‌شوند: (۱) لنگر الگوی Texture (به پنجره‌ی هر ضربه می‌چسبد، پس دو ضربه روی هم الگوی هم‌تراز ندارند)، (۲) محورهای آینه (این رانر آینه را روشن نمی‌کند). هر دو بدهی‌اند و آزمایش نشده‌اند.",
      "**محتوا در برابر قاب:** `ContentBounds()` تنگ‌ترین مستطیل دور پیکسل‌های با آلفای > ۰ است؛ `Frame` یک مستطیل اختیاری است که کاربر می‌گذارد (صفحه). قاب محدودیت نیست: رنگِ بیرون از آن نگه داشته می‌شود. خروجی: `Content`، `Frame` (شفاف جایی که چیزی نیست) یا اجتماع هر دو.",
      "**دو روش رندر:** CPU (انتخاب‌شده): برای هر پیکسل صفحه، `world = floor((s + 0.5 − Offset) / Zoom)` و ترکیب premultiplied روی پس‌زمینه‌ی مات؛ بدون وابستگی و قابل‌تست در لینوکس. GPU: هر کاشی یک تکسچر و یک چهارضلعی با ماتریس دوربین (درس‌های ۳۸ تا ۴۰)؛ سریع‌تر ولی اینجا قابل‌اجرا نیست. هزینه‌ی CPU ∝ پیکسل‌های صفحه؛ سرعت اندازه‌گیری **نشد**.",
    ],
    diagram: `  ماوس (صفحه) ──Camera.ScreenToWorld──► نقطه‌ی جهانی (float، منفی هم)
                                              │
        Camera.VisibleWorldRect + ۶۴ ─► ChooseWindow (≤ 4096²)
                                              │  Begin: p − (win.X, win.Y)
                                              ▼
                 CpuStrokeRunner (بدون تغییر) روی WindowSurface (Width × Height)
                                              │  WritePixels(local → world)
                                              ▼
   InfiniteSurface:  Dictionary<(tx,ty), byte[128*128*4]>   tx = x >> 7  (کف، منفی هم)
        │ ContentBounds()          │ ReadPixels(rect)                 │ TileAt (رندر)
        ▼                          ▼                                  ▼
   Export Content/Frame ◄── un-premultiply ──► PNG        InfiniteRenderer ─► WriteableBitmap
   Undo/Redo: PixelPatchCommand(WindowSurface با مبدأ جهانیِ ثابت) — مستقل از دوربین`,
    diagramCaption: "ورقه‌ی بی‌نهایت یک دیکشنری از کاشی‌هاست؛ انجین فقط یک پنجره‌ی محدود را می‌بیند و ترجمه‌ی مختصات در دو مرز (ورودی نقطه، خروجی مستطیل) انجام می‌شود.",
  },
  steps: [
    {
      title: "گام ۱: `InfiniteSurface` (ذخیره‌ی پراکنده با مختصات علامت‌دار)",
      body: [
        "کاشی ۱۲۸ × ۱۲۸ (۶۵٬۵۳۶ بایت، زیر آستانه‌ی ۸۵٬۰۰۰ بایتیِ LOH درس ۳۲د). `WritePixels` سطر به سطر می‌نویسد؛ سطر تماماً صفر روی کاشی ناموجود هیچ تخصیصی نمی‌سازد و نوشتن صفر روی همه‌ی یک کاشی آن را آزاد می‌کند (`IndexOfAnyExcept` که صفحه‌اش باز و تأیید شد).",
        "`ContentBounds` همه‌ی کاشی‌ها را می‌پیماید (هزینه ∝ کاشی‌های موجود). `AllocatedTileRects` به ترتیب سطر است تا ذخیره‌ی آینده (درس ۳۷) قطعی باشد.",
        "**کد آزمایش‌شده (لینوکس).**",
      ],
      files: [f("src/PaintApp.Core/Infinite/InfiniteSurface.cs", "فایل جدید.")],
    },
    {
      title: "گام ۲: `WindowSurface` و `Camera`",
      body: [
        "`WindowSurface` یک `ICpuPixels` کامل است؛ `Fill` به محدوده‌ی پنجره بریده می‌شود (مثل `TiledSurface`) و بقیه‌ی درخواست‌های بیرون از پنجره استثنا می‌دهند. سقف: ۱۶۳۸۴ در هر ضلع و ۲²⁶ پیکسل.",
        "`Camera.ZoomAt` پس از اعمال سقف زوم، با زومِ واقعاً اعمال‌شده Offset را حساب می‌کند؛ بدون آن نقطه‌ی زیر مکان‌نما در سقف می‌پرد (تست `ZoomAtStaysConsistentWhenTheZoomIsClamped`). `Zoom` از کلیدواژه‌ی `field` استفاده می‌کند (C# 14).",
      ],
      files: [f("src/PaintApp.Core/Infinite/WindowSurface.cs", "فایل جدید."), f("src/PaintApp.Core/Infinite/Camera.cs", "فایل جدید.")],
    },
    {
      title: "گام ۳: رانر ضربه و `InfiniteCanvas`",
      body: [
        "`InfiniteStrokeRunner` یک `Layer` موقت دور `WindowSurface` می‌سازد و به `CpuStrokeRunner.Begin` می‌دهد. `DabTouched` رانر محلی است؛ این‌جا به مختصات جهانی برمی‌گردد. فرمان برگشتی همان `PixelPatchCommand` است، بسته به پنجره.",
        "`InfiniteCanvas` همه را کنار هم می‌گذارد: سطح، دوربین، قاب، تاریخچه، یک ضربه، Undo/Redo، Clear، خروجی و رندر. `Undo` در میانه‌ی ضربه کاری نمی‌کند. **Clear قابل‌بازگشت نیست** و تاریخچه را هم پاک می‌کند، چون وصله‌ها به پیکسل‌های ناموجود اشاره می‌کنند.",
        "محدودیت‌های شناخته‌شده: انتخاب (selection) و آینه را این رانر به انجین نمی‌دهد؛ لنگر بافت به پنجره‌ی ضربه بسته است.",
      ],
      files: [f("src/PaintApp.Core/Infinite/InfiniteStrokeRunner.cs", "فایل جدید."), f("src/PaintApp.Core/Infinite/InfiniteCanvas.cs", "فایل جدید.")],
      callouts: [
        { kind: "unverified", title: "آزمایش نشده", text: "رفتار پنجره‌ی ثابت با قلم واقعی و حرکت سریع (نقطه‌هایی که از پنجره بیرون می‌روند) فقط با تست‌های Core دیده شد، نه با دست." },
      ],
    },
    {
      title: "گام ۴: خروجی و رندر",
      body: [
        "ذخیره premultiplied است و PNG straight؛ پس `c' = round(c × 255 / a)` با سقف ۲۵۵ و `a = 0 ⇒ (0,0,0,0)`. برای آلفای بسیار کم این تبدیل ذاتاً با اطلاعات از دست‌رفته همراه است: در ۸ بیت premultiplied با `a = 1` فقط دو رنگ ممکن است. این از قبل در ذخیره‌ی ۸ بیتی اتفاق افتاده.",
        "`InfiniteRenderer`: برای هر ردیف صفحه کاشی آخر را نگه می‌دارد تا جست‌وجوی دیکشنری برای هر پیکسل نباشد. خروجی همیشه مات (A = 255) است؛ بیرون از قاب ۸٪ تیره می‌شود. زوم زیر ۱۰۰٪ پیکسل‌ها را می‌پرد (aliasing؛ بدهی).",
      ],
      files: [f("src/PaintApp.Core/Infinite/InfiniteExport.cs", "فایل جدید."), f("src/PaintApp.Core/Infinite/InfiniteRenderer.cs", "فایل جدید.")],
    },
    {
      title: "گام ۵: اتصال به پروژه‌ی .NET (SelfCheck، چک‌لیست، پنجره‌ی WPF)",
      body: [
        "`SelfCheck` بررسی نهم «infinite» را می‌گیرد: ضربه در مختصات منفی، Undo با دوربینی که جابه‌جا شده، Redo با همان پیکسل‌ها، PNG با اندازه‌ی محتوا. `ManualChecklist` مورد ۱۷ام را می‌گیرد.",
        "`InfiniteWindow` فقط کد است (بدون XAML تا چیزی بیشتر برای اشتباه‌کردن نباشد): دکمه‌ی چپ نقاشی، دکمه‌ی وسط یا Space + چپ pan، چرخ زوم، Esc لغو، Ctrl+Z/Y، Home «نمایش همه»، کلید ۱ برابر ۱۰۰٪. رندر با `CompositionTarget.Rendering` و فقط وقتی تغییری بوده؛ بیت‌مپ `Bgra32` با `WritePixels` به‌روز می‌شود (هر سه صفحه‌ی Microsoft Learn باز شدند). قلم از `BrushForTool().Clone()` پنجره‌ی اصلی می‌آید، پس رنگ و اندازه همان است که بالا انتخاب کرده‌اید.",
        "**آزمایش نشده:** هر دو فایل WPF و `MainWindow.xaml` با `-warnaserror` ساخته شدند؛ اجرای پنجره روی ویندوز دیده نشد. فشار قلم ۱ است و DPI نمایش لحاظ نشده (بیت‌مپ ۹۶ dpi).",
      ],
      files: [
        f("src/PaintApp.Wpf/InfiniteWindow.cs", "فایل جدید."),
        f("src/PaintApp.Wpf/MainWindow.Infinite.cs", "فایل جدید."),
        f("src/PaintApp.Wpf/MainWindow.xaml", "تغییر: منوی View یک گزینه‌ی «Infinite canvas…» گرفت."),
        f("src/PaintApp.Core/Diagnostics/SelfCheck.cs", "تغییر: بررسی «infinite»."),
        f("src/PaintApp.Core/Diagnostics/ManualChecklist.cs", "تغییر: مورد ۳۶."),
      ],
    },
    {
      title: "گام ۶: تست‌ها (۳۴ تست؛ تجمعی ۱۰۰۱)",
      body: [
        "گروه‌ها: سطح (۱۱: خالی، منفی، کف، golden master با سطح تخت و ۶۰ نوشتن تصادفی، پراکندگی، آزادسازی، حدود، طول، Fill، ContentBounds، ترتیب کاشی‌ها)، پنجره (۲)، دوربین (۷)، ضربه (۷: برابری با سطح ساده در مختصات منفی، تغییرناپذیری در برابر انتقال دور، رویدادهای جهانی، Undo/Redo با دوربین جابه‌جاشده، Cancel، حافظه‌ی ∝ رنگ، `ChooseWindow`)، خروجی (۳) و رندر (۴ با پیکسل‌های مشخص).",
        "**جهش دستی (۵ از ۵ گرفته شد):** M1 به‌روز نکردن `minY` ← ۱۰ شکست · M2 آزادنکردن کاشی ← ۴ · M3 ترجمه‌ی نقطه با علامت اشتباه ← ۸ · M4 اشتباه در `ZoomAt` ← ۱ · M5 تقسیم به‌جای شیفت ← ۲.",
      ],
      files: [f("tests/PaintApp.Core.Tests/InfiniteCanvasTests.cs", "فایل جدید.")],
    },
  ],
  changes: [
    "`PaintApp.Core.Infinite`: `InfiniteSurface`، `WindowSurface`، `Camera`، `InfiniteStrokeRunner`، `InfiniteCanvas`، `InfiniteExport` (و `ExportArea`)، `InfiniteRenderer`.",
    "`PaintApp.Wpf`: `InfiniteWindow` و منوی View ▸ Infinite canvas… (آزمایش نشده روی ویندوز).",
    "`SelfCheck`: بررسی «infinite»؛ `ManualChecklist`: مورد ۳۶.",
    "انجین براش، `ICpuPixels`، `TiledSurface`، `PaintDocument` و فرمت `.paintdoc` **تغییر نکردند**.",
    "تجمعی: ۱۰۰۱ تست (۹۶۷ + ۳۴). هیچ درسی حذف نشد.",
  ],
  testing: {
    manual: [
      "(ویندوز، انجام‌نشده) Help ▸ Self-check…: حالا باید نُه خط PASS ببینید؛ خط «infinite» اندازه‌ی محتوا و تعداد کاشی‌ها را می‌گوید.",
      "(ویندوز، انجام‌نشده) View ▸ Infinite canvas…: یک ضربه بکشید، با دکمه‌ی وسط (یا Space + چپ) خیلی به چپ و بالا بروید، دوباره بکشید. نوار وضعیت باید مختصات منفی نشان دهد.",
      "(ویندوز، انجام‌نشده) با چرخ زوم کنید، Home بزنید، دو بار Ctrl+Z و یک بار Ctrl+Y.",
      "(ویندوز، انجام‌نشده) «Frame = view» ← جابه‌جایی ← «Export frame…» و «Export content…» و باز کردن دو PNG.",
    ],
    automated: ["`InfiniteCanvasTests` (۳۴ حالت) و بررسی «infinite» در `SelfCheckTests` روی هر دو نوع سطح. تجمعی ۱۰۰۱ سبز."],
    commonErrors: [
      { error: "ضربه روی ورقه کشیده می‌شود ولی چیزی ظاهر نمی‌شود", cause: "اولین نقطه بیرون از پنجره‌ی ضربه بود (مثلاً دوربین وسط ضربه تغییر کرده)", fix: "پنجره در `Begin` ثابت می‌شود؛ زوم و pan وسط ضربه نادیده گرفته می‌شود. ضربه را با Esc لغو و دوباره شروع کنید." },
      { error: "`ArgumentOutOfRangeException: outside the limits`", cause: "مختصات از ±۲²³ بیشتر شد", fix: "دوربین را با Home برگردانید؛ حد عمدی است (دقت `float`)." },
      { error: "کاشی‌ها آزاد نمی‌شوند (حافظه بالا می‌رود)", cause: "پیکسل با آلفای ۰ ولی رنگ غیرصفر نوشته شده", fix: "کاشی فقط وقتی آزاد می‌شود که همه‌ی بایت‌ها صفر باشند؛ premultiplied معتبر آلفای ۰ و رنگ ۰ دارد." },
      { error: "یک پله اختلاف در ضربه‌های دور از مبدأ", cause: "دقت `float` در مختصات بزرگ", fix: "عادی است (گام ۲⁻⁷ پیکسل در ۱۰⁵). برای تست‌ها از نقطه‌های روی شبکه‌ی ۱/۱۶ استفاده کنید." },
    ],
    debug: [
      "`canvas.Surface.AllocatedTiles` و `ResidentBytes` را بعد از هر ضربه بنویسید؛ باید با سطح رنگ‌شده متناسب باشد.",
      "برای دیدن پنجره‌ی ضربه: `canvas.StrokeWindow` در میانه‌ی ضربه.",
      "هر بررسی SelfCheck را جدا: `SelfCheck.Run(factory, \"infinite\")`.",
    ],
  },
  projectManagement: {
    title: "هدف بزرگ را پشت یک درز کوچک بسازید، نه با بازنویسی",
    points: [
      "«بوم بی‌نهایت» در برنامه‌ریزی یک Refactor بزرگ به نظر می‌رسید. با تعریف درزِ «سطح محدود» (`WindowSurface`) بدون دست‌زدن به انجین به نتیجه رسیدیم؛ دامنه‌ی نرسیده (لایه، ماسک، انتخاب) را در همین درس بدهی ثبت کردیم.",
      "هر حد را بنویسید و دلیلش را (±۲²³ ← `float`). حدِ پنهان بعداً به شکل یک خطای عجیب برمی‌گردد.",
      "تست‌ها را طوری بنویسید که اگر شکست خوردند بگویند اشکال از کجاست: شکست «یک پله اختلاف» به کشف مسئله‌ی دقت `float` رسید.",
    ],
  },
  exercises: [
    {
      q: "چرا `tx = x >> 7` درست است ولی `x / 128` برای `x = -1` غلط؟",
      hint: "تقسیم صحیح به سمت صفر می‌رود.",
      answer: "`-1 / 128 = 0` (برش به سمت صفر)، پس پیکسل -۱ در کاشی ۰ می‌افتاد و با پیکسل ۰ قاطی می‌شد. شیفت حسابی کف می‌گیرد: `-1 >> 7 = -1`. تست `TileCoordinatesRoundDown…` و جهش M5 این را نشان می‌دهند.",
    },
    {
      q: "رندر را طوری تغییر دهید که در زوم کمتر از ۱۰۰٪ پیکسل نپرد.",
      hint: "برای هر پیکسل صفحه، میانگین یک بلوک `ceil(1/Zoom)` × `ceil(1/Zoom)` از پیکسل‌های جهانی را بگیرید (premultiplied قابل‌میانگین است).",
      answer: "میانگین‌گیری premultiplied درست است چون خطی است؛ هزینه ∝ `Zoom⁻²`. راه بهتر یک زنجیره‌ی mip است که هر کاشی را نصف می‌کند. این کد در درس نیست و آزمایش نشده است.",
    },
    {
      q: "چرا `Clear()` تاریخچه را هم پاک می‌کند؟",
      answer: "وصله‌های `PixelPatchCommand` فقط «قبل» و «بعد» ناحیه‌شان را دارند. اگر سطح خالی شود و بعد Undo شود، «قبل» روی پیکسل‌هایی نوشته می‌شود که کاربر پاک کرده بود و حالتی که هرگز وجود نداشته ساخته می‌شود.",
    },
  ],
  resources: [
    { title: "Microsoft Learn — WriteableBitmap.WritePixels", url: "https://learn.microsoft.com/en-us/dotnet/api/system.windows.media.imaging.writeablebitmap.writepixels", kind: "official", verified: true },
    { title: "Microsoft Learn — CompositionTarget.Rendering", url: "https://learn.microsoft.com/en-us/dotnet/api/system.windows.media.compositiontarget.rendering", kind: "official", verified: true },
    { title: "Microsoft Learn — MemoryExtensions.IndexOfAnyExcept", url: "https://learn.microsoft.com/en-us/dotnet/api/system.memoryextensions.indexofanyexcept", kind: "official", verified: true },
    { title: "Microsoft Learn — Single (قالب ۳۲ بیتی)", url: "https://learn.microsoft.com/en-us/dotnet/api/system.single", kind: "official", verified: true },
    { title: "Microsoft Learn — BitOperations.IsPow2", url: "https://learn.microsoft.com/en-us/dotnet/api/system.numerics.bitoperations.ispow2", kind: "official", verified: true },
    { title: "Microsoft Learn — SaveFileDialog", url: "https://learn.microsoft.com/en-us/dotnet/api/microsoft.win32.savefiledialog", kind: "official", verified: true },
    { title: "Adobe — Crop and straighten photos (برای مقایسه‌ی بعدی؛ در این درس محتوای آن بررسی نشد)", url: "https://helpx.adobe.com/photoshop/using/crop-straighten-photos.html", kind: "official", verified: false },
  ],
  dotnetNotes: [
    {
      version: "10",
      feature: "کلیدواژه‌ی `field` (C# 14) در ویژگی‌ی نیمه‌خودکار",
      usedWhere: "`Camera.Zoom`: setter مقدار را محدود می‌کند و مقدار غیرمتناهی را نادیده می‌گیرد (صفحه‌ی مستندات این ویژگی در این نوبت باز نشد؛ ساخت با SDK 11.0.101 موفق بود).",
      url: "https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/keywords/field",
    },
  ],
};
