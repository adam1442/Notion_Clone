import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson18b.code";

const r = String.raw;
/** فایل کامل و کامپایل‌شده‌ی درس (از lesson18b.code.ts) با یادداشت اختیاری. */
const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson18b: Lesson = {
  id: "18b-groups-masks",
  order: 18.1,
  title: "گروه، Pass Through و ماسک لایه",
  subtitle:
    "درخت لایه‌ها (`ILayerNode`، `LayerGroup`، `LayerTree`)، گروه ایزوله و Pass Through با فرمول «طراحی ما»، ماسک لایه و گروه به‌عنوان یک سطح معمولی (نقاشی روی ماسک بدون کد تازه‌ی Undo)، `LayerTreeEditor` با یک فرمان Memento برای همه‌ی ویرایش‌های ساختاری، و دوقلوی GPU (اجرا نشده)",
  minutes: 130,
  tags: ["group", "Pass Through", "layer mask", "isolated group", "layer tree", "Memento", "undo", "W3C compositing", "premultiplied alpha", "GPU"],
  problem: {
    story: [
      "تا درس ۱۸ لایه‌ها یک فهرست تخت بودند و هر لایه فقط با «شفافیت» و «مود» روی بقیه می‌نشست. نقاش واقعی دو چیز دیگر می‌خواهد: (۱) **گروه** برای سازمان‌دادن ده‌ها لایه و برای اعمال یک شفافیت یا مود روی «مجموعه»، و (۲) **ماسک** برای پنهان‌کردن بخشی از لایه بدون پاک‌کردن پیکسل‌ها (غیرمخرب).",
      "ایراد ساختاری: فهرست تخت (`LayerStack`) نمی‌تواند تودرتو باشد، و فرمول `FlattenPixel` قدیمی هر لایه را مستقیم روی نتیجه‌ی قبلی می‌گذارد. گروه یعنی دو رفتار متفاوت: یا فقط یک پوشه است (فرزندها مستقیم روی زیرین ترکیب می‌شوند) یا اول فرزندها با هم ترکیب می‌شوند و نتیجه یک تصویر واحد با شفافیت و مود خودش است. Photoshop اولی را «Pass Through» می‌نامد و پیش‌فرض گروه است.",
      "**بررسی معماری براش (پیش از درس).** با خواندن کد درس ۱۸ نتیجه شد پارامترهای گروه ۱ تا ۱۰ نقشه‌ی راه (شکل نوک تا پریست و Blend Mode) با `ParameterSet` و نقطه‌های الحاق جا می‌شوند و این درس به هیچ‌کدام دست نمی‌زند؛ پس درس Refactor لازم نشد. دو استثنا که هنوز ❌ هستند در جدول HANDOFF آمده‌اند: «ساخت براش از انتخاب» (وابسته به درس ۲۱ انتخاب) و موارد Photoshop که هرگز ادعای پیاده‌سازی‌شان نشد (Brush Projection، Initial Direction، Stylus Wheel). یک بدهی تازه ثبت شد: `LayerPainter.Commit` مقصدش `Layer` است، پس **نقاشی با براش روی ماسک** هنوز وصل نیست (در این درس ماسک با `Fill` و `PixelPatchCommand` در تست ویرایش می‌شود؛ تمرین ۴).",
      "**هشدار صداقت.** رفتار Photoshop (Pass Through پیش‌فرض گروه، سفید=نمایش/سیاه=پنهان، غیرفعال‌کردن ماسک) فقط از **متن خلاصه‌ی نتیجه‌های جست‌وجو** از صفحه‌های Adobe و وبلاگ Julieanne Kost خوانده شد؛ خود صفحه‌ی `helpx.adobe.com` با ابزار این محیط باز نشد (`verified: false`). فرمول Pass Through با شفافیت کمتر از ۱۰۰٪، تعریف روشنایی ماسک و ApplyMask **«طراحی ما»**‌اند و با Photoshop مقایسه نشده‌اند. فرمول ترکیب ایزوله و «ناوردایی گروه» از W3C Compositing Level 1 (§8) در همین نوبت خوانده شد.",
    ],
    goals: [
      "`ILayerNode` (مشترک لایه و گروه)، `LayerGroup` (با `PassThrough`)، `LayerMask` و `LayerTree` (درخت، `ParentOf`، `Move` با جلوگیری از دور).",
      "`TreeCompositor` (مرجع CPU): گروه ایزوله، گروه Pass Through، ماسک، شفافیت تودرتو.",
      "`LayerTreeEditor`: افزودن/حذف/جابه‌جایی/Group/Ungroup و ماسک (افزودن، حذف، غیرفعال، Apply) با Undo؛ همه‌ی ویرایش‌های ساختاری با **یک** نوع فرمان (`ChildrenSnapshotCommand`).",
      "`GpuTreeCompositor` (فقط کامپایل) و شیدر ماسک/Mix.",
      "۳۴ تست جدید (۳۰۷ ← ۳۴۱) و دو تصویر.",
      "UI درخت لایه (TreeView و XAML) **عمداً در این درس نیست**؛ بدهی ثبت‌شده در HANDOFF.",
    ],
  },
  prerequisites: ["درس ۱۸ (Blend Mode؛ `PixelCompositor.Composite`)", "درس ۱۷ و ۱۷ب (لایه‌ها، `ILayerSurface`، نقطه‌ی commit)", "درس ۳ (`PixelPatchCommand`، `UndoStack`)"],
  solutions: [
    {
      name: "راه‌حل الف: فهرست تخت با `GroupId` و عمق برای هر لایه",
      description: "`LayerStack` همان فهرست تخت می‌ماند؛ هر لایه یک `ParentId`/`Depth` می‌گیرد و رندر با شمارش عمق ساخته می‌شود (روشی که برخی قالب‌های فایل استفاده می‌کنند).",
      pros: ["تغییر کم در `LayerStack` و `LayerPanel`", "ترتیب نمایش و ذخیره ساده است"],
      cons: ["هر عملیات (جابه‌جایی گروه، حذف گروه) باید «بازه‌ی فرزندان» را از روی عمق بسازد؛ اشتباه off-by-one محتمل است", "ایزوله‌کردن و بازگشت در رندر دشوارتر از پیمایش بازگشتی است", "گروه خالی یا گروه تودرتو با ماسک روی فهرست تخت ناجور است"],
    },
    {
      name: "راه‌حل ب: درخت با `ILayerNode` و یک فرمان Memento (انتخابی)",
      description: "لایه و گروه یک رابط مشترک دارند؛ `LayerGroup` فهرست فرزندان دارد. رندر یک تابع بازگشتی است. هر ویرایش ساختاری، فهرست فرزندان گروه‌های تغییرکرده را «قبل و بعد» نگه می‌دارد.",
      pros: ["رندر و ماسک یک تعریف بازگشتی ساده‌اند؛ با تست قابل اثبات", "Undo برای افزودن، حذف، جابه‌جایی، Group و Ungroup یک کلاس است", "افزودن ویژگی جدید به گره = یک عضو در `ILayerNode` + یک ضریب در `Amount`"],
      cons: ["`LayerStack` و `LayerEditor` (درس ۱۷) هنوز فهرست تخت‌اند و باید در درس ذخیره/UI به درخت مهاجرت کنند (بدهی)", "پیدا کردن والد با جست‌وجو `O(n)` است (برای ده‌ها لایه کافی)", "گروه‌های عمیق روی GPU چند بافت اضافه می‌خواهند"],
      chosen: true,
    },
    {
      name: "راه‌حل پ: گروه = ادغام (flatten) به یک لایه",
      description: "«Group» همان `Merge` است: لایه‌های انتخاب‌شده به یک لایه‌ی پیکسلی تبدیل می‌شوند.",
      pros: ["ساده‌ترین رندر؛ هیچ ساختار جدیدی نیست"],
      cons: ["مخرب است؛ نمی‌توان فرزندان را بعداً ویرایش کرد", "هدف «سازمان‌دهی» و «اعمال یک شفافیت روی مجموعه‌ی قابل‌ویرایش» برآورده نمی‌شود"],
    },
  ],
  decision:
    "راه‌حل ب. درخت، رندر بازگشتی را طبیعی می‌کند و فرمول ایزوله/Pass Through را مستقیم از تعریف می‌خواند. فرمان Memento (فهرست فرزندان قبل و بعد) باعث می‌شود Undo هیچ‌وقت با منطق «اجرا» ناسازگار نشود، چون خودِ اجرا هم با `Redo()` همان فرمان انجام می‌شود. ماسک هم عمداً یک `ILayerSurface` معمولی است تا براش و Undo موجود (`PixelPatchCommand`) بدون کد تازه روی آن کار کنند؛ هزینه‌اش ۴ بایت به‌ازای هر پیکسل ماسک است (یک بافت R8 در درس ۲۶ ۴ برابر کم‌مصرف‌تر می‌شود).",
  design: {
    text: [
      "**تعریف.** *گروه*: گره‌ای با فهرست فرزندان (پایین به بالا). *ایزوله*: فرزندان ابتدا روی پس‌زمینه‌ی شفاف با هم ترکیب می‌شوند و نتیجه با شفافیت، مود و ماسک گروه روی زیرین می‌نشیند. *Pass Through*: گروه فقط پوشه است؛ فرزندان روی خودِ زیرین ترکیب می‌شوند (مود یک فرزند می‌تواند با لایه‌ی زیر گروه ترکیب شود). *ماسک*: یک سطح هم‌اندازه‌ی سند؛ هر پیکسلش مقدار «دیده‌شدن» همان نقطه را می‌دهد.",
      "**فرمول‌ها (طراحی ما، بازه‌ی همه‌چیز ۰ تا ۱، رنگ‌ها premultiplied).** برای گره با شفافیت `o` و ماسک `m(x,y)`: `k = o · m`، و `m = Luma(پیکسل ماسک)` که `Luma = 0.2126R + 0.7152G + 0.0722B` روی رنگ premultiplied است؛ ماسک غیرفعال یا نبودنش یعنی `m = 1`. لایه: `out = Composite(mode, pixel·k, out)`. گروه ایزوله: `g = ترکیب فرزندان روی شفاف`، `out = Composite(group.BlendMode, g·k, out)`. گروه Pass Through: `full = ترکیب فرزندان روی out`، `out = lerp(out, full, k)`. نتیجه‌ی مهم: با `k = 1` گروه Pass Through هیچ اثری ندارد (فرزندان انگار پوشه نیست)، با `k = 0` گره حذف است.",
      "**چرا lerp برای Pass Through؟** W3C فقط می‌گوید برای ایزوله‌کردن (شفافیت/ماسک/مود) باید گروه ایزوله شود؛ برای Pass Through با شفافیت فرمول عمومی ندارد و فرمول داخلی Photoshop منتشر نشده. lerp ساده‌ترین تعریفی است که دو شرط را برآورده می‌کند: `k = 0` ⇒ بوم دست‌نخورده، `k = 1` ⇒ اثر کامل فرزندان؛ و چون روی رنگ premultiplied است آلفا هم درست مخلوط می‌شود. **این تعریف ما است و با Photoshop مقایسه نشده.**",
      "**ناوردایی گروه (W3C §8.1، خوانده‌شده).** متن: «Adding or removing grouping with default attributes shall not show visual differences». یعنی با مود Normal و شفافیت ۱، گروه‌بندی (هم Pass Through و هم ایزوله) تصویر را عوض نمی‌کند، چون Over شرکت‌پذیر است. تست `GroupInvariance_…` همین را با ۲۰ seed و پیکسل‌های تصادفی (آلفای تصادفی، شفافیت تصادفی) نشان می‌دهد. با مود غیر Normal یا شفافیت کمتر از ۱ ناورداییِ گروه **برقرار نیست**؛ مثال: Multiply داخل گروه Pass Through با زیرین ضرب می‌شود، اما داخل گروه ایزوله با پس‌زمینه‌ی «شفاف» ضرب می‌شود و نتیجه خودِ رنگ است؛ تست `PassThrough_LetsAChildMultiply…`).",
      "**ترتیب در خط‌لوله و اثر متقابل.** هر پیکسل: (۱) پیکسل لایه (یا نتیجه‌ی ایزوله‌ی گروه)، (۲) × شفافیت و ماسک، (۳) مود (درس ۱۸) روی زیرین. مود **براش** (`StrokeBlend`) فقط هنگام commit روی سطح لایه (یا ماسک) اثر می‌گذارد و به این درس ربطی ندارد؛ مود **گره** در ترکیب نمایش اعمال می‌شود. ماسک روی لایه، شفافیت و پیکسل‌های لایه را عوض نمی‌کند (تست `PaintingOnTheMask…`). `Ungroup` شفافیت/ماسک/مود گروه را از دست می‌دهد و فقط وقتی تصویر را حفظ می‌کند که گروه ویژگی‌های پیش‌فرض داشته باشد.",
      "**Random و seed.** خود این درس تصادفی ندارد. تست ناوردایی از `new Random(seed)` برای ۱ تا ۲۰ استفاده می‌کند تا پیکسل‌ها قطعی و تکرارپذیر باشند. شناسه‌ی گره `Guid.NewGuid()` است و روی تصویر اثر ندارد؛ برای ذخیره‌ی پایدار در درس ۱۹ ترتیب فرزندان (نه Guid) معیار است.",
      "**دو پیاده‌سازی و مقایسه.** CPU (`TreeCompositor`): هر پیکسل جداگانه، بازگشتی، بدون بافت میانی؛ ساده، قطعی و مرجع تست، ولی کند برای تمام بوم. GPU (`GpuTreeCompositor`): هر گره یک quad؛ گروه ایزوله = یک بافت کار؛ Pass Through = دو کپی (پایه و کار) و یک پاس `mix`. حافظه‌ی GPU تقریباً `۲ × عمق` بافت هم‌اندازه‌ی بوم است. دلیل انتخاب هر دو: CPU برای درستی و Undo/ذخیره/Export، GPU برای نمایش زنده؛ مقایسه‌ی عددی‌شان درس ۲۶ است.",
      "**افزودن ویژگی جدید به گره بدون بازنویسی.** یک عضو در `ILayerNode` و پیاده‌سازی در `Layer`/`LayerGroup`، یک ضریب در `TreeCompositor.Amount` (و یک uniform در شیدر)، و یک `Set(...)` در `LayerTreeEditor` (Undo رایگان). هیچ‌کدام `ChildrenSnapshotCommand` یا درخت را عوض نمی‌کنند.",
      "**کارایی.** `ParentOf` و `Contains` پیمایش خطی‌اند (کافی برای ده‌ها گره). `TreeCompositor.FlattenPixel` برای هر پیکسل کل درخت را می‌پیماید و فقط مرجع است؛ مسیر محصول GPU است. حافظه‌ی Undo: حذف یک زیردرخت اندازه‌ی پیکسل‌هایش (لایه‌ها و ماسک‌ها) را به `SizeInBytes` می‌دهد؛ بقیه‌ی ویرایش‌ها ۰.",
    ],
    diagram: r`
 LayerTree.Root (isolated, ignores its own opacity/mask)
   |- Layer  "Paper"                  Normal
   |- Group  "Shading"  PassThrough   o=1       <- only a folder
   |     '- Layer "Shadow"  Multiply  mask?
   '- Group  "Hair"     isolated      o=0.5  Normal  mask?

 k(node,x,y) = node.Opacity * (mask enabled ? Luma(mask.Pixel(x,y)) : 1)

 Layer            : out = Composite(mode, pixel*k, out)
 Group isolated   : g   = Children over TRANSPARENT ;  out = Composite(group.Mode, g*k, out)
 Group PassThrough: full = Children over out         ;  out = lerp(out, full, k)       (design ours)

 Undo:  one command ChildrenSnapshotCommand { (group, before[], after[]) ... }   apply = command.Redo()
 GPU :  PassThrough -> copy target to BASE and WORK, draw children into WORK, then out = mix(BASE, WORK, k)
        isolated    -> clear WORK(depth+1), draw children, then draw WORK like a layer (mode, opacity, mask)
`,
    diagramCaption: "درخت لایه‌ها، سه فرمول ترکیب، و نگاشت به فرمان Undo و به GPU. فقط `TreeCompositor` مرجع است؛ `GpuTreeCompositor` اجرا نشده.",
  },
  steps: [
    {
      title: "گام ۱ — گره، ماسک، گروه",
      body: [
        "`ILayerNode` فقط چیزهایی را دارد که کامپوزیتور به آن‌ها نیاز دارد. `Layer` آن را پیاده می‌کند و یک `Mask` اختیاری می‌گیرد (تنها تغییر آن فایل). `LayerMask` یک `ILayerSurface` را نگه می‌دارد و `Coverage` روشنایی را می‌دهد؛ چون ماسک یک سطح معمولی است، Undo نقاشی روی ماسک همان `PixelPatchCommand` درس ۳ است.",
        "`LayerGroup.PassThrough` پیش‌فرضش `true` است (مثل Photoshop). `SetChildren` عمداً `internal` است و از آرایه‌ی کپی می‌خواند، چون ممکن است آرگومان خودش نمایی از `_children` باشد (یک خطای کلاسیک «تغییر مجموعه حین پیمایش»).",
        "در `Opacity` از کلیدواژه‌ی `field` (C# 14) استفاده شده؛ `Layer` از درس ۱۷ همین را داشت.",
      ],
      files: [
        f("src/PaintApp.Core/Layers/ILayerNode.cs", "جدید"),
        f("src/PaintApp.Core/Layers/LayerMask.cs", "جدید"),
        f("src/PaintApp.Core/Layers/LayerGroup.cs", "جدید"),
        f("src/PaintApp.Core/Layers/Layer.cs", "تغییر: `: ILayerNode` و خصوصیت `Mask`؛ بقیه مثل ۱۸"),
      ],
    },
    {
      title: "گام ۲ — درخت",
      body: [
        "`LayerTree` فقط ساختار را عوض می‌کند و از Undo بی‌خبر است (مثل `LayerStack`). `Move` اگر گروه را داخل خودش یا نوه‌اش ببرد `InvalidOperationException` می‌دهد؛ `IsSelfOrAncestor` همان بررسی را برای ویرایشگر هم می‌کند. `DeepBytes` حافظه‌ی پیکسل زیردرخت (لایه‌ها و ماسک‌ها) را برای بودجه‌ی Undo می‌دهد.",
        "ریشه یک گروه معمولی است که شفافیت و ماسکش نادیده گرفته می‌شود: همان «بوم».",
      ],
      files: [f("src/PaintApp.Core/Layers/LayerTree.cs", "جدید")],
    },
    {
      title: "گام ۳ — ترکیب CPU: ایزوله، Pass Through، ماسک",
      body: [
        "سه `case` همان سه فرمول بخش طراحی‌اند. `Amount` شفافیت و ماسک را یک‌جا ضرب می‌کند و اگر `k ≤ 0` باشد گره رد می‌شود (برای Pass Through با `k = 0` lerp هم همین را می‌داد؛ شاخه‌ی زودرس فقط سرعت است).",
        "تصویر زیر خروجی همین کد است: دیسک Multiply روی نوارها؛ چپ گروه Pass Through (دیسک با نوارها ضرب شده)، راست همان گروه ایزوله (دیسک تخت آبی).",
      ],
      files: [f("src/PaintApp.Core/Layers/TreeCompositor.cs", "جدید")],
      figures: [
        {
          src: "figures/l18b-passthrough.png",
          alt: "دیسک آبی Multiply روی نوارهای نارنجی و آبی روشن؛ چپ ضرب‌شده با نوارها، راست تخت",
          caption: "چپ: Pass Through (دیسک با زمینه ضرب می‌شود). راست: گروه ایزوله (Multiply روی «شفاف» = خودِ رنگ). خروجی مرجع CPU، نه Photoshop.",
        },
      ],
      callouts: [
        { kind: "info", title: "تفاوت با Photoshop در مدل‌سازی", text: "در Photoshop «Pass Through» یکی از مودهای فهرست گروه است. ما آن را `bool PassThrough` جدا از `BlendMode` گرفتیم تا گروه ایزوله مود Normal/Multiply/… خودش را حفظ کند و در آن حالت معنی Pass Through نداشته باشد. این انتخاب «طراحی ما» است." },
      ],
    },
    {
      title: "گام ۴ — فرمان‌ها و ویرایشگر",
      body: [
        "`ChildrenSnapshotCommand` فهرست فرزندان **هر گروه تغییرکرده** را قبل و بعد نگه می‌دارد. افزودن، حذف، جابه‌جایی، Group و Ungroup فقط راه ساختن این فهرست‌ها هستند. ویرایشگر تغییر را با `command.Redo()` اعمال می‌کند، پس مسیر «انجام» و «بازانجام» یکی است.",
        "`Group` گره‌ها را با حفظ ترتیب پشته در گروه تازه می‌گذارد و گروه جای بالاترین گره را می‌گیرد: `top − (picked.Count − 1)` تعداد گره‌های انتخاب‌نشده‌ی زیر بالاترین است. `Delete` اگر آخرین لایه‌ی پیکسلی سند را حذف کند `false` برمی‌گرداند (قاعده‌ی درس ۱۷، حالا برای زیردرخت).",
        "ماسک: `AddMask` یک سطح هم‌اندازه از همان `ILayerSurfaceFactory` می‌سازد و با رنگ یکدست پر می‌کند؛ `ApplyMask` پیکسل‌های لایه را در پوشش ماسک ضرب می‌کند و ماسک را برمی‌دارد، در **یک** مرحله‌ی Undo (`CompositeCommand` از درس ۱۷). تصمیم ما: Apply حتی ماسک غیرفعال را اعمال می‌کند؛ لایه‌ی قفل‌شده و گروه رد می‌شوند.",
      ],
      files: [
        f("src/PaintApp.Core/Layers/TreeCommands.cs", "جدید"),
        f("src/PaintApp.Core/Layers/LayerTreeEditor.cs", "جدید"),
      ],
      figures: [
        {
          src: "figures/l18b-mask.png",
          alt: "سه تصویر: لایه‌ی گرادیان رنگی، ماسک دیسک سفید با لبه‌ی نرم روی سیاه، و نتیجه روی شطرنجی",
          caption: "چپ: لایه به‌تنهایی. وسط: ماسک (سفید = نمایش). راست: نتیجه روی شطرنجی؛ لبه‌ی نرم یعنی خاکستری = شفافیت جزئی. خروجی مرجع CPU.",
        },
      ],
      callouts: [
        { kind: "warn", title: "بدهی: براش هنوز روی ماسک نمی‌کشد", text: "`LayerPainter.Commit` مقصدش `Layer` است. برای نقاشی روی ماسک باید یک overload با `ILayerSurface` اضافه شود (تمرین ۴)؛ بقیه‌ی خط‌لوله (Undo، مود براش) همان است. تا آن موقع ماسک فقط با تست و `Fill` ویرایش شده است." },
      ],
    },
    {
      title: "گام ۵ — نسخه‌ی GPU (اجرا نشده)",
      body: [
        "`GpuTreeCompositor.Flatten` درخت را بازگشتی می‌پیماید. لایه: یک quad با `uOpacity · maskAmount`؛ Normal با blend ثابت `ONE, ONE_MINUS_SRC_ALPHA` و غیر Normal با کپی بک‌دراپ و `compositePremul` (درس ۱۸). گروه ایزوله: بافت کاریِ عمق بعدی پاک می‌شود، فرزندان در آن رسم می‌شوند و بافت مثل یک لایه رسم می‌شود. Pass Through: هدف دو بار کپی می‌شود (پایه و کار)، فرزندان روی «کار» رسم می‌شوند و در پایان `mix(پایه, کار, k)` با blend خاموش روی هدف نوشته می‌شود؛ دلیل دو کپی: نمی‌شود از همان بافتی خواند که در آن نوشته می‌شود.",
        "وزن‌های روشنایی ماسک در شیدر و در C# یکی است و تست متنی آن را نگه می‌دارد.",
      ],
      files: [f("src/PaintApp.Rendering/GpuTreeCompositor.cs", "جدید")],
      callouts: [
        { kind: "unverified", title: "اجرا نشده و مقایسه‌ی CPU/GPU انجام نشده", text: "این فایل فقط روی لینوکس با `-warnaserror` کامپایل شد. هیچ شیدر GLSL اجرا یا با کامپایلر GLSL ارزیابی نشد؛ فرض‌های جهت y در `CopyTo`، فیلتر بافت (Linear) هنگام خواندن بک‌دراپ و ترتیب `Bind` پس از `CopyTo` آزموده نشده‌اند. `GpuTreeCompositor` هنوز به `CanvasRenderer` وصل نیست." },
        { kind: "warn", title: "هزینه", text: "عمق ۳ از گروه‌های Pass Through تقریباً ۶ بافت هم‌اندازه‌ی بوم + یک بافت بک‌دراپ می‌خواهد. هر لایه‌ی غیر Normal یک blit تمام‌بوم. کش نتیجه‌ی گروه‌های بدون تغییر در درس ۲۶." },
      ],
    },
    {
      title: "گام ۶ — تست‌ها و ابزار تصویر",
      body: [
        "۳۴ تست: پوشش ماسک (جدول مقدارها)، ماسک خاکستری، نقاشی روی ماسک با Undo/Redo و اینکه پیکسل‌های لایه دست‌نخورده می‌مانند، ماسک غیرفعال، Apply (یک مرحله‌ی Undo، حفظ تصویر)، ساختار (Move، چرخه، حذف و حافظه، Group/Ungroup)، ناوردایی گروه با ۲۰ seed، تفاوت Pass Through و ایزوله با Multiply، شفافیت گروه نسبت به شفافیت هر لایه، lerp شفافیت Pass Through، ماسک گروه برای هر دو نوع، گروه پنهان و تودرتو، و یک تست «همه‌ی ویرایش‌ها Undo/Redo می‌شوند» که متن درخت را در هر مرحله مقایسه می‌کند. یک تست هم فقط متن GLSL را با وزن‌های C# مقایسه می‌کند.",
        "**آزمون جهش (انجام شد).** با دو جهش دستی در `TreeCompositor` سنجیدیم تست‌ها واقعاً می‌گیرند: حذف `lerp` (پس‌گرفتن `k`) ⇒ ۱ تست شکست؛ نادیده‌گرفتن ماسک ⇒ ۷ تست شکست؛ پس از بازگرداندن کد، ۳۴ از ۳۴ سبز. (جهش اول فقط یک تست را گرفت چون ردیف‌های `k=0` و `k=1` نظری‌اند؛ ردیف `0.5` تنها ردیفی است که lerp را از «ضرب‌نکردن» جدا می‌کند.)",
      ],
      files: [
        f("tests/PaintApp.Core.Tests/GroupMaskTests.cs", "جدید"),
        f("tools/PaintApp.Preview/Figures18b.cs", "جدید: دو تصویر این درس"),
      ],
    },
  ],
  changes: [
    "جدید در Core: `ILayerNode`، `LayerMask`، `MaskFill`، `LayerGroup`، `LayerTree`، `TreeCompositor`، `ChildrenSnapshotCommand`، `MaskCommand`، `TreePropertyCommand<T>`، `LayerTreeEditor`. تغییر: `Layer` (رابط + `Mask`).",
    "جدید در Rendering: `GpuTreeCompositor` (اجرا نشده). `LayerStack`، `LayerEditor`، `GpuLayerCompositor` و `LayerPanel` **بدون تغییر** و هنوز تخت‌اند (بدهی مهاجرت).",
    "هیچ پارامتر براش، `ParameterSet` یا پریستی تغییر نکرد.",
    "تست‌ها: ۳۰۷ → ۳۴۱ (۳۴ جدید). دو تصویر جدید `l18b-passthrough`، `l18b-mask`.",
    "رفع یک عیب بسته‌ی ورودی: ۱۲ تصویر که درس‌ها به آن‌ها ارجاع می‌دادند در `public/figures/` نبودند؛ با ابزار `PaintApp.Preview` (همان کد) بازتولید و اضافه شدند.",
  ],
  testing: {
    manual: [
      "(پس از سیم‌کشی UI، روی ویندوز) سه لایه بسازید، دو تا را Group کنید؛ تصویر باید عوض نشود. مود یک لایه‌ی داخل گروه را Multiply کنید؛ با Pass Through باید با زمینه ضرب شود و با گروه ایزوله نه. **انجام نشده.**",
      "ماسک سیاه بگذارید و با قلم سفید روی ماسک بکشید؛ لایه باید فقط همان‌جا پیدا شود. **انجام نشده (براش روی ماسک وصل نیست).**",
      "با Undo همه‌ی مراحل را برگردانید؛ درخت و تصویر باید به حالت اول برسد.",
    ],
    automated: ["`dotnet test`: ۳۴۱ تست، همه موفق (۳۴ تازه). نتیجه‌ی ماشینی در `verification.json`.", "تست ناوردایی با seed ۱ تا ۲۰ قطعی است."],
    commonErrors: [
      { error: "`InvalidOperationException: A group cannot be moved into itself`", cause: "گروه را داخل فرزند یا نوه‌ی خودش بردید.", fix: "در UI از `LayerTreeEditor.Move` (که `false` می‌دهد) استفاده کنید؛ `LayerTree.Move` عمداً پرتاب می‌کند." },
      { error: "پس از Group، گروه جای اشتباه است", cause: "نادیده‌گرفتن حذف گره‌های انتخاب‌شده هنگام محاسبه‌ی اندیس.", fix: "`top − (picked.Count − 1)`؛ تست `Group_PutsNodes…`." },
      { error: "Multiply داخل گروه هیچ اثری روی زمینه ندارد", cause: "گروه ایزوله است (`PassThrough = false`).", fix: "`PassThrough = true` یا مود را روی گروه بگذارید." },
      { error: "لایه‌ی ماسک‌دار با ماسک شفاف کاملاً ناپدید می‌شود", cause: "پوشش ماسک = روشنایی premultiplied؛ پیکسل شفاف ۰ است.", fix: "ماسک را با `MaskFill.RevealAll` بسازید؛ پاک‌کن روی ماسک آن را پنهان می‌کند." },
      { error: "Undo پس از Delete حافظه را زیاد نشان می‌دهد", cause: "فرمان زیردرخت حذف‌شده را نگه می‌دارد.", fix: "رفتار درست است؛ `SizeInBytes` همین را برای بودجه‌ی `UndoStack` می‌شمارد." },
    ],
    debug: [
      "برای یک پیکسل مشکوک `TreeCompositor.FlattenPixel(root, x, y)` را در یک تست صدا بزنید و با مقدار دستی مقایسه کنید.",
      "`Describe(tree)` در تست‌ها یک متن تو‌رفته از درخت می‌دهد؛ برای دیباگ ساختار در همان شکل لاگ کنید.",
      "برای GPU: ابتدا تنها یک گروه Pass Through با شفافیت ۱ را رسم کنید؛ باید دقیقاً برابر رسم تخت باشد.",
    ],
  },
  projectManagement: {
    title: "ADR کوتاه: چرا Pass Through یک `bool` است و چرا Memento",
    points: [
      "تصمیم‌هایی که با Photoshop فرق دارند (Pass Through جدا از مود، lerp، پوشش ماسک) را در ADR بنویسید تا هنگام مقایسه‌ی بعدی معلوم باشد «باگ» نیستند.",
      "مهاجرت `LayerStack` → `LayerTree` را به‌عنوان تیکت جدا ثبت کنید؛ تا آن موقع هر دو مدل در کد هستند.",
      "هر ویژگی تازه‌ی گره = یک تست «Undo/Redo متن درخت» + یک تست فرمول.",
    ],
    example: {
      path: "commands/18b-git.sh",
      lang: "bash",
      snippetOnly: true,
      code: r`
git switch -c feature/18b-groups-masks
git add -A && git commit -m "feat(core): ILayerNode, LayerGroup, LayerMask, LayerTree"
git add -A && git commit -m "feat(core): TreeCompositor (isolated, pass-through, mask) + tests"
git add -A && git commit -m "feat(core): LayerTreeEditor with ChildrenSnapshotCommand and mask commands"
git add -A && git commit -m "feat(render): GpuTreeCompositor (not run)"
git tag lesson-18b
`,
    },
  },
  exercises: [
    {
      q: "زمینه‌ی سفید، یک گروه Pass Through با شفافیت ۰٫۲۵ و یک فرزند آبی (۰،۰،۱) با Multiply. رنگ نهایی چیست؟",
      hint: "`full = آبی`؛ `lerp(سفید, آبی, 0.25)`.",
      answer: "`(0.75, 0.75, 1)` با آلفای ۱. (ردیف `0.5` همین فرمول در تست `PassThroughOpacity_…` است؛ ردیف ۰٫۲۵ جداگانه اجرا نشده.)",
    },
    {
      q: "چرا `Delete` گروهی که همه‌ی لایه‌های سند را دارد `false` می‌دهد؟",
      answer: "قاعده‌ی «سند همیشه حداقل یک لایه‌ی پیکسلی دارد» از درس ۱۷ است؛ `Delete` بررسی می‌کند لایه‌ای بیرون از زیردرخت می‌ماند یا نه (تست `Delete_OfAGroupHoldingEveryLayerIsRefused`).",
    },
    {
      q: "چرا Ungroup گروهی با شفافیت ۵۰٪ تصویر را عوض می‌کند و چه راهی هست که عوض نکند؟",
      answer: "گروه ایزوله با شفافیت، فرزندان را یک‌جا ۵۰٪ می‌کند؛ پس از Ungroup هر فرزند ۱۰۰٪ است. راه: پیش از Ungroup شفافیت گروه را در شفافیت هر فرزند ضرب کنید (فقط وقتی فرزندان هم‌پوشانی ندارند معادل است؛ تست `IsolatedGroupOpacity_…` دقیقاً همین تفاوت را نشان می‌دهد).",
    },
    {
      q: "یک overload برای `LayerPainter.Commit` بنویسید که روی `ILayerSurface` (مثلاً ماسک) بکشد.",
      hint: "مقصد را از `Layer` به `ILayerSurface` تعمیم دهید؛ `PixelPatchCommand` از قبل `IPixelSurface` می‌گیرد.",
      answer: "امضا را به‌صورت `Commit(ILayerSurface? target, CpuStrokeRaster raster, BrushSettings brush, PixelRect dirty, string name)` بنویسید و بدنه‌ی فعلی (که فقط `layer.Surface` را می‌خواند) را روی `target` اجرا کنید؛ نسخه‌ی `Layer` فقط `layer.Locked`/`Visible` را بررسی می‌کند و `layer.Surface` را می‌دهد. روی ماسک رنگ را خاکستری/سفید/سیاه بگیرید.",
    },
    {
      q: "`InvertMask` را برای ماسک‌های مات (آلفای ۱) بنویسید.",
      hint: "پیکسل‌ها را بخوانید، `255 − v` کنید، با `PixelPatchCommand` در تاریخچه بگذارید.",
      answer: "ماسک را `ReadPixels` کنید، برای هر پیکسل `R,G,B ← 255 − R,G,B` (آلفا ۲۵۵ بماند)، `WritePixels` و `history.Push(new PixelPatchCommand(\"Invert mask\", mask.Surface, all, before, after))`.",
      answerCode: r`
public bool InvertMask(ILayerNode node)
{
    if (node.Mask is not { } mask) return false;

    var all = new PixelRect(0, 0, mask.Surface.Width, mask.Surface.Height);
    byte[] before = mask.Surface.ReadPixels(all);
    byte[] after = [.. before];
    for (int i = 0; i < after.Length; i += 4)
    {
        after[i] = (byte)(255 - before[i]);
        after[i + 1] = (byte)(255 - before[i + 1]);
        after[i + 2] = (byte)(255 - before[i + 2]);
    }

    mask.Surface.WritePixels(all, after);
    history.Push(new PixelPatchCommand("Invert mask", mask.Surface, all, before, after));
    tree.NotifyChanged();
    return true;
}
`,
    },
  ],
  resources: [
    { title: "W3C — Compositing and Blending Level 1 (§3.3 گروه ایزوله در SVG، §8 Groups: «Group invariance» و «Isolated groups»)", url: "https://www.w3.org/TR/compositing-1/", kind: "official", verified: true },
    { title: "Adobe — Set layer opacity and blending modes in Photoshop (Pass Through؛ فقط از متن نتیجه‌ی جست‌وجو، صفحه باز نشد)", url: "https://helpx.adobe.com/photoshop/using/layer-opacity-blending.html", kind: "official", verified: false },
    { title: "Adobe — Edit and refine layer masks in Photoshop (سفید/سیاه/خاکستری؛ فقط از متن نتیجه‌ی جست‌وجو)", url: "https://helpx.adobe.com/photoshop/using/editing-layer-masks.html", kind: "official", verified: false },
    { title: "Julieanne Kost — Blending Layer Groups in Photoshop (Pass Through در مقابل Normal؛ از متن نتیجه‌ی جست‌وجو)", url: "https://blogs.adobe.com/jkost/2016/06/blending-layer-groups-in-photoshop.html", kind: "community", verified: false },
    { title: "Microsoft Learn — What's new in C# 14 (کلیدواژه‌ی field)", url: "https://learn.microsoft.com/en-us/dotnet/csharp/whats-new/csharp-14", kind: "official", verified: true },
    { title: "Microsoft Learn — What's new in C# 12 (collection expressions، spread، primary constructors)", url: "https://learn.microsoft.com/en-us/dotnet/csharp/whats-new/csharp-12", kind: "official", verified: true },
  ],
  dotnetNotes: [
    {
      version: "10",
      feature: "کلیدواژه‌ی `field` (C# 14) در خصوصیت",
      usedWhere: "`LayerGroup.Opacity` با clamp بدون فیلد پشتیبان صریح (مثل `Layer.Opacity`).",
      url: "https://learn.microsoft.com/en-us/dotnet/csharp/whats-new/csharp-14",
    },
  ],
};
