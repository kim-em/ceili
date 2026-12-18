import { spectrum, notePulse } from "./rhythm.mjs";
// Mono 8 kHz input. Measure energy changes in four octave-like bands every 10 ms.
const fps = 100;
function envelope(samples) {
  const length = Math.floor(samples.length / 80);
  const onset = new Float32Array(length);
  const level = new Float32Array(length);
  const energy = new Float64Array(4);
  const previous = new Float64Array(4);
  let low = 0,
    mid = 0,
    high = 0;
  for (let frame = 0; frame < length; frame++) {
    energy.fill(0);
    for (let i = frame * 80; i < frame * 80 + 80; i++) {
      const x = samples[i];
      low += 0.1 * (x - low);
      mid += 0.35 * (x - mid);
      high += 0.75 * (x - high);
      energy[0] += low * low;
      energy[1] += (mid - low) ** 2;
      energy[2] += (high - mid) ** 2;
      energy[3] += (x - high) ** 2;
      level[frame] += x * x;
    }
    level[frame] = Math.sqrt(level[frame] / 80);
    for (let band = 0; band < 4; band++) {
      const power = Math.sqrt(energy[band]);
      onset[frame] += Math.max(0, power - previous[band]) ** 0.65;
      previous[band] = power;
    }
  }
  return { onset, level };
}

function periodicity(signal) {
  const mean = signal.reduce((a, b) => a + b, 0) / signal.length;
  const centered = signal.map((x) => x - mean);
  const ac = new Float64Array(401);
  for (let lag = 0; lag < ac.length; lag++) {
    let sum = 0;
    for (let i = lag; i < centered.length; i++)
      sum += centered[i] * centered[i - lag];
    ac[lag] = sum;
  }
  const at = (lag) => {
    const i = Math.floor(lag);
    return (ac[i] + (ac[i + 1] - ac[i]) * (lag - i)) / (ac[0] || 1);
  };
  let best = -Infinity,
    period = 50;
  for (let step = 340; step <= 750; step++) {
    const p = step / 10;
    const score =
      at(p) + at(2 * p) + 0.65 * at(3 * p) + 0.7 * at(4 * p) + 0.4 * at(5 * p);
    if (score > best) {
      best = score;
      period = p;
    }
  }
  const features = [period, best];
  for (let i = 1; i <= 48; i++) features.push(at((period * i) / 12));
  return { period, features, at };
}

// Compare a short loudness contour independently of gain, filename and tags.
function fingerprint(level) {
  const vector = [];
  for (let i = 500; i < Math.min(level.length - 20, 2100); i += 10) {
    let total = 0;
    for (let j = 0; j < 20; j++) total += level[i + j];
    vector.push(Math.log(total + 0.001));
  }
  const mean = vector.reduce((a, b) => a + b, 0) / vector.length;
  const scale =
    Math.sqrt(
      vector.reduce((a, b) => a + (b - mean) ** 2, 0) / vector.length,
    ) || 1;
  return vector.map((x) => Math.round((20 * (x - mean)) / scale));
}

export function measure(samples) {
  const { level, onset } = envelope(samples);
  const peak = level.reduce((a, b) => Math.max(a, b), 0);
  if (level.length < 500 || peak < 0.00001)
    throw Error("Need at least five seconds of audible music");
  const start = level.findIndex((x) => x > peak * 0.09);
  const end = level.findLastIndex((x) => x > peak * 0.09);
  const { period, features } = periodicity(onset);
  const { flux, melody } = spectrum(samples);
  const spectral = periodicity(flux);
  features.push(subdivision(spectral.features));
  const waveform = Array.from({ length: 600 }, (_, i) => {
    const index = Math.floor((i * level.length) / 600);
    return (
      Math.max(
        ...level.subarray(index, index + Math.ceil(level.length / 600)),
      ) / peak
    );
  });
  const result = {
    duration: level.length / fps,
    start: start / fps,
    end: end / fps,
    period,
    features,
    waveform,
    print: fingerprint(level),
  };
  result.practice = notePulse(melody, spectral);
  if (result.practice)
    result.period = spectral.period * result.practice.multiple;
  result.parts = result.practice ? [] : detectChanges(flux, level, start, end);
  result.windows = [];
  if (!result.practice && !result.parts.length) {
    for (let i = 0; i + 1200 <= onset.length; i += 1600) {
      const local = periodicity(onset.subarray(i, i + 1600));
      const attacks = periodicity(flux.subarray(i, i + 1600));
      result.windows.push([...local.features, subdivision(attacks.features)]);
    }
  } else {
    for (const part of result.parts) {
      if (part.meter === "7/8") continue;
      const lo = Math.round(part.start * fps),
        hi = Math.round(part.end * fps);
      const local = periodicity(onset.subarray(lo, hi));
      const attacks = periodicity(flux.subarray(lo, hi));
      part.features = [...local.features, subdivision(attacks.features)];
    }
  }
  result.boundaries = align(result, onset);
  return result;
}

