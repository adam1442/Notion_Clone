import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson32c.code";

const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson32c: Lesson = {
  id: "32c-mirror-wired",
  order: 32.2,
  title: "آینه‌کاری در برنامه: پنل Mirror، راهنماهای روی بوم، کشیدن محور و ساخت پیش‌فرض‌ها",
  subtitle:
    "ریاضی تقارن در درس‌های ۱۵ و ۳۰ تست‌شده بود، ولی در پنجره راهی به آن نبود: `AssistPanel` هیچ‌جا میزبانی نشده بود و محور پیش‌فرض گوشه‌ی بالا-چپ بود، پس حتی با روشن‌کردن تقارن کپی بیرون از بوم کشیده می‌شد. این درس پنل Mirror، پیش‌فرض‌های یک‌کلیکی، رسم راهنما و کشیدن محور را می‌سازد و `StrokeAssist` را قابل‌گزارش (`INotifyPropertyChanged`) می‌کند.",
  minutes: 120,
  tags: ["mirror", "symmetry", "guides", "INotifyPropertyChanged", "StrokeAssist", "MirrorController", "WPF", "core-tested", "ui-untested"],
  problem: {
    story: [
      "هنگام بررسی پروژه‌ی .NET برای این نوبت یافتیم: `grep -i assist MainWindow*.cs MainWindow.xaml` هیچ نتیجه‌ای ندارد. یعنی `AssistPanel` (صافی مسیر و انتخاب نوع تقارن) هرگز در پنجره نیامده بود و آینه‌کاری و Smoothing برای کاربر **در دسترس نبود**، با آنکه Core آن‌ها تست شده بود.",
      "حتی اگر پنل میزبانی می‌شد: `StrokeAssist.Axis` پیش‌فرض (۰،۰) است. انتخاب «Vertical» یعنی آینه در لبه‌ی چپ بوم: کپی در `x = −60` کشیده می‌شود و کاربر چیزی نمی‌بیند. این را با یک تست مشخصه ثبت کردیم (`WithoutCentering_…`).",
      "و `StrokeAssist` رویدادی نداشت: اسلایدر در آن می‌نوشت و هیچ‌کس خبردار نمی‌شد؛ راهنمای روی بوم نمی‌توانست دنبال اسلایدر بیاید و مقداری که از کد تغییر می‌کرد به پنل نمی‌رسید.",
      "از درس ۳۰ هم «رسم راهنما روی بوم ❌» و «ویرایش محور ❌» مانده بود (بدهی ۱۲۲).",
    ],
    goals: [
      "تب Mirror با پیش‌فرض‌ها: چپ|راست، بالا/پایین، ۴‌طرفه، قطری، شعاعی ×۶، ماندالا ×۸. هر پیش‌فرض محور را وسط بوم می‌گذارد.",
      "خط‌های آینه روی بوم کشیده شوند (فقط نمایش، هیچ‌وقت رنگ نمی‌شوند) و با اسلایدرها/درگ هم‌زمان حرکت کنند.",
      "محور با ماوس جابه‌جا و بچرخد (نقطه‌ی مرکز و لوزی چرخش، Shift = گام ۱۵°)، Esc = برگشت؛ فقط وقتی «Edit the axis» روشن است تا رنگ‌کردن روی نقطه رنگ کند.",
      "محور هیچ‌وقت بیرون از بوم نماند (سند تازه یا بازشده).",
      "یک تست واقعی با `CpuStrokeRunner` که یک ضربه‌ی قطری عکس خودش نسبت به قطر باشد.",
    ],
  },
  prerequisites: ["درس ۱۵ و ۳۰ (`StrokeAssist`، `SymmetryMath`، `SymmetryGuides`، `SymmetryAxisEditor`)", "درس ۳۲ب (الگوی «پنجره فقط مسیریاب و نقاش»)", "آشنایی با `INotifyPropertyChanged`"],
  solutions: [
    {
      name: "راه‌حل الف: `MirrorController` + `MirrorSetup` در Core؛ پنل و پنجره نازک",
      description:
        "گیت «Edit the axis»، داده‌ی رسم (راهنماها، مرکز، دستگیره) و پیش‌فرض‌ها همه در Core و تست‌شده‌اند. `StrokeAssist` رویداد می‌دهد و پنجره با یک اشتراک `RedrawOverlay` را صدا می‌زند.",
      pros: ["هر قاعده تست دارد (۲۵ تست)", "پنجره ≈ ۱۵۰ خط بدون منطق", "با کد درس ۳۰ بدون تغییر سازگار است"],
      cons: ["`StrokeAssist` دیگر ساده‌ترین نوع نیست (setter ها شرط دارند)", "تنظیمات آینه در `.paintdoc` ذخیره نمی‌شود (بدهی ۱۳۳)"],
      chosen: true,
    },
    {
      name: "راه‌حل ب: دستگیره‌ها همیشه فعال (بدون گیت)",
      description: "اگر ماوس روی نقطه‌ی مرکز باشد درگ محور را می‌گیرد، بدون گزینه‌ی جدا.",
      pros: ["یک کلیک کمتر", "شبیه ویرایشگرهای وکتور"],
      cons: ["شروع ضربه‌ای که اتفاقاً روی نقطه‌ی مرکز می‌افتد (که معمولاً وسط بوم است!) محور را می‌کشد، نه رنگ", "برای قلم Wacom که دقیق نیست خطرناک‌تر است"],
    },
  ],
  decision: "الف با گیت. نقطه‌ی مرکز پیش‌فرض وسط بوم است، یعنی دقیقاً جایی که بیشتر ضربه‌ها شروع می‌شوند؛ گیت از این بد‌رفتاری جلوگیری می‌کند.",
  design: {
    text: [
      "**ریاضی بدون تغییر (درس ۳۰):** بازتاب نسبت به خط از مرکز c با زاویه θ: `p′ = c + R(2θ)(p − c)`؛ زاویه‌ی dab: `angle′ = 2θ − π − angle` و `FlipX` معکوس می‌شود. این درس فقط آن را به کاربر می‌رساند.",
      "**پیش‌فرض‌ها (طراحی ما):** Off؛ Vertical/Horizontal/Both (محور وسط بوم)؛ Diagonal = خط ۴۵° (در مختصات صفحه، `y = x`)؛ Radial ×۶؛ Mandala ×۸ = Kaleidoscope با ۸ تکه (۱۶ کپی). `Off` محور کاربر را دست نمی‌زند.",
      "**اعلان تغییر:** فقط تغییر واقعی رویداد می‌دهد (مقدار clamp‌شده‌ای که مثل قبل است، رویداد ندارد). `Axis` سه نام را اعلام می‌کند: `Axis`، `AxisX`، `AxisY` تا اسلایدرها دنبال درگ بیایند.",
      "**محور و سند:** `FitToCanvas` محور بیرون بوم یا ‌(۰،۰) دست‌نخورده را وسط بوم می‌برد ولی محور داخل بوم را نگه می‌دارد.",
      "**راهنما:** `SymmetryGuides.Lines` با مستطیل مرئی (بوم ∩ نمای دید) بریده می‌شود؛ نقطه‌ی مرکز همیشه (وقتی تقارن روشن است) و لوزی چرخش فقط در حالت ویرایش و برای انواعی که زاویه دارند.",
      "رفتار Symmetry فتوشاپ را از Adobe بررسی نکردیم (صفحه باز نشد)؛ این طراحی «ماست».",
    ],
    diagram: `  AssistPanel (sliders) ──┐
  MirrorPanel (presets) ──┼──► StrokeAssist ──PropertyChanged──► RedrawOverlay
  axis drag (canvas) ─────┘        |                                  |
                                   v                                  v
                         StrokeSession → SymmetryMath.Expand     DrawMirror():
                         (more dabs per point)                    guides + dot + diamond

  paint tool + EditAxis ON + press hits dot/diamond  ==>  Drag.Axis   (otherwise: paint)`,
    diagramCaption: "همه‌ی تغییرها از یک شیء می‌گذرند؛ رویداد او هم راهنما را تازه می‌کند و هم پنل را.",
  },
  steps: [
    {
      title: "گام ۱: `StrokeAssist` با اعلان تغییر",
      body: ["هر setter شرط «تغییر واقعی» دارد. توجه: `AxisAngleDegrees = 270` به ۹۰ تا می‌شود که همان پیش‌فرض است، پس رویدادی ندارد (تست)."],
      files: [f("src/PaintApp.Core/Brushes/Assist/StrokeAssist.cs", "عوض شد: `INotifyPropertyChanged`.")],
    },
    {
      title: "گام ۲: `MirrorSetup` و `MirrorController`",
      body: ["`MirrorSetup.Apply/CenterOn/FitToCanvas` پیش‌فرض‌ها را اعمال می‌کند. `MirrorController` گیت `EditAxis`، درگ (از `SymmetryAxisEditor`) و داده‌ی رسم (`MirrorOverlay`) را می‌دهد؛ خاموش‌کردن `EditAxis` وسط درگ آن را لغو می‌کند."],
      files: [f("src/PaintApp.Core/Brushes/Assist/MirrorSetup.cs", "فایل جدید."), f("src/PaintApp.Core/Brushes/Assist/MirrorController.cs", "فایل جدید.")],
    },
    {
      title: "گام ۳: پنل و پنجره (آزمایش نشده روی ویندوز)",
      body: [
        "`MirrorPanel` دکمه‌های پیش‌فرض را در کد می‌سازد (از enum)، و `AssistPanel` را داخل خود میزبانی می‌کند؛ `AssistPanel` یک اسلایدر «Line angle» گرفت.",
        "`MainWindow.Mirror.cs`: `WireMirror`، رسم راهنما (خط‌چین فیروزه‌ای ۱px)، نقطه‌ی مرکز و لوزی، مسیریابی ماوس با `Drag.Axis`، Esc. `LoadSession` محور را روی بوم جدید می‌نشاند.",
        "راهنما فقط برای ابزارهای رنگ‌کننده (Brush/Eraser/Smudge) یا وقتی «Edit the axis» روشن است کشیده می‌شود؛ ابزارهای انتخاب را شلوغ نمی‌کند.",
      ],
      files: [
        f("src/PaintApp.Wpf/MainWindow.Mirror.cs", "فایل جدید."),
        f("src/PaintApp.Wpf/Panels/MirrorPanel.xaml", "فایل جدید."),
        f("src/PaintApp.Wpf/Panels/MirrorPanel.xaml.cs", "فایل جدید."),
        f("src/PaintApp.Wpf/Panels/AssistPanel.xaml", "عوض شد: اسلایدر زاویه."),
        f("src/PaintApp.Wpf/MainWindow.Tools.cs", "عوض شد: `Drag.Axis`، مسیریابی، Esc."),
        f("src/PaintApp.Wpf/MainWindow.xaml.cs", "عوض شد: `WireMirror`، `FitToCanvas`."),
        f("src/PaintApp.Wpf/MainWindow.xaml", "عوض شد: تب Mirror."),
      ],
      callouts: [
        { kind: "unverified", title: "آزمایش نشده", text: "ساخت با `-warnaserror` موفق است (یک خطای XAML — `TextBlock.TextWrapping` روی CheckBox — هنگام ساخت یافت و رفع شد)؛ پنجره هیچ‌وقت اجرا نشد. `ParamSlider` برای `float` از قبل با `AxisX` استفاده می‌شد؛ اتصال TwoWay به `AxisAngleDegrees` همان الگوست." },
      ],
    },
    {
      title: "گام ۴: تست‌ها، از جمله یک ضربه‌ی واقعی",
      body: [
        "۲۵ تست (تجمعی ۸۸۵): هر پیش‌فرض، `Off`، مشخصه‌ی محور پیش‌فرض، رویدادها، تعداد و برش راهنما، مسافت ثابت لوزی روی صفحه در هر زوم، گیت `EditAxis`، درگ مرکز و Esc، درگ لوزی با Shift، و دو تست با `CpuStrokeRunner`: آینه‌ی قطری یعنی تصویر برابر ترانهاده‌ی خودش (±۱٫۵/۲۵۵) و آینه‌ی ۴‌طرفه چهار کپی می‌کشد.",
      ],
      files: [f("tests/PaintApp.Core.Tests/MirrorControllerTests.cs", "فایل جدید.")],
    },
  ],
  changes: [
    "`StrokeAssist` رویداد دارد؛ `MirrorSetup`، `MirrorController`، `MirrorOverlay`، `MirrorPreset` تازه‌اند.",
    "پنجره: تب Mirror، راهنما، درگ محور، محور وسط بوم برای هر سند. `AssistPanel` برای اولین بار میزبانی می‌شود (Smoothing هم از همین‌جا قابل‌استفاده شد).",
    "تجمعی: ۸۸۵ تست (۸۶۰ + ۲۵). هیچ درسی حذف نشد.",
  ],
  testing: {
    manual: [
      "(ویندوز، انجام‌نشده) تب Mirror ← «Left | Right»: خط فیروزه‌ای وسط بوم؛ با براش بکشید: کپی آینه‌ای هم‌زمان.",
      "(ویندوز، انجام‌نشده) «Edit the axis» را روشن کنید و نقطه‌ی مرکز را بکشید؛ خاموشش کنید و روی همان نقطه رنگ کنید: باید رنگ شود.",
      "(ویندوز، انجام‌نشده) «Mandala ×8»: ۱۶ کپی؛ اسلایدر Radial count را عوض کنید، خط‌ها باید دنبالش بیایند.",
      "(ویندوز، انجام‌نشده) سند جدید با اندازه‌ی دیگر: محور باید وسط بوم جدید باشد.",
    ],
    automated: ["`MirrorControllerTests` (۲۵ مورد)؛ مجموع ۸۸۵ سبز با `-warnaserror`."],
    commonErrors: [
      { error: "آینه روشن است ولی هیچ کپی دیده نمی‌شود", cause: "محور در (۰،۰) مانده و کپی بیرون بوم است", fix: "`MirrorSetup.Apply` یا «Center the axis»؛ `FitToCanvas` در `LoadSession`." },
      { error: "راهنما با اسلایدر حرکت نمی‌کند", cause: "`StrokeAssist` رویداد نمی‌داد", fix: "اشتراک `assist.PropertyChanged += RedrawOverlay`." },
      { error: "رنگ‌کردن روی نقطه‌ی مرکز محور را می‌کشد", cause: "گیت `EditAxis` نبوده", fix: "`MirrorController.PointerDown` فقط وقتی `EditAxis` روشن است." },
      { error: "اسلایدر Axis X با درگ روی بوم به‌روز نمی‌شود", cause: "`Axis` فقط نام خودش را اعلام می‌کرد", fix: "setter سه نام را اعلام می‌کند." },
    ],
    debug: ["`assist.PropertyChanged` را موقتاً در کنسول چاپ کنید؛ هر تغییر باید دقیقاً یک بار بیاید.", "اگر راهنما ناپدید شد: `VisibleCanvasRect()` را چاپ کنید؛ خالی یعنی پنجره‌ی دید با بوم برخورد ندارد."],
  },
  projectManagement: {
    title: "ویژگی «تست‌شده در Core» تا وقتی کاربر به آن نرسد تمام‌شده نیست",
    points: [
      "پیش از هر نوبت: `grep` نام هر پنل/کنترلر در XAML و پنجره. اگر نتیجه‌ای نیست، ویژگی تمام نشده است.",
      "مقدار پیش‌فرضی که «درست ولی بی‌فایده» است (محور ۰،۰) باگ تجربه‌ی کاربر است؛ با تست مشخصه ثبتش کنید.",
      "هر آنچه در `.paintdoc` ذخیره نمی‌شود را صریح بنویسید (بدهی ۱۳۳).",
    ],
  },
  exercises: [
    { q: "چرا `Axis` سه رویداد می‌دهد؟", answer: "چون `AxisX` و `AxisY` فقط نمایش‌های `Axis` هستند و اسلایدرهای متصل به آن‌ها فقط با رویداد همان نام به‌روز می‌شوند." },
    { q: "ماندالا ×۸ چند کپی می‌کشد و چرا؟", hint: "گروه D_N.", answer: "۱۶ کپی: ۸ دوران، هر کدام با نسخه‌ی بازتاب‌شده‌اش (گروه دووجهی D₈ دارای ۲N عضو)." },
    { q: "یک تست بنویسید که بگوید آینه‌ی افقی (Horizontal) روی بوم ۲۰۰×۱۰۰ نقطه‌ی (۳۰، ۲۰) را به (۳۰، ۸۰) می‌برد.", answerCode: "var a = new StrokeAssist();\nMirrorSetup.Apply(a, MirrorPreset.Horizontal, 200, 100);\nvar dabs = new List<Dab> { new(new Vector2(30, 20), 10f) };\nSymmetryMath.Expand(dabs, 0, a);\nAssert.Equal(80f, dabs[1].Position.Y, 3);", answer: "محور افقی در y = ۵۰ است؛ y′ = ۲·۵۰ − ۲۰ = ۸۰." },
  ],
  resources: [
    { title: "Adobe — Symmetry in Photoshop (رفتار مرجع؛ در این نوبت بررسی نشد)", url: "https://helpx.adobe.com/photoshop/using/drawing-symmetry.html", kind: "official", verified: false },
    { title: "Microsoft Learn — INotifyPropertyChanged", url: "https://learn.microsoft.com/en-us/dotnet/api/system.componentmodel.inotifypropertychanged", kind: "official", verified: false },
    { title: "Microsoft Learn — Data binding overview (WPF)", url: "https://learn.microsoft.com/en-us/dotnet/desktop/wpf/data/", kind: "official", verified: false },
  ],
  dotnetNotes: [
    {
      version: "10",
      feature: "کلیدواژه‌ی `field` در property (C# 14): پشتیبان خودکار با منطق در setter",
      usedWhere: "`StrokeAssist`: setter ها با clamp و «فقط تغییر واقعی»، بدون فیلد دستی",
      url: "https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/keywords/field",
    },
  ],
};
