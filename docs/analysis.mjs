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
    return (ac[i] + (ac[i + 1] - ac[i]) * (lag - i)) / ac[0];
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
  return { period, features };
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

export function classify(result, forest) {
  const votes = forest.labels.map(() => 0);
  for (let node of forest.trees) {
    while (Array.isArray(node))
      node = node[result.features[node[0]] <= node[1] ? 2 : 3];
    votes[node]++;
  }
  const winner = Math.max(...votes);
  return {
    guess: forest.labels[votes.indexOf(winner)],
    weak: winner < forest.trees.length * 0.6 || result.features[1] < 0.15,
  };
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
