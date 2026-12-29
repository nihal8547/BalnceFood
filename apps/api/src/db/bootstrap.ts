import { randomBytes } from "node:crypto";
import { count } from "drizzle-orm";
import { config } from "../config";
import { hashPassword } from "../services/auth";
import { db, t } from "./index";

/** Makes the first super admin if there is no admin yet. */
export async function ensureSuperAdmin() {
  const [n] = await db.select({ n: count() }).from(t.admins);
  if (n!.n) return;
  const given = config.SUPER_ADMIN_PASSWORD;
  const password = given || randomBytes(9).toString("base64url");
  const done = await db.insert(t.admins).values({ email: config.SUPER_ADMIN_EMAIL.toLowerCase(), name: "Super admin", role: "super_admin", passwordHash: await hashPassword(password), mustChangePassword: true }).onConflictDoNothing().returning();
  if (done.length) console.log(`Super admin created: ${config.SUPER_ADMIN_EMAIL}${given ? "" : `  password: ${password}  (shown once, change it after signing in)`}`);
}
