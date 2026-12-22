# The Most Overengineered E-Press

In a lot of games you walk up to a door, press **E**, and the door opens.

Here, pressing E opens a case file. The case needs a scout, a queue, a dramatic pause, a human signature, a hired finger, five inspectors and a bookkeeper. One press takes about 35 seconds and at least 16 Inngest runs. The door opens onto the same field you were already standing in.

**Try it:** https://most-overengineered-e-press.vercel.app

![Five inspectors in hard hats confirm that a door is open](docs/inspectors.png)

Built for the Inngest × CodeTV [12 Days of [weird] Workflows](https://www.inngest.com/12-days-of-workflows) build-a-thon.

## All twelve primitives

| Day | Primitive | What it does to your key press |
|---|---|---|
| 1 | Durable steps | The scout drops the map on the first look. Only that step runs again. |
| 2 | Fail fast | Press E on the painting of a door and it is refused at once, with zero retries. |
| 3 | Invoke | The finger is a separate function with its own retries. The workflow hires it for each press. |
| 4 | Wait for event | Nothing is pressed until you sign. Refuse, or ignore it for 5 minutes, and E stays unpressed. |
| 5 | Sleep and cancel | A 5-second dramatic pause. Walk away and the sleeping run is cancelled. |
| 6 | Concurrency keys | One applicant at a time in this place. The place next door has its own lane. |
| 7 | Throttling | The finger may press once every 3 seconds, so the E key can recover. |
| 8 | Debounce | Mash E as much as you like. One run starts, using your last press. |
| 9 | Fan-out | Five inspectors go out at once. One loses a clipboard and retries alone. |
| 10 | Priority | Three people are queued before you. Your live-game pass moves you up. |
| 11 | Batching | Five inspection reports become one ledger entry. |
| 12 | Agent evals | Two pressing strategies are drawn at random and scored on presses, time, and whether you say it was worth it. |

[PRIMITIVES.md](PRIMITIVES.md) has the code location, the trigger and the evidence for each one.

## What is real and what is not

- **Real:** every stamp on the form is sent by a running Inngest function. Retries, waits, queues, cancellations and scores are Inngest's own.
- **Simulated:** the test place is a three.js scene in your browser, not a live Roblox server. The scout and Inspector 4 always fail once, on purpose, so there is a retry to watch. Whether a press opens the door is a dice roll: 55% for just pressing, 85% for lining up first, and 15 points better with each try.

There is no database. The page listens to its own private Inngest Realtime channel.

## Run it locally

Needs Node 22.18 or newer. No Inngest account is needed.

```sh
npm install
cp .env.example .env
npm run dev        # the page, on http://localhost:3000
npm run inngest    # in a second terminal: the Inngest Dev Server, on http://localhost:8288
```

Open http://localhost:3000 and press E. The run graphs are at http://localhost:8288/runs.

If npm skipped install scripts and `npm run inngest` cannot find its program, run `npm rebuild inngest-cli esbuild`.

## Prove it

With both running:

```sh
INNGEST_DEV=1 npm run prove
```

The script plays four visitors at once and makes 13 checks, using the live updates and the Dev Server's run records. The same checks were run against deliberately broken copies of the app, where they fail. [PRIMITIVES.md](PRIMITIVES.md) links all the logs.

## Deploy

`vercel deploy --prod`, with `INNGEST_EVENT_KEY` and `INNGEST_SIGNING_KEY` set in the project's environment. Then sync `https://<your-domain>/api/inngest` in the Inngest dashboard. `npm start` runs the same app on any host that runs Node.

MIT licensed.
