import React from "react";
import {
  useApplicationsQuery,
  useOrphanedLeftoversQuery,
  useUninstallAppMutation,
  useResetAppMutation,
} from "../api";
import { useCleanMutation } from "@/features/smart-scan/api";
import { AppItem, AppSortOption } from "../types";
import { CleanItem } from "@/types";
import { useAppStore } from "@/stores/useAppStore";
import { useItemSelection } from "@/hooks/useItemSelection";
import { ViewHeader } from "@/components/ui/ViewHeader";
import { CategoryTabs } from "@/components/ui/CategoryTabs";
import { CleanItemList } from "@/components/ui/CleanItemList";
import { LoadingState } from "@/components/ui/LoadingState";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { TopProgressBar } from "@/components/ui/TopProgressBar";
import { OperationProgressModal } from "@/components/ui/OperationProgressModal";
import { buildCategoryTabs, formatBytes } from "@/utils/formatters";
import { isRevealableFilesystemPath } from "@/utils/path";
import { revealInFileManager } from "@/services/tauri";
import { usePlatform } from "@/context/PlatformContext";
import {
  Package,
  RefreshCw,
  Search,
  FolderOpen,
  Trash2,
  AlertTriangle,
  Layers,
  ArrowUpDown,
  Loader2,
  RotateCcw,
  Ghost,
} from "lucide-react";

