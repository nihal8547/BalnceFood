import { defineConfig } from "vitest/config";

const db = process.env.TEST_DATABASE_URL ?? "postgres://daraj:daraj@localhost:5432/daraj_test";
export default defineConfig({
  test: {
    globalSetup: "./test/setup.ts",
    fileParallelism: false,
    testTimeout: 20_000,
    env: { NODE_ENV: "test", DATABASE_URL: db, REDIS_URL: process.env.TEST_REDIS_URL ?? "redis://localhost:6379/9", ALLOW_TEST_PAYMENTS: "true", RATE_IP: "100000", RATE_USER: "60", FCM_URL: "http://127.0.0.1:4981", GOOGLE_TOKEN_URL: "http://127.0.0.1:4981/token", APNS_URL: "http://127.0.0.1:4982", UPLOAD_DIR: "/tmp/daraj-test-uploads" },
  },
});
