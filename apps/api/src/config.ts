import { randomBytes } from "node:crypto";
import { z } from "zod";

const bool = z.enum(["true", "false", "1", "0"]).transform((v) => v === "true" || v === "1");
const Env = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(4000),
  HOST: z.string().default("0.0.0.0"),
  DATABASE_URL: z.string().default("postgres://daraj:daraj@localhost:5432/daraj"),
  DB_POOL: z.coerce.number().default(20),
  REDIS_URL: z.string().default("redis://localhost:6379"),
  APP_SECRET: z.string().default(""),
  JWT_SECRET: z.string().default(""),
  SUPER_ADMIN_EMAIL: z.string().default("owner@example.com"),
  SUPER_ADMIN_PASSWORD: z.string().default(""),
  CORS_ORIGINS: z.string().default("http://localhost:3000"),
  PUBLIC_URL: z.string().default(""),
  UPLOAD_DIR: z.string().default("./uploads"),
  TRUST_PROXY_HOPS: z.coerce.number().default(0),
  RUN_WORKER: bool.default(true),
  DEMO_MODE: bool.default(false),
  ALLOW_TEST_PAYMENTS: bool.default(false),
  /** Requests a minute. Signed-in people are counted by account, everyone else by address. */
  RATE_USER: z.coerce.number().default(240),
  RATE_IP: z.coerce.number().default(300),
  /** An address that is refused this many times in a minute is shut out for BLOCK_MINUTES. */
  BLOCK_AFTER: z.coerce.number().default(200),
  BLOCK_MINUTES: z.coerce.number().default(15),
  /** The most WhatsApp codes an hour for everyone together, so an attack cannot run up the bill. */
  OTP_PER_HOUR: z.coerce.number().default(1000),
  /** Where push messages go. Only changed by tests. */
  FCM_URL: z.string().default("https://fcm.googleapis.com"),
  GOOGLE_TOKEN_URL: z.string().default("https://oauth2.googleapis.com/token"),
  APNS_URL: z.string().default(""),
});

const env = Env.parse(process.env);
if (env.NODE_ENV === "production") {
  for (const k of ["APP_SECRET", "JWT_SECRET"] as const)
    if (env[k].length < 32) throw new Error(`${k} must be at least 32 characters in production`);
} else {
  // Handy for a first run. Sign-ins and saved API keys stop working after a restart until these are set.
  env.APP_SECRET ||= env.NODE_ENV === "test" ? "t".repeat(64) : randomBytes(32).toString("hex");
  env.JWT_SECRET ||= env.NODE_ENV === "test" ? "j".repeat(64) : randomBytes(32).toString("hex");
}
export const config = env;
export const isProd = env.NODE_ENV === "production";
