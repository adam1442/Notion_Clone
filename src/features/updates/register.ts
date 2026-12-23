import { registerAction } from '@/actions/registry';
import { platformReady } from '@/app/services';
import { registerSettings, registerSettingsPage } from '@/features/settings/registry';
import { DEFAULT_MANIFEST_URL, isHttps } from './semver';

const CAT = ['Appearance & Behavior', 'Updates'];

registerSettings([
  { key: 'updates.manifestUrl', type: 'string', default: DEFAULT_MANIFEST_URL, scope: 'app', title: 'Update manifest URL (HTTPS)', category: CAT, group: 'Source', description: 'Address of latest.json { version, notes, url, sha256, size, publishedAt }, e.g. a GitHub Release asset. “{channel}” is replaced by the channel below. Leave empty to use the official releases of this project.', validate: (v) => (typeof v === 'string' && v.trim() !== '' && !isHttps(v) ? 'The URL must start with https://' : null) },
  { key: 'updates.channel', type: 'enum', default: 'stable', scope: 'app', title: 'Update channel', category: CAT, group: 'Source', enum: ['stable', 'preview'], enumLabels: { stable: 'Stable', preview: 'Preview' }, description: 'Shown in About; also substituted for “{channel}” in the manifest URL.' },
  { key: 'updates.autoCheck', type: 'boolean', default: true, scope: 'app', title: 'Check for updates automatically', category: CAT, group: 'Checking', description: 'Shortly after start, at most every 6 hours; you are notified when a newer release exists and install it with one click. Off in Power Save Mode.' },
  { key: 'updates.maxDownloadMb', type: 'number', default: 250, min: 10, max: 2000, step: 10, unit: 'MB', scope: 'app', title: 'Maximum download size', category: CAT, group: 'Checking' },
  { key: 'updates.skippedVersion', type: 'string', default: '', scope: 'app', title: 'Skipped version', category: CAT, group: 'Checking', description: 'Automatic checks stay silent about this version. Clear it to be notified again.' },
  { key: 'updates.lastCheck', type: 'number', default: 0, scope: 'app', title: 'Last check', category: CAT, visibleWhen: () => false },
]);
registerSettingsPage({ path: CAT, title: 'Updates', keywords: ['update', 'version', 'release', 'about', 'portable'], load: () => import('./UpdatesPage') });

registerAction({
  id: 'updates.check', title: 'Check for Updates…', category: 'Help', aliases: ['update', 'new version', 'self update'],
  menu: { path: ['Help'], order: 85, group: 'about' },
  run: () => void import('./UpdateDialog').then((m) => m.checkAndShow()),
});

// One-shot, delayed, never a timer loop: after the shell is up and the platform exists.
void platformReady.then(() => setTimeout(() => void import('./updateService').then((m) => m.autoCheckIfDue()), 20_000));
