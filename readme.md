# mini-judge

A code execution engine, built from scratch, that runs untrusted code
inside isolated Docker containers and returns a verdict. I built it for
my LeetCode clone, instead of calling the Judge0 API, to learn how
online judges work internally.

**Stack:** TypeScript, Express, BullMQ, Redis, Docker, Vitest, k6

## What it does

- Runs **Python, JavaScript and C++** (a new language is one new entry
  in `src/runner/languages.ts`)
- Returns one of six verdicts: Accepted, Wrong Answer, Time Limit
  Exceeded, Memory Limit Exceeded, Runtime Error, Compile Error
- Judges many test cases per submission and stops at the first failure
- Accepts submissions over HTTP, queues them, and lets the caller fetch
  the result later with a token

## Architecture

```
caller --POST /submissions--> API --> Redis queue (BullMQ) --> worker
       <---- token (instantly)                                   |
       --GET /submissions/:token-->                  one Docker container
       <---- queued / running / result               per run, then deleted
```

- **API** (`src/server.ts`): checks the API key, rate limit and input,
  adds a job to the queue and returns a token in about 10 ms.
- **Queue** (`src/queue/queue.ts`): BullMQ on Redis. It holds jobs, so a
  burst of submissions cannot start too many containers at once.
- **Worker** (`src/queue/worker.ts`): a separate process that takes jobs
  and runs `judge()`. Its `workerConcurrency` setting caps how many
  containers run at the same time.
- **Judge** (`src/runner/judge.ts`): writes the code to a temporary
  folder, compiles if needed, runs each test case in a fresh container,
  and compares the output.

## Security

Every run happens in its own container with these limits:

| Limit | Docker flag / code | Stops |
|---|---|---|
| No network | `--network none` | data theft, outside calls |
| Memory cap, no swap | `--memory`, `--memory-swap` | memory bombs |
| CPU cap | `--cpus` | CPU hogging |
| Process cap (64) | `--pids-limit` | fork bombs |
| Read-only filesystem | `--read-only`, `--tmpfs /tmp` | file tampering |
| Non-root user | `--user 65534:65534` | privilege escalation |
| Output cap (1 MB) | `runner.ts` | endless printing |
| Time limit | timer + `docker rm -f` | infinite loops |

The API is protected by:

- **API key** (`x-api-key`), compared with `timingSafeEqual`
- **Per-user rate limiter** (`x-user-id`): an atomic Redis Lua
  fixed-window counter. Over the limit it returns `429` with
  `Retry-After`. If Redis is down, requests are refused (fail closed).
- **Queue length cap**: returns `503` when too many jobs are waiting
- **Input validation**: allowed languages, code size, number of test
  cases, and time/memory limits are all capped
- **Orphan cleanup**: when the worker starts, it removes any leftover
  `judge-` containers

## Run it

Requirements: Node 20 or higher, Docker Desktop.

```
docker pull python:3.12-slim
docker pull node:20-slim
docker pull gcc:13
docker run -d --name redis-dev -p 6379:6379 redis:7
npm install
```

Create a `.env` file (see `.env.example`):

```
REDIS_HOST=localhost
REDIS_PORT=6379
JUDGE_API_KEY=a-long-random-secret
SUBMIT_LIMIT=10
READ_LIMIT=120
```

Start the API and the worker in two terminals:

```
npm run api
npm run worker
```

The API listens on `http://localhost:3000`.

## API

Every request needs two headers: `x-api-key` and `x-user-id`.

**POST /submissions**

```json
{
  "language": "python",
  "code": "print(int(input()) * 2)",
  "testCases": [{ "input": "21\n", "expected": "42" }],
  "timeLimitMs": 3000,
  "memoryMb": 128
}
```

Response `201`: `{ "token": "12" }`

**GET /submissions/:token**

```json
{
  "status": "completed",
  "result": { "verdict": "Accepted", "passed": 1, "total": 1, "maxTimeMs": 956 }
}
```

`status` is `queued`, `running`, `completed` or `failed`. When a test
fails, the result also contains `failedCase` and `stderr`.

