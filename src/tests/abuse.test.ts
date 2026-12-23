import { describe, it, expect, afterEach } from "vitest";
import { judge } from "../runner/judge.js";
import { run } from "../runner/runner.js";

const oneTest = [{ input: "", expected: "" }];

async function leftoverContainers() {
  const r = await run("docker", ["ps", "-aq", "--filter", "name=judge-"], "", 10000);
  return r.stdout.split(/\s+/).filter(Boolean).length;
}

async function attack(code: string) {
  return judge({ language: "python", code, testCases: oneTest, timeLimitMs: 3000 });
}

describe("abuse tests", () => {
  // after every attack, no container may be left behind
  afterEach(async () => {
    expect(await leftoverContainers()).toBe(0);
  });

  it("memory bomb gives Memory Limit Exceeded", async () => {
    const r = await attack("a = []\nwhile True:\n    a.append('x' * 1000000)");
    expect(r.verdict).toBe("Memory Limit Exceeded");
  }, 60000);

  it("fork bomb is contained", async () => {
    const r = await attack("import os\nwhile True:\n    os.fork()");
    expect(["Runtime Error", "Time Limit Exceeded"]).toContain(r.verdict);
  }, 60000);

  it("network access fails", async () => {
    const r = await attack(
      "import urllib.request\nurllib.request.urlopen('http://example.com', timeout=2)"
    );
    expect(r.verdict).toBe("Runtime Error");
  }, 60000);

  it("writing a file fails", async () => {
    const r = await attack("open('/code/x.txt', 'w').write('hi')");
    expect(r.verdict).toBe("Runtime Error");
  }, 60000);

  it("endless output does not crash the worker", async () => {
    const r = await attack("while True:\n    print('x' * 1000)");
    expect(r.verdict).toBe("Time Limit Exceeded");
  }, 60000);
});