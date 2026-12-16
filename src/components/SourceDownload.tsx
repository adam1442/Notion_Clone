import type { ButtonHTMLAttributes, ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";

export function SourceDownload({ className, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { children: ReactNode }) {
  const download = async () => {
    // مرورگر معمولی (نسخه‌ی وب): بدون Tauri، فایل ./source.zip را مستقیم دانلود کن.
    if (!("__TAURI_INTERNALS__" in window)) {
      const a = document.createElement("a");
      a.href = "./source.zip";
      a.download = "CSharp-GPU-Paint-Academy-source.zip";
      document.body.appendChild(a);
      a.click();
      a.remove();
      return;
    }
    try {
      const path = await save({
        defaultPath: "CSharp-GPU-Paint-Academy-source.zip",
        filters: [{ name: "ZIP archive", extensions: ["zip"] }],
      });
      if (path) await invoke("save_source_archive", { path });
    } catch (error) {
      window.alert(`Could not save the source archive: ${String(error)}`);
    }
  };

  return (
    <button type="button" onClick={() => void download()} className={className} {...props}>
      {children}
    </button>
  );
}
