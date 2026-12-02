import React from "react";
import {
  useBottleneckAuditQuery,
  useApplyLightweightTweakMutation,
  useApplyLightweightPresetMutation,
  useOpenSystemSettingsMutation,
} from "../api";
import { usePurgeMemoryMutation } from "@/features/performance/api";
import { useAppStore } from "@/stores/useAppStore";
import { usePlatform } from "@/context/PlatformContext";
import { toast } from "@/stores/useToastStore";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Switch } from "@/components/ui/Switch";
import { LoadingState } from "@/components/ui/LoadingState";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { formatBytes } from "@/utils/formatters";
import {
  revealInFileManager,
  openFullDiskAccessSettings,
} from "@/services/tauri";
import { NavSection } from "@/types";
import {
  AlertTriangle,
  AlertCircle,
  Info,
  Sparkles,
  RotateCcw,
  RefreshCw,
  Battery,
  Cpu,
  Moon,
  ExternalLink,
  FolderOpen,
  CheckCircle2,
  Gauge,
  Sliders,
} from "lucide-react";

export const OptimizerPanel: React.FC = () => {
  const { platform, isMac, isWindows, revealLabel } = usePlatform();
  const setSection = useAppStore((s) => s.setSection);
  const {
    data: report,
    isLoading,
    isRefetching,
    refetch,
  } = useBottleneckAuditQuery(true);
  const tweakMutation = useApplyLightweightTweakMutation();
  const presetMutation = useApplyLightweightPresetMutation();
  const openSettingsMutation = useOpenSystemSettingsMutation();
  const purgeMutation = usePurgeMemoryMutation();

  const [feedback, setFeedback] = React.useState<{
    text: string;
    variant: "danger" | "warn";
    showAccessibilityActions?: boolean;
  } | null>(null);
  const [presetMessage, setPresetMessage] = React.useState<string | null>(null);

  const handleToggleTweak = async (tweakId: string, enable: boolean) => {
    setFeedback(null);
    setPresetMessage(null);
    try {
      await tweakMutation.mutateAsync({ tweakId, enable });
      toast.success(
        enable ? "Optimization Enabled" : "Setting Restored",
        `Updated ${tweakId.replace(/_/g, " ")}.`
      );
    } catch (e) {
      const msg = String(e);
      if (msg.includes("TCC_UNIVERSALACCESS")) {
        const clean = msg.replace("TCC_UNIVERSALACCESS: ", "");
        setFeedback({
          text: clean,
          variant: "warn",
          showAccessibilityActions: true,
        });
        toast.warning("Accessibility Permission Required", clean);
      } else {
        setFeedback({ text: msg, variant: "warn" });
        toast.error("Tweak Failed", msg);
      }
    }
  };

  const handleApplyPreset = async (enableAll: boolean) => {
    setFeedback(null);
    try {
      const updated = await presetMutation.mutateAsync(enableAll);
      if (enableAll && updated.partial_notice) {
        const msg = isMac
          ? "Window animations & Instant Dock applied! Toggle Reduce Motion & Transparency in System Settings → Accessibility → Display."
          : updated.partial_notice;
        setPresetMessage(msg);
        setFeedback({
          text: updated.partial_notice,
          variant: "warn",
          showAccessibilityActions: isMac,
        });
        toast.info("Lightweight Mode Partially Applied", msg);
      } else {
        const msg = enableAll
          ? isWindows
            ? "Lightweight Mode enabled — transparency, heavy visual animations, and taskbar bloat minimized."
            : "Lightweight Mode enabled — blur, motion, and Dock delays minimized."
          : `${platform.os_label} visual defaults restored.`;
        setPresetMessage(msg);
        toast.success(
          enableAll
            ? "Lightweight Mode Enabled"
            : `${platform.os_label} Defaults Restored`,
          msg
        );
      }
    } catch (e) {
      setFeedback({ text: String(e), variant: "danger" });
      toast.error("Preset Failed", String(e));
    }
  };

  const handleIssueAction = async (actionType: string) => {
    setFeedback(null);
    if (actionType.startsWith("nav:")) {
      const target = actionType.slice(4) as NavSection;
      setSection(target);
      return;
    }
    if (actionType.startsWith("settings:")) {
      const pane = actionType.slice(9);
      try {
        await openSettingsMutation.mutateAsync(pane);
      } catch (e) {
        setFeedback({ text: String(e), variant: "warn" });
      }
      return;
    }
    if (actionType === "action:lightweight-mode") {
      await handleApplyPreset(true);
      return;
    }
    if (actionType === "action:purge-memory") {
      try {
        await purgeMutation.mutateAsync();
        setPresetMessage(
          isWindows
            ? "Idle process working sets trimmed."
            : "Inactive memory buffers purged."
        );
      } catch (e) {
        setFeedback({ text: String(e), variant: "warn" });
      }
    }
  };

  if (isLoading) {
    return (
      <LoadingState
        title={`Running ${platform.device_noun} Bottleneck Audit`}
        label={
          isWindows
            ? "Checking disk headroom, pagefile pressure, startup entries, services, and power settings…"
            : "Checking SSD headroom, swap pressure, daemons, Rosetta apps, and power settings…"
        }
        stages={
          isWindows
            ? [
                "Inspecting system drive capacity & virtual memory pressure…",
                "Checking Windows visual effects, transparency & Search indexing…",
                "Scanning Startup entries, Windows Services & Scheduled Tasks…",
                "Checking battery status & active power requests…",
              ]
            : [
                "Inspecting SSD capacity & virtual memory swap pressure…",
                "Checking WindowServer, Spotlight & visual compositor settings…",
                "Scanning LaunchAgents, Brew services & orphaned extensions…",
                "Checking Rosetta 2 binaries, battery health & sleep assertions…",
              ]
        }
      />
    );
  }

  if (!report) {
    return (
      <ErrorBanner message="Could not load optimization report. Click Rescan to try again." />
    );
  }

  const scoreColor =
    report.health_score >= 85
      ? "text-[#30d158]"
      : report.health_score >= 65
      ? "text-[#ff9f0a]"
      : "text-[#ff453a]";

  const scoreLabel =
    report.health_score >= 85
      ? "Optimized & Lightweight"
      : report.health_score >= 65
      ? "Moderate Bottlenecks Found"
      : "Heavy Bottlenecks Detected";

  const isLightweightActive = report.tweaks.preset_active;
  const serviceLabel = platform.capabilities.brew_services
    ? "active brew services"
    : "active dev services";

  return (
    <div className="space-y-4 pb-4">
      {feedback && (
        <div className="space-y-2">
          <ErrorBanner
            message={feedback.text}
            variant={feedback.variant}
            onDismiss={() => setFeedback(null)}
          />
          {feedback.showAccessibilityActions && isMac && (
            <div className="flex items-center gap-2 px-1 flex-wrap">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => openSettingsMutation.mutate("display")}
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open Accessibility → Display
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => openFullDiskAccessSettings()}
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Grant Full Disk Access
              </Button>
            </div>
          )}
        </div>
      )}

      {presetMessage && (
        <div className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-[9px] bg-[#30d158]/10 border border-[#30d158]/25 text-[#6ee7b7] text-[12px]">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-[#30d158] flex-shrink-0" />
            {presetMessage}
          </span>
          <button
            type="button"
            onClick={() => setPresetMessage(null)}
            className="text-[11px] text-white/50 hover:text-white cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Health Score + Quick Summary Hero */}
      <div className="mac-card p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="h-12 w-12 rounded-[12px] bg-white/[0.05] border border-white/[0.1] flex flex-col items-center justify-center flex-shrink-0 tabular-nums">
            <span className={`text-[19px] font-bold leading-none ${scoreColor}`}>
              {report.health_score}
            </span>
            <span className="text-[9px] text-white/40 uppercase mt-0.5">Score</span>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-[14px] font-semibold text-white/95">{scoreLabel}</h3>
              <Badge variant={report.issues.length === 0 ? "emerald" : "amber"}>
                {report.issues.length} finding{report.issues.length === 1 ? "" : "s"}
              </Badge>
            </div>
            <p className="text-[12px] text-white/50 mt-0.5">
              {report.orphan_startup_count} orphan startup
              {isMac ? ` · ${report.crash_loop_count} crash-looping` : ""} ·{" "}
              {report.running_services_count} {serviceLabel}
              {platform.capabilities.rosetta_audit
                ? ` · ${report.rosetta_apps.length} Rosetta apps`
                : ""}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => refetch()}
            isLoading={isRefetching}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Re-Audit
          </Button>
          {isLightweightActive ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => handleApplyPreset(false)}
              isLoading={presetMutation.isPending}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Restore Defaults
            </Button>
          ) : (
            <Button
              variant="primary"
              size="sm"
              onClick={() => handleApplyPreset(true)}
              isLoading={presetMutation.isPending}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Enable Lightweight Mode
            </Button>
          )}
        </div>
      </div>

      {/* Auto-Detected Bottlenecks */}
      <div className="space-y-2">
        <h3 className="text-[11.5px] font-semibold text-white/55 px-1">
          Detected Performance Bottlenecks
        </h3>

        {report.issues.length === 0 ? (
          <div className="mac-card p-4 flex items-center gap-3 text-[#6ee7b7]">
            <CheckCircle2 className="h-5 w-5 text-[#30d158] flex-shrink-0" />
            <div>
              <p className="text-[13px] font-medium text-white/90">
                No major bottlenecks detected
              </p>
              <p className="text-[12px] text-white/50">
                Your {platform.device_noun} storage headroom, memory pressure, and background services look healthy.
              </p>
            </div>
          </div>
        ) : (
          <div className="mac-group divide-y divide-white/[0.06]">
            {report.issues.map((issue) => {
              const Icon =
                issue.severity === "critical"
                  ? AlertCircle
                  : issue.severity === "warning"
                  ? AlertTriangle
                  : Info;
              const badgeVariant =
                issue.severity === "critical"
                  ? "rose"
                  : issue.severity === "warning"
                  ? "amber"
                  : "cyan";
              const iconColor =
                issue.severity === "critical"
                  ? "text-[#ff453a]"
                  : issue.severity === "warning"
                  ? "text-[#ff9f0a]"
                  : "text-[#5ac8fa]";

              const actionLabel = issue.action_type?.startsWith("nav:")
                ? "Open View"
                : issue.action_type?.startsWith("settings:")
                ? `Open ${platform.settings_app_name}`
                : issue.action_type === "action:lightweight-mode"
                ? "Apply Now"
                : issue.action_type === "action:purge-memory"
                ? isWindows
                  ? "Trim RAM"
                  : "Purge RAM"
                : null;

              return (
                <div
                  key={issue.id}
                  className="px-4 py-3 flex items-start justify-between gap-3 hover:bg-white/[0.025] transition-colors"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <Icon className={`h-4 w-4 mt-0.5 flex-shrink-0 ${iconColor}`} />
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[13px] font-medium text-white/92">
                          {issue.title}
                        </span>
                        <Badge variant={badgeVariant}>{issue.severity}</Badge>
                      </div>
                      <p className="text-[12px] text-white/55">{issue.detail}</p>
                      <p className="text-[11.5px] text-[#7dd3fc]/85">
                        Fix: {issue.recommendation}
                      </p>
                    </div>
                  </div>

                  {issue.action_type && actionLabel && (
                    <Button
                      variant="secondary"
                      size="sm"
                      className="flex-shrink-0"
                      onClick={() => handleIssueAction(issue.action_type!)}
                      isLoading={
                        (issue.action_type === "action:lightweight-mode" &&
                          presetMutation.isPending) ||
                        (issue.action_type === "action:purge-memory" &&
                          purgeMutation.isPending)
                      }
                    >
                      {issue.action_type.startsWith("settings:") && (
                        <ExternalLink className="h-3 w-3" />
                      )}
                      {actionLabel}
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Data-Driven Lightweight Mode Visual & Power Tweaks */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-[11.5px] font-semibold text-white/55 flex items-center gap-1.5">
            <Gauge className="h-3.5 w-3.5 text-[#30d158]" />
            Lightweight Mode Tweaks (Reversible {platform.os_label} Preferences)
          </h3>
          <button
            type="button"
            onClick={() => handleApplyPreset(false)}
            disabled={presetMutation.isPending}
            className="text-[11px] text-white/45 hover:text-white/85 transition-colors cursor-pointer"
          >
            Reset Visuals to Default
          </button>
        </div>

        <div className="mac-group divide-y divide-white/[0.06]">
          {report.tweaks.items.map((tweak) => (
            <div
              key={tweak.id}
              className="px-4 py-3 flex items-center justify-between gap-4"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[13px] font-medium text-white/92">
                    {tweak.label}
                  </span>
                  {tweak.requires_admin && <Badge variant="amber">Admin</Badge>}
                </div>
                <p className="text-[12px] text-white/50">{tweak.description}</p>
              </div>
              <Switch
                checked={tweak.enabled}
                disabled={tweakMutation.isPending || presetMutation.isPending}
                ariaLabel={tweak.label}
                onChange={(next) => handleToggleTweak(tweak.id, next)}
              />
            </div>
          ))}
        </div>
      </div>

      {/* Bottom 2-Column Grid: Battery/Power & Platform-Specific Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        {/* Battery Health & Sleep Blockers */}
        <div className="mac-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-[12.5px] font-semibold text-white/90 flex items-center gap-2">
              <Battery className="h-4 w-4 text-[#30d158]" />
              Battery &amp; Sleep Assertions
            </h4>
            <button
              type="button"
              onClick={() => openSettingsMutation.mutate("battery")}
              className="text-[11px] text-[#5ac8fa] hover:underline flex items-center gap-1 cursor-pointer"
            >
              {platform.settings_app_name} <ExternalLink className="h-3 w-3" />
            </button>
          </div>

          {report.battery ? (
            <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
              <div className="px-2 py-2 rounded-[8px] bg-black/20 border border-white/[0.06]">
                <span className="text-[10px] text-white/40 block">
                  {report.battery.max_capacity_pct !== null &&
                  report.battery.max_capacity_pct !== undefined
                    ? "Max Capacity"
                    : "Charge"}
                </span>
                <span
                  className={`text-[14px] font-semibold ${
                    (report.battery.max_capacity_pct ??
                      report.battery.charge_pct ??
                      100) <= 80
                      ? "text-[#ff9f0a]"
                      : "text-[#30d158]"
                  }`}
                >
                  {report.battery.max_capacity_pct ??
                    report.battery.charge_pct ??
                    "--"}
                  %
                </span>
              </div>
              <div className="px-2 py-2 rounded-[8px] bg-black/20 border border-white/[0.06]">
                <span className="text-[10px] text-white/40 block">
                  {report.battery.cycle_count !== null &&
                  report.battery.cycle_count !== undefined
                    ? "Cycle Count"
                    : "Condition"}
                </span>
                <span className="text-[14px] font-semibold text-white/90 truncate block">
                  {report.battery.cycle_count ?? report.battery.condition}
                </span>
              </div>
              <div className="px-2 py-2 rounded-[8px] bg-black/20 border border-white/[0.06]">
                <span className="text-[10px] text-white/40 block">Power Source</span>
                <span className="text-[12px] font-medium text-white/85 truncate block mt-0.5">
                  {report.battery.power_source}
                </span>
              </div>
            </div>
          ) : (
            <p className="text-[12px] text-white/45">
              Desktop {platform.device_noun} or battery telemetry unavailable.
            </p>
          )}

          <div className="pt-2 border-t border-white/[0.06] space-y-1.5">
            <span className="text-[11px] font-medium text-white/50 flex items-center gap-1.5">
              <Moon className="h-3 w-3 text-[#bf5af2]" />
              Active Sleep Blockers ({report.power_assertions.length})
            </span>
            {report.power_assertions.length === 0 ? (
              <p className="text-[11.5px] text-white/40">
                No apps are blocking {platform.os_label} sleep right now.
              </p>
            ) : (
              <div className="space-y-1 max-h-28 overflow-y-auto mac-scroll">
                {report.power_assertions.map((a) => (
                  <div
                    key={`${a.pid}-${a.assertion_type}-${a.reason}`}
                    className="flex items-center justify-between gap-2 text-[11.5px] px-2.5 py-1.5 rounded-[6px] bg-black/20 border border-white/[0.05]"
                  >
                    <span className="text-white/85 font-medium truncate">
                      {a.process_name}{" "}
                      {a.pid > 0 && (
                        <span className="text-white/35 font-mono">({a.pid})</span>
                      )}
                    </span>
                    <Badge variant="amber">{a.assertion_type}</Badge>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* macOS: Rosetta 2 Apps | Windows: Quick System Settings */}
        {platform.capabilities.rosetta_audit ? (
          <div className="mac-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-[12.5px] font-semibold text-white/90 flex items-center gap-2">
                <Cpu className="h-4 w-4 text-[#ff9f0a]" />
                Intel / Rosetta 2 Apps ({report.rosetta_apps.length})
              </h4>
              <Badge variant={report.rosetta_apps.length === 0 ? "emerald" : "amber"}>
                {report.rosetta_apps.length === 0 ? "100% Native" : "Emulated"}
              </Badge>
            </div>

            {report.rosetta_apps.length === 0 ? (
              <p className="text-[12px] text-white/50">
                All scanned applications in /Applications run natively on Apple Silicon.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-40 overflow-y-auto mac-scroll">
                {report.rosetta_apps.map((app) => (
                  <div
                    key={app.path}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[7px] bg-black/20 border border-white/[0.06]"
                  >
                    <div className="min-w-0">
                      <div className="text-[12px] font-medium text-white/90 truncate">
                        {app.name}
                      </div>
                      <div className="text-[10.5px] text-white/40 font-mono truncate">
                        {app.arch} · {formatBytes(app.size_bytes)}
                      </div>
                    </div>
                    <button
                      type="button"
                      title={revealLabel}
                      onClick={() => revealInFileManager(app.path)}
                      className="h-6 w-6 rounded-[5px] flex items-center justify-center text-white/45 hover:bg-white/[0.08] hover:text-white cursor-pointer flex-shrink-0"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between gap-2">
              <span className="text-[11px] text-white/45">
                Spotlight / Siri using high CPU?
              </span>
              <button
                type="button"
                onClick={() => openSettingsMutation.mutate("siri")}
                className="text-[11px] text-[#5ac8fa] hover:underline flex items-center gap-1 cursor-pointer"
              >
                Open Siri &amp; Spotlight Settings <ExternalLink className="h-3 w-3" />
              </button>
            </div>
          </div>
        ) : (
          <div className="mac-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-[12.5px] font-semibold text-white/90 flex items-center gap-2">
                <Sliders className="h-4 w-4 text-[#5ac8fa]" />
                Windows Quick Tuning Shortcuts
              </h4>
              <Badge variant="cyan">{platform.arch}</Badge>
            </div>

            <p className="text-[12px] text-white/50">
              Jump directly to key Windows Settings panes for Storage Sense, Startup Apps, Visual Effects, and Windows Update.
            </p>

            <div className="grid grid-cols-2 gap-2">
              {[
                { pane: "storage", label: "Storage Sense" },
                { pane: "startup", label: "Startup Apps" },
                { pane: "display", label: "Visual Effects" },
                { pane: "battery", label: "Power & Battery" },
              ].map((shortcut) => (
                <button
                  key={shortcut.pane}
                  type="button"
                  onClick={() => openSettingsMutation.mutate(shortcut.pane)}
                  className="px-3 py-2 rounded-[8px] bg-black/20 border border-white/[0.07] hover:bg-white/[0.06] text-[12px] text-white/85 flex items-center justify-between gap-2 cursor-pointer transition-colors"
                >
                  <span>{shortcut.label}</span>
                  <ExternalLink className="h-3 w-3 text-[#5ac8fa] flex-shrink-0" />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
