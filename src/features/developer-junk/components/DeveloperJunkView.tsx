import React from "react";
import {
  useDeveloperJunkQuery,
  useDevWorkspacesQuery,
  useProjectBuildsQuery,
  useRuntimeVersionsQuery,
  useShellProfileQuery,
  PROJECT_BUILDS_QUERY_KEY,
} from "../api";
import { RuntimeVersionsPanel } from "./RuntimeVersionsPanel";
import { ShellProfilerPanel } from "./ShellProfilerPanel";
import { useCleanMutation } from "@/features/smart-scan/api";
import { useAppStore } from "@/stores/useAppStore";
import { useItemSelection } from "@/hooks/useItemSelection";
import { useQueryClient } from "@tanstack/react-query";
import { ViewHeader } from "@/components/ui/ViewHeader";
import { CategoryTabs } from "@/components/ui/CategoryTabs";
import { CleanItemList } from "@/components/ui/CleanItemList";
import { LoadingState } from "@/components/ui/LoadingState";
import { TopProgressBar } from "@/components/ui/TopProgressBar";
import { OperationProgressModal } from "@/components/ui/OperationProgressModal";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { Button } from "@/components/ui/Button";
import { buildCategoryTabs, formatBytes } from "@/utils/formatters";
import { shortenHomePath } from "@/utils/path";
import { usePlatform } from "@/context/PlatformContext";
import { Terminal, RefreshCw, Trash2, FolderSearch, Search } from "lucide-react";
import { CleanItem } from "@/types";

const ARTIFACT_OPTIONS = [
  { id: "node_modules", label: "node_modules" },
  { id: "target", label: "target (Rust/Maven)" },
  { id: ".next", label: ".next" },
  { id: "build", label: "build" },
  { id: "dist", label: "dist" },
  { id: "out", label: "out" },
  { id: ".venv", label: ".venv" },
  { id: "Pods", label: "Pods" },
  { id: ".gradle", label: ".gradle" },
  { id: ".nuxt", label: ".nuxt" },
  { id: ".turbo", label: ".turbo" },
  { id: "__pycache__", label: "__pycache__" },
] as const;

