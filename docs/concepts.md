# PHASE 1: Running code from a program

## The goal
Build the core of a judge: take some code and an input, run it, and
report what happened. Everything else in the project (Docker, queue,
rate limiter) is built on top of this.

## Key ideas

### Process
When you run any program, the computer creates a process. My judge starts a process for the user's code, watches it, and collects the results.

### The four things every process has
- stdin: input going in. The judge puts the test case here.
  `input()` in Python and `cin` in C++ read from it.
- stdout: normal output coming out. `print()` and `cout` write here. The judge compares this with the expected output.
- stderr: error messages coming out. Crashes and compile errors show up here, kept separate so errors don't mix with the answer.
- exit code: a number left behind when the process ends.
  `0` = finished normally, anything else = something went wrong.

### Example
python
x = int(input())
print(x / 0)

With input `5`:
- stdout: empty (it crashed before printing)
- stderr: `ZeroDivisionError: division by zero`
- exit code: `1`
- verdict: Runtime Error

## How my runner works (runner.ts)
1. `spawn` starts the program as a new process.
2. I write the test input to its stdin, then call `stdin.end()`.
   Without `end()`, programs waiting for input hang forever.
3. I listen to stdout and stderr and save what comes out.
4. A `setTimeout` kills the process if it runs too long.
5. When the process closes, I return stdout, stderr, exit code,
   whether it timed out, and how long it took.

## How verdicts are decided

 Killed by my timer--Time Limit Exceeded (TLE)
 Exit code is not 0--Runtime Error 
 Exit code 0, output matches expected--Accepted 
 Exit code 0, output doesn't match--Wrong Answer 

## Compiled vs interpreted languages
- **Python/JS** are interpreted: one step, run the file directly.
- **C++** is compiled: step 1 compile (can fail with a
  Compile Error), step 2 run the binary.
So the judge needs a separate compile step for some languages.

## What I tested on purpose
- Syntax error: error appears in stderr, exit code not 0
- `1/0`: runtime error
- `while True: pass`: killed after the timeout, TLE
- Correct code, wrong expected output: Wrong Answer

## Why this is not safe yet
The user's code currently runs directly on my computer, so it could
delete files or read secrets. That is why Phase 2 puts it inside a
Docker container.

# Phase 2: Running code safely inside Docker

## The goal
In Phase 1 the user's code ran directly on my computer, so a bad
program could delete files, read secrets or crash my machine. In Phase 2 every submission runs inside a Docker container with strict limits, so a bad program can only hurt itself.

## Key ideas

### Image
A frozen package containing an operating system plus tools (for example Python). It is like a recipe. I never change it while running.
Example: `python:3.12-slim`.

### Container
A running copy of an image. It behaves like a tiny separate computer with its own files and processes. For each submission I start a new container and delete it afterwards (`--rm`).

### Sandbox
A restricted place where untrusted code can run without harming anything outside. My sandbox is a container with limits turned on.

## The limits and why each one exists
| Flag | What it does | Attack it stops |

| `--network none` | no internet inside | stealing data, calling outside servers |
| `--memory 128m` + `--memory-swap 128m` | hard memory cap | memory bomb (becomes MLE) |
| `--cpus 0.5` | half a CPU core | one program hogging the machine |
| `--pids-limit 64` | max 64 processes | fork bomb |
| `--read-only` + `--tmpfs /tmp` | files can't be changed except a tiny temp area | deleting or writing files |
| `--user 65534:65534` | runs as a powerless user, not root | gaining admin power |
| `-v ...:/code:ro` | my code folder is shared read-only | tampering with the code or files |

Other flags: `-i` lets stdin pass into the container, and `--rm` deletes the container when it finishes.

## Exit code 137
It means the process was killed. In my tests it appeared when the memory limit was exceeded. In my judge, I treat a timeout as TLE
and a kill with 137 as a possible MLE (I need to confirm the reason
before labeling it).

I also removed one limit at a time to prove it was doing the work
(for example, without `--network none` the request succeeded).

