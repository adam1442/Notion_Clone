import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson37.code";

const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson37: Lesson = {
  id: "37-free-artboards",
  order: 37,
  title: "بوم رشدکننده و آرت‌بورد آزاد: Canvas Size با لنگر، گروه Undo، آرت‌بورد بیرون از بوم",
  subtitle:
    "تا درس ۳۶پ، ابعاد سند برای همیشه ثابت بود (`CanvasSize` فقط‌خواندنی) و آرت‌بورد را با `Intersect` به بوم می‌بُریدیم. این درس سند را «قابل رشد» می‌کند: یک دستور undoپذیر همه‌ی لایه‌ها و ماسک‌ها را به سطح تازه می‌برد، آرت‌بورد می‌تواند بیرون از بوم ساخته شود و بوم با آن رشد می‌کند، و هر دو یک مرحله‌ی Undo‌اند. این «بوم بی‌نهایت» فتوشاپ نیست؛ تفاوتش را صریح می‌گوییم.",
  minutes: 100,
  tags: ["canvas size", "artboard", "undo group", "memento", "tiled surface", "WPF", "core-tested", "mutation test"],
  problem: {
    story: [
      "**وضعیت:** `PaintDocument.Size` از همان درس ۱۷ `{ get; }` بود. `ArtboardEditor.Add` مستطیل را با بوم `Intersect` می‌کرد، پس آرت‌بوردِ «روی بوم» تنها نوع ممکن بود. بدهی ۱۶۳ و ۱۷۴ از نوبت‌های ۳۲ و ۳۳ دقیقاً همین را می‌گفتند: «درس ۳۷ (آرت‌بورد آزاد) بدون بوم رشدکننده معنا ندارد».",
      "**آنچه این درس می‌سازد و آنچه نمی‌سازد:** عنوان نقشه‌ی دوره «آرت‌بوردهای آزاد روی بوم بی‌نهایت» بود. سند ما هنوز یک بوم متناهی است؛ ورقه‌ی بی‌نهایت درس ۳۶ یک شیء جدا با یک لایه است و لایه‌ی چندگانه/ماسک/انتخاب/آینه را ندارد. بازنویسی سند روی `InfiniteSurface` یعنی دوباره‌نویسی ترکیب لایه‌ها، ماسک‌ها، انتخاب، فایل `.paintdoc` و پنجره. **طراحی ما:** سند متناهی می‌ماند، ولی با یک دستور «بوم را تغییر بده» که هم دستی (Image ▸ Canvas size) و هم خودکار (آرت‌بورد بیرون از بوم) صدا زده می‌شود. «آزاد» یعنی بوم دنبال آرت‌بورد می‌رود، نه اینکه بوم نامتناهی باشد (سقف ۱۶۳۸۴ پیکسل برای هر ضلع، طراحی ما).",
      "**چرا درس بزرگ نیست:** هر چیزی که قبلاً با اندازه‌ی بوم کار می‌کرد (فایل، خروجی، ترکیب لایه، نمایش کاشی‌ای) از `document.Size` در لحظه‌ی استفاده می‌خواند؛ پس فقط سه جا باید «قابل‌تعویض» شود: خود اندازه‌ی سند، سطح پیکسل لایه/ماسک، و `SelectionState`. بقیه با یک رویداد (`SizeChanged`) خبردار می‌شوند.",
    ],
    goals: [
      "تغییر اندازه‌ی بوم با نه لنگر (مثل کادر Anchor فتوشاپ) برای رشد و کوچک‌شدن؛ پیکسل‌های بیرون‌افتاده بُریده شوند و با Undo برگردند.",
      "رشد خودکار حداقلی: `EnsureContains(rect)` فقط روی ضلع‌هایی که لازم است فضا اضافه می‌کند و هیچ‌وقت کوچک نمی‌کند؛ رشد به چپ/بالا محتوا را جابه‌جا می‌کند و `Offset` را به صدازننده می‌دهد.",
      "آرت‌بورد را بتوان بیرون از بوم ساخت و جابه‌جا کرد؛ رشد بوم و افزودن آرت‌بورد **یک** مرحله‌ی Undo باشد؛ ردشدن (قفل، بیش از سقف) هیچ اثری نگذارد.",
      "ماسک‌ها هم تغییر اندازه بدهند (ناحیه‌ی تازه‌ی ماسک سفید = «آشکار»)؛ لایه‌ی خالیِ سطح کاشی‌ای بعد از رشد به ۱۶۳۸۴² هم حافظه‌ی تازه نگیرد و Undo-stack را با شمارش اشتباه نابود نکند.",
      "پنجره: Image ▸ Canvas size…، دکمه‌های «Add free» و «Fit canvas» در پنل آرت‌بورد، بازسازی نمایش/ماسک‌ها/انتخاب در هر تغییر اندازه (از جمله Undo)، SelfCheck و یک مورد چک‌لیست ویندوز.",
    ],
  },
  prerequisites: [
    "درس ۱۷ و ۱۸ب (درخت لایه، ماسک، `LayerTreeEditor`)",
    "درس ۲۲ (`Artboard`، `ArtboardEditor`، الگوی Memento با `ArtboardState`)",
    "درس ۳۵ (`TiledSurface`، `ResidentBytes`) و ۳۶پ (`.paintdoc` نسخه‌ی ۳)",
    "درس ۳۵ب (`SelfCheck`، `ManualChecklist`)",
  ],
  solutions: [
    {
      name: "راه‌حل الف: سند روی ورقه‌ی بی‌نهایت (`InfiniteSurface`) بنشیند",
      description: "هر لایه یک `InfiniteSurface` شود؛ بوم، اندازه ندارد و آرت‌بورد هر جا بخواهد می‌نشیند.",
      pros: ["بدون سقف و بدون «رشد»؛ نزدیک‌ترین به تجربه‌ی بوم بی‌نهایت", "ترکیب و فایل از قبل کاشی‌ای‌اند"],
      cons: [
        "ترکیب درخت لایه، ماسک (که باید «بیرون از ماسک» معنا داشته باشد)، انتخاب، خروجی و نمایش همه به مرز بوم تکیه دارند؛ بازنویسی چند درس",
        "`.paintdoc` نسخه‌ی ۳ شبکه‌ی کاشی ثابت `[0، عرض)` دارد؛ قالب باید دوباره عوض شود",
        "قاعده‌ی «بیرون از آرت‌بورد بُریده نمی‌شود» هنوز باید با مرزی تعریف شود",
      ],
    },
    {
      name: "راه‌حل ب: فقط Image ▸ Canvas size دستی",
      description: "دستور تغییر اندازه با لنگر؛ آرت‌بورد همچنان فقط روی بوم.",
      pros: ["کوچک و شبیه Photoshop", "برای کاربر قابل‌پیش‌بینی"],
      cons: [
        "آرت‌بورد آزاد (هدف درس) را نمی‌دهد؛ کاربر باید پیش از هر آرت‌بورد بوم را دستی بزرگ کند",
        "رشد خودکار و «گروه Undo» را هم یاد نمی‌دهد، که برای ۳۸ تا ۴۲ لازم است",
      ],
    },
    {
      name: "راه‌حل ج: یک دستور تغییر اندازه + رشد خودکار + گروه Undo (انتخاب‌شده)",
      description: "`CanvasResizer` یک Memento از «اندازه + سطح همه‌ی لایه‌ها/ماسک‌ها + مستطیل آرت‌بوردها» می‌سازد؛ `FreeArtboardEditor` پیش از هر کار آرت‌بورد بوم را فقط به‌اندازه‌ی لازم بزرگ می‌کند و هر دو را در یک `UndoGroup` می‌گذارد.",
      chosen: true,
      pros: [
        "هیچ‌چیزِ دیگری عوض نمی‌شود: فایل، خروجی، برش آرت‌بورد و ترکیب همان قواعد قبلی‌اند",
        "هر دو مسیر (دستی و خودکار) یک کد دارند: `Apply(plan)`",
        "Undo/Redo فقط جابه‌جایی اشاره‌گر سطح است، پس دقیق و سریع",
        "گروه Undo عمومی است و هر عملیات چندمرحله‌ای بعدی از آن استفاده می‌کند",
      ],
      cons: [
        "رشد یعنی سطح تازه‌ی هم‌اندازه‌ی بوم برای هر لایه و ماسک (روی سطح کاشی‌ای: فقط کاشی‌های ناخالی کپی می‌شوند؛ روی سطح تخت: کل مساحت)",
        "سقف ۱۶۳۸۴ داریم؛ بوم نامتناهی نیست",
        "اشیای وکتور هنوز در پنجره‌اند، نه سند؛ تغییری که محتوا را جابه‌جا کند با شکل زنده رد می‌شود (بدهی ۱۸۳)",
      ],
    },
  ],
  decision:
    "راه‌حل ج. دلیل: کمترین تغییر روی کدی که ۴۸ درس روی آن ساخته شده، و بیشترین بازاستفاده — یک نقطه‌ی ورود (`Apply`) هم برای کاربر و هم برای آرت‌بورد. راه‌حل الف درست‌تر است ولی چند درس کار می‌خواهد و تا زمانی که `GpuTreeCompositor` (۳۹) نباشد نمی‌توان درستی‌اش را با GPU سنجید؛ آن را برای «پس از ۳۹» می‌گذاریم. راه‌حل ب بخشی از ج است.",
  design: {
    text: [
      "**ریاضی لنگر (طراحی ما؛ Adobe فقط کادر Anchor را مستند کرده، نه رابطه را).** برای ضلع به طول قدیم `a` و طول جدید `b` و موقعیت لنگر `p ∈ {0: چپ/بالا، 1: وسط، 2: راست/پایین}`: `offset = 0` اگر `p=0`؛ `offset = ⌊(b − a) / 2⌋` اگر `p=1`؛ `offset = b − a` اگر `p=2`. هر نقطه‌ی قدیمی `(x, y)` به `(x + offsetX, y + offsetY)` می‌رود. ⌊·⌋ را با شیفت حسابی `>> 1` می‌گیریم؛ تقسیم `/ 2` در C# به سمت صفر گرد می‌کند و برای اختلاف منفی فرد (مثلاً −۳) جواب `−۱` می‌دهد نه `−۲` (جهش M1 دقیقاً همین را می‌سنجد).",
      "**بازه:** هر ضلع `1 … 16384`. محتوای قدیمی در بازه‌ی `Kept = [offset, offset + قدیم) ∩ [0، جدید)` می‌ماند؛ هرچه بیرون باشد بُریده می‌شود و در دستور (برای Undo) می‌ماند.",
      "**رشد حداقلی:** برای مستطیل `r` و حاشیه‌ی `m`: `left = min(0, r.X − m)`، `top = min(0, r.Y − m)`، `right = max(W, r.Right + m)`، `bottom = max(H, r.Bottom + m)`؛ اندازه‌ی جدید `(right − left) × (bottom − top)` و `offset = (−left, −top)`. محاسبه با `long` است تا `int.MinValue` سرریز نکند. فقط ضلع‌هایی که لازم‌اند فضا می‌گیرند؛ رشد هرگز کوچک نمی‌کند.",
      "**ترتیب در pipeline:** (۱) برنامه‌ریز عدد می‌سازد، بدون سند. (۲) `CanvasResizer.Apply` ابتدا آرت‌بوردها را تصمیم می‌گیرد (مستطیل + offset، بُریده با بوم جدید؛ اگر آرت‌بورد فعالی کاملاً بیرون بیفتد کل کار رد می‌شود و هیچ چیز لمس نشده است). (۳) برای هر لایه و ماسک یک سطح تازه از `ILayerSurfaceFactory` ساخته و باندهای ۲۵۶ ردیفی کپی می‌شود. (۴) یک `CanvasResizeCommand` ساخته و با `Redo()` اعمال و سپس Push می‌شود. (۵) `PaintDocument.SizeChanged` پنجره را بازسازی می‌کند.",
      "**اثر متقابل:** (الف) براش و Transform روی سطح جاری کار می‌کنند و از اندازه‌ی تازه خبر نمی‌خواهند؛ (ب) فرمان‌های قدیمی Undo اشاره‌گر سطح قدیمی را نگه داشته‌اند؛ چون تاریخچه خطی است، آن‌ها فقط پس از Undo همین دستور اجرا می‌شوند، یعنی وقتی سطح قدیمی دوباره جای خود است (تست آخر همین را می‌سنجد)؛ (ج) انتخاب: ماسکِ انتخاب اندازه‌ی قدیمی دارد، پس `SelectionState.Resize` آن را بدون مرحله‌ی Undo رها می‌کند؛ (د) فایل: `.paintdoc` اندازه و مستطیل‌ها را همان‌طور که هست می‌نویسد، پس هیچ تغییر قالبی لازم نیست.",
      "**دو روش پیاده‌سازی (CPU و GPU) و دلیل انتخاب:** CPU (اینجا): ساخت سطح تازه و کپی باندی با `ReadPixels`/`WritePixels`؛ تست‌پذیر و بایت‌به‌بایت قطعی. GPU (درس ۳۸، **اجرا نشده، فقط طراحی**): ساخت تکسچر تازه و کپی ناحیه‌ی `Kept` با فرمان کپی تکسچر/FBO، بدون عبور از CPU. ما CPU را انتخاب کردیم چون مرجع تست است؛ نسخه‌ی GPU باید با آن در تلورانس ۱/۲۵۵ برابر باشد. نام فرمان و نسخه‌ی OpenGL لازم برای آن را در ۳۸ از منبع رسمی می‌خوانیم؛ این‌جا ادعا نمی‌کنیم.",
      "**رفتار فتوشاپ در برابر طراحی ما:** Adobe (Help: Change canvas size) می‌گوید: Image ▸ Canvas Size، Width/Height، گزینه‌ی Relative، مربع‌های Anchor که مشخص می‌کند تصویر کجا بماند، و Canvas Extension Color که فقط وقتی سند لایه‌ی Background دارد فعال است؛ در سند با لایه‌ی شفاف، ناحیه‌ی تازه شفاف است. ما: همه‌ی لایه‌ها شفاف‌اند (پس‌زمینه‌ی آرت‌بورد ویژگی خود آرت‌بورد است، درس ۲۲) و Relative و واحد غیرپیکسل را نداریم. بقیه (ماسک سفید در ناحیه‌ی تازه، سقف ۱۶۳۸۴، قاعده‌ی گرد کردن) طراحی ماست.",
    ],
    diagram: [
      "قبل (۱۰۰×۸۰)                      Apply(Plan)                          بعد (۲۱۰×۸۰)",
      "┌────────────┐          ┌─ EnsureContains(rect (150,10,60,40)) ─┐      ┌────────────┬──────────┐",
      "│  لایه‌ها    │   ──►    │  1 برنامه: New=(210,80) Offset=(0,0)  │ ──►  │  لایه‌ها    │ ░░░░░░░░ │",
      "│  آرت‌بوردها │          │  2 تصمیم آرت‌بوردها (رد؟ نه)           │      │  آرت‌بوردها │ ░ آرت‌   │",
      "└────────────┘          │  3 سطح تازه برای هر لایه/ماسک         │      └────────────┴─ بورد ──┘",
      "                         │  4 CanvasResizeCommand ─┐             │",
      "                         └─ UndoGroup ◄────────────┼─ ArtboardCommand",
      "                                  یک مرحله‌ی Undo  ◄┘",
    ].join("\n"),
    diagramCaption: "رشد بوم و افزودن آرت‌بورد در یک `UndoGroup`: در پایان گروه یک `GroupCommand` روی پشته می‌نشیند؛ Undo ابتدا آرت‌بورد را برمی‌دارد، سپس اندازه و سطح‌ها را به‌جای قبل می‌گذارد.",
  },
  steps: [
    {
      title: "گام ۱ — برنامه‌ریز: ریاضی خالص بدون سند",
      body: [
        "`CanvasAnchor` نه مقدار ردیف‌به‌ردیف دارد و `CanvasPlanner` سه تابع: `Anchored` (کادر Anchor)، `ToContain` (رشد حداقلی) و `ToFit` (برش به مستطیل). `CanvasResizePlan` علاوه بر اعداد، `Kept`/`KeptInOld`/`ToNew` را می‌دهد تا کپی سطح و جابه‌جایی آرت‌بورد از یک منبع بیایند.",
        "چون هیچ سندی لازم نیست، تست آن (۱۹ تست) میلی‌ثانیه‌ای است: ۹ لنگر، گرد کردن منفی، رشد روی هر چهار ضلع، حاشیه، سقف و `int.MinValue`.",
      ],
      files: [f("src/PaintApp.Core/Canvas/CanvasPlanner.cs", "جدید")],
    },
    {
      title: "گام ۲ — سه چیز قابل‌تعویض می‌شود",
      body: [
        "`PaintDocument.Size` حالا `{ get; private set; }` است، با `SizeChanged` و `ApplyCanvasSize` داخلی؛ `Layer.Surface` و `LayerMask.Surface` با `internal set` گرفتند و `SelectionState` متد `Resize` دارد. هیچ مصرف‌کننده‌ی بیرونی نمی‌تواند اندازه را عوض کند؛ فقط فرمان درون `CanvasResizer`.",
        "**چرا `SelectionState.Resize` مرحله‌ی Undo ندارد؟** انتخاب قدیمی ماسکی با اندازه‌ی قدیمی است و در بوم جدید معنا ندارد. چون تاریخچه خطی است، فرمان‌های قدیمی انتخاب فقط بعد از Undo همین تغییر اندازه اجرا می‌شوند؛ آن‌وقت اندازه با ماسکشان جور است.",
      ],
      files: [
        f("src/PaintApp.Core/Documents/PaintDocument.cs", "تغییر: `Size` با `private set`، `SizeChanged`"),
        f("src/PaintApp.Core/Layers/Layer.cs", "تغییر: `Surface` با `internal set`"),
        f("src/PaintApp.Core/Layers/LayerMask.cs", "تغییر: `Surface` با `internal set`"),
        f("src/PaintApp.Core/Selection/SelectionState.cs", "تغییر: `Width/Height` قابل‌تغییر و `Resize`"),
      ],
    },
    {
      title: "گام ۳ — `UndoGroup`: چند فرمان، یک مرحله",
      body: [
        "`UndoStack.BeginGroup(name)` یک `UndoGroup` برمی‌گرداند. تا `Commit`، فرمان‌ها فقط جمع می‌شوند (نه پشته، نه رویداد `Changed`). `Commit` اگر یکی بود همان را، اگر چند تا بود یک `GroupCommand` می‌گذارد؛ `Dispose` بدون `Commit` فرمان‌های جمع‌شده را **به ترتیب معکوس Undo می‌کند**، چون هر فرمان هنگام Push قبلاً اعمال شده بود. گروه تودرتو، Undo/Redo/Clear در حین گروه و Commit دوباره خطا می‌دهند.",
        "`GroupCommand.DirtyRect` اجتماع مستطیل‌هاست و اگر یکی `null` باشد (نمی‌داند) `null`، یعنی نمایش کامل تازه شود؛ این‌طور هیچ‌وقت ناحیه‌ای جا نمی‌ماند.",
      ],
      files: [f("src/PaintApp.Core/History/UndoGroup.cs", "جدید"), f("src/PaintApp.Core/History/UndoStack.cs", "تغییر: `BeginGroup`، `EndGroup`، نگهبان‌های Push/Undo/Redo/Clear")],
    },
    {
      title: "گام ۴ — `CanvasResizer` و `CanvasResizeCommand`",
      body: [
        "`Apply(plan)` ترتیب مهمی دارد: **اول** آرت‌بوردها را بررسی می‌کند (رد = هیچ تغییری)، **بعد** سطح‌ها را می‌سازد. کپی در باندهای ۲۵۶ ردیفی است تا برای ۱۶۳۸۴ پیکسل عرض بافر ۱۶۳۸۴×۱۶۳۸۴ لازم نشود؛ مستطیل‌ها همیشه از بالا شمرده می‌شوند و ترتیب ردیف سطح در `ReadPixels`/`WritePixels` یکی است، پس کپی مستقیم برای سطح CPU و GPU درست است.",
        "ماسک: ابتدا سفید (`MaskFill.RevealAll`) و روی آن پیکسل‌های قدیمی. `CanvasResizeCommand.SizeInBytes` برای سطح کاشی‌ای `ResidentBytes` را می‌شمارد؛ با `عرض×ارتفاع×۴` یک لایه‌ی خالی ۱۶۳۸۴² یک گیگابایت حساب می‌شد و `UndoStack` (سقف ۵۱۲ مگابایت) همه‌ی تاریخچه‌ی قبلی را دور می‌ریخت (جهش M5).",
      ],
      files: [f("src/PaintApp.Core/Canvas/CanvasResizer.cs", "جدید")],
      callouts: [
        { kind: "info", title: "طراحی ما", text: "ناحیه‌ی تازه‌ی لایه شفاف و ناحیه‌ی تازه‌ی ماسک سفید است. فتوشاپ برای لایه‌ی Background رنگ Canvas Extension می‌پرسد؛ ما چنین لایه‌ای را جدا نداریم." },
      ],
    },
    {
      title: "گام ۵ — `FreeArtboardEditor`: بوم دنبال آرت‌بورد می‌رود",
      body: [
        "`Add(bounds)` داخل یک گروه: `EnsureContains(bounds)` ← مستطیل را با offset برگشتی جابه‌جا کن ← `ArtboardEditor.Add`. اگر هر مرحله رد شد، `using` بدون `Commit` از گروه خارج می‌شود و رشد برمی‌گردد. `Move` همین الگو را دارد؛ نکته‌ی ظریف: `CanvasResizer` مستطیل خود همان آرت‌بورد را هم با offset جابه‌جا کرده، پس `(dx, dy)` نسبی همچنان درست است.",
        "`FitCanvasToBoards(margin)` تنها راه «کوچک‌شدن تا محتوا» است و یک دستور تکی است (برش به اجتماع آرت‌بوردهای فعال).",
      ],
      files: [f("src/PaintApp.Core/Artboards/FreeArtboardEditor.cs", "جدید")],
    },
    {
      title: "گام ۶ — تست‌ها (۵۱ تست تازه)",
      body: [
        "برنامه‌ریز: نه لنگر، گرد کردن منفی، `ToContain` روی هر ضلع و ترکیب آن‌ها، حاشیه، سقف، `int.MinValue`. رشددهنده: جابه‌جایی پیکسل با هر لنگر روی سطح کاشی‌ای و تخت؛ Undo همان **شیء** سطح را برمی‌گرداند (`Assert.Same`)؛ کوچک‌کردن و بازگشت؛ ماسک سفید در ناحیه‌ی تازه؛ ماسک گروه؛ اندازه‌ی نامعتبر؛ طرح برای بوم دیگر؛ رویداد `SizeChanged` در do/undo/redo؛ لایه‌ی خالی ۱۶۳۸۴² بدون هیچ کاشی و با تاریخچه‌ی کمتر از ۱ مگابایت؛ ۱۰۰ بار تغییر اندازه، دو بار با همان هش (قطعی‌بودن).",
        "گروه Undo: ترتیب undo/redo، یک فرمان، گروه خالی، Dispose بدون Commit، عدم تودرتویی، پاک‌شدن Redo، اجتماع `DirtyRect`. آرت‌بورد آزاد: راست، چپ/بالا (جابه‌جایی بقیه‌ی آرت‌بوردها و پیکسل‌ها)، بیش از سقف (هیچ اثری نمی‌ماند)، حرکت با رشد و قفل، `FitCanvasToBoards`، و نقاشی بعد از رشد با Undo نقش قدیمی.",
      ],
      files: [f("tests/PaintApp.Core.Tests/CanvasResizeTests.cs", "جدید")],
    },
    {
      title: "گام ۷ — پنجره‌ی WPF (کامپایل‌شده، اجرا نشده)",
      body: [
        "منوی تازه‌ی Image (`Canvas size…`، `Fit canvas to artboards`)، دکمه‌های «Add free» و «Fit canvas» در پنل آرت‌بورد، و `CanvasSizeDialog` (که فقط با کد ساخته شده، مثل `PromptDialog`). **مهم:** بازسازی بعد از تغییر اندازه به `PaintDocument.SizeChanged` وصل است، نه به دکمه‌ها؛ پس Ctrl+Z و Ctrl+Y هم نمایش را درست می‌کنند.",
        "`OnDocSizeChanged` فقط آنچه به اندازه بستگی دارد دوباره می‌سازد (ویرایشگر لایه، آرت‌بورد، `SelectionState.Resize`، بیت‌مپ، `DisplayCompositor` و `StrokeWorker`، پنل‌ها)؛ شکل‌های وکتور، براش و تاریخچه دست نمی‌خورند. محور آینه به وسط بوم جدید برمی‌گردد (طراحی ما).",
        "قاعده‌ی نگهبان: اگر تغییر محتوا را جابه‌جا کند (`ShiftsContent`) و شکل وکتور زنده وجود داشته باشد، پنجره رد می‌کند و می‌گوید اول Rasterize کنید یا لنگر بالا-چپ بگیرید؛ رشد فقط به راست/پایین بی‌خطر است. این بدهی را هنوز نبسته‌ایم (۱۸۳).",
      ],
      files: [
        f("src/PaintApp.Wpf/MainWindow.Canvas.cs", "جدید"),
        f("src/PaintApp.Wpf/Dialogs/CanvasSizeDialog.cs", "جدید"),
        f("src/PaintApp.Wpf/MainWindow.xaml", "تغییر: منوی Image"),
        f("src/PaintApp.Wpf/MainWindow.xaml.cs", "تغییر: `_free`، اشتراک `SizeChanged`، `WireCanvas`"),
        f("src/PaintApp.Wpf/Panels/ArtboardPanel.xaml", "تغییر: دو دکمه"),
        f("src/PaintApp.Wpf/Panels/ArtboardPanel.xaml.cs", "تغییر: رویدادها و `SuggestedSize`"),
      ],
    },
    {
      title: "گام ۸ — SelfCheck و چک‌لیست ویندوز",
      body: [
        "بررسی دوازدهم `canvas-grow`: آرت‌بورد چپ (offset ۱۰۰)، آرت‌بورد راست-پایین، بررسی اندازه و پیکسل، دو Undo و دو Redo. مورد «۳۷» هم به چک‌لیست دستی اضافه شد. هر دو فقط Core را می‌سنجند؛ پنجره را فقط شما روی ویندوز می‌توانید.",
      ],
      files: [f("src/PaintApp.Core/Diagnostics/SelfCheck.cs", "تغییر: بررسی `canvas-grow`"), f("src/PaintApp.Core/Diagnostics/ManualChecklist.cs", "تغییر: مورد ۳۷")],
    },
  ],
  changes: [
    "جدید: `Canvas/CanvasPlanner.cs`، `Canvas/CanvasResizer.cs`، `Artboards/FreeArtboardEditor.cs`، `History/UndoGroup.cs`، `tests/CanvasResizeTests.cs`، `MainWindow.Canvas.cs`، `Dialogs/CanvasSizeDialog.cs`.",
    "تغییر: `PaintDocument.Size` تغییرپذیر + `SizeChanged`؛ `Layer.Surface` و `LayerMask.Surface` با `internal set`؛ `SelectionState.Resize`؛ `UndoStack.BeginGroup` و نگهبان‌ها؛ `SelfCheck` (۱۲ بررسی)؛ `ManualChecklist` (۲۰ مورد)؛ منوی Image؛ پنل آرت‌بورد (دو دکمه)؛ `LoadSession` (اشتراک رویداد).",
    "حذف: هیچ فایل یا درسی حذف نشد. `ArtboardEditor` دست نخورد؛ فقط یک لایه‌ی رشددهنده روی آن آمد.",
  ],
  testing: {
    manual: [
      "ویندوز: Help ▸ Self-check… ← دوازده خط PASS، از جمله `canvas-grow`.",
      "Image ▸ Canvas size…: ۳۰۰۰×۲۰۰۰ با لنگر پایین-راست روی بوم ۱۹۲۰×۱۰۸۰، سپس Ctrl+Z و Ctrl+Y؛ نوار وضعیت و عنوان پنجره اندازه را نشان دهد.",
      "پنل آرت‌بورد ◂ Add free دو بار، Fit canvas، Ctrl+Z؛ روی آرت‌بورد دوم نقاشی کنید و Export all artboards… را بزنید.",
      "یک شکل وکتور بکشید و Canvas size با لنگر وسط را امتحان کنید: باید رد شود با پیام.",
    ],
    automated: [
      "`dotnet test`: ۱۱۲۵ تست، همه موفق (۱۰۷۴ ← ۱۱۲۵؛ ۵۱ تست تازه در `CanvasResizeTests`).",
      "SelfCheck دوازده بررسی روی هر دو سطح (`tiled` و `cpu`) موفق است (تست‌های `SelfCheckTests` همه‌ی بررسی‌ها را اجرا می‌کنند).",
      "جهش: ۱۰ از ۱۰ گرفته شد (M1 گرد کردن به سمت صفر، M2 ماسک سفید نشود، M3 Dispose بدون Undo، M4 آرت‌بورد خالی‌شده رد نشود، M5 شمارش بایت تاریخچه با مساحت، M6 حاشیه‌ی راست، M7 علامت offset چپ، M8 مستطیل آرت‌بورد در Undo، M9 گروه فقط فرمان اول، M10 کپی پیکسل حذف).",
    ],
    commonErrors: [
      { error: "پس از Undo رشد، Undo یک نقش قدیمی خطا یا پیکسل بد می‌دهد", cause: "سطح قدیمی جایگزین شده و فرمان نقش به شیء دیگری اشاره دارد", fix: "Undo همین دستور اشاره‌گر سطح قدیمی را برمی‌گرداند؛ اگر فرمانی را خارج از ترتیب خطی اجرا کنید این تضمین نیست." },
      { error: "تاریخچه بعد از رشد به ۱۶۳۸۴² ناگهان خالی می‌شود", cause: "اندازه‌ی فرمان با `عرض×ارتفاع×۴` شمرده شده", fix: "برای `TiledSurface` از `ResidentBytes` استفاده کنید." },
      { error: "آرت‌بورد جدید یک پیکسل جابه‌جا دیده می‌شود", cause: "offset رشد به چپ/بالا به مستطیل اضافه نشده", fix: "`FreeBoardResult.OffsetX/OffsetY` را هر جا مختصات جدا نگه می‌دارید اضافه کنید." },
      { error: "فایل ذخیره‌شده پس از رشد بزرگ‌تر از انتظار است", cause: "ماسک «آشکار» کاملاً ذخیره می‌شود (بدهی ۱۷۷ درس ۳۶پ)", fix: "ماسک سفید در ناحیه‌ی تازه هزینه دارد؛ طراحی ما است نه خطا." },
    ],
    debug: [
      "پس از هر تغییر `document.Size`، `layer.Surface.Width/Height` و `Artboards.Active[i].Bounds` را چاپ کنید؛ سه عدد باید با برنامه‌ی ریاضی جور باشند.",
      "`history.UndoCount` و `history.IsGrouping`: بعد از هر عملیات چندمرحله‌ای `IsGrouping` باید `false` باشد.",
      "برای مقایسه‌ی قبل/بعد از `Hash(document)` تست‌ها (SHA-256 پیکسل همه‌ی لایه‌ها) استفاده کنید.",
    ],
  },
  projectManagement: {
    title: "افزودن پارامتر یا عملیات جدید بدون بازنویسی انجین",
    points: [
      "انجین براش در این درس دست نخورد؛ هیچ پارامتر تازه‌ای نیامد. ثابت‌شدن ساختار را همان ۱۰۷۴ تست قبلی (هر ده گروه نقشه‌ی براش) نشان می‌دهد که همچنان سبزند.",
      "عملیات سندی جدید (مثل Rotate Canvas) یک تابع در `CanvasPlanner` است که `CanvasResizePlan` را می‌سازد؛ `Apply` و Undo و پنجره بدون تغییر کار می‌کنند. اگر شامل چرخش پیکسل باشد، به `Copy` یک مبدل پیکسل اضافه می‌شود.",
      "هر عملیات چندمرحله‌ای بعدی را در `BeginGroup` بپیچید؛ هیچ فرمان جدیدی لازم نیست.",
    ],
  },
  exercises: [
    {
      q: "با `Anchored`، سند ۱۰۰×۸۰ را به ۷×۵ با لنگر Center ببرید. offset و `KeptInOld` چیست؟",
      hint: "برای هر ضلع ⌊(جدید − قدیم) / ۲⌋ بگیرید؛ منفی را با شیفت حسابی حساب کنید.",
      answer: "offsetX = ⌊(7−100)/2⌋ = −47 و offsetY = ⌊(5−80)/2⌋ = −38 (نه −46/−37). `KeptInOld` = (47، 38، 7، 5).",
    },
    {
      q: "چرا `EnsureContains` مستطیلی را که داخل بوم است رد نمی‌کند ولی `NoChange` برمی‌گرداند و چیزی Push نمی‌کند؟",
      answer: "چون «هیچ کاری لازم نیست» خطا نیست؛ ولی Push کردن یک مرحله‌ی Undo خالی تاریخچه را کثیف می‌کند. تست `Same_size_and_fitting_rectangles_are_NoChange…` همین را می‌سنجد.",
    },
    {
      q: "تمرین: «Rotate Canvas 90°» را طراحی کنید که از همین ساختار استفاده کند. چه چیزی عوض می‌شود و چه چیزی نه؟ (پاسخ آزمایش نشده است.)",
      answer: "اندازه‌ی جدید `(H, W)` است و `Kept` همه‌چیز؛ ولی offset دیگر برای ترسیم پیکسل کافی نیست (چرخش). `Copy` باید پیکسل‌ها را بچرخاند و مستطیل آرت‌بورد را نیز بچرخاند. `UndoGroup`، رویداد `SizeChanged` و بازسازی پنجره همان می‌مانند.",
    },
  ],
  resources: [
    { title: "Adobe Help — Change canvas size in Photoshop (Image ▸ Canvas Size، Anchor، Relative، Canvas extension color؛ متن از نتیجه‌ی جست‌وجو خوانده شد، بازیابی مستقیم صفحه انجام نشد)", url: "https://helpx.adobe.com/photoshop/desktop/crop-resize-transform/resize-adjust-resolution/change-the-canvas-size.html", kind: "official", verified: true },
    { title: "Adobe Help — Artboards in Photoshop (آدرس دوره‌ی درس ۲۲؛ با ابزار HTTP این‌بار ۴۰۳ داد)", url: "https://helpx.adobe.com/photoshop/using/artboards.html", kind: "official", verified: false },
    { title: "Microsoft Learn — using statement (اعلان using، Dispose در پایان محدوده)", url: "https://learn.microsoft.com/dotnet/csharp/language-reference/statements/using", kind: "official", verified: true },
    { title: "Microsoft Learn — IDisposable", url: "https://learn.microsoft.com/dotnet/api/system.idisposable", kind: "official", verified: true },
    { title: "Microsoft Learn — Bitwise and shift operators (شیفت حسابی `>>` برای اعداد علامت‌دار)", url: "https://learn.microsoft.com/dotnet/csharp/language-reference/operators/bitwise-and-shift-operators", kind: "official", verified: true },
    { title: "Microsoft Learn — UniformGrid", url: "https://learn.microsoft.com/dotnet/api/system.windows.controls.primitives.uniformgrid", kind: "official", verified: true },
  ],
  dotnetNotes: [],
  dotnetNoNewNote:
    "قابلیت تازه‌ی .NET 10/11 در این درس لازم نشد. اعلان `using UndoGroup group = …` و شیفت حسابی قدیمی‌اند (C# 8 و قدیمی‌تر) و فقط برای کامل‌بودن لینک شده‌اند؛ `field` در `Layer` از درس ۱۷ است.",
};
