import { useState } from "react";
import type { CodeFile, VerificationEntry } from "../content/types";
import { copyText, highlight } from "../lib";

const LANG_LABEL: Record<string, string> = {
  csharp: "C#",
  xml: "XML",
  xaml: "XAML",
  glsl: "GLSL",
  bash: "Shell",
  text: "Text",
};

type Badge = { label: string; tone: "ok" | "warn" | "neutral" };

/** وضعیت راستی‌آزمایی هر فایل فقط از روی نتیجه‌ی واقعی verification.json و مسیر فایل ساخته می‌شود. */
function badgeFor(file: CodeFile, v?: VerificationEntry, isExercise?: boolean): Badge {
  if (isExercise) return { label: "آزمایش نشده", tone: "warn" };
  if (file.snippetOnly) return { label: "دستور نمایشی", tone: "neutral" };
  if (!v || v.build !== "ok") return { label: "ساخت تأییدنشده", tone: "warn" };
  if (file.path.startsWith("tests/") || file.path.includes("PaintApp.Core/"))
    return { label: `کامپایل + تست اجراشده (SDK ${v.sdk})`, tone: "ok" };
  if (file.path.includes("PaintApp.Rendering/") || file.path.includes("PaintApp.Wpf/"))
    return { label: "کامپایل‌شده · اجرا نشده (آزمایش نشده روی GPU)", tone: "warn" };
  return { label: `کامپایل‌شده (SDK ${v.sdk})`, tone: "ok" };
}

const toneClass: Record<Badge["tone"], string> = {
  ok: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
  warn: "bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30",
  neutral: "bg-slate-500/10 text-[var(--muted)] border-[var(--border)]",
};

export function CodeBlock({
  file,
  verification,
  isExercise = false,
  collapsedAfter = 28,
}: {
  file: CodeFile;
  verification?: VerificationEntry;
  isExercise?: boolean;
  collapsedAfter?: number;
}) {
  const [copied, setCopied] = useState<"idle" | "ok" | "fail">("idle");
  const [expanded, setExpanded] = useState(false);

  const code = file.code.replace(/^\n/, "").replace(/\s+$/, "");
  const lines = code.split("\n");
  const long = lines.length > collapsedAfter;
  const shown = long && !expanded ? lines.slice(0, collapsedAfter).join("\n") : code;
  const badge = badgeFor(file, verification, isExercise);

  const onCopy = async () => {
    const ok = await copyText(code);
    setCopied(ok ? "ok" : "fail");
    window.setTimeout(() => setCopied("idle"), 1800);
  };

  return (
    <figure className="my-5 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--code-bg)] shadow-sm">
      <figcaption className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] bg-[var(--code-head)] px-3 py-2 text-xs">
        <span className="code-ltr max-w-full truncate font-medium" title={file.path}>
          {file.path}
        </span>
        <span className="rounded-md border border-[var(--border)] px-1.5 py-0.5 text-[10px] text-[var(--muted)]">
          {LANG_LABEL[file.lang] ?? file.lang}
        </span>
        <span className={`rounded-md border px-1.5 py-0.5 text-[10px] ${toneClass[badge.tone]}`}>{badge.label}</span>
        <button
          type="button"
          onClick={onCopy}
          aria-label={`کپی کد ${file.path}`}
          className="ms-auto rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-medium transition hover:border-brand-500 hover:text-brand-600 dark:hover:text-brand-400"
        >
          {copied === "ok" ? "کپی شد ✓" : copied === "fail" ? "کپی نشد" : "کپی"}
        </button>
      </figcaption>

      {file.note && (
        <p className="border-b border-[var(--border)] px-3 py-2 text-xs text-[var(--muted)]">{file.note}</p>
      )}

      <div className="code-ltr overflow-x-auto" tabIndex={0} role="region" aria-label={`کد ${file.path}`}>
        <pre className="m-0 min-w-max p-4 text-[13px] leading-6">
          <code>{highlight(shown, file.lang)}</code>
        </pre>
      </div>

      {long && (
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          className="w-full border-t border-[var(--border)] bg-[var(--code-head)] py-1.5 text-xs text-[var(--muted)] hover:text-brand-600 dark:hover:text-brand-400"
        >
          {expanded ? "نمایش کمتر ▲" : `نمایش کامل کد (${lines.length} خط) ▼`}
        </button>
      )}
    </figure>
  );
}
