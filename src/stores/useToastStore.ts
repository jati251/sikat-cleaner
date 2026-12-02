import { create } from "zustand";

export type ToastVariant = "success" | "error" | "warning" | "info";

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant: ToastVariant;
  durationMs: number;
}

interface ToastState {
  toasts: ToastItem[];
  addToast: (item: Omit<ToastItem, "id" | "durationMs"> & { durationMs?: number }) => string;
  dismissToast: (id: string) => void;
  clearAll: () => void;
}

const MAX_VISIBLE_TOASTS = 4;
const timers = new Map<string, ReturnType<typeof setTimeout>>();

let toastCounter = 0;

export const useToastStore = create<ToastState>((set, get) => ({
  toasts: [],

  addToast: ({ title, description, variant, durationMs }) => {
    const id = `toast-${Date.now()}-${++toastCounter}`;
    const timeout = durationMs ?? (variant === "error" ? 5500 : 3600);

    set((state) => {
      const next = [...state.toasts, { id, title, description, variant, durationMs: timeout }];
      if (next.length > MAX_VISIBLE_TOASTS) {
        const evicted = next.shift();
        if (evicted) {
          const oldTimer = timers.get(evicted.id);
          if (oldTimer) {
            clearTimeout(oldTimer);
            timers.delete(evicted.id);
          }
        }
      }
      return { toasts: next };
    });

    if (timeout > 0) {
      const handle = setTimeout(() => {
        timers.delete(id);
        get().dismissToast(id);
      }, timeout);
      timers.set(id, handle);
    }

    return id;
  },

  dismissToast: (id) => {
    const handle = timers.get(id);
    if (handle) {
      clearTimeout(handle);
      timers.delete(id);
    }
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    }));
  },

  clearAll: () => {
    for (const handle of timers.values()) {
      clearTimeout(handle);
    }
    timers.clear();
    set({ toasts: [] });
  },
}));

/**
 * Lightweight imperative toast API callable from any event handler or mutation callback.
 */
export const toast = {
  success: (title: string, description?: string) =>
    useToastStore.getState().addToast({ title, description, variant: "success" }),
  error: (title: string, description?: string) =>
    useToastStore.getState().addToast({ title, description, variant: "error" }),
  warning: (title: string, description?: string) =>
    useToastStore.getState().addToast({ title, description, variant: "warning" }),
  info: (title: string, description?: string) =>
    useToastStore.getState().addToast({ title, description, variant: "info" }),
};
