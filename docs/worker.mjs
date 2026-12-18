import { measure } from "./analysis.mjs";
self.onmessage = ({ data }) => {
  try {
    postMessage(measure(data));
  } catch (error) {
    postMessage({ error: error.message });
  }
};
