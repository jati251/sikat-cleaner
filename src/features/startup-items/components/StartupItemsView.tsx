import React from "react";
import {
  useStartupItemsQuery,
  useToggleStartupItemMutation,
  useRemoveStartupItemMutation,
  useBrewServicesQuery,
  useToggleBrewServiceMutation,
  useBackgroundExtensionsQuery,
  useRemoveBackgroundExtensionMutation,
} from "../api";
import { useOpenSystemSettingsMutation } from "@/features/performance/api";
import { StartupSortOption } from "../types";
import { StartupItem, BackgroundExtensionItem } from "@/types";
import { ViewHeader } from "@/components/ui/ViewHeader";
import { CategoryTabs } from "@/components/ui/CategoryTabs";
import { LoadingState } from "@/components/ui/LoadingState";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Switch } from "@/components/ui/Switch";
import { TopProgressBar } from "@/components/ui/TopProgressBar";
import { revealInFinder } from "@/services/tauriClient";
import { toast } from "@/stores/useToastStore";
import {
  AlertTriangle,
  Rocket,
  RefreshCw,
  Trash2,
  FolderOpen,
  ArrowUpDown,
  Server,
  ShieldAlert,
  Volume2,
  Wrench,
  Network,
  ExternalLink,
  Ghost,
} from "lucide-react";

type StartupSectionTab = "agents" | "brew" | "extensions";

