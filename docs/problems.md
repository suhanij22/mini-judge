## Problems I faced
phase 1:
- `mkdir -p` doesn't work in PowerShell (it's a Linux command). On
  Windows, create one folder per `mkdir` command.
- I started the project inside `C:\WINDOWS\system32`, a protected
  system folder. I moved it to my user folder.

phase 3:
## Problems I faced and how I fixed them
- **`'21/n'` error:** I typed `/n` instead of `\n` in the test
  input, so the program got the text "21/n". Lesson: read the real
  error text first.
- **`-02` compile error:** I typed the number zero instead of the
  letter O in `-O2`.
- **Node image missing:** Docker started downloading it during the
  test and used up the time limit. Fix: download images beforehand
  with `docker pull`. Real judges do the same.
- **Memory bomb showed Runtime Error:** Docker's "OOMKilled" flag is
  unreliable on Docker Desktop with WSL2. The exit code 137 is the
  reliable signal, so I check both. (write what I saw)
- **C++ "Read-only file system":** (write the real cause and fix
  once found. A misspelled option name is ignored silently by tsx,
  so I now run `tsc --noEmit` to catch typos.)

phase 4:
## Problems I faced
- **Status stayed "queued":** (write the real cause I found, for
  example a missing prefix, a worker not running, or an old process).
- **TypeScript error "not constructable" on ioredis:** wrong import
  style. Fix: `import { Redis } from "ioredis"`.
- **10 leftover containers:** the worker had been stopped while jobs
  were running. Fix: startup sweep and graceful shutdown.
- **Many node processes for one worker:** `npx` starts a chain
  (npx -> tsx -> node), so one program shows up as 3 processes.
- **Windows Ctrl+C:** it reaches the child `docker` processes too,
  so a job in flight showed Runtime Error during shutdown. The
  sweep covers any leftover container.
- **Redis Cloud free plan** has small limits and BullMQ polls
  constantly, so I use a local Docker Redis for development.


phase 6:

## Problems I faced
- **Key name typo:** the code used `r1` (digit one) but I searched
  for `rl` (letter L). The limiter worked but `--scan` and `ttl`
  found nothing, so it looked broken. `redis-cli monitor` showed
  the real key name. Lesson: watch what actually happens instead of
  guessing.
- **Counter "missing" after a minute:** it had simply expired. That
  is the limiter working.
- **I pasted my API key in chat:** I treated it as exposed and
  replaced it. Secrets stay in `.env` only.
