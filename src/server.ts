import express from "express";
import { submissionQueue } from "./queue/queue.js";
import { languages } from "./runner/languages.js";
import { limits } from "./config.js";
import { apiKeyAuth } from "./middleware/auth.js";
import { rateLimiter } from "./middleware/rateLimiter.js";

const app=express();
app.use(apiKeyAuth);
app.use(express.json({limit:"1mb"}));

app.use(express.json({limit:"1mb"}));
const has=(o:object,k:string)=>Object.prototype.hasOwnProperty.call(o,k);

app.post("/submissions",rateLimiter({name:"submit",max:10,windowMs:60_000}),async (req,res)=>{

    const waiting=await submissionQueue.getWaitingCount();
    if(waiting>=limits.maxQueueLength)
    {
        res.setHeader("Retry-After","10");
        return res.status(503).json({
            error:"queue is full try again shortly"
        });
    }

    const {language,code,testCases,timeLimitMs,memoryMb,mode}=req.body??{};

    if(typeof language!=="string"||!has(languages,language))
    {
        return res.status(400).json({
    error:"unsupported language"
        });
    }
    if(typeof code!=="string"||Buffer.byteLength(code)>limits.maxCodeBytes){
        return res.status(400).json({
            error:"code is missing or too large"
        });
    }

    if(!Array.isArray(testCases)||testCases.length===0||testCases.length>limits.maxTestCases||!testCases.every((t)=>typeof t?.input==="string"&& typeof t?.expected==="string"))
    {
        return res.status(400).json({
            error:"invalid testcases"
        });
    }

    const job= await submissionQueue.add("judge",{
        language,
        code,
        testCases,
        mode:mode==="run"?"run":"submit",
        timeLimitMs:Math.min(Number(timeLimitMs)||3000,limits.maxTimeLimitMs),
        memoryMb:Math.min(Number(memoryMb)||128,limits.maxMemoryMb)
    });
    res.status(201).json({
        token:job.id
    });
})

app.get("/submissions/:token",rateLimiter({ name: "read", max: 120, windowMs: 60_000 }),async (req,res)=>{

    const token =req.params.token;
    if(typeof token!=="string")
    {
        return res.status(400).json({
            error:"invalid token"
        });
    }

    const job= await submissionQueue.getJob(token);
    if(!job)
    {
        return res.status(404).json({
            error:"not found"
        });
    }

    const state= await job.getState();
    if(state==="completed")
    {
        return res.json({
            status:"completed",result:job.returnvalue
        });
    }
    if(state==="failed")
    {
        return res.json({
            status:"failed",result:job.returnvalue
        });
    }
    res.json({status:state==="active"?"running":"queued"});
});

app.listen(3000,()=>console.log("api on http://localhost:3000"));