// Thin React shell required by the project template. The site itself is framework-free TypeScript (src/app/ui.ts):
// this component only mounts it once (guarded, so StrictMode's double effect does not mount twice).
import { useEffect, useRef } from 'react';
import '@fontsource-variable/vazirmatn/wght.css';
import '@fontsource/jetbrains-mono/latin-400.css';
import '@fontsource/jetbrains-mono/latin-600.css';
import { mount } from './app/ui';

let mounted = false;

export default function App() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (mounted || !ref.current) return;
    mounted = true;
    mount(ref.current);
  }, []);
  return <div id="app" ref={ref} />;
}
