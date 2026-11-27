import { spawn } from "node:child_process";
import { join } from "node:path";

const MAX_OUTPUT_BYTES = 8 * 1024 * 1024;

function timeoutMs() {
  const value = Number(process.env.CV_PROCESSING_TIMEOUT_MS ?? 120000);
  return Number.isSafeInteger(value) && value >= 1000 ? Math.min(value, 300000) : 120000;
}

function runParser(mode: "validate" | "extract", bytes: Buffer, mimeType: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["--max-old-space-size=256", join(process.cwd(), "workers/parse-document.mjs"), mode, mimeType], { stdio: ["pipe", "pipe", "pipe"] });
    const output: Buffer[] = [];
    let size = 0;
    let errorText = "";
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill("SIGKILL"); }, timeoutMs());
    child.stdout.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_OUTPUT_BYTES) child.kill("SIGKILL");
      else output.push(chunk);
    });
    child.stderr.on("data", (chunk: Buffer) => { errorText = (errorText + chunk.toString("utf8")).slice(0, 500); });
    child.on("error", error => { clearTimeout(timer); reject(error); });
    child.on("close", code => {
      clearTimeout(timer);
      if (timedOut) reject(new Error("Document processing timed out."));
      else if (size > MAX_OUTPUT_BYTES) reject(new Error("Extracted text exceeds the processing limit."));
      else if (code !== 0) reject(new Error(errorText || "Unable to parse this document."));
      else resolve(Buffer.concat(output).toString("utf8"));
    });
    child.stdin.on("error", () => {});
    child.stdin.end(bytes);
  });
}

export async function validateDocument(bytes: Buffer, mimeType: string) {
  await runParser("validate", bytes, mimeType);
}

export async function extractResumeText(bytes: Buffer, mimeType: string) {
  return runParser("extract", bytes, mimeType);
}
