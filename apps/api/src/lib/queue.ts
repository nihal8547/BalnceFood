import type { Lang } from "@daraj/shared";
import { Queue, QueueEvents, Worker } from "bullmq";
import { queueConnection } from "./redis";

export type OtpJob = { phone: string; otp: string; lang: Lang };
export type OtpResult = { ok: boolean; detail: string; ms: number };

/**
 * Two queues. `otp` smooths out bursts of sign-ins so the WhatsApp provider is not flooded.
 * `clock` runs the timed work once, however many servers there are.
 */
let open: { connection: ReturnType<typeof queueConnection>; otp: Queue<OtpJob, OtpResult>; clock: Queue; events: QueueEvents } | null = null;
/** Opened on first use, so scripts that never queue anything can simply end. */
function queues() {
  if (!open) {
    const connection = queueConnection();
    open = {
      connection,
      otp: new Queue("otp", { connection, defaultJobOptions: { removeOnComplete: true, removeOnFail: true, attempts: 1 } }),
      clock: new Queue("clock", { connection, defaultJobOptions: { removeOnComplete: true, removeOnFail: 20 } }),
      events: new QueueEvents("otp", { connection: queueConnection() }),
    };
  }
  return open;
}

export async function sendOtpQueued(job: OtpJob): Promise<OtpResult> {
  const { otp, events } = queues();
  await events.waitUntilReady();
  const j = await otp.add("send", job);
  return j.waitUntilFinished(events, 15_000);
}

export async function startWorkers(run: { otp: (j: OtpJob) => Promise<OtpResult>; tick: () => Promise<void> }) {
  const otp = new Worker<OtpJob, OtpResult>("otp", (j) => run.otp(j.data), { connection: queueConnection(), concurrency: 10, limiter: { max: 20, duration: 1_000 } });
  const clock = new Worker("clock", () => run.tick(), { connection: queueConnection(), concurrency: 1 });
  for (const w of [otp, clock]) w.on("error", (e) => console.error("worker", e.message));
  clock.on("failed", (_j, e) => console.error("clock job failed", e));
  await queues().clock.upsertJobScheduler("tick", { every: 15_000 }, { name: "tick" });
  return async () => {
    await Promise.all([otp.close(), clock.close()]);
  };
}
export async function closeQueues() {
  if (!open) return;
  await Promise.all([open.otp.close(), open.clock.close(), open.events.close()]);
  open.connection.disconnect();
  open = null;
}
