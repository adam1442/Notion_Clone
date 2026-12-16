import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson35b.code";

const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson35b: Lesson = {
  id: "35b-self-check-windows",
  order: 35.1,
  title: "خودآزمایی روی ویندوز: SelfCheck، چک‌لیست دستی و منوی Help",
  subtitle:
    "تا اینجا همه‌ی تأییدها روی لینوکس و فقط برای Core بوده؛ پنجره هرگز اجرا نشده. این درس سه چیز به پروژه‌ی .NET اضافه می‌کند تا بتوانید روی ویندوز خودتان بررسی کنید: `SelfCheck` (هشت بررسی سرتاسری که همان کد برنامه را روی دستگاه شما اجرا می‌کند)، `ManualChecklist` (آنچه فقط با چشم دیده می‌شود، به‌صورت داده) و منوی Help (Self-check، Surface info، Windows checklist). ۷ تست تازه (تجمعی ۹۶۷). موفق‌شدن SelfCheck درباره‌ی WPF، OpenGL یا قلم چیزی نمی‌گوید.",
  minutes: 70,
  tags: ["diagnostics", "self-check", "manual checklist", "WPF menu", "mutation test", "extensibility", "core-tested"],
  problem: {
    story: [
      "وضعیت: HANDOFF همه‌ی نوبت‌ها یک بدهی ثابت دارد: «اجرای واقعی روی ویندوز انجام نشده». ممیزی خودکار نوبت ۳۰ هم نشان داد ۱۹ نوع عمومی Core در هیچ فایل دیگری نام برده نمی‌شوند (بیشترشان کمکی‌اند) و مسیر GPU (`PaintApp.Rendering`) در پنجره چرخانده نمی‌شود. از لینوکس نمی‌شود WPF و OpenGL را اجرا کرد؛ پس چیزی که می‌شود ساخت، **ابزاری است که خودِ شما روی ویندوز اجرا کنید و نتیجه را ببینید یا برای ما بفرستید.**",
      "**محدودیت آشکار:** SelfCheck فقط Core را می‌آزماید (همان `CpuStrokeRunner`، `TiledSurface`، `DocumentSession`، `StrokeWorker`، …). این‌که منو، ماوس، `WriteableBitmap` یا شیدر درست کار می‌کنند را فقط چشم شما می‌بیند؛ برای همین `ManualChecklist` هست. هیچ‌کدام از موارد چک‌لیست دستی را ما اجرا نکرده‌ایم.",
    ],
    goals: [
      "`SelfCheck`: فهرست قابل‌گسترش از بررسی‌ها؛ هر بررسی با برگرداندن رشته موفق و با استثنا ناموفق است؛ استثنا به گزارش FAIL تبدیل می‌شود و بقیه‌ی بررسی‌ها اجرا می‌شوند.",
      "`ManualChecklist`: بخش دستی به‌صورت داده + خروجی مارک‌داون.",
      "`SurfaceInfo`: متن کوتاه درباره‌ی نوع سطح و کاشی‌های لایه‌ی فعال.",
      "منوی Help در پنجره، با `MessageBox` و یک فایل گزارش در `%TEMP%`.",
      "تست اینکه بررسی‌ها واقعاً شکست را می‌گیرند (جهش: سطح خراب).",
    ],
  },
  prerequisites: ["درس ۳۵ (`SurfaceFactories`، `TiledSurface`)", "درس ۳۴ (`StrokeWorker`)", "درس ۱۹ (`DocumentSession`)", "درس ۱۸ و ۲۵ (ترکیب، CRC در PNG)"],
  solutions: [
    {
      name: "راه‌حل الف: فقط یک فایل مارک‌داون با دستورالعمل دستی",
      description: "یک `CHECKLIST.md` کنار پروژه.",
      pros: ["بدون کد"],
      cons: ["هیچ بخشی خودکار نیست؛ فایل از کد جدا می‌شود و کهنه می‌شود", "هیچ چیزی نمی‌گوید «الان روی دستگاه من Core درست کار می‌کند»"],
    },
    {
      name: "راه‌حل ب: آزمون خودکار رابط (UI Automation) روی ویندوز",
      description: "ابزاری که پنجره را شروع کند و روی منوها کلیک کند.",
      pros: ["پوشش رابط"],
      cons: ["وابستگی سنگین، فقط ویندوز و در این محیط قابل اجرا نیست؛ پس هر کدی که بنویسیم «آزمایش نشده» می‌ماند", "بررسی ابزارها در این درس انجام نشد"],
    },
    {
      name: "راه‌حل ج: SelfCheck در Core + چک‌لیست دستی به‌صورت داده + منوی Help (انتخاب‌شده)",
      description: "بررسی‌های سرتاسری Core در لینوکس تست می‌شوند و روی ویندوز با یک کلیک اجرا می‌شوند؛ بخش دستی داده است و تست کامل‌بودنش را نگه می‌دارد.",
      pros: ["همان کد برنامه روی دستگاه شما اجرا می‌شود", "هر بررسی تازه یک خط در فهرست است", "گزارش متنی برای ارسال"],
      cons: ["رابط، GPU و قلم را نمی‌پوشاند (چک‌لیست دستی)", "منوی Help خودش اجرا نشده است"],
      chosen: true,
    },
  ],
  decision:
    "ج. تنها راهی است که هم اکنون قابل‌ساخت و قابل‌تست است و صادقانه مرز «خودکار / دستی» را نشان می‌دهد. راه‌حل ب می‌تواند بعداً روی ویندوز اضافه شود.",
  design: {
    text: [
      "**قرارداد:** `SelfCheckItem(Id, Lessons, Title, Run)`؛ `Run` یک رشته‌ی توضیح برمی‌گرداند یا استثنا می‌دهد. `SelfCheck.Run` استثنا را می‌گیرد، `SelfCheckResult` با `Passed = false` می‌سازد و ادامه می‌دهد. افزودن بررسی تازه = یک خط در `SelfCheck.Checks` (طراحی ما برای «بدون بازنویسی»).",
      "**هشت بررسی:** (۱) سطح کاشی‌ای و تخت همان ضربه را می‌دهند (۳۵). (۲) seed یکسان ⇒ پیکسل یکسان؛ seed دیگر ⇒ scatter متفاوت (۴، ۱۰). (۳) Undo خالی و Redo همان پیکسل‌ها (۲۶) روی سطح انتخاب‌شده‌ی برنامه. (۴) Save/Open سند روی دیسک (۱۹) با همان سطح. (۵) Multiply با سفید و Screen با سیاه پس‌زمینه را نگه می‌دارند (۱۸). (۶) CRC‑32 رشته‌ی `123456789` برابر `0xCBF43926` (۲۵؛ مقدار مرجع استاندارد CRC، در PNG برای هر chunk). (۷) آینه‌ی Vertical متقارن است با تحمل ۲ واحد در آلفا (۳۰، ۳۲پ). (۸) کارگر غیرهمزمان همان پیکسل‌های رانر مستقیم را می‌دهد (۳۴).",
      "**چرا بررسی ۷ تحمل ۲ دارد؟** آینه‌ی dabها در ممیز شناور است و گرد کردن بایت می‌تواند ۱ تا ۲ واحد اختلاف بدهد. این تحمل حدس ماست؛ روی این ماشین اختلاف بزرگ‌تر از ۲ دیده نشد (در تست‌ها).",
      "**نخ:** `SelfCheck.Run` با `Task.Run` از رابط اجرا می‌شود چون بررسی‌ها سطح و سند خودشان را می‌سازند و به سند باز دست نمی‌زنند؛ فقط پیش از آن `SettleWorker()` صدا زده می‌شود. `Process.Start` برای باز کردن فایل `.md` باید `UseShellExecute = true` داشته باشد (در .NET پیش‌فرض `false` است؛ مستندات Microsoft).",
    ],
    diagram: `  Help ▸ Self-check…  ──► Task.Run(SelfCheck.Run(_surfaces)) ──► SelfCheckReport
                                   │ هر Check: رشته ⇒ PASS / استثنا ⇒ FAIL (بقیه ادامه می‌دهند)
                                   ▼
        MessageBox (خلاصه)  +  %TEMP%\\paintapp-selfcheck.txt (گزارش + چک‌لیست دستی)
  Help ▸ Surface info…     ──► SurfaceInfo.Describe(_surfaces, ActiveLayer().Surface)
  Help ▸ Windows checklist…──► ManualChecklist.ToMarkdown() ─► %TEMP%\\paintapp-checklist.md ─► شل`,
    diagramCaption: "بخش خودکار فقط Core را می‌آزماید؛ بخش دستی آنچه را که چشم لازم دارد فهرست می‌کند.",
  },
  steps: [
    {
      title: "گام ۱: `SelfCheck` و گزارش",
      body: [
        "هر بررسی از `Require` استفاده می‌کند که با `[DoesNotReturnIf(false)]` علامت خورده تا تحلیل nullable بعد از آن بداند `Command` تهی نیست (بدون آن، ساخت با `-warnaserror` شکست خورد). بررسی‌ها seed ثابت و بوم ۲۰۰×۲۰۰ دارند.",
        "دو سربار `Run` وجود دارد: یکی از فهرست ثبت‌شده با فیلتر شناسه، و یکی با فهرست دلخواه (برای تست خطا). **کد آزمایش‌شده (لینوکس)**؛ روی ویندوز اجرا نشده.",
      ],
      files: [f("src/PaintApp.Core/Diagnostics/SelfCheck.cs", "فایل جدید.")],
    },
    {
      title: "گام ۲: چک‌لیست دستی و `SurfaceInfo`",
      body: [
        "`ManualChecklist.Items` ۱۶ مورد دارد (پنجره، سطح کاشی‌ای، SelfCheck، پارامترهای براش، پریست، لایه/ترکیب، ذخیره، Smudge، انتخاب، آرت‌بورد/خروجی، وکتور/Pen، Ctrl+T، آینه، پنل Finish، نمایش کاشی‌ای و براش غیرهمزمان). **هیچ‌کدام اجرا نشده**؛ برچسب کنترل‌ها (جز منوی بالا) ممکن است کمی با پنجره‌ی شما فرق کند و مقصود هر گام مهم است. `ToMarkdown` فهرست را با خانه‌ی `[ ]` برای علامت‌زدن می‌نویسد.",
        "`SurfaceInfo.Describe` متن محض است: نوع سطح، تعداد کاشی‌های لایه‌ی فعال و مقایسه با آرایه‌ی تخت.",
      ],
      files: [f("src/PaintApp.Core/Diagnostics/ManualChecklist.cs", "فایل جدید."), f("src/PaintApp.Core/Diagnostics/SurfaceInfo.cs", "فایل جدید.")],
    },
    {
      title: "گام ۳: منوی Help در پنجره",
      body: [
        "`MainWindow.xaml` کامل آمده؛ تنها تغییر: منوی `_Help` با سه گزینه. هندلرها در فایل جزئی جدید `MainWindow.SelfCheck.cs` هستند تا فایل‌های بزرگ‌تر کوچک بمانند. از `MessageBox` استفاده شد تا XAML تازه‌ای (و خطای احتمالی آن) نباشد.",
        "**آزمایش نشده:** ساخت با `-warnaserror` موفق است؛ اجرای منو روی ویندوز دیده نشده. `async void` برای هندلر رویداد درست است؛ استثنای احتمالی داخل `Task.Run` در `SelfCheck.Run` گرفته می‌شود.",
      ],
      files: [f("src/PaintApp.Wpf/MainWindow.SelfCheck.cs", "فایل جدید."), f("src/PaintApp.Wpf/MainWindow.xaml", "تغییر: منوی Help.")],
    },
    {
      title: "گام ۴: تست‌ها (۷ تست؛ تجمعی ۹۶۷)",
      body: [
        "هر هشت بررسی روی هر دو سطح (`cpu`، `tiled`) سبز است؛ شناسه‌ها یکتا و فیلتر کار می‌کند؛ یک بررسی که استثنا می‌دهد FAIL گزارش می‌شود و بررسی بعدی اجرا می‌شود؛ **جهش:** سطحی که `WritePixels(byte[])` (مسیر Undo) را بی‌صدا نادیده می‌گیرد، بررسی `undo-redo` را شکست می‌دهد؛ چک‌لیست کامل و چاپ‌پذیر است و عدد بررسی‌ها از فهرست می‌آید؛ `SurfaceInfo` هر دو نوع را توصیف می‌کند (۱۹۲۰×۱۰۸۰ با کاشی ۱۲۸ = ۱۵×۹ = ۱۳۵ کاشی).",
      ],
      files: [f("tests/PaintApp.Core.Tests/SelfCheckTests.cs", "فایل جدید.")],
    },
  ],
  changes: [
    "`PaintApp.Core.Diagnostics`: `SelfCheck`، `SelfCheckItem/Result/Report`، `ManualChecklist`، `SurfaceInfo`.",
    "پنجره: منوی Help با Self-check، Surface info، Windows checklist (آزمایش نشده روی ویندوز).",
    "تجمعی: ۹۶۷ تست (۹۶۰ + ۷). هیچ درسی حذف نشد.",
  ],
  testing: {
    manual: [
      "(ویندوز، انجام‌نشده) Help ▸ Self-check…: باید هشت خط PASS و مسیر فایل گزارش را ببینید.",
      "(ویندوز، انجام‌نشده) Help ▸ Windows checklist…: فایل `.md` باز شود (در نبود برنامه‌ی مرتبط، پیام با مسیر فایل).",
      "(ویندوز، انجام‌نشده) سپس همه‌ی موارد چک‌لیست را به ترتیب انجام دهید و نتیجه را بفرستید.",
    ],
    automated: ["`SelfCheckTests` (۷ حالت). تجمعی ۹۶۷ سبز."],
    commonErrors: [
      { error: "یک بررسی FAIL است", cause: "شناسه و شماره‌ی درس را در گزارش ببینید", fix: "همان درس را دوباره بخوانید و متن گزارش را بفرستید؛ متغیر `PAINTAPP_SURFACE=cpu` را هم امتحان کنید تا سطح مقصر مشخص شود." },
      { error: "Windows checklist باز نمی‌شود", cause: "برنامه‌ای برای `.md` ثبت نشده", fix: "فایل را از مسیری که پیام می‌دهد با Notepad باز کنید." },
    ],
    debug: ["گزارش کامل در `%TEMP%\\paintapp-selfcheck.txt` است.", "هر بررسی را تنها با `SelfCheck.Run(factory, \"شناسه\")` در یک تست اجرا کنید."],
  },
  projectManagement: {
    title: "مرز «خودکار» و «دستی» را در داده بنویسید",
    points: [
      "چیزی را که نتوانسته‌اید اجرا کنید، به‌صورت داده‌ی قابل‌تست فهرست کنید (کامل‌بودن چک‌لیست تست دارد) و برچسب «اجرا نشده» بزنید.",
      "بررسی‌ای که نشان ندهید می‌تواند شکست بخورد، بررسی نیست: جهش سطح خراب این را ثابت می‌کند.",
      "ابزار تشخیصی را کنار برنامه بفرستید؛ بدون آن، «روی ویندوز کار می‌کند؟» همیشه بدهی می‌ماند.",
    ],
  },
  exercises: [
    { q: "یک بررسی تازه برای Smudge (درس ۲۰) به فهرست اضافه کنید.", hint: "یک خط در `Checks` و یک تابع.", answer: "یک `SelfCheckItem(\"smudge\", \"20\", …, _ => Smudge())` اضافه کنید؛ `Smudge()` دو رنگ را کنار هم می‌کشد، با ابزار Smudge می‌کشد و `Require` می‌کند رنگ مرز تغییر کرده باشد. (آزمایش نشده؛ API دقیق Smudge را از درس ۲۰ بخوانید.)" },
    { q: "چرا SelfCheck روی سند باز کار نمی‌کند؟", answer: "چون ممکن است وسط ضربه باشد و باید سند کاربر دست‌نخورده بماند؛ هر بررسی سطح و سند خودش را می‌سازد." },
    { q: "چرا `Require` باید `DoesNotReturnIf(false)` داشته باشد؟", answer: "بدون آن کامپایلر پس از `Require(x is not null)` همچنان x را احتمالاً تهی می‌داند و با `-warnaserror` ساخت می‌شکند (در همین درس رخ داد)." },
  ],
  resources: [
    { title: "Microsoft Learn — ProcessStartInfo.UseShellExecute", url: "https://learn.microsoft.com/en-us/dotnet/api/system.diagnostics.processstartinfo.useshellexecute", kind: "official", verified: true },
    { title: "Microsoft Learn — DoesNotReturnIfAttribute", url: "https://learn.microsoft.com/en-us/dotnet/api/system.diagnostics.codeanalysis.doesnotreturnifattribute", kind: "official", verified: false },
    { title: "Microsoft Learn — MessageBox.Show (WPF)", url: "https://learn.microsoft.com/en-us/dotnet/api/system.windows.messagebox.show", kind: "official", verified: false },
  ],
  dotnetNotes: [],
  dotnetNoNewNote:
    "قابلیت تازه‌ی .NET 10/11 لازم نبود. صفحه‌ی `UseShellExecute` باز شد: پیش‌فرض در .NET برابر `false` است و برای باز کردن سند باید `true` شود. صفحه‌های `DoesNotReturnIf` و `MessageBox.Show` باز نشدند (`verified: false`؛ رفتار `DoesNotReturnIf` با کامپایل واقعی تأیید شد).",
};
