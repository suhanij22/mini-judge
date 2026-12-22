import type {Request,Response,NextFunction} from "express";
import { timingSafeEqual } from "crypto";

export function apiKeyAuth(req:Request,res:Response,next:NextFunction)
{
    const expected= process.env.JUDGE_API_KEY;
    if(!expected)
    {
        return res.status(500).json({
            error:"server misconfigured"
        });
    }

    const given=Buffer.from(String(req.header("x-api-key")??""));
    const want=Buffer.from(expected);

    //timingSafeEqual avoids leaking the key through response timing
    if(given.length!==want.length||!timingSafeEqual(given,want))
    {
        return res.status(401).json({
            error:"invalid api key"
        });
    }
    next();
}
