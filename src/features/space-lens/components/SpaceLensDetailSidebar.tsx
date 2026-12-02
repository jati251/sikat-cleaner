import React from "react";
import { LensNode } from "@/types";
import { formatBytes, formatTimestamp } from "@/utils/formatters";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { revealInFileManager } from "@/services/tauri";
import { usePlatform } from "@/context/PlatformContext";
import {
  Folder,
  Film,
  Archive,
  FileText,
  Music,
  FileCode,
  File,
  FolderOpen,
  Trash2,
  CornerDownRight,
  HardDrive,
  Info,
  Lock,
} from "lucide-react";

interface SpaceLensDetailSidebarProps {
  selectedNode: LensNode | null;
  totalBytes: number;
  itemCount: number;
  currentName: string;
  currentPath: string;
  skippedCount?: number;
  diskTotalBytes?: number;
  diskUsedBytes?: number;
  onDiveIn: (node: LensNode) => void;
  onDeleteNode: (node: LensNode) => void;
  isDeleting: boolean;
}

export const SpaceLensDetailSidebar: React.FC<SpaceLensDetailSidebarProps> = ({
  selectedNode,
  totalBytes,
  itemCount,
  currentName,
  currentPath,
  skippedCount = 0,
  diskTotalBytes,
  diskUsedBytes,
  onDiveIn,
  onDeleteNode,
  isDeleting,
}) => {
  const { platform, revealLabel } = usePlatform();
  const getNodeIcon = (node: LensNode) => {
    if (node.is_dir) return <Folder className="h-4 w-4 text-[#0a84ff]" />;
    switch (node.file_type) {
      case "video":
      case "disk_image":
        return <Film className="h-4 w-4 text-[#ff453a]" />;
      case "archive":
        return <Archive className="h-4 w-4 text-[#ff9f0a]" />;
      case "audio":
        return <Music className="h-4 w-4 text-[#30d158]" />;
      case "code":
        return <FileCode className="h-4 w-4 text-[#bf5af2]" />;
      case "document":
        return <FileText className="h-4 w-4 text-white/80" />;
      default:
        return <File className="h-4 w-4 text-white/55" />;
    }
  };

  if (!selectedNode) {
    return (
      <div className="w-[248px] xl:w-[272px] h-full min-h-0 mac-card p-3.5 flex flex-col justify-between flex-shrink-0 overflow-hidden">
        <div className="space-y-3 overflow-y-auto mac-scroll pr-0.5">
          <div className="flex items-center gap-1.5 text-white/45 text-[11px] font-semibold uppercase tracking-wide">
            <Info className="h-3.5 w-3.5 text-[#0a84ff]" />
            <span>Inspector</span>
          </div>

          <div className="p-3 rounded-[9px] bg-black/20 border border-white/[0.06] space-y-2.5">
            <div className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded-[8px] bg-[#0a84ff]/12 border border-[#0a84ff]/20 text-[#0a84ff] flex items-center justify-center flex-shrink-0">
                <HardDrive className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h4 className="text-[13px] font-semibold text-white/92 truncate">
                  {currentName}
                </h4>
                <p className="text-[11px] text-white/40 truncate font-mono">
                  {currentPath}
                </p>
              </div>
            </div>

            <div className="pt-2.5 border-t border-white/[0.07] grid grid-cols-2 gap-2 tabular-nums">
              <div>
                <span className="text-white/40 block text-[11px]">
                  Scanned Size
                </span>
                <span className="text-white/92 font-semibold text-[13.5px]">
                  {formatBytes(totalBytes)}
                </span>
              </div>
              <div>
                <span className="text-white/40 block text-[11px]">Items</span>
                <span className="text-white/92 font-semibold text-[13.5px]">
                  {itemCount}
                </span>
              </div>
            </div>

            {diskUsedBytes !== undefined && diskTotalBytes !== undefined && (
              <div className="pt-2.5 border-t border-white/[0.07] space-y-1.5 text-[11.5px] tabular-nums">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-white/45">Disk Used</span>
                  <span className="text-white/85 font-medium">
                    {formatBytes(diskUsedBytes)} / {formatBytes(diskTotalBytes)}
                  </span>
                </div>
                {diskUsedBytes > totalBytes && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-white/45">
                      {platform.capabilities.apfs_snapshots
                        ? "Snapshots & Protected"
                        : "System & Protected"}
                    </span>
                    <span className="text-amber-300/90 font-medium">
                      {formatBytes(diskUsedBytes - totalBytes)}
                    </span>
                  </div>
                )}
              </div>
            )}

            {skippedCount > 0 && (
              <p className="pt-2 border-t border-white/[0.07] text-[11px] text-amber-300/80 leading-snug">
                {skippedCount.toLocaleString()} protected{" "}
                {skippedCount === 1 ? "folder" : "folders"} skipped by{" "}
                {platform.os_label} permissions.
              </p>
            )}
          </div>

          <div className="p-3 rounded-[9px] bg-black/15 border border-white/[0.05] space-y-1.5 text-[12px] text-white/50 leading-relaxed">
            <span className="text-white/75 font-medium block text-[12px]">
              Quick Tips
            </span>
            <p>• Click any bubble to inspect its metadata and path.</p>
            <p>• Double-click a folder bubble to drill down inside.</p>
          </div>
        </div>

        <Button
          variant="secondary"
          size="sm"
          onClick={() => revealInFileManager(currentPath)}
          className="w-full mt-3"
        >
          <FolderOpen className="h-3.5 w-3.5" />
          {revealLabel}
        </Button>
      </div>
    );
  }

  const percent =
    totalBytes > 0 ? (selectedNode.size_bytes / totalBytes) * 100 : 0;

  return (
    <div className="w-[248px] xl:w-[272px] h-full min-h-0 mac-card p-3.5 flex flex-col justify-between flex-shrink-0 overflow-hidden">
      <div className="space-y-3 overflow-y-auto mac-scroll pr-0.5">
        {/* Header Icon + Name */}
        <div className="flex items-start gap-2.5">
          <div className="h-8 w-8 rounded-[8px] bg-white/[0.06] border border-white/[0.08] flex items-center justify-center flex-shrink-0">
            {getNodeIcon(selectedNode)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center flex-wrap gap-1.5 mb-0.5">
              <Badge variant={selectedNode.is_dir ? "cyan" : "emerald"}>
                {selectedNode.is_dir ? "Folder" : selectedNode.file_type}
              </Badge>
              {selectedNode.is_protected && (
                <Badge variant="amber">
                  <Lock className="h-2.5 w-2.5" />
                  Protected
                </Badge>
              )}
              {selectedNode.extension && (
                <span className="text-[11px] font-mono text-white/40">
                  .{selectedNode.extension}
                </span>
              )}
            </div>
            <h3 className="text-[13.5px] font-semibold text-white/95 break-words leading-snug">
              {selectedNode.name}
            </h3>
          </div>
        </div>

        {/* Size Metric */}
        <div className="p-3 rounded-[9px] bg-black/20 border border-white/[0.06] space-y-2">
          <span className="text-[11px] text-white/45 block">
            Occupied Space
          </span>
          <div className="flex items-baseline justify-between tabular-nums">
            <span className="text-[22px] font-semibold text-white leading-none">
              {formatBytes(selectedNode.size_bytes)}
            </span>
            <span className="text-[12px] text-[#64b5ff] font-medium">
              {percent.toFixed(1)}%
            </span>
          </div>

          <div className="h-[5px] w-full rounded-full bg-white/[0.08] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#0a84ff]"
              style={{ width: `${Math.min(percent, 100)}%` }}
            />
          </div>
        </div>

        {/* Protected System Path Notice */}
        {selectedNode.is_protected && (
          <div className="flex items-start gap-2 p-2.5 rounded-[9px] border border-amber-400/25 bg-amber-400/10 text-amber-200/90 text-[11.5px] leading-snug">
            <Lock className="h-3.5 w-3.5 text-amber-300 flex-shrink-0 mt-0.5" />
            <span>
              Protected {platform.os_label} path. Cannot be modified or deleted
              to keep your system safe.
              {selectedNode.is_dir
                ? " Open the folder to inspect items inside."
                : ""}
            </span>
          </div>
        )}

        {/* Metadata Details */}
        <div className="p-3 rounded-[9px] bg-black/20 border border-white/[0.06] space-y-2 text-[12px]">
          {selectedNode.is_dir && (
            <div className="flex items-center justify-between">
              <span className="text-white/45">Sub-items</span>
              <span className="font-medium text-white/85 tabular-nums">
                {selectedNode.item_count ? `${selectedNode.item_count}` : "—"}
              </span>
            </div>
          )}

          <div className="flex items-center justify-between">
            <span className="text-white/45">Modified</span>
            <span className="text-white/80 tabular-nums">
              {formatTimestamp(selectedNode.last_modified)}
            </span>
          </div>

          <div className="pt-2 border-t border-white/[0.07]">
            <span className="text-white/45 text-[11px] block mb-1">Path</span>
            <p className="text-[11px] font-mono text-white/70 break-all select-text bg-black/25 rounded-[6px] p-2 border border-white/[0.06]">
              {selectedNode.path}
            </p>
          </div>
        </div>
      </div>

      {/* Actions */}
      <div className="space-y-2 pt-3 border-t border-white/[0.08] mt-3">
        {selectedNode.is_dir && (
          <Button
            variant="primary"
            size="sm"
            onClick={() => onDiveIn(selectedNode)}
            className="w-full"
          >
            <CornerDownRight className="h-3.5 w-3.5" />
            Open Folder
          </Button>
        )}

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            title={revealLabel}
            onClick={() => revealInFileManager(selectedNode.path)}
            className="flex-1"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            {platform.file_manager_name === "File Explorer" ? "Explorer" : platform.file_manager_name}
          </Button>

          <Button
            variant={selectedNode.is_protected ? "secondary" : "danger"}
            size="sm"
            onClick={() => onDeleteNode(selectedNode)}
            disabled={isDeleting || Boolean(selectedNode.is_protected)}
            isLoading={isDeleting}
            title={
              selectedNode.is_protected
                ? `Protected ${platform.os_label} system path cannot be deleted`
                : undefined
            }
            className="flex-1"
          >
            {selectedNode.is_protected ? (
              <>
                <Lock className="h-3.5 w-3.5" />
                Protected
              </>
            ) : (
              <>
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
};
