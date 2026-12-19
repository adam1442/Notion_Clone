import { registerAction } from '@/actions/registry';
import { useBoot } from '@/app/bootState';
import { registerSettingsPage } from '@/features/settings/registry';
import { installJournal } from './journal';
import './settings';

/** Crash recovery / hot exit (agent 20): journal listeners are cheap (debounced timers only while a buffer is dirty). */
registerSettingsPage({ path: ['Editor', 'Hot Exit & Recovery'], title: 'Hot Exit & Recovery', keywords: ['crash', 'recover', 'unsaved', 'hot exit', 'journal', 'autosave', 'close'] });
installJournal();

registerAction({
  id: 'recovery.show', title: 'Recover Unsaved Changes…', category: 'File', aliases: ['crash recovery', 'journal'],
  menu: { path: ['File'], order: 96, group: 'recovery' },
  run: () => void import('./recoveryService').then((m) => m.showRecovery()),
});

let started = false;
const start = (): void => {
  if (started) return;
  started = true;
  void import('./recoveryService').then((m) => m.startRecoveryCheck());
};
if (useBoot.getState().ready) start();
else useBoot.subscribe((s) => { if (s.ready) start(); });
