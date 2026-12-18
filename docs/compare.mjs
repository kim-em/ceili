// Match the training excerpt at 24 kHz. Send this excerpt and the measured rhythm to the worker.
async function excerpt(file) {
  const ctx = new OfflineAudioContext(1, 1, 24000);
  const buffer = await ctx.decodeAudioData(await file.arrayBuffer());
  if (buffer.length < 408000) return null;
  const samples = new Float32Array(120000);
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < samples.length; i++)
      samples[i] += data[i + 288000] / buffer.numberOfChannels;
  }
  const mean = samples.reduce((sum, x) => sum + x, 0) / samples.length;
  const variance =
    samples.reduce((sum, x) => sum + (x - mean) ** 2, 0) / samples.length;
  if (variance < 1e-9) return null;
  const scale = Math.sqrt(variance + 1e-7);
  return samples.map((x) => (x - mean) / scale);
}

let worker, pending;
export function cancel() {
  worker?.terminate();
  worker = undefined;
  pending?.(null);
  pending = undefined;
}

export async function predict(file, signal, rhythm) {
  const samples = await excerpt(file);
  if (signal.aborted || !samples) return null;
  worker ??= new Worker(new URL("./mert/worker.mjs", import.meta.url), {
    type: "module",
  });
  return new Promise((resolve, reject) => {
    pending = resolve;
    const fail = () => {
      pending = undefined;
      cancel();
      reject(Error("Model unavailable"));
    };
    worker.onerror = fail;
    worker.onmessage = ({ data }) => {
      if (data.error) return fail();
      pending = undefined;
      resolve(data.type);
    };
    worker.postMessage({ samples, rhythm }, [samples.buffer]);
  });
}