## How my Node code uses Docker (dockerRunner.ts)
1. Build the `docker run` command with all the limits and a unique
   container name (`judge-<uuid>`).
2. Reuse my Phase 1 `run()` function to start it, send stdin, and
   collect stdout, stderr and the exit code.
3. If my timer fires, call `docker kill <name>`.

### Why `docker kill` is needed
My timer kills the `docker` command on my computer, but the
container keeps running in the background. An infinite loop would
burn CPU forever. So I kill the container by name, then check with
`docker ps` that nothing is left.

## Things to remember
- Starting a container takes about a second. That startup cost is
  something I can later reduce with a pool of pre-started
  containers, and measure before and after for my resume.
- Docker is strong isolation but not perfect, because containers
  share the host's kernel. Real platforms add extra layers such as
  seccomp filters or gVisor. Good thing to mention in interviews.
- Never run a fork bomb test without `--pids-limit`.


# Phase 3: A real judge (many languages, verdicts, test cases)

## The goal
Phases 1 and 2 could run one program once. Phase 3 makes it behave
like a real judge: support several languages, compile when needed,
run many test cases, and return a proper verdict.

## New files and what each one does
| File | Job |
|---|---|
| `languages.ts` | Says how to compile and run each language (Python, JS, C++). Adding a language = adding one block. |
| `verdict.ts` | Looks at a run result and decides the verdict. |
| `judge.ts` | The main flow: write code, compile, run test cases, clean up. |
| `testJudge.ts` | My experiment script, not part of the real system. |
| `dockerRunner.ts` (upgraded) | Now also detects memory kills and can mount a writable folder for compiling. |

## How a submission flows through judge.ts
1. Make a temp folder with a unique name and save the code in it.
2. If the language needs compiling (C++), compile it in a container.
   If compiling fails, the verdict is **Compile Error**.
3. Run each test case in its own fresh container. Stop at the first
   one that fails.
4. Always delete the temp folder at the end (even if something
   failed).

## Why compile and run are separate steps
Python and JS run directly. C++ must be compiled first. If I mixed
the two, I couldn't tell a compile error from a runtime error. The
compile step needs a writable folder (to create the program file);
the run step uses a read-only folder (safer).

## Why every test case gets a new container
One test can't affect the next one (no leftover files or memory).
Downside: container startup is slow (about 1 second each). I will
fix this later with a pool of warm containers and measure the
improvement.

## The 6 verdicts
| Verdict | When |
|---|---|
| Compile Error | the compile step failed |
| Time Limit Exceeded | my timer fired |
| Memory Limit Exceeded | the container was killed for memory (flag or exit code 137) |
| Runtime Error | exit code is not 0 for another reason |
| Wrong Answer | exit code 0 but output doesn't match |
| Accepted | exit code 0 and output matches |

## Why the order of checks matters
A memory kill also has a non-zero exit code (137). If I checked the
exit code first, every memory kill would show as Runtime Error. So
the order is: timeout, then memory, then exit code, then compare
output.

## Comparing output
I ignore spaces at the end of lines and blank lines at the end, so
`42` and `42\n` count as the same answer.

## Why I stopped using --rm
`--rm` deletes the container the moment it ends, so I can't ask
Docker why it died. Now I inspect it first, then delete it myself
with `docker rm -f` (which also kills it if it is still running).

## Known limitations (be honest in interviews)
- Time includes container startup, so it is not the program's pure
  run time.
- I only check whether the memory limit was exceeded, not how much
  memory was used.
- Exit code 137 means "killed", which I treat as memory because my
  timer is the only other killer and it is checked first.
- Docker shares the host's kernel, so it is not a perfect sandbox.


# Phase 4: API + queue

## The goal
Until now `judge()` only ran from my own script. A real judge must
accept code over HTTP and handle many users at once. Judging takes
seconds, and starting 100 containers at the same time would crash
the machine. So I split the system into an API, a queue and a worker.

## The restaurant picture
- **API (Express)** = the waiter. Takes the order, gives me a ticket
  number, returns instantly.
