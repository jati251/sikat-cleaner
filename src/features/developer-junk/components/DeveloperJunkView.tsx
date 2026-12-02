import React from "react";
import {
  useDeveloperJunkQuery,
  useScanProjectArtifactsMutation,
  useRuntimeVersionsQuery,
  useShellProfileQuery,
} from "../api";
import { RuntimeVersionsPanel } from "./RuntimeVersionsPanel";
import { ShellProfilerPanel } from "./ShellProfilerPanel";
import { useCleanMutation } from "@/features/smart-scan/api";
import { useAppStore } from "@/stores/useAppStore";
import { useItemSelection } from "@/hooks/useItemSelection";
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
import { Terminal, RefreshCw, Trash2, FolderSearch, Search } from "lucide-react";
import { CleanItem } from "@/types";

const ARTIFACT_OPTIONS = [
  { id: "node_modules", label: "node_modules" },
  { id: "target", label: "Rust target" },
  { id: ".next", label: ".next" },
  { id: ".venv", label: "Python .venv" },
  { id: "dist", label: "dist" },
] as const;

export const DeveloperJunkView: React.FC = () => {
  const [sectionTab, setSectionTab] = React.useState<"caches" | "runtimes" | "shell">("caches");
  const {
    data: summary,
    isLoading,
    refetch,
    isRefetching,
  } = useDeveloperJunkQuery();
  const { data: runtimes = [] } = useRuntimeVersionsQuery(true);
  const { data: shellProfile } = useShellProfileQuery(sectionTab === "shell");
  const cleanMutation = useCleanMutation();
  const scanArtifactsMutation = useScanProjectArtifactsMutation();
  const setLastReclaimed = useAppStore((state) => state.setLastReclaimed);

  const [activeCategory, setActiveCategory] = React.useState<string>("all");
  const [projectDirInput, setProjectDirInput] = React.useState<string>("");
  const [selectedArtifacts, setSelectedArtifacts] = React.useState<string[]>([
    "node_modules",
    "target",
    ".next",
  ]);
  const [extraNodeItems, setExtraNodeItems] = React.useState<CleanItem[]>([]);
  const [statusMessage, setStatusMessage] = React.useState<{
    text: string;
    variant: "danger" | "warn";
  } | null>(null);

  const defaultItems = React.useMemo(() => summary?.items ?? [], [summary]);
  const allItems = React.useMemo(
    () => [...defaultItems, ...extraNodeItems],
    [defaultItems, extraNodeItems]
  );

  const filteredItems = React.useMemo(() => {
    if (activeCategory === "all") return allItems;
    return allItems.filter((i) => i.category === activeCategory);
  }, [allItems, activeCategory]);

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

  const categories = React.useMemo(
    () => buildCategoryTabs(allItems),
    [allItems]
  );

  const primaryTabs = React.useMemo(
    () => [
      { id: "caches", label: "Caches & Artifacts", count: allItems.length },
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

  const handleScanProjectArtifacts = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const target = projectDirInput.trim();
    if (!target) return;
    setStatusMessage(null);
    try {
      const results = await scanArtifactsMutation.mutateAsync({
        rootPath: target,
        artifactNames: selectedArtifacts,
      });
      setExtraNodeItems(results);
      if (results.length === 0) {
        setStatusMessage({
          text: `No matching build artifacts (> 1 MB) found under "${target}".`,
          variant: "warn",
        });
      }
    } catch (err) {
      setStatusMessage({
        text: `Project artifacts scan failed: ${String(err)}`,
        variant: "danger",
      });
    }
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

      const failedPaths = new Set(
        res.failed_items.map((entry) => entry.split(":")[0]?.trim())
      );
      const deletedPathSet = new Set(
        selectedPaths.filter((p) => !failedPaths.has(p))
      );
      setExtraNodeItems((prev) =>
        prev.filter((item) => !deletedPathSet.has(item.path))
      );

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
    } catch (err) {
      setStatusMessage({
        text: `Cleanup error: ${String(err)}`,
        variant: "danger",
      });
    }
  };

  return (
    <div className="h-full flex flex-col px-5 py-4 space-y-3.5 overflow-hidden relative">
      <TopProgressBar isLoading={isRefetching || scanArtifactsMutation.isPending} />

      <OperationProgressModal
        isOpen={cleanMutation.isPending}
        title="Cleaning Developer Artifacts"
        stage="Removing Xcode build outputs, DerivedData, and package caches…"
        indeterminate={true}
        subdetail={`${selectedCount} items (${formatBytes(totalSelectedBytes)})`}
      />

      <ViewHeader
        icon={Terminal}
        iconColor="text-[#bf5af2]"
        iconBg="bg-[#bf5af2]/12 border-[#bf5af2]/20"
        title="Developer Artifacts & Runtimes"
        description="Clean Xcode, AI/MCP caches, project builds, old NVM/Rustup/SDKMAN versions, and optimize ~/.zshrc."
        actions={
          sectionTab === "caches" ? (
            <>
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

      {statusMessage && (
        <ErrorBanner
          message={statusMessage.text}
          variant={statusMessage.variant}
          onDismiss={() => setStatusMessage(null)}
        />
      )}

      {/* Compact Project Artifacts Scanner Toolbar Card */}
      <div className="mac-card px-3.5 py-2.5 flex flex-col gap-2.5 flex-shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-7 w-7 rounded-[7px] bg-[#bf5af2]/12 border border-[#bf5af2]/20 text-[#bf5af2] flex items-center justify-center flex-shrink-0">
              <FolderSearch className="h-3.5 w-3.5" />
            </div>
            <div className="min-w-0">
              <h4 className="text-[12.5px] font-medium text-white/90 leading-tight">
                Scan Project Build Artifacts
              </h4>
              <p className="text-[11.5px] text-white/45 truncate">
                Enter a workspace root path such as ~/Projects or ~/Code
              </p>
            </div>
          </div>

          <form
            onSubmit={handleScanProjectArtifacts}
            className="flex items-center gap-2 flex-1 max-w-sm"
          >
            <div className="relative flex-1">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-white/35 pointer-events-none" />
              <input
                type="text"
                placeholder="~/Projects"
                value={projectDirInput}
                onChange={(e) => setProjectDirInput(e.target.value)}
                className="w-full h-7 bg-black/25 border border-white/[0.1] rounded-[7px] pl-8 pr-2.5 text-[12px] font-mono text-white/90 placeholder-white/30 focus:outline-none focus:border-[#0a84ff]"
              />
            </div>
            <Button
              type="submit"
              variant="secondary"
              size="sm"
              isLoading={scanArtifactsMutation.isPending}
              disabled={!projectDirInput.trim()}
            >
              Scan
            </Button>
          </form>
        </div>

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

        {scanArtifactsMutation.isPending && (
          <div className="w-full pt-2 border-t border-white/[0.07]">
            <div className="flex items-center justify-between text-[11.5px] text-white/60 mb-1.5">
              <span>Traversing directory for project build artifacts…</span>
              <span>Scanning</span>
            </div>
            <ProgressBar indeterminate color="purple" size="xs" />
          </div>
        )}
      </div>

      <div className="flex items-center justify-between flex-shrink-0">
        <CategoryTabs
          tabs={categories}
          activeTab={activeCategory}
          onChange={setActiveCategory}
        />
      </div>

      <div className="flex-1 overflow-y-auto mac-scroll pb-2">
        {isLoading || isRefetching ? (
          <LoadingState
            title="Scanning Developer Environments"
            label="Inspecting Xcode DerivedData, AI/MCP caches, Cargo, and package registries…"
            stages={[
              "Inspecting Xcode DerivedData, Archives & ModuleCache…",
              "Analyzing iOS & Android SDK artifacts…",
              "Scanning AI & MCP tool caches (Codex, Codeium, Sonar, DevTools MCP)…",
              "Checking NPM, Yarn, Pnpm, Bun & Cargo registries…",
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
            emptyTitle="Dev Caches Clean"
            emptyDescription="No Xcode, AI tooling, or package manager caches are currently taking up space."
          />
        )}
      </div>
        </>
      )}
    </div>
  );
};
