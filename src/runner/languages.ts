
export interface Language{
    image:string;
    sourceFile:string;
    compile?:string[]; //optional compile command runs inside the container
    run:string[]; //command that runs the program
}
    export const languages:Record<string,Language>={
        python:{
            image:"python:3.12-slim",
            sourceFile:"main.py",
            run:["python","/code/main.py"]
        },
        javascript:{
            image:"node:20-slim",
            sourceFile:"main.js",
            run:["node","/code/main.js"]
        },
        cpp:{
            image:"gcc:13",
            sourceFile:"main.cpp",
            compile:["g++","-O2","-std=c++17","/code/main.cpp","-o","/code/main"],
            run:["/code/main"]
        },
  };