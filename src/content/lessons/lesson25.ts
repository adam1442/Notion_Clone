import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson25.code";

const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson25: Lesson = {
  id: "25-export",
  order: 25,
  title: "خروجی (Export): رمزگذار PNG، مقیاس، Matte و خروجی دسته‌ای آرت‌بوردها",
  subtitle:
    "`Crc32`، `PngEncoder`/`PngDecoder` (فیلترهای ردیف، `pHYs`، `tEXt`)، `ImageScaler` (میانگین مساحتی روی مقادیر premultiplied)، `ExportNaming` و `ExportService` که هر آرت‌بورد را رندر، مقیاس، روی Matte صاف و کدگذاری می‌کند؛ همه بدون فایل‌سیستم و تست‌پذیر.",
  minutes: 110,
  tags: ["export", "png", "crc32", "zlib", "scale", "matte", "artboards to files", "naming", "reference CPU"],
  problem: {
    story: [
      "در درس ۲۲ برای هر آرت‌بورد `ArtboardCompositor.Render` داشتیم که RGBA هشت‌بیتی (straight) می‌دهد، ولی هنوز راهی نبود که این بایت‌ها «فایل» شوند. طراح می‌خواهد یک آرت‌بورد (یا همه‌ی آن‌ها) را با مقیاس ۰٫۵×، ۱×، ۲× یا ۴× به PNG بدهد؛ برای JPEG روی یک رنگ زمینه‌ی مشخص صاف شود؛ و نام فایل‌ها تکراری یا غیرمجاز نباشد.",
      "**بررسی معماری براش (پیش از درس).** طبق درخواست، اول بررسی کردم موتور براش همه‌ی پارامترهای نقشه را پشتیبانی می‌کند یا نه. روش: جدول وضعیت HANDOFF (هر ده گروه یک یا چند درس دارد) + اجرای دوباره‌ی ۶۲۱ تست قبلی روی کد درس ۲۴ (همه سبز، پیش از هر تغییر) + خواندن `CpuStrokeRaster`، `BrushSettings`، `StrokeSession` و `SmudgeBrush`. نتیجه: **Refactor لازم نیست**؛ فقط یک شکاف در «اتصال به برنامه» بود (پیش‌نمایش زنده‌ی ناحیه‌ای، درس ۲۵ب) که با افزودن یک متد حل شد، نه بازنویسی. موارد ❌ براش بدون تغییر: Brush Projection، Initial Direction، Stylus Wheel، Texture «کل ضربه».",
      "**چرا رمزگذار PNG خودمان؟** برنامه‌ی WPF می‌تواند `PngBitmapEncoder` را صدا بزند، ولی آن کد فقط روی ویندوز اجرا می‌شود و در Core قابل تست نیست. اگر Export در Core باشد، رفت‌وبرگشت (encode ← decode ← مقایسه‌ی بایت‌به‌بایت) روی هر سیستمی در CI تست می‌شود. قالب PNG ساده است (امضا، چند chunk با CRC، یک جریان zlib)، پس هزینه‌اش کم است.",
      "**هشدار صداقت.** هر چه در Core است با تست اجرا شد. رفتار Photoshop (Export As / Artboards to Files) از صفحه‌های Adobe **خوانده نشد** (`helpx.adobe.com` با ۴۰۳ باز نشد)؛ هر قاعده‌ی این درس «طراحی ما» است. دیالوگ‌های WPF و ذخیره‌ی JPEG با `JpegBitmapEncoder` فقط کامپایل شدند، نه اجرا (درس ۲۵ب).",
    ],
    goals: [
      "`Crc32` و `PngEncoder`/`PngDecoder` با فیلتر ردیف (None/Adaptive)، `pHYs` (dpi) و `tEXt` (Software).",
      "`ImageScaler`: کوچک‌کردن با میانگین مساحتی دقیق، بزرگ‌کردن bilinear با لبه‌ی clamp؛ همه روی مقادیر premultiplied.",
      "`ExportNaming`: نام امن برای ویندوز و یکتاسازی بدون حساسیت به حروف.",
      "`ExportService`: `Render` (مقیاس + Matte + سقف پیکسل)، `Plan`، `ExportAll` با callback نوشتن (بدون فایل‌سیستم).",
      "تست‌های رفت‌وبرگشت، خرابی عمدی فایل، و سرپیچی از ورودی نامعتبر.",
    ],
  },
  prerequisites: [
    "درس ۲۲ (`ArtboardCompositor.Render`، `ExportScope`، `ArtboardBackground`)",
    "درس ۲۱ب (چرا میان‌یابی باید روی مقادیر premultiplied باشد)",
    "آشنایی با `System.IO.Compression.ZLibStream`",
  ],
  solutions: [
    {
      name: "راه‌حل الف: فقط `PngBitmapEncoder` و `JpegBitmapEncoder` از WPF",
      description: "Core بایت‌های RGBA را به برنامه می‌دهد و برنامه با WPF فایل می‌سازد.",
      pros: ["کد کم", "پشتیبانی از فرمت‌های بیشتر بدون کار اضافه"],
      cons: [
        "روی لینوکس/CI قابل اجرا نیست؛ هیچ تستی برای خروجی واقعی نمی‌نویسیم",
        "Core بدون UI نمی‌تواند خروجی بدهد (مثلاً یک ابزار خط فرمان)",
        "رفتار pHYs/متادیتا پنهان است و تست نمی‌شود",
      ],
    },
    {
      name: "راه‌حل ب: رمزگذار PNG در Core + JPEG از WPF (انتخاب شد)",
      description: "PNG (بدون اتلاف، همراه آلفا) در Core با `ZLibStream` ساخته می‌شود؛ JPEG که آلفا ندارد از `JpegBitmapEncoder` می‌آید و فقط پیکسل‌های صاف‌شده‌ی Matte را می‌گیرد.",
      pros: ["PNG کاملاً تست‌پذیر (رفت‌وبرگشت)", "منطق نام‌گذاری/مقیاس/Matte مستقل از UI", "بدون بسته‌ی جانبی"],
      cons: ["رمزگذار PNG خودمان فشرده‌سازی حرفه‌ای (مثل زوپفلی) ندارد", "فقط RGBA هشت‌بیتی؛ بدون پروفایل رنگ (ICC)"],
      chosen: true,
    },
    {
      name: "راه‌حل پ: کتابخانه‌ی جانبی (مثل ImageSharp یا SkiaSharp)",
      description: "همه‌ی فرمت‌ها یک‌جا.",
      pros: ["فرمت‌های زیاد (WebP، TIFF…)", "فشرده‌سازی بهتر"],
      cons: ["وابستگی جدید و مجوز تجاری برخی کتابخانه‌ها", "منطق اصلی دوباره باید دور آن بسته شود", "حجم بسته‌ی برنامه"],
    },
  ],
  decision:
    "راه‌حل ب. دلیل: Export بخشی از «کار اصلی» برنامه است و باید مثل بقیه‌ی Core با تست خودکار ثابت شود. فرمت PNG کوچک است. JPEG نیاز به الگوریتم DCT دارد و ارزش بازنویسی ندارد؛ برایش WPF کافی است.",
  design: {
    text: [
      "**خط لوله برای هر آرت‌بورد:** `Render` (درس ۲۲، RGBA straight، سطر صفر = بالا) ← `ImageScaler.Scale` ← (اختیاری) `FlattenOnto(Matte)` ← `PngEncoder`. مقیاس **قبل** از Matte اعمال می‌شود تا لبه‌ی نیمه‌شفاف درست با زمینه ترکیب شود.",
      "**چرا مقیاس روی premultiplied؟** اگر میان دو پیکسل «قرمز مات» و «سبز کاملاً شفاف» روی RGB straight میانگین بگیریم، رنگ سبز نامرئی در نتیجه نشت می‌کند. با ضرب RGB در α (premultiplied) سهم پیکسل شفاف صفر است: `C = Σ wᵢ·cᵢ·αᵢ`, `A = Σ wᵢ·αᵢ` و خروجی straight = `C / A`. (تست `Scaler_DoesNotBleedTheColorOfTransparentPixels`.)",
      "**کوچک‌کردن:** هر پیکسل مقصد میانگین وزن‌دار دقیق مستطیل `[x·s, (x+1)·s) × [y·s, (y+1)·s)` از مبدأ است (وزن = مساحت پوشش). **بزرگ‌کردن:** bilinear با مختصات `(x+½)·s − ½` و clamp لبه (برخلاف `Resampler` درس ۲۱ب، لبه‌ها محو نمی‌شوند چون بیرون تصویر «تکرار لبه» است، نه شفاف).",
      "**ساختار PNG:** `89 50 4E 47 0D 0A 1A 0A` + chunkها. هر chunk = طول(۴ بایت big-endian) + نوع(۴ حرف) + داده + CRC-32 روی «نوع + داده». ما `IHDR` (۸ بیت، نوع رنگ ۶ = RGBA)، `pHYs` (پیکسل بر متر = dpi / 0٫0254)، `tEXt` (Software)، یک `IDAT` و `IEND` می‌نویسیم. داده‌ی IDAT: برای هر ردیف یک بایت نوع فیلتر + بایت‌های فیلترشده، همه با zlib فشرده.",
      "**فیلترها (bpp = 4):** None، Sub (x − چپ)، Up (x − بالا)، Average (x − ⌊(چپ+بالا)/۲⌋)، Paeth (x − نزدیک‌ترین از چپ/بالا/بالا‌چپ به `p = a + b − c`). حالت Adaptive برای هر ردیف فیلتری را می‌گیرد که مجموع |بایت علامت‌دار| کمینه شود (heuristic پیشنهادی خود مشخصات). همه‌ی محاسبات به پیمانه‌ی ۲۵۶.",
      "**سقف‌ها (طراحی ما):** مقیاس ۰٫۰۵ تا ۱۶؛ حداکثر ۱۰۰ میلیون پیکسل خروجی؛ هر ضلع PNG حداکثر `2²⁰`. خروجی بدون فایل‌سیستم: تابع `write(name, bytes)` را فراخواننده می‌دهد.",
    ],
    diagram: `ArtboardCompositor.Render(doc, board, scope)      RGBA straight, W×H
            │
   ImageScaler.Scale(newW, newH)                  premultiplied float, box / bilinear
            │
   [ FlattenOnto(Matte) ]                         JPEG: اجباری · PNG: اختیاری
            │
 ┌──────────┴───────────┐
 PngEncoder (Core)      JpegBitmapEncoder (WPF, درس ۲۵ب)
 IHDR pHYs tEXt IDAT IEND`,
    diagramCaption: "مسیر یک آرت‌بورد تا فایل. فقط PNG در Core رمز می‌شود.",
  },
  steps: [
    {
      title: "گام ۱: `Crc32`",
      body: [
        "جدول ۲۵۶ تایی با چندجمله‌ای بازتابی `0xEDB88320`. مقدار شناخته‌شده‌ی آزمون: CRC-32 رشته‌ی «123456789» برابر `0xCBF43926` است؛ تست آن را می‌سنجد. `Update` تدریجی است تا بتوان «نوع + داده» را بدون کپی ترکیب کرد.",
      ],
      files: [f("src/PaintApp.Core/Export/Crc32.cs", "فایل جدید.")],
    },
    {
      title: "گام ۲: رمزگذار و رمزگشای PNG",
      body: [
        "`PngEncoder.Encode` ورودی را اعتبارسنجی می‌کند (اندازه، طول بافر، dpi)، chunkها را می‌نویسد و IDAT را با `ZLibStream` می‌سازد. `PngDecoder` عمداً کوچک است (فقط ۸ بیت RGB/RGBA بدون interlace) ولی CRC هر chunk، `IHDR`، `IEND` و طول داده را بررسی می‌کند و خطا را با `PngFormatException` و پیام روشن برمی‌گرداند؛ وجودش برای تست رفت‌وبرگشت و خواندن خروجی خودمان است، نه یک خواننده‌ی عمومی.",
      ],
      files: [f("src/PaintApp.Core/Export/PngCodec.cs", "فایل جدید.")],
      callouts: [
        { kind: "info", title: "منبع", text: "ساختار chunk، CRC، فیلترها و Paeth از W3C PNG Specification (نسخه‌ی سوم) خوانده و با کد مقایسه شد؛ لینک در بخش منابع." },
      ],
    },
    {
      title: "گام ۳: نام فایل امن و یکتا",
      body: [
        "قاعده‌ها در `summary` خود کلاس آمده‌اند. نام‌های رزروشده‌ی ویندوز (`CON`، `NUL`، `COM1`…) پیشوند `_` می‌گیرند. یکتاسازی بدون حساسیت به حروف است چون NTFS به‌صورت پیش‌فرض همین‌طور رفتار می‌کند (روی پوشه‌های case-sensitive اشکالی ندارد؛ فقط محتاط‌تر است).",
      ],
      files: [f("src/PaintApp.Core/Export/ExportNaming.cs", "فایل جدید.")],
    },
    {
      title: "گام ۴: `ImageScaler` و `ExportService`",
      body: [
        "`ExportOptions.Validate` مقدار NaN، صفر و بیش‌ازحد را رد می‌کند. `Render` اندازه‌ی خروجی را **پیش از** تخصیص حافظه می‌سنجد (سقف ۱۰۰ میلیون پیکسل). `Plan` فهرست کار را به ترتیب پشته (پایین به بالا) می‌دهد و آرت‌بوردهای پنهان را به‌طور پیش‌فرض رد می‌کند؛ `ExportAll` گزارشی از «نوشته‌شده‌ها» و «ردشده‌ها» برمی‌گرداند.",
      ],
      files: [f("src/PaintApp.Core/Export/ExportService.cs", "فایل جدید.")],
    },
    {
      title: "گام ۵: تست‌ها",
      body: [
        "رفت‌وبرگشت با داده‌ی تصادفی با seed ثابت، مقایسه‌ی اندازه‌ی Adaptive و None روی گرادیان، خرابی عمدی (یک بایت وارونه در IDAT ⇒ CRC)، بریدن فایل، نام‌های خطرناک، نشت رنگ شفاف، Matte، سقف مقیاس، و خروجی دسته‌ای با نام‌های تکراری و آرت‌بورد پنهان.",
      ],
      files: [f("tests/PaintApp.Core.Tests/ExportTests.cs", "فایل جدید.")],
    },
  ],
  changes: [
    "جدید: `Export/Crc32.cs`، `PngCodec.cs`، `ExportNaming.cs`، `ExportService.cs`؛ `ExportTests.cs`.",
    "**هیچ فایل موجود تغییر نکرد.** (`ArtboardCompositor.ToStraight` که از قبل `public` بود دوباره استفاده شد.)",
    "تست‌های تجمعی: ۶۲۱ ← 647 (+26). ۶۲۱ تست قبلی بدون ویرایش سبز ماندند.",
  ],
  testing: {
    manual: [
      "(ویندوز لازم؛ **اجرا نشده**) فایل PNG خروجی را در یک نمایشگر عکس و در Photoshop/GIMP باز کنید؛ اندازه و dpi (Image Size) باید با گزینه‌ها بخواند.",
      "(**اجرا نشده**) آرت‌بورد با پس‌زمینه‌ی شفاف را PNG بگیرید و روی زمینه‌ی تیره باز کنید؛ باید شفاف بماند. همان را JPEG بگیرید؛ باید روی Matte صاف شود.",
    ],
    automated: [
      "`dotnet test tests/PaintApp.Core.Tests -c Release` ⇒ 647 تست؛ در این نوبت اجرا شد و همه سبز بود (`node scripts/course.mjs verify 25`).",
      "`dotnet build src/PaintApp.Wpf -warnaserror` و ابزار Preview بدون خطا ساخته شدند.",
      "یک تست اول خطا داد: انتظار نادرست من برای Paeth(5, 9, 5) (۵ نوشته بودم، درست ۹ است چون p = ۹ و فاصله‌ی b صفر است). تست اصلاح شد؛ کد رمزگذار تغییر نکرد.",
    ],
    commonErrors: [
      { error: "فایل PNG در برخی نمایشگرها باز نمی‌شود", cause: "CRC روی «نوع + داده» نیست یا طول chunk اشتباه است", fix: "`Crc32.Update` را روی نام چهارحرفی و سپس داده اجرا کنید (تست رفت‌وبرگشت)" },
      { error: "رنگ پیکسل‌های شفاف در مقیاس‌دهی نشت می‌کند (هاله‌ی رنگی)", cause: "میانگین روی RGB straight", fix: "ابتدا در α ضرب کنید؛ در پایان بر α تقسیم" },
      { error: "تصویر نیم‌پیکسل جابه‌جا شد", cause: "مرکز پیکسل ½ فراموش شد", fix: "در بزرگ‌کردن از `(x + 0.5) * s - 0.5` استفاده کنید" },
      { error: "در ویندوز فایل ساخته نشد (`CON.png`)", cause: "نام رزروشده", fix: "`ExportNaming.Sanitize` پیشوند `_` می‌گذارد" },
      { error: "OutOfMemory برای مقیاس ۱۶×", cause: "ابعاد پس از مقیاس بزرگ است", fix: "سقف `MaxPixels` پیش از تخصیص چک می‌شود؛ کاربر را از پیام آگاه کنید" },
    ],
    debug: [
      "اگر فایل خراب است، همان بایت‌ها را به `PngDecoder.Decode` بدهید؛ پیام استثنا می‌گوید کدام chunk (CRC، IHDR، IEND) مشکل دارد.",
      "برای مقایسه‌ی فیلترها اندازه‌ی `PngEncoder.Encode(..., new PngOptions(PngFilterMode.None))` را با Adaptive چاپ کنید.",
    ],
  },
  projectManagement: {
    title: "ADR کوتاه: PNG در Core، JPEG در WPF",
    points: [
      "**وضعیت: پذیرفته‌شده.** رمزگذاری قابل‌تست در Core؛ فقط فرمت‌هایی که الگوریتم سنگین دارند به UI سپرده می‌شوند.",
      "**بدهی‌ها:** فشرده‌سازی بهتر (فیلتر heuristic پیشرفته‌تر، زوپفلی)، پروفایل رنگ، WebP/TIFF، خروجی ناهمگام با نوار پیشرفت و لغو (الان `IProgress` هست ولی UI همگام صدا می‌زند)، `.abr`/متادیتای بیشتر.",
      "**ریسک:** قواعد نام‌گذاری و «Scope» طراحی ما هستند و با Photoshop مقایسه نشدند؛ گیرنده‌ی فایل ممکن است انتظار پسوند دیگری (مثل `@2x`) داشته باشد.",
    ],
  },
  exercises: [
    {
      q: "چرا `PngEncoder` برای ردیف اول فیلتر Up را با «ردیف صفر» حساب می‌کند و نه خطا می‌دهد؟",
      hint: "مشخصات PNG برای ردیف نخست چه می‌گوید؟",
      answer: "طبق مشخصات، پیش از اولین ردیف یک ردیف فرضی از صفرها وجود دارد؛ بنابراین Up و Paeth روی ردیف اول با b = c = 0 تعریف‌شده‌اند. کد ما `zero` را برای همین می‌دهد.",
    },
    {
      q: "پس از مقیاس ۰٫۵×، آرت‌بورد ۳×۳ چه اندازه‌ای می‌شود؟ و چرا حداقل ۱ است؟",
      answer: "`round(3 × 0.5) = round(1.5) = 2` (گرد کردن به زوج در .NET، `MathF.Round` پیش‌فرض MidpointRounding.ToEven ⇒ ۲). حداقل ۱ تا هیچ‌وقت تصویر صفرپیکسلی ساخته نشود.",
    },
    {
      q: "یک گزینه‌ی «Export با پسوند @2x» اضافه کنید: چه چیزهایی در `ExportService` باید عوض شود؟",
      answer: "فقط `ExportNaming.Unique` یک پارامتر پسوند-نام (مثلاً `@2x`) بگیرد و `Plan` آن را به نام پایه بچسباند؛ `Render` و رمزگذار دست‌نخورده می‌مانند.",
      answerCode: "// طرح (آزمایش نشده)\npublic static string Unique(string? name, string suffix, string extension, ISet<string> taken) =>\n    Unique((name ?? \"\") + suffix, extension, taken);",
    },
  ],
  resources: [
    { title: "W3C — Portable Network Graphics (PNG) Specification, Third Edition", url: "https://www.w3.org/TR/png-3/", kind: "official", verified: true },
    { title: "Microsoft Learn — JpegBitmapEncoder", url: "https://learn.microsoft.com/en-us/dotnet/api/system.windows.media.imaging.jpegbitmapencoder", kind: "official", verified: true },
    { title: "Microsoft Learn — ZLibStream", url: "https://learn.microsoft.com/en-us/dotnet/api/system.io.compression.zlibstream", kind: "official", verified: false },
    { title: "Adobe — Artboards (Photoshop): Export Artboards to Files", url: "https://helpx.adobe.com/photoshop/using/create-artboards.html", kind: "official", verified: false },
  ],
  dotnetNotes: [],
  dotnetNoNewNote: "قابلیت اختصاصی .NET 10/11 لازم نبود؛ `ZLibStream` از .NET 6 هست و collection expression با spread (C# 12) در `tEXt` استفاده شد.",
};
