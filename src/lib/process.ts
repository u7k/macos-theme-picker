import { execFile } from "node:child_process";
import { access } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export interface ProcessResult {
  stdout: string;
  stderr: string;
}

export function runFile(executable: string, args: string[], timeout = 15_000): Promise<ProcessResult> {
  return new Promise((resolve, reject) => {
    execFile(
      executable,
      args,
      { timeout, encoding: "utf8", maxBuffer: 2 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          const message = stderr.trim() || stdout.trim() || error.message;
          reject(new Error(message));
          return;
        }
        resolve({ stdout, stderr });
      },
    );
  });
}

export async function commandExists(command: string): Promise<boolean> {
  const candidates = command.includes("/")
    ? [command]
    : [
        ...(process.env.PATH ?? "")
          .split(path.delimiter)
          .filter(Boolean)
          .map((directory) => path.join(directory, command)),
        path.join("/opt/homebrew/bin", command),
        path.join("/usr/local/bin", command),
        path.join(os.homedir(), ".local", "bin", command),
      ];
  for (const candidate of new Set(candidates)) {
    try {
      await access(candidate);
      return true;
    } catch {
      // Try the next well-known executable location.
    }
  }
  try {
    await runFile("/usr/bin/which", [command]);
    return true;
  } catch {
    return false;
  }
}
