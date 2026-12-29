import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Redis } from "ioredis";
import pg from "pg";

/** Starts from an empty test database every time. Refuses to run on anything not named as a test database. */
export default async function setup() {
  const url = process.env.TEST_DATABASE_URL ?? "postgres://daraj:daraj@localhost:5432/daraj_test";
  if (!new URL(url).pathname.endsWith("_test")) throw new Error("TEST_DATABASE_URL must end in _test");
  const pool = new pg.Pool({ connectionString: url });
  await pool.query("drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;");
  await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
  await pool.end();
  const redis = new Redis(process.env.TEST_REDIS_URL ?? "redis://localhost:6379/9");
  await redis.flushdb();
  redis.disconnect();
}
