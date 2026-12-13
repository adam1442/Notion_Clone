/** Display label for the primary modifier key (⌘ on Apple platforms, Ctrl elsewhere). */
export function isApplePlatform(): boolean {
  return typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
}

export function modKey(): string {
  return isApplePlatform() ? '⌘' : 'Ctrl+';
}
