import { createRedis } from "./config.js";

createRedis()
  .ping()
  .then((r) => { console.log(r); process.exit(0); })
  .catch((e) => { console.error(e.message); process.exit(1); });