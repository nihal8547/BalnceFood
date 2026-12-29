import { pool } from "./db";
import { sendOtp } from "./lib/otpProvider";
import { closeQueues, startWorkers } from "./lib/queue";
import { redis } from "./lib/redis";
import { startPush } from "./services/push";
import { tick } from "./services/clock";

// Background jobs on their own, for when the API runs on several servers.
const stop = await startWorkers({ otp: (j) => sendOtp(j.phone, j.otp, j.lang), tick });
const stopPush = startPush();
console.log("Worker is running.");
for (const sig of ["SIGINT", "SIGTERM"] as const)
  process.on(sig, async () => {
    await stopPush();
    await stop();
    await closeQueues();
    await pool.end();
    redis.disconnect();
    process.exit(0);
  });
