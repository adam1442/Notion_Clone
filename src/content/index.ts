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
  { order: 18, title: "گروه، ماسک و Blend Mode", summary: "درخت لایه‌ها، ماسک و حالت‌های ترکیب" },
  { order: 19, title: "ذخیره و بازکردن فایل", summary: "قالب پروژه، نسخه‌بندی فایل، خروج امن" },
  { order: 20, title: "Smudge", summary: "ابزار انگشت: نمونه‌برداری از بوم و حمل رنگ" },
  { order: 21, title: "انتخاب و Transform", summary: "ماسک انتخاب، جابه‌جایی، مقیاس، چرخش، ساخت براش از انتخاب" },
  { order: 22, title: "آرت‌بورد", summary: "چند صفحه‌ی طراحی در یک سند" },
  { order: 23, title: "اشکال وکتور", summary: "مدل وکتور، رندر و ویرایش اشکال" },
  { order: 24, title: "ابزار Pen", summary: "منحنی‌های بزیه و ویرایش گره‌ها" },
  { order: 25, title: "خروجی (Export)", summary: "PNG/JPEG/…، رنگ و فشرده‌سازی" },
  { order: 26, title: "بهینه‌سازی", summary: "پروفایل، کاشی‌بندی، حافظه و GPU، تست GPU" },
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
