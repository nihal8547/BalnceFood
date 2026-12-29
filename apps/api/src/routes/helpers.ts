import type { Lang, Permission } from "@daraj/shared";
import { eq } from "drizzle-orm";
import type { FastifyRequest } from "fastify";
import { z } from "zod";
import { db, t } from "../db";
import { fail } from "../lib/errors";
import { readAccess } from "../services/auth";
import type { AdminRow } from "../services/admin";
import type { UserRow } from "../services/offers";

declare module "fastify" {
  interface FastifyRequest {
    lang: Lang;
    who: { id: string; sid: string } | null;
  }
}
export const parse = <T extends z.ZodType>(schema: T, data: unknown): z.output<T> => {
  const r = schema.safeParse(data ?? {});
  return r.success ? r.data : fail(400, "bad_request", { details: r.error.issues.map((i) => ({ field: i.path.join("."), message: i.message })) });
};
export const idOf = (req: FastifyRequest, name = "id") => parse(z.object({ [name]: z.uuid() }), req.params)[name] as string;
export const flag = z.enum(["true", "false"]).transform((v) => v === "true");
export const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const list = <T extends string>(values: readonly T[]) => z.string().transform((s) => s.split(",").filter(Boolean)).pipe(z.array(z.enum(values as readonly [T, ...T[]])));
/** Readable text only: no control characters, trimmed. */
export const line = (min: number, max: number) => z.string().transform((s) => s.replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, " ").trim()).pipe(z.string().min(min).max(max));

export async function userOf(req: FastifyRequest): Promise<UserRow> {
  const who = req.who ?? fail(401, "signed_out");
  // Read through the session, so signing out takes effect at once and not when the token runs out.
  const [row] = await db.select({ u: t.users }).from(t.sessions).innerJoin(t.users, eq(t.users.id, t.sessions.userId)).where(eq(t.sessions.id, who.sid));
  const u = row?.u;
  if (!u || u.id !== who.id) return fail(401, "signed_out");
  if (u.blocked) return fail(403, "blocked");
  return u;
}
export async function adminOf(req: FastifyRequest, need?: Permission | "super"): Promise<AdminRow> {
  const who = (await readAccess(req.headers.authorization, "admin")) ?? fail(401, "signed_out");
  const [row] = await db.select({ a: t.admins }).from(t.sessions).innerJoin(t.admins, eq(t.admins.id, t.sessions.adminId)).where(eq(t.sessions.id, who.sid));
  const a = row?.a;
  if (!a || !a.active || a.id !== who.id) return fail(401, "signed_out");
  if (need && a.mustChangePassword) return fail(403, "forbidden");
  if (need === "super" && a.role !== "super_admin") return fail(403, "forbidden");
  if (need && need !== "super" && a.role !== "super_admin" && !a.permissions.includes(need)) return fail(403, "forbidden");
  return a;
}
