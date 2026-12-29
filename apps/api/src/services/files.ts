import { createReadStream } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { config } from "../config";
import { db, t } from "../db";
import { fail } from "../lib/errors";

const dir = path.resolve(config.UPLOAD_DIR);
/** Trust the bytes, not the name or the type the phone claims. */
function sniff(b: Buffer) {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  return null;
}
export async function saveFile(buf: Buffer, kind: "shop" | "complaint", userId: string) {
  const mime = sniff(buf);
  if (!mime) return fail(400, "file_type");
  const [f] = await db.insert(t.files).values({ kind, mime, size: buf.length, userId }).returning();
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, f!.id), buf);
  return f!.id;
}
export async function getFile(id: string) {
  const [f] = await db.select().from(t.files).where(eq(t.files.id, id));
  return f ?? fail(404, "not_found");
}
export const streamFile = (id: string) => createReadStream(path.join(dir, id));