- **Queue (Redis + BullMQ)** = the order rail. Tickets wait here.
- **Worker** = the cook. Takes tickets one by one and runs `judge()`.
  With 2 cooks, only 2 containers run at once however many orders
  arrive.

```
LeetCode backend -> POST /submissions -> queue -> worker -> judge()
                 <- token (instantly)
                 -> GET /submissions/:token -> queued / running / result
```

## New files
| File | Job |
|---|---|
| `config.ts` | Redis connection, queue name, prefix, safety limits |
| `queue/queue.ts` | Creates the queue and its default job options |
| `queue/worker.ts` | Picks jobs and runs `judge()`, cleans up leftovers |
| `server.ts` | The API: POST to submit, GET to check the result |

## Key ideas
- **Token**: the job id. The caller gets it instantly and asks for
  the result later (polling).
- **Job states**: queued -> running -> completed or failed.
- **Concurrency**: `workerConcurrency = 2` means at most 2 jobs run
  at the same time. The rest wait. This protects the machine and is
  called **backpressure**.
- **API and worker are separate processes**, so later I can add more
  workers without touching the API.
- **`attempts: 1`**: if a worker crashes, the job fails instead of
  running untrusted code a second time.
- **Results are kept for 1 hour** (`removeOnComplete`), then Redis
  deletes them so it doesn't fill up.
- **Prefix `mini-judge:`**: my keys stay separate from the LeetCode
  clone's keys in the shared Redis. The queue and worker must use
  the same prefix, or the worker never sees the jobs.
- **BullMQ needs `maxRetriesPerRequest: null`** on its Redis
  connection, and Redis must not delete keys on its own
  (`maxmemory-policy noeviction`).

