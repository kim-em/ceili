import { identify, classify, estimate } from "./analysis.mjs";
const $ = (id) => document.getElementById(id);
const audio = new Audio();
const tracks = [];
let animation,
  current,
  position = 0,
  playing = false,
  loop,
  selected = 0;
const colors = ["#f8cc73", "#86c6b4", "#f6ab83", "#bbbded", "#a5d8a4"];
const time = (t) =>
  Math.floor(t / 60) + ":" + String(Math.floor(t % 60)).padStart(2, "0");
const rate = () => parseFloat($("speed").value);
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
    rhythm,
  ] of sections) {
    for (let i = 0; i < count; i++)
      bars.push({
        name,
        meter,
        tempo,
        note,
        rhythm,
        start: start + ((end - start) * i) / count,
        end: start + ((end - start) * (i + 1)) / count,
        phrase: Math.floor(i / 8) + 1,
        index: i + 1,
      });
  }
  return bars;
}
function save(name, rows) {
  const csv = rows
    .map((row) =>
      row
        .map((value) => {
          let s = String(value ?? "");
          if (typeof value === "string" && /^[=+@\-\t\r]/.test(s)) s = "'" + s;
          return '"' + s.replaceAll('"', '""') + '"';
        })
        .join(","),
    )
    .join("\r\n");
  download(name, csv, "text/csv");
}
function download(name, data, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type }));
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
  audio.currentTime = position;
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
    ? [bar.rhythm, bar.meter, bar.tempo, bar.note].filter(Boolean).join(" · ")
    : "Outside the estimated grid";
  draw();
}
function frame() {
  if (!playing) return;
  position = audio.currentTime;
  if (playingPage && position >= playingPage.end) {
    stop();
    seek(position);
    return;
  }
  if (loop && position >= loop.end) seek(loop.start);
  if (position >= current.duration || audio.ended) {
    stop();
    seek(0);
    return;
  }
  update();
  animation = requestAnimationFrame(frame);
}
function stop() {
  playingPage = null;
  $("original").textContent = "▶ Hear recording";
  cancelAnimationFrame(animation);
  playing = false;
  audio.pause();
  $("play").textContent = "▶ Play";
}
$("play").onclick = async () => {
  stopSynth();
  if (playing) return stop();
  audio.playbackRate = rate();
  try {
    await audio.play();
  } catch {
    $("notice").textContent = "This browser cannot play this file.";
    return;
  }
  playing = true;
  $("play").textContent = "Ⅱ Pause";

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
  if (playingPage) stop();
  stopSynth();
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
    ["Section", "Bar", "Phrase", "Start (s)", "End (s)", "Meter", "Rhythm"],
    ...current.bars.map((b) => [
      b.name,
      b.index,
      b.phrase,
      b.start.toFixed(3),
      b.end.toFixed(3),
      b.meter,
      b.rhythm,
    ]),
  ]);

