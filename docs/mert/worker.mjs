import * as ort from "./ort.wasm.min.mjs";

ort.env.wasm.numThreads = 1;
let model;

// Use a separate, versioned cache for the two large, immutable downloads.
// Browsers with storage disabled can still run the model.
async function binary(name, version) {
  const url = new URL(name + "?v=" + version, import.meta.url);
  let cache;
  try {
    cache = await caches.open("ceili-mert-v1");
    const hit = await cache.match(url);
    if (hit) return await hit.arrayBuffer();
  } catch {}
  const response = await fetch(url);
  if (!response.ok) throw Error("Download failed");
  const bytes = await response.arrayBuffer();
  try {
    await cache?.put(url, new Response(bytes));
  } catch {}
  return bytes;
}

async function load() {
  const [weights, wasm, head] = await Promise.all([
    binary("mert5.onnx", "b3a94f69"),
    binary("ort-wasm-simd-threaded.wasm", "4b884c20"),
    fetch("./fusion.json").then((r) => r.json()),
  ]);
  ort.env.wasm.wasmBinary = wasm;
  const session = await ort.InferenceSession.create(weights, {
    executionProviders: ["wasm"],
  });
  return { session, head };
}

self.onmessage = async ({ data }) => {
  const { samples, rhythm } = data;
  try {
    model ??= await load();
    const { session, head } = model;
    const { embedding } = await session.run({
      pcm: new ort.Tensor("float32", samples, [1, samples.length]),
    });
    // Mean-pooled hidden states, with block five last.
    const features = [...embedding.data.slice(-768), ...rhythm];
    if (
      rhythm.length !== 51 ||
      head.weights.some((row) => row.length !== features.length)
    )
      throw Error("Incompatible MERT feature dimensions");
    const scores = head.weights.map((w, j) =>
      w.reduce((sum, v, i) => sum + v * features[i], head.bias[j]),
    );
    if (!scores.every(Number.isFinite)) throw Error("Invalid model output");
    postMessage({ type: head.labels[scores.indexOf(Math.max(...scores))] });
  } catch (error) {
    console.error(error);
    postMessage({ error: true });
  }
};
