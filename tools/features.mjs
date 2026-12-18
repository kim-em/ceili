// Read one path per line. Only PCM reaches the same feature extractor as uploads.
import { createInterface } from "node:readline";
import { execFileSync } from "node:child_process";
import { measure, classify } from "../docs/analysis.mjs";

for await (const line of createInterface({ input: process.stdin })) {
  if (process.argv.includes("--predict")) {
    const { model, records } = JSON.parse(line);
    const labels = records.map((r) =>
      r.mixed ? "Mixed metre" : classify(r, model).guess,
    );
    console.log(JSON.stringify(labels));
    continue;
  }
  const path = line;
  const raw = execFileSync(
    "ffmpeg",
    ["-v", "error", "-i", path, "-ac", "1", "-ar", "8000", "-f", "s16le", "-"],
    { maxBuffer: 64 * 1024 * 1024 },
  );
  const samples = new Int16Array(raw.buffer, raw.byteOffset, raw.length / 2);
  const result = measure(Float32Array.from(samples, (x) => x / 32768));
  const { features, windows, practice, parts } = result;
  console.log(
    JSON.stringify({ features, windows, practice, mixed: parts.length > 0 }),
  );
}
