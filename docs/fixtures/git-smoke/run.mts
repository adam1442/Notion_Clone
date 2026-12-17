import { runGitSelfTests } from '/home/user/sandbox/src/features/git/dev/selfTests.ts';
const r = runGitSelfTests();
for (const c of r) if (!c.ok) console.log('FAIL', c.name, c.detail ?? '');
console.log(r.filter(c=>c.ok).length + '/' + r.length + ' pass');
