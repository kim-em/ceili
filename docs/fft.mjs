// Reusable radix-two FFT with a centred Hann window. Buffers are reused per frame.
export function analyser(size, width = size) {
  const bits = Math.log2(size);
  const windowing = Float64Array.from(
    { length: width },
    (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / width),
  );
  const cos = Array.from({ length: size }, (_, i) =>
    Math.cos((2 * Math.PI * i) / size),
  );
  const sin = Array.from({ length: size }, (_, i) =>
    Math.sin((2 * Math.PI * i) / size),
  );
  const reversed = windowing.map((_, i) =>
    parseInt(i.toString(2).padStart(bits, "0").split("").reverse().join(""), 2),
  );

  const real = new Float64Array(size),
    imag = new Float64Array(size);
  return (samples, center) => {
    const offset = center - width / 2;
    real.fill(0);
    for (let i = 0; i < width; i++)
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

    return { real, imag };
  };
}
