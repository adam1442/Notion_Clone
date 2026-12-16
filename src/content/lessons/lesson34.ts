import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson34.code";

const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson34: Lesson = {
  id: "34-async-stroke-worker",
  order: 34,
  title: "خط‌لوله‌ی غیرهمزمان: براش روی نخ پس‌زمینه، رابط هرگز منتظر یک گام براش نمی‌ماند",
  subtitle:
    "تا درس ۳۳ هر `Extend` روی نخ رابط اجرا می‌شد؛ با براش ۵۰۰ یک گام ده‌ها میلی‌ثانیه است و ماوس/قلم همان مدت نادیده می‌ماند. این درس `StrokeWorker` را می‌سازد: `Channel<T>`، یک نخ مصرف‌کننده، ادغام (نه حذف) نقطه‌ها، لغو فوری با «نسل»، بازگشت نتیجه به نخ رابط با صندوق خروجی، و خواندن بدون انتظار لایه‌ها برای نمایش. ۱۷ تست تازه (تجمعی ۹۳۳). تأخیر و روانی روی ویندوز اندازه‌گیری نشده.",
  minutes: 130,
  tags: ["threading", "Channel<T>", "producer-consumer", "cancellation", "Dispatcher", "determinism", "deadlock", "core-tested"],
  problem: {
    story: [
      "وضعیت: `CpuStrokeRunner` تک‌نخی است (درس ۳۱ و ۳۲ فقط داخل `Draw` موازی می‌کنند). پنجره هر فریم نقطه‌ها را می‌گرفت و همان‌جا `_runner.Extend(points)` را صدا می‌زد. در درس ۳۲ت دیدیم یک گام براش ۵۰۰ روی ۴۰۹۶² روی ماشین ما (۲ هسته، لینوکس، یک اجرا) ≈ ۲۸ms بود؛ در این مدت نخ رابط نه رویداد می‌خواند و نه فریم می‌کشد.",
      "**چیزی که باید درست بماند:** (۱) نتیجه‌ی پیکسلی با و بدون نخ دقیقاً یکی باشد (seed یکسان). (۲) هیچ نقطه‌ای گم نشود. (۳) Esc فوری عمل کند. (۴) نخ پس‌زمینه هرگز به چیزی از رابط (WPF، پشته‌ی Undo) دست نزند. (۵) Undo/Save/سند جدید هیچ‌وقت وسط کار نخ پس‌زمینه اجرا نشود.",
      "**پیشنهاد جدول HANDOFF (۱۰و) این بود:** `Channel.CreateBounded(…, DropOldest)`. این‌جا آگاهانه رد شد: `DropOldest` نقطه‌ی ورودی را دور می‌ریزد و خط عوض می‌شود. صفحه‌ی Microsoft Learn می‌گوید `DropOldest` «قدیمی‌ترین آیتم را حذف و نادیده می‌گیرد». پس کانال نامحدود است (هر پیام چند ده بایت است) و **ادغام** می‌کنیم، نه حذف.",
    ],
    goals: [
      "`StrokeWorker` با `Channel<StrokeMessage>`؛ یک مصرف‌کننده؛ ادغام پیام‌های Points متوالی در یک `Extend` (تست: همان نتیجه).",
      "لغو با «نسل»: `Cancel` پیام‌های صف را بدون اجرا دور می‌ریزد و ضربه‌ی در حال اجرا را برمی‌گرداند.",
      "بازگشت به نخ رابط: صندوق خروجی + `IUiScheduler` (در تست `ManualUiScheduler`)؛ رویدادهای `Dirty` (کاشی‌ها)، `Finished`، `Cancelled`، `Faulted`.",
      "نمایش بدون انتظار: `TryBeginRead`/`EndRead` روی قفل مشترک؛ اگر نخ براش وسط گام است، رابط آن فریم را رد می‌کند و کاشی‌ها کثیف می‌مانند.",
      "پنجره واقعاً از آن استفاده کند (Begin/Extend/Tick/End/Cancel، Undo، بستن پنجره، سند جدید).",
    ],
  },
  prerequisites: ["درس ۳۳ (کاشی‌های کثیف و `DabTouched`)", "درس ۲۶ (دسته‌ی ورودی در هر فریم، `UndoStack`)", "درس ۳۱ و ۳۲ (رانر قطعی و تک‌نخی)", "آشنایی با `lock`/`Monitor`"],
  solutions: [
    {
      name: "راه‌حل الف: یک نخ مصرف‌کننده با `Channel<T>` نامحدود + صندوق خروجی",
      description: "پیام‌ها به ترتیب می‌آیند. مصرف‌کننده همه‌ی پیام‌های آماده را می‌خواند، Points متوالی را ادغام می‌کند و رانر را زیر `Gate` می‌چرخاند. نتیجه‌ها به صف خروجی می‌روند و `IUiScheduler.Post` فقط یک بار در انتظار می‌ماند.",
      pros: ["ترتیب تضمین‌شده و بدون حذف نقطه", "نخ رابط هیچ‌وقت منتظر گام براش نیست", "کاملاً قابل‌تست با `ManualUiScheduler` و بدون Dispatcher", "رانر تک‌نخی می‌ماند (هیچ تغییری در الگوریتم)"],
      cons: ["کد هم‌زمانی بیشتر (قفل Gate، صف خروجی، شمارنده‌ها)", "لغو داخل یک گام در حال اجرا ممکن نیست؛ باید گام تمام شود (بدهی ۱۴۶)", "Undo/Save باید صبر کنند (`FlushToUi`)"],
      chosen: true,
    },
    {
      name: "راه‌حل ب: برای هر دسته `Task.Run` و `await` در نخ رابط",
      description: "هر `Extend` یک Task. با `await` پشت‌سرهم یا با قفل.",
      pros: ["کد کوتاه‌تر"],
      cons: ["ترتیب بین Taskها بدون صف صریح تضمین نیست", "لغو و ادغام باید دوباره ساخته شود", "هر Task بار زمان‌بندی دارد و هنوز `async void` در رویدادها لازم می‌شود"],
    },
    {
      name: "راه‌حل ج: همه روی نخ رابط، تکه‌تکه با `DispatcherTimer`",
      description: "هر گام را به چند تکه بشکنیم تا Dispatcher وسط آن‌ها رویداد پردازش کند.",
      pros: ["هیچ هم‌زمانی ندارد"],
      cons: ["رانر باید قابل‌توقف باشد (حالت میانی در `Draw`)", "فریم‌ها هنوز می‌پرند"],
    },
  ],
  decision:
    "الف. تنها راه‌حلی است که هم ترتیب و تکرارپذیری (seed) را نگه می‌دارد و هم نخ رابط را آزاد می‌کند. هزینه‌اش پیچیدگی هم‌زمانی است که با تست‌های جهشی و تست فشار مهار شد.",
  design: {
    text: [
      "**چهار قاعده (طراحی ما):** (۱) نقطه حذف یا جابه‌جا نمی‌شود، فقط ادغام. (۲) `Cancel` نسل را بالا می‌برد؛ هر پیام نسل کهنه بدون اجرا کنار می‌رود (به‌جز خود `Cancel`). (۳) نخ پس‌زمینه هیچ شیء رابط یا `UndoStack` را لمس نمی‌کند؛ فرمان Undo را رابط هنگام `Finished` می‌گذارد. (۴) رابط هرگز روی قفل منتظر نمی‌ماند: `Monitor.TryEnter`؛ نخ براش بین گام‌ها اگر خواننده منتظر است تا ۳۴ms (دو فریم) مکث می‌کند تا گرسنگی پیش نیاید.",
      "**چرا ادغام نتیجه را عوض نمی‌کند؟** `End` ضربه را از پیکسل‌های اصلی و نقشه‌ی ضربه دوباره می‌سازد و `Extend` نقطه‌ها را یکی‌یکی به `StrokeSession` می‌دهد؛ دسته‌بندی فقط تعداد صدا زدن `Draw` را تغییر می‌دهد. تست `TheRunner_GivesTheSameEndResult_WhateverTheBatchSize` (اندازه‌ی دسته ۱، ۴، ۷؛ سه براش) این فرض را نشان می‌دهد، و `WorkerResult_EqualsTheDirectRunner_WhateverTheBatching` همان را برای نخ با دسته‌های نامساوی.",
      "**چرا صندوق خروجی و نه فقط `Dispatcher.Invoke`؟** `DrainOutbox` را رابط می‌تواند خودش همین لحظه صدا بزند (`FlushToUi`). پس بعد از `WaitIdle` همه‌ی `Finished`ها بدون انتظار برای Dispatcher اعمال می‌شوند و ترتیب بین «نتیجه‌ی ضربه‌ی ۲» و «Save» محفوظ می‌ماند. `Post(DrainOutbox)` بعدی چیزی پیدا نمی‌کند.",
      "**نرخ ≤ ۶۰Hz:** با تایمر ساخته نشد. دو چیز آن را تأمین می‌کند: فقط یک `DrainOutbox` در انتظار می‌ماند (پرچم)، و نمایش یک بار در هر `CompositionTarget.Rendering` Flush می‌شود. این‌ها ترتیب و حد بالا را می‌دهند؛ روانی واقعی روی ویندوز اندازه‌گیری نشده.",
      "**`IsBusy`:** `pending > 0` یا صندوق خروجی خالی نیست. تا آن زمان Undo/Redo غیرفعال و آینه‌ی Mirror قفل است. اگر فقط «صف خالی» را می‌سنجیدیم، بین پایان کارگر و اجرای `Finished` پنجره‌ای بود که Undo ضربه‌ی قبلی را اجرا می‌کرد و بعد فرمان ضربه‌ی جدید روی تاریخچه‌ی تغییرکرده می‌نشست.",
      "**فرض تأییدنشده:** `SelectionMask` بین نخ رابط و کارگر مشترک می‌شود. در مسیر معمول بعد از `Begin` تغییر نمی‌کند؛ ولی کد `SelectionState` برای حالت «Ctrl+A وسط ضربه» بررسی نشد (بدهی ۱۴۷).",
    ],
    diagram: `  رابط:  PointerDown ─ Check(layer) ─ worker.Begin(...)   PointerMove ─ _pending ─(هر فریم)─ worker.Extend(points)
         PointerUp ─ worker.End()                   Esc ─ worker.Cancel()
                         │ Channel<StrokeMessage>  (نسل = epoch)
  کارگر:  ادغام Points ─ lock(Gate){ runner.Begin/Extend/Tick/End/Cancel } ─ DabTouched ─► مجموعه‌ی کاشی (قفل جدا)
                         │ صندوق خروجی (ConcurrentQueue) + یک Post(DrainOutbox)
  رابط:  DrainOutbox ─► Dirty(کاشی‌ها) / Finished(فرمان Undo) / Cancelled / Faulted
         FlushDisplay ─ TryBeginRead() ─ اگر false: این فریم را رد کن`,
    diagramCaption: "رابط می‌فرستد و می‌خواند؛ کارگر محاسبه می‌کند؛ نتیجه فقط از صندوق خروجی به رابط برمی‌گردد.",
  },
  steps: [
    {
      title: "گام ۱: `Check`، `IUiScheduler` و `StrokeMessage`",
      body: [
        "`CpuStrokeRunner.Check(layer)` تابع محض «آیا می‌شود روی این لایه نقاشی کرد؟» است؛ رابط خودش جواب (و پیام وضعیت) را می‌دهد و `Begin` هم همان را به‌کار می‌برد. `IUiScheduler` تنها چیزی است که Core از رابط می‌شناسد؛ `ManualUiScheduler` دوبل تست است. `StrokeMessage` یک record تغییرناپذیر است؛ قلم قبل از ارسال Clone می‌شود.",
      ],
      files: [
        f("src/PaintApp.Core/App/CpuStrokeRunner.cs", "عوض شد: `Check` (و `DabTouched` از درس ۳۳)."),
        f("src/PaintApp.Core/Threading/IUiScheduler.cs", "فایل جدید."),
        f("src/PaintApp.Core/Threading/StrokeMessage.cs", "فایل جدید."),
      ],
    },
    {
      title: "گام ۲: `StrokeWorker`",
      body: [
        "حلقه‌ی مصرف‌کننده همان الگوی «`WaitToReadAsync` + `TryRead`» مستندات Microsoft Learn است. در هر دور همه‌ی پیام‌های آماده خوانده می‌شود، نسل کهنه رد می‌شود و Points متوالی با یک نسل ادغام می‌شوند. `Process` زیر `Gate` کار می‌کند و استثنا را به `Faulted` تبدیل می‌کند (کارگر زنده می‌ماند). `DabTouched` در دو `DirtyTileSet` با تعویض (swap) جمع می‌شود: کارگر در مجموعه‌ی «جلو» می‌نویسد، رابط مجموعه‌ی «پشت» را می‌خواند و پاک می‌کند؛ هیچ تخصیصی در هر تحویل نیست.",
      ],
      files: [f("src/PaintApp.Core/Threading/StrokeWorker.cs", "فایل جدید.")],
      callouts: [
        { kind: "warn", title: "نکته‌ی هم‌زمانی", text: "`Dispose` کانال را کامل می‌کند و تا ۱۰ ثانیه صبر می‌کند. اگر رابط وسط `Dispose` منتظر `Gate` باشد و کارگر منتظر رابط، بن‌بست می‌شود؛ برای همین کارگر هرگز منتظر رابط نمی‌ماند (فقط صف می‌گذارد)." },
      ],
    },
    {
      title: "گام ۳: پنجره",
      body: [
        "`DispatcherScheduler` فقط `BeginInvoke` است. `CreateDisplay` برای هر سند یک کارگر می‌سازد (شبکه‌ی کاشی همان نمایش). `PointerDown`: `Check` ← `_worker.Begin` ← `_strokeOpen = true`. `FlushStroke`: `_worker.Extend`. `PointerUp`: `_worker.End()`؛ فرمان Undo را `OnStrokeFinished` می‌گذارد. Esc: `_worker.Cancel()`. هر کلیک و هر کلید به‌جز Esc، اگر ضربه‌ای باز نیست، اول `SettleWorker` (یعنی `FlushToUi`) می‌زند تا Save، Undo، تغییر لایه و … همیشه روی سندِ آرام اجرا شوند. `LoadSession` و بستن پنجره هم همین را می‌کنند. `FlushDisplay` با `TryBeginRead` کار می‌کند.",
      ],
      files: [
        f("src/PaintApp.Wpf/DispatcherScheduler.cs", "فایل جدید."),
        f("src/PaintApp.Wpf/MainWindow.Display.cs", "عوض شد: کارگر، رویدادها، `SettleWorker`، `TryBeginRead`."),
        f("src/PaintApp.Wpf/MainWindow.Tools.cs", "عوض شد: Begin/Extend/End/Cancel از کارگر."),
        f("src/PaintApp.Wpf/MainWindow.xaml.cs", "عوض شد: `SettleWorker` در `LoadSession`، کلیک، بستن؛ `StrokeBusy` برای Undo/Redo."),
        f("src/PaintApp.Wpf/MainWindow.Mirror.cs", "عوض شد: تغییر پیش‌فرض آینه وسط ضربه ممنوع."),
      ],
      callouts: [
        { kind: "unverified", title: "آزمایش نشده", text: "فقط ساخت با `-warnaserror` و ۹۳۳ تست Core. روی ویندوز دیده نشد: روانی ضربه با براش ۵۰۰، Esc وسط ضربه، Ctrl+Z بلافاصله بعد از رها کردن ماوس، Save بلافاصله بعد از ضربه، بستن پنجره وسط ضربه، تغییر سند وسط ضربه. `SettleWorker` در `PreviewMouseDown` و `PreviewKeyDown` فرض می‌کند هر عملی با ورودی شروع می‌شود؛ عملیات برنامه‌ای بدون ورودی (مثلاً تایمر خودکار) پوشش داده نشده." },
      ],
    },
    {
      title: "گام ۴: تست‌ها (۱۷ تست؛ تجمعی ۹۳۳)",
      body: [
        "نتیجه‌ی کارگر = رانر مستقیم (۳ براش، ۳ آینه، دسته‌های نامساوی)؛ فرض ادغام (۴ حالت)؛ صف‌های انباشته ادغام می‌شوند و هیچ نقطه‌ای گم نمی‌شود (با نگه‌داشتن `Gate` در تست، انباشتگی قطعی است نه شانسی)؛ `Cancel` کار صف را بدون اجرا دور می‌ریزد (۶ پیام حذف‌شده، صفر `Extend`) و لایه به حالت اول برمی‌گردد؛ ضربه‌ی بعد از لغو درست کار می‌کند؛ نتیجه فقط با اجرای زمان‌بند می‌رسد و تا آن موقع `IsBusy` درست است؛ کاشی‌های تحویلی هر پیکسل نقاشی‌شده را می‌پوشانند؛ استثنای رانر `Faulted` می‌شود و کارگر زنده می‌ماند؛ `Begin` ردشده از `Finished` جواب می‌دهد؛ `Dispose` تکراری؛ خواننده‌ی پرتکرار کارگر را گرسنه نمی‌کند و نتیجه همان است؛ `ManualUiScheduler`.",
        "**جهش دستی (۳ مورد، همه گرفته شد):** ۱) حذف بررسی نسل ← تست لغو شکست. ۲) حذف ادغام ← تست ادغام و تست خواننده شکست (دومی به‌خاطر یک `Assert` وابسته به زمان بود که بعد از این جهش سخت‌گیری کمتر شد؛ دلیل در بدهی ۱۴۹). ۳) حذف `DabTouched` از رانر (هر دو مسیر) ← پنج تست شکست (دو تست کارگر و سه تست نمایش).",
      ],
      files: [f("tests/PaintApp.Core.Tests/StrokeWorkerTests.cs", "فایل جدید.")],
    },
  ],
  changes: [
    "`PaintApp.Core.Threading`: `IUiScheduler`، `ManualUiScheduler`، `StrokeMessage`، `StrokeWorker`. `CpuStrokeRunner.Check`.",
    "پنجره: براش روی نخ پس‌زمینه؛ Undo/Redo/Mirror تا پایان کار کارگر غیرفعال؛ `SettleWorker` پیش از هر کلیک/کلید (به‌جز Esc)؛ نمایش بدون انتظار.",
    "تجمعی: ۹۳۳ تست (۹۱۶ + ۱۷). سه بار پشت‌سرهم اجرا شد: هر بار ۹۳۳ سبز. هیچ درسی حذف نشد.",
  ],
  testing: {
    manual: [
      "(ویندوز، انجام‌نشده) براش ۵۰۰ روی بوم بزرگ؛ ضربه‌ی سریع؛ رابط (منو، زوم با چرخ ماوس) باید در میانه‌ی ضربه پاسخ دهد. این ادعا اندازه‌گیری نشده.",
      "(ویندوز، انجام‌نشده) Esc وسط ضربه‌ی طولانی: لایه به حالت قبل برگردد و Ctrl+Z چیز اضافه‌ای نگیرد.",
      "(ویندوز، انجام‌نشده) ضربه را رها کنید و فوراً Ctrl+Z؛ باید همان ضربه برگردد (نه ضربه‌ی قبلی).",
      "(ویندوز، انجام‌نشده) بستن پنجره وسط ضربه؛ برنامه نباید گیر کند.",
    ],
    automated: ["`StrokeWorkerTests` (۱۳ تست + ۴ حالت Theory برای فرض ادغام)؛ مجموع ۹۳۳ سبز، سه اجرا."],
    commonErrors: [
      { error: "ضربه‌ی لغوشده وسط گام تمام نمی‌شود و لحظه‌ای ادامه می‌یابد", cause: "`Cancel` فقط بین گام‌ها اثر می‌کند", fix: "رفتار مورد انتظار است؛ گام جاری تمام می‌شود، بقیه‌ی صف نادیده گرفته می‌شود." },
      { error: "برنامه هنگام Save گیر می‌کند", cause: "`FlushToUi` از نخ پس‌زمینه صدا زده شده یا کارگر منتظر Gate است که رابط گرفته", fix: "`FlushToUi` فقط روی نخ رابط؛ `TryBeginRead` همیشه با `EndRead` جفت شود (`try/finally`)." },
      { error: "Undo ضربه‌ی تازه را نمی‌گیرد", cause: "`Finished` هنوز اجرا نشده (`IsBusy` درست است)", fix: "`UpdateChrome` بعد از `OnStrokeFinished`؛ دکمه تا آن موقع غیرفعال است." },
    ],
    debug: ["`worker.Stats` (پیام‌ها، `Extend`ها، نقطه‌ها، حذف‌شده‌ها، تحویل‌ها) را در نوار وضعیت یا لاگ ببینید.", "برای یافتن بن‌بست: Debug ← Windows ← Parallel Stacks و نخ `Task` کارگر را ببینید."],
  },
  projectManagement: {
    title: "هم‌زمانی را به چند قاعده‌ی کوچک و قابل‌تست تبدیل کنید",
    points: [
      "هر رفتار هم‌زمان را بدون زمان‌بندی واقعی تست کنید: `ManualUiScheduler`، نگه‌داشتن `Gate` در تست برای انباشته کردن صف، شمارنده‌های `Stats`.",
      "تست‌هایی که به زمان وابسته‌اند (مثل «چند بار خواندن موفق شد») ادعا نشوند؛ فقط ناوردا (invariant) ادعا شود. یک تست این درس به همین دلیل بازنویسی شد.",
      "پیشنهاد HANDOFF (`DropOldest`) را بدون بررسی اجرا نکنید؛ طراحی ما نقطه‌ی ورودی را حذف نمی‌کند.",
    ],
  },
  exercises: [
    { q: "اگر `Cancel` نسل را بالا نمی‌برد و فقط `Cancel` را به صف اضافه می‌کرد چه می‌شد؟", hint: "کارگر هنوز پیام‌های قبل از Cancel را می‌دید.", answer: "همه‌ی Points و End صف قبل از Cancel اجرا می‌شدند، یعنی Esc تا تمام شدن صف اثر نداشت و حتی `Finished` می‌رسید و ضربه‌ی لغوشده Undo-پذیر می‌شد." },
    { q: "چرا `IsBusy` به صندوق خروجی هم نگاه می‌کند؟", answer: "چون بین «کارگر بیکار شد» و «Finished روی نخ رابط اجرا شد» پنجره‌ای هست که Undo باید غیرفعال بماند؛ وگرنه ترتیب تاریخچه خراب می‌شود." },
    { q: "یک راه برای لغو داخل یک گام طولانی `Draw` پیشنهاد دهید.", hint: "`CancellationToken` و بررسی بین ردیف‌های کاشی.", answer: "به `Draw` یک توکن بدهید و بعد از هر کاشی بررسی کنید؛ باید وضعیت نیمه‌کاره برگردانده شود (از `TileSnapshot`). نوشته نشد (بدهی ۱۴۶)." },
  ],
  resources: [
    { title: "Microsoft Learn — Channels (System.Threading.Channels)", url: "https://learn.microsoft.com/en-us/dotnet/core/extensions/channels", kind: "official", verified: true },
    { title: "Microsoft Learn — WriteableBitmap.AddDirtyRect", url: "https://learn.microsoft.com/en-us/dotnet/api/system.windows.media.imaging.writeablebitmap.adddirtyrect", kind: "official", verified: true },
    { title: "Microsoft Learn — Monitor.TryEnter", url: "https://learn.microsoft.com/en-us/dotnet/api/system.threading.monitor.tryenter", kind: "official", verified: false },
    { title: "Microsoft Learn — Dispatcher.BeginInvoke", url: "https://learn.microsoft.com/en-us/dotnet/api/system.windows.threading.dispatcher.begininvoke", kind: "official", verified: false },
  ],
  dotnetNotes: [],
  dotnetNoNewNote: "قابلیت تازه‌ی .NET 10/11 لازم نبود (`Channel<T>` از .NET Core 3.0 هست). صفحه‌ی Channels باز شد: الگوی `WaitToReadAsync`+`TryRead`، رفتار `DropOldest` و اینکه نوشتن در کانال نامحدود همگام است از آن گرفته شد. صفحه‌های `Monitor.TryEnter` و `Dispatcher.BeginInvoke` باز نشد (verified: false).",
};
