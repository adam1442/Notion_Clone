import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson17.code";

const r = String.raw;
/** فایل کامل و کامپایل‌شده‌ی درس (از lesson17.code.ts) با یادداشت اختیاری. */
const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson17: Lesson = {
  id: "17-layers",
  order: 17,
  title: "لایه‌ها: مدل سند، لایه‌ی فعال و ترکیب لایه‌ها",
  subtitle: "هر لایه یک سطح پیکسلی مستقل، `LayerEditor` با Undo، رسم روی لایه‌ی فعال، merge down و ترکیب‌کننده‌ی مرجع CPU + نسخه‌ی GPU (اجرا نشده)",
  minutes: 120,
  tags: ["layers", "compositing", "premultiplied alpha", "source-over", "undo", "LayerStack", "merge down", "opacity", "GL blend"],
  problem: {
    story: [
      "تا درس ۱۶ همه‌چیز روی **یک** بوم کشیده می‌شد. نقاش‌ها کار را روی چند لایه جدا می‌کنند تا بتوانند بخشی را بدون خراب‌کردن بقیه تغییر دهند: پس‌زمینه، خط‌های جوهر، رنگ. لایه یعنی «سطح پیکسلی مستقل + چند ویژگی (دیده‌شدن، شفافیت، قفل) + جای مشخص در ترتیب».",
      "قول مهندسی درس: **انجین براش دست نمی‌خورد.** همان `StrokeSession` و `CpuStrokeRaster` که تا حالا ضربه می‌ساختند، حالا خروجی‌شان را به «لایه‌ی فعال» می‌دهند. اگر برای لایه‌ها لازم می‌شد پارامتر براش را بازنویسی کنیم، معماری درس ۶ و ۱۵ب شکست خورده بود. نتیجه‌ی این بررسی در بخش طراحی آمده است.",
      "فرمول ترکیب و رفتار لایه‌ها در این درس «طراحی ما» است. Photoshop مستندات خودش را دارد، ولی صفحه‌ی راهنمای لایه‌های Adobe با ابزار این محیط باز نشد؛ پس رفتار آن را نه ادعا می‌کنیم و نه با آن مقایسه می‌کنیم. فرمول ریاضی پایه از مشخصات W3C «Compositing and Blending Level 1» خوانده و تأیید شد.",
    ],
    goals: [
      "مدل `Layer` / `LayerStack` / `ILayerSurface` مستقل از GPU.",
      "`LayerEditor`: افزودن، حذف، کپی، جابه‌جایی، تغییر شفافیت/دیده‌شدن/قفل/نام، همه با Undo.",
      "رسم ضربه روی لایه‌ی فعال با همان انجین (بدون تغییر `StrokeSession` و پارامترها) + پاک‌کن.",
      "ترکیب‌کننده‌ی مرجع CPU و نسخه‌ی GPU با همان فرمول.",
      "`MergeDown` به‌صورت یک مرحله‌ی Undo.",
      "تصویر قبل/بعد، ۲۰ تست جدید، و ثبت بدهی‌ها (پیش‌نمایش ضربه، آزادسازی GPU).",
    ],
  },
  prerequisites: ["درس ۳ (`UndoStack`، `PixelPatchCommand`، `IPixelSurface`)", "درس ۵ (شفافیت و Flow، بافر ضربه)", "درس ۱۵ب و ۱۵پ (`StrokeAlphaFilter`، Wet Edges)", "درس ۱۶ (seed ثابت برای تست‌های تکرارپذیر)"],
  solutions: [
    {
      name: "راه‌حل الف: یک بوم واحد و «لایه» فقط یک برچسب",
      description: "همه‌چیز روی یک بافت می‌ماند؛ لایه‌ها فقط نام‌اند.",
      pros: ["هیچ تغییری در رندر لازم نیست"],
      cons: ["لایه‌ی واقعی نیست: پس از رسم نمی‌شود بخشی را جدا کرد یا شفافیتش را عوض کرد", "هدف درس را برآورده نمی‌کند"],
    },
    {
      name: "راه‌حل ب: هر لایه یک سطح پیکسلی؛ ترکیب هنگام نمایش (CPU مرجع + GPU)",
      description: "`ILayerSurface` برای هر لایه. ضربه‌ی تمام‌شده فقط در سطح لایه‌ی فعال ادغام می‌شود. تصویر نهایی از ترکیب لایه‌ها از پایین به بالا به دست می‌آید. چون `ILayerSurface` از `IPixelSurface` ارث می‌برد، `PixelPatchCommand` درس ۳ بدون تغییر برای Undo هر لایه کار می‌کند.",
      pros: ["انجین براش و Undo ضربه بدون تغییر می‌مانند", "ویژگی‌های لایه (شفافیت، دیده‌شدن) بدون دست‌زدن به پیکسل‌ها عوض می‌شوند", "CPU مرجع برای تست و GPU برای سرعت از یک فرمول", "ماسک، گروه و Blend Mode (درس ۱۸) روی همین ساختار سوار می‌شوند"],
      cons: ["حافظه: هر لایه یک بافت کامل (و سایه‌ی تاریخچه‌ی هر لایه، اگر مثل درس ۳ نگه داشته شود)", "ترکیب در هر تغییر باید دوباره انجام شود", "پیش‌نمایش ضربه‌ی زنده باید جایی بین لایه‌ها بنشیند (نقص شناخته‌شده‌ی این درس)"],
      chosen: true,
    },
    {
      name: "راه‌حل پ: لایه = فهرست ضربه‌ها که هنگام نمایش دوباره اجرا می‌شوند (غیرمخرب)",
      description: "به‌جای پیکسل، seed و ورودی ضربه‌ها ذخیره می‌شود و هر بار همه از نو رسم می‌شوند.",
      pros: ["حافظه‌ی کم", "تغییر براش بعد از رسم ممکن می‌شود"],
      cons: ["هزینه‌ی بازپخش با رشد تعداد ضربه‌ها", "هر تغییر انجین ظاهر کارهای قدیمی را عوض می‌کند مگر قالب نسخه‌دار شود", "با Smudge (درس ۲۰) که از پیکسل‌های موجود می‌خواند ناسازگار است"],
    },
  ],
  decision:
    "راه‌حل ب. دلیل اصلی: هزینه‌ی تغییر کمترین است و دو چیز را که قبلاً ساخته‌ایم دست‌نخورده نگه می‌دارد، یعنی انجین براش و `PixelPatchCommand`. راه‌حل پ جذاب است ولی با Smudge و با پایداری ظاهر در طول زمان تضاد دارد. برای ترکیب نیز دو پیاده‌سازی نوشته شد: CPU (مرجع تست‌پذیر، مبنای export) و GPU (یک پاس shader برای هر لایه با blend سخت‌افزاری). مقایسه‌ی عددی این دو هنوز انجام نشده است.",
  design: {
    text: [
      "**بررسی معماری براش (نتیجه‌ی خواندن کد و جدول وضعیت HANDOFF):** نقشه‌ی ده‌گروهی براش در `ParameterSet` و سه نقطه‌ی الحاق درس ۱۵ب (`IInputFilter`، `IHeldDabSource`، `IStrokeAlphaFilter`) جا می‌شود. دو مورد ناقص‌اند و **هر دو به‌خاطر وابستگی‌شان به سیستم‌های بعدی**، نه نقص انجین: «Blend Mode براش» به لایه نیاز دارد و «ساخت براش از انتخاب» به انتخاب (درس ۲۱). برای درس لایه‌ها، درس Refactor جدا لازم نشد، چون لایه‌ها فقط **پس از** پایان ضربه وارد می‌شوند. ریسک ثبت‌شده: فرمول commit اکنون چند نسخه دارد (CPU در `LayerPainter`، shader commit، shader پیش‌نمایش؛ طبق HANDOFF بند ۲۱). افزودن Blend Mode در درس ۱۸ باید با یک Refactor کوچک شروع شود: فرمول را در یک نقطه (و یک قطعه‌ی GLSL مشترک مثل `WetEdgesGlsl`) جمع کنیم.",
      "**مدل:** `Layer` (شناسه، نام، `Visible`، `Opacity` در ۰..۱، `Locked`، `Surface`)، `LayerStack` (فهرست از پایین به بالا؛ اندیس ۰ = پایین‌ترین؛ یک لایه‌ی فعال)، `ILayerSurface` (خواندن/نوشتن پیکسل premultiplied RGBA8). پیاده‌سازی‌ها: `CpuLayerSurface` (ردیف ۰ = بالا) و `GpuLayerSurface` (ترتیب `glReadPixels`، پایین‌به‌بالا). هر سطح فقط توسط خودش خوانده و نوشته می‌شود، پس دو ترتیب هرگز قاطی نمی‌شوند.",
      "**فرمول ترکیب (طراحی ما، بر پایه‌ی W3C §5.1):** برای هر لایه‌ی دیدنی از پایین به بالا: `src = P · Opacity` (رنگ و آلفا هر دو ضرب می‌شوند) و `out = src + dst · (1 − src.a)`. این همان `co = cs + cb × (1 − αs)` مشخصات W3C برای مقادیر premultiplied است. در GL معادلش `glBlendFunc(ONE, ONE_MINUS_SRC_ALPHA)` است. لایه‌ی پنهان یا با `Opacity = 0` رد می‌شود. بازه‌ها: `Opacity ∈ [0,1]` (clamp در setter)، هر مؤلفه‌ی پیکسل ∈ [0,1].",
      "**ترتیب در خط‌لوله و اثر متقابل:** (۱) انجین dabها را می‌سازد (jitter، scatter، رنگ، بافت، دوال، noise همه‌ی پیش از اینجا) ← (۲) بافر ضربه با سقف Opacity ← (۳) فیلترهای آلفای کل ضربه (Wet Edges) ← (۴) ضرب در `brush.Opacity` ← (۵) **ادغام در لایه‌ی فعال**: Paint: `out = s + d(1 − s.a)`؛ Erase: `out = d(1 − s.a)` ← (۶) ترکیب لایه‌ها با Opacity و دیده‌شدن لایه ← (۷) کاغذ. هیچ پارامتر براشی نمی‌داند در کدام لایه است؛ تست `SameSeed_GivesIdenticalPixelsOnAnyLayer` همین را با scatter و jitter زاویه ثابت می‌کند. دو شفافیت متفاوت‌اند: `brush.Opacity` (سقف ضربه، هنگام commit) و `layer.Opacity` (هنگام نمایش، بدون تغییر پیکسل).",
      "**Undo:** هر ویرایش ساختاری یک `IHistoryCommand` است که **شیء** `Layer` را نگه می‌دارد، نه اندیس. لایه‌ی حذف‌شده با پیکسل‌هایش داخل دستور می‌ماند؛ تست `Stroke_History_IsBoundToTheLayer_NotToTheCanvas` ضربه را روی A می‌کشد، A را حذف می‌کند، Undo می‌زند تا A برگردد و بعد ضربه را برمی‌گرداند. `LayerEditor` تنها دروازه‌ی تغییر است تا هیچ ویرایشی از تاریخچه رد نشود. تغییر به مقدار برابر، هیچ مرحله‌ی تاریخچه نمی‌سازد.",
      "**Merge Down (تعریف ما):** پیکسل‌های لایه‌ی پایین می‌شود `(top · top.Opacity) over bottom`؛ نام/شفافیت/دیده‌شدن لایه‌ی پایین می‌ماند و لایه‌ی بالا حذف می‌شود؛ لایه‌ی بالای پنهان چیزی اضافه نمی‌کند. فقط وقتی با تصویر قبل از merge **برابر** است که `Opacity` لایه‌ی پایین ۱ باشد؛ در غیر این‌صورت ظاهر تغییر می‌کند (در حالت کلی بازنمایی دقیق ممکن نیست). این یک انتخاب طراحی است؛ رفتار Photoshop بررسی نشد. تست آن را فقط برای حالت دقیق می‌نویسد. دستور در تاریخچه یک `CompositeCommand` است: پچ پیکسلی + حذف لایه.",
      "**قفل و پنهان:** لایه‌ی قفل‌شده یا پنهان رسم را رد می‌کند و `StrokeCommitStatus` دلیل را برمی‌گرداند تا UI پیام بدهد (انتخاب طراحی ما: نقاش نباید روی چیزی بکشد که نمی‌بیند).",
      "**دقت:** سطح‌ها RGBA8 premultiplied‌اند. در آلفای کم، رنگ premultiplied به ۸ بیت گرد می‌شود و پس از چندین ترکیب خطا جمع می‌شود (تست‌ها تحمل ۲–۳ سطح دارند). RGBA16F برای درس بهینه‌سازی (۲۶) کنار گذاشته شد.",
      "**هشدارهای شناخته‌شده:** (الف) `UndoStack` هنگام حذف قدیمی‌ترین مرحله `Dispose` نمی‌کند؛ بافت GPU لایه‌ی حذف‌شده تا پایان برنامه می‌ماند (نشتی). (ب) پیش‌نمایش ضربه‌ی زنده روی تصویر ترکیب‌شده کشیده می‌شود و هنگام رسم روی لایه‌ی میانی **بالای** لایه‌های رویی دیده می‌شود تا commit. (ج) هر لایه یک سایه‌ی تاریخچه می‌خواهد؛ حافظه دو برابر می‌شود. (د) هیچ‌کدام از کد GPU/WPF اجرا نشده است.",
    ],
    diagram: r`
 StrokeSession -> dabs -> CpuStrokeRaster / StrokePainter   (engine: unchanged since lesson 16)
                              |  ToPremultiplied(brush.Opacity)
                              v
                   LayerPainter.Commit(activeLayer)  --Paint: s + d(1-s.a) | Erase: d(1-s.a)-->  Layer.Surface
                              |                                                                     ^
                              +--> PixelPatchCommand (lesson 3, unchanged) ---> UndoStack ---------+

 LayerStack  [0 = bottom] ... [n-1 = top]            LayerEditor -> Add / Delete / Duplicate / Move / Opacity / Visible / Lock / Rename
        |                                                          every change = one IHistoryCommand
        v   for layer in bottom..top:  if visible and opacity > 0:  out = P*opacity + out*(1 - P.a*opacity)
   LayerCompositor (CPU reference)  ==  GpuLayerCompositor (ONE, ONE_MINUS_SRC_ALPHA)   -> flattened canvas -> paper
`,
    diagramCaption: "جریان ضربه تا لایه‌ی فعال و جریان ترکیب لایه‌ها. انجین براش و `PixelPatchCommand` تغییر نکرده‌اند.",
  },
  steps: [
    {
      title: "گام ۱ — مدل لایه و پشته‌ی لایه‌ها",
      body: ["`ILayerSurface` همان `IPixelSurface` درس ۳ است با ابعاد و خواندن. `Layer` یک شیء با هویت است؛ `LayerStack` فقط ساختار را عوض می‌کند و از Undo خبر ندارد. قاعده‌ی لایه‌ی فعال هنگام حذف: لایه‌ی پایینی، یا بالایی اگر پایین‌ترین حذف شد."],
      files: [f("src/PaintApp.Core/Layers/Layer.cs", "جدید"), f("src/PaintApp.Core/Layers/LayerStack.cs", "جدید")],
    },
    {
      title: "گام ۲ — سطح CPU و ترکیب‌کننده‌ی مرجع",
      body: ["سطح مرجع در حافظه و تابع `Over`. `FlattenPixel` از پایین به بالا ترکیب می‌کند و `ToRgba` روی کاغذ می‌گذارد. این کد همان فرمولی است که shader GPU باید تکرار کند."],
      files: [f("src/PaintApp.Core/Layers/CpuLayerSurface.cs", "جدید"), f("src/PaintApp.Core/Layers/LayerCompositor.cs", "جدید")],
      figures: [{ src: "figures/l17-layers.png", alt: "سه لایه با شفافیت ۱۰۰٪ و پس از جابه‌جایی ترتیب و ۳۵٪ کردن تپه‌ها", caption: "چپ: کاغذ، تپه‌های آبی، جوهر قرمز، همه ۱۰۰٪. راست: همان سه لایه پس از آن‌که جوهر زیر تپه‌ها رفت و تپه‌ها ۳۵٪ شدند؛ قرمز از زیر آبیِ نیمه‌شفاف دیده می‌شود. هیچ پیکسلی دست نخورده است (مرجع CPU)." }],
    },
    {
      title: "گام ۳ — دستورهای تاریخچه و `LayerEditor`",
      body: ["پنج دستور کوچک و یک دروازه. نکته‌ی دقت: دستورها پس از اعمال ساخته می‌شوند (قانون درس ۳). `RemoveLayerCommand` حافظه‌ی پیکسل‌های نگه‌داشته‌شده را در `SizeInBytes` اعلام می‌کند تا سقف حافظه‌ی تاریخچه درست کار کند."],
      files: [f("src/PaintApp.Core/Layers/LayerCommands.cs", "جدید"), f("src/PaintApp.Core/Layers/LayerEditor.cs", "جدید")],
    },
    {
      title: "گام ۴ — رسم روی لایه‌ی فعال",
      body: ["تنها تغییر در فایل موجود: `CpuStrokeRaster.ToPremultiplied(opacity)`؛ همان منطق آلفای `ToRgba` (سقف، فیلتر Wet Edges) ولی با خروجی premultiplied. `LayerPainter.Commit` پیکسل‌های «قبل» را می‌خواند، «بعد» را حساب می‌کند و `PixelPatchCommand` موجود را برمی‌گرداند."],
      files: [f("src/PaintApp.Core/Preview/CpuStrokeRaster.cs", "تغییر: متد ToPremultiplied اضافه شد؛ بقیه‌ی فایل مثل درس ۱۶"), f("src/PaintApp.Core/Layers/LayerPainter.cs", "جدید")],
    },
    {
      title: "گام ۵ — Merge Down",
      body: ["یک مرحله‌ی Undo از دو دستور. تعریف و محدودیت (Opacity لایه‌ی پایین ≠ ۱) در بخش طراحی آمده است."],
      files: [f("src/PaintApp.Core/Layers/CpuLayerMerge.cs", "جدید")],
    },
    {
      title: "گام ۶ — نسخه‌ی GPU (اجرا نشده)",
      body: ["`GpuLayerSurface` همان خواندن/نوشتن `CanvasHistorySurface` را برای یک بافت دارد. `GpuLayerCompositor` برای هر لایه یک quad می‌کشد؛ shader فقط `texture * uOpacity` می‌دهد و blend سخت‌افزاری `ONE, ONE_MINUS_SRC_ALPHA` عمل «over» را انجام می‌دهد."],
      files: [f("src/PaintApp.Rendering/GpuLayerSurface.cs", "جدید"), f("src/PaintApp.Rendering/GpuLayerCompositor.cs", "جدید")],
      callouts: [
        { kind: "unverified", title: "اجرا نشده", text: "این دو فایل فقط روی لینوکس کامپایل شدند (با `-warnaserror`). جهت y در `GlY`، ترتیب quad، رفتار `glBlendFunc` با بافت‌های premultiplied و برابری عددی با ترکیب‌کننده‌ی CPU روی هیچ GPU آزموده نشده است." },
        { kind: "warn", title: "نشتی منبع GPU", text: "`UndoStack` منابع را آزاد نمی‌کند. لایه‌ای که حذف شد و بعد تاریخچه‌اش حذف شد، بافت GL را نگه می‌دارد. راه‌حل (رویداد `Evicted` در `UndoStack` + `Dispose`) در تمرین ۴ آمده است." },
      ],
    },
    {
      title: "گام ۷ — UI و سیم‌کشی",
      body: ["`LayerPanel` فهرست (بالاترین لایه اول)، دکمه‌ها و اسلایدر شفافیت دارد. اسلایدر فقط هنگام رها شدن یک مرحله‌ی تاریخچه می‌سازد، نه به‌ازای هر حرکت ماوس. اتصال به `CanvasRenderer` و `StrokePainter` عمداً در کد انجام نشد؛ مراحل آن در فایل نمایشی آمده است."],
      files: [f("src/PaintApp.Wpf/Panels/LayerPanel.xaml", "جدید"), f("src/PaintApp.Wpf/Panels/LayerPanel.xaml.cs", "جدید"), f("commands/17-wiring.txt", "راهنمای سیم‌کشی دستی (اجرا نشده)")],
      callouts: [{ kind: "unverified", title: "اجرا نشده", text: "`LayerPanel` فقط کامپایل شد و در `MainWindow.xaml` میزبانی نشده است. اتصال `CanvasRenderer`/`StrokePainter` به لایه‌ی فعال انجام نشده؛ پس **برنامه‌ی WPF هنوز با لایه‌ها کار نمی‌کند** و فقط Core تست‌شده است." }],
    },
    {
      title: "گام ۸ — تست‌ها و ابزار تصویر",
      body: ["۲۰ تست: ترکیب (مقادیر معلوم، شفافیت، پنهان/ترتیب، کاغذ)، ساختار پشته و لایه‌ی فعال، Add/Delete/Duplicate/Move/Property با Undo/Redo، رسم فقط روی لایه‌ی فعال، تاریخچه‌ی وابسته به لایه، پاک‌کن، قفل/پنهان، seed یکسان روی هر لایه، سازگاری با مسیر قدیمی `ToRgba`، سقف Opacity براش، و سه تست merge. `Program.cs` اکنون تصویرهای خام (`RawFigure`) را هم می‌پذیرد."],
      files: [f("tests/PaintApp.Core.Tests/LayerTests.cs", "جدید"), f("tools/PaintApp.Preview/Figures17.cs", "جدید"), f("tools/PaintApp.Preview/Program.cs", "تغییر: RawFigure و حلقه‌ی خروجی تصویر خام")],
      callouts: [{ kind: "info", title: "یک شکست آموزنده", text: "اولین اجرای تست `SingleLayer_MatchesTheOldReferenceRaster` با اختلاف ۶۲ سطح شکست خورد. علت کد نبود: `ToRgba` قدیمی Opacity براش را عمداً اعمال نمی‌کند (درس ۵ آن را هنگام commit می‌گذارد) ولی آن تست Opacity=۰٫۷ داشت. تست اصلاح شد (Opacity=۱)، و اثر Opacity در تست جدا (`BrushOpacity_LimitsTheLayerAlpha`) پوشش یافت." }],
    },
  ],
  changes: [
    "جدید: پوشه‌ی `Core/Layers` (هشت فایل)، `Rendering/GpuLayerSurface` و `GpuLayerCompositor`، `Wpf/Panels/LayerPanel`.",
    "تغییر: `CpuStrokeRaster` (یک متد اضافه شد)، `Preview/Program.cs` (خروجی تصویر خام).",
    "بدون تغییر: `StrokeSession`، `ParameterSet`، همه‌ی پارامترهای براش، `UndoStack`، `PixelPatchCommand`.",
    "تست: ۲۴۴ ← ۲۶۴.",
  ],
  testing: {
    manual: [
      "(ویندوز، آزمایش نشده؛ پس از سیم‌کشی) دو لایه بسازید، روی هر کدام چیزی بکشید، شفافیت لایه‌ی پایین را کم کنید؛ لایه‌ی بالا نباید تغییر کند.",
      "(آزمایش نشده) روی لایه‌ی میانی ضربه بکشید و ببینید پیش‌نمایش بالای لایه‌ی رویی دیده می‌شود و پس از رها کردن درست می‌شود (نقص شناخته‌شده).",
      "(آزمایش نشده) حذف لایه، Undo، Undo ضربه‌ی قبلی همان لایه.",
    ],
    automated: [
      "`LayerTests` (۲۰ تست) مطابق گام ۸. مجموع: ۲۶۴ تست اجراشده، همه موفق (عدد از `verification.json`).",
      "ساخت با `-warnaserror` برای WPF، Rendering و ابزار تصویر موفق بود.",
    ],
    commonErrors: [
      { error: "Undo پس از حذف لایه ضربه را روی لایه‌ی دیگری برمی‌گرداند", cause: "دستور اندیس یا شناسه را نگه داشته نه خود لایه.", fix: "دستورها شیء `Layer` را نگه می‌دارند (تست تاریخچه)." },
      { error: "رنگ لایه‌ی نیمه‌شفاف تیره/روشن‌تر از انتظار می‌شود", cause: "رنگ straight با فرمول premultiplied ترکیب شد.", fix: "سطح‌ها premultiplied‌اند و `Opacity` هم رنگ هم آلفا را ضرب می‌کند." },
      { error: "هر حرکت اسلایدر یک مرحله‌ی Undo می‌سازد", cause: "فرمان در `ValueChanged` ثبت شده.", fix: "ثبت هنگام رها کردن (`PreviewMouseUp`/`KeyUp`) مثل `LayerPanel`." },
      { error: "`NotSupportedException` در ترکیب‌کننده‌ی CPU", cause: "لایه‌ی GPU به ترکیب‌کننده‌ی CPU داده شد.", fix: "برای GPU از `GpuLayerCompositor` استفاده کنید." },
    ],
    debug: [
      "برای یافتن خطای ترکیب، `FlattenPixel` را روی یک پیکسل چاپ کنید و با محاسبه‌ی دستی `src + dst(1-src.a)` مقایسه کنید.",
      "برای مقایسه‌ی آینده‌ی GPU/CPU: یک سند ثابت با seed ثابت بسازید و هر دو را با `ReadPixels` مقایسه کنید (درس ۲۶).",
    ],
  },
  projectManagement: {
    title: "تغییر بزرگ با کمترین لمس کدهای قدیمی",
    points: [
      "**ADR-0016**: «لایه = سطح پیکسلی مستقل؛ ترکیب در زمان نمایش؛ Undo با `PixelPatchCommand` روی سطح لایه». پیامد: حافظه‌ی بیشتر، اما انجین دست‌نخورده.",
      "**بدهی‌ها**: نشتی منبع GPU در تاریخچه؛ پیش‌نمایش ضربه روی لایه‌ی میانی؛ سایه‌ی تاریخچه‌ی هر لایه؛ سیم‌کشی `CanvasRenderer`/`StrokePainter`؛ merge برای GPU؛ فرمول commit در چند نسخه (باید در ۱۸ جمع شود).",
      "**قرارداد برای درس ۱۹ (ذخیره)**: ترتیب لایه‌ها پایین ← بالا، آلفای premultiplied، `Opacity`/`Visible`/`Locked`/`Name` و `Id` باید ذخیره شوند؛ `Id` پایدار است.",
    ],
    example: {
      path: "commands/17-git.sh",
      lang: "bash",
      snippetOnly: true,
      code: r`
git switch -c feature/17-layers
git add -A && git commit -m "feat(core): layer model, stack, cpu compositor"
git add -A && git commit -m "feat(core): LayerEditor with undo, LayerPainter, merge down"
git add -A && git commit -m "feat(render): GpuLayerSurface and GpuLayerCompositor (not run)"
git add -A && git commit -m "feat(wpf): LayerPanel (not wired)"
git tag lesson-17
`,
    },
  },
  exercises: [
    {
      q: "چرا `Opacity` لایه هم رنگ و هم آلفا را ضرب می‌کند؟",
      answer: "چون پیکسل premultiplied است (`c = C·α`). ضرب فقط آلفا رنگ را درست نمی‌کند. با ضرب هر دو، `src = (C·α)·o` برابر `C·(α·o)` می‌شود که همان «آلفای جدید α·o با همان رنگ» است.",
    },
    {
      q: "`MergeDown` وقتی `Opacity` لایه‌ی پایین ۰٫۵ است چه می‌کند و چرا تصویر عوض می‌شود؟",
      hint: "تصویر قبل: `(T·ot) over (B·0.5)`. تصویر بعد: `((T·ot) over B)·0.5`.",
      answer: "جمله‌ی `T·ot` در حالت اول ۱× وارد می‌شود ولی در حالت دوم ۰٫۵×. یک راه: هنگام merge اگر `Opacity` پایین ≠ ۱ باشد، آن را در پیکسل‌های پایین «بپزیم» و `Opacity` را ۱ کنیم. ظاهر ثابت می‌ماند ولی بعداً نمی‌توان شفافیت را برگرداند. (آزمایش نشده)",
    },
    {
      q: "قفل آلفا (Lock Transparent Pixels) را چگونه اضافه می‌کنید؟",
      hint: "در `LayerPainter.Commit` آلفای مقصد را ثابت نگه دارید.",
      answer: "با ویژگی `AlphaLocked` در `Layer` و در Paint: `out.rgb = d.rgb·(1 − s.a·k) + s.rgb·...` با `out.a = d.a`، که `k` بر پایه‌ی `d.a` است؛ در Erase چیزی تغییر نکند. فرمول دقیق را طراحی و با تست بنویسید. (آزمایش نشده؛ رفتار Photoshop بررسی نشد)",
      answerCode: r`
// sketch (untested): keep destination alpha, paint only where there is something
// premultiplied: result.rgb = lerp(d.rgb, s.rgb / max(s.a, eps) * d.a, s.a);  result.a = d.a;
`,
    },
    {
      q: "چطور نشتی منبع GPU لایه‌ی حذف‌شده را می‌بندید؟",
      hint: "`UndoStack` باید بگوید کدام دستور از تاریخچه حذف شد.",
      answer: "به `UndoStack` رویداد `Evicted(IHistoryCommand)` اضافه کنید (هنگام حذف از ابتدا، و هنگام پاک‌شدن شاخه‌ی redo). `RemoveLayerCommand` یک `IDisposable` اختیاری باشد و `LayerEditor` در این رویداد سطحِ لایه را اگر دیگر در پشته نیست `Dispose` کند. (آزمایش نشده)",
    },
    {
      q: "پیش‌نمایش ضربه را در جای درست پشته چگونه می‌گذارید؟",
      answer: "در `GpuLayerCompositor.Flatten` هنگام رسیدن به لایه‌ی فعال، به‌جای کشیدن مستقیم آن، `(layer + overlay)` را در یک بافت میانی ترکیب و آن را بکشید. برای لایه‌های بالاتر ادامه دهید. هزینه: یک پاس اضافه. (آزمایش نشده)",
    },
  ],
  resources: [
    { title: "Compositing and Blending Level 1 — W3C (خوانده شد: §5.1 فرمول simple alpha compositing با مقادیر premultiplied، §9 Porter-Duff، §10 blend modeها)", url: "https://www.w3.org/TR/compositing-1/", kind: "official", verified: true },
    { title: "Blending — OpenGL Wiki، Khronos (در این نوبت باز نشد؛ از نوبت‌های قبل با نتیجه‌ی جست‌وجو)", url: "https://www.khronos.org/opengl/wiki/Blending", kind: "official", verified: false },
    { title: "Photoshop: درباره‌ی لایه‌ها — Adobe (آدرس باز نشد؛ رفتار Photoshop بررسی نشد)", url: "https://helpx.adobe.com/photoshop/using/layers.html", kind: "official", verified: false },
  ],
  dotnetNotes: [],
  dotnetNoNewNote: "این درس قابلیت تازه‌ای از .NET 10/11 به کار نبرد. از `field` در setter (C# 14) مثل درس‌های قبل و از collection expression (`[a, b]`) استفاده شد؛ هیچ‌کدام برای این درس ضروری نبودند و صفحه‌ی مستندات آن‌ها در این نوبت خوانده نشد.",
};
