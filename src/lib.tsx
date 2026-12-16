import { Fragment, useCallback, useEffect, useState, type ReactNode } from "react";
import type { CodeLang } from "./content/types";

/* ---------- اعداد فارسی ---------- */
export const fa = (n: number) => n.toLocaleString("fa-IR");

/** برچسب نمایشی شماره‌ی درس: ۱۵٫۱ ← «۱۵ب»، ۱۵٫۲ ← «۱۵پ»، بقیه عدد فارسی. */
export const lessonLabel = (order: number) => (order === 15.1 ? `${fa(15)}ب` : order === 15.2 ? `${fa(15)}پ` : order === 17.1 ? `${fa(17)}ب` : order === 18.1 ? `${fa(18)}ب` : order === 21.1 ? `${fa(21)}ب` : order === 25.1 ? `${fa(25)}ب` : order === 25.2 ? `${fa(25)}پ` : order === 32.1 ? `${fa(32)}ب` : order === 32.2 ? `${fa(32)}پ` : order === 32.3 ? `${fa(32)}ت` : order === 35.1 ? `${fa(35)}ب` : order === 36.1 ? `${fa(36)}ب` : order === 36.2 ? `${fa(36)}پ` : fa(order));

/* ---------- نشانه‌گذاری درون‌خطی: `کد` و **پررنگ** ---------- */
export function Inline({ text }: { text: string }) {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((part, i) => {
        if (part.startsWith("`") && part.endsWith("`") && part.length > 2)
          return (
            <code key={i} className="inline-code">
              {part.slice(1, -1)}
            </code>
          );
        if (part.startsWith("**") && part.endsWith("**") && part.length > 4)
          return (
            <strong key={i} className="font-bold">
              {part.slice(2, -2)}
            </strong>
          );
        return <Fragment key={i}>{part}</Fragment>;
      })}
    </>
  );
}

/* ---------- هایلایت سبک ---------- */
const CS_KEYWORDS = new Set(
  (
    "using namespace public private protected internal static readonly sealed partial class struct record interface enum new return if else for foreach while in is not null true false var void this base get set init field value with override virtual abstract const out ref throw switch case default break continue try catch finally await async yield where and or as params required event delegate operator typeof nameof int float double bool string byte long char object uint short decimal IntPtr union"
  ).split(" "),
);

const CS_RE =
  /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("""[\s\S]*?"""|\$?@?"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)')|(0x[0-9a-fA-F]+|\b\d[\d_]*\.?\d*(?:[eE][+-]?\d+)?[fFdDmMuUlL]?\b)|([A-Za-z_][A-Za-z0-9_]*)/g;

const XML_RE = /(<!--[\s\S]*?-->)|("[^"]*")|(<\/?[A-Za-z_][\w:.-]*)|([A-Za-z_:][\w:.-]*)(?==)/g;

const BASH_RE = /(#[^\n]*)|("(?:[^"\\\n]|\\.)*"|'[^']*')|(\s--?[A-Za-z][\w-]*)|\b(git|dotnet|mkdir|cd)\b/g;

function highlightWith(code: string, re: RegExp, classify: (m: RegExpExecArray) => string | null): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let key = 0;
  re.lastIndex = 0;
  for (let m = re.exec(code); m; m = re.exec(code)) {
    const cls = classify(m);
    if (m.index > last) out.push(code.slice(last, m.index));
    out.push(cls ? <span key={key++} className={cls}>{m[0]}</span> : m[0]);
    last = m.index + m[0].length;
    if (m[0].length === 0) re.lastIndex++;
  }
  if (last < code.length) out.push(code.slice(last));
  return out;
}

export function highlight(code: string, lang: CodeLang): ReactNode[] {
  switch (lang) {
    case "csharp":
    case "glsl":
      return highlightWith(code, CS_RE, (m) => {
        if (m[1]) return "tok-c";
        if (m[2]) return "tok-s";
        if (m[3]) return "tok-n";
        const id = m[4];
        if (CS_KEYWORDS.has(id)) return "tok-k";
        if (/^[A-Z][A-Za-z0-9]+$/.test(id)) return "tok-t";
        return null;
      });
    case "xml":
    case "xaml":
      return highlightWith(code, XML_RE, (m) => (m[1] ? "tok-c" : m[2] ? "tok-s" : m[3] ? "tok-k" : m[4] ? "tok-a" : null));
    case "bash":
      return highlightWith(code, BASH_RE, (m) => (m[1] ? "tok-c" : m[2] ? "tok-s" : m[3] ? "tok-a" : "tok-k"));
    default:
      return [code];
  }
}

/* ---------- کپی در کلیپ‌بورد (با جایگزین برای محیط‌های بدون Clipboard API) ---------- */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* به روش جایگزین می‌رویم */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

/* ---------- مسیریابی با hash (مناسب سایت استاتیک) ---------- */
export type Route = { name: "home" } | { name: "lesson"; id: string };

function parseHash(): Route {
  const [a, b] = window.location.hash.replace(/^#\/?/, "").split("/");
  return a === "lesson" && b ? { name: "lesson", id: decodeURIComponent(b) } : { name: "home" };
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(parseHash);
  useEffect(() => {
    const onChange = () => {
      setRoute(parseHash());
      window.scrollTo({ top: 0 });
    };
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return route;
}

export const lessonHref = (id: string) => `#/lesson/${id}`;

/* ---------- حالت روشن/تیره ---------- */
export function useTheme(): [boolean, () => void] {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
  const toggle = useCallback(() => {
    setDark((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle("dark", next);
      try {
        localStorage.setItem("paintcourse.theme", next ? "dark" : "light");
      } catch {
        /* حافظه در دسترس نیست */
      }
      return next;
    });
  }, []);
  return [dark, toggle];
}

/* ---------- نشان پیشرفت ---------- */
const PROGRESS_KEY = "paintcourse.done";

function readDone(): string[] {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export function useProgress(): { done: Set<string>; toggle: (id: string) => void } {
  const [done, setDone] = useState<Set<string>>(() => new Set(readDone()));
  const toggle = useCallback((id: string) => {
    setDone((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      try {
        localStorage.setItem(PROGRESS_KEY, JSON.stringify([...next]));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);
  return { done, toggle };
}
