import { snapshotRepo } from '@/core/repo/snapshotRepo';
import { createSnapshotService } from '@/core/versions/service';

/** One service instance for the whole app: the history UI and the automatic snapshotter share it. */
export const snapshotService = createSnapshotService(snapshotRepo);
