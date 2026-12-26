import { useLiveFeed } from './useLiveFeed';

/** Live numbers while recording come from the same feed as the Live page (one subscription per host). */
export const useLiveFeedPid = (pid: number | null): void => useLiveFeed(pid, pid !== null);
