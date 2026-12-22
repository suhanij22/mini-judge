import "dotenv/config";
import { Redis } from "ioredis";

export const QUEUE_NAME = "submissions";
export const QUEUE_PREFIX = "mini-judge";

export const createRedis = () =>
  new Redis({
    host: process.env.REDIS_HOST ?? "localhost",
    port: Number(process.env.REDIS_PORT ?? 6379),
    username: process.env.REDIS_USER,
    password: process.env.REDIS_PW,
    maxRetriesPerRequest: null, // required by BullMQ
  });

export const limits = {
  maxCodeBytes: 64 * 1024,
  maxTestCases: 50,
  maxTimeLimitMs: 10000,
  maxMemoryMb: 512,
  workerConcurrency: 2, // how many containers run at the same time
  maxQueueLength:100, //reject new jobs if this many are already waiting
};