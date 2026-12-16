import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson36c.code";

const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson36c: Lesson = {
  id: "36c-paintdoc-v3",
  order: 36.2,
  title: "`.paintdoc` نسخه‌ی ۳: ذخیره‌ی پراکنده‌ی لایه‌ها و ماسک‌ها (فقط کاشی‌های ناخالی)",
  subtitle:
    "بدهی ۱۵۳ از درس ۳۵ تا امروز باز بود: ذخیره‌ی سند هنوز کل هر لایه را می‌خواند و می‌نوشت. این درس قالب `.paintdoc` را به نسخه‌ی ۳ می‌برد: هر سطح فقط کاشی‌های ۲۵۶×۲۵۶ ناخالی‌اش را ذخیره می‌کند، خواندن همه‌ی اعداد فایل را پیش از تخصیص حافظه می‌سنجد، نسخه‌ی ۲ با یک مهاجرت باز می‌شود، و برنامه (File ▸ Document file info…، نوار وضعیت، Self-check) نتیجه را روی ویندوز نشان می‌دهد.",
  minutes: 90,
  tags: ["file format", "sparse save", "migration", "SHA-256", "validation", "mutation test", "WPF", "core-tested"],
  problem: {
    story: [
      "**وضعیت:** پس از درس ۳۵ لایه‌ها در حافظه کاشی‌ای‌اند، ولی `DocumentSnapshot.Capture` هنوز هر سطح را کامل `ReadPixels` می‌کند و `DocumentWriter` کل آن را Deflate می‌کند. برای بوم ۸۱۹۲² یک لایه با پنج لکه‌ی کوچک، مجبور است ۲۵۶ مگابایت صفر را فشرده کند و هنگام باز کردن دوباره ۲۵۶ مگابایت صفر را رمزگشایی کند (اعداد اندازه‌گیری‌شده در راه‌حل الف و کادر گام ۵).",
      "**چرا درس ۳۷ (آرت‌بورد آزاد) نیست:** درس ۳۷ برنامه‌ریزی‌شده می‌خواهد آرت‌بورد را بیرون از بوم بگذارد. اما سند هنوز `CanvasSize` ثابت دارد (بدهی ۱۶۳)؛ آرت‌بورد بیرون از بوم بدون بوم رشدکننده معنا ندارد. آنچه درس ۳۷ از نظر فایل لازم دارد (نسخه‌ی ۳ و کاشی‌های ناخالی) همین درس است. پس این درس **۳۶پ** نام گرفت و ۳۷ همان‌طور که بود در نقشه می‌ماند، نوشته‌نشده.",
      "**دامنه:** فقط نحوه‌ی ذخیره‌ی پیکسل‌ها. درخت لایه‌ها، آرت‌بوردها (مستطیل‌ها و پس‌زمینه)، براش جاری و `.paintsheet` (درس ۳۶ب) همان‌اند. فرمت **طراحی ما** است؛ به `.psd`/`.psb` ربطی ندارد و چیزی از رفتار داخلی Photoshop ادعا نشده.",
    ],
    goals: [
      "هر سطح (لایه یا ماسک) فقط کاشی‌های ۲۵۶×۲۵۶ که حتی یک بایت غیرصفر دارند را بنویسد؛ کاشی‌های لبه بُریده باشند.",
      "همه‌ی اعداد فایل (فهرست کاشی‌ها، اندازه‌ی کاشی، طول هر entry) پیش از تخصیص حافظه با بوم سنجیده شوند.",
      "فایل نسخه‌ی ۲ (و ۱) بدون هشدار و با پیکسل‌های یکسان باز شود؛ نسخه‌ی ۴ با پیام روشن رد شود.",
      "نتیجه‌ی خروجی بین سطح تخت، سطح کاشی‌ای با هر اندازه‌ی کاشی و سطح پایین‌به‌بالا (GPU) بایت‌به‌بایت یکسان باشد.",
      "برنامه‌ی ویندوز نتیجه را نشان دهد تا شما بتوانید با چشم بررسی کنید: نوار وضعیت پس از Save، منوی File ▸ Document file info…، بررسی یازدهم Self-check و مورد ۳۶پ در چک‌لیست.",
    ],
  },
  prerequisites: [
    "درس ۱۹ (`.paintdoc`، manifest، مهاجرت)",
    "درس ۲۲ (آرت‌بورد در manifest)",
    "درس ۳۵ (`TiledSurface`، `AllocatedTileRects`)",
    "درس ۳۵ب (`SelfCheck`، `ManualChecklist`)",
    "درس ۳۶ب (الگوی «کاشی‌های ناخالی + اعتبارسنجی» در `.paintsheet`)",
  ],
  solutions: [
    {
      name: "راه‌حل الف: همان entry تخت، فقط فشرده‌سازی بهتر",
      description: "هر سطح یک entry `.rgba` کامل بماند؛ فقط سطح فشرده‌سازی بالا برود.",
      pros: ["هیچ تغییری در قالب و در خواننده", "فایل‌های قدیمی و جدید یکسان"],
      cons: [
        "هزینه‌ی خواندن و نوشتن و تخصیص هنوز ∝ مساحت بوم است، نه ∝ رنگ‌شده (اندازه‌گیری: ۸۱۹۲² تخت ← نوشتن ۶۹۴ میلی‌ثانیه، خواندن ۴۵۵؛ پراکنده ← ۳۱ و ۲۰)",
        "Deflate صفرها را فشرده می‌کند ولی نه رایگان: فایل تخت ۳٫۴ مگابایت در برابر ۰٫۸۹ مگابایت پراکنده",
        "سقف `MaxTotalPixelBytes` و `MaxSide` را نمی‌توان با آن بالا برد",
      ],
    },
    {
      name: "راه‌حل ب: هر کاشی یک entry جدا در zip",
      description: "`tiles/0001/3_5.rgba` برای هر کاشی؛ بدون فهرست در manifest.",
      pros: ["خواندن تصادفی یک کاشی بدون رمزگشایی بقیه", "ابزار zip عمومی می‌تواند ببیند"],
      cons: [
        "برای ۴۰۹۶ کاشی ۴۰۹۶ ورودی در فهرست مرکزی zip و ۴۰۹۶ هش جدا؛ سربار در فایل‌های پرنقاشی",
        "اعتبارسنجی «کاشی تکراری/بیرون از بوم» باید از روی نام entry انجام شود؛ نام فایل ورودی نامطمئن است",
        "مرتب‌سازی و قطعی‌بودن بایت‌ها وابسته به ترتیب entryها",
      ],
    },
    {
      name: "راه‌حل ج: یک entry `.tiles` برای هر سطح + فهرست کاشی‌ها در manifest (انتخاب‌شده)",
      description: "کاشی‌های ناخالی پشت‌سرهم در یک entry؛ manifest `[tx, ty]` هر کاشی، `tileSize` و `encoding` را می‌گوید؛ یک SHA-256 برای کل entry.",
      pros: [
        "فهرست و داده جدا: همه‌ی اعداد پیش از رمزگشایی سنجیده می‌شوند",
        "طول دقیق entry از فهرست و اندازه‌ی بوم محاسبه می‌شود (`ExpectedBytes`)",
        "یک هش و یک entry برای هر سطح؛ سربار zip مثل قبل",
        "نسخه‌ی ۲ بی‌تغییر خوانده می‌شود: «raw» همان entry تخت است",
      ],
      cons: [
        "دسترسی تصادفی به یک کاشی ممکن نیست (کل entry رمزگشایی می‌شود)",
        "manifest با تعداد کاشی‌ها بزرگ می‌شود (۴۰۹۶ کاشی ≈ ۴۰ کیلوبایت JSON؛ سقف `MaxManifestBytes` هشت مگابایت است)",
        "فرمت اختصاصی دیگری که باید نگه داشته شود",
      ],
      chosen: true,
    },
  ],
  decision:
    "ج. الف مشکل را نمی‌بندد (هزینه همچنان ∝ مساحت)، و ب فهرست را به نام فایل‌های ورودی می‌سپارد. در ج هر عدد فایل در یک جا (manifest) است و پیش از تخصیص حافظه با بوم سنجیده می‌شود. هزینه‌اش: دسترسی تصادفی به کاشی نداریم؛ برای بازکردن بخشی از یک سند عظیم باید درس بعدی (آرت‌بورد/نمای کاشی‌ای) راه دیگری بیابد.",
  design: {
    text: [
      "**قاعده‌ی «ناخالی» (طراحی ما):** کاشی‌ای که همه‌ی بایت‌هایش ۰ است ذخیره نمی‌شود. سطح تازه هم صفر است، پس نبودن کاشی و صفر بودنش یکی است؛ قاعده برای ماسک هم درست است (ماسک «همه پنهان» صفر است و ذخیره نمی‌شود؛ ماسک «همه آشکار» همه ۲۵۵ است و کاملاً ذخیره می‌شود). تعریف «ناخالی» از محتوا می‌آید، نه از «کاشی تخصیص‌یافته»: کاشی پاک‌شده هنوز ممکن است حافظه داشته باشد ولی ذخیره نمی‌شود (تست).",
      "**شبکه‌ی فایل ثابت ۲۵۶ است، نه شبکه‌ی حافظه (۱۲۸):** اگر فایل به اندازه‌ی کاشی حافظه وابسته باشد، تغییر یک ثابت در برنامه فایل‌ها را می‌شکند. تست با کاشی حافظه‌ی ۶۴، ۵۱۲ و ۱۰۲۴ نشان می‌دهد خروجی یکی است. جهش M3 (نادیده‌گرفتن کاشی‌ای که از چند کاشی فایل می‌گذرد) در اجرای اول زنده ماند چون ۱۲۸ مقسوم‌علیه ۲۵۶ است؛ تست ۵۱۲/۱۰۲۴ آن را کشت.",
      "**کاشی‌های لبه بُریده‌اند:** بوم ۶۰۰×۴۵۰ شبکه‌ی ۳×۲ دارد؛ ستون آخر ۸۸ پیکسل و سطر آخر ۱۹۴ پیکسل است، پس کاشی `(2,1)` دقیقاً ۸۸×۱۹۴×۴ بایت دارد. هیچ بایتی بیرون بوم ذخیره نمی‌شود و طول entry از `Σ عرض×ارتفاع×۴` به‌دست می‌آید.",
      "**ترتیب سنجش در خواندن:** ZIP ← manifest (اندازه‌ی ≤ ۸ مگابایت) ← مهاجرت نسخه ← `encoding` (اجباری) ← `tileSize == 256` ← تعداد کاشی‌ها ≤ ستون×سطر ← هر جفت `[tx, ty]` عدد صحیح، داخل شبکه، بدون تکرار ← طول دقیق entry (`entry.Length == ExpectedBytes`) ← رمزگشایی با `ReadExactly` ← SHA-256 ← نوشتن کاشی‌ها. نخستین چیزی که حافظه‌ی بزرگ می‌گیرد (ساخت سطح و بافر داده) پس از همه‌ی سنجش‌های ارزان است.",
      "**مهاجرت ۲→۳ (`TilesMigration`):** فایل نسخه‌ی ۲ فقط entry تخت دارد ولی نمی‌گوید «raw» است. مهاجرت `\"encoding\": \"raw\"` را به هر ارجاع پیکسل (لایه و ماسک، در همه‌ی عمق‌ها) که ندارد می‌افزاید و به ارجاعی که دارد دست نمی‌زند (اجرای دوباره بی‌اثر). در نسخه‌ی ۳ نبودن `encoding` **خطا** است: یک قاعده برای همه‌ی فایل‌ها. (در نسخه‌ی اول این درس نبودن `encoding` را «raw» می‌گرفتیم؛ آن‌وقت جهش «مهاجرت هیچ‌کاری نمی‌کند» زنده می‌ماند چون مهاجرت بی‌اثر بود. سخت‌گیری آن را واقعاً لازم کرد.)",
      "**دو روش اجرا (CPU / GPU):** (۱) CPU، انتخاب‌شده: سطح بالا‌به‌پایین کاشی به کاشی خوانده می‌شود، و برای `TiledSurface` فقط کاشی‌های فایل که با کاشی تخصیص‌یافته‌ی حافظه هم‌پوشان‌اند (۱۶۳۸۴² با یک لکه ← ۱ کاشی). (۲) GPU: سطح پایین‌به‌بالاست (`SurfaceRowOrder.BottomFirst`)؛ کاشی‌بندی از بالا با کاشی‌بندی از پایین یکی نیست وقتی ارتفاع مضرب ۲۵۶ نباشد، پس کل سطح یک‌جا خوانده، وارونه و سپس برش داده می‌شود. این درست است ولی کل سطح را می‌خواند؛ خواندن کاشی‌به‌کاشی از GPU (PBO) به درس ۳۸ می‌رود و **اجرا نشده** است.",
      "**اثر بر پارامترهای براش و بقیه‌ی انجین:** هیچ. پیکسل‌ها همان بایت‌های premultiplied‌اند؛ seed و تنظیمات براش (پریست) مثل پیش در manifest‌اند. آرت‌بوردها، ماسک‌ها، Pass Through و ترتیب لایه‌ها دست‌نخورده‌اند و در تست رفت‌وبرگشت با ماسک و گروه می‌آیند.",
      "**محدودیت شناخته‌شده:** `CheckBudget` هنوز «لایه‌ها × مساحت × ۴» را با سقف ۲ گیگابایت می‌سنجد، چون سطح مقصد ممکن است تخت باشد. پس سند ۱۶۳۸۴² با سه لایه، حتی اگر تقریباً خالی باشد، با گزینه‌های پیش‌فرض رد می‌شود (تا `LoadOptions.MaxTotalPixelBytes` بالا برود). بودجه‌ی «برحسب سطح مقصد» انجام نشد.",
    ],
    diagram: `  Save:  PaintDocument ─► DocumentSnapshot.Capture(order, Sparse)
                              │  برای هر سطح: SparsePixels.Capture
                              │     TiledSurface: فقط کاشی‌های فایل هم‌پوشان با کاشی حافظه
                              │     سطح تخت: همه‌ی سلول‌های شبکه‌ی ۲۵۶ را بخوان، صفرها را دور بریز
                              │     GPU (پایین‌به‌بالا): کل سطح ← وارونه ← برش
                              ▼
           DocumentWriter ─► manifest: pixels = { encoding:"tiles", tileSize:256, tiles:[[tx,ty]...], entry, sha256 }
                          └► layers/0001.tiles = کاشی‌ها پشت‌سرهم (لبه‌ها بُریده)
  Open:  manifest ─► [نسخه ≤ ۳؟ مهاجرت ۱→۲→۳] ─► encoding؟ tileSize؟ شمار؟ جفت‌ها؟ تکرار؟
                  ─► طول entry == Σ کاشی‌ها؟ ─► ReadExactly ─► SHA-256 ─► SparsePixels.Unpack
                  ─► surface.WritePixels(کاشی) برای هر کاشی (فقط همین‌ها حافظه می‌گیرند)`,
    diagramCaption: "هیچ عددی از فایل پیش از سنجش با بوم به حافظه نمی‌رسد؛ و کاشی نبودن یعنی «صفر»، که همان محتوای یک سطح تازه است.",
  },
  steps: [
    {
      title: "گام ۱: `SparsePixels`، `PixelStorage` و گرفتن پراکنده در `DocumentSnapshot`",
      body: [
        "`SparsePixels` فهرست کاشی‌های ناخالی یک سطح است و چهار کار می‌کند: `Capture` (از سطح زنده)، `FromDense`/`ToDense` (از/به تصویر کامل بالا‌به‌پایین)، `Pack`/`Unpack` (بایت‌های entry `.tiles`) و `ExpectedBytes` (طول درست entry). سازنده‌ی عمومی خودش هم کاشی بیرون از سطح، تکراری یا با طول غلط را رد می‌کند.",
        "`DocumentSnapshot.Capture` یک پارامتر پیش‌فرض‌دار `PixelStorage storage = Dense` گرفت؛ رفتار قدیمی دست‌نخورده می‌ماند و فقط درخواست صریح (برنامه از راه `DocumentSession`) پراکنده می‌گیرد. `NodeSnapshot` و `MaskSnapshot` ستون‌های اختیاری `SparsePixels` گرفتند.",
        "**کد آزمایش‌شده (لینوکس).**",
      ],
      files: [
        f("src/PaintApp.Core/Documents/SparsePixels.cs", "فایل جدید."),
        f("src/PaintApp.Core/Documents/DocumentSnapshot.cs", "تغییر: `storage`، `MaskSnapshot.Sparse`، `NodeSnapshot.SparsePixels`."),
      ],
    },
    {
      title: "گام ۲: نوشتن: `encoding`، `.tiles` و نسخه‌ی ۳",
      body: [
        "`DocumentWriter` برای هر سطح یا `{encoding:\"raw\", entry:\"…rgba\"}` یا `{encoding:\"tiles\", tileSize:256, tiles:[[tx,ty],…], entry:\"…tiles\"}` می‌نویسد؛ هر دو با SHA-256 بایت‌های ذخیره‌شده. `DocumentFormat.Version` از ۲ به ۳ رفت؛ نسخه‌ی ۳ حتی برای ذخیره‌ی «تخت» هم `encoding` دارد.",
        "نسخه‌ی قدیمی برنامه فایل ۳ را «newer» می‌خواند و رد می‌کند (به‌جای اینکه entry `.tiles` را تصویر کامل فرض کند).",
      ],
      files: [
        f("src/PaintApp.Core/Documents/DocumentWriter.cs", "تغییر: `Blob(dense, sparse)`."),
        f("src/PaintApp.Core/Documents/DocumentFormat.cs", "تغییر: `Version = 3`."),
      ],
    },
    {
      title: "گام ۳: خواندن: سنجش پیش از حافظه، `TilesMigration` و نوشتن کاشی‌به‌کاشی",
      body: [
        "`ManifestParser.ReadBlob` همه‌ی اعداد کاشی را (با اندازه‌ی بوم که پیش از گره‌ها تجزیه شده) می‌سنجد و `BlobRef` حالا `TileCells` هم دارد. `DocumentReader.ExpectedBytes` طول درست entry را برای «raw» و «tiles» می‌دهد؛ `Validate` هم از همان استفاده می‌کند. برای سطح بالا‌به‌پایین هر کاشی جداگانه `WritePixels` می‌شود (یک `TiledSurface` فقط همین‌ها را تخصیص می‌دهد)؛ برای سطح پایین‌به‌بالا کل تصویر وارونه می‌شود.",
        "`TilesMigration` (نسخه‌ی ۲ → ۳) عمومی است تا تست مستقیم بتواند آن را اجرا کند؛ در `BuiltInMigrations` کنار `AddArtboardsMigration` ثبت شده تا فایل نسخه‌ی ۱ دو مهاجرت پشت‌سرهم را بگذراند.",
      ],
      files: [
        f("src/PaintApp.Core/Documents/ManifestParser.cs", "تغییر: `TileCells`، `ReadBlob`، `encoding` اجباری."),
        f("src/PaintApp.Core/Documents/DocumentReader.cs", "تغییر: `ExpectedBytes`، `WriteTiles`؛ `Open` اکنون `internal`."),
        f("src/PaintApp.Core/Documents/TilesMigration.cs", "فایل جدید."),
      ],
    },
    {
      title: "گام ۴: بازرس فایل، پیش‌فرض برنامه و اتصال به پنجره‌ی WPF",
      body: [
        "`DocumentInspector` فقط manifest را می‌خواند و می‌گوید: نسخه، بوم، چند سطح (raw/tiles)، چند کاشی، بایت‌های ذخیره‌شده در برابر تخت. `DocumentSession.SaveAsync` یک پارامتر آخر `storage = Sparse` گرفت؛ یعنی **ذخیره‌ی پنجره از این درس به بعد پراکنده است** بی‌آنکه خود پنجره عوض شود.",
        "در پنجره: پس از هر Save نوار وضعیت `Saved.` و یک خط توصیف فایل را نشان می‌دهد؛ منوی File ▸ Document file info… هر فایل `.paintdoc` را می‌گشاید و همان خط را در `MessageBox` می‌نویسد. SelfCheck بررسی یازدهم `paintdoc-v3` را می‌گیرد (۲ کاشی، کوچک‌تر از تخت، دو فایل با پیکسل یکسان) و چک‌لیست مورد ۳۶پ.",
        "**آزمایش نشده:** `OpenFileDialog`، `MessageBox` و منوی تازه روی ویندوز اجرا نشدند؛ ساخت کامل (Wpf با XAML) با `-warnaserror` موفق است.",
      ],
      files: [
        f("src/PaintApp.Core/Documents/DocumentInspector.cs", "فایل جدید."),
        f("src/PaintApp.Core/Documents/DocumentSession.cs", "تغییر: `storage = Sparse`."),
        f("src/PaintApp.Core/Diagnostics/SelfCheck.cs", "تغییر: بررسی `paintdoc-v3`."),
        f("src/PaintApp.Core/Diagnostics/ManualChecklist.cs", "تغییر: مورد ۳۶پ."),
        f("src/PaintApp.Wpf/MainWindow.Files.cs", "تغییر: `SavedSummary` و `OnDocumentInfo`."),
        f("src/PaintApp.Wpf/MainWindow.xaml", "تغییر: آیتم منوی Document file info…"),
      ],
      callouts: [
        {
          kind: "unverified",
          title: "آزمایش نشده",
          text: "منو، دیالوگ و متن نوار وضعیت روی ویندوز دیده نشدند. مسیر پنجره از `GpuLayerSurface` (پایین‌به‌بالا) استفاده نمی‌کند ولی اگر روزی کند، `Capture` کل سطح را می‌خواند و وارونه می‌کند؛ درستی این شاخه با سطح جعلی در تست دیده شد، با GPU واقعی نه.",
        },
      ],
    },
    {
      title: "گام ۵: تست‌ها (۵۵ تست تازه؛ تجمعی ۱۰۷۴) و جهش‌ها",
      body: [
        "`SparseDocumentTests` شامل: فقط کاشی‌های ناخالی و به ترتیب سطر؛ کاشی لبه (۸۸×۱۹۴) و پیکسل گوشه؛ کاشی پاک‌شده ذخیره نمی‌شود؛ سطح تخت و کاشی‌ای با اندازه‌ی کاشی‌های ۶۴/۱۲۸/۵۱۲/۱۰۲۴ همان کاشی‌ها را می‌دهند؛ سطح پایین‌به‌بالا؛ ۱۶۳۸۴² با یک لکه ← ۱ کاشی؛ رفت‌وبرگشت روی هر دو نوع سطح با ماسک و گروه؛ پراکنده در برابر تخت یکسان؛ `save → load → save` بایت‌به‌بایت یکسان؛ بوم ۸۱۹۲² خالی ← فایل زیر ۸۰۰۰ بایت و بارگذاری با یک کاشی حافظه؛ ورودی خصمانه (تکراری، بیرون بوم، بیش از شبکه، جفت بد، `tileSize` دیگر، `encoding` ناشناخته یا نبود آن، entry کوتاه، یک بایت خراب)؛ `RecoverCorrupt` فقط لایه‌ی خراب را عوض می‌کند؛ مهاجرت ۱ و ۲؛ پیش‌فرض نشست پراکنده؛ بازرس؛ و ۱۲ سند تصادفی با seed (هر دو نوع سطح، هر دو نوع ذخیره، بوم‌های ۱×۱ تا ۷۰۰×۶۰۰).",
        "دو تست قدیمی که شماره‌ی نسخه را به‌صورت عدد در خود داشتند (`FileVersionIsTwo…` و `ANewerFile…` در `ArtboardTests`) عمداً به‌روز شدند؛ دومی حالا `DocumentFormat.Version + 1` را می‌خواند تا دفعه‌ی بعد نشکند.",
        "**جهش‌ها (۹ از ۹ نهایتاً گرفته شد؛ یکی پس از افزودن تست):** M1 ذخیره‌ی کاشی خالی ← ۶ شکست · M2 بُریده‌نشدن لبه ← ۴۸ · **M3 کاشی حافظه که از چند کاشی فایل می‌گذرد ← در اجرای اول ۰ شکست؛ تست `ATiledSurface_WithAnotherTileSize…` نوشته شد و اکنون ۲ شکست** · M4 پذیرفتن کاشی تکراری ← ۱ · M5 وارونه‌نشدن هنگام بارگذاری پایین‌به‌بالا ← ۱ · M6 مهاجرت بی‌اثر ← ۳ · M7 نبود سنجش بازه‌ی کاشی ← ۳ · M8 طول entry بدون در نظر گرفتن لبه ← ۲۵ · M9 پیش‌فرض نشست تخت ← ۳.",
      ],
      callouts: [
        {
          kind: "info",
          title: "اندازه‌گیری (یک اجرا، لینوکس Debian 12، ۲ هسته، .NET 11.0.1، Debug؛ نه ویندوز)",
          text: "یک لایه‌ی `TiledSurface` با پنج لکه‌ی ۲۰۰×۲۰۰ نویز تصادفی (≈ ۸۰۰ کیلوبایت داده‌ی فشرده‌نشدنی). ۲۰۴۸²: پراکنده ۸۹۷٬۱۲۴ بایت و خواندن ۳۱ms، تخت ۱٬۰۱۴٬۹۴۴ بایت و ۳۷ms. ۴۰۹۶²: پراکنده ۸۸۹٬۰۰۴ بایت، نوشتن ۲۷ms، خواندن ۲۱ms؛ تخت ۱٬۵۰۱٬۶۲۹ بایت، نوشتن ۱۲۱ms، خواندن ۲۳۴ms. ۸۱۹۲²: پراکنده ۸۹۳٬۵۱۱ بایت، نوشتن ۳۱ms، خواندن ۲۰ms؛ تخت ۳٬۴۴۷٬۰۴۵ بایت، نوشتن ۶۹۴ms، خواندن ۴۵۵ms. **یافته‌ی غیرمنتظره:** مرحله‌ی «گرفتن» (`Capture`) در حالت تخت هم ۲ تا ۴ms بود (سطح کاشی‌ای صفحه‌های صفر را تنبل می‌دهد)، پس سود اصلی در Deflate و رمزگشایی است نه در `ReadPixels`. اجرای اول ۲۰۴۸² پراکنده ۲۳ms گرفتن داشت (احتمالاً JIT سرد). فقط یک اجرا؛ بدون تکرار و بدون اندازه‌گیری حافظه‌ی اوج؛ ارقام ویندوز و Release معلوم نیست.",
        },
      ],
      files: [
        f("tests/PaintApp.Core.Tests/SparseDocumentTests.cs", "فایل جدید."),
        f("tests/PaintApp.Core.Tests/ArtboardTests.cs", "تغییر: دو تست شماره‌ی نسخه."),
      ],
    },
  ],
  changes: [
    "`PaintApp.Core.Documents`: `SparsePixels`، `PixelStorage`، `PixelTile`، `TilesMigration`، `DocumentInspector`، `DocumentFileInfo`.",
    "`.paintdoc` نسخه‌ی ۳: `encoding` اجباری؛ «raw» (entry `.rgba`) یا «tiles» (entry `.tiles`، `tileSize` ۲۵۶، فهرست کاشی‌ها). فایل ۱ و ۲ با مهاجرت باز می‌شوند.",
    "`DocumentSnapshot.Capture(…, storage)`؛ `DocumentSession.SaveAsync(…, storage = Sparse)` ← ذخیره‌ی برنامه پراکنده شد.",
    "پنجره (آزمایش‌نشده روی ویندوز): خط توصیف پس از Save، File ▸ Document file info…، SelfCheck `paintdoc-v3` (یازده بررسی)، چک‌لیست ۳۶پ.",
    "انجین براش، `.paintsheet`، آرت‌بورد، لایه و ماسک تغییر نکردند. تجمعی: ۱۰۷۴ تست (۱۰۱۹ + ۵۵). هیچ درسی حذف نشد.",
  ],
  testing: {
    manual: [
      "(ویندوز، انجام‌نشده) Help ▸ Self-check…: **یازده** خط PASS؛ خط `paintdoc-v3` دو کاشی و اندازه‌ی دو فایل را می‌گوید.",
      "(ویندوز، انجام‌نشده) سند ۸۰۰۰×۸۰۰۰ بسازید، دو ضربه‌ی کوچک دور از هم بکشید، Ctrl+S؛ نوار وضعیت باید `file v3`، چند کاشی و اندازه‌ی چند کیلوبایتی را بگوید.",
      "(ویندوز، انجام‌نشده) File ▸ Document file info… و همان فایل؛ سپس برنامه را ببندید و File ▸ Open…؛ دو ضربه عیناً برگردند.",
      "(ویندوز، انجام‌نشده) فایلی که قبلاً با درس‌های ۱۹ تا ۳۶ ذخیره کرده‌اید را باز کنید: بدون هشدار باز شود و اگر دوباره Save کنید، Document file info `v3` نشان دهد.",
    ],
    automated: ["`SparseDocumentTests` (۵۵ حالت با Theoryها) و بررسی `paintdoc-v3` در `SelfCheckTests`. تجمعی ۱۰۷۴ سبز."],
    commonErrors: [
      { error: "«This file was saved by a newer version»", cause: "فایل نسخه‌ی ۳ را با برنامه‌ای قدیمی‌تر از این درس باز کرده‌اید", fix: "برنامه را به‌روز کنید؛ فایل عمداً حدس زده نمی‌شود." },
      { error: "«The document would need … MiB of pixels»", cause: "بودجه‌ی خواندن هنوز بر مساحت تخت است (محدودیت شناخته‌شده)", fix: "`LoadOptions.MaxTotalPixelBytes` را بالا ببرید؛ برنامه‌ی ویندوز هنوز این گزینه را به کاربر نمی‌دهد." },
      { error: "«… bytes, expected …»", cause: "طول entry با فهرست کاشی‌ها نمی‌خواند (فایل بریده یا دست‌کاری‌شده)", fix: "از پشتیبان بخوانید؛ با `RecoverCorrupt` فقط همان لایه خالی می‌شود." },
    ],
    debug: [
      "`DocumentInspector.Inspect(path).Describe()` را بعد از هر Save ببینید؛ `StoredTiles` باید با مساحت رنگ‌شده بالا برود، نه با مساحت بوم.",
      "اگر فایل انتظار می‌رود کوچک باشد ولی بزرگ است: لایه یا ماسکی همه‌ی بایت‌هایش غیرصفر است (مثلاً ماسک «همه آشکار» همه ۲۵۵ است)؛ `TiledSurfaces` و `StoredTiles` را بشمارید.",
    ],
  },
  projectManagement: {
    title: "تغییر نسخه‌ی فرمت: مهاجرت، سخت‌گیری و تست‌های عددی",
    points: [
      "هر تغییر فرمتی که معنای قدیمی را عوض کند نسخه‌ی تازه می‌خواهد؛ افزودن فیلد اختیاری نه. اینجا معنای «pixels» عوض شد (entry دیگر همیشه تصویر کامل نیست)، پس نسخه ۳ شد تا برنامه‌ی قدیمی بی‌صدا غلط نخواند.",
      "مهاجرتی که خواننده بدون آن هم کار می‌کند، آزموده نمی‌شود. جهش M6 این را نشان می‌داد؛ با «`encoding` اجباری» مهاجرت واقعاً لازم شد.",
      "جهش زنده‌ماننده (M3) یعنی فرضی پنهان در تست‌ها: «اندازه‌ی کاشی حافظه مقسوم‌علیه ۲۵۶ است». تست باید آن فرض را بشکند، نه فقط روی مقدار پیش‌فرض بنشیند.",
      "عدد نسخه را در تست‌ها به‌صورت `DocumentFormat.Version + 1` بنویسید، نه ۳ خام.",
    ],
  },
  exercises: [
    {
      q: "چرا شبکه‌ی فایل ۲۵۶ ثابت است و از `TiledSurface.TileSize` نمی‌آید؟",
      answer:
        "اگر فایل به ثابت حافظه وابسته باشد، تغییر آن ثابت (مثلاً برای سرعت) همه‌ی فایل‌های ذخیره‌شده را عوض می‌کند و برنامه‌ی قدیمی دیگر نمی‌تواند آن‌ها را بخواند. با شبکه‌ی ثابت فایل مستقل از انتخاب‌های حافظه است؛ تست با کاشی حافظه‌ی ۶۴/۵۱۲/۱۰۲۴ همین را می‌سنجد.",
    },
    {
      q: "ماسک «همه آشکار» در فایل پراکنده چقدر جا می‌گیرد و چرا این خطا نیست؟",
      answer:
        "همه‌ی کاشی‌هایش ۲۵۵اند، پس همه ذخیره می‌شوند و فایل برای آن ماسک تقریباً به اندازه‌ی نسخه‌ی تخت می‌شود (Deflate مقدار ثابت را خوب فشرده می‌کند ولی entry داده‌ی کامل را دارد). خطا نیست چون قاعده «صفر ذخیره نمی‌شود» است، نه «مقدار پیش‌فرض ذخیره نمی‌شود». ماسک می‌تواند بعداً با فیلد «fill» در manifest بهینه شود؛ این درس انجامش نداد.",
    },
    {
      q: "پشتیبانی از `tileSize: 128` را چگونه اضافه می‌کنید بدون شکستن فایل‌های موجود؟",
      hint: "شرط `tileSize != 256` در `ReadBlob` و ثابت `SparsePixels.TileSize` را ببینید.",
      answer:
        "ثابت را به پارامتر تبدیل کنید (`TileRect(tx, ty, w, h, tileSize)`، `Columns`، `Rows`)، `ReadBlob` مقدار `tileSize` را از مجموعه‌ی مجاز (۱۲۸ و ۲۵۶، توان دو) بپذیرد، و `BlobRef` آن را نگه دارد. نسخه‌ی فرمت لازم نیست چون فیلد از قبل در فایل است؛ ولی برنامه‌ی ۳ قدیمی آن را رد می‌کند، پس بهتر است نسخه ۴ شود. این کد در درس نیست و آزمایش نشده است.",
    },
  ],
  resources: [
    { title: "Microsoft Learn — ZipArchive", url: "https://learn.microsoft.com/en-us/dotnet/api/system.io.compression.ziparchive", kind: "official", verified: true },
    { title: "Microsoft Learn — MemoryExtensions.IndexOfAnyExcept", url: "https://learn.microsoft.com/en-us/dotnet/api/system.memoryextensions.indexofanyexcept", kind: "official", verified: true },
    { title: "Microsoft Learn — JsonArray (System.Text.Json.Nodes)", url: "https://learn.microsoft.com/en-us/dotnet/api/system.text.json.nodes.jsonarray", kind: "official", verified: true },
    { title: "Microsoft Learn — SHA256.HashData", url: "https://learn.microsoft.com/en-us/dotnet/api/system.security.cryptography.sha256.hashdata", kind: "official", verified: true },
    { title: "Microsoft Learn — Stream.ReadExactly", url: "https://learn.microsoft.com/en-us/dotnet/api/system.io.stream.readexactly", kind: "official", verified: true },
    { title: "Microsoft Learn — SortedSet<T>", url: "https://learn.microsoft.com/en-us/dotnet/api/system.collections.generic.sortedset-1", kind: "official", verified: true },
    { title: "Microsoft Learn — OpenFileDialog (Microsoft.Win32)", url: "https://learn.microsoft.com/en-us/dotnet/api/microsoft.win32.openfiledialog", kind: "official", verified: true },
    { title: "Open Raster — File Layout Specification (مقایسه: zip + stack.xml)", url: "https://www.openraster.org/baseline/file-layout-spec.html", kind: "community", verified: true },
    { title: "Adobe — Supported file formats in Photoshop (فقط برای مقایسه؛ با ابزار باز نشد: HTTP 403، هیچ ادعایی از آن نشده)", url: "https://helpx.adobe.com/photoshop/using/file-formats.html", kind: "official", verified: false },
  ],
  dotnetNotes: [],
  dotnetNoNewNote:
    "قابلیت تازه‌ی .NET 10/11 لازم نبود. از `MemoryExtensions.IndexOfAnyExcept` (.NET 8)، `Stream.ReadExactly` (.NET 7)، عبارت‌های مجموعه (C# 12) و سازنده‌ی اصلی (C# 12) استفاده شد؛ صفحه‌های `IndexOfAnyExcept`، `ReadExactly`، `ZipArchive`، `JsonArray`، `SHA256.HashData` و `OpenFileDialog` در این نوبت با HTTP 200 باز شدند.",
};
