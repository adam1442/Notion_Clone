import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson16.code";

const r = String.raw;
/** فایل کامل و کامپایل‌شده‌ی درس (از lesson16.code.ts) با یادداشت اختیاری. */
const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson16: Lesson = {
  id: "16-presets",
  order: 16,
  title: "پریست‌ها: ذخیره، دسته‌بندی، import/export و پیش‌نمایش خط",
  subtitle: "قالب JSON نسخه‌دار، کدک بازتابی با تست پوشش، `PresetLibrary`، ذخیره‌ی پوشه‌ای امن و پیش‌نمایش قطعی با مرجع CPU",
  minutes: 130,
  tags: ["preset", "JSON", "JsonNode", "reflection", "version", "import", "export", "category", "preview", "path traversal"],
  problem: {
    story: [
      "تا اینجا هر براش را با کد می‌ساختیم. کاربر باید بتواند تنظیمات را **ذخیره** کند، در **دسته‌ها** نگه دارد، به دیگران **بدهد** و در یک نگاه **ببیند** (پیش‌نمایش خط). قاعده‌ی «افزودن پارامتر بدون بازنویسی انجین» اینجا سخت‌ترین آزمون است: اگر برای هر پارامتر جدید باید کد ذخیره/بازیابی هم نوشت، یک پارامتر را فراموش می‌کنیم و کاربر تنظیماتش را بی‌صدا از دست می‌دهد.",
      "قالب فایل یک **قرارداد بلندمدت** است: فایل‌هایی که امروز نوشته می‌شوند باید در نسخه‌های بعدی خوانده شوند؛ فایل‌هایی که از دیگران می‌رسند **غیرقابل‌اعتمادند** (مسیر مخرب، تصویر ناسازگار، مقدار نامعتبر). Photoshop قالب `.abr` خودش را دارد؛ **ما از آن استفاده نمی‌کنیم و آن را بررسی نکردیم** — قالب ما «طراحی ما» است.",
    ],
    goals: [
      "قالب `paintapp.brush-preset` نسخه‌ی ۱ (JSON) با قاعده‌ی نسخه و سازگاری.",
      "کدک بازتابی که هر پارامتر جدید را بدون کد اضافه ذخیره می‌کند + تستی که از «فراموش‌شدن بی‌صدا» جلوگیری می‌کند.",
      "`ParameterRegistry`: یافتن کلاس از روی Key و ثبت پارامترهای افزونه.",
      "`PresetLibrary`: ذخیره/جایگزینی، دسته‌بندی، انتقال، export/import (تک‌فایل و بسته)، ذخیره‌ی پوشه‌ای ایمن.",
      "`PresetPreview`: پیش‌نمایش قطعی با seed ثابت و `CpuStrokeRaster`.",
      "`PresetPanel` (WPF) با تصویر بندانگشتی؛ ۱۳ تست جدید.",
    ],
  },
  prerequisites: ["درس ۶ (`ParameterSet` و Key)", "درس ۱۵ب و ۱۵پ (`With<T>`، `BrushSelector`)", "درس‌های ۷ تا ۱۴ (پارامترهایی که باید ذخیره شوند)"],
  solutions: [
    {
      name: "راه‌حل الف: متدهای دستی `Write/Read` در هر کلاس پارامتر",
      description: "هر گروه خودش JSON می‌نویسد و می‌خواند.",
      pros: ["کنترل کامل قالب هر گروه", "بدون بازتاب"],
      cons: ["هر پارامتر جدید = دو متد دیگر؛ فراموشی بی‌صدا محتمل", "حدود ۱۲ کلاس موجود باید دست بخورند", "تکرار کد بالا (clamp، enum، vector)"],
    },
    {
      name: "راه‌حل ب: کدک بازتابی عمومی + تست پوشش (`Skipped` باید خالی باشد)",
      description: "هر ویژگی عمومی با getter: مقدار «برگی» (عدد، enum، Vector، تصویر، منحنی) با setter، یا شیء تودرتو که درجا پر می‌شود. ویژگی‌ای که قابل‌ذخیره نیست و «محاسباتی» هم نیست، در `Skipped` می‌آید و تست شکست می‌خورد.",
      pros: ["پارامتر جدید بدون کد ذخیره کار می‌کند (تست `ANewParameter_…`)", "گروه‌هایی با `private set` مثل `DynamicValue` با پرکردن درجا کار می‌کنند", "گم‌شدن بی‌صدا با تست قطع می‌شود"],
      cons: ["بازتاب کندتر (برای ذخیره/بارگذاری قابل‌قبول؛ اندازه‌گیری نشد)", "نام ویژگی‌ها بخشی از قرارداد فایل می‌شود؛ تغییر نام = شکستن فایل‌های قدیمی", "ترتیب اعمال ویژگی‌ها مهم است (مورد `Preset`→`Pattern`)"],
      chosen: true,
    },
    {
      name: "راه‌حل پ: `JsonSerializer` با ویژگی‌ها/تولیدکننده‌ی منبع (source generator)",
      description: "کلاس‌ها را با ویژگی‌های System.Text.Json علامت بزنیم.",
      pros: ["رسمی و سریع", "AOT-friendly"],
      cons: ["ویژگی‌های `private set`، شیء‌های تغییرناپذیر (`TipMask`، `ResponseCurve`)، پلی‌مورفیسم گروه‌ها و clamp در setter نیاز به مبدل‌های سفارشی زیاد دارند", "برای این درس نتیجه‌ی کمتری نسبت به هزینه‌ی تنظیم داشت (بررسی دقیق انجام نشد)"],
    },
  ],
  decision:
    "راه‌حل ب. دلیل اصلی «افزودن پارامتر بدون بازنویسی»: کاربر پارامتر جدید را فقط یک کلاس می‌نویسد و تست پوشش در صورت وجود ویژگی پشتیبانی‌نشده می‌شکند. از `JsonNode` (DOM قابل‌تغییر) استفاده شد، چون ساختار پویاست و باید به ویژگی ناشناخته/مقدار خراب مقاوم باشد؛ مستندات Microsoft هم `JsonNode` را برای JSON بدون طرح ثابت پیشنهاد می‌کند (صفحه‌ی «Use a JSON DOM» خوانده شد).",
  design: {
    text: [
      "**قالب** (طراحی ما): `{ format, version, name, category, brush: {...}, parameters: { Key: { Enabled, ... } } }`. `format` باید دقیقاً `paintapp.brush-preset` باشد، `version` عدد صحیح. بسته: `{ format: \"paintapp.brush-preset-bundle\", version, presets: [...] }`. نوشتن **قطعی** است (ترتیب Key، ترتیب ویژگی‌ها).",
      "**قاعده‌ی سازگاری**: خواندن (۱) `format` غلط یا `version` بزرگ‌تر از نسخه‌ی پشتیبانی‌شده یا کمتر از ۱ → `PresetFormatException` (حدس نمی‌زنیم)؛ (۲) گروه ناشناخته → هشدار و رد شدن؛ (۳) ویژگی ناشناخته → نادیده؛ (۴) مقدار خراب (enum ناشناس، نوع غلط، تصویر ناسازگار) → هشدار و **نگه‌داشتن مقدار پیش‌فرض**؛ (۵) ویژگی غایب → مقدار پیش‌فرض. قاعده‌ی تغییر قالب: افزودن ویژگی بدون تغییر نسخه؛ تغییر معنی/نام یا حذف → نسخه‌ی ۲ و تبدیل‌گر.",
      "**کدک**: ویژگی «برگی» = عدد/bool/enum/string/Vector2-3-4 و سه نوع خاص: `TipMask` و `TexturePattern` (`{width, height, data(base64)}` با بررسی `data.Length == w·h`) و `ResponseCurve` (آرایه‌ی نقاط). enumها با **نام** ذخیره می‌شوند نه عدد (ترتیب enum بعداً عوض شود فایل خراب نشود). اعداد float بدون هیچ گردکردنی نوشته می‌شوند (رفت‌وبرگشت دقیق؛ تست).",
      "**ترتیب خواندن**: ابتدا مقادیر ساده، سپس تصویر/منحنی، سپس شیءهای تودرتو. دلیل: setter `TextureBrush.Preset` الگو را بازتولید می‌کند و `DynamicValue.CurvePreset` منحنی را؛ مقدار ذخیره‌شده‌ی `Pattern`/`Curve` باید پس از آن‌ها اعمال شود. این یک **وابستگی پنهان** است که فقط با تست رفت‌وبرگشت دیده شد.",
      "**`ParameterRegistry`**: همه‌ی کلاس‌های عمومی `IBrushParameter` با سازنده‌ی بدون آرگومان در Core پیدا می‌شوند (کلید = نام نوع). افزونه‌ها `Register(type)` می‌زنند. تست `ANewParameter_…` یک کلاس ثبت‌نشده می‌سازد: قبل از ثبت هشدار می‌دهد، بعد از ثبت مقدارش (از جمله `DynamicValue` خصوصی-ست) برمی‌گردد.",
      "**تست پوشش**: برای هر گروه ثبت‌شده و `BrushSettings` لیست `Skipped` باید خالی باشد. «محاسباتی» یعنی ویژگی برگی بدون setter (مثل `Key`، `Order`، `SpacingInPixels`). اگر فردا ویژگی‌ای از نوع ناشناخته اضافه شود، تست قرمز می‌شود، نه اینکه داده بی‌صدا گم شود.",
      "**امنیت و پایداری ورودی غیرقابل‌اعتماد**: نام‌های فایل از متن کاربر با `SafeName` ساخته می‌شوند (فقط حرف هر الفبا، رقم، فاصله، `_` و `-`؛ نقطه و `/` و `\\` حذف؛ حداکثر ۶۴ نویسه؛ هرگز خالی) پس `../../evil` نمی‌تواند از پوشه بیرون برود (تست). دو نام با `SafeName` یکسان (`a/b` و `a_b`) روی هم نمی‌نویسند (پسوند `(2)`). فایل خراب فقط هشدار است و بقیه بارگذاری می‌شوند.",
      "**هشدار شناخته‌شده (بدون راه‌حل در این درس)**: اندازه‌ی تصویر (`width·height`) و اندازه‌ی کل فایل محدود نشده‌اند؛ فایل مخرب با تصویر بسیار بزرگ می‌تواند حافظه‌ی زیادی بخواهد. حد بالا (مثلاً ۱۰ مگاپیکسل و ۱۶ مگابایت) تمرین است.",
      "**پیش‌نمایش**: `PresetPreview.RenderRgba` منحنی S با فشار `0.2…1…0.2`، seed ثابت `12345`، و قطر حداکثر ۶۰٪ ارتفاع. چون seed ثابت است، پیش‌نمایش تکرارپذیر است؛ تست «براش رفت‌وبرگشت‌شده = همان پیکسل‌ها» اثبات می‌کند چیزی در فایل گم نشده. این مرجع CPU است (نه خروجی GPU).",
      "**اعمال پریست**: `BrushSelector.Select(preset.Brush)` (درس ۱۵پ) — پس Protect Texture خودکار کار می‌کند. seed ضربه‌ها جزو پریست نیست (به درس ذخیره‌ی فایل می‌رود).",
    ],
    diagram: r`
 BrushSettings --PresetJson.Write--> { format, version, name, category,
                                       brush:      { Diameter, Hardness, ..., PressureCurve{Gamma} },
                                       parameters: { "TipShape": {...}, "ShapeDynamics": { Size: { Control, Jitter, Curve:[[x,y]...] } }, ... } }

 file text --PresetJson.Read--> PresetLoadResult( BrushPreset, warnings[] )      throws PresetFormatException for format/version/JSON errors

 PresetLibrary: Save / Remove / Move / Categories / InCategory
                ExportJson(1 preset = file, n = bundle)   ImportJson(file or bundle)
                SaveTo(dir/<category>/<name>.brushpreset.json)   LoadFrom(dir)

 test chain:  Rich brush -> JSON -> brush2 ;  Stroke(brush) == Stroke(brush2)  and  pixels equal
`,
    diagramCaption: "قرارداد فایل و زنجیره‌ی تست رفت‌وبرگشت.",
  },
  steps: [
    {
      title: "گام ۱ — کدک بازتابی",
      body: ["`PresetCodec` چهار کار می‌کند: `Persisted` (چه چیزی ذخیره می‌شود)، `Skipped` (چه چیزی گم می‌شد)، `Write`، `Read` (درجا). مبدل‌های سفارشی فقط برای سه نوع تصویر/منحنی و Vectorها هستند."],
      files: [f("src/PaintApp.Core/Presets/PresetCodec.cs", "جدید")],
    },
    {
      title: "گام ۲ — قالب، رجیستری و خطاها",
      body: ["`BrushPreset`، `PresetLoadResult`، `PresetFormatException`، `ParameterRegistry`، و `PresetJson` (نوشتن، خواندن، قاعده‌ی نسخه)."],
      files: [f("src/PaintApp.Core/Presets/BrushPreset.cs", "جدید")],
    },
    {
      title: "گام ۳ — پیش‌نمایش خط",
      body: ["مرجع CPU با seed ثابت؛ براش ورودی کلون می‌شود و قطر آن کوچک می‌شود تا در ارتفاع جا شود."],
      files: [f("src/PaintApp.Core/Presets/PresetPreview.cs", "جدید")],
      figures: [{ src: "figures/l16-roundtrip.png", alt: "براش ساخته‌شده با کد و همان براش پس از JSON", caption: "چپ: براش ساخته‌شده در کد. راست: همان براش پس از نوشتن و خواندن JSON. دو تصویر باید یکسان باشند (مرجع CPU)." }],
    },
    {
      title: "گام ۴ — کتابخانه‌ی پریست",
      body: ["ذخیره/جایگزینی، دسته‌ها، انتقال، export/import و ذخیره‌ی پوشه‌ای. `Save` همیشه **کپی** براش را نگه می‌دارد، پس ویرایش بعدی براش فعلی پریست را عوض نمی‌کند (تست)."],
      files: [f("src/PaintApp.Core/Presets/PresetLibrary.cs", "جدید")],
    },
    {
      title: "گام ۵ — تست‌ها",
      body: ["۱۳ تست: رفت‌وبرگشت با پیکسل برابر، سرآیند و قطعیت، پوشش، سازگاری رو به جلو/عقب، enum ناشناخته، پارامتر جدید بدون تغییر کد، کتابخانه، export/import تک و بسته، بسته‌ی نیمه‌خراب، پوشه‌ی ایمن، `SafeName`، پیش‌نمایش، `BrushSelector` با پریست بارگذاری‌شده."],
      files: [f("tests/PaintApp.Core.Tests/PresetTests.cs", "جدید")],
    },
    {
      title: "گام ۶ — UI و تصویر",
      body: [
        "`PresetPanel`: دسته‌ها، فهرست با بندانگشتی، ذخیره، import، export دسته و حذف. پوشه‌ی ذخیره: `%AppData%\\PaintApp\\presets`. `Bind(getCurrentBrush, apply)` را پنجره‌ی اصلی صدا می‌زند و `apply` باید `BrushSelector.Select` را اجرا کند.",
      ],
      files: [
        f("src/PaintApp.Wpf/Panels/PresetPanel.xaml", "جدید"),
        f("src/PaintApp.Wpf/Panels/PresetPanel.xaml.cs", "جدید"),
        f("tools/PaintApp.Preview/Figures16.cs", "جدید: تصویر رفت‌وبرگشت"),
      ],
      callouts: [
        { kind: "warn", title: "نقص شناخته‌شده در پنل", text: "`OnDelete` پریست را از حافظه برمی‌دارد ولی `SaveTo` فایل قدیمی را پاک نمی‌کند؛ پس پریست حذف‌شده پس از راه‌اندازی دوباره برمی‌گردد. رفع (پاک‌کردن فایل در `Remove`) تمرین است. همچنین بندانگشتی‌ها در هر `Refresh` دوباره ساخته می‌شوند (کش ندارد)." },
        { kind: "unverified", title: "اجرا نشده", text: "`PresetPanel` فقط کامپایل شد؛ در XAML پنجره میزبانی نشده و دیالوگ‌های فایل و `BitmapSource.Create` (تبدیل RGBA به BGRA) اجرا نشده‌اند. فقط منطق Core تست واحد دارد." },
      ],
    },
  ],
  changes: [
    "جدید: پوشه‌ی `Core/Presets` (`PresetCodec`، `BrushPreset`/`PresetJson`/`ParameterRegistry`، `PresetLibrary`، `PresetPreview`).",
    "UI: `PresetPanel`. ابزار تصویر: `Figures16`.",
    "هیچ فایل موجودی تغییر نکرد (افزودن پارامتر و پریست بدون تغییر موتور).",
    "تست: ۲۳۱ → ۲۴۴.",
  ],
  testing: {
    manual: [
      "(ویندوز، آزمایش نشده) براشی بسازید، ذخیره کنید، برنامه را ببندید و باز کنید؛ پریست با همان پیش‌نمایش باید برگردد.",
      "(آزمایش نشده) فایل JSON را در ویرایشگر متن خراب کنید (حذف `}`): import باید پیام خطا بدهد، نه کرش.",
      "(آزمایش نشده) پریست را بین دو رایانه با export/import ببرید و ضربه‌ی مشابه بکشید.",
    ],
    automated: [
      "`PresetTests` (۱۳ تست): ضربه‌ی کامل با seed ثابت قبل و بعد از JSON یکسان (dabها و پیکسل‌ها)؛ متن بازنویسی‌شده برابر؛ `Skipped` همه‌ی گروه‌ها و `BrushSettings` خالی؛ نسخه‌ی ۲، `format` غلط، JSON خراب → استثنا؛ گروه/ویژگی ناشناخته و مقدار خراب → هشدار؛ پارامتر افزونه بدون تغییر کد؛ نام خطرناک؛ تصادم نام‌ها؛ فایل خراب در پوشه؛ بسته‌ی ناقص.",
      "مجموع: ۲۴۴ تست اجراشده، همه موفق (عدد از `verification.json`).",
    ],
    commonErrors: [
      { error: "تکسچر سفارشی پس از بارگذاری به الگوی پیش‌فرض برمی‌گردد", cause: "`Pattern` پیش از `Preset` اعمال شد.", fix: "ترتیب سه‌مرحله‌ای خواندن (ساده، تصویر/منحنی، تودرتو) — در کدک هست." },
      { error: "تست پوشش شکست می‌خورد با نام یک ویژگی جدید", cause: "نوعی اضافه شده که کدک نمی‌شناسد.", fix: "یا ویژگی را محاسباتی کنید (بدون setter) یا برای نوع آن مبدل بنویسید." },
      { error: "`InvalidOperationException` هنگام خواندن عدد", cause: "نوع JSON با نوع ویژگی نمی‌خواند (مثلاً رشته به‌جای عدد).", fix: "در کدک گرفته و به هشدار تبدیل می‌شود؛ مقدار پیش‌فرض می‌ماند." },
      { error: "پریست حذف‌شده برمی‌گردد", cause: "فایل پاک نشده (نقص شناخته‌شده‌ی پنل).", fix: "در `Remove` فایل متناظر را حذف کنید (تمرین)." },
    ],
    debug: [
      "متن JSON را با ویرایشگر باز کنید؛ قالب عمداً خوانا و pretty-print است.",
      "برای اشکال‌یابی رفت‌وبرگشت: JSON اول و JSON پس از Read→Write را مقایسه کنید؛ هر تفاوت یک ویژگی گم‌شده است.",
    ],
  },
  projectManagement: {
    title: "قالب فایل = API عمومی",
    points: [
      "**ADR-0015**: «قالب پریست JSON نسخه‌دار با کدک بازتابی؛ نام ویژگی‌ها قرارداد است». پیامد: تغییر نام ویژگی نیاز به نسخه‌ی ۲ دارد.",
      "**قرارداد**: جهت زاویه (ساعتگرد روی صفحه)، `TipMask` ردیف صفر = بالا، enumها با نام.",
      "**ریسک**: نبود محدودیت اندازه‌ی ورودی؛ فایل پریست غیرقابل‌اعتماد است. **بدهی**: فایل طلایی (golden) ذخیره‌شده در مخزن برای قفل‌کردن نسخه‌ی ۱ نداریم؛ فقط رفت‌وبرگشت.",
    ],
    example: {
      path: "commands/16-git.sh",
      lang: "bash",
      snippetOnly: true,
      code: r`
git switch -c feature/16-presets
git add -A && git commit -m "feat(core): preset codec, json format v1, registry"
git add -A && git commit -m "feat(core): PresetLibrary, preview"
git add -A && git commit -m "feat(wpf): PresetPanel"
git tag lesson-16
`,
    },
  },
  exercises: [
    {
      q: "چرا enumها با نام ذخیره می‌شوند؟",
      answer: "اگر در نسخه‌ی بعد عضوی وسط enum اضافه شود، عددها جابه‌جا می‌شوند و فایل‌های قدیمی معنی دیگری پیدا می‌کنند؛ نام پایدار است. هزینه: تغییر نام عضو، فایل را می‌شکند.",
    },
    {
      q: "یک فایل طلایی (golden) برای نسخه‌ی ۱ چگونه می‌سازید و چه چیزی را قفل می‌کند؟",
      answer: "یک پریست غنی را یک‌بار به JSON ذخیره و در مخزن commit کنید؛ تست بخواند و ضربه‌ی seed ثابت را با پیکسل‌های ذخیره‌شده (یا هش) مقایسه کند. این هم قالب و هم رفتار خط‌لوله را قفل می‌کند؛ هر تغییر عمدی باید نسخه یا فایل را به‌روز کند. (آزمایش نشده)",
    },
    {
      q: "حد اندازه‌ی ورودی را کجا و چگونه اضافه می‌کنید؟",
      hint: "پیش از `Convert.FromBase64String` و پیش از ساخت `TipMask`.",
      answer: "در `PresetCodec.ReadImage`: اگر `w*h` (با long) از حد بیشتر باشد `FormatException`؛ در `PresetLibrary.LoadFrom` طول فایل را پیش از خواندن چک کنید. (آزمایش نشده)",
    },
    {
      q: "چرا `Save` براش را Clone می‌کند؟",
      answer: "پریست باید تصویر لحظه‌ی ذخیره باشد؛ اگر مرجع را نگه دارد، ویرایش بعدی براش فعلی پریست را عوض می‌کند (تست `Library_SaveReplaceMoveRemove_…`).",
    },
  ],
  resources: [
    { title: "How to use a JSON DOM in System.Text.Json — Microsoft Learn (خوانده شد؛ JsonNode، Parse، ToJsonString، GetValue)", url: "https://learn.microsoft.com/en-us/dotnet/standard/serialization/system-text-json/use-dom", kind: "official", verified: true },
    { title: "Photoshop brush presets و پنل Brush Settings (منبع دست‌دوم: Curry Public Library PDF؛ قالب .abr بررسی نشد)", url: "https://www.currypubliclibrary.org/wp-content/uploads/2023/04/PS-4-BRUSH_PANELS.pdf", kind: "community", verified: false },
  ],
  dotnetNotes: [],
  dotnetNoNewNote: "این درس از قابلیت تازه‌ی .NET 10/11 استفاده نکرد؛ از System.Text.Json.Nodes، `[GeneratedRegex]` و `System.Threading.Lock` استفاده شد که قدیمی‌ترند.",
};