Error codes: `400` bad input, `401` bad key, `404` unknown token,
`429` rate limited, `503` queue full or Redis unavailable.

## Tests

```
npm test
```

Redis and the worker must be running, because the API tests send jobs
through the queue.

- `judge.test.ts` (5 tests): unknown language rejected, correct code
  accepted, infinite loop stopped, wrong answer, compile error
- `abuse.test.ts` (5 tests): memory bomb, fork bomb, network access,
  file write, endless output. After every attack the test also checks
  that no container is left behind.

All 10 tests pass.

## Load test results

Tool: k6 (`load/submit.js`). 10 virtual users send 100 C++ submissions
in total (one test case each). Each user waits for its verdict before
sending the next, polling every 0.2 s. The rate limits were raised for
these runs, because all virtual users send as the same user id.

**Machine:** Intel i5-1334U (12 logical processors), about 16 GB RAM,
Docker Desktop 29.8.2, Node v24.12.0. **Date:** December 2026.

### Worker concurrency: 2 vs 4

| Workers | Run | Median | p99 | Submissions / min | Success |
|---|---|---|---|---|---|
| 4 | 1 | 18.2 s | 21.9 s | 31.7 | 100% |
| 2 | 2 | 28.6 s | 30.4 s | 21.0 | 100% |
| 4 | 3 | 17.9 s | 21.8 s | 32.3 | 100% |
| 2 | 4 | 30.3 s | 34.3 s | 19.5 | 100% |

Averages of the two runs per setting:

| Workers | Median | p99 | Submissions / min |
|---|---|---|---|
| 2 | 29.4 s | 32.3 s | 20.2 |
| 4 | 18.1 s | 21.8 s | 32.0 |

Going from 2 to 4 workers gave about **58% more throughput**, a median
about **39% lower** and a p99 about **32% lower**.

### After a later change

After fixing a bug where the `memoryMb` and `cpus` options were ignored
(the C++ compile step now gets its intended 512 MB and 1 CPU), I ran
the same test with 4 workers:

| Workers | Run | Median | p99 | Submissions / min | Success |
|---|---|---|---|---|---|
| 4 | 5 | 26.3 s | 27.6 s | 22.7 | 100% |
| 4 | 6 | 24.1 s | 26.2 s | 24.4 | 100% |

These runs were slower than runs 1 and 3, and I did not find out why.
Possible reasons are that a compile container with 1 CPU competes with
the other containers, or that the machine was in a different state
(heat, background load). I did not isolate the cause, so I treat the
first table as my baseline and do not claim this change as an
improvement.

### How to read the numbers

Latency here is mostly **time waiting in the queue**. Ten users always
have a job in the system, so waiting time is roughly users divided by
throughput (10 / 0.53 jobs per second, about 19 s). That is why more
workers lower latency and raise throughput together.

The API itself stayed fast while this ran: median response about 10 ms,
p99 under 45 ms, over 8,000 to 14,000 requests per run (submits plus
status checks).

## Known limitations

- Every test case starts a new container (about 0.8 s each), and
  compiled languages add one compile container. Reusing containers is
  the main performance improvement still to build.
- Time includes container startup, so it is not pure program time.
- Memory is only checked against its limit. Actual memory use is not
  measured yet.
- Docker containers share the host kernel, so they are not a perfect
  sandbox. A production system would add seccomp or gVisor.
- The startup cleanup removes all `judge-` containers, so it is only
  safe with a single worker process.
- On Windows, Ctrl+C also reaches the child `docker` processes, so a job
  running during shutdown can show a misleading Runtime Error.
- The rate limiter is a fixed window, which allows short bursts at the
  window edges. A token bucket would be smoother.
- Results are polled, not pushed.
- Java is not supported yet.

## Project structure

```
src/
  server.ts, app.ts      Express API
  config.ts              Redis connection and limits
  middleware/            API key check, rate limiter
  queue/                 queue and worker
  runner/                docker runner, judge, languages, verdicts
  tests/                 judge tests and abuse tests
load/submit.js           k6 load test
docs/                    concepts.md, problems.md
```