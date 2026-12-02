import type React from "react";
import type { NavSection, PlatformInfo } from "@/types";
import {
  Sparkles,
  HardDrive,
  Terminal,
  Copy,
  Shield,
  PieChart,
  FileStack,
  Package,
  Rocket,
  Activity,
  Wrench,
} from "lucide-react";

export interface NavItem {
  id: NavSection;
  label: string;
  icon: React.ElementType;
  iconColor: string;
  iconBg: string;
}

export interface NavGroup {
  groupName: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    groupName: "Overview",
    items: [
      {
        id: "smart-scan",
        label: "Smart Care",
        icon: Sparkles,
        iconColor: "text-sky-300",
        iconBg: "bg-sky-400/15 border-sky-300/25",
      },
    ],
  },
  {
    groupName: "Cleanup",
    items: [
      {
        id: "system-junk",
        label: "System Junk",
        icon: HardDrive,
        iconColor: "text-cyan-300",
        iconBg: "bg-cyan-400/15 border-cyan-300/25",
      },
      {
        id: "developer-junk",
        label: "Dev Artifacts",
        icon: Terminal,
        iconColor: "text-violet-300",
        iconBg: "bg-violet-400/15 border-violet-300/25",
      },
      {
        id: "duplicates",
        label: "Duplicates",
        icon: Copy,
        iconColor: "text-amber-300",
        iconBg: "bg-amber-400/15 border-amber-300/25",
      },
      {
        id: "privacy",
        label: "Privacy",
        icon: Shield,
        iconColor: "text-emerald-300",
        iconBg: "bg-emerald-400/15 border-emerald-300/25",
      },
      {
        id: "space-lens",
        label: "Space Lens",
        icon: PieChart,
        iconColor: "text-teal-300",
        iconBg: "bg-teal-400/15 border-teal-300/25",
      },
      {
        id: "large-files",
        label: "Large & Old Files",
        icon: FileStack,
        iconColor: "text-amber-300",
        iconBg: "bg-amber-400/15 border-amber-300/25",
      },
    ],
  },
  {
    groupName: "Applications",
    items: [
      {
        id: "app-manager",
        label: "Uninstaller",
        icon: Package,
        iconColor: "text-orange-300",
        iconBg: "bg-orange-400/15 border-orange-300/25",
      },
      {
        id: "startup-items",
        label: "Startup Items",
        icon: Rocket,
        iconColor: "text-sky-300",
        iconBg: "bg-sky-400/15 border-sky-300/25",
      },
    ],
  },
  {
    groupName: "System",
    items: [
      {
        id: "optimize-repair",
        label: "Optimize & Repair",
        icon: Wrench,
        iconColor: "text-sky-300",
        iconBg: "bg-sky-400/15 border-sky-300/25",
      },
      {
        id: "performance",
        label: "System Monitor",
        icon: Activity,
        iconColor: "text-emerald-300",
        iconBg: "bg-emerald-400/15 border-emerald-300/25",
      },
    ],
  },
];

export interface SectionMeta {
  title: string;
  subtitle: string;
  aura: string;
}

export function getSectionMeta(
  section: NavSection,
  platform: PlatformInfo
): SectionMeta {
  const isWin = platform.os === "windows";
  const map: Record<NavSection, SectionMeta> = {
    "smart-scan": {
      title: "Smart Care",
      subtitle: "Diagnostics & one-click cleanup",
      aura: "radial-gradient(65% 50% at 50% 0%, rgba(37, 99, 235, 0.2) 0%, rgba(14, 165, 233, 0.08) 45%, transparent 100%)",
    },
    "system-junk": {
      title: "System Junk",
      subtitle: `Application caches, logs & ${platform.trash_name}`,
      aura: "radial-gradient(60% 45% at 50% 0%, rgba(14, 165, 233, 0.16) 0%, transparent 100%)",
    },
    "developer-junk": {
      title: "Dev Artifacts",
      subtitle: isWin
        ? "Package managers, IDEs, runtimes & project builds"
        : "Xcode, package managers, IDEs & build outputs",
      aura: "radial-gradient(60% 45% at 50% 0%, rgba(139, 92, 246, 0.16) 0%, transparent 100%)",
    },
    duplicates: {
      title: "Duplicates",
      subtitle: "SHA-256 verified duplicate file finder",
      aura: "radial-gradient(60% 45% at 50% 0%, rgba(245, 158, 11, 0.13) 0%, transparent 100%)",
    },
    privacy: {
      title: "Privacy",
      subtitle: `Browser history, cookies & ${platform.os_label} recent traces`,
      aura: "radial-gradient(60% 45% at 50% 0%, rgba(16, 185, 129, 0.14) 0%, transparent 100%)",
    },
    "space-lens": {
      title: "Space Lens",
      subtitle: "Interactive storage map & directory drill-down",
      aura: "radial-gradient(60% 45% at 50% 0%, rgba(20, 184, 166, 0.15) 0%, transparent 100%)",
    },
    "large-files": {
      title: "Large & Old Files",
      subtitle: "Oversized files, installer sweeper & storage breakdown",
      aura: "radial-gradient(60% 45% at 50% 0%, rgba(245, 158, 11, 0.15) 0%, transparent 100%)",
    },
    "app-manager": {
      title: "Uninstaller",
      subtitle: "Complete app removal & leftovers",
      aura: "radial-gradient(60% 45% at 50% 0%, rgba(249, 115, 22, 0.13) 0%, transparent 100%)",
    },
    "startup-items": {
      title: "Startup Items",
      subtitle: isWin
        ? "Registry Run keys, Windows Services & Scheduled Tasks"
        : "LaunchAgents, LaunchDaemons & Brew Services",
      aura: "radial-gradient(60% 45% at 50% 0%, rgba(56, 189, 248, 0.15) 0%, transparent 100%)",
    },
    "optimize-repair": {
      title: "Optimize & Repair",
      subtitle: `Bottleneck audit, Lightweight Mode, ${platform.os_label} repairs & System Data X-Ray`,
      aura: "radial-gradient(60% 45% at 50% 0%, rgba(56, 189, 248, 0.16) 0%, rgba(52, 211, 153, 0.08) 55%, transparent 100%)",
    },
    performance: {
      title: "System Monitor",
      subtitle: "Live CPU, RAM, app footprints, network & maintenance",
      aura: "radial-gradient(60% 45% at 50% 0%, rgba(52, 211, 153, 0.14) 0%, transparent 100%)",
    },
  };
  return map[section];
}
