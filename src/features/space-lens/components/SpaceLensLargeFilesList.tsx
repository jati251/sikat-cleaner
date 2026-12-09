import React from "react";
import { LargeFileItem } from "@/types";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Checkbox } from "@/components/ui/Checkbox";
import { Modal } from "@/components/ui/Modal";
import { CategoryTabs, TabOption } from "@/components/ui/CategoryTabs";
import { LoadingState } from "@/components/ui/LoadingState";
import { EmptyState } from "@/components/ui/EmptyState";
import { useItemSelection } from "@/hooks/useItemSelection";
import { formatBytes, formatTimestamp } from "@/utils/formatters";
import { revealInFileManager } from "@/services/tauri";
import { usePlatform } from "@/context/PlatformContext";
import {
  Film,
  Archive,
  FileText,
  Music,
  FileCode,
  FolderArchive,
  FolderOpen,
  Trash2,
  ArrowUpDown,
  AlertTriangle,
} from "lucide-react";

export type LargeFileSortOption =
  | "size_desc"
  | "size_asc"
  | "name_asc"
  | "name_desc"
  | "date_desc"
  | "date_asc";

export interface SpaceLensLargeFilesListProps {
  files: LargeFileItem[];
  isLoading: boolean;
  minSizeMb: number;
  onMinSizeChange: (mb: number) => void;
  onDeleteSelected: (paths: string[]) => Promise<void>;
  isDeleting: boolean;
}

const MIN_SIZE_OPTIONS = [50, 100, 500, 1000];

export const SpaceLensLargeFilesList: React.FC<
  SpaceLensLargeFilesListProps
