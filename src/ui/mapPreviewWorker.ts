/** Makes the New Game screen's map previews off the main thread (Phase 110). */
import { makeMapPreview, type MapPreviewOptions } from "./mapPreview";

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<{ id: number; options: MapPreviewOptions }>) => void) | null;
  postMessage: (data: unknown) => void;
};
scope.onmessage = (e) => {
  scope.postMessage({ id: e.data.id, preview: makeMapPreview(e.data.options) });
};
