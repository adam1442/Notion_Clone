import { lessons } from "./lessons";
import type { Lesson, RoadmapItem, VerificationEntry } from "./types";
import verificationData from "./verification.json";

export { lessons };
export const verification = verificationData as VerificationEntry[];

/** برنامه‌ی کامل دوره، به ترتیب مسیر درخواست‌شده. published از روی فهرست lessons محاسبه می‌شود. */
const planned: Omit<RoadmapItem, "published" | "id">[] = [
  { order: 1, title: "پایه و معماری", summary: "راه‌حل چندپروژه‌ای، GLWpfControl، بوم GPU، ViewTransform" },
  { order: 2, title: "براش و پاک‌کن", summary: "dab، spacing، instancing، premultiplied alpha و پاک‌کن" },
  { order: 3, title: "Undo / Redo", summary: "Command، dirty rect، تکه‌ی پیکسلی، صف اجرای GPU" },
  { order: 4, title: "فشار قلم", summary: "StylusPoint، منحنی فشار، هموارسازی، سازگاری API" },
  { order: 5, title: "شفافیت و فلو", summary: "بافر ضربه، Opacity به‌عنوان سقف، Flow به‌عنوان انباشت" },
  { order: 6, title: "معماری انجین براش (Refactor)", summary: "Dab غنی‌تر، تصادفی seedدار، خط‌لوله‌ی IBrushParameter، چند dab برای یک نقطه" },
  { order: 7, title: "شکل نوک براش", summary: "گرد/مربع/تصویری، hardness، roundness، angle، flip، spacing، درون‌یابی هموار، ابزار تصویر قبل/بعد" },
  { order: 8, title: "منابع کنترل، منحنی پاسخ و Size Dynamics", summary: "فشار، tilt، چرخش قلم، جهت، fade؛ منحنی پاسخ؛ Size Jitter و Minimum Diameter" },
  { order: 9, title: "Shape Dynamics: زاویه، Roundness و Flip", summary: "Angle/Roundness/Flip Jitter، Control، Minimum Roundness، کوتاه‌ترین مسیر چرخش" },
  { order: 10, title: "Scattering", summary: "Scatter، Both Axes، Count و Count Jitter" },
  { order: 11, title: "Color Dynamics", summary: "FG/BG، Hue/Saturation/Brightness Jitter، Purity، هر نوک/هر ضربه" },
  { order: 12, title: "Transfer (Opacity و Flow Jitter)", summary: "Flow/Opacity Jitter و حداقل‌ها؛ مدل سقف برای هر مهر" },
  { order: 13, title: "تکسچر براش", summary: "Scale، Brightness، Contrast، Depth و jitter آن، Mode، Invert" },
  { order: 14, title: "دوال براش (Dual Brush)", summary: "Mode، size، spacing، scatter، count برای نوک دوم" },
  { order: 15, title: "سایر پارامترهای براش (بخش ۱)", summary: "Smoothing و Symmetry؛ نقطه‌ی الحاق StrokeSession" },
  { order: 15.1, title: "۱۵ب — Refactor: نقطه‌های الحاق", summary: "بررسی معماری؛ IInputFilter، IHeldDabSource، IStrokeAlphaFilter و ParameterSet.With" },
  { order: 15.2, title: "۱۵پ — Wet Edges، Build-up، Noise، Pose، Protect Texture", summary: "پنج پارامتر «سایر»؛ Blend Mode به درس ۱۸ موکول شد" },
  { order: 16, title: "پریست‌ها", summary: "ذخیره، دسته‌بندی، import/export و پیش‌نمایش خط" },
  { order: 17, title: "لایه‌ها", summary: "مدل سند، لایه‌ی فعال، ترکیب لایه‌ها" },
  { order: 17.1, title: "۱۷ب — Refactor: یک نقطه برای فرمول commit", summary: "PixelCompositor و GpuBlendState؛ بررسی معماری برای Blend Mode" },
  { order: 18, title: "Blend Mode: براش و لایه", summary: "۱۶ حالت W3C، StrokeBlend، Layer.BlendMode، شیدر با کپی بک‌دراپ" },
  { order: 18.1, title: "۱۸ب — گروه و ماسک", summary: "درخت لایه‌ها، Pass Through، ماسک لایه (از درس ۱۸ جدا شد)" },
  { order: 19, title: "ذخیره و بازکردن فایل", summary: "قالب .paintdoc (ZIP+manifest)، ذخیره‌ی امن، بازکردن مقاوم، نسخه و مهاجرت، تغییر ذخیره‌نشده" },
  { order: 20, title: "Smudge", summary: "ابزار انگشت: نمونه‌برداری از بوم و حمل رنگ" },
  { order: 21, title: "انتخاب و ساخت براش از انتخاب", summary: "ماسک پوشش نرم، شکل‌ها، ترکیب، Feather، محدودکردن نقاشی، Undo و ساخت نوک براش از انتخاب" },
  { order: 21.1, title: "۲۱ب — Transform", summary: "ماتریس آفین، جابه‌جایی، مقیاس، چرخش و بازنمونه‌گیری (از درس ۲۱ جدا شد)" },
  { order: 22, title: "آرت‌بورد", summary: "گروه سطح‌بالا با مستطیل، پس‌زمینه و قفل؛ کلیپ هنگام نمایش، Memento، قالب .paintdoc نسخه‌ی ۲ و خروجی هر آرت‌بورد" },
  { order: 23, title: "اشکال وکتور", summary: "مدل وکتور، رندر و ویرایش اشکال" },
  { order: 24, title: "ابزار Pen", summary: "منحنی‌های بزیه و ویرایش گره‌ها" },
  { order: 25, title: "خروجی (Export)", summary: "رمزگذار PNG در Core، مقیاس، Matte، نام‌گذاری و خروجی دسته‌ای آرت‌بوردها" },
  { order: 25.1, title: "۲۵ب — پنجره‌ی اصلی", summary: "جعبه‌ابزار، لایه‌ی درختی، آرت‌بورد، زوم/پن، سند جدید، PixiEditor.ColorPicker و Export روی بوم" },
  { order: 25.2, title: "۲۵پ — رفع عیب بوم نیمه‌دیدنی", summary: "علت کلیپ چیدمان WPF، Image داخل Canvas، VisibleCanvasRect و ClampPan" },
  { order: 26, title: "۲۶ — بهینه‌سازی", summary: "اندازه‌گیری، ناحیه‌ی تغییر در Undo، TileSnapshot، استخر رستر، دسته‌ی ورودی؛ وضعیت صادقانه‌ی GPU" },
  { order: 27, title: "۲۷ — ابزار Pen روی بوم", summary: "PenCanvasController، لایه‌ی وکتور زنده، BakeVectors هنگام ذخیره/خروجی" },
  { order: 28, title: "۲۸ — اشیای وکتور زنده", summary: "انتخاب، دستگیره‌های Scale/Rotate، ویرایش لنگر و دستگیره‌ی بزیه، تبدیل شکل به لنگر" },
  { order: 29, title: "۲۹ — Free Transform (Ctrl+T)", summary: "دستگیره‌ها، Scale/Rotate/Skew/Flip، محور قابل‌جابه‌جایی، Shift/Alt/Ctrl، مقدارهای عددی، یک گام Undo؛ Distort/Perspective/Warp در درس ۴۱" },
  { order: 30, title: "۳۰ — نقاشی آینه‌ای پیشرفته", summary: "خط آینه با زاویه‌ی دلخواه، Kaleidoscope (D_N)، راهنمای بوم و ویرایش محور" },
  { order: 31, title: "۳۱ — بوم ۴۰۹۶ و براش ۵۰۰: بافر کاشی‌ای", summary: "بافر ضربه‌ی sparse، پایان ضربه روی ناحیه‌ی کثیف، Margin فیلتر آلفا، golden master" },
  { order: 32, title: "۳۲ — موازی‌سازی کاشی‌ها", summary: "Parallel.ForEach روی کاشی، نتیجه‌ی قطعی، آستانه، یک هسته برای UI" },
  { order: 32.1, title: "۳۲ب — اتصال Free Transform (Ctrl+T) به پنجره", summary: "TransformSession: دستگیره‌ها روی بوم، پیش‌نمایش زنده با بازگشت بایت‌به‌بایت، جعبه‌ی محتوا، Enter/Esc، یک مرحله‌ی Undo" },
  { order: 32.2, title: "۳۲پ — آینه‌کاری در برنامه", summary: "پنل Mirror، پیش‌فرض‌های یک‌کلیکی، راهنماهای روی بوم، کشیدن و چرخاندن محور، StrokeAssist با اعلان تغییر" },
  { order: 32.3, title: "۳۲ت — براش ۵۰۰ روی بوم ۴۰۹۶²", summary: "بافرهای مشترک برای پیش‌نمایش (۸٫۶ ← ۰٫۶ مگابایت در هر گام)، پروفایل صادقانه، تست هم‌ارزی و بودجه‌ی تخصیص" },
  { order: 33, title: "۳۳ — نمایش کاشی‌ای بوم (Display Compositor)", summary: "ترکیب لایه‌ها فقط برای کاشی‌های کثیف، کش هر لایه، WriteableBitmap.AddDirtyRect، mipmap برای زوم‌اوت، سقف ۸ms برای هر فریم" },
  { order: 34, title: "۳۴ — خط‌لوله‌ی غیرهمزمان: رابط هرگز قفل نشود", summary: "کارگر پس‌زمینه با Channel<T>، ادغام نقطه‌های ورودی، ادغام ناحیه‌ی کثیف، لغو (CancellationToken)، بازگشت به Dispatcher، بودجه‌ی فریم" },
  { order: 35, title: "۳۵ — سطح لایه‌ی کاشی‌ای (TiledSurface)", summary: "جایگزینی CpuLayerSurface تخت با کاشی‌های تنبل؛ Undo/Export/ذخیره با کاشی؛ ۱۶K×۱۶K بدون ۱ گیگ حافظه" },
  { order: 35.1, title: "۳۵ب — خودآزمایی روی ویندوز", summary: "SelfCheck (هشت بررسی سرتاسری Core)، چک‌لیست دستی به‌صورت داده، منوی Help در پنجره و اتصال کامل پنجره به سطح کاشی‌ای" },
  { order: 36, title: "۳۶ — بوم بی‌نهایت", summary: "مختصات منفی، کاشی‌های بدون مرز، دوربین (Camera)، محدوده‌ی محتوا در برابر محدوده‌ی سند، پاک‌سازی کاشی‌های خالی" },
  { order: 36.1, title: "۳۶ب — ذخیره‌ی ورقه‌ی بی‌نهایت", summary: "فرمت .paintsheet: فقط کاشی‌های ناخالی، دو چک‌سام، خواندن همه‌یا‌هیچ، ذخیره‌ی اتمی، Save/Open در پنجره‌ی بی‌نهایت" },
  { order: 36.2, title: "۳۶پ — `.paintdoc` نسخه‌ی ۳: ذخیره‌ی پراکنده", summary: "هر سطح فقط کاشی‌های ۲۵۶×۲۵۶ ناخالی را می‌نویسد؛ manifest فهرست کاشی‌ها و encoding را دارد؛ خواندن همه‌ی اعداد را پیش از حافظه می‌سنجد؛ مهاجرت ۲→۳؛ Document file info و Self-check در پنجره" },
  { order: 37, title: "۳۷ — بوم رشدکننده و آرت‌بورد آزاد", summary: "Canvas Size با نه لنگر، رشد حداقلی بوم، گروه Undo، آرت‌بورد بیرون از بوم (بوم دنبال آرت‌بورد می‌رود؛ نه بی‌نهایت)، SelfCheck و پنجره. ورقه‌ی بی‌نهایت به‌جای سند در نقشه‌ی بعد از ۳۹ می‌ماند" },
  { order: 38, title: "۳۸ — رندر بافرها: FBO، ping-pong و PBO", summary: "FBO چندگانه، ping-pong برای Smudge/Blend، PBO برای خواندن/نوشتن غیرهمزمان پیکسل، تکسچر کاشی‌ای (sparse)، double-buffering" },
  { order: 39, title: "۳۹ — GpuTreeCompositor با آرت‌بورد", summary: "بدهی ۱۱۶: ترکیب GPU درخت لایه با آرت‌بورد و ماسک، شیدر زوم/پن، مقایسه‌ی تصویر با CPU (تلورانس ۱/۲۵۵)" },
  { order: 40, title: "۴۰ — GPU برای آینه و Free Transform", summary: "instancing نسخه‌های آینه، پیش‌نمایش تبدیل با تکسچر و ماتریس در شیدر" },
  { order: 41, title: "۴۱ — Distort، Perspective و Warp", summary: "هموگرافی ۳×۳ از چهار گوشه، بازنمونه‌گیری پرسپکتیو (رد نقطه‌های پشت افق)، ورقه‌ی بزیه ۴×۴ و مش مثلثی، رابط IPixelWarp، SetKind با قواعد جابه‌جایی؛ بدون میانبر Ctrl+Alt+Shift و بدون presetهای Warp و بدون GPU" },
  { order: 42, title: "۴۲ — میز کارایی", summary: "اجراکننده‌ی درون‌پردازه‌ای با seed (میانه، p95، بایت‌های تخصیص‌یافته)، ماتریس هزینه‌ی گروه‌های براش، baseline و مقایسه، بودجه‌ی تخصیص در تست، شمارنده‌ی زنده‌ی ضربه، ابزار lab و BenchmarkDotNet، پنجره‌ی Performance lab؛ بدون زمان‌سنج GPU، بدون فایل CI و بدون نمایه‌ساز" },
  { order: 43, title: "۴۳ — کانال‌های قلم، Initial Direction و Stylus Wheel", summary: "اتصال واقعی tilt/چرخش/چرخ قلم به انجین (PenSample)، منبع‌های کنترل InitialDirection و Wheel، تبدیل switch منابع به جدول ثبت‌پذیر با تست برابری، چرخ در Brush pose، نوار وضعیت قلم؛ نگاشت چرخ ایربراش در WPF تأیید نشد" },
];