> = ({
  files,
  isLoading,
  minSizeMb,
  onMinSizeChange,
  onDeleteSelected,
  isDeleting,
}) => {
  const { isMac, revealLabel } = usePlatform();
  const [fileTypeFilter, setFileTypeFilter] = React.useState<string>("all");
  const [sortBy, setSortBy] = React.useState<LargeFileSortOption>("size_desc");
  const selectAllId = React.useId();
  const [confirmOpen, setConfirmOpen] = React.useState(false);

  const fileTypeTabs = React.useMemo<TabOption[]>(
    () => [
      { id: "all", label: "All Files" },
      { id: "video", label: "Video" },
      { id: "disk_image", label: isMac ? "DMG / ISO" : "ISO / IMG" },
      { id: "archive", label: "Archives" },
      { id: "document", label: "Documents" },
      { id: "audio", label: "Audio" },
    ],
    [isMac]
  );

  const filteredAndSortedFiles = React.useMemo(() => {
    let result = files;
    if (fileTypeFilter !== "all") {
      result = result.filter((f) => f.file_type === fileTypeFilter);
    }

    return [...result].sort((a, b) => {
      switch (sortBy) {
        case "size_desc":
          return b.size_bytes - a.size_bytes;
        case "size_asc":
          return a.size_bytes - b.size_bytes;
        case "name_asc":
          return a.name.localeCompare(b.name);
        case "name_desc":
          return b.name.localeCompare(a.name);
        case "date_desc":
          return b.last_modified - a.last_modified;
        case "date_asc":
          return a.last_modified - b.last_modified;
        default:
          return 0;
      }
    });
  }, [files, fileTypeFilter, sortBy]);

  const {
    selectedSet,
    toggleItem,
    selectAll,
    clearAll,
    isAllSelected,
    selectedCount,
    totalSelectedBytes,
  } = useItemSelection<LargeFileItem>({
    items: filteredAndSortedFiles,
    getItemId: (f) => f.id,
    getItemBytes: (f) => f.size_bytes,
  });

  const handleConfirmDelete = async () => {
    const paths = filteredAndSortedFiles
      .filter((f) => selectedSet.has(f.id))
      .map((f) => f.path);
    setConfirmOpen(false);
    if (paths.length === 0) return;
    await onDeleteSelected(paths);
    clearAll();
  };

  const getFileIcon = (type: string) => {
    switch (type) {
      case "video":
      case "disk_image":
        return <Film className="h-4 w-4 text-[#ff453a]" />;
      case "archive":
        return <Archive className="h-4 w-4 text-[#ff9f0a]" />;
      case "document":
        return <FileText className="h-4 w-4 text-white/80" />;
      case "audio":
        return <Music className="h-4 w-4 text-[#30d158]" />;
      case "code":
        return <FileCode className="h-4 w-4 text-[#bf5af2]" />;
      default:
        return <FolderArchive className="h-4 w-4 text-white/55" />;
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 space-y-3">
      {/* Filters & Threshold Bar */}
      <div className="flex items-center justify-between gap-3 flex-shrink-0 flex-wrap">
        <CategoryTabs
          tabs={fileTypeTabs}
          activeTab={fileTypeFilter}
          onChange={setFileTypeFilter}
        />

        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex items-center gap-0.5 p-[3px] rounded-[8px] bg-black/25 border border-white/[0.06]">
            <span className="text-white/40 px-1.5 text-[11px] font-medium">
              Min:
            </span>
            {MIN_SIZE_OPTIONS.map((mb) => (
              <button
                key={mb}
                type="button"
                onClick={() => onMinSizeChange(mb)}
                className={`px-2 py-0.5 rounded-[5px] text-[11.5px] font-medium transition-colors cursor-pointer tabular-nums ${
                  minSizeMb === mb
                    ? "bg-white/[0.14] text-white"
                    : "text-white/55 hover:text-white/85"
                }`}
              >
                &gt;{mb >= 1000 ? `${mb / 1000}GB` : `${mb}MB`}
              </button>
            ))}
          </div>

          <Button
            variant="danger"
            size="sm"
            onClick={() => setConfirmOpen(true)}
            disabled={selectedCount === 0 || isDeleting}
            isLoading={isDeleting}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete ({formatBytes(totalSelectedBytes)})
          </Button>
        </div>
      </div>

      {/* Grouped File List */}
      <div className="flex-1 overflow-y-auto mac-scroll pb-2">
        {isLoading ? (
          <LoadingState
            title="Scanning Large Files"
            label="Inspecting disk allocations for oversized files…"
            stages={[
              "Scanning disk volumes for large file allocations…",
              "Filtering files exceeding size threshold…",
              "Inspecting archive, video, and disk image sizes…",
              "Sorting large files by storage footprint…",
            ]}
          />
        ) : filteredAndSortedFiles.length === 0 ? (
          <EmptyState
            title="No Matching Large Files"
            description="Try lowering the minimum size threshold or switching file type filters."
          />
        ) : (
          <div className="mac-group">
            {/* Table Header Bar */}
            <div className="flex items-center justify-between px-3.5 py-2 text-[12px] text-white/60 bg-white/[0.025] border-b border-white/[0.07] gap-3">
              <div className="flex items-center gap-2.5">
                <Checkbox
                  checked={isAllSelected}
                  indeterminate={selectedCount > 0 && !isAllSelected}
                  onChange={(c) => (c ? selectAll() : clearAll())}
                  id={selectAllId}
                />
                <label
                  htmlFor={selectAllId}
                  className="cursor-pointer select-none font-medium text-white/75 tabular-nums"
                >
                  Select All{" "}
                  <span className="text-white/40 font-normal">
                    ({selectedCount} of {filteredAndSortedFiles.length})
                  </span>
                </label>
              </div>

              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1.5 bg-white/[0.05] border border-white/[0.08] rounded-[6px] px-2 py-0.5">
                  <ArrowUpDown className="h-3 w-3 text-white/45" />
                  <select
                    value={sortBy}
                    onChange={(e) =>
                      setSortBy(e.target.value as LargeFileSortOption)
                    }
                    aria-label="Sort large files"
                    className="bg-transparent text-white/80 text-[11.5px] focus:outline-none cursor-pointer"
                  >
                    <option
                      value="size_desc"
                      className="bg-[#23262b] text-white"
                    >
                      Size: Largest
                    </option>
                    <option
                      value="size_asc"
                      className="bg-[#23262b] text-white"
                    >
                      Size: Smallest
                    </option>
                    <option
                      value="name_asc"
                      className="bg-[#23262b] text-white"
                    >
                      Name: A–Z
                    </option>
                    <option
                      value="name_desc"
                      className="bg-[#23262b] text-white"
                    >
                      Name: Z–A
                    </option>
                    <option
                      value="date_desc"
                      className="bg-[#23262b] text-white"
                    >
                      Date: Newest
                    </option>
                    <option
                      value="date_asc"
                      className="bg-[#23262b] text-white"
                    >
                      Date: Oldest
                    </option>
                  </select>
                </div>

                <span className="text-[12px] text-white/50 tabular-nums">
                  {filteredAndSortedFiles.length} files
                </span>
              </div>
            </div>

            <div className="divide-y divide-white/[0.06]">
              {filteredAndSortedFiles.map((file) => {
                const isSelected = selectedSet.has(file.id);

                return (
                  <div
                    key={file.id}
                    onClick={() => toggleItem(file.id)}
                    className={`group flex items-center justify-between px-3.5 py-2.5 transition-colors cursor-pointer gap-3 ${
                      isSelected
                        ? "bg-[#0a84ff]/[0.11]"
                        : "hover:bg-white/[0.035]"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <Checkbox
                        checked={isSelected}
                        onChange={() => toggleItem(file.id)}
                      />
                      <div className="h-7 w-7 rounded-[7px] bg-white/[0.05] border border-white/[0.07] flex items-center justify-center flex-shrink-0">
                        {getFileIcon(file.file_type)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[13px] font-medium text-white/92 truncate">
                            {file.name}
                          </span>
                          {file.extension && (
                            <Badge variant="neutral" className="flex-shrink-0">
                              .{file.extension}
                            </Badge>
                          )}
                        </div>
                        <div className="flex items-center gap-2.5 text-[11px] text-white/40 mt-0.5">
                          <span className="tabular-nums flex-shrink-0">
                            {formatTimestamp(file.last_modified)}
                          </span>
                          <span className="text-white/20">•</span>
                          <span className="truncate font-mono select-text">
                            {file.path}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 flex-shrink-0">
                      <span className="text-[12.5px] font-semibold text-white/85 tabular-nums">
                        {formatBytes(file.size_bytes)}
                      </span>
                      <button
                        type="button"
                        title={revealLabel}
                        aria-label={`${revealLabel}: ${file.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          revealInFileManager(file.path);
                        }}
                        className="h-7 w-7 rounded-[6px] flex items-center justify-center text-white/40 opacity-60 group-hover:opacity-100 hover:bg-white/[0.08] hover:text-white/90 transition-all cursor-pointer"
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Confirmation Sheet */}
      <Modal
        isOpen={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={`Permanently Delete ${selectedCount} File(s)`}
      >
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 p-3 rounded-[9px] border border-[#ff453a]/25 bg-[#ff453a]/10 text-[#ff8a80] text-[12.5px] leading-snug">
            <AlertTriangle className="h-4 w-4 text-[#ff453a] flex-shrink-0 mt-0.5" />
            <span>
              You are about to permanently delete {selectedCount} large file(s) totaling{" "}
              <strong className="text-white font-semibold">
                {formatBytes(totalSelectedBytes)}
              </strong>
              . This action cannot be undone.
            </span>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.08]">
            <Button
              variant="secondary"
              size="md"
              onClick={() => setConfirmOpen(false)}
            >
              Cancel
            </Button>
            <Button variant="danger" size="md" onClick={handleConfirmDelete}>
              <Trash2 className="h-3.5 w-3.5" />
              Delete Permanently ({formatBytes(totalSelectedBytes)})
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
