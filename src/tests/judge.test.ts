import "dotenv/config";
import request from "supertest";
import { test, expect } from "vitest";

process.env.SUBMIT_LIMIT = "1000";
process.env.READ_LIMIT = "10000";
const { default: app } = await import("../app.js");

const key = process.env.JUDGE_API_KEY!;
const headers = { "x-api-key": key, "x-user-id": "test-user" };

function submit(code: string, language = "cpp") {
  return request(app).post("/submissions").set(headers)
    .send({ language, code, testCases: [{ input: "2 3", expected: "5" }] });
}

async function judge(code: string) {
  const sent = await submit(code);
  if (sent.status !== 201) {
    throw new Error("Submit failed: " + JSON.stringify(sent.body));
  }
  const url = `/submissions/${sent.body.token}`;

  let last;
  for (let i = 0; i < 60; i++) {
    last = (await request(app).get(url).set(headers)).body;
    if (["completed", "failed"].includes(last.status)) {
      console.log(last);
      return last.result;
    }
    await new Promise(r => setTimeout(r, 500));
  }
  throw new Error("Stuck: " + JSON.stringify(last));
}

test("rejects unknown language", async () => {
  const res = await submit("x", "abc");
  expect(res.status).toBe(400);
  expect(res.body.error).toBe("unsupported language");
});

test("accepts correct code", async () => {
  const code = `#include <iostream>
int main(){ int a,b; std::cin>>a>>b; std::cout<<a+b; }`;
  const result = await judge(code);
  expect(result.verdict).toBe("Accepted");
}, 40000);

test("stops an infinite loop", async () => {
  const result = await judge("int main(){ while(true){} }");
  expect(result.verdict).toBe("Time Limit Exceeded");
}, 40000);

test("catches wrong answer", async () => {
  const result = await judge("int main(){ return 0; }");
  expect(result.verdict).toBe("Wrong Answer");
}, 40000);

test("catches compile error", async () => {
  const result = await judge("int main( {");
  expect(result.verdict).toBe("Compile Error");
}, 40000);