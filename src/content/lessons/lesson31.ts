import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson31.code";

const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson31: Lesson = {
  id: "31-tiled-raster",
  order: 31,
  title: "بوم ۴۰۹۶×۴۰۹۶ و براش ۵۰۰: بافر ضربه‌ی کاشی‌ای، پایان ضربه فقط روی ناحیه‌ی کثیف",
  subtitle:
    "اندازه‌گیری درس ۲۶ نشان داد هزینه‌ی بوم بزرگ از «اندازه‌ی بوم» می‌آید نه «اندازه‌ی ضربه». این درس سه جای گران را عوض می‌کند: بافر ضربه (۲۰ بایت برای هر پیکسل بوم)، `ToPremultiplied` کل بوم و جدول جمعی Wet Edges؛ بدون تغییر حتی یک پیکسل خروجی.",
  minutes: 180,
  tags: ["performance", "tiles", "sparse", "golden master", "memory", "dirty rect", "4096", "CpuStrokeRaster", "core-tested"],
  problem: {
    story: [
      "`CpuStrokeRaster` سه آرایه‌ی هم‌اندازه‌ی بوم داشت: آلفا (۴ بایت)، رنگ premultiplied (۱۲) و سقف شفافیت (۴) = ۲۰ بایت برای هر پیکسل. روی ۴۰۹۶×۴۰۹۶ فقط ساختن آن **۳۳۵٫۵ مگابایت** است. پایان ضربه هم `ToPremultiplied` کل بوم (۲۶۸ مگابایت `Vector4[]`)، یک `AlphaPlane` کل بوم و برای Wet Edges یک جدول جمعی `double[]` هم‌اندازه‌ی بوم می‌ساخت (بدهی ۱۱۷ در HANDOFF).",
      "**اندازه‌گیری (همین ماشین: لینوکس، ۲ هسته، CPU، حالت Debug، تک‌اجرا؛ نه ویندوز):** ضربه‌ی ۹ نقطه‌ای با براش ۵۰۰ روی ۴۰۹۶×۴۰۹۶، بدون Wet Edges. **قبل:** `Begin` ≈ ۱۱۱ms، هشت `Extend` ≈ ۱۳۱۴ms، `End` ≈ ۵۸۱ms، **۸۲۳ مگابایت** تخصیص. **بعد:** `Begin` ≈ ۶۳ms، `Extend` ≈ ۱۲۹۴ms، `End` ≈ ۳۷۷–۴۰۰ms، **۲۵۵ مگابایت**. با Wet Edges بعد از تغییر: ۲۹۴ مگابایت. (نسخه‌ی قدیمی با Wet Edges در یک اجرای پشت‌سرهم روی این ماشین ۲ گیگابایتی نتیجه‌ای نداد؛ علتش بررسی نشد و ادعایی درباره‌اش نمی‌شود.)",
      "**صادقانه:** زمان `Extend` تقریباً تغییر نکرد (≈ ۱۶۰ms برای هر گام ۲۵۰ پیکسلی). یعنی گلوگاه بعدی **سایه‌زنی خود dab** است (۲۵۰٬۰۰۰ پیکسل × چند ده نانوثانیه) و باید موازی شود (درس ۳۲) و پیش‌نمایش بدون تخصیص شود (ArrayPool؛ بدهی). این درس حافظه و پایان ضربه را درست می‌کند، نه سرعت dab را.",
    ],
    goals: [
      "حافظه و زمان ∝ مساحت ضربه، نه بوم.",
      "خروجی **بیت‌به‌بیت** همان قبلی (تست golden master با هش‌هایی که پیش از تغییر از نسخه‌ی قدیمی گرفته شد).",
      "آماده شدن برای موازی‌سازی: هر پیکسل فقط به یک کاشی تعلق دارد.",
      "فیلترهای آلفا بدون بازنویسی: `Margin` اختیاری؛ فیلتر قدیمی همچنان درست (کندتر) کار کند.",
    ],
  },
  prerequisites: ["درس ۲۶ (اندازه‌گیری، `TileSnapshot`، استخر raster)", "درس ۱۲ و ۱۵پ (سقف شفافیت، `IStrokeAlphaFilter`، Wet Edges)", "درس ۱۷ (`LayerPainter.Commit`)"],
  solutions: [
    {
      name: "راه‌حل الف: کاشی‌های تنبل (sparse) با استخر، و پایان ضربه روی مستطیل کثیف + حاشیه",
      description: "سه آرایه در کاشی‌های ۶۴×۶۴ که با اولین dab ساخته و با `Clear` به استخر برمی‌گردند. `ToPremultiplied(opacity, rect)` فیلترها را روی `rect` بزرگ‌شده به اندازه‌ی `Margin` اجرا می‌کند.",
      pros: ["حافظه ∝ مساحت ضربه", "API عمومی قدیمی دست‌نخورده", "پایه‌ی موازی‌سازی و بوم بی‌نهایت (درس‌های بعد)"],
      cons: ["یک سطح نشانی‌دهی اضافه (تقسیم و باقی‌مانده) در هر خواندن", "کد ورود/خروج کاشی باید با تست مرزی پوشش داده شود"],
      chosen: true,
    },
    {
      name: "راه‌حل ب: همان آرایه‌های کامل، ولی با `GC`/`ArrayPool` و پاک‌کردن فقط ناحیه‌ی کثیف",
      description: "آرایه‌ی ۳۳۵ مگابایتی یک بار ساخته و نگه داشته شود.",
      pros: ["تغییر کم"],
      cons: ["۳۳۵ مگابایت حافظه‌ی دائمی برای هر لایه/سند", "اولین ضربه هنوز گران", "برای بوم ۱۶K×۱۶K غیرممکن"],
    },
  ],
  decision: "الف. هزینه باید از اندازه‌ی کار بیاید، نه اندازه‌ی بوم. ب فقط ثابت نگه‌داشتن هزینه‌ی دائمی است و در بوم بزرگ‌تر از ۸K شکست می‌خورد.",
  design: {
    text: [
      "**اندازه‌ی کاشی = ۶۴.** `64×64×(4+12+4) = ۸۱٬۹۲۰` بایت: زیر آستانه‌ی ۸۵٬۰۰۰ بایتیِ Large Object Heap؛ پس ساخت/رهاسازی کاشی‌ها GC نسل‌۲ نمی‌سازد. (۱۲۸ ← ۳۲۷ KB ← LOH؛ پس رد شد.) اندازه را سازنده می‌گیرد و تست با ۱، ۷، ۱۶، ۳۷، ۶۴، ۱۲۸ و ۴۰۹۶ همان هش را می‌دهد.",
      "**ترتیب اعمال.** برای هر `Draw`: (۱) مجموعه‌ی کاشی‌های لمس‌شده از مستطیل هر dab (۲) ساخت کاشی‌های ناموجود (تک‌نخی) (۳) هر کاشی تمام dab‌های همپوشان را **به ترتیب فهرست** اعمال می‌کند. چون هر پیکسل فقط در یک کاشی است و dab‌ها را به همان ترتیب می‌بیند، نتیجه با نسخه‌ی تخت یکی است و به **ترتیب کاشی‌ها** بستگی ندارد.",
      "**کاشی ناموجود = بدون رنگ:** آلفا ۰، سقف ۱−. خواندن هرگز کاشی نمی‌سازد.",
      "**پایان ضربه.** فیلتر آلفا می‌تواند به همسایه‌ها نگاه کند. `IStrokeAlphaFilter.Margin` (عضو پیش‌فرض رابط، مقدار پیش‌فرض ۱−: «نمی‌دانم، کل صفحه را بده») شعاع آن است. نتیجه‌ی فیلتر روی `rect.Inflate(Margin)` در داخل `rect` با نتیجه‌ی کل صفحه **یکی** است، چون هر پیکسل داخل `rect` فقط تا `Margin` پیکسل اطراف را می‌خواند و حاشیه‌ی برش، بیرون از `rect` است. برای Wet Edges `Margin = Radius`. فیلتر قدیمی بدون `Margin` به کل بوم برمی‌گردد (درست ولی کند)؛ تست `AGlobalFilterWithoutMargin_StillGivesTheWholePlaneAnswer`.",
      "**آزادسازی.** `Clear(rect)` کاشی‌هایی که کاملاً داخل `rect` هستند به استخر می‌برد و کاشی‌های لبه را درجا پاک می‌کند. `AlignToTiles(dirty)` را رانر می‌دهد چون می‌داند بیرون از `dirty` رنگی نیست؛ پس هر کاشی لمس‌شده آزاد می‌شود و ضربه‌ی بعد تقریباً هیچ تخصیصی ندارد (تست: کمتر از ۴۰۰KB).",
      "**روش تست: golden master.** پیش از تغییر، چهار هش از **نسخه‌ی قدیمی** گرفته شد (بدون فیلتر، با Wet Edges، Commit با کل ناحیه، Commit با ناحیه‌ی کوچک‌تر از ناحیه‌ی رنگ‌شده که مرز برش فیلتر را آزمایش می‌کند). هش FNV روی مقدارهای به ۱/۶۵۵۳۵ گردشده است.",
    ],
    diagram: `  Draw(dabs):  تکه‌ها = ⋃ کاشی(مستطیل dab)
               ساخت/گرفتن از استخر کاشی‌های جدید
               برای هر کاشی:  برای هر dab به ترتیب:  برای پیکسل‌های (dab ∩ کاشی):  مخلوط‌کردن
  End():       rect = کثیف ∩ بوم
               plane = فیلترها( rect + Margin )          ◄── نه کل بوم
               stroke = ToPremultiplied(opacity, rect)    ◄── rect.Width × rect.Height
  Reset():     Clear( AlignToTiles(کثیف) )  → کاشی‌ها به استخر`,
    diagramCaption: "از آرایه‌ی بوم‌اندازه به کاشی‌های تنبل؛ پایان ضربه فقط روی ناحیه‌ی کثیف.",
  },
  steps: [
    {
      title: "گام ۱: قرارداد فیلتر (Margin)",
      body: ["عضو پیش‌فرض رابط تا هیچ فیلتر قدیمی شکسته نشود؛ `WetEdges` شعاعش را اعلام می‌کند."],
      files: [f("src/PaintApp.Core/Brushes/Engine/StrokeHooks.cs", "عوض شد: `Margin`."), f("src/PaintApp.Core/Brushes/Finish/WetEdges.cs", "عوض شد: `Margin => Radius`.")],
    },
    {
      title: "گام ۲: بافر ضربه‌ی کاشی‌ای",
      body: ["بازنویسی کامل `CpuStrokeRaster` با همان API عمومی؛ `DrawTile` بدنه‌ی پیکسلی همان کد قبلی است. موارد تازه: `TileSize`، `AllocatedTiles`، `FilterMargin`، `FinalAlpha(region)`، `ToPremultiplied(opacity, rect)`، `AlignToTiles`."],
      files: [f("src/PaintApp.Core/Preview/CpuStrokeRaster.cs", "بازنویسی کامل؛ API قدیمی حفظ شد.")],
    },
    {
      title: "گام ۳: پایان ضربه فقط روی ناحیه‌ی کثیف",
      body: ["`LayerPainter.Commit` فقط `ToPremultiplied(opacity, rect)` را می‌خواند و `CpuStrokeRunner` کاشی‌ها را آزاد می‌کند."],
      files: [f("src/PaintApp.Core/Layers/LayerPainter.cs", "عوض شد: دو خط."), f("src/PaintApp.Core/App/CpuStrokeRunner.cs", "عوض شد: `AlignToTiles` هنگام Reset.")],
    },
    {
      title: "گام ۴: تست‌ها",
      body: [
        "`GoldenMasterTests` (۴ تست) هش‌های نسخه‌ی قدیمی را ثابت نگه می‌دارد. `TiledRasterTests` (۱۷ مورد با Theoryها): استقلال از اندازه‌ی کاشی، تقسیم به دسته‌ها، برش منطقه‌ای برابر برش کل بوم (با و بدون Wet Edges و روی لبه‌ها و مستطیل خارج از بوم)، `FilterMargin`، فیلتر سراسری قدیمی، ساخت raster ۴۰۹۶ (کمتر از ۲۰۰KB)، یک dab ۵۰۰ پیکسلی (۴۰ تا ۱۰۰ کاشی)، بازگشت به استخر، و ضربه‌ی کامل روی ۴۰۹۶ (کمتر از ۴۵۰ مگابایت تخصیص؛ نسخه‌ی قدیمی ≈ ۸۲۳ مگابایت).",
      ],
      files: [f("tests/PaintApp.Core.Tests/GoldenMasterTests.cs", "فایل جدید؛ هش‌ها از نسخه‌ی قدیمی."), f("tests/PaintApp.Core.Tests/TiledRasterTests.cs", "فایل جدید.")],
    },
  ],
  changes: ["`CpuStrokeRaster` کاشی‌ای، `IStrokeAlphaFilter.Margin`، `LayerPainter.Commit` منطقه‌ای، `CpuStrokeRunner` کاشی‌ها را آزاد می‌کند.", "تجمعی: ۸۰۵ تست (۷۸۴ + ۲۱)."],
  testing: {
    manual: ["(ویندوز، انجام‌نشده) سند ۴۰۹۶×۴۰۹۶، براش ۵۰۰: Task Manager ← حافظه هنگام شروع ضربه نباید ۳۰۰MB بپرد."],
    automated: ["`GoldenMasterTests` (۴) + `TiledRasterTests`؛ مجموع ۸۰۵ سبز با `-warnaserror`."],
    commonErrors: [
      { error: "تست golden پس از بازنویسی قرمز می‌شود", cause: "ترتیب dab‌ها در هر پیکسل عوض شده", fix: "در هر کاشی dab‌ها را به ترتیب فهرست بگذارید؛ نه کاشی‌ها را روی dab‌ها." },
      { error: "لبه‌ی Wet Edges در برش منطقه‌ای متفاوت است", cause: "حاشیه کوچک‌تر از شعاع", fix: "`Margin ≥ Radius`؛ تست `RegionResult_IsExactlyACrop...`." },
      { error: "CS8156 هنگام `in c.DualParams`", cause: "ویژگی record struct را نمی‌شود با `in` پاس داد", fix: "نسخه‌ی محلی بسازید." },
    ],
    debug: ["`raster.AllocatedTiles` پس از هر ضربه باید به ۰ برگردد.", "اگر حافظه بالا رفت: آیا `Clear` با مستطیل تراز‌نشده صدا شده؟ (کاشی‌های لبه در استخر نمی‌روند.)"],
  },
  projectManagement: {
    title: "اول اندازه بگیرید، بعد تغییر دهید، با golden master امن کنید",
    points: ["هش خروجی را **قبل** از بازنویسی از کد قدیمی بگیرید.", "ادعای سرعت فقط با عدد و شرح ماشین.", "کاری که انجام نشد صریح: سرعت dab، تخصیص پیش‌نمایش، نمایش کاشی‌ای بوم، `TileSnapshot` ۱۲۸ (LOH)."],
  },
  exercises: [
    { q: "چرا اندازه‌ی ۱۲۸ بد است؟", answer: "۱۲۸×۱۲۸×۲۰ = ۳۲۷٬۶۸۰ بایت > ۸۵٬۰۰۰ ← Large Object Heap؛ ساخت و رهاسازی مکرر آن‌ها GC سنگین‌تر می‌کند." },
    { q: "اگر فیلتر آلفایی بنویسیم که کل ضربه را نرمال کند (مثل `WholePlaneOnly` تست)، چه `Margin` بدهیم؟", answer: "هیچ‌چیز (پیش‌فرض ۱−): خروجی `int.MaxValue` و استفاده از کل بوم، چون نتیجه به مجموع کل صفحه بستگی دارد." },
  ],
  resources: [
    { title: "Microsoft Learn — Large object heap (.NET GC)", url: "https://learn.microsoft.com/en-us/dotnet/standard/garbage-collection/large-object-heap", kind: "official", verified: false },
    { title: "Microsoft Learn — GC.GetAllocatedBytesForCurrentThread", url: "https://learn.microsoft.com/en-us/dotnet/api/system.gc.getallocatedbytesforcurrentthread", kind: "official", verified: false },
  ],
  dotnetNotes: [],
  dotnetNoNewNote: "قابلیت تازه‌ی .NET 10/11 لازم نبود؛ فقط عضو پیش‌فرض رابط (C# 8) و `field` (از قبل). آستانه‌ی ۸۵٬۰۰۰ بایت از دانش عمومی است و در این نوبت صفحه‌ی مایکروسافت باز نشد؛ verified: false.",
};
