// Pure sidebar checks. Run: node scripts/run-ts-check.mjs scripts/agent31-checks.ts
import { runSidebarChecks } from '../tests/checks/sidebar/sidebarChecks';

const r = runSidebarChecks();
for (const f of r.failed) console.log(`FAIL ${f}`);
console.log(`${r.passed} passed, ${r.failed.length} failed`);
process.exit(r.failed.length ? 1 : 0);
