import { measure } from "./analysis.mjs";
import { transcribe, fullLead } from "./lead.mjs";
import { phrasing, articulation } from "./phrasing.mjs";
self.onmessage = ({ data }) => {
  try {
    if (data.score) return postMessage(fullLead(data.score));
    const result = measure(data);
    const { notes } = transcribe(data.subarray(0, 60 * 8000));
    if (notes.length >= 24 && !result.parts.length) {
      result.timing = phrasing(notes, result.features[0] / 100).concat(
        articulation(notes),
      );
    }
    postMessage(result);
  } catch (error) {
    postMessage({ error: error.message });
  }
};
