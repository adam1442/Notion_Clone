import type { SettingDefinition } from '@/features/settings/types';

/** Declarative `tests.*` settings (rendered by the settings registry under Build, Execution, Deployment ▸ Unit Testing). */
const PAGE = ['Build, Execution, Deployment', 'Unit Testing'];
let order = 0;
const mk = (key: string, type: SettingDefinition['type'], dflt: unknown, title: string, group: string, description?: string, extra: Partial<SettingDefinition> = {}): SettingDefinition => ({
  key: `tests.${key}`, type, default: dflt, title, description, category: PAGE, scope: 'app', group, order: order++, ...extra,
});

export const TESTS_DEFS: SettingDefinition[] = [
  mk('buildBeforeRun', 'boolean', true, 'Build before running tests', 'Running', 'Builds the test project (Debug, low-memory flags) through the Build window first; aborts on errors.'),
  mk('noBuild', 'boolean', false, 'Never build (use --no-build)', 'Running', 'Skips the build step entirely. Tests then run against whatever is already in bin/Debug.', { visibleWhen: (g) => g('tests.buildBeforeRun') === true }),
  mk('showOutputOnFailure', 'boolean', true, 'Show output when tests fail', 'Running', 'Selects the first failed test (message, stack trace, output) after a run.'),
  mk('autoOpenWindow', 'boolean', true, 'Open the Unit Tests window when a run starts', 'Running'),
  mk('runSettingsFile', 'path', '', '.runsettings file', 'Running', 'Passed as --settings. Leave empty for none.'),
  mk('maxCpuCount', 'number', 0, 'Max parallel test hosts', 'Running', '0 = framework default. Otherwise passed as RunConfiguration.MaxCpuCount (VSTest runsettings argument). Use 1 on weak machines.', { min: 0, max: 32 }),
  mk('env', 'string', '', 'Environment variables', 'Running', 'NAME=value, one per line. Added to the test process (and to the test host).', { multiline: true }),
  mk('runOnSave', 'boolean', false, 'Run affected tests on save (continuous testing)', 'Continuous testing', 'After saving a C# file, reruns the tests of the test classes in that file (debounced). Never active in Power Save Mode.'),
  mk('runOnSaveDelayMs', 'number', 1500, 'Delay after save (ms)', 'Continuous testing', undefined, { min: 300, max: 30000, step: 100, visibleWhen: (g) => g('tests.runOnSave') === true }),
  mk('groupBy', 'enum', 'project', 'Group tests by', 'Window', undefined, { enum: ['project', 'namespace', 'outcome'], enumLabels: { project: 'Project ▸ class', namespace: 'Namespace ▸ class', outcome: 'Outcome' } }),
  mk('hidePassed', 'boolean', false, 'Hide passed tests by default', 'Window'),
  mk('gutterIcons', 'boolean', true, 'Run / debug icons in the editor gutter', 'Editor', 'Also shows the last result (✓ / ✗). When CodeLens “Tests” is on you get “Run | Debug” lenses as well.'),
  mk('failureMarkers', 'boolean', true, 'Show failure message at the failing line', 'Editor', 'Diagnostic marker (owner “tests”) at the first source line of the stack trace.'),
  mk('debugTimeoutSec', 'number', 60, 'Test host attach timeout (s)', 'Debugging', 'Debug Test waits for the “Process Id” line of the VSTest host; after this time the run is cancelled and the host killed.', { min: 10, max: 600 }),
  mk('keepRuns', 'number', 5, 'TRX files kept per project', 'Storage', 'Older result files in the cache folder are deleted before each run.', { min: 1, max: 100 }),
  mk('maxOutputKb', 'number', 64, 'Max stored output per test (KB)', 'Storage', undefined, { min: 1, max: 1024 }),
  mk('maxStoredResults', 'number', 5000, 'Max retained results per project', 'Storage', undefined, { min: 100, max: 100000 }),
  mk('maxScanFiles', 'number', 3000, 'Max C# files scanned per project (static discovery)', 'Storage', undefined, { min: 100, max: 50000 }),
];
