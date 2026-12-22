import {writeFileSync} from "fs";
import {run} from "./runner.js";

const PY=process.platform ==="win32"?"py":"python3";

async function main(){
    //for python code
     writeFileSync("tmp/a.py","print(int(input()) * 2)");
     const result =await run(PY,["tmp/a.py"],"21\n",2000);
     console.log(result);

    //for cpp code
    // writeFileSync("tmp/a.cpp", `#include <iostream>
    // int main(){int x; std::cin>>x; std::cout<<x*2;}`);
    // const c = await run("g++", ["tmp/a.cpp", "-o", "tmp/a.out"], "", 10000);
    // console.log(c); // compile step, check stderr for errors
    // const r = await run("./tmp/a.out", [], "21\n", 2000);
    // console.log(r);

    function verdict(r:any,expected:string){
    if(r.timedOut) return "TLE";
    if(r.exitCode!==0) return "Runtime error";
    return r.stdout.trim()===expected.trim()?"accepted":"wrong answer";
}

//after running:
console.log(verdict(result,"42"));
}

main();