export const AppManagerView: React.FC = () => {
  const { platform, isMac, isWindows, revealLabel } = usePlatform();
  const [activeTab, setActiveTab] = React.useState<"apps" | "orphans">("apps");
  const [orphanCategory, setOrphanCategory] = React.useState<string>("all");
  const [searchQuery, setSearchQuery] = React.useState<string>("");
  const [sortBy, setSortBy] = React.useState<AppSortOption>("size_desc");
  const [appToUninstall, setAppToUninstall] = React.useState<AppItem | null>(null);
  const [appToReset, setAppToReset] = React.useState<AppItem | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [orphanStatus, setOrphanStatus] = React.useState<{
    text: string;
    variant: "danger" | "warn";
  } | null>(null);

  const {
    data: apps = [],
    isLoading,
    refetch,
    isRefetching,
  } = useApplicationsQuery(activeTab === "apps");

  const {
    data: orphanSummary,
    isLoading: isOrphansLoading,
    refetch: refetchOrphans,
    isRefetching: isOrphansRefetching,
  } = useOrphanedLeftoversQuery(activeTab === "orphans");

  const uninstallMutation = useUninstallAppMutation();
  const resetMutation = useResetAppMutation();
  const cleanMutation = useCleanMutation();
  const setLastReclaimed = useAppStore((state) => state.setLastReclaimed);

  const filteredAndSortedApps = React.useMemo(() => {
    let result = apps;
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      result = result.filter(
        (a) =>
          a.name.toLowerCase().includes(query) ||
          a.bundle_id.toLowerCase().includes(query) ||
          (a.publisher?.toLowerCase().includes(query) ?? false)
      );
    }

    return [...result].sort((a, b) => {
      switch (sortBy) {
        case "size_desc":
          return b.total_size - a.total_size;
        case "size_asc":
          return a.total_size - b.total_size;
        case "name_asc":
          return a.name.localeCompare(b.name);
        case "name_desc":
          return b.name.localeCompare(a.name);
        case "leftovers_desc":
          return b.leftovers_size - a.leftovers_size;
        default:
          return 0;
      }
    });
  }, [apps, searchQuery, sortBy]);

  const totalAppSize = React.useMemo(
    () => apps.reduce((acc, curr) => acc + curr.total_size, 0),
    [apps]
  );

  // Orphaned Leftovers (Pearcleaner) selection
  const orphanItems = React.useMemo(() => orphanSummary?.items ?? [], [orphanSummary]);
  const orphanCategories = React.useMemo(
    () => buildCategoryTabs(orphanItems),
    [orphanItems]
  );
  const effectiveOrphanCategory =
    orphanCategory === "all" || orphanCategories.some((c) => c.id === orphanCategory)
      ? orphanCategory
      : "all";

  const filteredOrphans = React.useMemo(() => {
    if (effectiveOrphanCategory === "all") return orphanItems;
    return orphanItems.filter((i) => i.category === effectiveOrphanCategory);
  }, [orphanItems, effectiveOrphanCategory]);

  const filteredOrphanBytes = React.useMemo(
    () => filteredOrphans.reduce((acc, i) => acc + i.size_bytes, 0),
    [filteredOrphans]
  );

  const {
    selectedIds: selectedOrphanIds,
    selectedSet: selectedOrphanSet,
    toggleItem: toggleOrphan,
    selectAll: selectAllOrphans,
    clearAll: clearAllOrphans,
    selectedCount: selectedOrphanCount,
    totalSelectedBytes: selectedOrphanBytes,
  } = useItemSelection<CleanItem>({
    items: filteredOrphans,
    getItemId: (i) => i.id,
    getItemBytes: (i) => i.size_bytes,
  });

  const handleConfirmUninstall = async () => {
    if (!appToUninstall) return;
    setActionError(null);
    try {
      await uninstallMutation.mutateAsync({
        appPath: appToUninstall.app_path,
        leftoverPaths: appToUninstall.leftover_paths,
        uninstallCommand: appToUninstall.uninstall_command,
      });
      const reclaimed = appToUninstall.total_size;
      setAppToUninstall(null);
      setLastReclaimed(reclaimed);
    } catch (e) {
      setActionError(String(e));
    }
  };

  const handleConfirmReset = async () => {
    if (!appToReset) return;
    setActionError(null);
    try {
      const reclaimed = await resetMutation.mutateAsync(appToReset.leftover_paths);
      setAppToReset(null);
      if (reclaimed > 0) {
        setLastReclaimed(reclaimed);
      }
    } catch (e) {
      setActionError(String(e));
    }
  };

  const handleCleanOrphans = async () => {
    const paths = filteredOrphans
      .filter((i) => selectedOrphanSet.has(i.id))
      .map((i) => i.path);
    if (paths.length === 0) return;
    setOrphanStatus(null);

    try {
      const res = await cleanMutation.mutateAsync({ paths, useTrash: false });
      clearAllOrphans();
      if (res.reclaimed_bytes > 0) {
        setLastReclaimed(res.reclaimed_bytes);
      }
      if (res.failed_items.length > 0) {
        setOrphanStatus({
          text: `Cleaned with ${res.failed_items.length} skipped item(s): ${res.failed_items[0]}`,
          variant: "warn",
        });
      }
      refetchOrphans();
    } catch (e) {
      setOrphanStatus({
        text: `Failed to remove orphaned leftovers: ${String(e)}`,
        variant: "danger",
      });
    }
  };

  return (
    <div className="h-full flex flex-col px-5 py-4 space-y-3.5 overflow-hidden relative">
      <TopProgressBar isLoading={isRefetching || isOrphansRefetching} />

      <OperationProgressModal
        isOpen={cleanMutation.isPending}
        title="Cleaning Orphaned Leftovers"
        stage="Permanently removing residual folders from uninstalled apps…"
        indeterminate={true}
        subdetail={`${selectedOrphanCount} items (${formatBytes(selectedOrphanBytes)})`}
      />

      <ViewHeader
        icon={Package}
        iconColor="text-[#ff9f0a]"
        iconBg="bg-[#ff9f0a]/12 border-[#ff9f0a]/20"
        title="Application Uninstaller & Orphans"
        description="Deep-uninstall apps, reset app settings to factory defaults, or sweep orphaned leftovers."
        actions={
          <div className="flex items-center gap-2">
            {/* Segmented Mode Switcher */}
            <div className="flex items-center bg-black/25 p-0.5 rounded-[7px] border border-white/[0.08]">
              <button
                type="button"
                onClick={() => setActiveTab("apps")}
                className={`px-2.5 py-1 rounded-[5px] text-[11.5px] font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
                  activeTab === "apps"
                    ? "bg-white/[0.12] text-white"
                    : "text-white/55 hover:text-white/85"
                }`}
              >
                <Package className="h-3 w-3" />
                Installed Apps
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("orphans")}
                className={`px-2.5 py-1 rounded-[5px] text-[11.5px] font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
                  activeTab === "orphans"
                    ? "bg-white/[0.12] text-white"
                    : "text-white/55 hover:text-white/85"
                }`}
              >
                <Ghost className="h-3 w-3" />
                Orphaned Leftovers
              </button>
            </div>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => (activeTab === "apps" ? refetch() : refetchOrphans())}
              isLoading={
                activeTab === "apps"
                  ? isLoading || isRefetching
                  : isOrphansLoading || isOrphansRefetching
              }
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Rescan
            </Button>

            {activeTab === "orphans" && (
              <Button
                variant="danger"
                size="sm"
                onClick={handleCleanOrphans}
                disabled={selectedOrphanCount === 0 || cleanMutation.isPending}
                isLoading={cleanMutation.isPending}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clean ({formatBytes(selectedOrphanBytes)})
              </Button>
            )}
          </div>
        }
      />

      {activeTab === "apps" ? (
        <>
          {/* Search, Sort & Summary Bar */}
          <div className="flex items-center justify-between gap-3 flex-shrink-0 flex-wrap">
            <div className="flex items-center gap-2 flex-1 min-w-[240px]">
              <div className="relative flex-1 max-w-xs">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-white/35 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Filter applications…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full h-7 bg-black/25 border border-white/[0.1] rounded-[7px] pl-8 pr-3 text-[12.5px] text-white/90 placeholder-white/35 focus:outline-none focus:border-[#0a84ff]"
                />
              </div>

              <div className="flex items-center gap-1.5 h-7 bg-white/[0.05] border border-white/[0.08] rounded-[7px] px-2.5 flex-shrink-0">
                <ArrowUpDown className="h-3 w-3 text-white/45" />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as AppSortOption)}
                  aria-label="Sort applications"
                  className="bg-transparent text-white/80 text-[12px] focus:outline-none cursor-pointer"
                >
                  <option value="size_desc" className="bg-[#23262b] text-white">
                    Size: Largest
                  </option>
                  <option value="size_asc" className="bg-[#23262b] text-white">
                    Size: Smallest
                  </option>
                  <option value="name_asc" className="bg-[#23262b] text-white">
                    Name: A–Z
                  </option>
                  <option value="name_desc" className="bg-[#23262b] text-white">
                    Name: Z–A
                  </option>
                  <option value="leftovers_desc" className="bg-[#23262b] text-white">
                    Leftovers: Largest
                  </option>
                </select>
              </div>
            </div>

            <div className="flex items-center gap-3 text-[12px] text-white/50 tabular-nums flex-shrink-0">
              <span>{apps.length} apps</span>
              <span className="text-white/20">•</span>
              <span className="text-white/85 font-medium">
                {formatBytes(totalAppSize)} total
              </span>
            </div>
          </div>

          {/* Grouped App List */}
          <div className="flex-1 overflow-y-auto mac-scroll pb-2">
            {isLoading || isRefetching ? (
              <LoadingState
                title="Scanning Applications"
                label={
                  isWindows
                    ? "Reading Windows Uninstall Registry & Program Files…"
                    : "Reading /Applications and parsing bundle trees…"
                }
                stages={
                  isWindows
                    ? [
                        "Reading HKLM & HKCU Uninstall Registry keys…",
                        "Resolving install locations, versions & publishers…",
                        "Scanning %APPDATA% & %LOCALAPPDATA% leftover footprints…",
                        "Calculating leftover storage usage…",
                        "Finalizing application catalog…",
                      ]
                    : [
                        "Reading /Applications and ~/Applications…",
                        "Parsing Info.plist bundle signatures & versions…",
                        "Analyzing Containers, Application Support & Cache footprints…",
                        "Calculating leftover storage usage…",
                        "Finalizing application catalog…",
                      ]
                }
              />
            ) : filteredAndSortedApps.length === 0 ? (
              <EmptyState
                title="No Matching Applications"
                description="Try searching with a different application or bundle identifier."
              />
            ) : (
              <div className="mac-group divide-y divide-white/[0.06]">
                {filteredAndSortedApps.map((app) => (
                  <div
                    key={app.id}
                    className="group flex items-center justify-between px-3.5 py-2.5 hover:bg-white/[0.035] transition-colors gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="h-8 w-8 rounded-[8px] bg-white/[0.06] border border-white/[0.08] text-[#ff9f0a] flex items-center justify-center flex-shrink-0">
                        <Layers className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[13px] font-medium text-white/92 truncate">
                            {app.name}
                          </span>
                          <Badge variant="neutral" className="flex-shrink-0">
                            v{app.version}
                          </Badge>
                        </div>
                        <p className="text-[11px] text-white/40 truncate font-mono">
                          {app.publisher
                            ? `${app.publisher} · ${app.bundle_id}`
                            : app.bundle_id}
                        </p>
                        {app.leftovers_size > 0 && (
                          <p className="text-[11px] text-[#30d158] mt-0.5 tabular-nums">
                            +{formatBytes(app.leftovers_size)} associated leftovers ({app.leftover_paths.length} items)
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 flex-shrink-0">
                      <div className="text-right tabular-nums">
                        <span className="text-[13px] font-semibold text-white/90 block leading-tight">
                          {formatBytes(app.total_size)}
                        </span>
                        <span className="text-[11px] text-white/40 block">
                          App: {formatBytes(app.app_size)}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {isRevealableFilesystemPath(app.app_path) && (
                          <button
                            type="button"
                            title={revealLabel}
                            aria-label={`${revealLabel}: ${app.name}`}
                            onClick={() => revealInFileManager(app.app_path)}
                            className="h-7 w-7 rounded-[6px] flex items-center justify-center text-white/45 hover:bg-white/[0.08] hover:text-white/90 transition-colors cursor-pointer"
                          >
                            <FolderOpen className="h-3.5 w-3.5" />
                          </button>
                        )}

                        {app.leftover_paths.length > 0 && (
                          <Button
                            variant="secondary"
                            size="sm"
                            title="Reset app data & preferences without deleting the app"
                            onClick={() => {
                              setActionError(null);
                              setAppToReset(app);
                            }}
                          >
                            <RotateCcw className="h-3 w-3" />
                            Reset
                          </Button>
                        )}

                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setActionError(null);
                            setAppToUninstall(app);
                          }}
                          className="hover:bg-[#ff453a]/15 hover:text-[#ff6961] hover:border-[#ff453a]/30"
                        >
                          <Trash2 className="h-3 w-3" />
                          Uninstall
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      ) : (
        <>
          {orphanStatus && (
            <ErrorBanner
              message={orphanStatus.text}
              variant={orphanStatus.variant}
              onDismiss={() => setOrphanStatus(null)}
            />
          )}

          <CategoryTabs
            tabs={orphanCategories}
            activeTab={effectiveOrphanCategory}
            onChange={setOrphanCategory}
          />

          <div className="flex-1 overflow-y-auto mac-scroll pb-2">
            {isOrphansLoading && !orphanSummary ? (
              <LoadingState
                title="Scanning Orphaned Leftovers"
                label={
                  isWindows
                    ? "Cross-checking AppData folders against installed Windows applications…"
                    : "Cross-checking ~/Library against installed macOS applications…"
                }
                stages={
                  isWindows
                    ? [
                        "Indexing installed applications in Registry & Program Files…",
                        "Checking %APPDATA% & %LOCALAPPDATA% directories…",
                        "Matching vendor & app folders against installed catalog…",
                        "Filtering out Microsoft, Windows & system services…",
                      ]
                    : [
                        "Indexing installed bundles in /Applications & ~/Applications…",
                        "Checking ~/Library/Application Support & Caches…",
                        "Scanning Containers, Saved State & HTTPStorages…",
                        "Filtering out Apple & system services…",
                      ]
                }
              />
            ) : (
              <CleanItemList
                items={filteredOrphans}
                selectedIds={selectedOrphanIds}
                onToggleItem={toggleOrphan}
                onSelectAll={selectAllOrphans}
                onClearAll={clearAllOrphans}
                totalBytes={filteredOrphanBytes}
                badgeVariant="amber"
                emptyTitle="No Orphaned Leftovers"
                emptyDescription={
                  isWindows
                    ? "All detected AppData folders match currently installed applications."
                    : "All detected ~/Library folders match currently installed applications."
                }
              />
            )}
          </div>
        </>
      )}

      {/* Uninstall Confirmation Modal */}
      {appToUninstall && (
        <Modal
          isOpen={Boolean(appToUninstall)}
          preventClose={uninstallMutation.isPending}
          onClose={() => {
            if (!uninstallMutation.isPending) {
              setActionError(null);
              setAppToUninstall(null);
            }
          }}
          title={
            uninstallMutation.isPending
              ? `Uninstalling ${appToUninstall.name}…`
              : `Uninstall ${appToUninstall.name}`
          }
        >
          {uninstallMutation.isPending ? (
            <div className="py-5 flex flex-col items-center text-center space-y-3">
              <Loader2 className="h-6 w-6 text-[#ff453a] animate-spin" />
              <p className="text-[13px] font-medium text-white/90">
                {isWindows && appToUninstall.uninstall_command
                  ? `Running native uninstaller and cleaning ${appToUninstall.leftover_paths.length} residual items…`
                  : `Removing application and ${appToUninstall.leftover_paths.length} residual items…`}
              </p>
              <div className="w-full max-w-xs pt-1">
                <ProgressBar indeterminate color="rose" size="xs" />
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="p-3 rounded-[9px] bg-[#ff9f0a]/10 border border-[#ff9f0a]/25 flex items-start gap-2.5 text-[12.5px] text-white/85">
                <AlertTriangle className="h-4 w-4 text-[#ff9f0a] flex-shrink-0 mt-0.5" />
                <div>
                  <strong className="text-[#ffb340] font-semibold block mb-0.5">
                    Permanent Removal
                  </strong>
                  {isWindows && appToUninstall.uninstall_command
                    ? `Launches the app's native ${platform.os_label} uninstaller and then removes all associated AppData caches and leftover folders.`
                    : "The application bundle and all associated user data, caches, and preferences will be permanently deleted and cannot be recovered."}
                </div>
              </div>

              <div className="mac-group divide-y divide-white/[0.06] text-[12.5px]">
                <div className="px-3.5 py-2 flex justify-between gap-4">
                  <span className="text-white/45">
                    {isMac ? "Bundle" : "Location"}
                  </span>
                  <span className="text-right truncate font-mono text-[11.5px] text-white/80 max-w-xs">
                    {appToUninstall.app_path || appToUninstall.bundle_id}
                  </span>
                </div>
                <div className="px-3.5 py-2 flex justify-between tabular-nums">
                  <span className="text-white/45">Application Size</span>
                  <span className="text-white/85">{formatBytes(appToUninstall.app_size)}</span>
                </div>
                <div className="px-3.5 py-2 flex justify-between tabular-nums">
                  <span className="text-white/45">Residual Leftovers</span>
                  <span className="text-[#30d158]">
                    {formatBytes(appToUninstall.leftovers_size)} ({appToUninstall.leftover_paths.length} items)
                  </span>
                </div>
                <div className="px-3.5 py-2 flex justify-between font-semibold tabular-nums">
                  <span className="text-white/85">Total Reclaimable</span>
                  <span className="text-[#0a84ff]">{formatBytes(appToUninstall.total_size)}</span>
                </div>
              </div>

              {appToUninstall.leftover_paths.length > 0 && (
                <div className="p-2.5 rounded-[8px] bg-black/25 border border-white/[0.08] max-h-28 overflow-y-auto space-y-1">
                  <span className="text-[10.5px] font-medium text-white/45 block">
                    Detected residual paths:
                  </span>
                  {appToUninstall.leftover_paths.map((p) => (
                    <div key={p} className="text-[11px] text-white/60 font-mono truncate">
                      • {p}
                    </div>
                  ))}
                </div>
              )}

              {actionError && (
                <div className="p-2.5 rounded-[8px] bg-[#ff453a]/10 border border-[#ff453a]/30 text-[#ff6961] text-[12px]">
                  Uninstall failed: {actionError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.08]">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setAppToUninstall(null)}
                >
                  Cancel
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={handleConfirmUninstall}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Uninstall ({formatBytes(appToUninstall.total_size)})
                </Button>
              </div>
            </div>
          )}
        </Modal>
      )}

      {/* App Reset Confirmation Modal (Pearcleaner / CleanMyMac Reset) */}
      {appToReset && (
        <Modal
          isOpen={Boolean(appToReset)}
          preventClose={resetMutation.isPending}
          onClose={() => {
            if (!resetMutation.isPending) {
              setActionError(null);
              setAppToReset(null);
            }
          }}
          title={`Reset ${appToReset.name}`}
        >
          <div className="space-y-4">
            <div className="p-3 rounded-[9px] bg-[#0a84ff]/10 border border-[#0a84ff]/25 flex items-start gap-2.5 text-[12.5px] text-white/85">
              <RotateCcw className="h-4 w-4 text-[#0a84ff] flex-shrink-0 mt-0.5" />
              <div>
                <strong className="text-[#5ac8fa] font-semibold block mb-0.5">
                  Factory Reset App Data
                </strong>
                Keeps <strong>{isMac ? `${appToReset.name}.app` : appToReset.name}</strong> installed while permanently deleting {appToReset.leftover_paths.length} cache, preference, and support items ({formatBytes(appToReset.leftovers_size)}).
              </div>
            </div>

            {actionError && (
              <div className="p-2.5 rounded-[8px] bg-[#ff453a]/10 border border-[#ff453a]/30 text-[#ff6961] text-[12px]">
                Reset failed: {actionError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.08]">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setAppToReset(null)}
                disabled={resetMutation.isPending}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleConfirmReset}
                isLoading={resetMutation.isPending}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset App ({formatBytes(appToReset.leftovers_size)})
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