function show(track) {
  resetScore();
  current = track;
  renderOpinion();
  stop();
  unloop();
  if (audio.src) URL.revokeObjectURL(audio.src);
  audio.removeAttribute("src");
  if (track.file) audio.src = URL.createObjectURL(track.file);
  $("card").hidden = false;
  $("artist").textContent = track.demo
    ? "Austral   /   Thylacine   ·   Live analysis"
    : track.ref
      ? "Matt Cunningham   /   Volume " + track.ref.volume
      : "Audio estimate";
  $("title").textContent = track.name;
  $("lead").hidden = false;
  $("timing").textContent = track.timingType
    ? "Rhythm from note timing · " + track.timingType
    : "Single-line transcription";

  $("stats").replaceChildren();
  const stats = [
    ["Rhythm", track.type],
    ["Tempo", track.bpm + (typeof track.bpm === "number" ? " BPM" : "")],
    ["Est. bars", track.count],
  ];
  if (track.sections.length > 1)
    stats.push(["Sections", track.sections.length]);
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
    const firstBar = track.bars.find((bar) => bar.name === name);
    if (name && firstBar && (finish - start) / track.duration > 0.14)
      s.textContent = name + " · " + (firstBar.rhythm || firstBar.meter);
    $("sections").append(s);
    end = finish;
  }
  $("duration").textContent = time(track.duration);
  $("seek").max = track.duration;
  $("support").hidden = !track.demo;
  $("notice").textContent = track.ref
    ? "Catalogue match · " +
      track.ref.title +
      (track.ref.type ? " · Listed rhythm: " + track.ref.type : "") +
      (track.ref.total && track.count !== track.ref.total
        ? " · Estimate is " +
          Math.abs(track.count - track.ref.total) +
          " bars " +
          (track.count > track.ref.total ? "longer" : "shorter") +
          " than the reference."
        : "")
    : track.parts.length
      ? "Estimated section boundaries and metres. Select the waveform to check them by ear."
      : "";
  if (track.alternative)
    $("notice").textContent = (
      "This could also be a " +
      track.alternative.toLowerCase() +
      ". " +
      $("notice").textContent
    ).trim();
  tracks.forEach((t) => t.row.classList.toggle("active", t === track));
  seek(0);
}
let request = 0;
async function showDemo() {
  stopComparison();
  const id = ++request;
  $("status").textContent = "Analysing Thunderberg in your browser…";
  try {
    const response = await fetch("thunderberg.mp3");
    if (!response.ok) throw Error("Audio unavailable");
    const track = await analyse(
      new File([await response.blob()], "Thunderberg", { type: "audio/mpeg" }),
    );
    if (id !== request) return;
    show({ ...track, demo: true });
    $("status").textContent =
      "Music stays in your browser. No uploads to a server.";
  } catch (error) {
    if (id === request)
      $("status").textContent = "Demo unavailable. " + error.message;
  }
}
$("demo").onclick = async () => {
  if (!busy) {
    await showDemo();
    $("card").scrollIntoView({ block: "center" });
  }
};
async function load(name) {
  const response = await fetch(name + ".json");
  if (!response.ok) throw Error("Could not load " + name);
  return response.json();
}
let timingModel;
const models = Promise.all([load("catalog"), load("model")]);
async function analyse(file, score = false) {
  const decoder = new OfflineAudioContext(1, 1, 8000);
  const buffer = await decoder.decodeAudioData(await file.arrayBuffer());
  const mono = new Float32Array(buffer.length);
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const signal = buffer.getChannelData(ch);
    for (let i = 0; i < signal.length; i++)
      mono[i] += signal[i] / buffer.numberOfChannels;
  }
  const worker = new Worker("./worker.mjs", { type: "module" });
  const result = await new Promise((resolve, reject) => {
    worker.onmessage = (e) =>
      e.data.error ? reject(Error(e.data.error)) : resolve(e.data);
    worker.onerror = () => reject(Error("Analysis worker failed"));
    worker.postMessage(score ? { score: mono } : mono, [mono.buffer]);
  }).finally(() => worker.terminate());
  if (score) return result;
  let timingType = "";
  if (result.timing) {
    try {
      timingModel ??= load("phrasing");
      const t = classify(
        { features: result.timing, relativeTiming: true },
        await timingModel,
      );
      timingType = t.guess + (t.weak ? " ?" : "");
    } catch {
      timingModel = null;
    }
  }
  const [catalog, model] = await models;
  const ref = identify(result, catalog);
  const prediction = classify(result, model);
  const parts = result.parts;
  const meters = new Set(parts.map((p) => p.meter));
  const guess = parts.length
    ? meters.size > 1
      ? "Mixed metre"
      : parts[0].meter
    : prediction.guess;
  const type = guess + (!parts.length && prediction.weak ? " ?" : "");
  const count = parts.length
    ? parts.reduce((sum, p) => sum + p.count, 0)
    : estimate(result);
  const bpm = parts.length
    ? parts.length > 1
      ? "Varies"
      : parts[0].tempo
    : +(6000 / result.period).toFixed(1);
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
  };
  const danceSet = meters.has("6/8") && !meters.has("7/8");
  const sections = parts.length
    ? parts.map((p, i) => {
        const rhythm = danceSet
          ? classify(
              p,
              model,
              p.meter === "6/8"
                ? ["Jig", "Slide"]
                : ["Reel", "Polka", "Hornpipe"],
            )
          : null;
        return [
          String.fromCharCode(65 + (i % 26)),
          p.start,
          p.end,
          p.count,
          meter[rhythm?.guess] || p.meter,
          p.tempo,
          p.count +
            " estimated bars" +
            (rhythm?.weak ? " · Possibly " + rhythm.alternative : ""),
          rhythm ? rhythm.guess + (rhythm.weak ? " ?" : "") : "",
        ];
      })
    : [
        [
          "",
          result.start,
          result.end,
          count,
          meter[guess],
          bpm + " BPM",
          "Eight-bar phrase grid",
          type,
        ],
      ];
  const bars = grid(sections);
  if (!parts.length && result.boundaries) {
    bars.forEach((bar, i) => {
      bar.start = result.boundaries[i];
      bar.end = result.boundaries[i + 1];
    });
  }
  return {
    ...result,
    timingType,
    file,
    name: file.name,
    guess,
    alternative: !parts.length && prediction.weak ? prediction.alternative : "",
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
    track.timingType,
  ])
    row.insertCell().textContent = value || "—";
  track.mertCell = row.insertCell();
  track.mertCell.hidden = $("mertHeading").hidden;
  track.mertCell.textContent = "—";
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
      "Listed rhythm",
      "Estimated minus full reference (bars)",
      "Alternative rhythm",
      "Section rhythms",
      "MERT + rhythm",
      "Rhythm from note timing",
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
      t.ref?.type,
      t.ref?.total ? t.count - t.ref.total : "",
      t.alternative,
      t.parts?.length ? t.sections.map((s) => s[7] || s[4]).join(" → ") : "",
      t.mert,
      t.timingType,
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
  request++;
  stopComparison();
  $("mertHeading").hidden = true;
  $("compare").hidden = true;
  resetScore();
  $("lead").hidden = true;
  busy = true;
  $("demo").disabled = true;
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
    if (succeeded) renderOpinion();
    $("demo").disabled = false;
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

