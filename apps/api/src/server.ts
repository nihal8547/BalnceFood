import { buildApp } from "./app";
import { config } from "./config";
import { pool } from "./db";
import { ensureSuperAdmin } from "./db/bootstrap";
import { sendOtp } from "./lib/otpProvider";
import { closeQueues, startWorkers } from "./lib/queue";
import { redis } from "./lib/redis";
import { startPush } from "./services/push";
import { tick } from "./services/clock";

await ensureSuperAdmin();
const app = await buildApp();
const stopWorkers = config.RUN_WORKER ? await startWorkers({ otp: (j) => sendOtp(j.phone, j.otp, j.lang), tick }) : null;
const stopPush = config.RUN_WORKER ? startPush() : null;
await app.listen({ port: config.PORT, host: config.HOST });

let closing = false;
for (const sig of ["SIGINT", "SIGTERM"] as const)
  process.on(sig, async () => {
    if (closing) return;
    closing = true;
    await app.close();
    await stopPush?.();
    await stopWorkers?.();
    await closeQueues();
    await pool.end();
    redis.disconnect();
    process.exit(0);
  });
