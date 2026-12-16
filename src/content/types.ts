/**
 * مدل داده‌ی یک درس. هر درس باید دقیقاً همین ساختار را داشته باشد؛
 * به همین دلیل صفحه‌ی درس با یک رندرر ثابت ساخته می‌شود و افزودن درس جدید فقط «نوشتن داده» است.
 *
 * متن‌ها از نشانه‌گذاری سبک پشتیبانی می‌کنند:  `کد درون‌خطی`  و  **پررنگ**
 */

export type CalloutKind = "tip" | "warn" | "net" | "unverified" | "info";

export interface Callout {
  kind: CalloutKind;
  title?: string;
  text: string;
}

export type CodeLang = "csharp" | "xml" | "xaml" | "glsl" | "bash" | "text";

export interface CodeFile {
  /** مسیر نسبت به ریشه‌ی راه‌حل (مثلاً src/PaintApp.Core/Foo.cs). اسکریپت scripts/course.mjs از همین مسیر فایل را می‌سازد. */
  path: string;
  lang: CodeLang;
  code: string;
  /** توضیح کوتاه درباره‌ی این فایل (اختیاری) */
  note?: string;
  /** فایل نمایشی است و در پروژه‌ی قابل‌ساخت قرار نمی‌گیرد (مثلاً دستور git) */
  snippetOnly?: boolean;
}

export interface Figure {
  /** مسیر نسبی تصویر (مثلاً figures/l07-hardness.png) — خروجی ابزار tools/PaintApp.Preview */
  src: string;
  alt: string;
  caption: string;
}

export interface Step {
  title: string;
  body: string[];
  files?: CodeFile[];
  /** تصویرهای قبل/بعد (تولیدشده با مرجع CPU، نه عکس صفحه‌ی برنامه) */
  figures?: Figure[];
  callouts?: Callout[];
}

export interface Solution {
  name: string;
  description: string;
  pros: string[];
  cons: string[];
  chosen?: boolean;
}

export interface ErrorItem {
  error: string;
  cause: string;
  fix: string;
}

export interface Exercise {
  q: string;
  hint?: string;
  answer: string;
  answerCode?: string;
}

export interface Resource {
  title: string;
  url: string;
  kind: "official" | "community";
  /** true یعنی در زمان نگارش آدرس/محتوای آن با ابزار بازیابی و بررسی شده است */
  verified: boolean;
}

export interface DotnetNote {
  version: "10" | "11";
  feature: string;
  usedWhere: string;
  url: string;
}

export interface Lesson {
  id: string;
  order: number;
  title: string;
  subtitle: string;
  minutes: number;
  tags: string[];
  problem: { story: string[]; goals: string[] };
  prerequisites: string[];
  solutions: Solution[];
  decision: string;
  design: { text: string[]; diagram: string; diagramCaption: string };
  steps: Step[];
  changes: string[];
  testing: {
    manual: string[];
    automated: string[];
    commonErrors: ErrorItem[];
    debug: string[];
  };
  projectManagement: { title: string; points: string[]; example?: CodeFile };
  exercises: Exercise[];
  resources: Resource[];
  /** فقط قابلیت‌هایی که واقعاً در همین درس استفاده شده‌اند. اگر خالی است، رندرر جمله‌ی «چیزی لازم نبود» را نشان می‌دهد. */
  dotnetNotes: DotnetNote[];
  dotnetNoNewNote?: string;
}

/** برنامه‌ی کلی دوره (درس‌های منتشرنشده فقط عنوان و خلاصه دارند) */
export interface RoadmapItem {
  order: number;
  id: string;
  title: string;
  summary: string;
  published: boolean;
}

export interface VerificationEntry {
  lesson: string;
  build: "ok" | "failed" | "skipped";
  testsPassed: number;
  testsFailed: number;
  sdk: string;
  at: string;
}
