import {spawn} from "child_process";
import { randomUUID } from "crypto";
import path from "path";
import {run,type RunResult} from "./runner.js";

export interface DockerResult extends RunResult{
    oomKilled:boolean; //ture if docker killed it for exceeding the memory
}
export async function runInDocker(opts:{
    image:string;
    cmd:string[];
    codeDir:string;
    input:string;
    timeoutMs:number;
    memoryMb?:number;
    cpus?:number;
    writableMount?:boolean; //true only for thr compiler step
}):Promise<RunResult>{
    const name="judge-"+randomUUID();
    const mem=`${opts.memoryMb??128}m`;
    const mode=opts.writableMount?"rw":"ro";

    const args=[
        "run","--rm","-i","--name",name,
        "--network","none","--memory", mem, "--memory-swap", mem,
"--cpus", String(opts.cpus ?? 0.5),
    "--pids-limit", "64",
    "--read-only", "--tmpfs", "/tmp:size=16m",
    "--user", "65534:65534",
    "-v", `${path.resolve(opts.codeDir)}:/code:${mode}`,
    opts.image,
    ...opts.cmd
    ];

    const result= await run("docker",args,opts.input,opts.timeoutMs);

    //ask docker why it ended only if didnt timedout
    let oomKilled=false;
    if(!result.timedOut)
    {
        const info=await run("docker",["inspect","-f","{{.State.OOMKilled}}",name],"",5000);
        oomKilled=info.stdout.trim()==="true";
    }

    //always delete the container (also kills if its still running)
    const rm = await run("docker", ["rm", "-f", name], "", 10000);
if (rm.exitCode !== 0) {
  console.log("CLEANUP FAILED:", name, rm.stderr);
}
    return {...result,oomKilled};
}