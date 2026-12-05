import "@okaybox/contracts";
// Bundled, so the renderer loads no fonts from the network: Inter for the UI, Geist Mono for code.
import "@fontsource-variable/geist-mono";
import "@fontsource-variable/inter";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { App } from "./App.tsx";
import { session } from "./auth/session.ts";
import { inbox } from "./inbox/session.ts";
import { review } from "./review/session.ts";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("#root missing from index.html");

/** Dev runs only: `?gallery` shows the shared components instead of the app. See ui/gallery. */
async function showGallery(at: HTMLElement) {
  const { Gallery, galleryOptions } = await import("./ui/gallery/Gallery.tsx");
  createRoot(at).render(
    <StrictMode>
      <Gallery {...galleryOptions(location.search)} />
    </StrictMode>,
  );
}

// `import.meta.env.DEV` is false in a production build, which then leaves the gallery out.
if (import.meta.env.DEV && new URLSearchParams(location.search).has("gallery")) {
  void showGallery(root);
} else {
  session.start();
  inbox.start();
  review.start();
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
