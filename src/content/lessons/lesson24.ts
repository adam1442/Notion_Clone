import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson24.code";

const r = String.raw;
const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson24: Lesson = {
  id: "24-pen-tool",
  order: 24,
  title: "ابزار Pen: لنگر، دستگیره، درج و ویرایش مسیر با Undo",
  subtitle:
    "فرم قابل‌ویرایش مسیر (`AnchorPath`: لنگرهای Corner/Smooth با دستگیره‌ی نسبی)، ماشین حالت خالص `PenTool` (کلیک، کشیدن، بستن)، درج لنگر بدون تغییر شکل با de Casteljau، حذف، تبدیل نقطه، و یک گام Undo برای هر ویرایش روی `VectorSceneEditor` درس ۲۳. مرجع CPU تست‌شده؛ UI بوم نوشته نشد.",
  minutes: 120,
  tags: ["pen tool", "anchor", "bezier handle", "de casteljau", "smooth/corner", "state machine", "undo", "hit test", "reference CPU"],
  problem: {
    story: [
      "در درس ۲۳ شکل‌های آماده (مستطیل، بیضی، ستاره) داشتیم. طراح اما می‌خواهد مسیر **دلخواه** بکشد: کلیک برای گوشه، کشیدن برای منحنی، کلیک روی نقطه‌ی اول برای بستن؛ بعداً لنگر را جابه‌جا کند، دستگیره را بکشد، لنگر تازه روی منحنی بگذارد (بدون آن‌که شکل عوض شود) یا لنگر را حذف کند.",
      "**مشکل اصلی:** `VectorPath` درس ۲۳ فقط فعل‌ها و نقطه‌هاست. از روی آن نمی‌توان فهمید کدام نقطه «لنگر» و کدام «کنترل» بود، یا دو دستگیره هم‌خط (Smooth) بودند یا نه. پس باید «فرم ویرایشی» را نگه داریم و `VectorPath` را از آن بسازیم، نه برعکس.",
      "**بررسی معماری براش (پیش از درس).** برخلاف درس ۲۳ این‌جا دوباره کد موتور براش را نخواندم؛ بر پایه‌ی جدول وضعیت HANDOFF و اجرای دوباره‌ی همه‌ی تست‌های قبلی (۶۰۲ تست درس ۲۳ پیش از شروع، همه سبز) نتیجه می‌گیرم همه‌ی ده گروه نقشه‌ی براش درس دارند و Refactor لازم نیست.",
      "**هشدار صداقت.** تمام منطق Core با **۱۹ تست جدید** (مجموع ۶۰۲ ← ۶۲۱) اجرا و سبز شد و ۱۳ جهش دستی همه گرفته شد (`scripts/mutate24.py`). **هیچ UI روی بوم نوشته نشد** (ماوس، رسم دستگیره، نشانگر)، هیچ شیدر و GPU و ویندوزی اجرا نشد. رفتار دقیق Pen در Photoshop را از Adobe نخواندم (صفحه با ابزار محیط باز نشد)؛ همه‌ی قاعده‌ها «طراحی ما» هستند.",
    ],
    goals: [
      "`Anchor` (موقعیت + دو دستگیره‌ی **نسبی** + `Kind`) و `AnchorPath` تغییرناپذیر با `ToVectorPath()`.",
      "`PenTool`: ماشین حالت خالص: فشار، کشیدن، رها کردن، بستن روی لنگر اول، `Preview` (نوار کشسان)، `Finish`، `Cancel`.",
      "`AnchorEditing`: `HitAnchor`/`HitHandle`، `MoveAnchor`، `MoveHandle` (با/بی‌شکستن مماس)، `InsertAnchor` (de Casteljau)، `DeleteAnchor`، `ToggleKind`.",
      "اتصال به Undo: `VectorObject.Anchors` + `AddPenPath`/`EditAnchors` (هر ویرایش یک گام).",
      "۱۹ تست، ۱۳ جهش، یک تصویر مرجع، بدهی‌های ثبت‌شده.",
    ],
  },
  prerequisites: [
    "درس ۲۳ (`VectorPath`، `PathBuilder`، `VectorObject`، `VectorSceneEditor`، `VectorRenderer`، κ بیضی)",
    "درس ۳ (`UndoStack`) و Memento با رکورد تغییرناپذیر (درس ۲۳)",
  ],
  solutions: [
    {
      name: "راه‌حل الف: فقط `VectorPath`؛ لنگر و دستگیره را از روی فعل‌ها حدس بزنیم",
      description: "هر `Cubic` را دو دستگیره و هر نقطه‌ی پایانی را لنگر بدانیم.",
      pros: ["بدون مدل تازه", "همه‌ی شکل‌های درس ۲۳ ویرایش‌پذیر می‌شوند"],
      cons: [
        "Smooth یا Corner بودن لنگر از روی مختصات قابل تشخیص نیست (هم‌خطی تصادفی)",
        "با Flatten شکل‌هایی مثل مستطیل گرد (خط + مکعبی پشت‌سرهم) لنگرهای عجیب می‌دهد",
        "ویرایش دستگیره‌ی Smooth باید هر بار مماس را دوباره حدس بزند",
      ],
    },
    {
      name: "راه‌حل ب: `AnchorPath` به‌عنوان فرم ویرایشی؛ `VectorPath` همیشه از آن مشتق می‌شود (انتخاب شد)",
      description: "شیء وکتور اختیاری `Anchors` دارد و ثابت می‌ماند `Path == Anchors.ToVectorPath()`. شکل‌های آماده Anchors ندارند و با این روش ویرایش نمی‌شوند.",
      pros: ["نوع لنگر (Smooth/Corner) صریح است", "ویرایش و درج خالص و تست‌پذیر‌اند", "رندر، hit-test و Undo درس ۲۳ بی‌تغییر می‌مانند"],
      cons: ["دو نمایش از یک مسیر (باید همگام بمانند؛ فقط `EditAnchors` اجازه‌ی نوشتن می‌دهد)", "شکل‌های آماده را نمی‌توان با لنگر ویرایش کرد (تمرین ۲)"],
      chosen: true,
    },
    {
      name: "راه‌حل پ: ذخیره‌ی رویدادهای ماوس و بازپخش",
      description: "مسیر = دنباله‌ی رویدادهای pen؛ برای ویرایش دوباره پخش شود.",
      pros: ["بازتولید دقیق ورودی"],
      cons: ["ویرایش (درج/حذف لنگر) معنی ندارد و باید رویدادها بازنویسی شوند", "حجم و پیچیدگی زیاد"],
    },
  ],
  decision:
    "راه‌حل ب. دلیل: Smooth/Corner یک واقعیت طراحی است و باید صریح ذخیره شود؛ و با «مشتق‌بودن `Path` از `Anchors`» هیچ فایل رندر یا hit-test تغییر نمی‌کند. تنها فایل موجود که عوض شد `VectorModel.cs` است (یک ویژگی اختیاری `Anchors`).",
  design: {
    text: [
      "**تعریف ۱: لنگر (طراحی ما).** `Anchor(Position, HandleIn, HandleOut, Kind)`؛ دستگیره‌ها **offset** از موقعیت‌اند، پس جابه‌جایی لنگر دستگیره‌ها را رایگان می‌برد. دستگیره‌ی صفر = «بدون دستگیره». مقدار نامتناهی در ساختار `AnchorPath` استثنا می‌دهد.",
      "**تعریف ۲: قطعه.** بین لنگر A و B: اگر `A.HandleOut = 0` و `B.HandleIn = 0` ⇒ خط؛ وگرنه یک مکعبی با نقطه‌های کنترل A + HandleOut و B + HandleIn. مسیر باز n−۱ قطعه دارد و مسیر بسته n قطعه (آخرین لنگر به اولین برمی‌گردد).",
      "**تعریف ۳: `PenTool`.** فشار ⇒ لنگر Corner تازه. کشیدن همان لحظه ⇒ **out = p − لنگر**، **in = −out**، Kind = Smooth؛ حرکت کمتر از آستانه‌ی ۲ پیکسل کلیک لرزان است و Corner می‌ماند. فشار در شعاع ۶ پیکسلی لنگر اول (با ≥ ۲ لنگر) ⇒ بسته می‌شود و ابزار قفل می‌ماند تا `Finish`. ورودی نامتناهی نادیده گرفته می‌شود. `Finish` با کمتر از دو لنگر `null` می‌دهد.",
      "**تعریف ۴: درج بدون تغییر شکل (de Casteljau).** برای قطعه‌ی P₀..P₃ و پارامتر t ∈ [۰، ۱]: Qᵢ = lerp(Pᵢ، Pᵢ₊₁، t)، Rⱼ = lerp(Qⱼ، Qⱼ₊₁، t)، S = lerp(R₀، R₁، t). لنگر تازه در S با دستگیره‌ی ورودی R₀ − S و خروجی R₁ − S؛ دستگیره‌ی خروجی لنگر قبلی Q₀ − P₀ و ورودی لنگر بعدی Q₂ − P₃ می‌شود. تست ۵۰ منحنی تصادفی (seed ثابت ۱۱) هر ۲۰۱ نقطه‌ی منحنی اصلی را با فاصله‌ی < ۰٫۰۸ پیکسل از منحنی جدید می‌یابد. روی خط مستقیم: lerp ساده.",
      "**تعریف ۵: دستگیره‌ی Smooth.** با کشیدن یک دستگیره، دیگری روی همان خط در سمت مقابل می‌ماند و **طولش حفظ می‌شود** (طول‌ها می‌توانند فرق کنند). با `breakTangent` (مثل Alt) فقط همان دستگیره حرکت می‌کند و لنگر Corner می‌شود.",
      "**تعریف ۶: تبدیل نقطه (طراحی ما).** Corner → Smooth: مماس = (next − previous) / ۶ (مماس Catmull–Rom به شکل Bézier)، دستگیره‌ها ±مماس؛ در سر مسیر باز فقط یک همسایه هست و تقسیم بر ۳ می‌شود. Smooth → Corner: هر دو دستگیره صفر.",
      "**تعریف ۷: حذف.** لنگر برداشته و همسایه‌ها وصل می‌شوند (دستگیره‌ها همان‌ها می‌مانند؛ شکل می‌تواند عوض شود). اگر کمتر از دو لنگر بماند `null` برمی‌گردد و `EditAnchors` شیء را حذف می‌کند.",
      "**تعریف ۸: Undo.** `AddPenPath` یک `Add` و `EditAnchors` یک `Update` است؛ یعنی دقیقاً همان `SceneCommand` درس ۲۳ و بدون کلاس تازه. ثابت `Path == Anchors.ToVectorPath()` را فقط `EditAnchors` برقرار می‌کند (تست).",
      "**ترتیب در خط‌لوله و اثر متقابل.** `PenTool/AnchorEditing → AnchorPath → ToVectorPath → (Flatten, Fill, Stroke, HitTest درس ۲۳)`. Transform شیء (`Affine2`) روی مختصات رندر اثر می‌گذارد، اما **ورودی pen باید در مختصات محلی باشد**: اگر شیء transform دارد، نقطه‌ی ماوس را با وارون transform به محلی ببرید (این درس چنین ابزاری ندارد). با انتخاب (۲۱): `Rasterize(...).Fill` مثل قبل. با لایه: `Commit` مثل قبل.",
      "**تکرارپذیری و seed.** هیچ عدد تصادفی در کد تولیدی نیست؛ ابزار و ویرایش کاملاً قطعی‌اند. تست درج `Random(11)` دارد.",
      "**دو پیاده‌سازی.** (۱) **ماشین حالت خالص در Core (انتخاب‌شده):** ورودی فقط مختصات؛ بدون WPF، تایمر یا GPU؛ کاملاً تست‌پذیر. (۲) **منطق داخل رویدادهای WPF (`MouseDown/Move/Up`):** سریع‌تر نوشته می‌شود اما روی لینوکس تست‌پذیر نیست و بوم دوم (مثلاً تبلت) منطق را تکرار می‌کند. GPU در این درس نقشی ندارد؛ نمایش دستگیره‌ها یک overlay است (نوشته نشد). **کارایی:** اندازه‌گیری نکردم؛ همه‌ی عملیات O(تعداد لنگر) و برای تعداد معمول ناچیزند (ادعای بدون اندازه‌گیری).",
    ],
    diagram: r`
  ماوس ──► PenTool (PointerDown / Drag / Up) ──► AnchorPath ──Finish──► AddPenPath(editor)  ──► VectorObject{ Anchors, Path = Anchors.ToVectorPath() }
                                                      ▲                                                    │
  دستگیره/لنگر انتخاب‌شده ──► AnchorEditing.{MoveAnchor, MoveHandle, InsertAnchor, DeleteAnchor, ToggleKind}
                                                      │                                                    ▼
                                      EditAnchors(id, f) ──► editor.Update ──► SceneCommand ──► UndoStack      رندر / hit-test درس ۲۳

  InsertAnchor(t):  Q0=lerp(P0,P1,t) Q1=lerp(P1,P2,t) Q2=lerp(P2,P3,t)   R0=lerp(Q0,Q1,t) R1=lerp(Q1,Q2,t)   S=lerp(R0,R1,t)
                    A.out = Q0-P0     new{ pos=S, in=R0-S, out=R1-S }     B.in = Q2-P3
`,
    diagramCaption: "فرم ویرایشی (`AnchorPath`) منبع حقیقت است و مسیر رندر از آن مشتق می‌شود؛ هر ویرایش یک گام Undo درس ۲۳ است.",
  },
  steps: [
    {
      title: "گام ۱: لنگر و `AnchorPath`",
      body: ["`ToVectorPath` تنها پل به رندر است: خط یا مکعبی برای هر قطعه و `Close` برای مسیر بسته. لنگر نامتناهی در سازنده رد می‌شود."],
      files: [f("src/PaintApp.Core/Vector/AnchorPath.cs", "فایل جدید.")],
    },
    {
      title: "گام ۲: `PenTool`",
      body: [
        "ماشین حالت بدون وابستگی. `PointerUp()` آرگومان ندارد چون موقعیت در رها کردن اثری ندارد. `Preview` فقط یک مسیر برای نمایش می‌سازد و حالت ابزار را عوض نمی‌کند.",
      ],
      files: [f("src/PaintApp.Core/Vector/PenTool.cs", "فایل جدید.")],
    },
    {
      title: "گام ۳: ویرایش خالص و اتصال به Undo",
      body: [
        "همه‌ی توابع مسیر تازه برمی‌گردانند. `InsertAnchor` روی قطعه‌ی بستن، لنگر را در انتهای فهرست می‌گذارد (`ia + 1 == Count`)؛ جهشی که این را به `ib` تغییر می‌دهد گرفته می‌شود. `EditAnchors` برای شیء بدون `Anchors` (مثل مستطیل) `false` می‌دهد.",
        "`VectorModel.cs` تنها فایل موجودی است که تغییر کرد: ویژگی اختیاری `Anchors` به `VectorObject` اضافه شد.",
      ],
      files: [
        f("src/PaintApp.Core/Vector/VectorModel.cs", "فایل موجود: فقط ویژگی `Anchors` افزوده شد."),
        f("src/PaintApp.Core/Vector/AnchorEditing.cs", "فایل جدید (شامل `PenEditorExtensions`)."),
      ],
      figures: [
        {
          src: "figures/l24-pen.png",
          alt: "چپ: مسیر با چهار لنگر و دستگیره‌ها؛ راست: پس از درج لنگر، کشیدن دستگیره و تبدیل لنگر آخر به گوشه",
          caption: "چپ: چهار لنگر Smooth (مربع) با دستگیره‌ها (دایره). راست: لنگر تازه در وسط قطعه‌ی اول، دستگیره‌ی خروجی‌اش به پایین-راست کشیده شد (دستگیره‌ی ورودی در سمت مقابل ماند) و لنگر آخر Corner شد (دستگیره‌هایش رفت). مرجع CPU، نه عکس برنامه و نه Photoshop.",
        },
      ],
    },
    {
      title: "گام ۴: تست، جهش و تصویر",
      body: [
        "۱۹ تست: رفتار ابزار (کلیک، کشیدن، کلیک لرزان، بستن، بستن با یک لنگر، Finish/Cancel، ورودی نامتناهی، Preview)، hit، حرکت لنگر و دستگیره، درج (۵۰ منحنی تصادفی)، حذف، تبدیل نقطه، دایره با چهار لنگر Smooth (مساحت ≈ πr² با خطای < ۰٫۵٪) و Undo.",
        "۱۳ جهش (`scripts/mutate24.py`) همه از اولین اجرا گرفته شد.",
      ],
      files: [
        f("tests/PaintApp.Core.Tests/PenTests.cs", "فایل جدید؛ ۱۹ تست."),
        f("tools/PaintApp.Preview/Figures23.cs", "فایل موجود: `Draw` و `Compose` از `private` به `internal` تا درس ۲۴ استفاده کند."),
        f("tools/PaintApp.Preview/Figures24.cs", "فایل جدید؛ تصویر مرجع."),
      ],
    },
  ],
  changes: [
    "جدید: `Vector/AnchorPath.cs`، `PenTool.cs`، `AnchorEditing.cs` (شامل `PenEditorExtensions`)؛ `PenTests.cs`؛ `Figures24.cs`؛ `scripts/mutate24.py`.",
    "**تغییر در فایل‌های موجود (دو فایل، هر دو کامل در گام‌ها):** `VectorModel.cs` (ویژگی اختیاری `Anchors`)، `Figures23.cs` (فقط سطح دسترسی `Draw` و `Compose`).",
    "**هیچ فایل موتور براش، پریست، Smudge، انتخاب، Transform، آرت‌بورد یا فایل تغییر نکرد.** `.paintdoc` هنوز اشیای وکتور و لنگرها را نمی‌شناسد.",
    "تست‌های تجمعی: ۶۰۲ ← ۶۲۱ (+۱۹). ۶۰۲ تست قبلی بدون ویرایش سبز ماندند.",
  ],
  testing: {
    manual: [
      "(ویندوز لازم؛ **اجرا نشده**، چون ابزار روی بوم نوشته نشده) پس از ساخت UI: کلیک-کلیک-کشیدن-کلیک روی نقطه‌ی اول؛ مسیر بسته شود.",
      "(**اجرا نشده**) لنگر وسط را بکشید؛ دستگیره‌ها همراهش بروند؛ Ctrl+Z یک‌بار برگرداند.",
      "(**اجرا نشده**) روی منحنی دوبار کلیک: لنگر تازه بیاید و شکل تغییر نکند.",
    ],
    automated: [
      "`dotnet test tests/PaintApp.Core.Tests -c Release` ⇒ ۶۲۱ تست؛ در این نوبت اجرا شد و همه سبز بود (۶۰۲ تست قبلی بدون ویرایش).",
      "`dotnet build src/PaintApp.Wpf -warnaserror` و ابزار Preview بدون خطا ساخته شدند (همان `node scripts/course.mjs verify 24`).",
      "**جهش دستی، ۱۳ مورد، `scripts/mutate24.py`:** هر ۱۳ مورد گرفته شد: دستگیره‌های درج جابه‌جا، دستگیره‌ی همسایه کوتاه نشود، آستانه‌ی کشیدن وارونه، شعاع بستن وارونه، دستگیره‌ی مقابل هم‌جهت، تقسیم Catmull–Rom، حذف با یک لنگر، `Path` فراموش‌شده در ویرایش، اندیس درج روی قطعه‌ی بستن، دستگیره‌ی صفر قابل‌انتخاب، `Finish` با یک لنگر، `&&` به‌جای `||` در تشخیص خط، حرکت لنگر بدون delta.",
    ],
    commonErrors: [
      { error: "با درج لنگر شکل عوض شد", cause: "دستگیره‌های همسایه کوتاه نشده‌اند", fix: "Q₀ − P₀ و Q₂ − P₃ را بگذارید (تست `InsertAnchor_DoesNotChangeTheShape`)" },
      { error: "کلیک ساده منحنی ساخت", cause: "آستانه‌ی کشیدن صفر", fix: "`dragThreshold` ≥ ۱ تا ۲ پیکسل" },
      { error: "Path و Anchors ناسازگارند", cause: "ویرایش مستقیم `Path` یا `Anchors` بدون `EditAnchors`", fix: "فقط از `EditAnchors` استفاده کنید" },
      { error: "پس از حذف لنگر شکل پریده", cause: "دستگیره‌های همسایه دیگر مناسب نیستند (طراحی ما: دست نمی‌زنیم)", fix: "اگر لازم است `ToggleKind` یا بازتنظیم مماس بگذارید (تمرین ۱)" },
      { error: "لنگر روی شیء چرخیده جای اشتباه می‌افتد", cause: "ورودی ماوس در مختصات بوم است نه محلی", fix: "با `Transform.Invert()` به محلی ببرید" },
    ],
    debug: [
      "`Preview(cursor)` و `Current.ToVectorPath()` را مثل `Figures24` به PNG بنویسید؛ دستگیره‌ی جاافتاده یا لنگر وارونه پیداست.",
      "اگر Undo عجیب است، `history.UndoCount` را پس از هر `EditAnchors` چاپ کنید؛ باید دقیقاً یکی زیاد شود.",
    ],
  },
  projectManagement: {
    title: "ADR کوتاه: فرم ویرایشی لنگر، مشتق‌بودن `Path`",
    points: [
      "**وضعیت: پذیرفته‌شده (این نوبت).** `AnchorPath` منبع حقیقت برای شیء‌های pen؛ `Path` مشتق؛ تنها نقطه‌ی نوشتن `EditAnchors`.",
      "**بدهی‌ها:** ابزار بوم (ماوس، دستگیره، نشانگر، Alt/Shift)، تبدیل مختصات برای شیء دارای transform، لنگر شکل‌های آماده (`ShapeFactory` → `AnchorPath`)، ذخیره در `.paintdoc`، حذف/درج روی چند لنگر، Pen آزاد (Freeform)، ادغام و برش مسیرها.",
      "**ریسک:** قاعده‌های Pen (آستانه‌ی ۲ پیکسل، شعاع بستن ۶، Catmull–Rom/۶، حفظ طول دستگیره‌ی مقابل) با Photoshop مقایسه نشده‌اند.",
    ],
  },
  exercises: [
    {
      q: "پس از `DeleteAnchor` شکل می‌پرد. راهی بنویسید که دستگیره‌های دو همسایه به‌گونه‌ای تنظیم شوند که منحنی شبیه قبل بماند.",
      hint: "دو لنگر همسایه را Smooth کنید با `ToggleKind` (Catmull–Rom) یا دستگیره‌ها را با طول مجموع قطعه‌های حذف‌شده مقیاس دهید.",
      answer: "ساده‌ترین: بعد از حذف، برای دو همسایه `ToggleKind` را فقط اگر Corner بودند صدا بزنید (طراحی ما). این شکل را دقیقاً حفظ نمی‌کند؛ راه دقیق، برازش یک مکعبی به منحنی قبلی است (حداقل مربعات) که تمرین پیشرفته است. (آزمایش نشده.)",
    },
    {
      q: "یک تابع `FromShape(VectorPath)` بنویسید که لنگرهای مستطیل/بیضی را بسازد تا شکل‌های درس ۲۳ هم با لنگر ویرایش شوند.",
      hint: "هر `Move/Line` یک لنگر Corner است؛ هر `Cubic` دستگیره‌ی خروجی لنگر قبلی و ورودی لنگر بعدی را می‌دهد.",
      answer: "روی فعل‌ها بروید: `Move` لنگر اول؛ `Line` لنگر تازه با دستگیره‌ی صفر؛ `Cubic(c1، c2، p)`: `HandleOut` لنگر قبلی = c1 − قبلی و لنگر تازه با `HandleIn` = c2 − p؛ `Close` اگر آخرین نقطه با اول یکی بود لنگر آخر را حذف و `closed: true`. Kind را Smooth بگذارید فقط وقتی دو دستگیره هم‌خط‌اند. (آزمایش نشده.)",
      answerCode: r`
// طرح — آزمایش نشده
// foreach verb: Move → Add(Corner); Line → Add(Corner); Cubic → prev.HandleOut = c1 - prev.Position; Add(new Anchor(p, c2 - p, 0));
`,
    },
    {
      q: "برای شیء با `Transform` غیرهمانی، چرا باید نقطه‌ی ماوس را وارون‌تبدیل کرد و چه چیزی اگر transform وارون‌ناپذیر باشد؟",
      answer: "`AnchorPath` در مختصات محلی است. نقطه‌ی بوم p را با `obj.Transform.TryInvert(out inv)` و `inv.Apply(p.X، p.Y)` به محلی ببرید. اگر `TryInvert` شکست خورد (مثلاً scale صفر) شیء روی بوم دیده نمی‌شود و ویرایش آن باید رد شود. (آزمایش نشده.)",
    },
  ],
  resources: [
    { title: "Pomax — A Primer on Bézier Curves: Splitting curves / de Casteljau (عنوان بخش دیده شد؛ متن آن را نخواندم)", url: "https://pomax.github.io/bezierinfo/#splitting", kind: "community", verified: false },
    { title: "Adobe — Draw with the Pen tool in Photoshop (با ابزار این محیط باز نشد؛ رفتار Photoshop بررسی نشد)", url: "https://helpx.adobe.com/photoshop/using/drawing-pen-tools.html", kind: "official", verified: false },
    { title: "W3C — SVG 1.1 Paths (تعریف curveto؛ در درس ۲۳ بررسی شد)", url: "https://www.w3.org/TR/SVG11/paths.html", kind: "official", verified: false },
  ],
  dotnetNotes: [],
  dotnetNoNewNote: "هیچ قابلیت اختصاصی .NET 10/11 در این درس به کار نرفت؛ فقط C# 12 (سازنده‌ی اصلی `PenTool(float closeRadius, float dragThreshold)` و collection expressions) که از پیش در دوره بود.",
};
