import { Queue } from "bullmq";
import { createRedis,QUEUE_NAME,QUEUE_PREFIX } from "../config.js";

export const submissionQueue=new Queue(QUEUE_NAME,{
    connection:createRedis(),
    prefix:QUEUE_PREFIX,
    defaultJobOptions:{
        attempts:1, //never judge the same code twice
        removeOnComplete:{age:3600}, //keep the results for 1 hour
        removeOnFail:{age:3600}
    },
});