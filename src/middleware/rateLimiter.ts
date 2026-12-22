import type { Request,Response,NextFunction } from "express";
import { createRedis,QUEUE_PREFIX } from "../config.js";

const redis:any=createRedis();

//fixed window counter, done automatically in the redis
//returns [count so far,milliseconds until the window resets]

redis.defineCommand("fixedWindow",{
    numberOfKeys:1,
    lua:`
    local count=redis.call('INCR',KEYS[1])
    if count==1 then 
    redis.call('PEXPIRE',KEYS[1],ARGV[1])
    end
    local ttl=redis.call('PTTL',KEYS[1])
    return {count,ttl}`
});

export function rateLimiter(opts:
    {
    name:string;
    max:number;
    windowMs:number
}){
    return async (req:Request,res:Response,next:NextFunction)=>{
        const user= String(req.header("x-user-id")??"").trim();
        if(!user||user.length>100)
        {
            return res.status(400).json({
                error:"x-user-id header required"
            });
        }

        try{
            const key= `${QUEUE_PREFIX}:rl:${opts.name}:${user}`;
            const [count,ttl]=await redis.fixedWindow(key,opts.windowMs);
            const resetSec=Math.max(1,Math.ceil(ttl/1000));

            res.setHeader("X-RateLimit-Limit",String(opts.max));
            res.setHeader("X-RateLimit-Remaining",String(Math.max(0,opts.max-count)));
            res.setHeader("X-RateLimit-Reset",String(resetSec));

            if(count>opts.max)
            {
                res.setHeader("Retry-After",String(resetSec));
                return res.status(429).json({
                    error:"too many requests",
                    retryAfterSeconds:resetSec
                });
            }
            next();
        }catch(e)
        {
            //if redis is unreachable we cant count so we refuse
            res.status(503).json({
                error:"rate limiter unavailable"
            });
        }
    }
}