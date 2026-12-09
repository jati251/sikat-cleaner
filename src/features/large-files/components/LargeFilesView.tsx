import React from "react";
import {
  useAdvancedLargeFilesQuery,
  useInstallersSweeperQuery,
  useStorageOverviewQuery,
  LARGE_FILES_ADVANCED_QUERY_KEY,
  STORAGE_OVERVIEW_QUERY_KEY,
  LargeFileScope,
} from "../api";
import { InstallersSweeperPanel } from "./InstallersSweeperPanel";
import { StorageOverviewPanel } from "./StorageOverviewPanel";
import { useCleanMutation } from "@/features/smart-scan/api";
import { useAppStore } from "@/stores/useAppStore";
import { toast } from "@/stores/useToastStore";
import { useItemSelection } from "@/hooks/useItemSelection";
import { useQueryClient } from "@tanstack/react-query";
import { LargeFileItem } from "@/types";
import { ViewHeader } from "@/components/ui/ViewHeader";
import { CategoryTabs, TabOption } from "@/components/ui/CategoryTabs";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Checkbox } from "@/components/ui/Checkbox";
import { Modal } from "@/components/ui/Modal";
import { LoadingState } from "@/components/ui/LoadingState";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { TopProgressBar } from "@/components/ui/TopProgressBar";
import { OperationProgressModal } from "@/components/ui/OperationProgressModal";
import { formatBytes, formatTimestamp } from "@/utils/formatters";
import { revealInFileManager } from "@/services/tauri";
import { usePlatform } from "@/context/PlatformContext";
import {
  FileStack,
  RefreshCw,
  Trash2,
  FolderOpen,
  Search,
  Clock,
  Film,
  Archive,
  FileText,
  Music,
  FileCode,
  FolderArchive,
  AlertTriangle,
  ArrowUpDown,
} from "lucide-react";

type StorageManagerTab = "large-old" | "installers" | "breakdown";
type AgeFilterDays = 0 | 30 | 90 | 180 | 365;
type SortMode = "size_desc" | "age_oldest" | "age_newest" | "name_asc";

const MIN_SIZE_OPTIONS = [20, 50, 100, 500, 1000] as const;
const AGE_OPTIONS: { days: AgeFilterDays; label: string }[] = [
  { days: 0, label: "Any Age" },
  { days: 30, label: "> 30d" },
  { days: 90, label: "> 90d" },
  { days: 180, label: "> 6m" },
  { days: 365, label: "> 1y" },
];

function getAgeDays(unixSecs: number, nowSecs: number): number {
  if (!unixSecs || unixSecs <= 0) return 0;
  return Math.max(0, Math.floor((nowSecs - unixSecs) / 86400));
}

function formatAgeLabel(days: number): string {
  if (days >= 365) return `${Math.floor(days / 365)}y old`;
  if (days >= 30) return `${Math.floor(days / 30)}mo old`;
  if (days > 0) return `${days}d old`;
  return "Today";
}

