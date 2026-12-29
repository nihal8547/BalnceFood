import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import multipart from "@fastify/multipart";
import underPressure from "@fastify/under-pressure";
import Fastify, { type FastifyError } from "fastify";
import { config, isProd } from "./config";
import { pool } from "./db";
import { AppError, messageFor, type ErrorCode } from "./lib/errors";
import { placeOf, refuseBlocked, strike, syncBlocks } from "./lib/guard";
import { generalLimit } from "./lib/rateLimit";
import { redis } from "./lib/redis";
import { getSetting } from "./lib/settings";
import { adminRoutes } from "./routes/admin";
import { appRoutes } from "./routes/app";
import { readAccess } from "./services/auth";

export async function buildApp() {
  const app = Fastify({
    logger: config.NODE_ENV === "test" ? false : { level: "info", redact: ["req.headers.authorization", "req.headers.cookie"] },
    disableRequestLogging: isProd,
    trustProxy: config.TRUST_PROXY_HOPS ? (_address, hop) => hop < config.TRUST_PROXY_HOPS : false,
    bodyLimit: 256 * 1024,
    // Slow or idle connections are closed, so nobody can hold them all open.
    requestTimeout: 30_000,
    connectionTimeout: 60_000,
    keepAliveTimeout: 65_000,
    http: { headersTimeout: 15_000, maxHeaderSize: 16 * 1024 },
  });
  app.decorateRequest("lang", "en");
  app.decorateRequest("who", null);

  await app.register(helmet, { crossOriginResourcePolicy: { policy: "cross-origin" } });
  await app.register(cors, { origin: config.CORS_ORIGINS.split(",").map((s) => s.trim()), methods: ["GET", "POST", "PUT", "PATCH", "DELETE"] });
  await app.register(multipart, { limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 2 } });
  // When this server itself is overloaded, say so at once instead of slowing everyone down.
  await app.register(underPressure, {
    maxEventLoopDelay: 1_000, maxEventLoopUtilization: 0.98, retryAfter: 5,
    pressureHandler: () => { throw new AppError(503, "busy", { retryAfter: 5 }); },
  });

  app.addHook("onRequest", async (req, reply) => {
    req.lang = /^ar\b/i.test(req.headers["accept-language"] ?? "") ? "ar" : "en";
    if (req.url === "/health") return;
    const place = placeOf(req.ip);
    refuseBlocked(place);
    req.who = await readAccess(req.headers.authorization, "app");
    if (req.who) await generalLimit(`u:${req.who.id}`, { limit: config.RATE_USER, windowSec: 60 }, reply);
    else {
      try {
        await generalLimit(`ip:${place}`, { limit: config.RATE_IP, windowSec: 60 }, reply);
      } catch (e) {
        strike(place);
        throw e;
      }
    }
    if (!req.url.startsWith("/admin/") && !req.url.startsWith("/config") && (await getSetting("general")).maintenance) throw new AppError(503, "maintenance", { retryAfter: 60 });
  });

  app.setErrorHandler((err: FastifyError | AppError | Error, req, reply) => {
    let status = 500;
    let code: ErrorCode = "server";
    let extra: AppError["extra"] = {};
    const e = err as { statusCode?: number; code?: string; cause?: { code?: string } };
    if (err instanceof AppError) ({ status, code, extra } = err);
    else if (e.code === "FST_REQ_FILE_TOO_LARGE") (status = 413), (code = "file_type");
    else if (/timeout exceeded when trying to connect/.test(`${err.message} ${(err.cause as Error | undefined)?.message}`)) (status = 503), (code = "busy"), (extra = { retryAfter: 3 });
    else if (e.statusCode && e.statusCode < 500) (status = e.statusCode), (code = status === 404 ? "not_found" : "bad_request");
    if (status >= 500 && !(err instanceof AppError)) req.log.error(err);
    if (extra.retryAfter) reply.header("retry-after", extra.retryAfter);
    return reply.status(status).send({ error: code, message: messageFor(code, req.lang), ...extra });
  });
  app.setNotFoundHandler((req, reply) => reply.status(404).send({ error: "not_found", message: messageFor("not_found", req.lang) }));

  // Checked at most once every two seconds, so asking for it over and over reaches nothing behind it.
  let health = { at: 0, result: Promise.resolve([false, false]) };
  app.get("/health", async (_req, reply) => {
    if (Date.now() - health.at > 2_000) health = { at: Date.now(), result: Promise.all([pool.query("select 1").then(() => true, () => false), redis.ping().then(() => true, () => false)]) };
    const [pg, rd] = await health.result;
    return reply.status(pg && rd ? 200 : 503).send({ ok: pg && rd, postgres: pg, redis: rd });
  });
  if (config.NODE_ENV !== "test") {
    const i = setInterval(() => void syncBlocks().catch(() => null), 10_000).unref();
    app.addHook("onClose", async () => clearInterval(i));
  }
  await app.register(appRoutes);
  await app.register(adminRoutes, { prefix: "/admin" });
  return app;
}
