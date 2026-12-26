/** Text of the Insights page, first-run tour, tips, Learn drawer, shortcuts and Playground (re-exported by `strings.ts`). */
export const GUIDE = {
  insights: {
    title: 'Findings', empty: 'Record your app to get findings.', emptyAction: 'Start recording', loading: 'Looking for problems…', retry: 'Try again',
    problems: 'Problems', warnings: 'Warnings', healthy: 'Healthy', suspected: 'Suspected', estimated: 'Estimated', measured: 'Measured',
    what: 'What happened', why: 'Why it matters', fix: 'How to fix', before: 'Before', after: 'After', evidence: 'Evidence',
    goToCode: 'Go to code', showEvidence: 'Show evidence', learn: 'Learn more', ignore: 'Ignore this kind', showIgnored: (n: number) => `Show ${n} ignored`,
    noCode: 'No source file was found. Open the evidence view instead.',
    allGood: 'No problems found', allGoodHint: 'The checks that could run passed. Record a busier moment to check more.',
    notEvaluated: (n: number) => `${n} checks could not run`, lost: (n: number) => `${n} events were lost. Record again for reliable numbers.`,
    needSnapshot: 'Leak checks need a heap snapshot. Take one on the Memory page.',
    related: (n: number) => `${n} related findings share this cause.`,
  },
  release: {
    title: 'Release build recommended', text: 'Debug builds are slower, so their numbers mislead.', use: 'Use Release', again: 'Record again in Release', noProject: 'Choose your project as the target, then record again.',
  },
  tour: {
    title: 'Quick tour', step: (n: number, total: number) => `Step ${n} of ${total}`, next: 'Next', back: 'Back', skip: 'Skip tour', done: 'Finish', playground: 'Open the Playground',
    steps: [
      { id: 'target', title: 'Choose your app', text: 'Pick a project or a running app at the top.' },
      { id: 'record', title: 'Record', text: 'Press Record, then use your app the slow way.' },
      { id: 'results', title: 'Read the results', text: 'Overview shows the health of the recording.' },
      { id: 'findings', title: 'Jump to the code', text: 'Open Insights and press Go to code on a finding.' },
    ],
  },
  tips: { label: 'Tip', next: 'Next tip', dismiss: 'Dismiss tip' },
  learn: { open: 'Learn', title: 'Learn', close: 'Close Learn', back: 'All articles', loading: 'Opening…', failed: 'This article could not be opened. Close Learn and try again.', playground: 'Create the Playground' },
  shortcuts: {
    title: 'Keyboard shortcuts', close: 'Close', open: 'Keyboard shortcuts (?)',
    rows: [
      ['Ctrl+Alt+Shift+O', 'Open the Profiler'], ['Alt+F5', 'Profile the project'], ['R', 'Stop the recording'], ['1 – 9, 0', 'Switch page'], ['↑ ↓', 'Move in the page list, trees and tables'],
      ['← →', 'Expand, collapse or move the timeline selection'], ['+  −  0', 'Zoom the timeline or flame graph'], ['Enter / F4', 'Go to source'], ['Ctrl+F', 'Filter the current page'], ['Esc', 'Clear the selection or close'], ['?', 'Show this list'],
    ] as const,
  },
  goals: [
    { id: 'slow', preset: 'cpu', icon: 'cpu', label: 'Slow', hint: 'Find the methods that take the most time.' },
    { id: 'memory', preset: 'memory', icon: 'memory', label: 'Memory', hint: 'Find what allocates and what stays.' },
    { id: 'freezes', preset: 'find', icon: 'freezes', label: 'Freezes', hint: 'Find why the window stops responding.' },
    { id: 'errors', preset: 'find', icon: 'events', label: 'Errors', hint: 'Count exceptions and see where they start.' },
    { id: 'startup', preset: 'startup', icon: 'play', label: 'Slow start', hint: 'Record from the very first method.' },
  ] as const,
  playground: {
    action: 'Create Profiler Playground…', title: 'Profiler Playground', pick: 'Choose a folder for the Playground', exists: 'ProfilerPlayground already exists there. Choose another folder.',
    failed: 'The Playground could not be created', created: 'Playground created', createdHint: 'Press Record in the Profiler, then try a scenario.',
  },
  welcome: { title: 'Find performance problems', text: 'See why a .NET app is slow, freezes or uses too much memory.', open: 'Open Profiler', playground: 'Try the Playground' },
} as const;
