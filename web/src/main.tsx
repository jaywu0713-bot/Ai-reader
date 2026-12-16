import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";

// Retire the previous persistent credential before mounting any chat.
try {
  const key = "ai_radar_byok_config_v1";
  const old = localStorage.getItem(key);
  if (old) {
    localStorage.removeItem(key);
    if (!sessionStorage.getItem(key)) sessionStorage.setItem(key, old);
  }
} catch {
  /* Storage may be blocked. */
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // ignore SW registration failure in restricted environments
    });
  });
}
