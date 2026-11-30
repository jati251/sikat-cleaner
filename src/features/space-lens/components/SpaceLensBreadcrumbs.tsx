import React from "react";
import {
  ChevronRight,
  ChevronLeft,
  Home,
  Download,
  FileText,
  Monitor,
  Film,
  Package,
} from "lucide-react";
import { Button } from "@/components/ui/Button";

interface SpaceLensBreadcrumbsProps {
  currentPath: string;
  parentPath?: string | null;
  onNavigate: (path: string) => void;
  onNavigateUp: () => void;
  isLoading: boolean;
}

export const SpaceLensBreadcrumbs: React.FC<SpaceLensBreadcrumbsProps> = ({
  currentPath,
  parentPath,
  onNavigate,
  onNavigateUp,
  isLoading,
}) => {
  const segments = React.useMemo(() => {
    if (!currentPath) return [];
    const parts = currentPath.split("/").filter(Boolean);
    const result: { name: string; path: string }[] = [];

    let accum = "";
    result.push({ name: "Macintosh HD", path: "/" });

    for (const part of parts) {
      accum += `/${part}`;
      result.push({ name: part, path: accum });
    }

    return result;
  }, [currentPath]);

  const shortcuts = [
    { label: "Home", path: "~", icon: Home },
    { label: "Downloads", path: "~/Downloads", icon: Download },
    { label: "Documents", path: "~/Documents", icon: FileText },
    { label: "Desktop", path: "~/Desktop", icon: Monitor },
    { label: "Movies", path: "~/Movies", icon: Film },
    { label: "Apps", path: "/Applications", icon: Package },
  ];

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 mac-card flex-shrink-0">
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <Button
          variant="secondary"
          size="sm"
          onClick={onNavigateUp}
          disabled={!parentPath || isLoading}
          className="h-7 px-2 flex-shrink-0"
          title="Navigate to parent folder"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          <span>Back</span>
        </Button>

        {/* Finder-style Path Bar */}
        <div className="flex items-center gap-0.5 overflow-x-auto py-0.5 text-[12px] min-w-0">
          {segments.map((seg, idx) => {
            const isLast = idx === segments.length - 1;

            return (
              <React.Fragment key={seg.path}>
                {idx > 0 && (
                  <ChevronRight className="h-3 w-3 text-white/30 flex-shrink-0" />
                )}
                <button
                  type="button"
                  onClick={() => onNavigate(seg.path)}
                  disabled={isLast || isLoading}
                  className={`px-1.5 py-0.5 rounded-[5px] whitespace-nowrap cursor-pointer transition-colors ${
                    isLast
                      ? "text-white font-medium bg-white/[0.08]"
                      : "text-white/55 hover:text-white hover:bg-white/[0.05]"
                  }`}
                >
                  {seg.name}
                </button>
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* Quick Location Shortcuts */}
      <div className="flex items-center gap-1 flex-shrink-0">
        {shortcuts.map((sc) => {
          const Icon = sc.icon;
          return (
            <button
              key={sc.label}
              type="button"
              onClick={() => onNavigate(sc.path)}
              disabled={isLoading}
              title={`Jump to ${sc.label}`}
              className="px-2 py-1 rounded-[6px] text-[11.5px] text-white/60 hover:text-white hover:bg-white/[0.07] transition-colors inline-flex items-center gap-1 cursor-pointer"
            >
              <Icon className="h-3 w-3 text-white/45" />
              <span className="hidden lg:inline">{sc.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
