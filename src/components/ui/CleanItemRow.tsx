import React from "react";
import { Checkbox } from "./Checkbox";
import { Badge } from "./Badge";
import { formatBytes } from "@/utils/formatters";
import { isRevealableFilesystemPath } from "@/utils/path";
import { revealInFileManager } from "@/services/tauri";
import { usePlatform } from "@/context/PlatformContext";
import { CleanItem } from "@/types";
import { FolderOpen } from "lucide-react";

export interface CleanItemRowProps {
  item: CleanItem;
  isSelected: boolean;
  onToggle: (id: string) => void;
  badgeVariant?: "neutral" | "cyan" | "purple" | "emerald" | "amber" | "rose";
  showCategoryBadge?: boolean;
  deferRender?: boolean;
}

export const CleanItemRow: React.FC<CleanItemRowProps> = React.memo(({
  item,
  isSelected,
  onToggle,
  badgeVariant = "cyan",
  showCategoryBadge = true,
  deferRender = false,
}) => {
  const { revealLabel } = usePlatform();
  const canReveal = isRevealableFilesystemPath(item.path);

  return (
    <div
      onClick={() => onToggle(item.id)}
      className={`group flex items-center justify-between px-3.5 py-2.5 transition-colors cursor-pointer gap-3 ${
        deferRender ? "cv-row " : ""
      }${isSelected ? "bg-sky-400/[0.11]" : "hover:bg-sky-200/[0.04]"}`}
    >
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <Checkbox
          checked={isSelected}
          onChange={() => onToggle(item.id)}
          aria-label={`Select ${item.title}`}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[13px] font-medium text-white/92 truncate">
              {item.title}
            </span>
            {!item.is_safe_to_delete && (
              <Badge variant="amber" className="flex-shrink-0">
                Review
              </Badge>
            )}
            {showCategoryBadge && item.category && (
              <Badge variant={badgeVariant} className="flex-shrink-0">
                {item.category}
              </Badge>
            )}
          </div>
          {item.description && (
            <p className="text-[12px] text-white/50 truncate leading-snug">
              {item.description}
            </p>
          )}
          {canReveal && (
            <p className="text-[11px] font-mono text-white/35 truncate mt-0.5 select-text">
              {item.path}
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2.5 flex-shrink-0">
        <span className="text-[12.5px] font-medium text-white/85 tabular-nums">
          {formatBytes(item.size_bytes)}
        </span>
        {canReveal && (
          <button
            type="button"
            title={revealLabel}
            aria-label={`${revealLabel}: ${item.title}`}
            onClick={(e) => {
              e.stopPropagation();
              void revealInFileManager(item.path);
            }}
            className="h-7 w-7 rounded-[6px] flex items-center justify-center text-white/40 opacity-60 group-hover:opacity-100 hover:bg-white/[0.08] hover:text-white/90 transition-all cursor-pointer"
          >
            <FolderOpen className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
});
