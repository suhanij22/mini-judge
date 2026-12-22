import {spawn} from "child_process";

export interface RunResult{
    stdout:string;
    stderr:string;
    exitCode:number|null;
    timedOut:boolean;
    timeMs:number;
    oomKilled:boolean;
}

export function run(
    command:string,
    args:string[],
    input:string,
    timeoutMs:number
):Promise<RunResult>{
    return new Promise((resolve)=>{
        const start=Date.now();
        const child=spawn(command,args); //spawn starts the program 

        let stdout="";
        let stderr="";
        let timedOut=false;

        const MAX_OUTPUT = 1024 * 1024; // keep at most 1 MB per stream

        //collect the output as it arrives
        child.stdout.on("data", (d) => { if (stdout.length < MAX_OUTPUT) stdout += d; });
        child.stderr.on("data", (d) => { if (stderr.length < MAX_OUTPUT) stderr += d; });

        //kill the process if it runs too long
        const timer= setTimeout(()=>{
            timedOut=true;
            child.kill("SIGKILL");//time limit 
        },timeoutMs);

        //when the process ends,return everything we collected
        child.on("close",(code)=>{
            clearTimeout(timer);
            resolve({
                stdout,
                stderr,
                exitCode:code,
                timedOut,
                timeMs:Date.now()-start,
                oomKilled:false
            });
        });

        //send the input, then close the stdin so the program knows input is over
        child.stdin.write(input);
        child.stdin.end(); //imp as without it program waits for input and hang forever
    });
}