import { identify, classify, estimate } from "./analysis.mjs";
const $ = (id) => document.getElementById(id);
const audio = new Audio();
const worker = new Worker("./worker.mjs", { type: "module" });
const tracks = [];
let animation,
  current,
  position = 0,
  playing = false,
  loop,
  clock,
  lastBeat,
  synth,
  selected = 0;
const colors = ["#f8cc73", "#86c6b4", "#f6ab83", "#bbbded", "#a5d8a4"];
const time = (t) =>
  Math.floor(t / 60) + ":" + String(Math.floor(t % 60)).padStart(2, "0");
const rate = () => parseFloat($("speed").value);
const demoSections = [
  [
    "A",
    5.09,
    81.93,
    64,
    "7/8",
    "50 bars/min",
    "Listen for seven eighths grouped 3 + 2 + 2. The 32-bar tune repeats, alternating D and A centres.",
    [16, 16, 16, 16],
  ],
  [
    "B",
    82.67,
    190.66,
    54,
    "4/4",
    "120 BPM",
    "Two pickup bars lead into three 16-bar phrases and a four-bar wind-down.",
    [2, 16, 16, 16, 4],
  ],
  [
    "C",
    192.24,
    241.42,
    16,
    "4/4",
    "≈78 BPM",
    "The pace relaxes. Listen for the same eight bars twice.",
    [8, 8],
  ],
  [
    "D",
    241.44,
    270.6,
    12,
    "4/4",
    "84–121 BPM",
    "Eight bars over a D drone accelerate into four moving bars and a stop.",
    [8, 4],
  ],
  [
    "B′",
    270.65,
    307.6,
    19,
    "4/4",
    "120 BPM",
    "The earlier pulse returns. Listen for the break in bar 13 and the short final bar.",
    [8, 8, 3],
  ],
];
function grid(sections) {
  const bars = [];
  for (const [
    name,
    start,
    end,
    count,
    meter,
    tempo,
    note,
    phrases,
  ] of sections) {
    const boundary = (i) => {
      if (i === count) return end;
      if (name === "B′") return start + 2 * i;
      const x = i / count;
      return (
        start + (end - start) * (name === "D" ? x + 0.18 * x * (1 - x) : x)
      );
    };
    let phrase = 0,
      first = 0;
    for (let i = 0; i < count; i++) {
      if (i === first + (phrases?.[phrase] ?? 8)) {
        first = i;
        phrase++;
      }
      bars.push({
        name,
        start: boundary(i),
        end: boundary(i + 1),
        meter,
        tempo,
        note,
        phrase: phrase + 1,
        index: i + 1,
      });
    }
  }
  return bars;
}
const demo = {
  name: "Thunderberg",
  type: "Mixed metre",
  bpm: "Varies",
  count: 165,
  duration: 311.55,
  demo: true,
  sections: demoSections,
  bars: grid(demoSections),
};
function save(name, rows) {
  const csv = rows
    .map((row) =>
      row
        .map((value) => {
          let s = String(value ?? "");
          if (/^[=+@\-\t\r]/.test(s)) s = "'" + s;
          return '"' + s.replaceAll('"', '""') + '"';
        })
        .join(","),
    )
    .join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
function draw() {
  if (!current) return;
  const canvas = $("wave"),
    ctx = canvas.getContext("2d");
  const width = (canvas.width = Math.floor(canvas.clientWidth * 2));
  const values = current.waveform;
  const cursor = (position / current.duration) * width;
  const step = width / values.length;
  const stride = Math.max(1, Math.ceil(3 / step));
  for (let i = 0; i < values.length; i += stride) {
    const height = Math.max(2, values[i] ** 1.5 * 122);
    ctx.fillStyle = i * step < cursor ? "#ffcd68" : "#b4dacc";
    ctx.fillRect(i * step, 65 - height / 2, step * stride * 0.72, height);
  }
  ctx.fillStyle = "#fff";
  ctx.fillRect(cursor, 0, 3, 130);
}
function seek(t) {
  position = Math.max(0, Math.min(current.duration, t));
  if (current.file) audio.currentTime = position;
  clock = performance.now();
  lastBeat = "";
  update();
}
function update() {
  const i = current.bars.findLastIndex((b) => b.start <= position);
  const bar = current.bars[i];
  const active = bar && position < bar.end;
  selected = Math.max(0, i);
  $("time").textContent = time(position);
  $("seek").value = position;
  $("position").textContent = active
    ? [bar.name, "Bar " + bar.index, "Phrase " + bar.phrase]
        .filter(Boolean)
        .join(" · ")
    : !bar
      ? "Intro"
      : i === current.bars.length - 1
        ? "Ending"
        : "Transition";
  $("notes").textContent = active
    ? [bar.meter, bar.tempo, bar.note].filter(Boolean).join(" · ")
    : current.demo
      ? "Follow the rhythm map or select a section on the waveform."
      : "Outside the estimated grid";
  if (playing && !current.file && active) {
    const units = bar.meter === "7/8" ? 7 : 4;
    const beat = Math.floor(
      ((position - bar.start) / (bar.end - bar.start)) * units,
    );
    const key = i + "-" + beat;
    if (lastBeat !== key) {
      lastBeat = key;
      const osc = synth.createOscillator(),
        gain = synth.createGain();
      osc.frequency.value =
        beat === 0 ? 1100 : units === 7 && [3, 5].includes(beat) ? 850 : 520;
      gain.gain.value = 0.12;
      gain.gain.exponentialRampToValueAtTime(0.0001, synth.currentTime + 0.05);
      osc.connect(gain).connect(synth.destination);
      osc.start();
      osc.stop(synth.currentTime + 0.06);
    }
  }
  draw();
}
function frame(now) {
  if (!playing) return;
  position = current.file
    ? audio.currentTime
    : position + (Math.max(0, now - clock) / 1000) * rate();
  clock = now;
  if (loop && position >= loop.end) seek(loop.start);
  if (position >= current.duration || (current.file && audio.ended)) {
    stop();
    seek(0);
    return;
  }
  update();
  animation = requestAnimationFrame(frame);
}
function stop() {
  cancelAnimationFrame(animation);
  playing = false;
  audio.pause();
  $("play").textContent = current?.file ? "▶ Play" : "▶ Hear rhythm";
}
$("play").onclick = async () => {
  if (playing) return stop();
  if (current.file) {
    audio.playbackRate = rate();
    try {
      await audio.play();
    } catch {
      $("notice").textContent = "This browser cannot play this file.";
      return;
    }
  } else {
    synth ??= new AudioContext();
    await synth.resume();
    if (position < 5) seek(5.09);
  }
  playing = true;
  $("play").textContent = "Ⅱ Pause";
  clock = performance.now();
  animation = requestAnimationFrame(frame);
};
$("speed").onchange = () => (audio.playbackRate = rate());
function unloop() {
  loop = null;
  $("loop").setAttribute("aria-pressed", "false");
}
$("loop").onclick = () => {
  if (loop) return unloop();
  const bar = current.bars[selected];
  const group = current.bars.filter(
    (b) => b.name === bar.name && b.phrase === bar.phrase,
  );
  loop = { start: group[0].start, end: group.at(-1).end };
  $("loop").setAttribute("aria-pressed", "true");
  seek(loop.start);
};
function move(t) {
  unloop();
  seek(t);
}
$("prev").onclick = () => move(current.bars[Math.max(0, selected - 1)].start);
$("next").onclick = () =>
  move(current.bars[Math.min(current.bars.length - 1, selected + 1)].start);
$("seek").oninput = (e) => move(+e.target.value);
window.onresize = draw;
$("barsCSV").onclick = () =>
  save(current.name + "-bars.csv", [
    ["Section", "Bar", "Phrase", "Start (s)", "End (s)", "Meter"],
    ...current.bars.map((b) => [
      b.name,
      b.index,
      b.phrase,
      b.start.toFixed(3),
      b.end.toFixed(3),
      b.meter,
    ]),
  ]);

function show(track) {
  current = track;
  stop();
  unloop();
  if (audio.src) URL.revokeObjectURL(audio.src);
  audio.removeAttribute("src");
  if (track.file) audio.src = URL.createObjectURL(track.file);
  $("card").hidden = false;
  $("artist").textContent = track.demo
    ? "Austral   /   Thylacine   ·   Annotated demo"
    : track.ref
      ? "Matt Cunningham   /   Volume " + track.ref.volume
      : "Audio estimate";
  $("title").textContent = track.name;
  $("stats").replaceChildren();
  const stats = [
    ["Rhythm", track.type],
    ["Tempo", track.bpm + (track.demo ? "" : " BPM")],
    [track.demo ? "Bars" : "Est. bars", track.count],
  ];
  if (track.demo) stats.push(["Sections", 5]);
  if (track.reference) stats.push(["Reference bars", track.reference]);
  for (const [label, value] of stats) {
    const block = document.createElement("div");
    for (const [tag, text] of [
      ["span", label],
      ["b", value],
    ]) {
      const el = document.createElement(tag);
      el.textContent = text;
      block.append(el);
    }
    $("stats").append(block);
  }
  $("sections").replaceChildren();
  let end = 0;
  for (const [i, [name, start, finish, count]] of track.sections.entries()) {
    const s = document.createElement("span");
    s.style.width = ((finish - start) / track.duration) * 100 + "%";
    s.style.marginLeft = ((start - end) / track.duration) * 100 + "%";
    s.style.background = colors[i % colors.length];
    s.textContent = name || count + " bars";
    $("sections").append(s);
    end = finish;
  }
  $("duration").textContent = time(track.duration);
  $("seek").max = track.duration;
  $("support").hidden = !track.demo;
  $("bandcamp").replaceChildren();
  if (track.demo) {
    const player = document.createElement("iframe");
    player.src =
      "https://bandcamp.com/EmbeddedPlayer/track=1361887565/size=small/bgcol=ffffff/linkcol=10493b/transparent=true/";
    player.title = "Thunderberg by Austral on Bandcamp";
    $("bandcamp").append(player);
  }
  $("notice").textContent = track.demo
    ? "The Bandcamp player runs independently. " +
      (track.file
        ? "Play follows your local recording."
        : "Hear rhythm plays the annotated click track. Choose your own Thunderberg MP3 for synchronised playback.")
    : track.ref
      ? "Catalogue match · " +
        track.ref.title +
        " · Audio prediction: " +
        track.guess
      : "Estimated at two pulses per bar. A question mark indicates an uncertain rhythm.";
  tracks.forEach((t) => t.row.classList.toggle("active", t === track));
  seek(track.demo ? 5.09 : 0);
}
$("demo").onclick = () => {
  show(demo);
  $("card").scrollIntoView({ block: "center" });
};
async function load(name) {
  const response = await fetch(name + ".json");
  if (!response.ok) throw Error("Could not load " + name);
  return response.json();
}
const models = Promise.all([load("catalog"), load("forest")]);
async function analyse(file) {
  const decoder = new OfflineAudioContext(1, 1, 8000);
  const buffer = await decoder.decodeAudioData(await file.arrayBuffer());
  const mono = new Float32Array(buffer.length);
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const signal = buffer.getChannelData(ch);
    for (let i = 0; i < signal.length; i++)
      mono[i] += signal[i] / buffer.numberOfChannels;
  }
  const result = await new Promise((resolve, reject) => {
    worker.onmessage = (e) =>
      e.data.error ? reject(Error(e.data.error)) : resolve(e.data);
    worker.onerror = () => reject(Error("Analysis worker failed"));
    worker.postMessage(mono, [mono.buffer]);
  });
  const [catalog, forest] = await models;
  const ref = identify(result, catalog);
  if (ref?.demo) return { ...demo, file, name: file.name };
  const { guess, weak } = classify(result, forest);
  const namedType = ref?.title
    .match(/\b(Reel|Jig|Slide|Polka|Hornpipe|Waltz|Mazurka|Schottische)s?\b/g)
    ?.at(-1)
    .replace(/s$/, "");
  const type = ref?.type || namedType || guess + (weak ? " ?" : "");
  const count = estimate(result);
  const bpm = +(6000 / result.period).toFixed(1);
  const reference = ref?.total
    ? ref.total + " total"
    : ref?.round
      ? ref.round +
        " per round" +
        (ref.lead ? " + " + ref.lead + " lead-in" : "")
      : "";
  const meter = {
    Reel: "4/4",
    Jig: "6/8",
    Polka: "2/4",
    Hornpipe: "4/4",
    Slide: "12/8",
  }[type.replace(" ?", "")];
  const sections = [
    [
      "",
      result.start,
      result.end,
      count,
      meter,
      bpm + " BPM",
      "Eight-bar phrase grid",
    ],
  ];
  const bars = grid(sections);
  if (result.boundaries) {
    bars.forEach((bar, i) => {
      bar.start = result.boundaries[i];
      bar.end = result.boundaries[i + 1];
    });
  }
  return {
    ...result,
    file,
    name: file.name,
    guess,
    type,
    bpm,
    count,
    ref,
    reference,
    sections,
    bars,
  };
}
function add(track) {
  const row = $("list").insertRow();
  track.row = row;
  tracks.push(track);
  const cell = row.insertCell();
  if (track.error) cell.textContent = track.name;
  else {
    const button = document.createElement("button");
    button.textContent = track.name;
    button.onclick = () => {
      show(track);
      $("card").scrollIntoView({ block: "nearest" });
    };
    cell.append(button);
  }
  for (const value of [
    track.error || track.type,
    track.bpm,
    track.count,
    track.reference,
  ])
    row.insertCell().textContent = value || "—";
}
$("csv").onclick = () =>
  save("ceili.csv", [
    [
      "Recording",
      "Rhythm",
      "BPM",
      "Estimated bars",
      "Reference bars",
      "Audio prediction",
      "Source",
      "Error",
    ],
    ...tracks.map((t) => [
      t.name,
      t.type,
      t.bpm,
      t.count,
      t.reference,
      t.guess,
      t.ref?.title,
      t.error,
    ]),
  ]);
