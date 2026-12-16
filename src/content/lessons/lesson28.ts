import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson28.code";

const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson28: Lesson = {
  id: "28-vector-edit",
  order: 28,
  title: "اشیای وکتور زنده: انتخاب، دستگیره‌های Scale/Rotate، ویرایش لنگرها و خط‌ها",
  subtitle:
    "گزارش کاربر: «وقتی شکلی می‌کشم دیگر راهی برای انتخاب و ویرایش آن، تغییر خط‌ها و دستگیره‌هایش نیست.» علت: شکل‌ها فوراً به پیکسل تبدیل می‌شدند. حالا شکل یک شیء زنده است و ابزار «Select shape» (K) دارد.",
  minutes: 150,
  tags: ["vector", "selection", "handles", "transform", "anchors", "direct selection", "VectorEditController", "compiled-not-run"],
  problem: {
    story: [
      "در `CommitShape` درس ۲۵ب شکل با `VectorRenderer.Commit` فوراً به پیکسل لایه تبدیل می‌شد؛ شیء وکتور هرگز در صحنه نمی‌ماند. ابزار Pen هم (قبل از درس ۲۷) وصل نبود. نتیجه: انتخاب، جابه‌جایی، تغییر اندازه، چرخش و ویرایش نقاط هیچ‌کدام ممکن نبود، با اینکه Core همه‌ی آن‌ها (صحنه‌ی تغییرناپذیر، `HitTest`، `AnchorEditing`) را داشت.",
      "**طراحی ما.** شکل ساخته‌شده یک `VectorObject` (مسیر محلی + `Affine2` + سبک) می‌شود و در صحنه می‌ماند. ابزار جدید `VectorSelect` (کلید K) موارد زیر را دارد: کلیک = انتخاب؛ کشیدن بدنه = جابه‌جایی؛ هشت دستگیره = Scale در محورهای **محلی** شیء (Shift = نسبت ثابت، Alt = از مرکز)؛ دستگیره‌ی بالای کادر = چرخش (Shift = گام ۱۵°)؛ دابل‌کلیک/Enter = ویرایش نقاط: کشیدن لنگر، کشیدن دستگیره‌ی بزیه (Alt = شکستن مماس)، دابل‌کلیک روی خط = افزودن لنگر، دابل‌کلیک روی لنگر = گوشه ⇄ نرم، Delete = حذف لنگر یا شیء، کلیدهای جهت = حرکت ۱ (با Shift ۱۰) پیکسل.",
      "**نکته‌ی صادقانه.** این رفتارها «طراحی ما»ست؛ رفتار دقیق Path Selection / Direct Selection در Photoshop بررسی نشد (Adobe از این محیط HTTP 403 داد). همچنین فقط شکل‌هایی که **یک زیرمسیر** دارند به لنگر تبدیل می‌شوند (مستطیل، مستطیل گرد، بیضی، چندضلعی، ستاره، خط و مسیر Pen)؛ چند زیرمسیر `null` برمی‌گرداند.",
    ],
    goals: [
      "شکل‌ها زنده بمانند، با Undo یک‌مرحله‌ای.",
      "کنترلر Core بدون WPF: انتخاب، پیش‌نمایش حین کشیدن (بدون آلودن Undo)، یک فرمان هنگام رها کردن.",
      "Scale در محورهای محلی، چرخش حول مرکز، ویرایش لنگر/دستگیره‌ی بزیه.",
      "تبدیل شکل آماده به لنگر (`AnchorConversion`).",
      "UI: کادر و دستگیره‌ها، نشانگر مناسب، کلیدها.",
    ],
  },
  prerequisites: ["درس ۲۳ (صحنه‌ی وکتور، `HitTest`)", "درس ۲۴ (`AnchorPath`، `AnchorEditing`)", "درس ۲۱ب (`Affine2`)", "درس ۲۷ (Pen و لایه‌ی وکتور زنده)"],
  solutions: [
    {
      name: "راه‌حل الف: پیش‌نمایش جدا + یک فرمان هنگام رها کردن (کنترلر)",
      description: "در حین کشیدن فقط یک نسخه‌ی پیش‌نمایش ساخته می‌شود؛ هنگام `PointerUp` یک `Update` = یک گام Undo.",
      pros: ["Undo تمیز: یک کشیدن = یک گام", "صحنه حین کشیدن بدون تغییر (ایمن در برابر لغو)", "قابل تست بدون UI"],
      cons: ["پنجره باید `DisplayObjects()` را بکشد، نه `Scene.Objects`"],
      chosen: true,
    },
    {
      name: "راه‌حل ب: در هر حرکت صحنه را به‌روز کنیم و فرمان‌های پشت‌سرهم را ادغام کنیم",
      description: "`Update` در هر `PointerMove` و ادغام فرمان‌ها در `UndoStack`.",
      pros: ["نمایش ساده"],
      cons: ["نیاز به منطق ادغام در تاریخچه", "لغو با Esc باید همه‌ی گام‌ها را برگرداند", "رویداد تغییر صحنه در هر حرکت"],
    },
  ],
  decision: "الف. ساده‌تر و ایمن‌تر است و تاریخچه را دست‌نخورده می‌گذارد.",
  design: {
    text: [
      "**Scale در محور محلی.** کادر = مستطیل حدود نقاط مسیر در مختصات محلی، عبور داده‌شده از `Transform`. برای دستگیره‌ای که لبه‌های `xs∈{−1,0,1}` و `ys∈{−1,0,1}` را می‌کشد: محور لنگر `pivot` لبه‌ی مقابل است (Alt: مرکز)؛ `s = (pointer_local − pivot) / (start_local − pivot)` برای هر محور حرکت‌کرده؛ `Transform' = Scale(sx, sy, pivot) ثم Transform` (در `Affine2`: `Scale(...).Then(Transform)`). Shift روی گوشه: `s = sx` یا `sy` هرکدام بزرگ‌تر (با علامت). حداقل |s| = 0٫۰۱ تا ماتریس تکین نشود. محور با طول صفر (خط افقی) دستگیره‌ی ارتفاع ندارد.",
      "**چرخش.** `c` = مرکز کادر روی بوم؛ `Δ = atan2(p − c) − atan2(start − c)` به درجه؛ Shift: گرد به مضرب ۱۵؛ `Transform' = Transform.Then(Rotation(Δ, c))`. دستگیره‌ی چرخش در راستای (مرکز ← وسط لبه‌ی بالا) به اندازه‌ی ۲۶ پیکسل صفحه بیرون از کادر است.",
      "**گره‌ها.** نقطه به مختصات محلی برگردانده می‌شود (`Transform⁻¹`) و از `AnchorEditing.MoveAnchor/MoveHandle` استفاده می‌شود؛ ناوردای درس ۲۴ حفظ می‌شود: `Path == Anchors.ToVectorPath()`. شکل بدون لنگر قبل از ورود به حالت گره با `AnchorConversion.FromPath` تبدیل می‌شود (یک گام Undo).",
    ],
    diagram: `  PointerDown ─► دستگیره؟ ──ندارد──► HitTest صحنه ──ندارد──► Deselect
        │ دارد                     │ دارد
        ▼                          ▼
   _original = Selected       Select + Body
   PointerMove ─► _preview = Compute(_original, p, shift, alt)   (صحنه و Undo دست‌نخورده)
   PointerUp   ─► editor.Update(id, _ => _preview)               (یک گام Undo)
   WPF: DisplayObjects() ← پیش‌نمایش، GetOverlay() ← کادر/دستگیره/گره‌ها`,
    diagramCaption: "پیش‌نمایش در حین کشیدن؛ یک فرمان در پایان.",
  },
  steps: [
    {
      title: "گام ۱: تبدیل مسیر آماده به لنگر",
      body: ["`AnchorConversion.FromPath`: `Line` ← لنگر گوشه؛ `Cubic` ← دستگیره‌ی خروجی قبلی و ورودی بعدی؛ `Close` ← بسته (لنگر آخر که روی اولی افتاده ادغام می‌شود)؛ لنگر نرم اگر دو دستگیره هم‌خط و مخالف باشند. بیش از یک زیرمسیر ← `null`."],
      files: [f("src/PaintApp.Core/Vector/AnchorConversion.cs", "فایل جدید.")],
    },
    {
      title: "گام ۲: کنترلر ویرایش",
      body: ["`VectorEditController`: انتخاب، `HitHandle`، `PointerDown/Move/Up`، `CancelDrag`، `GetOverlay`، `EnterNodeMode`، `DeleteSelection`، `InsertAnchorAt`، `ToggleAnchorAt`، `Nudge`. شعاع‌ها بر حسب پیکسل صفحه و با زوم تقسیم می‌شوند."],
      files: [f("src/PaintApp.Core/Vector/VectorEditController.cs", "فایل جدید.")],
    },
    {
      title: "گام ۳: ابزار جدید و اتصال به پنجره",
      body: [
        "`ToolKind.VectorSelect` (کلید K) به کاتالوگ آمد و از `IsShape` کنار گذاشته شد. `CommitShape` حالا شیء زنده می‌سازد، انتخابش می‌کند و ابزار را به Select می‌برد. `MainWindow.VectorEdit.cs`: رسم کادر، دستگیره‌ها و گره‌ها، نشانگر، دابل‌کلیک و کلیدها. `DrawVectorLayer` از `_edit.DisplayObjects()` می‌کشد تا پیش‌نمایش دیده شود.",
      ],
      files: [
        f("src/PaintApp.Core/App/ToolCatalog.cs", "ابزار VectorSelect."),
        f("src/PaintApp.Wpf/MainWindow.VectorEdit.cs", "فایل جدید."),
        f("src/PaintApp.Wpf/MainWindow.Vector.cs", "نمایش با DisplayObjects و دستگیره‌ها."),
        f("src/PaintApp.Wpf/MainWindow.Tools.cs", "CommitShape زنده، Drag.Edit، دابل‌کلیک."),
        f("src/PaintApp.Wpf/MainWindow.xaml.cs", "ساخت VectorEditController."),
      ],
      callouts: [{ kind: "unverified", title: "اجرا نشده", text: "ظاهر دستگیره‌ها، نشانگرها و دابل‌کلیک (WPF `ClickCount`) فقط کامپایل شده‌اند. نشانگر Scale با چرخش شیء هم‌جهت نمی‌شود (بدهی)." }],
    },
    {
      title: "گام ۴: تست‌ها",
      body: ["۱۹ تست: تبدیل مستطیل/بیضی/چند زیرمسیر؛ انتخاب و لغو؛ جابه‌جایی به‌صورت پیش‌نمایش؛ Scale (گوشه، Shift، Alt، لبه، شیء چرخیده)؛ چرخش و گام ۱۵°؛ ویرایش لنگر و دستگیره (Alt)؛ تبدیل خودکار شکل؛ درج/حذف/تبدیل لنگر؛ حذف و Nudge؛ کادر و دستگیره‌ها؛ خط افقی؛ اثر زوم."],
      files: [f("tests/PaintApp.Core.Tests/VectorEditTests.cs", "فایل جدید؛ ۱۹ تست.")],
    },
  ],
  changes: ["`AnchorConversion`، `VectorEditController`، `ToolKind.VectorSelect`.", "`CommitShape` شیء زنده می‌سازد (دیگر فوری به پیکسل تبدیل نمی‌شود).", "تجمعی: ۷۳۶ تست."],
  testing: {
    manual: ["(ویندوز، انجام‌نشده) مستطیل بکشید ← K ← کشیدن بدنه، دستگیره‌ها، چرخش.", "Enter ← نقاط؛ کشیدن لنگر؛ دابل‌کلیک روی لبه ← لنگر تازه؛ Delete.", "Ctrl+Z هر مرحله را برمی‌گرداند؛ Esc حین کشیدن لغو می‌کند."],
    automated: ["`VectorEditTests` (۱۹)؛ مجموع ۷۳۶ سبز با `-warnaserror`؛ Wpf و ابزار Preview ساخته شدند."],
    commonErrors: [
      { error: "شکل بعد از چرخش کج scale می‌شود", cause: "Scale در محور بوم انجام شده", fix: "نقطه را به مختصات محلی ببرید و `Scale(...).Then(Transform)`." },
      { error: "هر حرکت یک گام Undo می‌سازد", cause: "`Update` در PointerMove", fix: "فقط پیش‌نمایش در Move، `Update` در Up." },
    ],
    debug: ["`GetOverlay()` را چاپ کنید؛ اگر `Box[0]` با `Transform.Apply(l,t)` نمی‌خواند تبدیل اشتباه است.", "مستطیل HitTest را با tolerance بزرگ‌تر آزمایش کنید."],
  },
  projectManagement: {
    title: "ابزار تعاملی = ماشین حالت + پیش‌نمایش + یک فرمان",
    points: ["هر درگ یک فرمان؛ پیش‌نمایش جدا.", "شعاع‌های اشاره بر حسب پیکسل صفحه.", "بدهی را بنویسید: چرخش نشانگر، چند زیرمسیر، انتخاب چندتایی، ذخیره‌ی اشیای وکتور در فایل."],
  },
  exercises: [
    { q: "چرا `Scale(sx,sy,pivot).Then(Transform)` و نه برعکس؟", answer: "ترتیب «اول Scale در محور محلی، بعد Transform قبلی» یعنی کشیدن در محور خود شیء؛ برعکس آن در محور بوم می‌کشد (کج در شیء چرخیده). تست `Scale_OfARotatedObject_FollowsItsOwnAxes` این را می‌سنجد." },
    { q: "چه چیزی انتخاب چندتایی را سخت می‌کند؟", answer: "کادر مشترک و Transform مشترک؛ باید یا گروه ساخت یا هر شیء را با ماتریس گروه ترکیب کرد. پیاده نشد." },
  ],
  resources: [
    { title: "Adobe — Modify shapes / paths (Photoshop)", url: "https://helpx.adobe.com/photoshop/using/modifying-shapes.html", kind: "official", verified: false },
    { title: "Microsoft Learn — StreamGeometry", url: "https://learn.microsoft.com/en-us/dotnet/api/system.windows.media.streamgeometry", kind: "official", verified: true },
  ],
  dotnetNotes: [],
  dotnetNoNewNote: "قابلیت تازه‌ی .NET 10/11 لازم نبود. لینک Adobe با HTTP 403 باز نشد؛ رفتار Photoshop بررسی نشد.",
};