export const StartupItemsView: React.FC = () => {
  const [sectionTab, setSectionTab] = React.useState<StartupSectionTab>("agents");

  const {
    data: items = [],
    isLoading,
    refetch,
    isRefetching,
  } = useStartupItemsQuery();
  const {
    data: brewServices = [],
    isLoading: isBrewLoading,
    refetch: refetchBrew,
    isRefetching: isBrewRefetching,
  } = useBrewServicesQuery(true);
  const {
    data: extensions = [],
    isLoading: isExtLoading,
    refetch: refetchExt,
    isRefetching: isExtRefetching,
  } = useBackgroundExtensionsQuery(true);

  const toggleMutation = useToggleStartupItemMutation();
  const removeMutation = useRemoveStartupItemMutation();
  const toggleBrewMutation = useToggleBrewServiceMutation();
  const removeExtMutation = useRemoveBackgroundExtensionMutation();
  const openSettingsMutation = useOpenSystemSettingsMutation();

  const [filterScope, setFilterScope] = React.useState<string>("all");
  const [sortBy, setSortBy] = React.useState<StartupSortOption>("name_asc");
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [itemToRemove, setItemToRemove] = React.useState<StartupItem | null>(
    null
  );
  const [extToRemove, setExtToRemove] =
    React.useState<BackgroundExtensionItem | null>(null);

  const issueCount = React.useMemo(
    () =>
      items.filter(
        (i) =>
          i.is_orphan ||
          (i.last_exit_status !== null &&
            i.last_exit_status !== undefined &&
            i.last_exit_status !== 0)
      ).length,
    [items]
  );

  const runningBrewCount = React.useMemo(
    () => brewServices.filter((s) => s.is_running).length,
    [brewServices]
  );

  const orphanExtCount = React.useMemo(
    () => extensions.filter((e) => e.is_orphan).length,
    [extensions]
  );

  const primaryTabs = React.useMemo(
    () => [
      { id: "agents", label: "Launch Agents & Daemons", count: items.length },
      { id: "brew", label: "Brew Services", count: runningBrewCount },
      {
        id: "extensions",
        label: "Drivers & Extensions",
        count: orphanExtCount > 0 ? orphanExtCount : extensions.length,
      },
    ],
    [items.length, runningBrewCount, orphanExtCount, extensions.length]
  );

  const filteredAndSortedItems = React.useMemo(() => {
    let result = items;
    if (filterScope === "issues") {
      result = result.filter(
        (i) =>
          i.is_orphan ||
          (i.last_exit_status !== null &&
            i.last_exit_status !== undefined &&
            i.last_exit_status !== 0)
      );
    } else if (filterScope !== "all") {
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

  const scopeTabs = React.useMemo(() => {
    let userCount = 0;
    let systemCount = 0;
    for (const item of items) {
      if (item.scope === "User") userCount++;
      else systemCount++;
    }
    return [
      { id: "all", label: "All", count: items.length },
      { id: "issues", label: "Orphans / Issues", count: issueCount },
      { id: "user", label: "User Agents", count: userCount },
      { id: "system", label: "System Daemons", count: systemCount },
    ];
  }, [items, issueCount]);

  const handleRescanAll = () => {
    void refetch();
    void refetchBrew();
    void refetchExt();
  };

  const handleToggle = async (path: string, currentEnabled: boolean) => {
    setErrorMessage(null);
    try {
      await toggleMutation.mutateAsync({ path, enable: !currentEnabled });
      toast.success(
        currentEnabled ? "Startup Item Disabled" : "Startup Item Enabled"
      );
    } catch (e) {
      setErrorMessage(`Toggle failed: ${String(e)}`);
      toast.error("Toggle Failed", String(e));
    }
  };

  const handleConfirmRemove = async () => {
    if (!itemToRemove) return;
    const removedName = itemToRemove.name;
    setErrorMessage(null);
    try {
      await removeMutation.mutateAsync(itemToRemove.path);
      setItemToRemove(null);
      toast.success("Launch Agent Removed", `${removedName} unloaded & deleted.`);
    } catch (e) {
      setItemToRemove(null);
      setErrorMessage(`Remove failed: ${String(e)}`);
      toast.error("Remove Failed", String(e));
    }
  };

  const handleToggleBrew = async (name: string, nextStart: boolean) => {
    setErrorMessage(null);
    try {
      await toggleBrewMutation.mutateAsync({ name, start: nextStart });
      toast.success(
        `Brew Service ${nextStart ? "Started" : "Stopped"}`,
        `${name} is now ${nextStart ? "running" : "stopped"}.`
      );
    } catch (e) {
      setErrorMessage(`Homebrew service update failed: ${String(e)}`);
      toast.error("Homebrew Service Error", String(e));
    }
  };

  const handleConfirmRemoveExt = async () => {
    if (!extToRemove?.path) return;
    const removedName = extToRemove.name;
    setErrorMessage(null);
    try {
      await removeExtMutation.mutateAsync(extToRemove.path);
      setExtToRemove(null);
      toast.success("Extension Removed", `${removedName} deleted cleanly.`);
    } catch (e) {
      setExtToRemove(null);
      setErrorMessage(`Extension removal failed: ${String(e)}`);
      toast.error("Extension Removal Failed", String(e));
    }
  };

  const anyBusy =
    isRefetching ||
    isBrewRefetching ||
    isExtRefetching ||
    toggleMutation.isPending ||
    removeMutation.isPending ||
    toggleBrewMutation.isPending ||
    removeExtMutation.isPending;

  return (
    <div className="h-full flex flex-col px-5 py-4 space-y-3.5 overflow-hidden relative">
      <TopProgressBar isLoading={anyBusy} />

      <ViewHeader
        icon={Rocket}
        iconColor="text-[#64d2ff]"
        iconBg="bg-[#64d2ff]/12 border-[#64d2ff]/20"
        title="Startup, Ghost Daemons & Services"
        description="Hunt orphaned launch agents, crash-looping updaters, Homebrew services, audio drivers, and network extensions."
        actions={
          <Button
            variant="secondary"
            size="sm"
            onClick={handleRescanAll}
            isLoading={isLoading || isRefetching || isBrewRefetching || isExtRefetching}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Rescan
          </Button>
        }
      />

      {/* Primary Feature Section Tabs */}
      <div className="flex-shrink-0">
        <CategoryTabs
          tabs={primaryTabs}
          activeTab={sectionTab}
          onChange={(id) => setSectionTab(id as StartupSectionTab)}
        />
      </div>

      {errorMessage && (
        <ErrorBanner
          message={errorMessage}
          onDismiss={() => setErrorMessage(null)}
        />
      )}

      {sectionTab === "agents" && (
        <>
          {/* Scope Filter & Sort Bar */}
          <div className="flex items-center justify-between gap-3 flex-shrink-0 flex-wrap">
            <CategoryTabs
              tabs={scopeTabs}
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

          <div className="flex-1 overflow-y-auto mac-scroll pb-2">
            {isLoading || isRefetching ? (
              <LoadingState
                title="Scanning Launch Agents & Daemons"
                label="Checking plists, target binaries, and live launchctl exit codes…"
                stages={[
                  "Reading user LaunchAgents in ~/Library/LaunchAgents…",
                  "Scanning system LaunchDaemons in /Library/LaunchDaemons…",
                  "Cross-checking binary paths for orphaned ghost agents…",
                  "Querying launchctl for running PIDs and crash-loop exit codes…",
                ]}
              />
            ) : filteredAndSortedItems.length === 0 ? (
              <EmptyState
                title="No Startup Agents Found"
                description={
                  filterScope === "issues"
                    ? "Great! No orphaned or crash-looping launch agents were detected."
                    : "Your Mac boots without non-system launch agents in this scope."
                }
              />
            ) : (
              <div className="mac-group divide-y divide-white/[0.06]">
                {filteredAndSortedItems.map((item) => {
                  const isToggling =
                    toggleMutation.isPending &&
                    toggleMutation.variables?.path === item.path;
                  const hasCrashCode =
                    item.last_exit_status !== null &&
                    item.last_exit_status !== undefined &&
                    item.last_exit_status !== 0;

                  return (
                    <div
                      key={item.id}
                      className="group flex items-center justify-between px-3.5 py-2.5 hover:bg-white/[0.035] transition-colors gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div
                          className={`h-8 w-8 rounded-[8px] border flex items-center justify-center flex-shrink-0 ${
                            item.is_orphan
                              ? "bg-[#ff453a]/12 border-[#ff453a]/25 text-[#ff6961]"
                              : hasCrashCode
                              ? "bg-[#ff9f0a]/12 border-[#ff9f0a]/25 text-[#ff9f0a]"
                              : "bg-white/[0.06] border-white/[0.08] text-[#64d2ff]"
                          }`}
                        >
                          {item.is_orphan ? (
                            <Ghost className="h-4 w-4" />
                          ) : (
                            <Rocket className="h-4 w-4" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[13px] font-medium text-white/92 truncate">
                              {item.name}
                            </span>
                            <Badge variant={item.scope === "User" ? "cyan" : "amber"}>
                              {item.scope}
                            </Badge>
                            {item.is_running && (
                              <Badge variant="emerald">Running</Badge>
                            )}
                            {item.is_orphan && (
                              <Badge variant="rose">Orphan / Missing Binary</Badge>
                            )}
                            {hasCrashCode && (
                              <Badge variant="amber">
                                Crash Loop (Exit {item.last_exit_status})
                              </Badge>
                            )}
                            {!item.is_enabled && (
                              <Badge variant="neutral">Disabled</Badge>
                            )}
                          </div>
                          <p className="text-[11px] text-white/45 truncate font-mono">
                            {item.label}
                          </p>
                          <p className="text-[10.5px] text-white/30 truncate font-mono select-text">
                            {item.is_orphan && item.program_path
                              ? `Missing target: ${item.program_path}`
                              : item.path}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 flex-shrink-0">
                        <Switch
                          checked={item.is_enabled}
                          disabled={isToggling}
                          ariaLabel={`Toggle ${item.name}`}
                          onChange={() => handleToggle(item.path, item.is_enabled)}
                        />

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
        </>
      )}

      {sectionTab === "brew" && (
        <div className="flex-1 overflow-y-auto mac-scroll pb-2">
          {isBrewLoading ? (
            <LoadingState
              title="Inspecting Homebrew Services"
              label="Running brew services list…"
            />
          ) : brewServices.length === 0 ? (
            <EmptyState
              title="No Homebrew Services Found"
              description="No background formulae (PostgreSQL, Redis, MariaDB, etc.) are registered with Homebrew."
            />
          ) : (
            <div className="space-y-2.5">
              <div className="px-1 text-[11.5px] text-white/50">
                Toggle idle databases and local services off to save RAM & battery, and start them on demand when needed.
              </div>
              <div className="mac-group divide-y divide-white/[0.06]">
                {brewServices.map((svc) => {
                  const isBusy =
                    toggleBrewMutation.isPending &&
                    toggleBrewMutation.variables?.name === svc.name;
                  return (
                    <div
                      key={svc.name}
                      className="flex items-center justify-between px-3.5 py-2.5 hover:bg-white/[0.03] transition-colors gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`h-8 w-8 rounded-[8px] border flex items-center justify-center flex-shrink-0 ${
                            svc.is_running
                              ? "bg-[#30d158]/12 border-[#30d158]/25 text-[#30d158]"
                              : "bg-white/[0.05] border-white/[0.08] text-white/45"
                          }`}
                        >
                          <Server className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-[13px] font-medium text-white/92 font-mono">
                              {svc.name}
                            </span>
                            <Badge variant={svc.is_running ? "emerald" : "neutral"}>
                              {svc.status}
                            </Badge>
                          </div>
                          {svc.plist_path && (
                            <p className="text-[10.5px] text-white/35 font-mono truncate">
                              {svc.plist_path}
                            </p>
                          )}
                        </div>
                      </div>

                      <Switch
                        checked={svc.is_running}
                        disabled={isBusy}
                        ariaLabel={`Toggle Homebrew service ${svc.name}`}
                        onChange={(next) => handleToggleBrew(svc.name, next)}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {sectionTab === "extensions" && (
        <div className="flex-1 overflow-y-auto mac-scroll pb-2">
          {isExtLoading ? (
            <LoadingState
              title="Scanning Audio Drivers, Helpers & System Extensions"
              label="Inspecting CoreAudio HAL, PrivilegedHelperTools, and systemextensionsctl…"
            />
          ) : extensions.length === 0 ? (
            <EmptyState
              title="No Third-Party Drivers or Extensions"
              description="No third-party CoreAudio HAL plugins, root helper tools, or system extensions detected."
            />
          ) : (
            <div className="space-y-2.5">
              <div className="px-1 flex items-center justify-between gap-2 text-[11.5px] text-white/50">
                <span>
                  Items marked <strong className="text-rose-300">Orphan</strong> have no matching app in /Applications.
                </span>
                <button
                  type="button"
                  onClick={() => openSettingsMutation.mutate("network-extensions")}
                  className="text-[#5ac8fa] hover:underline flex items-center gap-1 cursor-pointer flex-shrink-0"
                >
                  Open Login Items & Extensions <ExternalLink className="h-3 w-3" />
                </button>
              </div>

              <div className="mac-group divide-y divide-white/[0.06]">
                {extensions.map((ext) => {
                  const Icon =
                    ext.kind === "audio_driver"
                      ? Volume2
                      : ext.kind === "privileged_helper"
                      ? Wrench
                      : Network;
                  const kindLabel =
                    ext.kind === "audio_driver"
                      ? "CoreAudio HAL"
                      : ext.kind === "privileged_helper"
                      ? "Root Helper"
                      : "Network Extension";

                  return (
                    <div
                      key={ext.id}
                      className="flex items-center justify-between px-3.5 py-2.5 hover:bg-white/[0.03] transition-colors gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div
                          className={`h-8 w-8 rounded-[8px] border flex items-center justify-center flex-shrink-0 ${
                            ext.is_orphan
                              ? "bg-[#ff453a]/12 border-[#ff453a]/25 text-[#ff6961]"
                              : "bg-white/[0.05] border-white/[0.08] text-[#64d2ff]"
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[13px] font-medium text-white/92 truncate">
                              {ext.name}
                            </span>
                            <Badge variant="cyan">{kindLabel}</Badge>
                            {ext.is_orphan && <Badge variant="rose">Orphan</Badge>}
                            <Badge variant="neutral">{ext.status}</Badge>
                          </div>
                          <p className="text-[11px] text-white/40 font-mono truncate">
                            {ext.identifier}
                          </p>
                          {ext.path && (
                            <p className="text-[10.5px] text-white/30 font-mono truncate select-text">
                              {ext.path}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        {ext.path && (
                          <button
                            type="button"
                            title="Reveal in Finder"
                            onClick={() => revealInFinder(ext.path!)}
                            className="h-7 w-7 rounded-[6px] flex items-center justify-center text-white/40 hover:bg-white/[0.08] hover:text-white/90 transition-colors cursor-pointer"
                          >
                            <FolderOpen className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {ext.can_delete && ext.path ? (
                          <button
                            type="button"
                            title="Remove Driver / Helper (Admin)"
                            onClick={() => setExtToRemove(ext)}
                            className="h-7 w-7 rounded-[6px] flex items-center justify-center text-white/40 hover:bg-[#ff453a]/15 hover:text-[#ff453a] transition-colors cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        ) : (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() =>
                              openSettingsMutation.mutate("network-extensions")
                            }
                          >
                            <ExternalLink className="h-3 w-3" />
                            Manage in Settings
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Confirmation Sheet for LaunchAgent/Daemon */}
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
                This unloads the service via launchctl and permanently removes the plist file.
                {itemToRemove.scope === "System" &&
                  " macOS will prompt for administrator approval."}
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

      {/* Confirmation Sheet for Audio Driver / Privileged Helper */}
      {extToRemove && (
        <Modal
          isOpen={Boolean(extToRemove)}
          preventClose={removeExtMutation.isPending}
          onClose={() => setExtToRemove(null)}
          title={`Remove ${extToRemove.name}`}
        >
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 p-3 rounded-[9px] border border-[#ff453a]/25 bg-[#ff453a]/10 text-[#fda4af] text-[12.5px] leading-snug">
              <ShieldAlert className="h-4 w-4 text-[#ff453a] flex-shrink-0 mt-0.5" />
              <span>
                Removing a system driver or root helper requires macOS administrator privileges.
                {extToRemove.kind === "audio_driver" &&
                  " CoreAudio will automatically restart after removal."}
              </span>
            </div>

            <div className="p-3 rounded-[9px] border border-white/[0.08] bg-black/25 space-y-1 text-[11.5px] font-mono text-white/75 break-all select-text">
              <div>{extToRemove.path}</div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.08]">
              <Button
                variant="secondary"
                size="md"
                onClick={() => setExtToRemove(null)}
                disabled={removeExtMutation.isPending}
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                size="md"
                onClick={handleConfirmRemoveExt}
                isLoading={removeExtMutation.isPending}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove with Admin
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