export function identify(result, catalog) {
  let best = 0.85,
    match;
  for (const item of catalog) {
    if (Math.abs(item.duration - result.duration) > 0.8) continue;
    const n = Math.min(item.print.length, result.print.length);
    if (n < 50) continue;
    let product = 0;
    for (let i = 0; i < n; i++) product += item.print[i] * result.print[i];
    const correlation = product / (400 * n);
    if (correlation > best) {
      match = item;
      best = correlation;
    }
  }
  return match;
}

// Compare energy at thirds of a pulse with halves and quarters over four beats.
function subdivision(features) {
  function strength(n) {
    let sum = 0;
    for (let i = 0; i < 4; i++) sum += features[1 + n + i * 12];
    return sum / 4;
  }
  const triple = (strength(4) + strength(8)) / 2;
  const even = (strength(3) + strength(6) + strength(9)) / 3;
  return (triple - even) / (0.05 + Math.abs(strength(12)));
}

function median(values) {
  const sorted = values.sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return (sorted[mid] + sorted[sorted.length - 1 - mid]) / 2;
}

export function classify(result, model, candidates = model.labels) {
  if (result.practice) return result.practice;
  const { features, windows = [] } = result;
  const changing =
    windows.length >= 3 &&
    windows.some((w) => Math.abs(w[0] / features[0] - 1) > 0.05);
  const scores = model.weights.map((weights, i) => {
    const score = (x) =>
      weights.reduce((total, w, j) => total + w * x[j], model.bias[i]);
    if (!candidates.includes(model.labels[i])) return -Infinity;
    // A local majority is more robust to pulse ambiguity in a single passage.
    return changing ? median(windows.map(score)) : score(features);
  });
  const ranking = model.labels
    .map((name, i) => ({ name, score: scores[i] }))
    .sort((a, b) => b.score - a.score);
  const [best, next] = ranking;
  const share =
    1 / scores.reduce((sum, s) => sum + Math.exp(s - best.score), 0);
  return {
    guess: best.name,
    alternative: next.name,
    weak: share < 0.65 || (!result.relativeTiming && features[1] < 0.15),
  };
}

// A repeating seven-unit pattern needs both a strong bar and internal
// accents. Reject ordinary duple pulses with a coincidental long peak.
function seven(at) {
  let best = 0,
    bar = 0;
  for (let lag = 80; lag <= 190; lag++) {
    const unit = lag / 7;
    const accents = [2, 3, 4, 5].map((n) => at(n * unit));
    if (at(unit) > 0.72 * at(lag) || at(lag) < 0.85 * Math.max(...accents))
      continue;
    const score =
      at(lag) +
      at(lag * 2) * 0.5 +
      Math.min(...accents) -
      Math.max(at(lag / 2), at(lag / 3), at(lag / 4));
    if (score > best && at(lag) > 0.17 && Math.min(...accents) > 0.07) {
      best = score;
      bar = lag;
    }
  }
  return best > 0.36 ? bar : 0;
}
function detectChanges(flux, level, start, end) {
  const windows = [];
  for (let i = start; i + 800 <= end; i += 400) {
    const { period, at, features } = periodicity(flux.subarray(i, i + 1000));
    const odd = seven(at);
    windows.push({
      time: i + 500,
      odd,
      period: odd || period,
      contrast: subdivision(features),
    });
  }
  // Require sustained evidence before switching to a mixed-metre grid.
  const persistent = (test) =>
    windows.some((w, i) => i >= 2 && windows.slice(i - 2, i + 1).every(test));
  const mixed = persistent((w) => w.odd);
  const changes =
    persistent((w) => w.contrast > 0.17) &&
    persistent((w) => w.contrast < -0.2);
  if (!mixed && !changes) return [];
  let runs = [];
  for (const w of windows) {
    const meter = w.odd
      ? "7/8"
      : mixed
        ? "4/4"
        : w.contrast > 0
          ? "6/8"
          : "4/4";
    const last = runs.at(-1);
    if (
      !last ||
      last.meter !== meter ||
      Math.abs(w.period / last.period - 1) > 0.2
    )
      runs.push({ meter, period: w.period, windows: [] });
    runs.at(-1).windows.push(w);
  }
  runs = runs.filter((r) => r.windows.length >= 3);
  if (!runs.length || (!mixed && new Set(runs.map((r) => r.meter)).size < 2))
    return [];
  if (!mixed) {
    // Short-lived pulse aliases can split an otherwise continuous tune.
    const merged = [];
    for (const run of runs) {
      const previous = merged.at(-1);
      if (
        previous?.meter === run.meter &&
        Math.abs(previous.period / run.period - 1) < 0.12
      )
        previous.windows.push(...run.windows);
      else merged.push(run);
    }
    runs = merged;
  }
  // A switch between competing pulse multiples can masquerade as a
  // change of metre. Require compatible pulse speeds for dance sets.
  if (!mixed) {
    const tempos = runs.map((r) => median(r.windows.map((w) => w.period)));
    if (Math.max(...tempos) > Math.min(...tempos) * 1.2) return [];
  }
  const parts = [];
  let left = start;
  // Skip an isolated opening flourish followed by a pause.
  if (mixed) {
    const gate = level.reduce((a, b) => Math.max(a, b), 0) * 0.055;
    let quiet = 0;
    for (let j = start; j < Math.min(start + 800, end); j++) {
      if (level[j] < gate) quiet++;
      else {
        if (quiet >= 20) {
          left = j;
          break;
        }
        quiet = 0;
      }
    }
  }
  for (const [i, r] of runs.entries()) {
    const next = runs[i + 1];
    let right = next ? (next.windows[0].time + r.windows.at(-1).time) / 2 : end;
    if (next && mixed) {
      // Locate the handover using the change in periodicity on either
      // side of each candidate, then snap to a nearby attack.
      const before = r.windows.at(-1).period;
      const after = next.windows[0].period;
      const middle = right;
      let best = -Infinity;
      for (let j = middle - 600; j <= middle + 600; j += 10) {
        const pre = periodicity(flux.subarray(Math.max(0, j - 600), j)).at;
        const post = periodicity(flux.subarray(j, j + 600)).at;
        const score =
          pre(before) -
          pre(after) +
          post(after) -
          post(before) -
          Math.abs(j - middle) * 0.00015;
        if (score > best) {
          best = score;
          right = j;
        }
      }
      const center = right;
      for (let j = center - 25; j <= center + 25; j++)
        if (flux[j] > flux[right]) right = j;
    }
    const periods = r.windows.map((w) => w.period).sort((a, b) => a - b);
    let pulse = periods[Math.floor(periods.length / 2)];
    if (mixed && r.meter === "4/4" && pulse < 40) pulse *= 2;
    const odd = r.meter === "7/8";
    const beats = odd ? 1 : mixed ? 4 : 2;
    if (right <= left) return [];
    const count = Math.max(1, Math.round((right - left) / (beats * pulse)));
    parts.push({
      meter: r.meter,
      start: left / fps,
      end: right / fps,
      count,
      tempo: Math.round(6000 / pulse) + (odd ? " bars/min" : " BPM"),
    });
    left = right;
  }
  return parts;
}

