// Keep the initial theme preference local; this replaces the inline HTML script
// so the packaged WebView can use a strict script-src 'self' policy.
try {
  const preference = localStorage.getItem("paintcourse.theme");
  const dark = preference ? preference === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
  if (dark) document.documentElement.classList.add("dark");
} catch {
  // Storage may be unavailable in restricted WebViews.
}
