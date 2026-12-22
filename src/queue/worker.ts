import { Worker} from "bullmq";
import { createRedis,QUEUE_NAME,QUEUE_PREFIX,limits } from "../config.js";
import { judge } from "../runner/judge.js";
import {run} from "../runner/runner.js";

// Remove containers left behind by a crashed or stopped worker.
// (Assumes only ONE worker process; with several workers this would
// also remove containers that another worker is using.)
async function sweepOrphans() {
  const ls = await run("docker", ["ps", "-aq", "--filter", "name=judge-"], "", 10000);
  const ids = ls.stdout.split(/\s+/).filter(Boolean);
  if (ids.length > 0) {
    await run("docker", ["rm", "-f", ...ids], "", 20000);
    console.log(`removed ${ids.length} leftover container(s)`);
  }
}

async function main(){
await sweepOrphans();

const worker= new Worker(
    QUEUE_NAME,
    async (job)=>judge(job.data),  //the return value is saved as the result
    {
        connection:createRedis(),
        prefix:QUEUE_PREFIX, //must match queue.ts
        concurrency:limits.workerConcurrency
    }
);

worker.on("completed",(job)=>{
    console.log(`job ${job.id} done:${job.returnvalue.verdict}`)
});

worker.on("failed",(job,err)=>{
    console.log(`job ${job?.id} failed:${err.message}`)
});

//graceful shutdown:finish running jobs,then exit
const shutdown= async()=>{
    console.log("shutting down, waiting for runnig jobs...");
    await worker.close();
    process.exit(0);
};
process.on("SIGINT",shutdown);
process.on("SIGTERM",shutdown);

console.log("worker started");
}

main();