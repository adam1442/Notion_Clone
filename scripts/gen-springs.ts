/**
 * Generates src/styles/motion.generated.css (spring easings as CSS `linear()` + duration tokens)
 * from the solver in src/core/lib/spring.ts. Run: `npm run gen:springs`.
 */
import { writeFileSync } from 'node:fs';
import { renderSpringCss } from '../src/core/lib/spring';

const target = new URL('../src/styles/motion.generated.css', import.meta.url);
writeFileSync(target, renderSpringCss());
console.log('Wrote src/styles/motion.generated.css');
