import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

export async function ensureDirectory(directory: string): Promise<void> {
  await mkdir(directory, { recursive: true });
}

export async function pathExists(target: string): Promise<boolean> {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

export async function atomicWrite(target: string, content: string | Buffer): Promise<void> {
  await ensureDirectory(path.dirname(target));
  const temporary = `${target}.theme-picker-${process.pid}-${Date.now()}.tmp`;
  await writeFile(temporary, content, { mode: 0o600 });
  await rename(temporary, target);
}

export async function sha256(target: string): Promise<string> {
  const content = await readFile(target);
  return createHash("sha256").update(content).digest("hex");
}

export async function copyIfPresent(source: string, destination: string): Promise<boolean> {
  if (!(await pathExists(source))) return false;
  await ensureDirectory(path.dirname(destination));
  await copyFile(source, destination);
  return true;
}

export async function removeIfPresent(target: string): Promise<void> {
  if (await pathExists(target)) await unlink(target);
}
