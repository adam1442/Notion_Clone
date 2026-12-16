import type { Lesson } from "../types";

const r = String.raw;

/** بخش‌های پایانی درس ۲۲ (تغییرات، تست، مدیریت پروژه، تمرین، منابع). */
export const tail: Pick<Lesson, "changes" | "testing" | "projectManagement" | "exercises" | "resources" | "dotnetNotes" | "dotnetNoNewNote"> = {
  changes: [
    "جدید: `Artboards/Artboard.cs`، `ArtboardSet.cs`، `ArtboardCompositor.cs`، `ArtboardEditor.cs` (شامل `ArtboardCommand`)، `ArtboardGeometry.cs`؛ `Documents/ArtboardManifest.cs`؛ `Panels/ArtboardPanel.xaml(.cs)`؛ `ArtboardTests.cs`؛ `Figures22.cs` و تصاویر `l22-clipping.png` و `l22-export.png`.",
    "**تغییر در فایل‌های موجود (هفت فایل، همه کامل در گام‌ها):** `TreeCompositor.cs` (فقط `CompositeChildren` ← `public CompositeNodes`)، `PaintDocument.cs` (+`Artboards`)، `DocumentFormat.cs` (`Version` ۱ ← ۲)، `ManifestParser.cs`، `DocumentSnapshot.cs`، `DocumentWriter.cs`، `DocumentReader.cs`.",
    "**هیچ فایل موتور براش، پریست، Smudge، انتخاب یا Transform تغییر نکرد.**",
    "فایل‌های ذخیره‌شده از این درس به بعد `version: 2` دارند؛ برنامه‌ی درس ۱۹ تا ۲۱ب آن‌ها را با پیام «نسخه‌ی تازه‌تر» رد می‌کند. فایل نسخه‌ی ۱ همچنان باز می‌شود.",
    "تست‌های تجمعی: ۵۰۸ ← ۵۶۷ (+۵۹). ۵۰۸ تست قبلی بدون ویرایش سبز ماندند.",
  ],
  testing: {
    manual: [
      "(ویندوز و GPU لازم؛ **اجرا نشده**) پس از سیم‌کشی: سه آرت‌بورد بسازید، روی یکی نقاشی کنید و با قلم از مرز بیرون بزنید؛ بیرون مرز نباید دیده شود. مرز را بزرگ کنید؛ خط باید برگردد.",
      "(**اجرا نشده**) Arrange بزنید؛ محتوا با آرت‌بوردها بیاید؛ یک Ctrl+Z همه را برگرداند. سند را ذخیره و باز کنید؛ نام، پس‌زمینه و قفل بماند.",
      "(**اجرا نشده**) گروه آرت‌بورد را در پنل لایه‌ها به پوشه‌ی دیگری بکشید؛ آرت‌بورد باید از فهرست پنل آرت‌بورد برود و محتوا بدون کلیپ دیده شود؛ Ctrl+Z برگرداند.",
    ],
    automated: [
      "`dotnet test tests/PaintApp.Core.Tests -c Release` ⇒ ۵۶۷ تست؛ در این نوبت اجرا شد و همه سبز بود (۵۰۸ تست قبلی بدون ویرایش).",
      "`dotnet build src/PaintApp.Wpf -warnaserror` و ابزار Preview بدون خطا ساخته شدند (همان `node scripts/course.mjs verify 22`).",
      "**جهش (mutation) دستی، ۱۴ مورد، اسکریپت یک‌بارمصرف:** ۱۳ مورد گرفته شد. شکارشده: شکستن ردیف با `>=`، گوشه به‌جای مرکز در `OwnerFor`، حد بالای `ClampShift`، لبه‌ی راست شامل، نادیده‌گرفتن پس‌زمینه، نادیده‌گرفتن Opacity، `At` از پایین، نماندن سوراخ در `MovePixels`، جای درج در `FromNodes`، نادیده‌گرفتن قفل، فعال‌ماندن PassThrough پس از بارگذاری، حذف مهاجرت داخلی، و «Remove آرت‌بورد را در مجموعه نگه می‌دارد» (این یکی در دور اول زنده ماند؛ تست `Remove_ForgetsTheBoard_AndUndoRemembersIt` اضافه شد و بعد گرفته شد). **یک جهش معادل:** ترتیب نوشتن وصله‌ها در Undo؛ در یک عملیات هیچ سطحی دو وصله ندارد، پس ترتیب اثری ندارد.",
    ],
    commonErrors: [
      { error: "آرت‌بورد پس از جابه‌جایی گروه در پنل لایه‌ها «غیب» شد", cause: "گروه دیگر فرزند مستقیم ریشه نیست؛ آرت‌بورد غیرفعال است (طراحی ما)", fix: "گروه را به ریشه برگردانید (Ctrl+Z)؛ مستطیل و پس‌زمینه یادش مانده‌اند" },
      { error: "پس از Move محتوای آرت‌بورد با یک بلوک سرریز قاطی شد", cause: "لایه‌ها بیرون مستطیل هم پیکسل دارند و مقصد روی آن‌ها می‌افتد", fix: "قاعده‌ی source-over است؛ برای پاک‌کردن سرریز، مرز را بزرگ کنید یا لایه را پاک کنید" },
      { error: "Move «false» برمی‌گرداند و هیچ‌چیز نمی‌شود", cause: "قفل، ماسک روی گروه یا فرزندان (با محتوا)، یا آرت‌بورد کنار لبه‌ی بوم است و شیفت بریده‌شده صفر می‌شود", fix: "قفل را بردارید؛ برای ماسک `withContent: false` یا تمرین ۴" },
      { error: "فایل در برنامه‌ی قدیمی باز نمی‌شود: «نسخه‌ی تازه‌تر»", cause: "قالب ۲ عمداً قدیمی‌ها را رد می‌کند", fix: "برنامه را به‌روز کنید؛ در Core دنبال بازگشت به ۱ نباشید" },
      { error: "خروجی شفاف حاشیه‌ی تیره دارد", cause: "رنگ premultiplied به‌جای straight نوشته شده", fix: "`ToStraight` را به کار ببرید (تست `ToStraight_Cases`)" },
      { error: "تصویر روی GPU وارونه است", cause: "ترتیب ردیف `BottomFirst` به `ArtboardEditor` داده نشده", fix: "آرگومان `SurfaceRowOrder` را بدهید" },
    ],
    debug: [
      "خروجی `ArtboardCompositor.Render` را مثل `Figures22` به PNG بنویسید؛ کلیپ اشتباه، پس‌زمینه‌ی جاافتاده یا هاله‌ی straight/premultiplied همان‌جا پیداست.",
      "`ArtboardSet.All` (داخلی) را با `Active` مقایسه کنید: اختلاف یعنی گروهی از سطح بالا بیرون رفته است.",
      "هشدارهای `DocumentLoadResult.Warnings` را برای فایل مشکوک چاپ کنید؛ هر ترمیم آرت‌بورد آنجا ثبت می‌شود.",
    ],
  },
  projectManagement: {
    title: "ADR کوتاه: آرت‌بورد روی گروه، «زنده» از درخت، و نسخه‌ی ۲",
    points: [
      "**مدل:** آرت‌بورد = گروه سطح‌بالا + سه واقعیت. نام و غیره فقط یک جا ذخیره می‌شوند. هزینه: حافظه‌ی لایه‌ها کوچک نمی‌شود، بوم ثابت است، آرت‌بورد تودرتو نیست.",
      "**زنده بودن مشتق از درخت** به‌جای همگام‌سازی دستی: کد کمتر و خطای ناهماهنگی کمتر؛ هزینه: `Active` هر بار درخت سطح اول را می‌پیماید (≤ ۲۰۰۰ گره).",
      "**نسخه‌ی ۲ به‌جای فیلد اختیاری در ۱:** ریسک «از دست رفتن بی‌صدا» با رد صریح برنامه‌ی قدیمی حذف می‌شود؛ هزینه: فایل‌های جدید در برنامه‌ی قدیمی باز نمی‌شوند.",
      "**یک Memento برای همه‌ی عملیات:** افزودن عملیات جدید = یک متد جدید، بدون فرمان جدید. هزینه: هر Capture آرایه‌ی فرزندان ریشه را کپی می‌کند (O(تعداد فرزندان)).",
      "بدهی‌ها: GPU، ابزار روی بوم، بوم بی‌نهایت، Duplicate، جابه‌جایی ماسک، کلیپ زنده هنگام نقاشی، خروجی فایل (درس ۲۵).",
    ],
    example: {
      path: "commands/22-git.sh",
      lang: "bash",
      snippetOnly: true,
      code: r`
git checkout -b lesson-22-artboards
git add src/PaintApp.Core/Artboards src/PaintApp.Core/Documents src/PaintApp.Core/Layers/TreeCompositor.cs src/PaintApp.Wpf/Panels/ArtboardPanel.* tests tools commands
git commit -m "feat(artboards): group-based artboards, clipping compositor, memento editor, paintdoc v2 with v1 migration"
`,
    },
  },
  exercises: [
    {
      q: "یک عملیات «Duplicate artboard» (در Adobe با Alt-drag) بنویسید. چه چیزی را باید کپی کرد و چه چیزی را نباید؟",
      hint: "هر لایه‌ی کپی سطح تازه می‌خواهد (`factory.Create`)؛ Guid‌ها باید تازه باشند.",
      answer: "گروه و همه‌ی زیرگره‌ها باید عمیقاً کپی شوند با Guid تازه و سطح پیکسلی تازه (`ReadPixels` سپس `WritePixels`)؛ آرت‌بورد تازه با همان پس‌زمینه ولی قفل‌نشده، کنار اصلی. ماسک‌ها هم کپی شوند. همه چیز در یک `ArtboardState`/فرمان باشد (حافظه‌ی Undo = دو برابر پیکسل‌های کپی‌شده نیست، فقط نگه‌داشتن مرجع‌ها).",
      answerCode: r`
// نوشته‌ی آزمایش‌نشده (طرح)
public Artboard? Duplicate(Artboard source, int dx, int dy)
{
    ArtboardState before = ArtboardState.Capture(document);
    LayerGroup copy = DeepCopy(source.Group);              // Guid تازه، factory.Create + WritePixels
    Root.InsertChild(Root.Children.Count, copy);
    var board = new Artboard(copy, shifted bounds, source.Background);
    Set.Add(board);
    Finish("Duplicate artboard", before, [], LayerTree.DeepBytes(copy));
    return board;
}
`,
    },
    {
      q: "هنگام کشیدن یک لایه‌ی آزاد روی یک آرت‌بورد، آن را خودکار تودرتو کنید و گزینه‌ی «جلوگیری» بگذارید.",
      hint: "`ArtboardGeometry.OwnerFor` را با ناحیه‌ی غیرشفاف لایه صدا بزنید و `LayerTreeEditor.Move` را به کار ببرید.",
      answer: "مالک = `OwnerFor(set.Active.Reverse(), b => b.Bounds, contentRect)` (از بالا). اگر مالک بود و جلوگیری خاموش بود، لایه را به گروه او با `Move` ببرید و اگر مالک نبود و لایه داخل گروهی آرت‌بورد بود آن را به ریشه بیرون بکشید. دو `Move` جدا دو گام Undo می‌شوند؛ برای یک گام باید `ChildrenSnapshotCommand` با دو `ChildrenChange` ساخت. قاعده‌ی Adobe برای لایه‌ی نیمه‌داخل را من نمی‌دانم؛ مرکز، انتخاب ماست.",
    },
    {
      q: "دکمه‌ی Apply در `ArtboardPanel` چند گام Undo می‌سازد. آن را یک گام کنید.",
      hint: "`Change` عمومی نیست؛ یک `Batch(name, Action)` که Capture و Finish را دور چند تغییر می‌پیچد.",
      answer: "`Batch` حالت را یک‌بار Capture می‌کند، `apply` را صدا می‌زند (که مستقیم `board.Group.Name`، `Background`، `Locked`، `Bounds` را عوض می‌کند، نه از راه متدهای عمومی که خودشان فرمان می‌گذارند) و یک `Finish` می‌کند. اعتبارسنجی (قفل، بریدن مرز) باید پیش از `apply` تکرار شود.",
      answerCode: r`
// نوشته‌ی آزمایش‌نشده
public bool Batch(string name, Action apply)
{
    ArtboardState before = ArtboardState.Capture(document);
    apply();
    Finish(name, before, [], 0);
    return true;
}
`,
    },
    {
      q: "جابه‌جایی «با محتوا» وقتی ماسک هست رد می‌شود. طرحی بدهید که ماسک هم جابه‌جا شود. چه چیزی ممکن است خراب شود؟",
      answer: "ماسک هم یک سطح به اندازه‌ی بوم است؛ باید همان وصله‌ی `MovePixels` روی سطح ماسک اجرا شود. مشکل: «سوراخ» برای لایه شفاف است ولی برای ماسک «شفاف» معنایی ندارد؛ مقدار پر‌کردن مبدأ باید مقدار «بیرون» ماسک باشد (سفید برای RevealAll، سیاه برای HideAll). ماسک گروه خود آرت‌بورد (که کل آرت‌بورد را می‌پوشاند) با مستطیل جابه‌جا می‌شود. برای همین در این درس رد شد، نه جابه‌جا.",
    },
    {
      q: "`AsOnCanvas` برای هر گره یک آرایه‌ی یک‌عضوی می‌سازد. بدون تغییر نتیجه، تخصیص را حذف کنید.",
      answer: "یک متد `TreeCompositor.CompositeNode(node, x, y, backdrop)` بسازید که بدنه‌ی حلقه‌ی `CompositeNodes` را برای یک گره اجرا کند و `CompositeNodes` آن را در حلقه صدا بزند. تست `WithoutBoards_ResultIsExactlyTheTreeCompositor` بایت‌به‌بایت برابری را قفل می‌کند. اندازه‌گیری پیش و پس را خودتان انجام دهید؛ من اندازه‌گیری نکردم.",
    },
  ],
  resources: [
    { title: "Adobe — Create artboard documents in Photoshop (خلاصه‌ی صفحه از نتایج جست‌وجو دیده شد: Artboard from Layers / from Group؛ صفحه با web_fetch باز نشد)", url: "https://helpx.adobe.com/photoshop/using/artboards.html", kind: "official", verified: false },
    { title: "Adobe Learn — Design for mobile and web using artboards (خلاصه از جست‌وجو: ظرف مثل گروه ویژه، کلیپ با مرز، لایه‌های بیرون کلیپ نمی‌شوند، auto-nesting و Prevent Auto-Nesting، قفل موقعیت؛ صفحه باز نشد)", url: "https://helpx.adobe.com/mena_en/photoshop/how-to/design-with-artboards.html", kind: "official", verified: false },
    { title: "Adobe — Export documents, layers, and artboards in Photoshop (خلاصه از جست‌وجو: Artboards To Files، گزینه‌های ناحیه‌ی هم‌پوشان و پس‌زمینه؛ صفحه باز نشد)", url: "https://helpx.adobe.com/ee/photoshop/using/export-artboards-layers.html", kind: "official", verified: false },
    { title: "Julieanne Kost — Working with Artboards in Photoshop (وبلاگ؛ خلاصه از جست‌وجو: رنگ پس‌زمینه‌ی آرت‌بورد همان‌طور که دیده می‌شود صادر می‌شود)", url: "https://jkost.com/blog/2015/06/artboards-in-photoshop-cc-2015.html", kind: "community", verified: false },
    { title: "Khronos — glScissor (برای طرح GPU؛ با web_fetch باز نشد؛ رفتار glClear زیر scissor بررسی نشد)", url: "https://registry.khronos.org/OpenGL-Refpages/gl4/html/glScissor.xhtml", kind: "official", verified: false },
  ],
  dotnetNotes: [],
  dotnetNoNewNote:
    "این درس ویژگی تازه‌ی .NET 10/11 را به کار نبرد. از سازنده‌ی اصلی (primary constructor)، عبارت مجموعه (`[]`)، `record struct` و `System.Text.Json.Nodes` استفاده شد که قدیمی‌ترند؛ ادعایی درباره‌ی نسخه‌ی عرضه‌ی آن‌ها نشده است.",
};
