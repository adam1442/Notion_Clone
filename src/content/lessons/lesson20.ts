import type { CodeFile, Lesson } from "../types";
import { code } from "./lesson20.code";

const r = String.raw;
/** فایل کامل و کامپایل‌شده‌ی درس (از lesson20.code.ts) با یادداشت اختیاری. */
const f = (path: string, note?: string): CodeFile => ({ ...code[path], note });

export const lesson20: Lesson = {
  id: "20-smudge",
  order: 20,
  title: "Smudge: ابزار انگشت، حمل رنگ و دقت اعشاری",
  subtitle:
    "پارامتر جدید `SmudgeBrush` (Strength، Finger Painting، فاصله‌ی مرجع) بدون دست‌زدن به موتور و پریست؛ موتور مرجع CPU با بافر «انگشت» و کاشی‌های float، قدم‌شمار مستقل از spacing (طراحی ما)، Undo رایگان از کاشی‌ها، و دوقلوی GLSL سه‌مرحله‌ای (آزمایش‌نشده) چون شیدر نباید از بافتی بخواند که در آن می‌نویسد",
  minutes: 120,
  tags: ["smudge", "finger painting", "strength", "float tiles", "undo", "feedback loop", "ping-pong", "spacing invariance", "preset", "reference CPU"],
  problem: {
    story: [
      "همه‌ی براش‌های درس‌های ۷ تا ۱۹ **رنگ تازه** روی بوم می‌گذاشتند: مهرها در «بافر ضربه» جمع می‌شدند و در پایان با فرمول commit روی لایه می‌نشستند. Smudge برعکس است: **رنگی را که از قبل روی لایه هست جابه‌جا می‌کند**. مرجع Adobe آن را «کشیدن انگشت در رنگ خیس» می‌نامد (رنگ را در آغاز ضربه برمی‌دارد و در جهت کشیدن می‌راند؛ گزینه‌های Strength، Finger Painting و Sample All Layers). نتیجه‌ی هر مهر به **پیکسل‌های همان لحظه‌ی بوم** بستگی دارد، پس مدل «بافر ضربه ← commit» به کار نمی‌آید.",
      "**بررسی معماری براش (پیش از درس).** این بار فقط نخواندم، اجرا هم کردم: پروژه‌ی درس ۱۹ را ساختم و ۳۸۰ تست آن سبز بود (`dotnet test`، SDK 11.0.101). نقشه‌ی راه شما ده گروه پارامتر دارد (شکل نوک تا پریست)؛ همه با `ParameterSet`، سه نقطه‌ی الحاق و `PresetCodec` جا شده‌اند و جدول وضعیت آخر درس همین را مورد‌به‌مورد نشان می‌دهد. Smudge در آن فهرست نیست، ولی در مسیر دوره (درس ۲۰) هست. پرسش معماری این بود: آیا یک پارامتر که **dab را عوض نمی‌کند** و باید از بوم بخواند به Refactor نیاز دارد؟ نتیجه: **نه**. `SmudgeBrush` یک `BrushParameter` عادی است (فقط تنظیمات را نگه می‌دارد)، `ParameterRegistry` آن را خودکار پیدا می‌کند و پریست بدون یک خط تغییر آن را ذخیره می‌کند (تست `TheNewParameter_IsSavedByThePresetCodecWithoutAnyChangeToIt`). فقط یک **موتور جدید** کنار `StrokeSession` لازم است که dabها را بگیرد و روی لایه بنویسد. پس درس Refactor نوشته نشد. دو چیز بدون تغییر ماند و باید بدانید: `BrushMode` همان `Paint/Erase` است (دلیل در ADR پایین)، و «ساخت براش از انتخاب» هنوز منتظر درس ۲۱ است.",
      "**چهار مشکل واقعی** که درس حل می‌کند: (۱) **هر پیکسل چند بار خوانده و نوشته می‌شود**؛ اگر هر بار به RGBA8 گرد شود، ضربه‌های ملایم (مثل ۱۵٪ برای نرم‌کردن پوست) هیچ کاری نمی‌کنند. (۲) **شدت به spacing وابسته می‌شود**: اگر هر مهر مقدار ثابتی رنگ جابه‌جا کند، نصف‌کردن spacing اثر را چند برابر می‌کند. (۳) **Undo**: ضربه به‌جای یک لایه‌ی جدا، مستقیم روی لایه می‌نویسد؛ پس باید «قبل» را خودمان نگه داریم. (۴) **GPU**: شیدر اجازه ندارد از بافتی که در آن می‌نویسد بخواند.",
      "**هشدار صداقت.** موتور CPU و ریاضی با ۲۳ تست واقعی اجرا شد (مجموع ۴۰۳). **هیچ شیدر GLSL و هیچ کد GPU این درس اجرا نشده است**؛ `SmudgeGlsl` فقط یک رشته‌ی کامپایل‌شده‌ی C# است. کلاس هماهنگ‌کننده‌ی GPU (`GpuSmudge`: ساخت بافت‌های float، سه مرحله‌ی هر مهر) **نوشته نشد** و در جدول با ❌ آمده است. رفتار Photoshop فقط از خلاصه‌ی نتیجه‌ی جست‌وجوی صفحه‌ی راهنمای Adobe خوانده شد (خود صفحه با ابزار باز نشد)؛ فرمول‌های این درس «طراحی ما»‌اند، نه فرمول Photoshop.",
    ],
    goals: [
      "`SmudgeBrush`: Strength، FingerPainting، ReferenceSpacing؛ ذخیره در پریست بدون تغییر کدک.",
      "`SmudgeMath`: فرمول deposit و pickup با قدم‌شمار k که از spacing مستقل است (اثبات و تست).",
      "`SmudgeEngine`: بافر انگشت، کاشی‌های ۶۴×۶۴ float، نوشتن RGBA8 برای نمایش، Undo از کاشی‌ها، پشتیبانی از ترتیب ردیف CPU و GPU.",
      "دوقلوی GLSL (`SmudgeGlsl`) با سه مرحله‌ی بدون حلقه‌ی بازخورد، و تست متنی که کپی‌ها را هم‌شکل نگه دارد.",
      "۲۳ تست جدید (۳۸۰ ← ۴۰۳) و دو تصویر قبل/بعد از خروجی مرجع CPU.",
    ],
  },
  prerequisites: [
    "درس ۶ (`ParameterSet`، `BrushParameter<T>`) و درس ۱۶ (`ParameterRegistry`، `PresetJson`)",
    "درس ۷ (`TipMath.Coverage`) و درس ۳ (`PixelPatchCommand`)",
    "درس ۱۷ و ۱۹ (`ILayerSurface`، `SurfaceRowOrder`، `PixelRows`)",
  ],
  solutions: [
    {
      name: "راه‌حل الف: فقط GPU — هر مهر یک پاس با ping-pong",
      description: "بافت لایه و یک بافت انگشت روی GPU؛ برای هر مهر دو پاس شیدر.",
      pros: ["سریع‌ترین در برنامه‌ی نهایی؛ بدون خواندن از GPU", "همان مسیر نقاشی عادی (شیدر + scissor)"],
      cons: ["بدون مرجع قابل‌تست نیست؛ در این محیط GPU نداریم", "Undo و دقت (RGBA8) باید روی GPU هم حل شود", "اشکال‌یابی ریاضی روی GPU سخت است"],
    },
    {
      name: "راه‌حل ب: مرجع CPU با کاشی‌های float + دوقلوی GLSL",
      description: "ریاضی در Core (تابع‌های خالص)، موتور CPU کاشی‌های ۶۴×۶۴ float را نگه می‌دارد و بعد از هر مهر RGBA8 می‌نویسد؛ GLSL همان فرمول را تکرار می‌کند.",
      pros: ["همه‌ی ریاضی با تست واحد اجراشدنی است", "Undo از کاشی‌ها رایگان درمی‌آید", "دقت float بدون وابستگی به GPU", "الگوی ثابت دوره: CPU مرجع، GPU دوقلو"],
      cons: ["روی CPU برای براش بزرگ کند است (O(قطر²) برای هر مهر)", "خواندن لایه‌ی GPU به CPU (`ReadPixels`) هر کاشی را هنگام اولین لمس می‌خواند", "دو کپی از فرمول (CPU، GLSL) باید هم‌گام بمانند"],
      chosen: true,
    },
    {
      name: "راه‌حل پ: یک رنگ حمل‌شده (Dulling)",
      description: "به‌جای بافر پیکسلی، یک رنگ میانگین حمل می‌شود و با آن رنگ‌آمیزی می‌شود.",
      pros: ["ساده و کم‌حافظه؛ بدون پنجره‌ی انگشت", "برای نرم‌کردن (blur ملایم) خوب است"],
      cons: ["رگه‌ها و بافت از بین می‌رود؛ شبیه کشیدن انگشت نیست", "با توصیف Adobe (هر رنگ زیر نوک رگه‌ی جدا می‌سازد؛ منبع دست‌دوم) نمی‌خواند"],
    },
  ],
  decision:
    "راه‌حل ب. دلیل اصلی تست‌پذیری: در این دوره هیچ‌چیز GPU اجرا نشده، پس ریاضی را باید جایی نوشت که بشود اجرا کرد. دلیل دوم دقت: کاشی‌های float مشکل گردشدن به ۸ بیت را حل می‌کنند (تست `EightBitRounding_KillsLightSmudges` تفاوت را نشان می‌دهد). دلیل سوم Undo: کاشی در اولین لمس بایت‌های اصلی را نگه می‌دارد و فرمان `PixelPatchCommand` آماده است. راه‌حل پ رد شد چون رگه‌های رنگ را از بین می‌برد؛ راه‌حل الف همچنان مقصد تولید است و شیدرش را به‌صورت دوقلو آوردیم، ولی اجرا نشده.",
  design: {
    text: [
      "**تعریف.** Smudge رنگ زیر نوک را «برمی‌دارد» (pickup) و در حرکت بعدی «می‌گذارد» (deposit). حالت داخلی یک **بافر انگشت** است: پنجره‌ای مربعی از پیکسل‌های premultiplied با float، که همیشه مرکزش مرکز صحیح مهر فعلی است. `carry[o]` یعنی رنگ در انحراف `o` از انگشت.",
      "**فرمول (طراحی ما).** برای هر پیکسل زیر نوک با پوشش m (۰..۱، از `TipMath.Coverage`)، قدرت S = Strength × dab.Flow (۰..۱) و ضریب قدم k:  deposit a = 1 − (1 − m·S)^k؛ بوم' = Mix(بوم، carry، a). pickup w = m·(1 − S^k)؛ carry' = Mix(carry، بوم، w). `Mix` روی رنگ premultiplied درست است (رنگ و آلفا یکسان ترکیب می‌شوند). بازه‌ها: Strength و m در ۰..۱؛ k در ۰..۴.",
      "**چرا توان؟** «باقی‌مانده» ضرب می‌شود: دو نیم‌قدم (k/2) دقیقاً همان باقی‌مانده‌ای می‌گذارند که یک قدم (k). پس برش ضربه به مهرهای ریز یا درشت نتیجه را عوض نمی‌کند. تست `TwoHalfSteps_LeaveTheSameRemainderAsOneStep` این را روی چهار سه‌تایی عددی می‌سنجد. استثنا: وقتی m·S = ۱ (نوک سخت، Strength=۱) پیکسل بی‌درنگ جایگزین می‌شود و k اثری ندارد؛ این همان «٪۱۰۰ فقط رنگ اول را می‌راند» است.",
      "**k چیست؟** k = فاصله‌ی این مهر تا مهر قبل ÷ (قطر × ReferenceSpacing)، بین ۰ و ۴. ReferenceSpacing پیش‌فرض ۰٫۱ است: یعنی Strength برای مهرهایی با فاصله‌ی ۱۰٪ قطر تعریف شده. مهر ثابت (k=۰) هیچ نمی‌کند. سقف ۴ مانع می‌شود پرش بزرگ (مثلاً یک مهر پراکنده) کل ردپا را یکجا پاک کند؛ این سقف استقلال از spacing را برای پرش‌های بسیار بزرگ می‌شکند.",
      "**ترتیب در خط‌لوله و اثر متقابل.** `StrokeSession` (stabilizer ← interpolator ← DabPipeline) بی‌تغییر مهرها را می‌سازد؛ `SmudgeEngine` به‌جای `CpuStrokeRaster` آن‌ها را می‌گیرد. از هر مهر فقط **Position، Diameter، Angle، Roundness، Flip و Flow** استفاده می‌شود (شکل نوک و hardness از `BrushSettings`/`TipShape`). پس: Size/Angle/Roundness Dynamics و Spacing کار می‌کنند؛ Flow Jitter و فشار→Flow قدرت را تغییر می‌دهند؛ **Texture، Noise، Dual، Color Dynamics، Wet Edges و blend mode نادیده گرفته می‌شوند** (محدودیت). **Symmetry و Scatter/Count>1** مهرهای چند «انگشت» می‌سازند که به یک موتور داده شوند حالت را قاطی می‌کنند؛ هر انگشت باید موتور جدا داشته باشد (پشتیبانی نشده، تمرین).",
      "**مقایسه‌ی دو پیاده‌سازی.** CPU: هر پیکسل فقط به پیکسل بوم و سلول carry هم‌مکانش بستگی دارد، پس **نیازی به کپی دوم بوم نیست**. GPU: شیدر نباید از بافتی بخواند که در آن می‌نویسد (حلقه‌ی بازخورد، رفتار نامعین؛ فقط با `glTextureBarrier` در GL 4.5 یا اکستنشن مشروط می‌شود؛ منبع: مرجع Khronos که فقط از بازنشر man page دیده شد). پس هر مهر سه کار دارد: (۱) کپی مستطیل مهر به بافت backdrop (`RenderTarget.CopyTo` درس ۱۸)، (۲) پاس pickup: پنجره‌ی carry را در بافت carry B بنویس (از carry A و backdrop بخوان)، (۳) پاس deposit: مستطیل مهر را در لایه بنویس (blend خاموش، scissor)، از carry **A** (پیش از pickup همین مهر) و backdrop بخوان؛ سپس A و B عوض می‌شوند. بافت‌های carry باید RGBA16F/32F باشند.",
      "**کارایی.** CPU: هزینه‌ی هر مهر ≈ قطر² فراخوانی `TipMath.Coverage` و دو `Mix`؛ برای قطر ۲۰۰ و spacing 0.1 حدود ۴۰ هزار پیکسل در هر مهر است (**اندازه‌گیری نشد**؛ برآورد). حافظه: هر کاشی ۶۴×۶۴ حدود ۶۴ KB (Vector4) + ۱۶ KB بایت اصلی. GPU (نظری): هر مهر یک blit به اندازه‌ی مستطیل مهر + دو draw؛ هزینه‌ی اصلی پهنای باند بافت float است. روی CPU می‌توان پاس را به قطعات موازی تقسیم کرد چون پیکسل‌ها مستقل‌اند (آزمایش نشده).",
    ],
    diagram: r`
 StrokeSession ──► Dab(Position, Diameter, Angle, Roundness, Flow ...)
                          │
              SmudgeBrush.IsActive(brush)?
                  │ no                         │ yes
                  ▼                            ▼
           CpuStrokeRaster /             SmudgeEngine.Apply(dab)
           StrokeBuffer (درس ۱۲)          │
                                          │ k = |Δpos| / (قطر·ReferenceSpacing)
                                          ▼
       کاشی‌های float ۶۴×۶۴ (lazy از ILayerSurface.ReadPixels)
            canvas'    = Mix(canvas, carry[o], a)      a = 1-(1-m·S)^k
            carry[o]'  = Mix(carry[o], canvas, w)      w = m·(1-S^k)
                                          │
                       Flush(rect) ──► ILayerSurface.WritePixels (RGBA8، فقط نمایش)
                                          │
                       Finish() ──► PixelPatchCommand (قبل/بعد) ──► UndoStack

 GPU (دوقلو، اجرا نشده):  copy(rect→backdrop) → pickup(A,backdrop→B) → deposit(A,backdrop→layer) → swap(A,B)
`,
    diagramCaption: "مسیر Smudge: همان dabها، موتور دیگر. حالت انگشت و کاشی‌ها فقط در موتور است؛ پارامتر `SmudgeBrush` فقط تنظیمات را نگه می‌دارد.",
  },
  steps: [
    {
      title: "گام ۱: `SmudgeBrush`، پارامتر بدون اثر روی dab",
      body: [
        "پارامتر جدید مثل `NoiseBrush` یک کلاس است، ولی `Apply` خالی است: Smudge خاصیت یک مهر نیست. سه تنظیم دارد: **Strength** (۰..۱، پیش‌فرض ۰٫۶)، **FingerPainting** (بولی؛ شروع ضربه با رنگ براش به‌جای پیکسل‌های زیر نوک) و **ReferenceSpacing** (۰٫۰۱..۱، پیش‌فرض ۰٫۱).",
        "Strength در Flow مهر ضرب می‌شود. نتیجه: فشار قلم → Flow (درس ۴/۸) و Flow Jitter (درس ۱۲) روی براش Smudge بی‌هیچ کد تازه‌ای کار می‌کنند؛ فشار صفر یعنی انگشتی که بوم را لمس نمی‌کند (تست `DabFlow_ScalesTheStrength`).",
        "`SmudgeBrush.IsActive(brush)` تصمیم می‌گیرد ضربه به `SmudgeEngine` برود یا به بافر ضربه. اگر هر دو Smudge و Mode=Erase فعال باشند، Smudge برنده است (تصمیم ما؛ در ADR).",
      ],
      files: [f("src/PaintApp.Core/Brushes/Smudge/SmudgeBrush.cs", "فایل جدید. `field` از C# 14 است.")],
      callouts: [
        { kind: "tip", title: "افزودن پارامتر بدون بازنویسی", text: "هیچ فایل موجودی برای این پارامتر ویرایش نشد: نه `BrushSettings`، نه `ParameterSet`، نه `PresetCodec`. `ParameterRegistry.Scan` همه‌ی کلاس‌های عمومیِ `IBrushParameter` را در مجموعه‌ی Core پیدا می‌کند." },
      ],
    },
    {
      title: "گام ۲: `SmudgeMath`، فرمول‌ها و استقلال از spacing",
      body: [
        "سه تابع خالص: `StepFactor` (k)، `Deposit` و `Pickup`، به‌علاوه‌ی `Mix`. جدول مقادیر کلیدی (همه در تست‌اند): Deposit(m=1,S=1,k=1)=۱؛ Deposit(1,0,k)=۰؛ Deposit(m,S,0)=۰؛ Pickup(1,1,k)=۰؛ Pickup(1,0,k)=۱؛ Pickup(0,S,k)=۰.",
        "اثبات استقلال از قدم: باقی‌مانده‌ی بوم پس از یک قدم (1−m·S)^k است؛ پس از دو نیم‌قدم (1−m·S)^(k/2)·(1−m·S)^(k/2) = همان. همین برای carry: (S^(k/2))² = S^k.",
      ],
      files: [f("src/PaintApp.Core/Brushes/Smudge/SmudgeMath.cs", "فایل جدید؛ دوقلوی GLSL آن در گام ۴.")],
    },
    {
      title: "گام ۳: `SmudgeEngine`، موتور مرجع CPU",
      body: [
        "مهر اول فقط برمی‌دارد (carry را از لایه یا از رنگ براش پر می‌کند) و چیزی نمی‌نویسد. هر مهر بعدی k را از فاصله می‌سازد، سپس برای هر پیکسل زیر نوک deposit و pickup را اعمال می‌کند و مستطیل تغییرکرده را به‌صورت RGBA8 می‌نویسد تا کاربر ببیند.",
        "**کاشی‌های float.** پیکسل‌ها در کاشی‌های ۶۴×۶۴ `Vector4` نگه داشته می‌شوند و فقط هنگام اولین لمس از لایه خوانده می‌شوند. چرا float؟ اگر هر نتیجه به ۸ بیت گرد شود، تغییر کمتر از نیم‌سطح ناپدید می‌شود. نمونه‌ی واقعی تست: دو خاکستری ۱۲۰ و ۱۲۶، Strength=۰٫۱۵، k=۰٫۲۵ → هر ضربه کمتر از ۰٫۵ سطح تغییر می‌دهد. نسخه‌ی گردکننده **۰ بایت** را عوض کرد؛ نسخه‌ی float **۹۳ بایت** را (مثلاً پیکسل کنار مرز از ۱۲۶ به ۱۲۴).",
        "**Undo.** هر کاشی در اولین لمس بایت‌های اصلی‌اش را ذخیره می‌کند. `Finish` «قبل» را از لایه‌ی فعلی با روکش بایت‌های اصلی کاشی‌ها می‌سازد و یک `PixelPatchCommand` برمی‌گرداند (آماده‌ی `UndoStack.Push`؛ فرمان از پیش اعمال شده است).",
        "**ردیف‌ها.** `SurfaceRowOrder` همان است که درس ۱۹ ساخت؛ همه‌ی کار داخلی «ردیف بالا اول» است و موقع خواندن/نوشتن تبدیل می‌شود. تست `BottomFirstSurface_...` با پوشش وارونه‌ی CPU نشان می‌دهد نتیجه و Undo یکسان‌اند (برای GPU واقعی اجرا نشده).",
        "**محدودیت‌های شناخته‌شده:** مرکز انگشت عدد صحیح است (خطای نسبت به موقعیت واقعی همیشه کمتر از یک پیکسل است و جمع نمی‌شود، چون floor مطلق است)؛ نوک تصویری پشتیبانی می‌شود ولی روی GPU نه؛ مهر بزرگ‌تر از پنجره‌ی انگشت (قطر براش + ۴ پیکسل) بریده می‌شود؛ قفل لایه، ماسک و «Sample All Layers» بررسی نمی‌شوند (به‌عهده‌ی فراخواننده).",
      ],
      files: [f("src/PaintApp.Core/Brushes/Smudge/SmudgeEngine.cs", "فایل جدید.")],
      figures: [
        { src: "figures/l20-smudge.png", alt: "چهار پنل: بوم راه‌راه اصلی، Smudge با قدرت ۰٫۹، با ۰٫۴ و Finger Painting روی بوم سفید", caption: "از چپ: اصل؛ Strength ۰٫۹ (رنگ تا آخر ضربه می‌ماند)؛ ۰٫۴ (زود محو می‌شود)؛ Finger Painting با رنگ قرمز روی سفید (Strength ۰٫۷). خروجی مرجع CPU، نه عکس برنامه و نه Photoshop." },
      ],
      callouts: [
        { kind: "unverified", title: "اجرا نشده", text: "`SmudgeEngine` به `MainWindow`/`StrokeSession` وصل نشده؛ سیم‌کشی پیشنهادی فقط در متن گام ۷ است. کارایی برای قطرهای بزرگ و خواندن کاشی از `GpuLayerSurface` اندازه‌گیری نشد." },
      ],
    },
    {
      title: "گام ۴: دوقلوی GLSL، سه مرحله بدون حلقه‌ی بازخورد",
      body: [
        "`SmudgeGlsl` سه رشته دارد: `Vertex` (چهار رأس بدون VBO با `gl_VertexID`)، `PickupFragment` و `DepositFragment`. تابع‌های `smudgeDeposit`/`smudgePickup`/`tipCoverage` کپی دستی `SmudgeMath` و `TipMath.Coverage` برای نوک گرد و مربع‌اند (نوک تصویری ❌).",
        "جهت y: بافت GL ردیف صفر را پایین می‌گذارد ولی `TipMath` ردیف صفر را بالا؛ در شیدر `uCanvasSize.y − 1 − y` می‌بینید. پنجره‌ی carry به‌صورت بافت (2R+1)² است و texel (i,j) یعنی انحراف (i−R, j−R).",
        "**ترتیب سه مرحله مهم است:** deposit باید carry **پیش از** pickup همین مهر را بخواند؛ برای همین دو بافت carry (A و B) داریم و پس از هر مهر عوض می‌شوند.",
      ],
      files: [f("src/PaintApp.Rendering/SmudgeGlsl.cs", "فایل جدید؛ هیچ درایور GL آن را کامپایل نکرده است.")],
      callouts: [
        { kind: "unverified", title: "شیدر اجرا نشده", text: "نه کامپایل GLSL، نه مقایسه‌ی عددی با CPU، نه جهت y، نه رفتار `discard` با blend خاموش روی GPU واقعی آزموده شده است. کلاس هماهنگ‌کننده (`GpuSmudge`: ساخت بافت‌های RGBA16F، تنظیم uniformها، ترتیب مراحل) **نوشته نشده**. `RenderTarget` فعلی RGBA8 است و باید یک سازنده‌ی float بگیرد (تمرین ۳)." },
        { kind: "info", title: "منبع حلقه‌ی بازخورد", text: "توضیح `glTextureBarrier` (مقادیر نامعین هنگام خواندن و نوشتن همان texel، حتی در drawهای جدا، مگر با barrier؛ GL 4.5) از بازنشر man page در نتایج جست‌وجو خوانده شد؛ صفحه‌ی مرجع Khronos مستقیم باز نشد (verified:false)." },
      ],
    },
    {
      title: "گام ۵: تست‌ها (۲۳ تست جدید)",
      body: [
        "گروه‌ها: **ریاضی** (حدها، استقلال از قدم)، **رفتار** (رنگ جلو کشیده می‌شود و پیکسل‌های دور بی‌تغییرند؛ Strength بالاتر دورتر می‌برد؛ Strength=۰ و Flow=۰ بی‌اثرند؛ Finger Painting)، **مستقل از spacing** (۰٫۶ / ۱٫۲ / ۲٫۴ پیکسل؛ اختلاف باید کمتر از ۰٫۰۸ باشد، مقدار دقیق چاپ نشد)، **دقت** (۸ بیت در برابر float)، **Undo/Redo**، **ردیف پایین‌اول**، **مرز کاشی** (همان ضربه با جابه‌جایی ۶۴ پیکسل در x و y؛ تفاوت ≤ ۱ سطح)، **لبه‌ی بوم**، **بی‌تغییر ⇒ `Finish` تهی**، **قطعی بودن**، **کپی تنظیمات**، **پریست**، و **تطابق متنی GLSL** (فقط متن؛ شیدر را اجرا نمی‌کند).",
        "یک آزمون کنترلی خوب: `EightBitRounding_KillsLightSmudges` پارامتر `quantizeEachDab` را روشن می‌کند و پیاده‌سازی «ساده» را درون خود موتور شبیه‌سازی می‌کند تا نشان دهد چرا float لازم است.",
      ],
      files: [f("tests/PaintApp.Core.Tests/SmudgeTests.cs", "فایل جدید.")],
      figures: [
        { src: "figures/l20-light.png", alt: "سه پنل: دو خاکستری نزدیک، نتیجه‌ی گردکردن هر مهر به ۸ بیت، نتیجه‌ی کاشی float", caption: "Strength ۰٫۱۵، k=۰٫۲۵. تضاد ×۲۵ بزرگ شده (سطح‌های ۱۱۸ تا ۱۲۸ ← ۰ تا ۲۵۵). چپ: اصل. وسط: گردکردن هر مهر؛ بی‌تغییر (۰ بایت). راست: float؛ تغییرِ بسیار کوچک کنار مرز (۹۳ بایت). این تصویر تغییر را کوچک نشان می‌دهد؛ اثر ملایم واقعاً ملایم است." },
      ],
    },
    {
      title: "گام ۶: ابزار تصویر (`Figures20`)",
      body: ["همان خروجی مرجع CPU دو تصویر بالا را می‌سازد. بازتولید: `dotnet run --project tools/PaintApp.Preview -c Release -- public/figures` در `course-code/lesson-20`."],
      files: [f("tools/PaintApp.Preview/Figures20.cs", "فایل جدید.")],
    },
    {
      title: "گام ۷: سیم‌کشی پیشنهادی به برنامه (آزمایش نشده، کامپایل نشده)",
      body: [
        "این فقط طرح است: هنگام pointer-down اگر `SmudgeBrush.IsActive(brush)`، یک `SmudgeEngine` روی سطح لایه‌ی فعال بسازید (`SurfaceRowOrder.BottomFirst` برای `GpuLayerSurface`)؛ dabهای `StrokeSession` را به‌جای `CpuStrokeRaster` به `Apply` بدهید؛ در pointer-up `Finish()` را بگیرید و اگر تهی نبود روی `UndoStack` بگذارید. روی لایه‌ی قفل‌شده یا پنهان اصلاً شروع نکنید.",
      ],
      files: [
        {
          path: "commands/20-wiring.txt",
          lang: "text",
          snippetOnly: true,
          code: r`
// pointer down
if (SmudgeBrush.IsActive(_brush) && _activeLayer is { Locked: false, Visible: true })
    _smudge = new SmudgeEngine(_activeLayer.Surface, _brush.Clone(), SurfaceRowOrder.BottomFirst);

// each dab produced by StrokeSession
if (_smudge is not null) { foreach (Dab d in dabs) _smudge.Apply(d); return; }

// pointer up
if (_smudge?.Finish("Smudge") is { } command) _undo.Push(command);
_smudge = null;
`,
        },
      ],
    },
  ],
  changes: [
    "جدید: `Brushes/Smudge/SmudgeBrush.cs`، `SmudgeMath.cs`، `SmudgeEngine.cs`؛ `PaintApp.Rendering/SmudgeGlsl.cs`.",
    "جدید: `tests/.../SmudgeTests.cs` (۲۳ تست)، `tools/PaintApp.Preview/Figures20.cs`، تصاویر `l20-smudge.png` و `l20-light.png`.",
    "**هیچ فایل موجودی تغییر نکرد** (گواه افزودن پارامتر بدون بازنویسی). `BrushMode` بدون `Smudge` ماند.",
    "تست‌های تجمعی: ۳۸۰ ← ۴۰۳.",
  ],
  testing: {
    manual: [
      "(نیاز به ویندوز و GPU؛ **اجرا نشده**) پس از سیم‌کشی: روی مرز دو رنگ با Strength ۰٫۸ بکشید؛ رنگ باید در جهت کشیدن برود و دم نرم داشته باشد.",
      "Spacing را از ۵٪ به ۳۰٪ ببرید؛ طول دم نباید تغییر چشمگیر کند (ReferenceSpacing).",
      "Ctrl+Z باید همه‌ی ضربه را یکجا برگرداند.",
    ],
    automated: [
      "`dotnet test tests/PaintApp.Core.Tests` ⇒ ۴۰۳ تست (۲۳ تای درس ۲۰)؛ در این نوبت اجرا شد و همه سبز بود.",
      "`GlslTwin_KeepsTheSameFormulas_TextCheckOnly` فقط متن را می‌سنجد، نه رفتار شیدر.",
    ],
    commonErrors: [
      { error: "ضربه‌ی ملایم هیچ اثری ندارد", cause: "ذخیره‌ی میانی RGBA8 (هر deposit کمتر از نیم سطح است)", fix: "بافت‌های میانی float (کاشی‌های CPU، RGBA16F/32F روی GPU)" },
      { error: "با ریزترشدن spacing رنگ بیش‌ازحد کشیده می‌شود", cause: "deposit ثابت برای هر مهر", fix: "قدم‌شمار k و فرمول توانی" },
      { error: "رنگ در جهت مخالف کشیده می‌شود یا وارونه است", cause: "ردیف‌های بافت GPU پایین‌اول‌اند", fix: "`SurfaceRowOrder.BottomFirst` یا `uCanvasSize.y − 1 − y` در شیدر" },
      { error: "روی GPU نتیجه‌ی تصادفی/نامعین", cause: "خواندن و نوشتن یک بافت در یک draw (حلقه‌ی بازخورد)", fix: "کپی backdrop و دو بافت carry (طرح گام ۴)" },
    ],
    debug: [
      "نتیجه‌ی یک ضربه را با `quantizeEachDab: true` مقایسه کنید؛ اگر شبیه نسخه‌ی float شد، ضربه‌تان به‌اندازه‌ی کافی قوی است و مشکل دقت ندارید.",
      "`engine.LoadedTiles` را بررسی کنید؛ عدد غیرمنتظره‌ی بزرگ یعنی مهرها بیرون از ناحیه‌ی انتظار می‌خوانند.",
    ],
  },
  projectManagement: {
    title: "ADR کوتاه: چرا `BrushMode.Smudge` نساختیم",
    points: [
      "`BrushMode` را `PixelCompositor`، `GpuBlendState`، `StrokePainter` و `CanvasRenderer` با switch مصرف می‌کنند. افزودن مقدار سوم یعنی ویرایش همه‌ی آن‌ها، در حالی که Smudge اصلاً از مسیر commit رد نمی‌شود. یک `SmudgeBrush.IsActive` همان تصمیم را بدون لمس آن‌ها می‌گیرد و در پریست ذخیره می‌شود.",
      "هزینه‌ی تصمیم: «حالت براش» اکنون در دو جا نمایان است (`Mode` و فعال‌بودن یک گروه). اگر ابزارهای بیشتری (مثل Mixer) آمدند، بازبینی با یک `StrokeEngine` انتزاعی منطقی است.",
      "عددهای ۴ (سقف k)، ۴ پیکسل حاشیه‌ی پنجره‌ی انگشت و ۶۴ (کاشی) انتخاب ما هستند؛ مقدارشان را اندازه‌گیری نکرده‌ایم.",
    ],
    example: {
      path: "commands/20-git.sh",
      lang: "bash",
      snippetOnly: true,
      code: r`
git checkout -b lesson-20-smudge
git add src/PaintApp.Core/Brushes/Smudge src/PaintApp.Rendering/SmudgeGlsl.cs tests tools
git commit -m "feat(brush): smudge (float tiles, spacing-invariant strength, undo), GLSL twin untested"
`,
    },
  },
  exercises: [
    {
      q: "پشتیبانی Symmetry را اضافه کنید: چه چیزی باید در موتور عوض شود؟",
      hint: "هر انگشت یک carry و یک مرکز دارد.",
      answer: "یک `SmudgeEngine` به‌ازای هر نسخه‌ی آینه (lane) که کاشی‌ها را به اشتراک بگذارند ولی carry جدا داشته باشند، و `SymmetryMath.Expand` باید شماره‌ی lane را به‌همراه مهر بدهد (الان فقط Dab برمی‌گرداند). آزمایش نشده.",
    },
    {
      q: "حالت «Sample All Layers» چه می‌خواهد؟",
      answer: "منبع خواندن (برداشتن) از ترکیب مرئی (`TreeCompositor`) باشد، ولی نوشتن فقط در لایه‌ی فعال. یعنی `Get` برای pickup از یک تصویر ترکیبی بخواند و `Set` در لایه. کاشی‌های ترکیبی باید پس از تغییر سایر لایه‌ها باطل شوند. آزمایش نشده.",
    },
    {
      q: "سازنده‌ی `RenderTarget` را برای فرمت float گسترش دهید و `GpuSmudge` را بنویسید.",
      hint: "فرمت `PixelInternalFormat.Rgba16f` و نوع `PixelType.HalfFloat`؛ ترتیب: CopyTo، pickup، deposit، swap.",
      answer: "پارامتر اختیاری `PixelInternalFormat format = Rgba8` به سازنده بدهید؛ دو `RenderTarget` به اندازه‌ی (2R+1)² برای carry، یکی هم‌اندازه‌ی لایه برای backdrop؛ برای هر مهر uniformهای `SmudgeGlsl` را بنویسید. **انجام و آزمایش نشده**؛ احتمال خطای جهت y بالاست.",
    },
    {
      q: "چرا `Deposit` با m·S=۱ به k بستگی ندارد و این چه نتیجه‌ای دارد؟",
      answer: "چون (1−1)^k = ۰ برای هر k>۰. پس در مرکز نوک سخت با Strength=۱ هر مهر پیکسل را کامل جایگزین می‌کند و ردپا رگه‌ی ثابت می‌شود. در پیکسل‌های لبه‌ی نرم (m<۱) استقلال از spacing برقرار است.",
    },
  ],
  resources: [
    { title: "Adobe — Smudge image areas in Photoshop (فقط خلاصه‌ی نتیجه‌ی جست‌وجو دیده شد؛ صفحه با web_fetch باز نشد)", url: "https://helpx.adobe.com/photoshop/using/smudge-image-areas.html", kind: "official", verified: false },
    { title: "Digital Lady Syd — Looking at the Smudge Tool again (توصیف Strength 100٪ و رگه‌ها؛ منبع جامعه)", url: "https://sydspix.wordpress.com/2020/08/16/looking-at-the-smudge-tool-again/", kind: "community", verified: false },
    { title: "Khronos — glTextureBarrier (متن از بازنشر man page در نتایج جست‌وجو؛ صفحه‌ی registry.khronos.org باز نشد)", url: "https://registry.khronos.org/OpenGL-Refpages/gl4/html/glTextureBarrier.xhtml", kind: "official", verified: false },
    { title: "Khronos — glCopyImageSubData (باز نشد؛ فقط به‌عنوان جایگزین ممکنِ کپی backdrop ذکر شد)", url: "https://registry.khronos.org/OpenGL-Refpages/gl4/html/glCopyImageSubData.xhtml", kind: "official", verified: false },
    { title: "Stack Overflow — sampling from a texture attached to the current framebuffer (حلقه‌ی بازخورد)", url: "https://stackoverflow.com/questions/50014874/opengl-and-webgl-sampling-from-a-texture-attached-to-current-framebuffer", kind: "community", verified: false },
    { title: "What's new in C# 14 (کلیدواژه‌ی field) — در نوبت ۱۸ب خوانده شد، این نوبت دوباره باز نشد", url: "https://learn.microsoft.com/en-us/dotnet/csharp/whats-new/csharp-14", kind: "official", verified: false },
  ],
  dotnetNotes: [
    {
      version: "10",
      feature: "کلیدواژه‌ی `field` (C# 14) در خصوصیت‌های نیمه‌خودکار",
      usedWhere: "`SmudgeBrush.Strength` و `ReferenceSpacing` مقدار را در setter محدود می‌کنند بدون فیلد پشتیبان دستی",
      url: "https://learn.microsoft.com/en-us/dotnet/csharp/whats-new/csharp-14",
    },
  ],
};
