import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";

// Production hardening: disable browser DevTools shortcuts & non-input context menus
// so release macOS builds behave like a clean native desktop app.
if (import.meta.env.PROD) {
  window.addEventListener("contextmenu", (event) => {
    const target = event.target as HTMLElement | null;
    const isEditable =
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      Boolean(target?.isContentEditable);
    if (!isEditable) {
      event.preventDefault();
    }
  });

  window.addEventListener("keydown", (event) => {
    const key = event.key.toLowerCase();
    const isDevToolsShortcut =
      event.key === "F12" ||
      ((event.metaKey || event.ctrlKey) &&
        event.altKey &&
        (key === "i" || key === "j" || key === "c")) ||
      ((event.metaKey || event.ctrlKey) && event.shiftKey && key === "i") ||
      ((event.metaKey || event.ctrlKey) && key === "u");

    if (isDevToolsShortcut) {
      event.preventDefault();
      event.stopPropagation();
    }
  });
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
