import { analyser } from "./fft.mjs";
const fft = analyser(1024, 768);
const low = 53,
  high = 91,
  N = high - low + 1,
  hop = 80;
// At 8 kHz, examine the partials of each possible melody note every 10 ms.
function evidence(samples) {
  const frames = Math.floor(samples.length / hop);
  const scores = new Float32Array(frames * N),
    level = new Float32Array(frames),
    attack = new Float32Array(frames);
  const power = new Float32Array(512),
    prev = new Float32Array(512);
  const partials = Array.from({ length: 6 }, (_, h) => 12 * Math.log2(h + 1));
  const peaks = [];
  let sx = 0,
    sy = 0,
    peak = 0;
  for (let f = 0; f < frames; f++) {
    const { real, imag } = fft(samples, f * hop);
    let total = 0,
      flux = 0;
    for (let k = 18; k < 512; k++) {
      const p = (power[k] = Math.sqrt(real[k] * real[k] + imag[k] * imag[k]));
      total += p;
      flux += Math.max(0, p - prev[k]);
      prev[k] = p;
    }
    level[f] = total;
    peak = Math.max(peak, total);
    attack[f] = flux / (total + 1e-6);
    for (let k = 19; k < 511; k++) {
      const l = power[k - 1],
        m = power[k],
        r = power[k + 1];
      if (m <= l || m < r || m < total * 0.005) continue;
      const bin = k + (0.5 * (r - l)) / (2 * m - r - l);
      const pitch = 69 + 12 * Math.log2((bin * 8000) / 1024 / 440);
      peaks.push(f, pitch, m);
      if (k < 160) {
        sx += m * Math.cos(2 * Math.PI * pitch);
        sy += m * Math.sin(2 * Math.PI * pitch);
      }
    }
  }
  const tuning = Math.atan2(sy, sx) / (2 * Math.PI);
  for (let i = 0; i < peaks.length; i += 3) {
    const f = peaks[i],
      p = peaks[i + 1] - tuning,
      a = peaks[i + 2] ** 0.72;
    for (let h = 0; h < partials.length; h++) {
      const q = p - partials[h],
        n = Math.round(q);
      if (n < low) break;
      if (n <= high)
        scores[f * N + n - low] +=
          (a * Math.exp(-6 * (q - n) ** 2)) / (h + 1) ** 0.98;
    }
  }
  for (let f = 0; f < frames; f++) {
    let mx = 1e-8;
    for (let j = 0; j < N; j++) {
      const pitch = j + low;
      scores[f * N + j] *= Math.exp(-0.0021 * (pitch - 74) ** 2);
      mx = Math.max(mx, scores[f * N + j]);
    }
    for (let j = 0; j < N; j++) scores[f * N + j] /= mx;
  }
  return { scores, level, peak, attack, frames, tuning };
}
// Decode one path. Sustained fundamentals are favoured over transitory
// harmonics, while strong attacks make a change of pitch less costly.
function trace({ scores, frames, attack }) {
  let last = new Float32Array(N),
    now = new Float32Array(N);
  const back = new Uint8Array(scores.length);
  for (let f = 0; f < frames; f++) {
    const penalty = 1.55 - Math.min(0.6, attack[f] * 2);
    for (let j = 0; j < N; j++) {
      let best = last[j],
        idx = j;
      for (let k = 0; k < N; k++) {
        if (last[k] - penalty <= best) continue;
        const v = last[k] - penalty - 0.07 * Math.min(Math.abs(k - j), 12);
        if (v > best) {
          best = v;
          idx = k;
        }
      }
      now[j] = best + scores[f * N + j];
      back[f * N + j] = idx;
    }
    [last, now] = [now, last];
  }
  let j = last.indexOf(Math.max(...last));
  const path = new Uint8Array(frames);
  for (let f = frames - 1; f >= 0; f--) {
    path[f] = low + j;
    j = back[f * N + j];
  }
  return path;
}
export function transcribe(samples) {
  const e = evidence(samples),
    { level, peak, attack, frames } = e;
  const path = trace(e);
  for (let i = 0; i < frames; i++)
    if (level[i] < peak * 0.022 || !level[i]) path[i] = 0;
  const notes = [];
  for (let i = 0; i < frames;) {
    let end = i + 1;
    while (end < frames && path[end] === path[i]) end++;
    if (path[i] && end - i >= 4) {
      const accent = Math.max(...attack.subarray(Math.max(0, i - 3), i + 4));
      notes.push([i / 100, (end - i) / 100, path[i], accent]);
    }
    i = end;
  }
  return { notes, tuning: e.tuning };
}

// Keep intermediate spectra bounded for longer sets. Overlap lets the pitch
// tracker see through the join. Keep just the centre of each chunk.
export function fullLead(samples) {
  const notes = [];
  const chunk = 60 * 8000;
  for (let offset = 0; offset < samples.length; offset += chunk) {
    const left = Math.max(0, offset - 8000);
    const right = Math.min(samples.length, offset + chunk + 8000);
    for (const [start, duration, pitch, strength] of transcribe(
      samples.subarray(left, right),
    ).notes) {
      const lo = Math.max(offset / 8000, start + left / 8000);
      const hi = Math.min(
        (offset + chunk) / 8000,
        start + duration + left / 8000,
      );
      if (hi - lo < 0.005) continue;
      const last = notes.at(-1);
      if (last && pitch === last[2] && lo - last[0] - last[1] < 0.005)
        last[1] = hi - last[0];
      else notes.push([lo, hi - lo, pitch, strength]);
    }
  }
  return notes;
}
