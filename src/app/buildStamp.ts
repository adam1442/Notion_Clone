/**
 * Which branch/commit this build came from. Developer builds keep these defaults; CI overwrites this file with
 * `node scripts/stamp-build.mjs` right before building (the stamped file is never committed), so a portable build
 * downloaded from GitHub Actions can always be traced back to its branch and commit in About.
 */
export const BUILD_STAMP = {
  branch: 'local',
  commit: 'dev',
} as const;