const supported = (name) =>
  /\.(mp3|webm|wav|ogg|flac|m4a)$/i.test(name) &&
  !/(^|\/)(__MACOSX|\._)/.test(name);
async function* entries(file) {
  if (!/\.zip$/i.test(file.name)) {
    if (supported(file.name)) yield file;
    return;
  }
  const raw = new Uint8Array(await file.arrayBuffer());
  const names = [];
  fflate.unzipSync(raw, {
    filter: (entry) => {
      if (supported(entry.name)) names.push(entry.name);
      return false;
    },
  });
  for (const name of names) {
    try {
      const files = fflate.unzipSync(raw, {
        filter: (entry) => {
          if (entry.name !== name) return false;
          if (entry.originalSize > 256 * 1024 * 1024)
            throw Error("Track exceeds 256 MB");
          return true;
        },
      });
      yield new File([files[name]], name);
    } catch (error) {
      yield { name, error: error.message };
    }
  }
}
let busy = false;
async function run(files) {
  if (busy || !files.length) return;
  busy = true;
  $("files").disabled = true;
  tracks.length = 0;
  $("list").replaceChildren();
  $("batch").hidden = false;
  let succeeded = 0;
  try {
    for (const file of files) {
      $("status").textContent = "Reading " + file.name;
      try {
        for await (const entry of entries(file)) {
          $("status").textContent =
            "Analysing track " + (tracks.length + 1) + " · " + entry.name;
          try {
            if (entry.error) throw Error(entry.error);
            const track = await analyse(entry);
            add(track);
            if (++succeeded === 1) show(track);
          } catch (error) {
            add({ name: entry.name, error: error.message });
          }
        }
      } catch (error) {
        add({ name: file.name, error: "ZIP error · " + error.message });
      }
    }
    $("status").textContent = tracks.length
      ? succeeded + " of " + tracks.length + " analysed locally."
      : "No supported audio files found.";
    $("batch").hidden = !tracks.length;
  } finally {
    busy = false;
    $("files").disabled = false;
    $("files").value = "";
  }
}
$("files").onchange = (e) => run([...e.target.files]);
window.ondragover = (e) => {
  e.preventDefault();
  $("drop").classList.add("drag");
};
window.ondragleave = () => $("drop").classList.remove("drag");
window.ondrop = (e) => {
  e.preventDefault();
  $("drop").classList.remove("drag");
  run([...e.dataTransfer.files]);
};
demo.waveform = await load("wave");
if (!busy && !tracks.length) show(demo);
