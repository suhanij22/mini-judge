import {type DockerResult } from "./dockerRunner.js";

export type Verdict= | "Accepted"|"Wrong Answer"|"Time Limit Exceeded"|"Memory Limit Exceeded"|"Runtime Error"|"Compile Error"

//ignore trailing spaces and blank lines at the end
const normalize= (s:string)=>s.replace(/\r\n/g,"\n").split("\n").map((l)=>l.trimEnd()).join("\n").trim();

export function getVerdict(r:DockerResult,expected:string):Verdict{
    if(r.timedOut) return "Time Limit Exceeded";
    if(r.oomKilled||r.exitCode===137) return "Memory Limit Exceeded"; //must come before the exit code check
    if(r.exitCode!==0) return "Runtime Error"; 

    return normalize(r.stdout)===normalize(expected)?"Accepted":"Wrong Answer";
}