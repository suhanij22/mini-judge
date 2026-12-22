import {judge} from "./judge.js";

const doubleTests=[
    {input:"21\n",expected:"42"},
    {input:"5\n",expected:"10"},
    {input:"0\n",expected:"0"}
];

async function show(name:string,language:string,code:string)
{
    const r= await judge({language,code,testCases:doubleTests,timeLimitMs:5000});
    console.log(`${name}:`,r);
}

async function main(){
    await show("Python OK","python","print(int(input())*2)");
    await show("Python wrong answer","python","print(int(input())*3)");
    await show("Python runtime error","python","print(1/0)");
    await show("Python infinite loop","python","while True:pass");
    await show(
    "Python memory bomb",
    "python",
    "a = []\nwhile True:\n    a.append('x' * 1000000)"
    );
    await show("JS OK", "javascript",
    "const x = parseInt(require('fs').readFileSync(0,'utf8')); console.log(x*2);");
    await show("C++ OK", "cpp",
    "#include <iostream>\nint main(){int x; std::cin>>x; std::cout<<x*2;}");
    await show("C++ compile error", "cpp", "int main(){ this is not c++ }");
}

main();