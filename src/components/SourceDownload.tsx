import type { ButtonHTMLAttributes, ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";

export function SourceDownload({ className, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { children: ReactNode }) {
  const download = async () => {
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
