import { create } from "zustand";
import { NavSection } from "@/types";

interface AppState {
  currentSection: NavSection;
  lastReclaimedBytes: number;
  showSuccessModal: boolean;
  showUpdaterModal: boolean;
  spaceLensTargetPath: string | undefined;

  setSection: (section: NavSection) => void;
  openSpaceLensAt: (path: string) => void;
  setSpaceLensTargetPath: (path: string | undefined) => void;
  setLastReclaimed: (bytes: number) => void;
  setShowSuccessModal: (show: boolean) => void;
  setShowUpdaterModal: (show: boolean) => void;
}

export const useAppStore = create<AppState>((set) => ({
  currentSection: "smart-scan",
  lastReclaimedBytes: 0,
  showSuccessModal: false,
  showUpdaterModal: false,
  spaceLensTargetPath: undefined,

  setSection: (section) =>
    set({
      currentSection: section,
    }),

  openSpaceLensAt: (path) =>
    set({
      spaceLensTargetPath: path,
      currentSection: "space-lens",
    }),

  setSpaceLensTargetPath: (path) =>
    set({
      spaceLensTargetPath: path,
    }),

  setLastReclaimed: (bytes) =>
    set({
      lastReclaimedBytes: bytes,
      showSuccessModal: true,
    }),

  setShowSuccessModal: (show) => set({ showSuccessModal: show }),

  setShowUpdaterModal: (show) => set({ showUpdaterModal: show }),
}));
