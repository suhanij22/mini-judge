import { writeFileSync } from "fs";
import {runInDocker} from "./dockerRunner.js";

async function main(){
    writeFileSync("tmp/a.py","while True:pass ");
    const r= await runInDocker({
        image:"python:3.12-slim",
        cmd:["python","/code/a.py"],
        codeDir:"tmp",
        input:"21\n",
        timeoutMs:5000
    });
    console.log(r);
}

main();
