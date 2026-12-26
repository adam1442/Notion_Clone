# Finding a leak with snapshots — text for the guided wizard

Strings-ready English for Agents 08/10. Short sentences, no jargon.

## Steps
| Key | Title | Body |
|---|---|---|
| `leak.intro` | Find what keeps growing | We take a picture of your app's memory, you repeat an action, we take another and compare. |
| `leak.ready` | Get your app ready | Open your app and go to the screen you suspect. Do the action once, so everything is loaded. |
| `leak.first` | Take the first snapshot | Your app pauses for a moment while we clean up unused memory and take the picture. |
| `leak.repeat` | Do the action 3 times | For example: open and close the window 3 times. Then come back here. |
| `leak.second` | Take the second snapshot | Same as before. |
| `leak.result` | What grew | These types have more objects than before. Numbers like 3, 6 or 9 often mean one new object stays behind each time. |
| `leak.confirm` | Make sure | Repeat the action 3 more times and take a third snapshot. A leak keeps growing; a cache usually stops. |
| `leak.healthy` | Nothing kept growing | Memory went back to where it was. No leak found in this action. |

## Notes shown under "Why?"
* `leak.note.types` — We compare kinds of objects, not single objects: .NET moves objects around, so we cannot follow one.
* `leak.note.suspected` — Growth alone is only **Suspected**: caches and lazy loading also grow once.
* `leak.note.pause` — A snapshot pauses your app. Don't measure speed while taking one.

## How it maps to the protocol
`snapshot.take` (collectFirst) → action × 3 → `snapshot.take` → `heap.diff {a, b, myCodeOnly, userModules}` →
`diffHeadlines(rows)` (`insights/heapHeadlines.ts`). Third snapshot → `heap.trend {ids: [a, b, c]}` (types whose count
grows strictly every time). A multiple of 3 in `deltaCount` is a hint for Agent 10, not a proof.

## Since Agent 06
After snapshot B call `heap.leakCandidates { ids: [A, B] }` and `heap.findings { snapshotId: B, a: A }`. Offer "repeat
and take a third snapshot": only three or more snapshots can give `high` confidence to a growth candidate.
