// Half-wave spectral flux at 100 Hz. A compressed spectrum gives quiet
// melody attacks a voice alongside much louder accompaniment.
const size = 256;
const windowing = Float64Array.from(
  { length: size },
  (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size),
);
const cos = windowing.map((_, i) => Math.cos((2 * Math.PI * i) / size));
const sin = windowing.map((_, i) => Math.sin((2 * Math.PI * i) / size));
const reversed = windowing.map((_, i) =>
  parseInt(i.toString(2).padStart(8, "0").split("").reverse().join(""), 2),
);
export function spectrum(samples) {
  const real = new Float64Array(size),
    imag = new Float64Array(size);
  const previous = new Float64Array(size / 2);
  const flux = new Float32Array(Math.floor(samples.length / 80));
  // Retain a 20 Hz sketch of the melody band for phrase comparisons.
  const frames = Math.ceil(flux.length / 5);
  const melody = new Float32Array(frames * bands);
  for (let frame = 0; frame < flux.length; frame++) {
    const offset = frame * 80 - size / 2;
    for (let i = 0; i < size; i++)
      real[reversed[i]] = (samples[offset + i] || 0) * windowing[i];
    imag.fill(0);
    for (let half = 1; half < size; half *= 2) {
      for (let start = 0; start < size; start += 2 * half) {
        for (let j = 0; j < half; j++) {
          const a = start + j,
            b = a + half,
            k = (j * size) / (2 * half);
          const x = real[b] * cos[k] + imag[b] * sin[k];
          const y = imag[b] * cos[k] - real[b] * sin[k];
          real[b] = real[a] - x;
          imag[b] = imag[a] - y;
          real[a] += x;
          imag[a] += y;
        }
      }
    }
    let change = 0;
    for (let k = 1; k < size / 2; k++) {
      const power = Math.sqrt(Math.sqrt(real[k] * real[k] + imag[k] * imag[k]));
      change += Math.max(0, power - previous[k]);
      previous[k] = power;
    }
    flux[frame] = change;
    if (frame % 5 === 0) {
      const offset = (frame / 5) * bands;
      for (let i = 0; i < bands; i++) melody[offset + i] = previous[5 + i];
    }
  }
  return { flux, melody };
}

const bands = 37;
// Remove steady instrumentation and level changes so repeated melodic
// shapes can be compared even when a second pass is louder.
function normalize(melody) {
  const mean = new Float64Array(bands);
  const count = melody.length / bands;
  for (let i = 0; i < melody.length; i += bands) {
    let power = 0;
    for (let k = 0; k < bands; k++) power += melody[i + k] ** 4;
    const scale = (power + 1e-12) ** -0.25;
    for (let k = 0; k < bands; k++) {
      melody[i + k] *= scale;
      mean[k] += melody[i + k] / count;
    }
  }
  for (let i = 0; i < melody.length; i += bands) {
    let power = 0;
    for (let k = 0; k < bands; k++) {
      melody[i + k] -= mean[k];
      power += melody[i + k] ** 2;
    }
    const norm = Math.sqrt(power + 1e-12);
    for (let k = 0; k < bands; k++) melody[i + k] /= norm;
  }
}

function recurrence(melody, frames) {
  const center = Math.round(frames);
  const tolerance = Math.max(2, Math.round(center * 0.018));
  let peak = 0;
  for (let delay = center - tolerance; delay <= center + tolerance; delay++) {
    let similarity = 0;
    for (let i = delay * bands; i < melody.length; i++)
      similarity += melody[i] * melody[i - delay * bands];
    peak = Math.max(peak, (similarity * bands) / melody.length);
  }
  return peak;
}

// For sparse practice recordings, the strongest repeating attack can be
// an individual note. Look for the melody coming back after eight bars.
export function notePulse(melody, spectral) {
  const { at, period } = spectral;
  const strength = (n) => at(period * n);
  if (
    strength(2) < 0.32 ||
    [0.25, 1 / 3, 2 / 3, 0.75].some((n) => strength(n) > 0.03)
  )
    return null;
  // In a slow polka the dominant pulse may already be the beat.
  // Check for a marked downbeat and a repeat after 8 or 16 two-beat bars.
  const accented = period >= 50 && strength(1) - strength(0.5) > 0.15;
  if (!accented && strength(0.5) > 0.03) return null;
  normalize(melody);
  const repeat = (notes) => recurrence(melody, (notes * period) / 5);
  if (accented && Math.max(repeat(16), repeat(32)) > 0.35)
    return { guess: "Polka", alternative: "Hornpipe", multiple: 1, weak: true };
  if (strength(0.5) > 0.03) return null;
  const compound = repeat(48);
  const duple = repeat(32);
  const straight = repeat(64);
  // A held ending can extend the phrase by a pair of notes.
  const extended = repeat(66);
  const strongest = Math.max(compound, duple, straight, extended);
  if (strongest < 0.16) return null;
  if (compound === strongest) {
    const accent = strength(3) - (strength(1) + strength(2)) / 2;
    const slide = accent > 0.1;
    return {
      guess: slide ? "Slide" : "Jig",
      alternative: slide ? "Jig" : "Slide",
      multiple: 3,
      weak: true,
    };
  }
  if (strength(2) - strength(1) > 0.21)
    return {
      guess: "Polka",
      alternative: "Reel",
      multiple: 2,
      weak: strongest < 0.3,
    };
  const held = extended > straight + 0.14;
  return {
    guess: held ? "Hornpipe" : "Reel",
    alternative: held ? "Reel" : "Hornpipe",
    multiple: 4,
    weak: true,
  };
}
