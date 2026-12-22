# The twelve primitives

Everything runs from one key press on the page. The numbers are the official lesson numbers.

| Day | Primitive | Code | How to trigger it | What you will see |
|---|---|---|---|---|
| 1 | Durable steps | [functions.ts:82](src/functions.ts#L82) | Press E on the door or the car. | `scout-the-door` fails once and completes; `confirm-it-is-a-door` before it runs once. |
| 2 | Fail fast | [functions.ts:73](src/functions.ts#L73), `RetryAfterError` at [functions.ts:86](src/functions.ts#L86) | Choose **Painting of a door**, press E. | `press-e` run is Failed after 1 attempt of 5 allowed. `onFailure` closes the case. |
| 3 | Invoke | [functions.ts:162](src/functions.ts#L162) | Sign the form. | `press-e` shows a rehearsal and 1 to 4 press invocations of `finger`. |
| 4 | Wait for event | [functions.ts:123](src/functions.ts#L123) | Wait at **Signature required**, then sign or refuse. Event: `door/press.decided`. | No `finger` run exists until the signature. Refusing ends the run as `denied`. |
| 5 | Sleep and cancel | [functions.ts:116](src/functions.ts#L116), `cancelOn` at [functions.ts:53](src/functions.ts#L53) | **Walk away** during the pause. Event: `door/press.cancelled`. | `press-e` run is Cancelled while asleep. `sweep-up` files the paperwork. |
| 6 | Concurrency keys | [functions.ts:201](src/functions.ts#L201) | Every press on a door or car. | `velvet-rope` runs for one place never overlap; the next-door place runs alongside. |
| 7 | Throttling | [functions.ts:228](src/functions.ts#L228) | Sign the form. | `finger` runs start about 3 seconds apart. |
| 8 | Debounce | [functions.ts:31](src/functions.ts#L31) | Mash E. Event: `door/e.mashed`. | 7 events, 1 `calm-down` run, using the last event. |
| 9 | Fan-out | [functions.ts:185](src/functions.ts#L185) | Happens when the door opens. | 5 separate `inspector` runs. Inspector 4 retries; the others do not. |
| 10 | Priority | [functions.ts:202](src/functions.ts#L202) | Every press on a door or car. | You join last of four and are admitted first or second. |
| 11 | Batching | [functions.ts:277](src/functions.ts#L277) | Happens after the inspections. Event: `door/inspection.filed`. | 5 events, 1 `bookkeeper` run. |
| 12 | Agent evals | [functions.ts:173](src/functions.ts#L173), scorer at [functions.ts:293](src/functions.ts#L293) | Sign, then answer **Was it worth it?** Event: `door/verdict.given`. | `press-strategy` picks a variant. Scores: `opened-on-first-press`, `presses-needed`, `seconds-to-open`, and `worth-it` from the deferred `verdict-scorer`. |

## Evidence

- [docs/proof-pass-1.txt](docs/proof-pass-1.txt) and [docs/proof-pass-2.txt](docs/proof-pass-2.txt): two consecutive passes, 13 of 13 checks, with run IDs from the local Dev Server.
- [docs/proof-broken-copy-a.txt](docs/proof-broken-copy-a.txt): the same checks against a copy with debounce, throttling, batching, cancellation, fail fast, retries and scoring broken. They fail, as they should. The checks for 4, 6 and 10 were too weak at that point and still passed, so they were rewritten.
- [docs/proof-broken-copy-b.txt](docs/proof-broken-copy-b.txt): the rewritten checks for 4, 6 and 10, failing against a copy with the wait, the concurrency key and the priority removed.
- Check 3 failed in copy A because the jammed queue meant no finger was ever hired. Invoke itself was not removed in either copy.

- **On Inngest Cloud:** `docs/proof-cloud.txt` has the run ids from the live site: two full door runs, a refusal, a walk-away and a rejected painting. All twelve primitives appear in each door run.
