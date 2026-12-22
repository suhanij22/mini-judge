import { mkdirSync,writeFileSync,rmSync } from "fs";
import path from "path";
import { randomUUID } from "crypto";
import { runInDocker } from "./dockerRunner.js";
import { languages } from "./languages.js";
import { getVerdict,type Verdict } from "./verdict.js";

export interface TestCase{
    input:string;
    expected:string
}

export interface CaseResult {
  verdict: Verdict;
  stdout: string;
  stderr: string;
  timeMs: number;
}

export interface JudgeResult{
    verdict:Verdict;
    passed:number;
    total:number;
    failedCase?:number; //index of first failing test
    maxTimeMs:number; 
    stderr?:string; //compilee error text or runtime error text
    cases?:CaseResult[]; //only filled in run mode
}

export async function judge(opts:{
    language:string;
    code:string;
    testCases:TestCase[];
    timeLimitMs:number;
    memoryMb?:number;
    mode?:"submit"|"run";

}):Promise<JudgeResult>{
    const lang= languages[opts.language];
    if(!lang) 
        throw new Error("unsupported language:"+opts.language);

    const detailed = opts.mode === "run"; // run = test every case, return details
    const timeLimit= opts.timeLimitMs??3000;
    const dir= path.join("tmp","submissions",randomUUID());
    mkdirSync(dir,{recursive:true});
    writeFileSync(path.join(dir,lang.sourceFile),opts.code);

    try{
        //1. compile step (only for compiled langauges)
        if(lang.compile)
        {
            const c=await runInDocker({
                image:lang.image,
                cmd:lang.compile,
                codeDir:dir,
                input:"",
                timeoutMs:20000,
                memoryMb:512,
                cpus:1,
                writableMount:true,
            });
            if(c.timedOut||c.exitCode!==0)
            {
                return{
                    verdict:"Compile Error",
                    passed:0,
                    total:opts.testCases.length,
                    maxTimeMs:0,
                    stderr:c.stderr
                };
            }
        }

        //2. run each test case,stop at the first failure 
        let maxTimeMs=0;
        let passed=0;
        let firstFail: { verdict: Verdict; index: number; stderr: string } | null = null;
        const cases: CaseResult[] = [];

        for(let i=0;i<opts.testCases.length;i++)
        {
            const tc= opts.testCases[i]!;
            const r=await runInDocker({
                image:lang.image,
                cmd:lang.run,
                codeDir:dir,
                input:tc.input,
                timeoutMs:timeLimit,
                memoryMb:opts.memoryMb??128
            });
            maxTimeMs=Math.max(maxTimeMs,r.timeMs);

            const verdict= getVerdict(r,tc.expected);
            if (verdict === "Accepted") passed++;

            if (detailed) {
                cases.push({
                verdict,
                stdout: r.stdout.slice(0, 10000),
                stderr: r.stderr.slice(0, 5000),
                timeMs: r.timeMs,
                });
            }
            if (verdict !== "Accepted") {
        if (!detailed) {
          // submit mode: stop at the first failure, like before
          return {
            verdict,
            passed: i,
            total: opts.testCases.length,
            failedCase: i,
            maxTimeMs,
            stderr: r.stderr.slice(0, 5000),
          };
        }
        if (!firstFail) firstFail = { verdict, index: i, stderr: r.stderr.slice(0, 5000) };
      }
    }

    if (firstFail) {
      return {
        verdict: firstFail.verdict,
        passed,
        total: opts.testCases.length,
        failedCase: firstFail.index,
        maxTimeMs,
        stderr: firstFail.stderr,
        cases,
      };
    }

    return {
      verdict: "Accepted",
      passed: opts.testCases.length,
      total: opts.testCases.length,
      maxTimeMs,
     ...(detailed && { cases }),
    };
  }
    finally{
        //3. always clean the temp folder
        rmSync(dir,{recursive:true,force:true});
    }
}