## Input checks in server.ts
Anyone who can reach the API can send anything, so I check:
- language must be one I support (I use `hasOwnProperty` so a name
  like `constructor` can't slip through)
- code must be a string under 64 KB
- 1 to 50 test cases, each with a string `input` and `expected`
- time and memory limits are clamped, so a caller can't ask for a
  1-hour limit or 100 GB of memory
Bad input gets a `400` before anything is queued.

## Cleanup safeguards (worker.ts)
Problem: if the worker stops while a job is running, its container
keeps running (an infinite loop burns CPU forever). I found 10
leftover containers, some 2 hours old.
1. **Startup sweep**: when the worker starts, it removes every
   `judge-` container.
2. **Graceful shutdown**: on Ctrl+C the worker stops taking new jobs
   and waits for the running ones.
Two layers, because the second one is not fully reliable on Windows.

## What I tested
| Test | What I saw |
|---|---|
| One submission | token instantly, then Accepted |
| 6 infinite-loop submissions at once | (write: max 2 containers at the same time, finished in pairs about 3 s apart) |
| Bad input (`ruby`, empty test cases) | (write what I saw: 400) |
| After the queue emptied | no leftover containers |
| Fake orphan container + worker restart | (write: "removed 1 leftover container(s)") |

## Known limitations (be honest in interviews)
- The startup sweep removes ALL `judge-` containers, so it is only
  safe with one worker process. With several workers I would tag
  containers with a worker id.
- A job interrupted by shutdown reports a verdict instead of being
  re-queued. A better design marks it interrupted and re-queues it.
- Clients must poll for results. A later improvement is a WebSocket
  or a callback URL.
- No authentication yet. Before connecting the LeetCode backend I
  would add an API key.
- Each test case still starts a new container, so it is slow.


# Phase 6: Protecting the API

## The goal
Phases 1 to 4 made the judge work, but anyone who could reach the
API could send unlimited jobs. Every job starts a Docker container,
so one abusive user could block everyone else. Phase 6 adds three
guards at the door.

## The three guards
1. **API key**: only my LeetCode backend may call the judge.
2. **Rate limiter**: each user may only submit 10 times per minute.
3. **Queue cap**: if 100 jobs are already waiting, reject new ones.

Order of checks for a request:
```
API key? no -> 401
rate limit? over -> 429
input valid? no -> 400
queue has room? no -> 503
else add to queue -> 201 + token
```

## Guard 1: API key (middleware/auth.ts)
- The caller sends `x-api-key`. The secret is in `.env` as
  `JUDGE_API_KEY`, never in code or GitHub.
- Wrong or missing key: **401 Unauthorized**.
- It runs BEFORE `express.json()`, so bad callers are rejected
  before I even read their body.
- I compare with `timingSafeEqual`. A normal `===` can be a tiny bit
  faster when the first characters are wrong, which an attacker
  could measure to guess the key.

## Guard 2: Rate limiter (middleware/rateLimiter.ts)

### Who is a "user"?
The judge is called by my backend, so its IP address is always the
same. Limiting by IP would treat everyone as one person. So my
backend sends `x-user-id` and the judge counts per id. This is safe
because the API key proves the call comes from my backend.

### Fixed window counter
1. Key in Redis: `mini-judge:rl:submit:<userId>`.
2. Every request adds 1 to the counter (`INCR`).
3. On the first request of a window, set the key to expire in 60
   seconds (`PEXPIRE`).
4. If count > 10, answer **429 Too Many Requests**.
5. After 60 seconds Redis deletes the key and the user starts fresh.

### Why a Lua script
"add 1", "set expiry" and "read time left" must happen as ONE
unbreakable step (atomic). If two requests arrive at the same moment
and each did "read count, then write count+1" separately, both could
read 9 and write 10, so the limit would leak. A Lua script runs
inside Redis in one go. Doing INCR and PEXPIRE together also means a
crash can't leave a counter that never expires.

### Response headers
| Header | Meaning |
|---|---|
| `X-RateLimit-Limit` | the maximum (10) |
| `X-RateLimit-Remaining` | requests left in this window |
| `X-RateLimit-Reset` | seconds until the window resets |
| `Retry-After` | (only on 429) how long to wait |

### Two limits
- Submitting: 10 per minute per user.
- Checking results (polling): 120 per minute per user, because
  polling happens far more often.

### Fail closed
If Redis is unreachable I can't count, so I return **503** and
refuse the request. For a code runner this is the safe choice, and
the queue needs Redis anyway.

## Guard 3: Queue cap
Before adding a job I check `getWaitingCount()`. If 100 or more jobs
are waiting I return **503** with `Retry-After`. The per-user limit
can't protect against many different users at once, so this
protects the whole system.

## Two layers of limiting
My LeetCode clone has its own limiter to protect itself from users.
The judge has its own to protect itself even if the clone has a bug.
Defense in depth.

## What I tested
| Test | What I saw |
|---|---|
| Call without key | 401 invalid api key |
| 12 requests as user1 | (write: ten 400 then 429 429) |
| Request as user2 | (write: 400 with Remaining 9, so separate counter) |
| Wait 60 seconds, retry | (write: allowed again) |
| `redis-cli monitor` | (write: saw eval, INCR, PTTL, one atomic script) |
| Queue cap | (write what I saw if I tested it) |

Note: the 400s come from sending an empty body on purpose. They
still count toward the limit, so I could test the limiter without
starting any containers.

## Known limitations (be honest in interviews)
- Fixed windows allow bursts at the edge: 10 requests at 0:59 and 10
  more at 1:01 is 20 in two seconds. Sliding window or **token
  bucket** fixes this. A token bucket is my next improvement.
- No limit yet on how many jobs one user can have waiting at once.
- If Redis is down, every request is refused (fail closed).
- The limiter trusts `x-user-id`, which is only safe because the API
  key is checked first.

## Algorithms people talk about
| Algorithm | Idea | Weakness |
|---|---|---|
| Fixed window | counter that resets every N seconds | bursts at the edges |
| Sliding window log | store every request time | uses more memory |
| Sliding window counter | blend current and previous window | approximate |
| Token bucket | tokens refill steadily, each request spends one | slightly more complex |
| Leaky bucket | requests drain at a constant rate | no bursts allowed |