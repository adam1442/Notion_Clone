/** At most one call per animation frame, with the latest argument. */
export function frameThrottle<T>(
  fn: (value: T) => void,
  schedule: (cb: () => void) => number = (cb) => requestAnimationFrame(cb),
  unschedule: (handle: number) => void = (h) => cancelAnimationFrame(h),
): { (value: T): void; cancel(): void } {
  let handle: number | null = null;
  let last: T;
  const call = (value: T): void => {
    last = value;
    handle ??= schedule(() => {
      handle = null;
      fn(last);
    });
  };
  call.cancel = (): void => {
    if (handle !== null) unschedule(handle);
    handle = null;
  };
  return call;
}
