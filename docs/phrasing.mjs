// Only relative timing and attack strength from *unquantised* notes.
// Exclude pitch, absolute tempo, track names and melodic sequences.
export function phrasing(notes, beat) {
  const rows = notes.filter((n) => n[0] < 60);
  const gap = rows.slice(1).map((n, i) => (n[0] - rows[i][0]) / beat);
  const mean = (a) => a.reduce((s, x) => s + x, 0) / Math.max(1, a.length);
  const kernel = (x, scale) => Math.exp(-0.5 * (x / scale) ** 2);
  const out = [];
  for (let i = 1; i <= 16; i++)
    out.push(mean(gap.map((x) => kernel(x - i / 12, 0.04))));
  // Recurrence of attacks and accents across two beats and at phrase multiples.
  for (const p of [
    ...Array.from({ length: 24 }, (_, i) => (i + 1) / 12),
    3,
    4,
    6,
    8,
    12,
    16,
  ]) {
    let count = 0,
      strength = 0,
      total = 0;
    for (let i = 0; i < rows.length; i++) {
      const a = rows[i];
      const scale = 0.035 + 0.01 * p;
      if ((rows.at(-1)[0] - a[0]) / beat < p - 0.15) break;
      total++;
      for (let j = i + 1; j < rows.length; j++) {
        const b = rows[j];
        const dt = (b[0] - a[0]) / beat - p;
        if (dt > scale * 3) break;
        if (dt < -scale * 3) continue;
        const w = kernel(dt, scale);
        count += w;
        strength += w * Math.sqrt(a[3] * b[3]);
      }
    }
    out.push(count / Math.max(total, 1), strength / (count + 0.1));
  }
  // Long-short alternation, even pairs and groups of three.
  for (const span of [0.5, 1, 2]) {
    for (const ratio of [0.33, 0.5, 0.6, 0.67, 0.75]) {
      let sum = 0;
      for (let i = 1; i < gap.length; i++) {
        const len = gap[i] + gap[i - 1];
        sum +=
          kernel(len - span, 0.065) * kernel(gap[i - 1] / len - ratio, 0.06);
      }
      out.push(sum / Math.max(1, gap.length));
    }
  }
  return out;
}

export function articulation(notes) {
  const rows = notes.filter((n) => n[0] < 60);
  const gaps = rows.slice(1).map((n, i) => n[0] - rows[i][0]);
  const mean = (arr) =>
    arr.reduce((a, b) => a + b, 0) / Math.max(arr.length, 1);
  const quantile = (a, q) => a[Math.floor(q * a.length)] || 1;
  const out = [];
  // Relative duration and attack patterns ignore tuning, transposition and tempo.
  const ratios = gaps.slice(1).map((g, i) => Math.log(g / gaps[i]));
  for (let i = -6; i <= 6; i++)
    out.push(
      mean(ratios.map((v) => Math.exp(-0.5 * ((v - i * 0.2) / 0.125) ** 2))),
    );
  const sorted = gaps.slice().sort((a, b) => a - b);
  const unit = quantile(sorted, 0.45);
  for (let p of [0.1, 0.25, 0.65, 0.8, 0.9])
    out.push(Math.min(6, quantile(sorted, p) / unit));
  for (const values of [
    gaps.map((g) => Math.min(2, g / unit)),
    rows.map((n) => Math.min(0.4, n[3])),
  ]) {
    const avg = mean(values),
      v = values.map((x) => x - avg);
    const power = mean(v.map((x) => x * x));
    for (let j = 1; j <= 8; j++)
      out.push(mean(v.slice(j).map((x, i) => x * v[i])) / (power + 1e-6));
  }
  return out;
}
