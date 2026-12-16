import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson30.code";

const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson30: Lesson = {
  id: "30-mirror",
  order: 30,
  title: "نقاشی آینه‌ای پیشرفته: محور با زاویه‌ی دلخواه، Kaleidoscope، راهنما و ویرایش محور",
  subtitle:
    "درس ۱۵ فقط آینه‌ی عمودی/افقی و شعاعی داشت. حالا خط آینه می‌تواند هر زاویه‌ای داشته باشد، «ماندالا» (N چرخش + آینه) داریم، راهنماها روی بوم کشیده می‌شوند و محور با ماوس جابه‌جا و چرخانده می‌شود.",
  minutes: 120,
  tags: ["symmetry", "mirror", "kaleidoscope", "mandala", "reflection", "guides", "StrokeAssist", "core-tested", "ui-not-wired"],
  problem: {
    story: [
      "قبلاً `SymmetryKind` پنج مقدار داشت و محور فقط یک نقطه بود. برای قطر (۴۵°)، خط مایل یا یک ماندالا با ۸ تکه‌ی آینه‌شده به یک خط آینه‌ی **دلخواه** نیاز داریم، و کاربر باید محور را ببیند و با ماوس عوض کند.",
      "**ایده.** آینه‌ی یک dab = بازتاب موقعیت + بازتاب جهت نوک. اگر درست نباشد، نوک تصویری نامتقارن (مثلاً برگ یا ستاره‌ی کج) به‌جای تصویر آینه‌ای، «یک کپی چرخیده» می‌شود. اثبات نمی‌کنیم؛ با **تست روی تابع پوشش نوک** درستی را وارسی می‌کنیم.",
      "**طراحی ما** (نه Photoshop): رفتار «Paint Symmetry» در Photoshop از صفحه‌ی Adobe بررسی نشد (HTTP 403 در این محیط). فقط مدل ریاضی خودمان تست شده است.",
    ],
    goals: [
      "آینه حول خط دلخواه با زاویه‌ی θ و ثبات عددی.",
      "Kaleidoscope: گروه دووجهی D_N، یعنی N چرخش و N آینه (۲N نسخه) برای هر dab.",
      "راهنماهای بوم (خطوط بریده‌شده به قاب دید) به‌صورت هندسه‌ی خالص.",
      "ویرایش محور: دستگیره‌ی مرکز و دستگیره‌ی چرخش، Shift = گام ۱۵°، Esc = بازگشت.",
      "افزودن حالت‌ها بدون شکستن مقدارهای عددی قدیمی enum.",
    ],
  },
  prerequisites: ["درس ۱۵ (`StrokeAssist`، `SymmetryMath`)", "درس ۷ (`TipMath.Coverage`، `TipMask`)", "درس ۲۵ب (`CpuStrokeRunner`)"],
  solutions: [
    {
      name: "راه‌حل الف: کپی کردن dab‌ها در Core (بازتاب موقعیت + زاویه + FlipX)",
      description: "هر dab همراه نسخه‌های آینه‌ای‌اش به raster می‌رود. هر ابزار مبتنی بر dab (براش، پاک‌کن، Smudge) رایگان آینه می‌شود.",
      pros: ["یک نقطه‌ی الحاق (`SymmetryMath.Expand`)", "تست‌پذیر بدون UI", "با هر پارامتر براش (تکسچر، دوال، نویز) سازگار"],
      cons: ["هزینه ∝ تعداد نسخه‌ها: Kaleidoscope با N=12 یعنی ۲۴ برابر کار برای هر نقطه (درس ۳۲: موازی‌سازی کاشی‌ها)"],
      chosen: true,
    },
    {
      name: "راه‌حل ب: نقاشی یک بار، سپس آینه‌کردن پیکسل‌ها (بازنمونه‌گیری لایه)",
      description: "پس از هر حرکت، ناحیه‌ی تغییرکرده با ماتریس بازتاب روی نیمه‌ی دیگر کپی می‌شود.",
      pros: ["هزینه‌ی رنگ‌آمیزی ثابت"],
      cons: ["بازنمونه‌گیری خطای نرم‌شدگی می‌آورد", "با Undo و انتخاب و مود ترکیب پیچیده می‌شود", "نوک‌های تصادفی (jitter) دو نیمه را متفاوت نمی‌کنند اما نتیجه دیگر «نقاشی» نیست"],
    },
  ],
  decision: "الف؛ کپی کردن dab‌ها. بازتاب دقیقاً روی ورودی نوک انجام می‌شود، نه روی پیکسل‌های بازنمونه‌شده.",
  design: {
    text: [
      "**بازتاب نقطه.** خط از `c` با راستای θ (درجه، رو به راست و پایین مثبت: چون y به پایین است، زاویه‌ی مثبت ساعت‌گرد است): `p′ = c + R(θ)(p − c)` با `R = [[cos2θ, sin2θ],[sin2θ, −cos2θ]]`. برای θ=۹۰° (خط عمودی): `cos2θ=−1، sin2θ=0` ← `x′ = −x`.",
      "**بازتاب نوک.** `angle′ = 2θ − π − angle` و `FlipX` وارونه می‌شود. برای θ=۹۰° همان قاعده‌ی قدیمی `angle′ = −angle` است. (برای خط افقی این فرمول به‌جای `FlipY` از `FlipX` به‌علاوه‌ی چرخش ۱۸۰° استفاده می‌کند که معادل است.) درستی را **تست** تأیید می‌کند: برای ۸۰ dab تصادفی با نوک نامتقارن و ۴۰ نقطه‌ی تصادفی، `Coverage(d, q) = Coverage(d′, Reflect(q))` با خطای ۰٫۰۰۲.",
      "**گروه دووجهی.** Kaleidoscope: برای `k=0..N−1`: `R_k·d` و `Mirror(R_k·d)`؛ مجموعه‌ی نتیجه نسبت به بازتاب و چرخش `۳۶۰/N` بسته است (تست `Kaleidoscope_PositionsAreInvariant...`).",
      "**ترتیب.** `StrokeSession`: فیلترهای ورودی ← stabilizer ← interpolator ← **symmetry** ← raster. نسخه‌ها «dab-major» هستند تا قاعده‌ی «آخرین مالک سقف شفافیت» برای هر dab کار کند. زاویه‌ی خط در `[0,180)` نرمال می‌شود چون خط جهت ندارد.",
      "**راهنما.** برش خط با قاب دید به روش slab؛ پرتوهای Radial از مرکز شروع می‌شوند، خط‌های آینه کامل‌اند. UI فقط پاره‌خط‌ها را می‌کشد.",
      "**افزودن بدون شکستن.** `Line` و `Kaleidoscope` به **انتهای** enum اضافه شدند تا مقدارهای عددی قدیمی (اگر جایی ذخیره شده باشند) عوض نشوند؛ `AxisAngleDegrees` پیش‌فرض ۹۰ است (همان عمودی).",
    ],
    diagram: `  dab ──► MirrorLine(c, θ)           : p' = c + R(θ)(p − c);  angle' = 2θ − π − angle;  FlipX = !FlipX
  Kaleidoscope(N):  d, M(d), R₁d, M(R₁d), … R_{N−1}d, M(R_{N−1}d)    (2N نسخه، dab-major)
  UI: SymmetryGuides.Lines(assist, view) ─► پاره‌خط‌های بریده‌شده     SymmetryAxisEditor ─► Axis / AxisAngleDegrees`,
    diagramCaption: "از یک dab تا ۲N نسخه؛ راهنما و ویرایش محور هندسه‌ی خالص‌اند.",
  },
  steps: [
    {
      title: "گام ۱: حالت‌های تازه و زاویه‌ی محور",
      body: ["`SymmetryKind.Line` و `Kaleidoscope` در انتهای enum؛ `StrokeAssist.AxisAngleDegrees` با setter که زاویه را در `[0,180)` می‌برد. فایل کامل در زیر آمده است."],
      files: [f("src/PaintApp.Core/Brushes/Assist/StrokeAssist.cs", "عوض شد: دو مقدار enum و یک ویژگی.")],
    },
    {
      title: "گام ۲: ریاضی آینه",
      body: ["`Reflect` و `MirrorLine` و تعمیم `Expand`. `MirrorVertical/Horizontal` و `Rotate` دست‌نخورده‌اند؛ تست‌های قدیمی بدون ویرایش سبز می‌مانند."],
      files: [f("src/PaintApp.Core/Brushes/Assist/SymmetryMath.cs", "عوض شد: Reflect، MirrorLine، Line و Kaleidoscope.")],
    },
    {
      title: "گام ۳: راهنما و ویرایش محور",
      body: ["`SymmetryGuides` (هندسه‌ی راهنما) و `SymmetryAxisEditor` (دستگیره‌ی مرکز و چرخش؛ اندازه‌ی دستگیره بر حسب پیکسل صفحه؛ `Cancel` هر دو حالت را برمی‌گرداند)."],
      files: [f("src/PaintApp.Core/Brushes/Assist/SymmetryGuides.cs", "فایل جدید."), f("src/PaintApp.Core/Brushes/Assist/SymmetryAxisEditor.cs", "فایل جدید.")],
      callouts: [
        {
          kind: "unverified",
          title: "رسم راهنما و اتصال به پنل: آزمایش نشده",
          text: "`AssistPanel` همه‌ی مقدارهای enum را خودکار فهرست می‌کند (کامپایل شد)، ولی کشیدن `GuideSegment`ها روی بوم، دستگیره‌ی محور و فیلد زاویه نوشته و اجرا نشد. بدهی به ایجنت بعدی.",
        },
      ],
    },
    {
      title: "گام ۴: تست‌ها (شامل کنترل منفی و جهش)",
      body: [
        "۱۷ تست: بازتاب نوک با نوک نامتقارن در زاویه‌های دلخواه؛ **کنترل منفی** که ثابت می‌کند «فقط جابه‌جایی موقعیت» بازتاب نیست (تست قدرت دارد)؛ برابری با قاعده‌ی قدیمی در ۹۰°؛ دوبار آینه = هویت؛ بستگی مجموعه‌ی موقعیت‌ها در Kaleidoscope؛ **نقاشی کامل روی بوم**: ضربه با آینه‌ی ۴۵° باید ترانهاده‌ی خودش باشد، و Kaleidoscope‌ی ۴ تکه‌ی ۴۵° هم نسبت به ترانهاده و هم ربع‌چرخش ناوردا؛ راهنماها؛ ویرایشگر محور.",
        "**جهش دستی (۴ از ۴ گرفته شد):** حذف `FlipX`، علامت اشتباه زاویه، علامت اشتباه ماتریس بازتاب، و حذف آینه‌ی نسخه‌ی چرخیده‌ در Kaleidoscope؛ هر کدام حداقل یک تست را قرمز کرد.",
      ],
      files: [f("tests/PaintApp.Core.Tests/MirrorTests.cs", "فایل جدید؛ ۱۷ تست.")],
    },
  ],
  changes: ["`SymmetryKind.Line/Kaleidoscope`، `AxisAngleDegrees`، `SymmetryMath` تعمیم‌یافته، `SymmetryGuides`، `SymmetryAxisEditor`.", "تجمعی: ۷۸۴ تست (۷۶۷ + ۱۷)."],
  testing: {
    manual: ["(ویندوز، انجام‌نشده) حالت Line با ۴۵° ← با نوک «برگ» یک ضربه بکشید ← نسخه‌ی آینه‌ای نباید فقط چرخیده باشد.", "Kaleidoscope با N=8 و ضربه‌ی کوتاه؛ سرعت را در ۴K بسنجید."],
    automated: ["`MirrorTests` (۱۷)؛ مجموع ۷۸۴ سبز با `-warnaserror`؛ ۴ جهش دستی همه گرفته شد."],
    commonErrors: [
      { error: "نسخه‌ی آینه‌ای نوک تصویری «چرخیده» است نه آینه", cause: "FlipX وارونه نشده", fix: "`FlipX = !FlipX` همراه `angle′ = 2θ − π − angle`." },
      { error: "خط افقی با فرمول جدید غلط درمی‌آید", cause: "فرض شده FlipY لازم است", fix: "FlipX + چرخش ۱۸۰° معادل FlipY است؛ ترتیب «اول flip سپس rotate» را بررسی کنید." },
      { error: "راهنمای خط تا بی‌نهایت می‌رود", cause: "برش با قاب دید فراموش شده", fix: "`SymmetryGuides.Clip` با روش slab." },
    ],
    debug: ["خروجی `Expand` را برای یک dab چاپ کنید و فاصله‌ی هر نسخه از خط آینه را (باید برابر فاصله‌ی اصلی باشد) بسنجید."],
  },
  projectManagement: {
    title: "افزودن ویژگی به enum موجود بدون شکستن سازگاری",
    points: ["مقدار تازه به انتهای enum.", "هر منطق تازه، یک تست «کنترل منفی» داشته باشد تا بدانیم تست توان شکستن دارد.", "هزینه‌ی ۲N را در مستندات بنویسید؛ راه‌حلش درس ۳۲ است."],
  },
  exercises: [
    { q: "θ = ۰° (خط افقی) چه `angle′` و چه `Position` می‌دهد؟", answer: "`Position′ = (x, 2c.y − y)` و `angle′ = −π − angle` با `FlipX` وارونه؛ معادل قاعده‌ی قدیمی `−angle` با `FlipY`." },
    { q: "چرا برای Radial شمارش نسخه‌ها N است ولی برای Kaleidoscope ۲N؟", answer: "گروه چرخشی C_N فقط N عضو دارد؛ دووجهی D_N هر کدام را یک بار هم آینه می‌کند: ۲N." },
  ],
  resources: [
    { title: "Adobe — Paint symmetry (Photoshop)", url: "https://helpx.adobe.com/photoshop/using/paint-symmetry.html", kind: "official", verified: false },
  ],
  dotnetNotes: [],
  dotnetNoNewNote: "قابلیت تازه‌ی .NET 10/11 لازم نبود (فقط `field` در setter که از قبل در پروژه استفاده می‌شد). لینک Adobe باز نشد؛ رفتار Photoshop بررسی نشد.",
};
