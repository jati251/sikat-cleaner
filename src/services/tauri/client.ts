import type React from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";

/**
 * Checks whether the frontend is executing inside a native Tauri WebView.
 */
export function isTauriEnvironment(): boolean {
  return (
    typeof window !== "undefined" && Boolean("__TAURI_INTERNALS__" in window)
  );
}

/**
 * Starts native window dragging on primary-button single mousedown when in Tauri.
 */
export function startWindowDragging(e: React.MouseEvent): void {
  if (e.button === 0 && e.detail === 1 && isTauriEnvironment()) {
    void getCurrentWindow().startDragging();
  }
}

/**
 * Type-safe Tauri invoke wrapper with automatic OS-aware browser preview mocks.
 */
export async function safeInvoke<T>(
  cmd: string,
  args?: Record<string, unknown>
): Promise<T> {
  if (isTauriEnvironment()) {
    return await invoke<T>(cmd, args);
  }
  if (import.meta.env.DEV) {
    const { getMockDataForCommand } = await import("./mocks");
    return getMockDataForCommand<T>(cmd, args);
  }
  throw new Error(`Tauri command "${cmd}" is unavailable outside the desktop runtime.`);
}

/**
 * Reveal a file or folder in the native OS file manager (Finder on macOS, File Explorer on Windows).
 */
export async function revealInFileManager(path: string): Promise<void> {
  try {
    await safeInvoke("reveal_in_file_manager", { path });
  } catch (e) {
    console.error("Failed to reveal in file manager:", e);
  }
}

/**
 * Open macOS Full Disk Access settings (or Windows Storage Sense fallback).
 */
export async function openFullDiskAccessSettings(): Promise<void> {
  try {
    await safeInvoke("open_full_disk_access_settings");
  } catch (e) {
    console.error("Failed to open privacy settings:", e);
  }
}
