import test from "node:test";
import assert from "node:assert/strict";
import { fullLead } from "../docs/lead.mjs";
import { scoreBars, abcText, midi } from "../docs/notation.mjs";
import { phrasing, articulation } from "../docs/phrasing.mjs";
import { readFileSync } from "node:fs";

test("transcribe generated notes with no reference recording", () => {
  assert.deepEqual(fullLead(new Float32Array(8000)), []);
  const signal = Float32Array.from({ length: 16000 }, (_, i) =>
    Math.sin(
      ((i * 2 * Math.PI) / 8000) *
        [440, 493.88, 523.25, 587.33][Math.floor(i / 4000)],
    ),
  );
  const notes = fullLead(signal);
  assert.deepEqual(
    notes.map((n) => n[2]),
    [69, 71, 72, 74],
  );
  notes.forEach(([t], i) => assert.ok(Math.abs(t - i / 2) < 0.03));
  assert.equal(String.fromCharCode(...midi(notes).slice(0, 4)), "MThd");
});
test("timing estimate ignores the entire pitch sequence", () => {
  const a = Array.from({ length: 160 }, (_, i) => [
    i * 0.25,
    0.2,
    60 + (i % 12),
    0.1,
  ]);
  const b = a.map(([t, d, , s]) => [t, d, 73, s]);
  const features = (notes) => phrasing(notes, 0.5).concat(articulation(notes));
  assert.deepEqual(features(a), features(b));
  const model = JSON.parse(
    readFileSync(new URL("../docs/phrasing.json", import.meta.url)),
  );
  assert.equal(features(a).length, model.weights[0].length);
  assert.ok(features(a).every(Number.isFinite));
});
test("pair slide pulses and tie long notes across beat groups", () => {
  const grid = [0, 1].map((start) => ({
    start,
    end: start + 1,
    meter: "12/8",
  }));
  const notes = [[0, 5 / 6, 66, 0.5]];
  const bars = scoreBars(notes, grid, "", "D");
  assert.equal(bars.length, 1);
  assert.match(abcText(bars, "D"), /F3- F2z z3 z3/);
  assert.equal(scoreBars(notes, grid, "6/8", "C").length, 2);
});
