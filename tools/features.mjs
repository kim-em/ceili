// Read one path per line. Only PCM reaches the same feature extractor as uploads.
import { createInterface } from "node:readline";
import { execFileSync } from "node:child_process";
import { measure } from "../docs/analysis.mjs";

for await (const path of createInterface({ input: process.stdin })) {
  const raw = execFileSync(
    "ffmpeg",
    ["-v", "error", "-i", path, "-ac", "1", "-ar", "8000", "-f", "s16le", "-"],
    { maxBuffer: 64 * 1024 * 1024 },
  );
  const samples = new Int16Array(raw.buffer, raw.byteOffset, raw.length / 2);
  const result = measure(Float32Array.from(samples, (x) => x / 32768));
  console.log(JSON.stringify(result.features));
}
