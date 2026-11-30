import React from "react";
import ReactDOM from "react-dom/client";
import App from "@/App";
import { HAS_NATIVE_MENU } from "@/lib/shortcuts";
import "@/styles/index.css";

// The macOS app overlays the title bar on the content (leaving room for the traffic-light buttons).
document.documentElement.classList.toggle("is-mac-app", HAS_NATIVE_MENU);

/** Outside Tauri (browser dev server), attach the mock backend just to check the UI. */
async function prepareBackend() {
  const isInsideTauri = "__TAURI_INTERNALS__" in window;
  if (import.meta.env.DEV && !isInsideTauri) {
    const { installMockBackend } = await import("@/dev/mockBackend");
    installMockBackend();
  }
}

void prepareBackend().then(() => {
  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
});
