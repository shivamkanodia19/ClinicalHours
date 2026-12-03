import { createRoot } from "react-dom/client";
import App from "./App.tsx";
// Fonts (Fraunces, Hanken Grotesk, JetBrains Mono; variable, latin subset) are declared
// via @font-face at the top of index.css. No other font packages are loaded.
import "./index.css";

// A stale tab can request a hashed chunk that a newer deploy removed. Reload once
// (guarded by sessionStorage so it can never loop) to pick up the current build. Same key as lazyRetry in App.tsx,
// which clears it after a chunk loads, so a later deploy in the same session can reload once again.
window.addEventListener("vite:preloadError", () => {
  try {
    if (sessionStorage.getItem("chunk_reload")) return;
    sessionStorage.setItem("chunk_reload", "1");
  } catch {
    return;
  }
  window.location.reload();
});

createRoot(document.getElementById("root")!).render(<App />);