let comparison, engine;
function renderOpinion() {
  $("compare").hidden = busy;
  $("opinion").textContent = current.mert
    ? "MERT suggests " + current.mert.toLowerCase() + "."
    : current.duration < 17
      ? "Choose a track at least 17 seconds long."
      : "";
  $("mertOne").disabled =
    !!comparison || !!current.mert || current.duration < 17;
  $("mertAll").hidden = tracks.length < 2 || current.demo;
  $("mertAll").disabled =
    !!comparison ||
    !tracks.some((t) => !t.error && !t.mert && t.duration >= 17);
  $("mertStop").hidden = !comparison;
}
function stopComparison() {
  if (comparison) {
    comparison.abort();
    engine?.cancel();
    comparison = null;
  }
  $("mertStatus").textContent = "";
  if (current) renderOpinion();
}
async function compare(list) {
  const queue = list.filter((t) => !t.error && !t.mert && t.duration >= 17);
  if (comparison || !queue.length) return;
  comparison = new AbortController();
  const { signal } = comparison;
  renderOpinion();
  let skipped = 0;
  try {
    engine = await import("./compare.mjs");
    for (const [i, track] of queue.entries()) {
      if (signal.aborted) return;
      $("mertStatus").textContent =
        "Running MERT · " +
        (i + 1) +
        " of " +
        queue.length +
        " · " +
        track.name;
      const result = await engine.predict(track.file, signal, track.features);
      if (signal.aborted) return;
      if (!result) {
        skipped++;
        continue;
      }
      track.mert = result;
      if (track.mertCell) {
        if ($("mertHeading").hidden) {
          $("mertHeading").hidden = false;
          tracks.forEach((t) => (t.mertCell.hidden = false));
        }
        track.mertCell.textContent = result;
      }
      renderOpinion();
    }
    $("mertStatus").textContent = skipped
      ? skipped + " silent or incomplete excerpts skipped."
      : "";
  } catch {
    if (!signal.aborted)
      $("mertStatus").textContent =
        "MERT unavailable. Try again or use the standard estimate.";
  } finally {
    if (!signal.aborted) {
      comparison = null;
      renderOpinion();
    }
  }
}
$("mertOne").onclick = () => compare([current]);
$("mertAll").onclick = () => compare(tracks);
$("mertStop").onclick = stopComparison;

import { abcText, scoreBars, keyFor, midi } from "./notation.mjs";
let renderer,
  scoreJob = 0,
  line,
  measures,
  page = 0,
  playingPage,
  preview,
  context;
