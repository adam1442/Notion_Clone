import { lessons } from "../src/content";
import { renderToString } from "react-dom/server";
import App from "../src/App";
const g: any = globalThis;
const errors: string[] = [];
console.error = (...a: any[]) => errors.push(a.join(" ").slice(0, 300));
g.localStorage = { getItem: () => null, setItem() {} };
g.document = { documentElement: { classList: { contains: () => false, toggle() {} } } };
g.addEventListener = () => {}; g.removeEventListener = () => {};
const ids = ["", ...lessons.map((l) => `lesson/${l.id}`), "lesson/99-nope"];
for (const id of ids) {
  g.window = g; g.location = { hash: id ? "#/" + id : "" };
  const html = renderToString(<App />);
  console.log((id || "home").padEnd(28), html.length, "bytes", "| code-ltr:", (html.match(/code-ltr/g) || []).length, "| copy btns:", (html.match(/>کپی</g) || []).length, "| sections:", (html.match(/<section id=/g) || []).length);
}
console.log("react errors:", errors.length, errors.slice(0, 5));