export const LargeFilesView: React.FC = () => {
  const { platform, isMac, revealLabel } = usePlatform();
  const queryClient = useQueryClient();
  const cleanMutation = useCleanMutation();
  const setLastReclaimed = useAppStore((s) => s.setLastReclaimed);

  const fileTypeTabs = React.useMemo<TabOption[]>(
    () => [
      { id: "all", label: "All Types" },
      { id: "video", label: "Video" },
      { id: "disk_image", label: isMac ? "DMG / ISO" : "ISO / IMG" },
      { id: "archive", label: "Archives" },
      { id: "document", label: "Documents" },
      { id: "code", label: "Code / DB" },
      { id: "audio", label: "Audio" },
    ],
    [isMac]
  );

  const [activeTab, setActiveTab] =
    React.useState<StorageManagerTab>("large-old");
  const [scope, setScope] = React.useState<LargeFileScope>("home");
  const [customPathInput, setCustomPathInput] = React.useState("");
  const [appliedCustomPath, setAppliedCustomPath] = React.useState("");
  const [minSizeMb, setMinSizeMb] = React.useState<number>(50);
  const [minAgeDays, setMinAgeDays] = React.useState<AgeFilterDays>(0);
  const [fileTypeFilter, setFileTypeFilter] = React.useState<string>("all");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [sortMode, setSortMode] = React.useState<SortMode>("size_desc");
  const [useTrash, setUseTrash] = React.useState(true);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const {
    data: largeFiles = [],
    isLoading,
    isRefetching,
    refetch,
  } = useAdvancedLargeFilesQuery(
    scope,
    appliedCustomPath,
    minSizeMb,
    activeTab === "large-old"
  );

  const { data: installers = [] } = useInstallersSweeperQuery(
    activeTab === "installers"
  );
  const { data: overview } = useStorageOverviewQuery(activeTab === "breakdown");

  const [nowSecs] = React.useState(() => Math.floor(Date.now() / 1000));

  const filteredFiles = React.useMemo(() => {
    let list = largeFiles;
    if (fileTypeFilter !== "all") {
      list = list.filter((f) => f.file_type === fileTypeFilter);
    }
    if (minAgeDays > 0) {
      const cutoff = nowSecs - minAgeDays * 86400;
      list = list.filter((f) => f.last_modified > 0 && f.last_modified <= cutoff);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        (f) =>
          f.name.toLowerCase().includes(q) || f.path.toLowerCase().includes(q)
      );
    }
    return [...list].sort((a, b) => {
      switch (sortMode) {
        case "size_desc":
          return b.size_bytes - a.size_bytes;
        case "age_oldest":
          return a.last_modified - b.last_modified;
        case "age_newest":
          return b.last_modified - a.last_modified;
        case "name_asc":
          return a.name.localeCompare(b.name);
        default:
          return 0;
      }
    });
  }, [largeFiles, fileTypeFilter, minAgeDays, searchQuery, sortMode, nowSecs]);

  const {
    selectedSet,
    toggleItem,
    selectAll,
    clearAll,
    isAllSelected,
    selectedCount,
    totalSelectedBytes,
  } = useItemSelection<LargeFileItem>({
    items: filteredFiles,
    getItemId: (f) => f.id,
    getItemBytes: (f) => f.size_bytes,
  });

  const primaryTabs = React.useMemo(
    () => [
      { id: "large-old", label: "Large & Old Files", count: filteredFiles.length },
      {
        id: "installers",
        label: "Installers & Archives",
        count: installers.length || undefined,
      },
      {
        id: "breakdown",
        label: "Storage Breakdown",
        count: overview?.buckets.length || undefined,
      },
    ],
    [filteredFiles.length, installers.length, overview?.buckets.length]
  );

  const handleConfirmDelete = async () => {
    const paths = filteredFiles
      .filter((f) => selectedSet.has(f.id))
      .map((f) => f.path);
    setConfirmOpen(false);
    if (paths.length === 0) return;
    setErrorMsg(null);
    try {
      const res = await cleanMutation.mutateAsync({ paths, useTrash });
      clearAll();
      if (res.reclaimed_bytes > 0) {
        setLastReclaimed(res.reclaimed_bytes);
        toast.success(
          useTrash ? `Moved to ${platform.trash_name}` : "Files Deleted",
          `Reclaimed ${formatBytes(res.reclaimed_bytes)} (${res.deleted_count} file(s)).`
        );
      }
      if (res.failed_items.length > 0) {
        setErrorMsg(
          `Skipped ${res.failed_items.length} file(s): ${res.failed_items[0]}`
        );
        toast.warning("Some Files Skipped", res.failed_items[0]);
      }
      await queryClient.invalidateQueries({
        queryKey: LARGE_FILES_ADVANCED_QUERY_KEY,
      });
      await queryClient.invalidateQueries({
        queryKey: STORAGE_OVERVIEW_QUERY_KEY,
      });
    } catch (e) {
      setErrorMsg(String(e));
    }
  };

  const renderFileIcon = (type: string) => {
    switch (type) {
      case "video":
      case "disk_image":
        return <Film className="h-4 w-4 text-[#ff6961]" />;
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

  const totalFilteredBytes = React.useMemo(
    () => filteredFiles.reduce((acc, f) => acc + f.size_bytes, 0),
    [filteredFiles]
  );

  return (
    <div className="h-full flex flex-col px-5 py-4 space-y-3.5 overflow-hidden relative">
      <TopProgressBar isLoading={isRefetching || cleanMutation.isPending} />

      <OperationProgressModal
        isOpen={cleanMutation.isPending}
        title={
          useTrash
            ? `Moving Files to ${platform.trash_name}`
            : "Permanently Deleting Files"
        }
        stage={
          useTrash
            ? `Safely moving selected files to ${platform.os_label} ${platform.trash_name}…`
            : "Permanently removing selected files…"
        }
        indeterminate={true}
        subdetail={`${selectedCount} file(s) (${formatBytes(totalSelectedBytes)})`}
      />

      <ViewHeader
        icon={FileStack}
        iconColor="text-[#ff9f0a]"
        iconBg="bg-[#ff9f0a]/12 border-[#ff9f0a]/20"
        title="Large & Old Files · Storage Manager"
        description={`Hunt down oversized or untouched files, sweep forgotten ${platform.installer_label} installers, and see top heavy folders.`}
        actions={
          activeTab === "large-old" ? (
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => refetch()}
                isLoading={isLoading || isRefetching}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Rescan
              </Button>
              <Button
                variant={useTrash ? "primary" : "danger"}
                size="sm"
                disabled={selectedCount === 0 || cleanMutation.isPending}
                onClick={() => setConfirmOpen(true)}
              >
                <Trash2 className="h-3.5 w-3.5" />
                {useTrash ? `Move to ${platform.trash_name}` : "Delete"} (
                {formatBytes(totalSelectedBytes)})
              </Button>
            </div>
          ) : undefined
        }
      />

      <div className="flex-shrink-0">
        <CategoryTabs
          tabs={primaryTabs}
          activeTab={activeTab}
          onChange={(id) => setActiveTab(id as StorageManagerTab)}
        />
      </div>

      {errorMsg && (
        <ErrorBanner message={errorMsg} onDismiss={() => setErrorMsg(null)} />
      )}

      {activeTab === "installers" ? (
        <div className="flex-1 overflow-y-auto mac-scroll">
          <InstallersSweeperPanel />
        </div>
      ) : activeTab === "breakdown" ? (
        <div className="flex-1 overflow-y-auto mac-scroll">
          <StorageOverviewPanel />
        </div>
      ) : (
        <>
          {/* Scope, Size & Age Filter Toolbar Card */}
          <div className="mac-card px-3.5 py-2.5 space-y-2.5 flex-shrink-0">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              {/* Scan Scope Switcher */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] text-white/45 mr-0.5">Scope:</span>
                {(
                  [
                    { id: "home", label: "Entire Home (~)" },
                    { id: "user_folders", label: "User Folders" },
                    { id: "downloads", label: "Downloads" },
                    { id: "custom", label: "Custom Path" },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setScope(s.id)}
                    className={`px-2 py-0.5 rounded-[6px] text-[11.5px] border cursor-pointer transition-colors ${
                      scope === s.id
                        ? "bg-[#0a84ff]/20 border-[#0a84ff]/45 text-[#7dd3fc] font-medium"
                        : "bg-white/[0.03] border-white/[0.08] text-white/55 hover:text-white/85"
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              {/* Trash vs Permanent Toggle */}
              <label className="inline-flex items-center gap-1.5 text-[11.5px] text-white/70 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={useTrash}
                  onChange={(e) => setUseTrash(e.target.checked)}
                  className="accent-[#30d158] cursor-pointer"
                />
                Move to {platform.trash_name} (Safe)
              </label>
            </div>

            {scope === "custom" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setAppliedCustomPath(customPathInput.trim());
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  placeholder={`Enter folder path, e.g. ${platform.workspace_placeholder}`}
                  value={customPathInput}
                  onChange={(e) => setCustomPathInput(e.target.value)}
                  className="flex-1 h-7 bg-black/25 border border-white/[0.1] rounded-[7px] px-2.5 text-[12px] font-mono text-white/90 placeholder-white/30 focus:outline-none focus:border-[#0a84ff]"
                />
                <Button
                  type="submit"
                  variant="secondary"
                  size="sm"
                  disabled={!customPathInput.trim()}
                >
                  Scan Folder
                </Button>
              </form>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-white/[0.06]">
              {/* Min Size Pills */}
              <div className="flex items-center gap-2 flex-wrap">
                <div className="inline-flex items-center gap-0.5 p-[2px] rounded-[7px] bg-black/25 border border-white/[0.06]">
                  <span className="text-white/40 px-1.5 text-[10.5px]">Min:</span>
                  {MIN_SIZE_OPTIONS.map((mb) => (
                    <button
                      key={mb}
                      type="button"
                      onClick={() => setMinSizeMb(mb)}
                      className={`px-2 py-0.5 rounded-[5px] text-[11px] cursor-pointer tabular-nums transition-colors ${
                        minSizeMb === mb
                          ? "bg-white/[0.14] text-white font-medium"
                          : "text-white/50 hover:text-white/85"
                      }`}
                    >
                      &gt;{mb >= 1000 ? "1GB" : `${mb}MB`}
                    </button>
                  ))}
                </div>

                {/* Age / Staleness Filter Pills */}
                <div className="inline-flex items-center gap-0.5 p-[2px] rounded-[7px] bg-black/25 border border-white/[0.06]">
                  <span className="text-white/40 px-1.5 text-[10.5px] inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    Age:
                  </span>
                  {AGE_OPTIONS.map((opt) => (
                    <button
                      key={opt.days}
                      type="button"
                      onClick={() => setMinAgeDays(opt.days)}
                      className={`px-2 py-0.5 rounded-[5px] text-[11px] cursor-pointer transition-colors ${
                        minAgeDays === opt.days
                          ? "bg-[#ff9f0a]/20 text-[#ffd180] font-medium"
                          : "text-white/50 hover:text-white/85"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Search & Sort */}
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-white/35 pointer-events-none" />
                  <input
                    type="text"
                    placeholder="Filter name/path…"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="h-7 w-36 bg-black/25 border border-white/[0.09] rounded-[6px] pl-6 pr-2 text-[11.5px] text-white/85 placeholder-white/30 focus:outline-none focus:border-[#0a84ff]"
                  />
                </div>
                <div className="flex items-center gap-1 h-7 bg-white/[0.05] border border-white/[0.08] rounded-[6px] px-2">
                  <ArrowUpDown className="h-3 w-3 text-white/45" />
                  <select
                    value={sortMode}
                    onChange={(e) => setSortMode(e.target.value as SortMode)}
                    aria-label="Sort large files"
                    className="bg-transparent text-white/80 text-[11.5px] focus:outline-none cursor-pointer"
                  >
                    <option value="size_desc" className="bg-[#23262b]">
                      Largest First
                    </option>
                    <option value="age_oldest" className="bg-[#23262b]">
                      Oldest First
                    </option>
                    <option value="age_newest" className="bg-[#23262b]">
                      Newest First
                    </option>
                    <option value="name_asc" className="bg-[#23262b]">
                      Name A–Z
                    </option>
                  </select>
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 flex-shrink-0 flex-wrap">
            <CategoryTabs
              tabs={fileTypeTabs}
              activeTab={fileTypeFilter}
              onChange={setFileTypeFilter}
            />
            <span className="text-[11.5px] text-white/45 tabular-nums">
              {filteredFiles.length} file(s) · {formatBytes(totalFilteredBytes)} total
            </span>
          </div>

          {/* Results List */}
          <div className="flex-1 overflow-y-auto mac-scroll pb-2">
            {isLoading ? (
              <LoadingState
                title="Scanning Large & Old Files"
                label="Finding oversized and untouched files across your selected scope…"
              />
            ) : filteredFiles.length === 0 ? (
              <EmptyState
                title="No Matching Large Files"
                description="Try lowering the minimum size threshold, setting Age to 'Any Age', or switching scan scope."
              />
            ) : (
              <div className="mac-group divide-y divide-white/[0.06]">
                <div className="px-3.5 py-2 bg-white/[0.02] flex items-center justify-between text-[11px] text-white/45">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <Checkbox
                      checked={isAllSelected}
                      onChange={() => (isAllSelected ? clearAll() : selectAll())}
                      aria-label="Select all matching large files"
                    />
                    <span>Select All ({filteredFiles.length})</span>
                  </label>
                  <span className="tabular-nums">
                    {selectedCount} selected ({formatBytes(totalSelectedBytes)})
                  </span>
                </div>

                {filteredFiles.map((file) => {
                  const ageDays = getAgeDays(file.last_modified, nowSecs);
                  const isStale = ageDays >= 90;

                  return (
                    <div
                      key={file.id}
                      className="flex items-center justify-between px-3.5 py-2.5 hover:bg-white/[0.03] transition-colors gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <Checkbox
                          checked={selectedSet.has(file.id)}
                          onChange={() => toggleItem(file.id)}
                          aria-label={`Select ${file.name}`}
                        />
                        <div className="h-8 w-8 rounded-[8px] bg-white/[0.05] border border-white/[0.08] flex items-center justify-center flex-shrink-0">
                          {renderFileIcon(file.file_type)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[13px] font-medium text-white/92 truncate">
                              {file.name}
                            </span>
                            {file.extension && (
                              <Badge variant="neutral">
                                .{file.extension.toUpperCase()}
                              </Badge>
                            )}
                            {isStale && (
                              <Badge variant="amber">
                                {formatAgeLabel(ageDays)}
                              </Badge>
                            )}
                          </div>
                          <p className="text-[11px] text-white/40 font-mono truncate select-text">
                            {file.path}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 flex-shrink-0 tabular-nums">
                        <span className="text-[11px] text-white/40 hidden md:inline">
                          {formatTimestamp(file.last_modified)}
                        </span>
                        <span className="text-[12.5px] font-semibold text-[#5ac8fa] w-20 text-right">
                          {formatBytes(file.size_bytes)}
                        </span>
                        <button
                          type="button"
                          title={revealLabel}
                          onClick={() => revealInFileManager(file.path)}
                          className="h-7 w-7 rounded-[6px] flex items-center justify-center text-white/40 hover:bg-white/[0.08] hover:text-white/90 transition-colors cursor-pointer"
                        >
                          <FolderOpen className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {/* Confirm Removal Modal */}
      {confirmOpen && (
        <Modal
          isOpen={confirmOpen}
          preventClose={cleanMutation.isPending}
          onClose={() => setConfirmOpen(false)}
          title={
            useTrash
              ? `Move ${selectedCount} File(s) to ${platform.trash_name}`
              : `Permanently Delete ${selectedCount} File(s)`
          }
        >
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 p-3 rounded-[9px] border border-[#ff9f0a]/25 bg-[#ff9f0a]/10 text-[#ffd180] text-[12.5px] leading-snug">
              <AlertTriangle className="h-4 w-4 text-[#ff9f0a] flex-shrink-0 mt-0.5" />
              <span>
                {useTrash
                  ? `Selected files (${formatBytes(totalSelectedBytes)}) will be moved safely to your ${platform.os_label} ${platform.trash_name} so you can restore them if needed.`
                  : `Selected files (${formatBytes(totalSelectedBytes)}) will be permanently deleted and cannot be recovered.`}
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
              <Button
                variant={useTrash ? "primary" : "danger"}
                size="md"
                onClick={handleConfirmDelete}
                isLoading={cleanMutation.isPending}
              >
                <Trash2 className="h-3.5 w-3.5" />
                {useTrash ? `Move to ${platform.trash_name}` : "Delete Permanently"}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
