import http from "k6/http";
import { sleep, check } from "k6";
import { Trend } from "k6/metrics";

const verdictTime = new Trend("verdict_time", true);
export const options = {
  vus: 10, iterations: 100,
  summaryTrendStats: ["med", "p(99)", "max"],
};

const BASE = "http://localhost:3000/submissions";
const headers = {
  "Content-Type": "application/json",
  "x-api-key": __ENV.KEY,
  "x-user-id": "load-user",
};
const body = JSON.stringify({
  language: "cpp",
  code: "#include <iostream>\nint main(){ int a,b; std::cin>>a>>b; std::cout<<a+b; }",
  testCases: [{ input: "2 3", expected: "5" }],
});

export default function () {
  const start = Date.now();
  const sent = http.post(BASE, body, { headers });
  if (!check(sent, { submitted: r => r.status === 201 })) return;

  const url = `${BASE}/${sent.json("token")}`;
  let res;
  do {
    sleep(0.2);
    res = http.get(url, { headers }).json();
  } while (["queued", "running"].includes(res.status) && Date.now() - start < 60000);

  verdictTime.add(Date.now() - start);
  if (res.result?.verdict !== "Accepted") console.log(JSON.stringify(res));
  check(res, { accepted: r => r.result?.verdict === "Accepted" });
}