/** Tiny eager bridge: the XAML host loader lives in ../register.ts; lazy modules reach it through here (no import cycles). */
let ensurer: (() => Promise<unknown>) | null = null;
let isStarted: () => boolean = () => false;

export function setHostBridge(ensure: () => Promise<unknown>, started: () => boolean): void {
  ensurer = ensure;
  isStarted = started;
}
export const getHostEnsurer = (): (() => Promise<unknown>) | null => ensurer;
export const hostStarted = (): boolean => isStarted();