function stopSynth() {
  if (preview) preview.disconnect();
  preview = null;
  $("listen").textContent = "▶ Hear melody";
}
function resetScore() {
  scoreJob++;
  stopSynth();
  if (playingPage) stop();
  $("sheet").hidden = true;
  $("transcribe").disabled = false;
  $("transcribe").textContent = "Extract score";
  $("scoreStatus").textContent = "";
  $("staff").replaceChildren();
  line = measures = null;
  page = 0;
}
function pageBars() {
  return measures.slice(page * 8, page * 8 + 8);
}
function showPage(n) {
  stopSynth();
  if (playingPage) stop();
  page = Math.min(Math.max(0, n), Math.ceil(measures.length / 8) - 1);
  const bars = pageBars();
  $("pageInfo").textContent =
    "Measures " +
    (page * 8 + 1) +
    "–" +
    (page * 8 + bars.length) +
    " · " +
    time(bars[0].start);
  $("backPage").disabled = page === 0;
  $("forwardPage").disabled = page * 8 + 8 >= measures.length;
  const narrow = $("staff").clientWidth < 560;
  const abc = abcText(bars, $("scoreKey").value, "", narrow ? 2 : 4);
  window.ABCJS.renderAbc("staff", abc, {
    responsive: "resize",
    staffwidth: narrow ? 440 : 820,
    paddingtop: 6,
    paddingbottom: 6,
    add_classes: true,
  });
}
function atTime(t) {
  return Math.floor(
    Math.max(
      0,
      measures.findLastIndex((b) => b.start <= t),
    ) / 8,
  );
}
function updateScore(t) {
  measures = scoreBars(
    line,
    current.bars,
    $("scoreMeter").value,
    $("scoreKey").value,
  );
  showPage(atTime(t));
}
$("transcribe").onclick = async () => {
  if (line) {
    resetScore();
    return;
  }
  const id = ++scoreJob;
  $("transcribe").disabled = true;
  $("scoreStatus").textContent = "Tracing the melody locally…";
  try {
    renderer ??= import("./abcjs.js");
    const [notes] = await Promise.all([analyse(current.file, true), renderer]);
    if (id !== scoreJob) return;
    if (!notes.length) throw Error("No notes detected");
    line = notes;
    $("scoreKey").value = keyFor(line);
    $("scoreMeter").value = "";
    $("sheet").hidden = false;
    $("scoreStatus").textContent =
      notes.length + " estimated notes · " + time(current.duration);
    $("transcribe").textContent = "Close score";
    updateScore(position);
  } catch (err) {
    if (id !== scoreJob) return;
    resetScore();
    $("scoreStatus").textContent = "Could not extract a score. " + err.message;
  }
  if (id === scoreJob) $("transcribe").disabled = false;
};
$("scoreKey").onchange = $("scoreMeter").onchange = () =>
  updateScore(pageBars()[0].start);
$("backPage").onclick = () => showPage(page - 1);
$("forwardPage").onclick = () => showPage(page + 1);
$("fromCursor").onclick = () => showPage(atTime(position));
$("abcFile").onclick = () =>
  download(
    current.name + ".abc",
    abcText(measures, $("scoreKey").value, current.name),
    "text/plain",
  );
$("midiFile").onclick = () =>
  download(current.name + ".mid", midi(line), "audio/midi");
$("noteFile").onclick = () =>
  save(current.name + "-notes.csv", [
    ["Start (s)", "Duration (s)", "MIDI note", "Attack"],
    ...line.map(([t, d, p, a]) => [
      t.toFixed(3),
      d.toFixed(3),
      p,
      a.toFixed(4),
    ]),
  ]);
$("original").onclick = async () => {
  if (playingPage) {
    stop();
    return;
  }
  const bars = pageBars();
  stop();
  move(bars[0].start);
  playingPage = bars.at(-1);
  $("original").textContent = "■ Stop recording";
  await $("play").onclick();
  if (!playing) stop();
};
$("listen").onclick = async () => {
  if (preview) {
    stopSynth();
    return;
  }
  stop();
  context ??= new AudioContext();
  const gain = context.createGain();
  gain.gain.value = 0.11;
  preview = gain;
  gain.connect(context.destination);
  $("listen").textContent = "■ Stop melody";
  await context.resume();
  if (preview !== gain) return;
  const bars = pageBars(),
    left = bars[0].start,
    right = bars.at(-1).end;
  const base = context.currentTime + 0.03,
    speed = rate();
  for (const [t, d, p, accent] of line) {
    if (t >= right || t + d <= left) continue;
    const start = base + Math.max(0, t - left) / speed;
    const end = base + (Math.min(right, t + d) - left) / speed;
    const tone = context.createOscillator(),
      env = context.createGain();
    tone.type = "triangle";
    tone.frequency.value = 440 * 2 ** ((p - 69) / 12);
    env.gain.setValueAtTime(0, start);
    env.gain.linearRampToValueAtTime(
      0.55 + Math.min(0.45, accent),
      Math.min(end, start + 0.01),
    );
    env.gain.linearRampToValueAtTime(0, end + 0.008);
    tone.connect(env).connect(gain);
    tone.start(start);
    tone.stop(end + 0.01);
  }
  setTimeout(
    () => {
      if (preview === gain) stopSynth();
    },
    (1000 * (right - left)) / speed + 100,
  );
};
showDemo();
