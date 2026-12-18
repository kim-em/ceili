// All notes are [start seconds, duration seconds, MIDI pitch, attack].
// The notation grid is for display only. It never feeds the rhythm classifier.
const signatures = { C: 0, G: 1, D: 2, A: 3, E: 4, F: -1, Bb: -2, Eb: -3 };
const order = "FCGDAEB";
function signature(key) {
  const count = signatures[key];
  return Object.fromEntries(
    [...order].map((l, i) => [l, i < count ? 1 : i >= 7 + count ? -1 : 0]),
  );
}
function spell(midi, key) {
  const pc = midi % 12;
  const flats = signatures[key] < 0;
  const letter = (flats ? "CDDEEFGGAABB" : "CCDDEFFGGAAB")[pc];
  const delta = pc - [0, 2, 4, 5, 7, 9, 11]["CDEFGAB".indexOf(letter)];
  const octave = Math.floor(midi / 12) - 5;
  const note =
    octave >= 1
      ? letter.toLowerCase() + "'".repeat(octave - 1)
      : letter + ",".repeat(-octave);
  return { letter, delta, note };
}
export function keyFor(notes) {
  let best = Infinity,
    guess = "C";
  for (const key of Object.keys(signatures)) {
    const sig = signature(key);
    let cost = Math.abs(signatures[key]) * 0.05;
    for (const [, dur, p] of notes) {
      const { letter, delta } = spell(p, key);
      if (delta !== sig[letter]) cost += dur;
    }
    if (cost < best) {
      best = cost;
      guess = key;
    }
  }
  return guess;
}
function writeBar(events, key, group) {
  const sig = signature(key),
    state = {};
  let output = "",
    slot = 0;
  for (const [pitch, length] of events) {
    let left = length;
    while (left) {
      if (slot && slot % group === 0) output += " ";
      const part = Math.min(left, group - (slot % group));
      if (!pitch) output += "z";
      else {
        const { note, letter, delta } = spell(pitch, key);
        if ((state[note] ?? sig[letter]) !== delta) {
          output += delta === 1 ? "^" : delta === -1 ? "_" : "=";
          state[note] = delta;
        }
        output += note;
      }
      if (part > 1) output += part;
      left -= part;
      if (left && pitch) output += "-";
      slot += part;
    }
  }
  return output + " |";
}
export function scoreBars(notes, bars, override, key) {
  const out = [];
  let first = 0;
  for (let i = 0; i < bars.length; i++) {
    const { start, name } = bars[i];
    let end = bars[i].end;
    let meter = override || bars[i].meter || "4/4";
    // The dance counter groups slides in two-pulse units. Pair them for 12/8.
    if (meter === "12/8") {
      if (bars[i + 1]?.name === name) end = bars[++i].end;
      else meter = "6/8";
    }
    const slots = { "4/4": 8, "2/4": 4, "6/8": 6, "7/8": 7, "12/8": 12 }[meter];
    const step = (end - start) / slots;
    const events = [];
    let last = -1;
    for (let j = 0; j < slots; j++) {
      const a = start + j * step,
        b = a + step;
      while (first < notes.length && notes[first][0] + notes[first][1] <= a)
        first++;
      let chosen = -1,
        best = step * 0.22;
      for (let k = first; k < notes.length && notes[k][0] < b; k++) {
        const [t, d] = notes[k];
        const overlap = Math.min(t + d, b) - Math.max(a, t);
        if (overlap > best) {
          best = overlap;
          chosen = k;
        }
      }
      if (events.length && chosen === last) events.at(-1)[1]++;
      else events.push([notes[chosen]?.[2] || 0, 1]);
      last = chosen;
    }
    const group = meter.endsWith("/8") ? 3 : meter === "2/4" ? 2 : 4;
    out.push({ start, end, meter, name, abc: writeBar(events, key, group) });
  }
  return out;
}
export function abcText(bars, key, title = "", perLine = 4) {
  const header = ["X:1"];
  if (title)
    header.push("T:" + title.replace(/[\r\n\[\]%\\]/g, " ").slice(0, 120));
  header.push("M:" + bars[0].meter, "L:1/8", "K:" + key);
  let line = "",
    count = 0;
  for (const [i, b] of bars.entries()) {
    if (i && b.meter !== bars[i - 1].meter) {
      if (line) header.push(line);
      header.push("M:" + b.meter);
      line = "";
      count = 0;
    }
    line += b.abc + " ";
    if (++count === perLine) {
      header.push(line.trim());
      line = "";
      count = 0;
    }
  }
  if (line) header.push(line.trim());
  return header.join("\n").trimEnd() + "]\n";
}

// Type 0 MIDI at 120 quarters/minute and 500 ticks per quarter = 1 ms.
export function midi(notes) {
  const events = [0, 255, 81, 3, 7, 161, 32];
  let clock = 0;
  function delta(time) {
    let n = Math.max(clock, Math.round(time * 1000)) - clock;
    clock += n;
    const bytes = [n & 127];
    while ((n >>= 7)) bytes.unshift(128 | (n & 127));
    events.push(...bytes);
  }
  for (const [t, d, p, a] of notes) {
    delta(t);
    events.push(144, p, Math.min(115, 55 + Math.round(a * 180)));
    delta(t + d);
    events.push(128, p, 0);
  }
  events.push(0, 255, 47, 0);
  const n = events.length;
  return new Uint8Array([
    77,
    84,
    104,
    100,
    0,
    0,
    0,
    6,
    0,
    0,
    0,
    1,
    1,
    244,
    77,
    84,
    114,
    107,
    n >>> 24,
    n >>> 16,
    n >>> 8,
    n,
    ...events,
  ]);
}
