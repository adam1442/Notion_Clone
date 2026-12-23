import path from "path";
import { fileURLToPath } from "url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// https://vite.dev/config/
export default defineConfig({
  // Relative asset URLs: the Tauri build serves dist/ from a custom protocol, not from "/".
  base: "./",
  plugins: [react(), tailwindcss(), viteSingleFile()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
    extensions: ['.tsx', '.ts', '.jsx', '.js', '.mjs', '.json'],
  },
  // Tauri expects a fixed port and must see Rust compile errors, not a cleared terminal.
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    allowedHosts: [".e2b.app"],
    watch: { ignored: ["**/src-tauri/**"] },
  },
  build: {
    // Oldest WebView2 we care about is a Chromium 105-era Fixed Version runtime.
    target: "chrome105",
    // The output is one huge inlined HTML file: gzipping it only to print a size wastes time and memory.
    reportCompressedSize: false,
    chunkSizeWarningLimit: 100000,
  },
});
