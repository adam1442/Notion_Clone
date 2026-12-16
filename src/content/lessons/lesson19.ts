import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson19.code";

const r = String.raw;
/** فایل کامل و کامپایل‌شده‌ی درس (از lesson19.code.ts) با یادداشت اختیاری. */
const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson19: Lesson = {
  id: "19-save-open",
  order: 19,
  title: "ذخیره و بازکردن فایل: قالب `.paintdoc`",
  subtitle:
    "قالب فایل نسخه‌دار (ZIP + `manifest.json` + پیکسل خام premultiplied با SHA-256)، ذخیره‌ی دومرحله‌ای (snapshot روی نخ GL، نوشتن روی نخ پس‌زمینه)، جایگزینی امن فایل با فایل موقت و بررسی پس از نوشتن، بازکردن مقاوم در برابر فایل خراب و خصمانه، مهاجرت نسخه، و پرچم «تغییرات ذخیره‌نشده» بر پایه‌ی بالای پشته‌ی Undo",
  minutes: 150,
  tags: ["save", "open", "file format", "versioning", "migration", "ZIP", "SHA-256", "dirty flag", "undo", "layer tree", "robustness", "fuzz test"],
  problem: {
    story: [
      "تا درس ۱۸ب همه‌چیز در حافظه بود: با بستن برنامه همه‌ی کار از بین می‌رفت. ذخیره و بازکردن ساده به نظر می‌رسد («پیکسل‌ها را بنویس»)، ولی چهار سؤال دارد که اگر جواب نداده شوند، اولین کاربر واقعی کارش را از دست می‌دهد: (۱) **چه چیزی** ذخیره می‌شود (درخت لایه‌ها، ماسک‌ها، مود و شفافیت، براش فعال؟ تاریخچه‌ی Undo چطور؟)، (۲) **اگر وسط نوشتن برق برود** فایل قبلی سالم می‌ماند؟ (۳) **اگر فایل خراب یا ساخته‌ی نسخه‌ی جدیدتر یا حتی خصمانه باشد** برنامه چه می‌کند؟ (۴) برنامه از کجا بداند «تغییر ذخیره‌نشده» دارد، وقتی ذخیره چند ثانیه طول می‌کشد و کاربر هم‌زمان نقاشی می‌کند؟",
      "**بررسی معماری براش (پیش از درس).** با خواندن کد درس ۱۸ب و `HANDOFF.md`: گروه‌های ۱ تا ۱۰ نقشه‌ی راه (شکل نوک تا پریست) با `ParameterSet`، سه نقطه‌ی الحاق و `PresetCodec` پشتیبانی می‌شوند و این درس به هیچ‌کدام دست نمی‌زند؛ پس درس Refactor لازم نشد. اتفاقاً قالب این درس از همان کدک پریست برای ذخیره‌ی براش فعال استفاده می‌کند، پس هر پارامتر براشِ آینده خودکار در فایل سند هم ذخیره می‌شود. موارد ناقص بدون تغییر: «ساخت براش از انتخاب» (درس ۲۱)، Brush Projection، Initial Direction، Stylus Wheel، Texture «کل ضربه»، ویرایشگر منحنی گرافیکی.",
      "**بدهی ثبت‌شده در ۱۸ب:** سند برنامه هنوز `LayerStack` (فهرست تخت) است، ولی ماسک و گروه فقط در `LayerTree` هستند. این درس فایل را **همیشه از درخت** می‌نویسد و یک پل کوچک (`StackMigration`) از پشته‌ی تخت به درخت می‌دهد؛ مهاجرت کامل UI به درخت هنوز انجام نشده.",
      "**هشدار صداقت.** هیچ‌یک از این کد روی ویندوز، WPF یا GPU اجرا نشده است. منطق ذخیره/بازکردن در `Core` با سطح‌های CPU و فایل‌های واقعی روی دیسک لینوکس تست شد (۳۹ تست). `DocumentFileService` (دیالوگ‌ها) فقط کامپایل شد. خواندن پیکسل از GPU (`GpuLayerSurface.ReadPixels`، ترتیب ردیف‌ها) اجرا نشده؛ فقط تبدیل ردیف‌ها با تست روی CPU اثبات شده است.",
    ],
    goals: [
      "قالب `.paintdoc` نسخه‌ی ۱: ZIP با `mimetype`، `manifest.json` و ورودی‌های `layers/NNNN.rgba` و `masks/NNNN.rgba`؛ خروجی بایت‌به‌بایت قطعی.",
      "`DocumentSnapshot` (کپی ثابت سند) + `DocumentWriter` (خالص، روی هر `Stream`) + `DocumentReader` (مقاوم) + `DocumentFile` (دیسک: فایل موقت، بررسی، جایگزینی، پشتیبان).",
      "ایمنی ورودی: سقف اندازه/تعداد/عمق، بودجه‌ی حافظه پیش از هر تخصیص، هش هر ورودی، رد نسخه‌ی جدیدتر، مهاجرت نسخه‌ی قدیمی، حالت `RecoverCorrupt`.",
      "`DirtyTracker` و `DocumentSession`: «تغییر ذخیره‌نشده» بدون پرچم دستی؛ ذخیره‌ی هم‌زمان با نقاشی؛ جلوگیری از دو ذخیره‌ی هم‌زمان.",
      "ذخیره‌ی براش فعال با `PresetCodec` و پل `StackMigration` از `LayerStack`.",
      "۳۹ تست جدید (۳۴۱ ← ۳۸۰)، آزمون جهش با ۴ جهش، یک تصویر قبل/بعد (بازیابی لایه‌ی خراب).",
    ],
  },
  prerequisites: [
    "درس ۱۸ب (`LayerTree`، `LayerTreeEditor`، ماسک)",
    "درس ۱۶ (`PresetJson`، `BrushPreset`) و درس ۳ (`UndoStack`)",
    "درس ۱۷ (`ILayerSurface`؛ ترتیب ردیف CPU و GPU)",
  ],
  solutions: [
    {
      name: "راه‌حل الف: یک فایل JSON با پیکسل‌های base64",
      description: "همه‌چیز (ساختار و پیکسل) در یک متن JSON؛ پیکسل‌ها base64.",
      pros: ["ساده‌ترین کد؛ قابل خواندن با هر ابزار", "هیچ بسته‌ی اضافه‌ای لازم نیست"],
      cons: ["base64 حدود ۳۳٪ بزرگ‌تر می‌کند و فشرده‌سازی ندارد", "برای بوم‌های بزرگ کل متن باید در حافظه ساخته و parse شود", "خواندن یک لایه بدون خواندن همه ممکن نیست"],
    },
    {
      name: "راه‌حل ب: ZIP با manifest.json و ورودی خام هر سطح (انتخابی)",
      description: "`manifest.json` ساختار را می‌گوید؛ هر لایه و ماسک یک ورودی `*.rgba` (premultiplied RGBA8، ردیف ۰ = بالا) با SHA-256 در manifest. ZIP فشرده‌سازی، دسترسی تصادفی و ابزارهای آماده می‌دهد.",
      pros: ["`System.IO.Compression` در خود .NET است؛ بدون بسته‌ی جدید", "ساختار قابل بازرسی با هر unzip؛ جدا بودن metadata و پیکسل", "هر ورودی هش جدا دارد ⇒ خرابی یک لایه تشخیص‌پذیر و قابل جداسازی است", "افزودن ویژگی = افزودن فیلد به JSON، بی‌تغییر در ورودی‌های پیکسل"],
      cons: ["پیکسل خام فایل را از PNG بزرگ‌تر می‌کند (فشرده‌سازی ZIP همه‌چیز را جبران نمی‌کند)؛ سازگاری مستقیم با نرم‌افزار دیگر ندارد (ما `.ora` نمی‌نویسیم)", "برای خواندن باید ZIP را seek کرد (جریان غیرقابل‌seek ممکن نیست)"],
      chosen: true,
    },
    {
      name: "راه‌حل پ: قالب دودویی اختصاصی (مثل PSD)",
      description: "هدر نسخه‌دار، بخش‌های طول‌دار، و فشرده‌سازی دستی. Photoshop هم قالب دودویی با فیلد نسخه دارد؛ ما مشخصات رسمی را نخواندیم (آدرس Adobe با ابزار این محیط ۴۰۳ داد).",
      pros: ["کنترل کامل روی چیدمان و جریان‌خوانی (streaming)", "کوچک‌ترین سربار ممکن"],
      cons: ["باید فشرده‌سازی، تمامیت و نسخه را خودمان بنویسیم و تست کنیم", "اشکال‌زدایی با ابزار عمومی ممکن نیست", "هزینه‌ی نگهداری بسیار بیشتر برای سود نامعلوم"],
    },
    {
      name: "راه‌حل ت: ذخیره‌ی ضربه‌ها و بازپخش",
      description: "فقط نقاط و تنظیمات هر ضربه ذخیره شود؛ هنگام باز کردن دوباره رسم شود.",
      pros: ["فایل بسیار کوچک؛ امکان Undo نامحدود"],
      cons: ["هر پارامتر براش (حتی آینده) باید برای همیشه قطعی و سازگار با عقب بماند؛ تغییر یک فرمول همه‌ی فایل‌های قدیمی را عوض می‌کند", "زمان باز کردن با تعداد ضربه‌ها رشد می‌کند", "پاک‌کن، ماسک، ابزارهای بعدی (Smudge) همه باید بازپخش‌پذیر باشند"],
    },
  ],
  decision:
    "راه‌حل ب. پیکسل‌ها حقیقت‌اند؛ بازپخش ضربه‌ها هر فرمول براش را برای همیشه منجمد می‌کند. ZIP + JSON کمترین کد خودنوشته را دارد و هش هر ورودی اجازه‌ی بازیابی بخشی از فایل را می‌دهد. تاریخچه‌ی Undo ذخیره نمی‌شود (حجم بزرگ و ارجاع فرمان‌ها به اشیای زنده). قالب خام برای خروجی PNG/PSD نیست؛ آن‌ها کار درس Export (۲۵) هستند.",
  design: {
    text: [
      "**تعریف.** *سند* (`PaintDocument`): اندازه‌ی بوم، درخت لایه‌ها، گره‌ی فعال و براش فعال. *Snapshot*: کپی ثابت همه‌ی بایت‌های لازم برای نوشتن. *نقطه‌ی ذخیره* (`SavePoint`): آنچه در لحظه‌ی شروع ذخیره بالای پشته‌ی Undo بود. *تمیز* بودن سند: بالای پشته‌ی Undo همان شیئی است که هنگام آخرین ذخیره بالا بود.",
      "**قرارداد فایل (طراحی ما، نسخه‌ی ۱).** `mimetype` (ورودی اول، بدون فشرده‌سازی، مثل OpenRaster)، `manifest.json`، `layers/0001.rgba`، `masks/0001.rgba`. شماره‌ی ورودی‌ها **ترتیب پیمایش درخت** است، نه Guid؛ پس دو بار ذخیره‌ی یک سند همان نام‌ها را می‌دهد. نام مود **متن** است (`Multiply`)، نه عدد (قرارداد `BlendMode.cs`)، پس جابه‌جا کردن enum فایل‌ها را خراب نمی‌کند. پیکسل: `rgba8-premultiplied`، ردیف ۰ = بالا، اندازه‌ی دقیق `W×H×4`.",
      "**فرمول‌ها و بازه‌ها.** اندازه‌ی خام هر سطح `W·H·4` بایت؛ بودجه‌ی فایل `n·W·H·4 ≤ ۲ GiB` (`n` = تعداد لایه + ماسک) که **پیش از هر تخصیص** از manifest محاسبه می‌شود. `1 ≤ W,H ≤ 16384`، `n ≤ 2000` گره، عمق ≤ ۲۴ (JSON خودش ۶۴ سطح مجاز می‌داند و هر گروه دو سطح می‌خورد)، manifest ≤ ۸ MiB. شفافیت در `[0,1]` است؛ بیرون از بازه با هشدار clamp می‌شود. قاعده‌ی نسخه: فایل `v` و برنامه تا `V` می‌خواند؛ `v > V` رد (پیام «نسخه‌ی جدیدتر»)، `v < V` زنجیره‌ی `IDocumentMigration` یک‌به‌یک بالا می‌برد.",
      "**ترتیب در خط‌لوله.** ذخیره: ۱) نخ مالک سطوح (برای GPU نخ GL): `Capture` — `ReadPixels` هر سطح، تبدیل به ترتیب فایل، کپی؛ و `SavePoint` گرفته می‌شود. ۲) نخ استخر: هش SHA-256 هر ورودی، نوشتن ZIP به فایل موقت هم‌پوشه‌ی مقصد، `Flush(true)`. ۳) بررسی: فایل موقت دوباره خوانده و همه‌ی هش‌ها تطبیق داده می‌شوند. ۴) جایگزینی: `File.Replace` با پشتیبان `.bak` (یا `File.Move` اگر مقصد نیست). ۵) نخ اولیه: `MarkClean(نقطه‌ی مرحله‌ی ۱)`. باز کردن: ZIP ← manifest ← اعتبارسنجی کل ساختار و بودجه ← فقط بعد ساخت سطوح و خواندن پیکسل‌ها با بررسی اندازه و هش ← ساخت درخت با `LayerTree.Insert` ← براش از `PresetJson`.",
      "**اثر متقابل با بقیه.** ماسک‌ها همان `ILayerSurface` هستند (۱۸ب) و همان مسیر لایه را می‌روند. ترتیب ردیف: `CpuLayerSurface` بالا-اول، `GpuLayerSurface` پایین-اول؛ فایل همیشه بالا-اول و `SurfaceRowOrder` پارامتر ذخیره/باز کردن است، نه ویژگی فایل. براش فعال از `PresetCodec` (۱۶) می‌گذرد: هشدارهای کدک در `Warnings` سند می‌آیند و براش خراب فقط هشدار است، نه شکست باز کردن. تاریخچه‌ی Undo ذخیره نمی‌شود؛ پس از باز کردن پشته خالی و سند تمیز است.",
      "**Random و seed.** فرمت هیچ عددی تصادفی ندارد. بایت‌های فایل قطعی‌اند چون زمان همه‌ی ورودی‌ها ثابت (۱۹۸۰/۱/۱، کمینه‌ی مجاز ZIP) و ترتیب ورودی‌ها ثابت است؛ تست `SameDocument_WrittenTwice…` همین را می‌سنجد. تست‌ها داده‌ی تصادفی را با `new Random(seed)` می‌سازند و تست fuzz با seed ثابت `20260101` است؛ هر اجرا همان ۴۰۰ فایل خراب را می‌سازد.",
      "**دو پیاده‌سازی و مقایسه.** (۱) «همه روی نخ UI»: ساده، ولی برنامه هنگام هش و فشرده‌سازی یخ می‌زند و کاربر نمی‌تواند نقاشی کند. (۲) **انتخابی**: snapshot روی نخ مالک + نوشتن روی نخ استخر؛ هزینه: یک کپی از همه‌ی پیکسل‌ها در حافظه (برای بوم ۴K با ۲۰ لایه حدود `3840·2160·4·20 ≈ ۶۶۰ MB` — محاسبه‌ی دستی، اندازه‌گیری نشده). برای خواندن پیکسل GPU: `glReadPixels` هم‌گام (کار ما، اجرا نشده) در برابر PBO ناهم‌گام (تمرین؛ **رفتارش با مستندات تأیید نشد**). دلیل انتخاب: UI روان‌ماندن مهم‌تر از یک کپی حافظه است و snapshot مسابقه‌ی داده با نقاشی را حذف می‌کند.",
      "**ایمنی (فایل ورودی از بیرون است).** فایل می‌تواند خراب، جدیدتر یا خصمانه باشد. قاعده‌ی کلاس خواننده: فقط `DocumentFormatException` با پیام قابل‌خواندن؛ هیچ `OutOfMemoryException` و `InvalidDataException` بیرون نمی‌آید. طول اعلام‌شده‌ی ورودی ZIP را باور نمی‌کنیم (`ZipArchiveEntry.Length` از فهرست مرکزی می‌آید): اندازه را با `W·H·4` مقایسه و هنگام خواندن یک بایت اضافه را رد می‌کنیم. هیچ چیز روی دیسک extract نمی‌شود، پس مسئله‌ی «zip slip» (نام ورودی با `..`) وجود ندارد: نام‌ها فقط کلید دیکشنری‌اند. OWASP هم ZIP را برای آپلود پرخطر می‌داند و zip bomb را نام می‌برد؛ ما سقف‌ها را از قبل می‌گذاریم.",
      "**جایگزینی امن (نه «اتمی تضمین‌شده»).** مستندات `File.Replace` فقط می‌گویند محتوا را جایگزین و پشتیبان می‌سازد، و `ReplaceFile` ویندوز می‌گوید فایل جایگزین نام و هویت فایل اصلی را می‌گیرد؛ **عبارت «اتمیک» در صفحه‌های خوانده‌شده نبود** و رفتار هنگام قطع برق روی هر سیستم‌فایل را ننوشتیم. تضمینی که ما ادعا می‌کنیم از ترتیب کار می‌آید: فایل مقصد فقط پس از آماده و تأییدشدن فایل کامل کنارش دست می‌خورد؛ شکست، لغو یا استثنا در هر مرحله‌ی قبل، فایل قبلی را دست‌نخورده می‌گذارد (تست‌شده).",
      "**افزودن ویژگی جدید بدون بازنویسی.** (الف) پارامتر براش: هیچ؛ `PresetCodec` خودکار ذخیره می‌کند. (ب) ویژگی گره (مثلاً برچسب رنگ): یک عضو در `NodeSnapshot`، یک کلید در `DocumentWriter` و یک `Opt(obj, key, پیش‌فرض)` در `ManifestParser`. چون فیلدهای ناشناخته نادیده و فیلدهای اختیاری پیش‌فرض می‌گیرند، فایل‌های قدیمی و جدید هر دو باز می‌شوند و **نسخه بالا نمی‌رود**. فقط وقتی معنی یک فیلد موجود عوض شود نسخه بالا می‌رود و یک `IDocumentMigration` نوشته می‌شود.",
      "**کارایی.** `CompressionLevel.Fastest` برای پیکسل‌ها (ورودی‌ها نوشتن را تقسیم نمی‌کنند؛ `Optimal` فقط برای manifest). هش SHA-256 و فشرده‌سازی هر دو خطی در حجم‌اند؛ **زمانی اندازه‌گیری نشد**. `LayerTree.Insert` هنگام ساخت `O(n²)` است (`Contains`)؛ سقف ۲۰۰۰ گره آن را ایمن نگه می‌دارد. خواندن در نخ UI و هم‌گام است چون سطوح GPU باید در نخ GL ساخته شوند؛ بازکردن ناهم‌گام تمرین است.",
    ],
    diagram: r`
 PaintDocument (size, tree, activeNode, brush)
      | Capture(order)           [owner thread: GL / UI]        SavePoint = undo.Top
      v
 DocumentSnapshot (copies, top-first)  ---------------------------+
      | Task.Run                [pool thread]                      |
      v                                                            |
 DocumentWriter: SHA-256 + ZIP --> .name.guid.tmp --Flush(true)    |  user keeps painting
      |                               |                            |  (undo.Top changes)
      |                         Validate(tmp)  (read back + hashes)|
      |                               v                            |
      |                  File.Replace(tmp, path, path.bak)         |
      v                                                            v
 [await returns on owner thread]  MarkClean(SavePoint from step 1)  => still dirty if Top moved

 file.paintdoc (ZIP)                          Dirty  <=>  undo.Top != top at last save
   mimetype        stored, first
   manifest.json   format, version, canvas, pixels{format,rowOrder}, activeNode, brush{preset}, nodes[...]
   layers/0001.rgba   W*H*4 bytes, row 0 = TOP, premultiplied      (hash in manifest)
   masks/0001.rgba    same
`,
    diagramCaption: "جریان ذخیره (سه مرحله و دو نخ)، چیدمان فایل و تعریف «تغییر ذخیره‌نشده». نقطه‌ی ذخیره پیش از بخش کند گرفته می‌شود.",
  },
  steps: [
    {
      title: "گام ۱ — قرارداد فایل، مدل سند و ترتیب ردیف",
      body: [
        "`DocumentFormat` هم قالب را مستند می‌کند و هم همه‌ی سقف‌ها را در یک جا دارد. `FixedTime` زمان ثابت ورودی‌هاست تا خروجی قطعی شود (کمینه‌ی تاریخ ZIP: ۱۹۸۰/۱/۱؛ مستندات `ZipArchiveEntry.LastWriteTime`). `DocumentFormatException` تنها نوع خطای «فایل بد» است و `CorruptEntryException` زیرکلاس آن برای خرابی یک ورودی پیکسلی.",
        "`PaintDocument` عمداً کوچک است: بدون تاریخچه، بدون نما (zoom/pan) و بدون ضربه‌ها. `PixelRows.FlipVertical` ردیف‌ها را وارونه می‌کند و وارونِ خودش است؛ ذخیره و باز کردن هر دو با همان تابع به ترتیب فایل می‌روند.",
      ],
      files: [
        f("src/PaintApp.Core/Documents/DocumentFormat.cs", "جدید"),
        f("src/PaintApp.Core/Documents/PaintDocument.cs", "جدید"),
        f("src/PaintApp.Core/Documents/PixelRows.cs", "جدید"),
      ],
    },
    {
      title: "گام ۲ — Snapshot و Writer",
      body: [
        "`DocumentSnapshot.Capture` یک پیمایش بازگشتی با شمارنده‌ی گره و عمق است و برای هر سطح `ReadPixels` می‌کند؛ نتیجه کپی است (تست `Snapshot_IsACopy…`). گره‌ی فعالی که در درخت نیست ذخیره نمی‌شود.",
        "`DocumentWriter.Write` روی هر `Stream` کار می‌کند (فایل، `MemoryStream` در تست). ابتدا manifest را با هش‌ها می‌سازد، سپس `mimetype` (بدون فشرده‌سازی)، `manifest.json` و پیکسل‌ها را می‌نویسد. لغو (`CancellationToken`) بین ورودی‌ها بررسی می‌شود و پیشرفت گزارش می‌شود.",
      ],
      files: [f("src/PaintApp.Core/Documents/DocumentSnapshot.cs", "جدید"), f("src/PaintApp.Core/Documents/DocumentWriter.cs", "جدید")],
    },
    {
      title: "گام ۳ — خواندن مقاوم",
      body: [
        "خواندن دو لایه است. `ManifestParser` فقط JSON را به درختی از اشیای ساده تبدیل و اعتبارسنجی می‌کند، بدون تخصیص پیکسل: فیلد لازمِ ناموجود یا با نوع غلط ⇒ خطا؛ فیلد ناشناخته ⇒ نادیده؛ مود ناشناخته یا شفافیت خارج از بازه ⇒ هشدار و مقدار امن. بعد `DocumentReader` بودجه را می‌سنجد و تنها آن‌گاه سطح می‌سازد.",
        "هر ورودی پیکسلی چهار بررسی می‌شود: وجود، `Length == W·H·4`، خواندن دقیق (و رد بایت اضافه)، و SHA-256. با `RecoverCorrupt` لایه‌ی خراب **خالی** و ماسک خراب **کاملاً نمایان** می‌شود (هرگز کار کاربر را پنهان نمی‌کنیم) و هشدار می‌آید. تصویر زیر خروجی همین کد است.",
      ],
      files: [f("src/PaintApp.Core/Documents/ManifestParser.cs", "جدید"), f("src/PaintApp.Core/Documents/DocumentReader.cs", "جدید")],
      figures: [
        {
          src: "figures/l19-roundtrip.png",
          alt: "سه تصویر: سند اصلی با دیسک قرمز و نوار آبی، همان سند پس از ذخیره و بازکردن (یکسان)، و سند با لایه‌ی دیسک خراب که دیسک ندارد",
          caption: "چپ: سند در حافظه. وسط: پس از نوشتن و خواندن (کد خودش تساوی بایتی را بررسی می‌کند). راست: یک بایت لایه‌ی دیسک تغییر کرده و با `RecoverCorrupt` باز شده؛ لایه‌ی دیسک خالی است و بقیه سالم. خروجی مرجع CPU.",
        },
      ],
      callouts: [
        { kind: "info", title: "چرا شکست زودهنگام؟", text: "همه‌ی اعتبارسنجی ساختار و بودجه پیش از اولین `factory.Create` انجام می‌شود (تست‌های `HugeCanvas…` و `PixelBudget…` با کارخانه‌ای که هنگام تخصیص شکست می‌دهد)." },
      ],
    },
    {
      title: "گام ۴ — دیسک: فایل موقت، بررسی، جایگزینی",
      body: [
        "`DocumentFile.Save` ابتدا در همان پوشه‌ی مقصد یک فایل موقت یکتا (`.نام.guid.tmp`) می‌سازد (هم‌پوشه تا جابه‌جایی بین دیسک‌ها نباشد)، می‌نویسد، `Flush(flushToDisk: true)` می‌زند، با `Validate` دوباره می‌خواند، و تنها بعد `File.Replace(temp, path, path + \".bak\")` یا `File.Move`. در `catch` فایل موقت پاک و استثنا دوباره پرتاب می‌شود.",
        "بررسی پس از نوشتن خطای **نویسنده** را می‌گیرد (ورودی ناقص، هش اشتباه)؛ این ادعا که دیسک واقعاً بایت‌ها را نگه داشته نیست، چون خواندن ممکن است از کش سیستم‌عامل باشد.",
      ],
      files: [f("src/PaintApp.Core/Documents/DocumentFile.cs", "جدید")],
      callouts: [
        { kind: "unverified", title: "اتمیک بودن جایگزینی تأیید نشد", text: "صفحه‌های Microsoft Learn برای `File.Replace` و `ReplaceFile` خوانده شد؛ هیچ‌کدام عبارت «atomic» یا رفتار هنگام قطع برق را نداشت. فقط «ترتیب امن» را ادعا می‌کنیم. روی لینوکس/macOS رفتار `File.Replace` را بررسی نکردیم." },
        { kind: "warn", title: "پوشه‌ی فقط‌خواندنی و فضای پر", text: "این‌ها استثنا (`IOException`/`UnauthorizedAccessException`) می‌دهند و فایل قبلی سالم می‌ماند؛ `DocumentFileService` پیام را نشان می‌دهد. پر شدن دیسک را شبیه‌سازی نکردیم." },
      ],
    },
    {
      title: "گام ۵ — «تغییر ذخیره‌نشده»، نشست سند و پل از LayerStack",
      body: [
        "`UndoStack` دو عضو می‌گیرد: `Top` (آخرین فرمان) و `Clear()`. `DirtyTracker` تمیز بودن را «بالای پشته همان شیء ذخیره‌شده است» تعریف می‌کند؛ پس Undo تا نقطه‌ی ذخیره دوباره تمیز است و Redo از آن، کثیف. چون پشته فقط **قدیمی‌ترین** فرمان‌ها را حذف می‌کند، `Top` پایدار است.",
        "`SavePoint` پیش از بخش کند گرفته می‌شود و `MarkClean` همان را می‌گیرد؛ پس ویرایشِ حین ذخیره، سند را کثیف نگه می‌دارد (تست `Dirty_EditMadeWhileSaving…`). `DocumentSession.SaveAsync` سه مرحله را به‌ترتیب انجام می‌دهد و ذخیره‌ی هم‌زمان دوم را با `InvalidOperationException` رد می‌کند. `StackMigration` پشته‌ی تخت را به درخت می‌برد.",
      ],
      files: [
        f("src/PaintApp.Core/History/UndoStack.cs", "تغییر: `Top` و `Clear()`؛ بقیه مثل درس ۳"),
        f("src/PaintApp.Core/Documents/DirtyTracker.cs", "جدید"),
        f("src/PaintApp.Core/Documents/DocumentSession.cs", "جدید"),
        f("src/PaintApp.Core/Documents/StackMigration.cs", "جدید"),
      ],
    },
    {
      title: "گام ۶ — لایه‌ی WPF (اجرا نشده)",
      body: [
        "`DocumentFileService` تنها جایی است که از دیالوگ و MessageBox خبر دارد: Save/Save As، «ذخیره می‌کنید؟» پیش از New/Open/بستن، و Open با پیام خطای خوانا. بقیه‌ی تصمیم‌ها در `Core` و تست‌شده‌اند. سیم‌کشی دستی `MainWindow` در `commands/19-wiring.txt` آمده؛ `MainWindow` هنوز به `DocumentSession` وصل نیست.",
      ],
      files: [f("src/PaintApp.Wpf/DocumentFileService.cs", "جدید"), f("commands/19-wiring.txt", "راهنمای سیم‌کشی دستی (اجرا نشده)")],
      callouts: [
        { kind: "unverified", title: "اجرا نشده", text: "`SaveFileDialog`/`OpenFileDialog`/`MessageBox`، ترتیب ردیف `BottomFirst` برای `GpuLayerSurface`، و ساخت سطح GPU درون `Read` روی نخ UI فقط کامپایل شده‌اند. API رسمی: `Microsoft.Win32.SaveFileDialog` در Microsoft Learn." },
      ],
    },
    {
      title: "گام ۷ — تست، آزمون جهش، تصویر",
      body: [
        "۳۹ تست: رفت‌وبرگشت همه‌ی فیلدها و پیکسل‌ها، تصویر ترکیب‌شده‌ی یکسان، بایت‌های قطعی، snapshot کپی است، ترتیب ردیف پایین-اول، براش فعال، نسخه‌ی جدیدتر، فیلد ناشناخته، مود ناشناخته (سه حالت)، مهاجرت، بوم/بودجه/تعداد/عمق، شناسه‌ی تکراری و نوع غلط، ورودی بدون ZIP، اندازه‌ی غلط، هش خراب (سخت‌گیرانه و بازیابی)، **fuzz** (۴۰۰ فایل با ۱ تا ۳ بایت دستکاری‌شده؛ فقط `DocumentFormatException` مجاز است)، ذخیره‌ی دیسکی، پشتیبان، لغو، پوشه‌ی ناموجود، شش تست dirty، سه تست نشست، پل پشته.",
        "**آزمون جهش (انجام شد).** چهار جهش دستی روی فایل‌های درس و بازگرداندن آن‌ها: حذف بررسی هش ⇒ ۱ تست شکست؛ `MarkClean` با وضعیت پس از ذخیره ⇒ ۱؛ dirty بر پایه‌ی تعداد فرمان به‌جای هویت ⇒ ۲؛ نوشتن مستقیم روی مقصد به‌جای فایل موقت ⇒ ۵. پس از بازگردانی ۳۹ از ۳۹ سبز. جهش‌های بیشتر انجام نشد.",
        "یک اشکال خود تست‌ها آشکار شد و رفع شد: `Guid` گره‌ها در هر `MakeSample()` تازه است، پس مقایسه‌ی دو فایل از دو نمونه همیشه ناهمسان بود؛ تست ترتیب ردیف باید یک سند را در دو ترتیب ذخیره کند.",
      ],
      files: [f("tests/PaintApp.Core.Tests/DocumentFileTests.cs", "جدید"), f("tools/PaintApp.Preview/Figures19.cs", "جدید: تصویر این درس")],
    },
  ],
  changes: [
    "جدید در Core (`PaintApp.Core.Documents`): `DocumentFormat`، `DocumentFormatException`، `CorruptEntryException`، `SaveOptions`، `LoadOptions`، `IDocumentMigration`، `PaintDocument`، `SurfaceRowOrder`، `PixelRows`، `DocumentSnapshot`، `DocumentWriter`، `ManifestParser`، `DocumentReader`، `DocumentFile`، `SavePoint`، `DirtyTracker`، `DocumentSession`، `StackMigration`. تغییر: `UndoStack` (`Top`، `Clear()`).",
    "جدید در Wpf: `DocumentFileService` (اجرا نشده). `LayerStack`، `LayerEditor`، `LayerPanel` بدون تغییر.",
    "هیچ پارامتر براش، `ParameterSet`، `PresetCodec` یا شیدری تغییر نکرد؛ براش فعال با همان کدک ذخیره می‌شود.",
    "تست‌ها: ۳۴۱ → ۳۸۰ (۳۹ جدید). تصویر جدید `l19-roundtrip`.",
  ],
  testing: {
    manual: [
      "(پس از سیم‌کشی، روی ویندوز) چند لایه و یک گروه با ماسک بسازید، Ctrl+S، برنامه را ببندید و باز کنید: درخت، مود، شفافیت و ماسک باید یکسان باشد. **انجام نشده.**",
      "هنگام ذخیره‌ی یک سند بزرگ با قلم بکشید؛ UI نباید یخ بزند و پس از پایان ذخیره عنوان باید هنوز «تغییرکرده» باشد. **انجام نشده.**",
      "یک بایت وسط یک `.paintdoc` را با ویرایشگر هگز عوض کنید؛ باید پیام خوانا بگیرید و سند فعلی دست‌نخورده بماند. (منطقش در تست است؛ UI اجرا نشده.)",
      "روی GPU: یک ضربه بکشید، ذخیره و باز کنید؛ تصویر نباید وارونه شود (این دقیقاً همان فرض `BottomFirst` است که اجرا نشده).",
    ],
    automated: ["`dotnet test`: ۳۸۰ تست، همه موفق (۳۹ تازه). نتیجه‌ی ماشینی در `verification.json`.", "تست fuzz و داده‌ی تصادفی با seed ثابت قطعی‌اند."],
    commonErrors: [
      { error: "`DocumentFormatException: ... newer version`", cause: "فایل را نسخه‌ی جدیدتر برنامه ساخته است.", fix: "برنامه را به‌روز کنید؛ به‌عمد فایل را «بهترین حدس» باز نمی‌کنیم تا ذخیره‌ی بعدی داده را خراب نکند." },
      { error: "تصویر پس از باز کردن وارونه است", cause: "`SurfaceRowOrder` اشتباه (GPU پایین-اول، CPU بالا-اول).", fix: "برای `GpuLayerSurfaceFactory` همان `BottomFirst` را هم در ذخیره و هم در باز کردن بدهید؛ تست `BottomFirstSurface_…`." },
      { error: "پس از ذخیره‌ی موفق، عنوان هنوز «تغییرکرده» است", cause: "کاربر حین ذخیره ویرایش کرده، یا تغییری بدون فرمان Undo انجام شده.", fix: "رفتار اول درست است. برای دوم یا فرمان بسازید یا `Dirty.MarkDirty()` را صدا بزنید." },
      { error: "`InvalidOperationException: A save is already running`", cause: "دو ذخیره‌ی هم‌زمان (مثلاً دو بار Ctrl+S).", fix: "دکمه/میان‌بر را تا پایان `IsSaving` غیرفعال کنید." },
      { error: "پوشه پر از فایل `.tmp`", cause: "فرایند هنگام نوشتن کشته شد (حذف فایل موقت در `catch` اجرا نشد).", fix: "نام با نقطه شروع می‌شود و یکتاست؛ پاک‌سازی هنگام شروع برنامه تمرین است." },
    ],
    debug: [
      "فایل `.paintdoc` را با هر unzip باز کنید: `manifest.json` خوانا است و می‌توانید هش و نام ورودی‌ها را دستی بررسی کنید.",
      "برای مقایسه‌ی دو سند در تست از `AssertSameChildren` استفاده کنید؛ شناسه‌ی گره‌ها (Guid) هم ذخیره می‌شوند.",
      "اگر بازگردانی لایه‌ی خراب لازم است، با `LoadOptions(RecoverCorrupt: true)` باز کنید و `Warnings` را به کاربر نشان دهید.",
    ],
  },
  projectManagement: {
    title: "ADR کوتاه: چرا قالب ZIP+JSON خام، و چرا نسخه فقط با تغییر معنا بالا می‌رود",
    points: [
      "قالب فایل **API عمومی** ماست: هر تصمیمش برای همیشه باید خوانده شود. پس نسخه از روز اول و تست مهاجرت پیش از نیاز نوشته شد.",
      "فیلد جدید اختیاری = بدون بالا بردن نسخه؛ تغییر معنای فیلد = نسخه‌ی تازه + `IDocumentMigration` + تست فایل قدیمی. یک «فایل طلایی» نسخه‌ی ۱ باید در مخزن نگه داشته شود (**هنوز نداریم**؛ تمرین).",
      "هر عدد حد (۱۶۳۸۴، ۲۰۰۰، ۲۴، ۸ MiB، ۲ GiB) تصمیم طراحی ماست نه استاندارد؛ در `DocumentFormat` متمرکز است تا بازبینی‌شدنی باشد.",
      "تاریخچه‌ی Undo عمداً ذخیره نمی‌شود؛ اگر روزی بخواهیم، فرمان‌ها باید به شناسه (نه شیء زنده) اشاره کنند.",
    ],
    example: {
      path: "commands/19-git.sh",
      lang: "bash",
      snippetOnly: true,
      code: r`
git checkout -b lesson-19-save-open
git add src/PaintApp.Core/Documents src/PaintApp.Core/History/UndoStack.cs src/PaintApp.Wpf/DocumentFileService.cs tests tools
git commit -m "feat(document): .paintdoc v1 (zip+manifest), safe save, hardened load, dirty tracking"
`,
    },
  },
  exercises: [
    {
      q: "یک ویژگی گره‌ی `ColorTag` (رشته‌ی اختیاری) اضافه کنید که فایل‌های قدیمی را نشکند و نسخه بالا نرود. چه چیزهایی باید عوض شوند؟",
      hint: "نویسنده، پارسر، و مقدار پیش‌فرض.",
      answer: "یک `ColorTag` در `NodeSnapshot`، نوشتن کلید فقط وقتی غیرتهی است در `DocumentWriter`، و در `ManifestParser` با `Opt<string?>(obj, \"colorTag\", null)` خواندن. فایل قدیمی کلید ندارد ⇒ پیش‌فرض؛ برنامه‌ی قدیمی کلید را نادیده می‌گیرد. **آزمایش نشده** (تست جدید باید رفت‌وبرگشت و فایل بدون کلید را بسنجد).",
      answerCode: r`
// DocumentWriter (داخل Nodes، پس از ["blendMode"]):
if (n.ColorTag is { } tag) obj["colorTag"] = tag;

// ManifestParser (هنگام ساخت ParsedNode):
ColorTag = Opt<string?>(obj, "colorTag", null),
`,
    },
    {
      q: "طراحی بازیابی خودکار (autosave) را بنویسید: کجا، هر چند وقت، چطور با ذخیره‌ی عادی تداخل نکند و پس از کرش چگونه پیشنهاد شود؟",
      answer: "فایل جدا کنار سند (`.نام.autosave.paintdoc`) با همان `DocumentFile.Save` و `KeepBackup:false`، با تایمر که فقط اگر `Dirty.IsDirty` و `!IsSaving` باشد snapshot می‌گیرد؛ با ذخیره‌ی موفق عادی حذف می‌شود؛ هنگام شروع، وجود آن یعنی کرش و پیشنهاد بازیابی. پیاده‌سازی و تست نشده؛ تعامل با `MarkClean` باید جدا باشد (autosave نباید سند را «تمیز» کند).",
    },
    {
      q: "فایل را با یک `Thumbnails/thumbnail.png` گسترش دهید (مثل OpenRaster) تا مدیر فایل پیش‌نمایش نشان دهد. چه چیز از ما کم است؟",
      answer: "یک رمزگذار PNG در Core (ابزار تصویر یک `PngWriter` ساده دارد که می‌توان ارتقایش داد) و ترکیب تصویر کل با `TreeCompositor.ToRgba` روی نسخه‌ی کوچک‌شده. ورودی اختیاری است ⇒ نسخه بالا نمی‌رود. آزمایش نشده.",
    },
    {
      q: "بازکردن را طوری تغییر دهید که رمزگشایی روی نخ پس‌زمینه و ساخت سطح GPU روی نخ GL باشد.",
      hint: "دو مرحله‌ی `ParsedManifest` و بایت‌های هش‌شده را مثل Snapshot جدا کنید.",
      answer: "مرحله‌ی ۱ (استخر): خواندن manifest و همه‌ی `byte[]` ها با هش. مرحله‌ی ۲ (نخ GL): `factory.Create` و `WritePixels`. ساختار فعلی `LoadSurface` از قبل این دو کار را پشت سر هم انجام می‌دهد؛ باید `ReadBlob` را از آن جدا کرد. حافظه‌ی اوج دو برابر می‌شود. آزمایش نشده.",
    },
  ],
  resources: [
    { title: "Microsoft Learn — File.Replace (جایگزینی محتوا + پشتیبان؛ عبارت «atomic» در صفحه نبود)", url: "https://learn.microsoft.com/en-us/dotnet/api/system.io.file.replace", kind: "official", verified: true },
    { title: "Microsoft Learn — ReplaceFileW (Win32؛ فایل جایگزین نام و هویت فایل اصلی را می‌گیرد)", url: "https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-replacefilew", kind: "official", verified: true },
    { title: "Microsoft Learn — ZipArchive (حالت‌های Read/Create/Update)", url: "https://learn.microsoft.com/en-us/dotnet/api/system.io.compression.ziparchive", kind: "official", verified: true },
    { title: "Microsoft Learn — ZipArchiveEntry.LastWriteTime (کمینه‌ی ۱۹۸۰/۱/۱، دقت دو ثانیه)", url: "https://learn.microsoft.com/en-us/dotnet/api/system.io.compression.ziparchiveentry.lastwritetime", kind: "official", verified: true },
    { title: "Microsoft Learn — ZipArchiveEntry.Length (اندازه‌ی فشرده‌نشده‌ی اعلام‌شده)", url: "https://learn.microsoft.com/en-us/dotnet/api/system.io.compression.ziparchiveentry.length", kind: "official", verified: true },
    { title: "Microsoft Learn — SHA256.HashData", url: "https://learn.microsoft.com/en-us/dotnet/api/system.security.cryptography.sha256.hashdata", kind: "official", verified: true },
    { title: "Microsoft Learn — FileStream.Flush(bool flushToDisk)", url: "https://learn.microsoft.com/en-us/dotnet/api/system.io.filestream.flush", kind: "official", verified: true },
    { title: "Microsoft Learn — JSON DOM با JsonNode (System.Text.Json)", url: "https://learn.microsoft.com/en-us/dotnet/standard/serialization/system-text-json/use-dom", kind: "official", verified: true },
    { title: "Microsoft Learn — SaveFileDialog (WPF)", url: "https://learn.microsoft.com/en-us/dotnet/api/microsoft.win32.savefiledialog", kind: "official", verified: true },
    { title: "OpenRaster — File Layout Specification (ZIP با mimetype بدون فشرده‌سازی، stack.xml، data/، Thumbnails/)", url: "https://www.openraster.org/baseline/file-layout-spec.html", kind: "official", verified: true },
    { title: "OWASP — File Upload Cheat Sheet (ZIP bomb و خطر ZIP)", url: "https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html", kind: "community", verified: true },
    { title: "Microsoft Learn — What's new in .NET 10 libraries (APIهای ناهم‌گام ZIP؛ استفاده نشد)", url: "https://learn.microsoft.com/en-us/dotnet/core/whats-new/dotnet-10/libraries", kind: "official", verified: true },
    { title: "Adobe — Photoshop File Formats Specification (در این محیط ۴۰۳ داد؛ خوانده نشد)", url: "https://www.adobe.com/devnet-apps/photoshop/fileformatashtml/", kind: "official", verified: false },
  ],
  dotnetNotes: [],
  dotnetNoNewNote:
    "قابلیت جدید .NET 10/11 استفاده نشد. از APIهای قدیمی‌تر استفاده شد: `Convert.ToHexStringLower` (.NET 9)، `Stream.ReadExactly` (.NET 7)، collection expressions (C# 12)، primary constructor (C# 12). APIهای ناهم‌گام ZIP در .NET 10 وجود دارند (صفحه‌ی بالا) ولی `Task.Run` روی کد هم‌گام ساده‌تر و تست‌پذیرتر بود.",
};
