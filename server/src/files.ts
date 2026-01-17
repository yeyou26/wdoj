import fs from "node:fs/promises";
import path from "node:path";
import { env } from "./env";

export function getUploadRoot() {
  return path.resolve(env.UPLOAD_DIR);
}

export async function ensureDir(dirPath: string) {
  await fs.mkdir(dirPath, { recursive: true });
}

export function duelFolder(duelId: string) {
  return path.join(getUploadRoot(), duelId);
}

export async function moveFile(src: string, dest: string) {
  await ensureDir(path.dirname(dest));
  await fs.rename(src, dest);
}