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
export function spectralFlux(samples) {
  const real = new Float64Array(size),
    imag = new Float64Array(size);
  const previous = new Float64Array(size / 2);
  const flux = new Float32Array(Math.floor(samples.length / 80));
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
  }
  return flux;
}