export function estimate(result) {
  const raw = ((result.end - result.start) * 50) / result.period;
  return raw >= 32 ? Math.round(raw / 8) * 8 : Math.max(1, Math.round(raw));
}

// Follow the nearest consistent sequence of strong onsets. The period can drift
// between bars, but a single syncopation should not shift the rest of the grid.
export function align(result, onset) {
  const count = estimate(result);
  const start = Math.round(result.start * fps);
  const span = Math.round((result.end - result.start) * fps);
  const period = 2 * result.period;
  if (count < 2 || span / count < period * 0.91 || span / count > period * 1.09)
    return null;
  const mean = onset.reduce((a, b) => a + b, 0) / onset.length;
  const radius = Math.ceil(period * 0.45);
  const scores = new Float64Array(onset.length).fill(-Infinity);
  const prev = new Int32Array(onset.length);
  const tolerance = Math.round(period * 0.12);
  for (let i = 0; i < count; i++) {
    const target = start + Math.round((span * i) / count);
    const lo = Math.max(0, target - radius);
    const hi = Math.min(onset.length - 1, target + radius);
    for (let j = lo; j <= hi; j++) {
      let best = i === 0 ? -Math.abs(j - start) * 0.1 : -Infinity;
      const center = j - Math.round(period);
      if (i > 0) {
        for (
          let k = Math.max(0, center - tolerance);
          k <= center + tolerance;
          k++
        ) {
          const candidate =
            scores[k] - ((j - k - period) / (period * 0.05)) ** 2;
          if (candidate > best) {
            best = candidate;
            prev[j] = k;
          }
        }
      }
      scores[j] = best + Math.min(4, onset[j] / mean);
    }
  }
  const boundaries = [start + span];
  let last = -Infinity,
    index = 0;
  for (
    let j = Math.max(0, start + span - Math.round(period * 1.5));
    j < start + span;
    j++
  ) {
    const score =
      scores[j] - ((start + span - j - period) / (period * 0.2)) ** 2;
    if (score > last) {
      index = j;
      last = score;
    }
  }
  if (!Number.isFinite(last)) return null;
  for (let i = 0; i < count; i++) {
    boundaries.push(index);
    index = prev[index];
  }
  boundaries.reverse();
  if (boundaries.some((v, i) => i && v <= boundaries[i - 1])) return null;
  return boundaries.map((x) => x / fps);
}