export const roadmap: RoadmapItem[] = planned.map((p) => {
  const lesson = lessons.find((l) => l.order === p.order);
  return { ...p, id: lesson?.id ?? `planned-${p.order}`, published: Boolean(lesson) };
});

export function verificationFor(lesson: Lesson): VerificationEntry | undefined {
  return verification.find((v) => v.lesson === lesson.id);
}

/** متن تخت هر درس برای جست‌وجوی تمام‌متن */
function flatten(l: Lesson): string {
  const parts: string[] = [
    l.title,
    l.subtitle,
    ...l.tags,
    ...l.problem.story,
    ...l.problem.goals,
    ...l.solutions.map((s) => s.name + " " + s.description),
    l.decision,
    ...l.steps.flatMap((s) => [s.title, ...s.body]),
    ...l.testing.commonErrors.map((e) => e.error),
    ...l.exercises.map((e) => e.q),
  ];
  return parts.join(" ").toLowerCase();
}

const searchIndex = new Map<string, string>(lessons.map((l) => [l.id, flatten(l)]));

export function searchRoadmap(query: string): RoadmapItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return roadmap;
  return roadmap.filter((item) => {
    const haystack = (item.title + " " + item.summary).toLowerCase() + " " + (searchIndex.get(item.id) ?? "");
    return haystack.includes(q);
  });
}
