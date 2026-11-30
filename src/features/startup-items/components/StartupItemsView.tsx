import React from "react";
import {
  useStartupItemsQuery,
  useToggleStartupItemMutation,
  useRemoveStartupItemMutation,
} from "../api";
import { StartupSortOption } from "../types";
import { StartupItem } from "@/types";
import { ViewHeader } from "@/components/ui/ViewHeader";
import { CategoryTabs } from "@/components/ui/CategoryTabs";
import { LoadingState } from "@/components/ui/LoadingState";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { TopProgressBar } from "@/components/ui/TopProgressBar";
import { revealInFinder } from "@/services/tauriClient";
import {
  AlertTriangle,
  Rocket,
  RefreshCw,
  Trash2,
  FolderOpen,
  ArrowUpDown,
} from "lucide-react";

export const StartupItemsView: React.FC = () => {
  const {
    data: items = [],
    isLoading,
    refetch,
    isRefetching,
  } = useStartupItemsQuery();
  const toggleMutation = useToggleStartupItemMutation();
  const removeMutation = useRemoveStartupItemMutation();

  const [filterScope, setFilterScope] = React.useState<string>("all");
  const [sortBy, setSortBy] = React.useState<StartupSortOption>("name_asc");
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [itemToRemove, setItemToRemove] = React.useState<StartupItem | null>(
    null
  );

  const filteredAndSortedItems = React.useMemo(() => {
    let result = items;
    if (filterScope !== "all") {
      result = result.filter(
        (i) => i.scope.toLowerCase() === filterScope.toLowerCase()
      );
    }

    return [...result].sort((a, b) => {
      switch (sortBy) {
        case "name_asc":
          return a.name.localeCompare(b.name);
        case "name_desc":
          return b.name.localeCompare(a.name);
        case "status_active":
          return Number(b.is_enabled) - Number(a.is_enabled);
        case "status_disabled":
          return Number(a.is_enabled) - Number(b.is_enabled);
        case "scope_user":
          return a.scope === "User" ? -1 : 1;
        default:
          return 0;
      }
    });
  }, [items, filterScope, sortBy]);

  const tabs = React.useMemo(() => {
    let userCount = 0;
    let systemCount = 0;
    for (const item of items) {
      if (item.scope === "User") userCount++;
      else systemCount++;
    }
    return [
      { id: "all", label: "All", count: items.length },
      { id: "user", label: "User Agents", count: userCount },
      { id: "system", label: "System Daemons", count: systemCount },
    ];
  }, [items]);

  const handleToggle = async (path: string, currentEnabled: boolean) => {
    setErrorMessage(null);
    try {
      await toggleMutation.mutateAsync({ path, enable: !currentEnabled });
    } catch (e) {
      const detail = String(e);
      setErrorMessage(
        `Toggle failed (${detail}). System daemons in /Library require administrator permissions.`
      );
    }
  };

  const handleConfirmRemove = async () => {
    if (!itemToRemove) return;
    setErrorMessage(null);
    try {
      await removeMutation.mutateAsync(itemToRemove.path);
      setItemToRemove(null);
    } catch (e) {
      const detail = String(e);
      setItemToRemove(null);
      setErrorMessage(
        `Remove failed (${detail}). System daemons in /Library require administrator permissions.`
      );
    }
  };

  return (
    <div className="h-full flex flex-col px-5 py-4 space-y-3.5 overflow-hidden relative">
      <TopProgressBar
        isLoading={
          isRefetching || toggleMutation.isPending || removeMutation.isPending
        }
      />

      <ViewHeader
        icon={Rocket}
        iconColor="text-[#64d2ff]"
        iconBg="bg-[#64d2ff]/12 border-[#64d2ff]/20"
        title="Startup & Launch Agents"
        description="Manage background launch services and daemons that run when macOS starts."
        actions={
          <Button
            variant="secondary"
            size="sm"
            onClick={() => refetch()}
            isLoading={isLoading || isRefetching}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Rescan
          </Button>
        }
      />

      {/* Scope Filter & Sort Bar */}
      <div className="flex items-center justify-between gap-3 flex-shrink-0 flex-wrap">
        <CategoryTabs
          tabs={tabs}
          activeTab={filterScope}
          onChange={setFilterScope}
        />

        <div className="flex items-center gap-1.5 h-7 bg-white/[0.05] border border-white/[0.08] rounded-[7px] px-2.5 flex-shrink-0">
          <ArrowUpDown className="h-3 w-3 text-white/45" />
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as StartupSortOption)}
            aria-label="Sort startup items"
            className="bg-transparent text-white/80 text-[12px] focus:outline-none cursor-pointer"
          >
            <option value="name_asc" className="bg-[#23262b] text-white">
              Name: A–Z
            </option>
            <option value="name_desc" className="bg-[#23262b] text-white">
              Name: Z–A
            </option>
            <option value="status_active" className="bg-[#23262b] text-white">
              Enabled First
            </option>
            <option value="status_disabled" className="bg-[#23262b] text-white">
              Disabled First
            </option>
            <option value="scope_user" className="bg-[#23262b] text-white">
              User Agents First
            </option>
          </select>
        </div>
      </div>

      {errorMessage && (
        <ErrorBanner
          message={errorMessage}
          onDismiss={() => setErrorMessage(null)}
        />
      )}

      {/* Grouped Startup List */}
      <div className="flex-1 overflow-y-auto mac-scroll pb-2">
        {isLoading || isRefetching ? (
          <LoadingState
            title="Scanning Launch Agents"
            label="Inspecting ~/Library/LaunchAgents & /Library/LaunchDaemons…"
            stages={[
              "Reading user LaunchAgents in ~/Library/LaunchAgents…",
              "Scanning system LaunchDaemons in /Library/LaunchDaemons…",
              "Verifying plist launch triggers and RunAtLoad keys…",
              "Evaluating background startup impact…",
            ]}
          />
        ) : filteredAndSortedItems.length === 0 ? (
          <EmptyState
            title="No Startup Agents Found"
            description="Your Mac boots without non-system launch agents in this scope."
          />
        ) : (
          <div className="mac-group divide-y divide-white/[0.06]">
            {filteredAndSortedItems.map((item) => {
              const isToggling =
                toggleMutation.isPending &&
                toggleMutation.variables?.path === item.path;

              return (
                <div
                  key={item.id}
                  className="group flex items-center justify-between px-3.5 py-2.5 hover:bg-white/[0.035] transition-colors gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="h-8 w-8 rounded-[8px] bg-white/[0.06] border border-white/[0.08] text-[#64d2ff] flex items-center justify-center flex-shrink-0">
                      <Rocket className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[13px] font-medium text-white/92 truncate">
                          {item.name}
                        </span>
                        <Badge
                          variant={item.scope === "User" ? "cyan" : "amber"}
                        >
                          {item.scope}
                        </Badge>
                        <Badge
                          variant={item.is_enabled ? "emerald" : "neutral"}
                        >
                          {item.is_enabled ? "Enabled" : "Disabled"}
                        </Badge>
                      </div>
                      <p className="text-[11px] text-white/45 truncate font-mono">
                        {item.label}
                      </p>
                      <p className="text-[10.5px] text-white/30 truncate font-mono select-text">
                        {item.path}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 flex-shrink-0">
                    {/* Native macOS Switch Toggle */}
                    <button
                      type="button"
                      role="switch"
                      aria-checked={item.is_enabled}
                      aria-label={`Toggle ${item.name}`}
                      disabled={isToggling}
                      onClick={() => handleToggle(item.path, item.is_enabled)}
                      className={`relative inline-flex h-[20px] w-[36px] items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
                        item.is_enabled
                          ? "bg-[#30d158]"
                          : "bg-white/[0.16] hover:bg-white/[0.22]"
                      }`}
                    >
                      <span
                        className={`inline-block h-[16px] w-[16px] transform rounded-full bg-white shadow-sm transition-transform ${
                          item.is_enabled
                            ? "translate-x-[18px]"
                            : "translate-x-[2px]"
                        }`}
                      />
                    </button>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        title="Reveal in Finder"
                        aria-label={`Reveal ${item.name} in Finder`}
                        onClick={() => revealInFinder(item.path)}
                        className="h-7 w-7 rounded-[6px] flex items-center justify-center text-white/40 hover:bg-white/[0.08] hover:text-white/90 transition-colors cursor-pointer"
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        title="Remove Launch Agent"
                        aria-label={`Remove ${item.name}`}
                        disabled={
                          removeMutation.isPending &&
                          removeMutation.variables === item.path
                        }
                        onClick={() => setItemToRemove(item)}
                        className="h-7 w-7 rounded-[6px] flex items-center justify-center text-white/40 hover:bg-[#ff453a]/15 hover:text-[#ff453a] transition-colors cursor-pointer disabled:opacity-40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Confirmation Sheet */}
      {itemToRemove && (
        <Modal
          isOpen={Boolean(itemToRemove)}
          preventClose={removeMutation.isPending}
          onClose={() => setItemToRemove(null)}
          title={`Remove ${itemToRemove.name}`}
        >
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 p-3 rounded-[9px] border border-[#ff9f0a]/25 bg-[#ff9f0a]/10 text-[#ffd180] text-[12.5px] leading-snug">
              <AlertTriangle className="h-4 w-4 text-[#ff9f0a] flex-shrink-0 mt-0.5" />
              <span>
                This will permanently delete the launch agent plist. Consider
                disabling it first if you might need it again.
              </span>
            </div>

            <div className="p-3 rounded-[9px] border border-white/[0.08] bg-black/25 space-y-1.5 text-[11.5px] font-mono text-white/75 break-all select-text">
              <div>
                <span className="text-white/40">Label: </span>
                {itemToRemove.label}
              </div>
              <div>
                <span className="text-white/40">Path: </span>
                {itemToRemove.path}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.08]">
              <Button
                variant="secondary"
                size="md"
                onClick={() => setItemToRemove(null)}
                disabled={removeMutation.isPending}
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                size="md"
                onClick={handleConfirmRemove}
                isLoading={removeMutation.isPending}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Permanently
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