export const DeveloperJunkView: React.FC = () => {
  const queryClient = useQueryClient();
  const { platform, isMac } = usePlatform();
  const [sectionTab, setSectionTab] = React.useState<
    "caches" | "runtimes" | "shell"
  >("caches");
  const {
    data: summary,
    isLoading,
    refetch,
    isRefetching,
  } = useDeveloperJunkQuery();
  const { data: detectedWorkspaces = [] } = useDevWorkspacesQuery();
  const { data: runtimes = [] } = useRuntimeVersionsQuery(
    sectionTab === "runtimes"
  );
  const { data: shellProfile } = useShellProfileQuery(sectionTab === "shell");
  const cleanMutation = useCleanMutation();
  const setLastReclaimed = useAppStore((state) => state.setLastReclaimed);

  const [activeCategory, setActiveCategory] = React.useState<string>("all");
  const [customDirInput, setCustomDirInput] = React.useState<string>("");
  const [selectedWorkspace, setSelectedWorkspace] = React.useState<string | null>(
    null
  );
  const [selectedArtifacts, setSelectedArtifacts] = React.useState<string[]>(() =>
    isMac
      ? ["node_modules", "target", ".next", "build", "dist", ".venv", "Pods"]
      : ["node_modules", "target", ".next", "build", "dist", ".venv"]
  );
  const [statusMessage, setStatusMessage] = React.useState<{
    text: string;
    variant: "danger" | "warn";
  } | null>(null);

  // Derived active workspace: explicit user pick, or first auto-detected workspace (e.g. ~/CODE)
  const activeWorkspace = selectedWorkspace ?? detectedWorkspaces[0] ?? undefined;

  const {
    data: projectArtifacts = [],
    isLoading: isProjectLoading,
    isFetching: isProjectFetching,
    refetch: refetchProjects,
    error: projectError,
  } = useProjectBuildsQuery(
    activeWorkspace,
    selectedArtifacts,
    sectionTab === "caches"
  );

  const defaultItems = React.useMemo(() => summary?.items ?? [], [summary]);
  const allItems = React.useMemo(() => {
    const seen = new Set<string>();
    const merged: CleanItem[] = [];
    for (const item of [...projectArtifacts, ...defaultItems]) {
      if (!seen.has(item.path)) {
        seen.add(item.path);
        merged.push(item);
      }
    }
    return merged.sort((a, b) => b.size_bytes - a.size_bytes);
  }, [defaultItems, projectArtifacts]);

  const categories = React.useMemo(
    () => buildCategoryTabs(allItems),
    [allItems]
  );

  const effectiveCategory =
    activeCategory === "all" || categories.some((c) => c.id === activeCategory)
      ? activeCategory
      : "all";

  const filteredItems = React.useMemo(() => {
    if (effectiveCategory === "all") return allItems;
    return allItems.filter((i) => i.category === effectiveCategory);
  }, [allItems, effectiveCategory]);

  const filteredTotalBytes = React.useMemo(
    () => filteredItems.reduce((acc, i) => acc + i.size_bytes, 0),
    [filteredItems]
  );

  const {
    selectedIds,
    selectedSet,
    toggleItem,
    selectAll,
    clearAll,
    selectedCount,
    totalSelectedBytes,
  } = useItemSelection<CleanItem>({
    items: filteredItems,
    getItemId: (i) => i.id,
    getItemBytes: (i) => i.size_bytes,
  });

  const primaryTabs = React.useMemo(
    () => [
      { id: "caches", label: "Caches & Project Builds", count: allItems.length },
      { id: "runtimes", label: "Runtime Versions", count: runtimes.length },
      {
        id: "shell",
        label: "Shell Optimizer",
        count: shellProfile?.bottlenecks.length,
      },
    ],
    [allItems.length, runtimes.length, shellProfile?.bottlenecks.length]
  );

  const toggleArtifactType = (id: string) => {
    setSelectedArtifacts((prev) =>
      prev.includes(id)
        ? prev.length > 1
          ? prev.filter((x) => x !== id)
          : prev
        : [...prev, id]
    );
  };

  const handleScanCustomPath = (e: React.FormEvent) => {
    e.preventDefault();
    const target = customDirInput.trim();
    if (!target) return;
    setStatusMessage(null);
    setSelectedWorkspace(target);
  };

  const handleRescanAll = () => {
    setStatusMessage(null);
    void refetch();
    void refetchProjects();
  };

  const handleCleanSelected = async () => {
    const selectedPaths = filteredItems
      .filter((i) => selectedSet.has(i.id))
      .map((i) => i.path);

    if (selectedPaths.length === 0) return;
    setStatusMessage(null);

    try {
      const res = await cleanMutation.mutateAsync({
        paths: selectedPaths,
        useTrash: false,
      });

      clearAll();
      if (res.reclaimed_bytes > 0) {
        setLastReclaimed(res.reclaimed_bytes);
      }
      if (res.failed_items.length > 0) {
        setStatusMessage({
          text: `Cleaned with ${res.failed_items.length} skipped item(s): ${res.failed_items[0]}`,
          variant: "warn",
        });
      }
      await queryClient.invalidateQueries({ queryKey: PROJECT_BUILDS_QUERY_KEY });
    } catch (err) {
      setStatusMessage({
        text: `Cleanup error: ${String(err)}`,
        variant: "danger",
      });
    }
  };

  return (
    <div className="h-full flex flex-col px-5 py-4 space-y-3.5 overflow-hidden relative">
      <TopProgressBar isLoading={isRefetching || isProjectFetching} />

      <OperationProgressModal
        isOpen={cleanMutation.isPending}
        title="Cleaning Developer Artifacts"
        stage="Removing build folders, node_modules, target outputs, and package caches…"
        indeterminate={true}
        subdetail={`${selectedCount} items (${formatBytes(totalSelectedBytes)})`}
      />

      <ViewHeader
        icon={Terminal}
        iconColor="text-[#bf5af2]"
        iconBg="bg-[#bf5af2]/12 border-[#bf5af2]/20"
        title="Developer Artifacts & Runtimes"
        description={`Auto-scans project builds (node_modules, target, build, .next), AI/MCP caches, runtimes, and ${platform.shell_profile_label}.`}
        actions={
          sectionTab === "caches" ? (
            <>
              <Button
                variant="secondary"
                size="sm"
                onClick={handleRescanAll}
                isLoading={isLoading || isRefetching || isProjectFetching}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Rescan
              </Button>

              <Button
                variant="primary"
                size="sm"
                onClick={handleCleanSelected}
                disabled={selectedCount === 0 || cleanMutation.isPending}
                isLoading={cleanMutation.isPending}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clean ({formatBytes(totalSelectedBytes)})
              </Button>
            </>
          ) : undefined
        }
      />

      <div className="flex-shrink-0">
        <CategoryTabs
          tabs={primaryTabs}
          activeTab={sectionTab}
          onChange={(id) => setSectionTab(id as "caches" | "runtimes" | "shell")}
        />
      </div>

      {sectionTab === "runtimes" ? (
        <div className="flex-1 overflow-y-auto mac-scroll">
          <RuntimeVersionsPanel />
        </div>
      ) : sectionTab === "shell" ? (
        <div className="flex-1 overflow-y-auto mac-scroll">
          <ShellProfilerPanel />
        </div>
      ) : (
        <>
          {(statusMessage || projectError) && (
            <ErrorBanner
              message={statusMessage?.text ?? `Workspace scan error: ${String(projectError)}`}
              variant={statusMessage?.variant ?? "warn"}
              onDismiss={statusMessage ? () => setStatusMessage(null) : undefined}
            />
          )}

          {/* Auto-Detected Workspaces & Project Build Artifact Scanner */}
          <div className="mac-card px-3.5 py-2.5 flex flex-col gap-2.5 flex-shrink-0">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="h-7 w-7 rounded-[7px] bg-[#bf5af2]/12 border border-[#bf5af2]/20 text-[#bf5af2] flex items-center justify-center flex-shrink-0">
                  <FolderSearch className="h-3.5 w-3.5" />
                </div>
                <div className="min-w-0">
                  <h4 className="text-[12.5px] font-medium text-white/90 leading-tight">
                    Project Build Artifacts{" "}
                    {activeWorkspace && (
                      <span className="text-[#d896ff] font-mono text-[11.5px]">
                        ({activeWorkspace})
                      </span>
                    )}
                  </h4>
                  <p className="text-[11.5px] text-white/45 truncate">
                    Auto-detected workspace · scans up to 7 levels deep for safe build outputs
                  </p>
                </div>
              </div>

              <form
                onSubmit={handleScanCustomPath}
                className="flex items-center gap-2 flex-1 max-w-sm"
              >
                <div className="relative flex-1">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-white/35 pointer-events-none" />
                  <input
                    type="text"
                    placeholder={activeWorkspace ?? platform.workspace_placeholder}
                    value={customDirInput}
                    onChange={(e) => setCustomDirInput(e.target.value)}
                    className="w-full h-7 bg-black/25 border border-white/[0.1] rounded-[7px] pl-8 pr-2.5 text-[12px] font-mono text-white/90 placeholder-white/30 focus:outline-none focus:border-[#0a84ff]"
                  />
                </div>
                <Button
                  type="submit"
                  variant="secondary"
                  size="sm"
                  isLoading={isProjectFetching}
                  disabled={!customDirInput.trim()}
                >
                  Scan
                </Button>
              </form>
            </div>

            {/* Detected Workspace Quick-Pills */}
            {detectedWorkspaces.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] text-white/40 mr-0.5">Workspaces:</span>
                {detectedWorkspaces.map((ws) => {
                  const isCurrent = activeWorkspace === ws;
                  const shortLabel = shortenHomePath(ws, platform.home_dir);
                  return (
                    <button
                      key={ws}
                      type="button"
                      onClick={() => {
                        setSelectedWorkspace(ws);
                        setCustomDirInput("");
                      }}
                      className={`px-2 py-0.5 rounded-[6px] text-[11px] font-mono border cursor-pointer transition-colors ${
                        isCurrent
                          ? "bg-[#0a84ff]/20 border-[#0a84ff]/45 text-[#7dd3fc]"
                          : "bg-white/[0.03] border-white/[0.08] text-white/55 hover:text-white/85"
                      }`}
                    >
                      {shortLabel}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Target Chips */}
            <div className="flex items-center gap-1.5 flex-wrap pt-1.5 border-t border-white/[0.06]">
              <span className="text-[11px] text-white/40 mr-1">Targets:</span>
              {ARTIFACT_OPTIONS.map((opt) => {
                const active = selectedArtifacts.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => toggleArtifactType(opt.id)}
                    className={`px-2 py-0.5 rounded-[6px] text-[11px] font-mono border cursor-pointer transition-colors ${
                      active
                        ? "bg-[#bf5af2]/18 border-[#bf5af2]/45 text-[#d896ff]"
                        : "bg-white/[0.03] border-white/[0.08] text-white/50 hover:text-white/80"
                    }`}
                  >
                    {active ? "✓ " : ""}
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {isProjectFetching && (
              <div className="w-full pt-2 border-t border-white/[0.07]">
                <div className="flex items-center justify-between text-[11.5px] text-white/60 mb-1.5">
                  <span>
                    Scanning {activeWorkspace} for {selectedArtifacts.join(", ")}…
                  </span>
                  <span>Scanning</span>
                </div>
                <ProgressBar indeterminate color="purple" size="xs" />
              </div>
            )}
          </div>

          <div className="flex items-center justify-between flex-shrink-0">
            <CategoryTabs
              tabs={categories}
              activeTab={effectiveCategory}
              onChange={setActiveCategory}
            />
          </div>

          <div className="flex-1 overflow-y-auto mac-scroll pb-2">
            {isLoading || (isProjectLoading && allItems.length === 0) ? (
              <LoadingState
                title="Scanning Developer Environments & Project Builds"
                label="Inspecting workspace build folders (node_modules, target, build, .next) and package caches…"
                stages={[
                  `Auto-detecting code workspaces (${platform.workspace_placeholder})…`,
                  "Scanning node_modules, Rust target, .next, build & dist outputs…",
                  "Scanning AI & MCP tool caches (Codex, Codeium, Sonar, DevTools MCP)…",
                  isMac
                    ? "Checking Xcode, Homebrew, NPM, Yarn, Pnpm, Bun & Cargo registries…"
                    : "Checking NuGet, Winget, Scoop, NPM, Yarn, Pnpm, Bun & Cargo caches…",
                  "Calculating recoverable developer storage…",
                ]}
              />
            ) : (
              <CleanItemList
                items={filteredItems}
                selectedIds={selectedIds}
                onToggleItem={toggleItem}
                onSelectAll={selectAll}
                onClearAll={clearAll}
                totalBytes={filteredTotalBytes}
                badgeVariant="purple"
                emptyTitle="Dev Caches & Project Builds Clean"
                emptyDescription="No build artifacts or package manager caches are currently taking up space."
              />
            )}
          </div>
        </>
      )}
    </div>
  );
};
