import React from "react";
import {
  useSystemMonitorQuery,
  useMemoryStatsQuery,
  useDiskStatsQuery,
  usePurgeMemoryMutation,
  useFlushDnsMutation,
  useRebuildPreviewCacheMutation,
  useClearFontCachesMutation,
  useRestartFileManagerMutation,
  useTerminateProcessMutation,
} from "../api";
import { useBottleneckAuditQuery } from "@/features/optimize-repair/api";
import { useAppStore } from "@/stores/useAppStore";
import { usePlatform } from "@/context/PlatformContext";
import { findPrimaryDisk } from "@/utils/path";
import { toast } from "@/stores/useToastStore";
import { ViewHeader } from "@/components/ui/ViewHeader";
import { Button } from "@/components/ui/Button";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { Badge } from "@/components/ui/Badge";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { OperationProgressModal } from "@/components/ui/OperationProgressModal";
import { formatBytes } from "@/utils/formatters";
import {
  Cpu,
  HardDrive,
  Zap,
  Globe,
  CheckCircle2,
  Activity,
  Layers,
  Eye,
  Type,
  RefreshCw,
  ArrowDown,
  ArrowUp,
  Clock,
  Server,
  XCircle,
  Search,
  Wrench,
} from "lucide-react";

const MAX_HISTORY = 30;

function formatUptime(secs: number): string {
  if (!secs || secs <= 0) return "--";
  const days = Math.floor(secs / 86400);
  const hours = Math.floor((secs % 86400) / 3600);
  const mins = Math.floor((secs % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

interface SparklineProps {
  values: number[];
  stroke: string;
  fill: string;
}

const Sparkline: React.FC<SparklineProps> = ({ values, stroke, fill }) => {
  const width = 220;
  const height = 44;
  const points = values.length > 1 ? values : [0, values[0] ?? 0];
  const step = width / (MAX_HISTORY - 1);
  const offset = (MAX_HISTORY - points.length) * step;

  const coords = points.map((v, i) => {
    const x = offset + i * step;
    const clamped = Math.min(100, Math.max(0, v));
    const y = height - (clamped / 100) * (height - 6) - 3;
    return { x, y };
  });

  const linePath = coords
    .map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
    .join(" ");

  const first = coords[0];
  const last = coords[coords.length - 1];
  const areaPath = `${linePath} L${last.x.toFixed(1)},${height} L${first.x.toFixed(1)},${height} Z`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-11 overflow-visible"
      preserveAspectRatio="none"
    >
      <path d={areaPath} fill={fill} />
      <path d={linePath} fill="none" stroke={stroke} strokeWidth="1.75" strokeLinejoin="round" />
    </svg>
  );
};

export const PerformanceView: React.FC = () => {
  const { platform, isMac, isWindows } = usePlatform();
  const {
    data: monitor,
    error: monitorError,
    isLoading: isMonitorLoading,
  } = useSystemMonitorQuery();
  const setSection = useAppStore((s) => s.setSection);
  const { data: fallbackMemStats } = useMemoryStatsQuery();
  const { data: diskStats = [] } = useDiskStatsQuery();
  const { data: auditPreview } = useBottleneckAuditQuery(true);
  const purgeMutation = usePurgeMemoryMutation();
  const flushDnsMutation = useFlushDnsMutation();
  const previewCacheMutation = useRebuildPreviewCacheMutation();
  const fontCacheMutation = useClearFontCachesMutation();
  const restartFileManagerMutation = useRestartFileManagerMutation();
  const terminateMutation = useTerminateProcessMutation();

  const [consumerView, setConsumerView] = React.useState<"apps" | "processes">("apps");
  const [completedTask, setCompletedTask] = React.useState<string | null>(null);
  const [statusBanner, setStatusBanner] = React.useState<{
    text: string;
    variant: "danger" | "warn";
  } | null>(null);
  const [procSort, setProcSort] = React.useState<"memory" | "cpu">("memory");
  const [procSearch, setProcSearch] = React.useState("");
  const [cpuHistory, setCpuHistory] = React.useState<number[]>([]);
  const [ramHistory, setRamHistory] = React.useState<number[]>([]);

  const taskTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    return () => {
      if (taskTimerRef.current) clearTimeout(taskTimerRef.current);
    };
  }, []);

  const markTaskDone = (taskKey: string) => {
    setCompletedTask(taskKey);
    if (taskTimerRef.current) clearTimeout(taskTimerRef.current);
    taskTimerRef.current = setTimeout(() => setCompletedTask(null), 3000);
  };

  const handlePurgeMemory = async () => {
    setStatusBanner(null);
    try {
      await purgeMutation.mutateAsync();
      markTaskDone("purge");
      toast.success(
        isWindows ? "Working Sets Trimmed" : "Memory Buffers Purged",
        isWindows
          ? "Inactive process working sets released."
          : "Inactive disk caches released."
      );
    } catch (e) {
      setStatusBanner({ text: String(e), variant: "warn" });
      toast.warning("Memory Optimization Skipped", String(e));
    }
  };

  const handleFlushDns = async () => {
    setStatusBanner(null);
    try {
      await flushDnsMutation.mutateAsync();
      markTaskDone("dns");
      toast.success(
        "DNS Cache Flushed",
        isWindows
          ? "Windows DNS Resolver cache cleared."
          : "mDNSResponder cache cleared."
      );
    } catch (e) {
      setStatusBanner({ text: `DNS flush failed: ${String(e)}`, variant: "danger" });
      toast.error("DNS Flush Failed", String(e));
    }
  };

  const handleRebuildPreviewCache = async () => {
    setStatusBanner(null);
    try {
      await previewCacheMutation.mutateAsync();
      markTaskDone("preview");
      toast.success(
        isWindows ? "Thumbnail & Icon Cache Rebuilt" : "QuickLook Cache Rebuilt"
      );
    } catch (e) {
      setStatusBanner({
        text: `Preview cache rebuild failed: ${String(e)}`,
        variant: "danger",
      });
      toast.error("Preview Cache Rebuild Failed", String(e));
    }
  };

  const handleClearFonts = async () => {
    setStatusBanner(null);
    try {
      await fontCacheMutation.mutateAsync();
      markTaskDone("fonts");
      toast.success("Font Caches Cleared");
    } catch (e) {
      setStatusBanner({ text: `Font cache clear failed: ${String(e)}`, variant: "danger" });
      toast.error("Font Cache Clear Failed", String(e));
    }
  };

  const handleRestartFileManager = async () => {
    setStatusBanner(null);
    try {
      await restartFileManagerMutation.mutateAsync();
      markTaskDone("file-manager");
      toast.success(`${platform.file_manager_name} Relaunched`);
    } catch (e) {
      setStatusBanner({
        text: `Restart ${platform.file_manager_name} failed: ${String(e)}`,
        variant: "danger",
      });
      toast.error(`Restart ${platform.file_manager_name} Failed`, String(e));
    }
  };

  const handleQuitProcess = async (pid: number, name: string) => {
    setStatusBanner(null);
    try {
      await terminateMutation.mutateAsync(pid);
      markTaskDone(`proc-${pid}`);
      toast.success(
        `Quit ${name}`,
        isWindows ? `Terminated PID ${pid}.` : `Sent SIGTERM to PID ${pid}.`
      );
    } catch (e) {
      setStatusBanner({
        text: `Could not quit ${name}: ${String(e)}`,
        variant: "warn",
      });
      toast.warning(`Could not quit ${name}`, String(e));
    }
  };

  const memStats = monitor?.memory ?? fallbackMemStats;
  const memPercent = memStats?.percentage_used ?? 0;
  const cpuPercent = memStats?.cpu_usage ?? 0;
  const primaryDisk = findPrimaryDisk(diskStats);

  React.useEffect(() => {
    if (!memStats) return;
    setCpuHistory((prev) => [...prev.slice(-(MAX_HISTORY - 1)), memStats.cpu_usage]);
    setRamHistory((prev) => [...prev.slice(-(MAX_HISTORY - 1)), memStats.percentage_used]);
  }, [memStats]);

  const sortedProcesses = React.useMemo(() => {
    let list = monitor?.top_processes ?? [];
    if (procSearch.trim()) {
      const q = procSearch.toLowerCase();
      list = list.filter(
        (p) => p.name.toLowerCase().includes(q) || String(p.pid).includes(q)
      );
    }
    return [...list]
      .sort((a, b) =>
        procSort === "memory"
          ? b.memory_bytes - a.memory_bytes
          : b.cpu_usage - a.cpu_usage
      )
      .slice(0, 12);
  }, [monitor?.top_processes, procSort, procSearch]);

  const sortedApps = React.useMemo(() => {
    let list = monitor?.top_apps ?? [];
    if (procSearch.trim()) {
      const q = procSearch.toLowerCase();
      list = list.filter((a) => a.app_name.toLowerCase().includes(q));
    }
    return [...list]
      .sort((a, b) =>
        procSort === "memory"
          ? b.memory_bytes - a.memory_bytes
          : b.cpu_usage - a.cpu_usage
      )
      .slice(0, 12);
  }, [monitor?.top_apps, procSort, procSearch]);

  return (
    <div className="h-full flex flex-col px-5 py-4 space-y-4 overflow-y-auto mac-scroll relative">
      <OperationProgressModal
        isOpen={purgeMutation.isPending}
        title={isWindows ? "Trimming Working Sets" : "Purging Inactive Memory"}
        stage={
          isWindows
            ? "Requesting Windows kernel to trim idle process working sets…"
            : "Requesting kernel memory release and reclaiming inactive buffers…"
        }
        indeterminate={true}
        subdetail={`Up to ${formatBytes(memStats?.inactive_bytes ?? 0)} standby cache`}
      />

      <OperationProgressModal
        isOpen={flushDnsMutation.isPending}
        title="Flushing DNS Resolver"
        stage={
          isWindows
            ? "Running ipconfig /flushdns to clear DNS resolver cache…"
            : "Calling dscacheutil and signaling mDNSResponder…"
        }
        indeterminate={true}
      />

      <ViewHeader
        icon={Activity}
        iconColor="text-[#30d158]"
        iconBg="bg-[#30d158]/12 border-[#30d158]/20"
        title="System Monitor & Maintenance"
        description="Real-time CPU, RAM, app footprints, network throughput, and quick maintenance."
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setSection("optimize-repair")}
            >
              <Wrench className="h-3.5 w-3.5 text-[#38bdf8]" />
              Optimize & Repair
              {auditPreview && auditPreview.issues.length > 0 && (
                <Badge variant="amber" className="ml-0.5">
                  {auditPreview.issues.length}
                </Badge>
              )}
            </Button>
            <Badge variant="emerald">
              <span className="w-1.5 h-1.5 rounded-full bg-[#30d158] animate-pulse" />
              Live 2s
            </Badge>
          </div>
        }
      />

      {monitorError && (
        <ErrorBanner
          message={`Backend monitor command unavailable (${String(monitorError)}). Restart 'pnpm tauri dev' or rebuild the Tauri app so new Rust commands are loaded.`}
          variant="warn"
        />
      )}

      {statusBanner && (
        <ErrorBanner
          message={statusBanner.text}
          variant={statusBanner.variant}
          onDismiss={() => setStatusBanner(null)}
        />
      )}

      {/* System Hardware Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="mac-card px-3 py-2 flex items-center gap-2.5 min-w-0">
          <Server className="h-4 w-4 text-[#0a84ff] flex-shrink-0" />
          <div className="min-w-0">
            <span className="text-[10.5px] text-white/40 block">Machine & OS</span>
            <span className="text-[12px] text-white/90 font-medium truncate block">
              {monitor?.os_version ?? platform.os_label}
            </span>
          </div>
        </div>

        <div className="mac-card px-3 py-2 flex items-center gap-2.5 min-w-0">
          <Clock className="h-4 w-4 text-[#bf5af2] flex-shrink-0" />
          <div className="min-w-0 tabular-nums">
            <span className="text-[10.5px] text-white/40 block">Uptime & Load</span>
            <span className="text-[12px] text-white/90 font-medium truncate block">
              {formatUptime(monitor?.uptime_secs ?? 0)} · {(monitor?.load_avg_1m ?? 0).toFixed(2)}
            </span>
          </div>
        </div>

        <div className="mac-card px-3 py-2 flex items-center gap-2.5 min-w-0">
          <ArrowDown className="h-4 w-4 text-[#30d158] flex-shrink-0" />
          <div className="min-w-0 tabular-nums">
            <span className="text-[10.5px] text-white/40 block">Network Down</span>
            <span className="text-[12px] text-[#30d158] font-medium truncate block">
              {formatBytes(monitor?.net_rx_bytes_per_sec ?? 0)}/s
            </span>
          </div>
        </div>

        <div className="mac-card px-3 py-2 flex items-center gap-2.5 min-w-0">
          <ArrowUp className="h-4 w-4 text-[#5ac8fa] flex-shrink-0" />
          <div className="min-w-0 tabular-nums">
            <span className="text-[10.5px] text-white/40 block">Network Up</span>
            <span className="text-[12px] text-[#5ac8fa] font-medium truncate block">
              {formatBytes(monitor?.net_tx_bytes_per_sec ?? 0)}/s
            </span>
          </div>
        </div>
      </div>

      {/* Live CPU & RAM Sparkline Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {/* CPU Live Card */}
        <div className="mac-card p-4 flex flex-col justify-between space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-8 w-8 rounded-[8px] bg-[#bf5af2]/12 border border-[#bf5af2]/20 text-[#bf5af2] flex items-center justify-center flex-shrink-0">
                <Cpu className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-[13px] font-semibold text-white/92">CPU Load</h3>
                <p className="text-[11px] text-white/45 truncate">
                  {monitor?.cpu_brand ?? (isMac ? "Apple Silicon" : "System CPU")} ({monitor?.cpu_cores ?? 0} cores)
                </p>
              </div>
            </div>
            <div className="text-right tabular-nums flex-shrink-0">
              <span className="text-[24px] font-semibold text-[#bf5af2] leading-none">
                {cpuPercent.toFixed(1)}%
              </span>
              <span className="text-[10px] text-white/40 block mt-0.5">
                Load {monitor?.load_avg_1m.toFixed(2) ?? "0.00"} / {monitor?.load_avg_5m.toFixed(2) ?? "0.00"}
              </span>
            </div>
          </div>

          <div className="rounded-[8px] bg-black/25 border border-white/[0.06] px-2 pt-1.5">
            <Sparkline
              values={cpuHistory}
              stroke="#bf5af2"
              fill="rgba(191, 90, 242, 0.16)"
            />
          </div>

          <ProgressBar value={cpuPercent} color="purple" size="xs" />
        </div>

        {/* RAM Live Card */}
        <div className="mac-card p-4 flex flex-col justify-between space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-8 w-8 rounded-[8px] bg-[#0a84ff]/12 border border-[#0a84ff]/20 text-[#0a84ff] flex items-center justify-center flex-shrink-0">
                <Layers className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-[13px] font-semibold text-white/92">Memory (RAM)</h3>
                <p className="text-[11px] text-white/45 tabular-nums">
                  {formatBytes(memStats?.total_bytes ?? 0)} physical · Swap {formatBytes(monitor?.swap_used_bytes ?? 0)}
                </p>
              </div>
            </div>
            <div className="text-right tabular-nums flex-shrink-0">
              <span className="text-[24px] font-semibold text-[#0a84ff] leading-none">
                {memPercent.toFixed(0)}%
              </span>
              <span className="text-[10px] text-white/40 block mt-0.5">
                {formatBytes(memStats?.used_bytes ?? 0)} used
              </span>
            </div>
          </div>

          <div className="rounded-[8px] bg-black/25 border border-white/[0.06] px-2 pt-1.5">
            <Sparkline
              values={ramHistory}
              stroke="#0a84ff"
              fill="rgba(10, 132, 255, 0.16)"
            />
          </div>

          <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
            <div className="px-2 py-1.5 rounded-[7px] bg-black/20 border border-white/[0.06]">
              <span className="text-[10px] text-white/40 block">Active</span>
              <span className="text-[12px] font-semibold text-white/90">
                {formatBytes(memStats?.used_bytes ?? 0)}
              </span>
            </div>
            <div className="px-2 py-1.5 rounded-[7px] bg-black/20 border border-white/[0.06]">
              <span className="text-[10px] text-white/40 block">Inactive</span>
              <span className="text-[12px] font-semibold text-[#ff9f0a]">
                {formatBytes(memStats?.inactive_bytes ?? 0)}
              </span>
            </div>
            <div className="px-2 py-1.5 rounded-[7px] bg-black/20 border border-white/[0.06]">
              <span className="text-[10px] text-white/40 block">Free</span>
              <span className="text-[12px] font-semibold text-[#30d158]">
                {formatBytes(memStats?.free_bytes ?? 0)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Heavy Consumers (Grouped by App or Individual Processes) */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2.5">
            <h3 className="text-[11.5px] font-semibold text-white/55">
              Heavy Consumers
            </h3>
            <div className="flex items-center bg-black/25 p-0.5 rounded-[6px] border border-white/[0.08] text-[11px]">
              <button
                type="button"
                onClick={() => setConsumerView("apps")}
                className={`px-2 py-0.5 rounded-[4px] cursor-pointer transition-colors ${
                  consumerView === "apps"
                    ? "bg-white/[0.12] text-white font-medium"
                    : "text-white/50 hover:text-white/85"
                }`}
              >
                By App
              </button>
              <button
                type="button"
                onClick={() => setConsumerView("processes")}
                className={`px-2 py-0.5 rounded-[4px] cursor-pointer transition-colors ${
                  consumerView === "processes"
                    ? "bg-white/[0.12] text-white font-medium"
                    : "text-white/50 hover:text-white/85"
                }`}
              >
                By Process
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-white/35 pointer-events-none" />
              <input
                type="text"
                placeholder={consumerView === "apps" ? "Filter app…" : "Filter process…"}
                value={procSearch}
                onChange={(e) => setProcSearch(e.target.value)}
                className="h-6 w-36 bg-black/25 border border-white/[0.09] rounded-[6px] pl-6 pr-2 text-[11.5px] text-white/85 placeholder-white/30 focus:outline-none focus:border-[#0a84ff]"
              />
            </div>

            <div className="flex items-center bg-black/25 p-0.5 rounded-[6px] border border-white/[0.08] text-[11px]">
              <button
                type="button"
                onClick={() => setProcSort("memory")}
                className={`px-2 py-0.5 rounded-[4px] cursor-pointer transition-colors ${
                  procSort === "memory"
                    ? "bg-white/[0.12] text-white font-medium"
                    : "text-white/50 hover:text-white/85"
                }`}
              >
                Memory
              </button>
              <button
                type="button"
                onClick={() => setProcSort("cpu")}
                className={`px-2 py-0.5 rounded-[4px] cursor-pointer transition-colors ${
                  procSort === "cpu"
                    ? "bg-white/[0.12] text-white font-medium"
                    : "text-white/50 hover:text-white/85"
                }`}
              >
                CPU
              </button>
            </div>
          </div>
        </div>

        <div className="mac-group divide-y divide-white/[0.05] overflow-hidden">
          <div className="grid grid-cols-[1fr_70px_75px_85px_72px] px-3.5 py-1.5 text-[10.5px] text-white/40 bg-white/[0.02]">
            <span>{consumerView === "apps" ? "Application" : "Process"}</span>
            <span className="text-right">{consumerView === "apps" ? "Procs" : "PID"}</span>
            <span className="text-right">CPU</span>
            <span className="text-right">Memory</span>
            <span className="text-right">Action</span>
          </div>

          {consumerView === "apps" ? (
            sortedApps.length === 0 ? (
              <div className="px-3.5 py-5 text-center text-[12px] text-white/45">
                {isMonitorLoading
                  ? "Loading running applications…"
                  : "No matching applications found."}
              </div>
            ) : (
              sortedApps.map((app) => (
                <div
                  key={app.app_name}
                  className="grid grid-cols-[1fr_70px_75px_85px_72px] items-center px-3.5 py-2 text-[12px] hover:bg-white/[0.03] transition-colors tabular-nums"
                >
                  <div className="flex items-center gap-2 min-w-0 pr-2">
                    <span className="text-white/90 font-medium truncate">
                      {app.app_name}
                    </span>
                    {app.is_protected && (
                      <Badge variant="neutral" className="text-[9.5px] py-0">
                        System
                      </Badge>
                    )}
                  </div>
                  <span className="text-right text-white/45 font-mono text-[11px]">
                    {app.process_count}
                  </span>
                  <span
                    className={`text-right font-medium ${
                      app.cpu_usage > 30 ? "text-[#ff9f0a]" : "text-white/75"
                    }`}
                  >
                    {app.cpu_usage.toFixed(1)}%
                  </span>
                  <span className="text-right text-[#5ac8fa] font-medium">
                    {formatBytes(app.memory_bytes)}
                  </span>
                  <div className="flex justify-end">
                    {!app.is_protected ? (
                      <button
                        type="button"
                        disabled={
                          terminateMutation.isPending &&
                          terminateMutation.variables === app.primary_pid
                        }
                        onClick={() => handleQuitProcess(app.primary_pid, app.app_name)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[5px] text-[11px] text-white/60 hover:text-[#ff6961] hover:bg-[#ff453a]/15 border border-transparent hover:border-[#ff453a]/30 cursor-pointer transition-colors"
                      >
                        <XCircle className="h-3 w-3" />
                        Quit
                      </button>
                    ) : (
                      <span className="text-[10.5px] text-white/25">—</span>
                    )}
                  </div>
                </div>
              ))
            )
          ) : sortedProcesses.length === 0 ? (
            <div className="px-3.5 py-5 text-center text-[12px] text-white/45">
              {isMonitorLoading
                ? "Loading running processes…"
                : monitorError
                ? "Restart the Tauri app to load the live process monitor."
                : "No matching processes found."}
            </div>
          ) : (
            sortedProcesses.map((proc) => (
            <div
              key={proc.pid}
              className="grid grid-cols-[1fr_70px_75px_85px_72px] items-center px-3.5 py-2 text-[12px] hover:bg-white/[0.03] transition-colors tabular-nums"
            >
              <div className="flex items-center gap-2 min-w-0 pr-2">
                <span className="text-white/90 font-medium truncate">{proc.name}</span>
                {proc.is_protected && (
                  <Badge variant="neutral" className="text-[9.5px] py-0">
                    System
                  </Badge>
                )}
              </div>
              <span className="text-right text-white/40 font-mono text-[11px]">
                {proc.pid}
              </span>
              <span
                className={`text-right font-medium ${
                  proc.cpu_usage > 30 ? "text-[#ff9f0a]" : "text-white/75"
                }`}
              >
                {proc.cpu_usage.toFixed(1)}%
              </span>
              <span className="text-right text-[#5ac8fa] font-medium">
                {formatBytes(proc.memory_bytes)}
              </span>
              <div className="flex justify-end">
                {!proc.is_protected ? (
                  <button
                    type="button"
                    disabled={
                      terminateMutation.isPending &&
                      terminateMutation.variables === proc.pid
                    }
                    onClick={() => handleQuitProcess(proc.pid, proc.name)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[5px] text-[11px] text-white/60 hover:text-[#ff6961] hover:bg-[#ff453a]/15 border border-transparent hover:border-[#ff453a]/30 cursor-pointer transition-colors"
                  >
                    <XCircle className="h-3 w-3" />
                    Quit
                  </button>
                ) : (
                  <span className="text-[10.5px] text-white/25">—</span>
                )}
              </div>
            </div>
            ))
          )}
        </div>
      </div>

      {/* Storage Volumes */}
      {diskStats.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-[11.5px] font-semibold text-white/55 px-1">
            Mounted Storage Volumes
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {diskStats.map((disk) => {
              const pct =
                disk.total_bytes > 0 ? (disk.used_bytes / disk.total_bytes) * 100 : 0;
              const isPrimary = disk.mount_point === primaryDisk?.mount_point;
              return (
                <div key={disk.mount_point} className="mac-card p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="h-7 w-7 rounded-[7px] bg-[#ff9f0a]/12 border border-[#ff9f0a]/20 text-[#ff9f0a] flex items-center justify-center flex-shrink-0">
                        <HardDrive className="h-3.5 w-3.5" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[12.5px] font-medium text-white/90 truncate">
                            {disk.name}
                          </span>
                          {isPrimary && <Badge variant="cyan">Boot</Badge>}
                        </div>
                        <span className="text-[11px] text-white/40 font-mono truncate block">
                          {disk.mount_point}
                        </span>
                      </div>
                    </div>
                    <span className="text-[13px] font-semibold text-white/85 tabular-nums">
                      {pct.toFixed(0)}%
                    </span>
                  </div>

                  <ProgressBar
                    value={pct}
                    color={pct > 85 ? "rose" : "amber"}
                    size="xs"
                  />

                  <div className="flex justify-between text-[11px] tabular-nums">
                    <span className="text-[#30d158] font-medium">
                      {formatBytes(disk.available_bytes)} free
                    </span>
                    <span className="text-white/45">
                      {formatBytes(disk.used_bytes)} / {formatBytes(disk.total_bytes)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Maintenance Tasks Grouped List */}
      <div className="space-y-2 pb-4">
        <h3 className="text-[11.5px] font-semibold text-white/55 px-1">
          {platform.os_label} Maintenance Tasks
        </h3>

        <div className="mac-group divide-y divide-white/[0.06]">
          <div className="px-4 py-3 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-8 w-8 rounded-[8px] bg-[#0a84ff]/12 border border-[#0a84ff]/20 text-[#0a84ff] flex items-center justify-center flex-shrink-0">
                <Globe className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h4 className="text-[13px] font-medium text-white/92">Flush DNS Cache</h4>
                <p className="text-[12px] text-white/50 truncate">
                  {isWindows
                    ? "Run ipconfig /flushdns to clear stale Windows DNS resolver entries."
                    : "Clear local DNS resolver cache and restart mDNSResponder."}
                </p>
              </div>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleFlushDns}
              isLoading={flushDnsMutation.isPending}
            >
              {completedTask === "dns" ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#30d158]" />
                  Flushed
                </>
              ) : (
                "Run"
              )}
            </Button>
          </div>

          <div className="px-4 py-3 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-8 w-8 rounded-[8px] bg-[#30d158]/12 border border-[#30d158]/20 text-[#30d158] flex items-center justify-center flex-shrink-0">
                <Zap className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h4 className="text-[13px] font-medium text-white/92">
                  {isWindows ? "Trim Memory Working Sets" : "Release Disk Buffers"}
                </h4>
                <p className="text-[12px] text-white/50 truncate">
                  {isWindows
                    ? "Ask Windows to trim idle process working sets to reclaim free RAM."
                    : "Request kernel to reclaim inactive disk page caches."}
                </p>
              </div>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={handlePurgeMemory}
              isLoading={purgeMutation.isPending}
            >
              {completedTask === "purge" ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#30d158]" />
                  {isWindows ? "Trimmed" : "Purged"}
                </>
              ) : isWindows ? (
                "Trim"
              ) : (
                "Purge"
              )}
            </Button>
          </div>

          <div className="px-4 py-3 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-8 w-8 rounded-[8px] bg-[#bf5af2]/12 border border-[#bf5af2]/20 text-[#bf5af2] flex items-center justify-center flex-shrink-0">
                <Eye className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h4 className="text-[13px] font-medium text-white/92">
                  {isWindows
                    ? "Rebuild Thumbnail & Icon Cache"
                    : "Rebuild QuickLook Cache"}
                </h4>
                <p className="text-[12px] text-white/50 truncate">
                  {isWindows
                    ? "Clear Explorer thumbnail & icon databases to fix blank or corrupted previews."
                    : "Reset Finder preview thumbnails to fix broken or blank file previews."}
                </p>
              </div>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleRebuildPreviewCache}
              isLoading={previewCacheMutation.isPending}
            >
              {completedTask === "preview" ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#30d158]" />
                  Rebuilt
                </>
              ) : (
                "Reset"
              )}
            </Button>
          </div>

          <div className="px-4 py-3 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-8 w-8 rounded-[8px] bg-[#ff9f0a]/12 border border-[#ff9f0a]/20 text-[#ff9f0a] flex items-center justify-center flex-shrink-0">
                <Type className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h4 className="text-[13px] font-medium text-white/92">
                  Clear Font Caches
                </h4>
                <p className="text-[12px] text-white/50 truncate">
                  {isWindows
                    ? "Restart Windows FontCache service and clear stale font cache files."
                    : "Reset macOS ATS user font database to fix garbled font rendering."}
                </p>
              </div>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleClearFonts}
              isLoading={fontCacheMutation.isPending}
            >
              {completedTask === "fonts" ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#30d158]" />
                  Cleared
                </>
              ) : (
                "Clear"
              )}
            </Button>
          </div>

          <div className="px-4 py-3 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-8 w-8 rounded-[8px] bg-[#64d2ff]/12 border border-[#64d2ff]/20 text-[#64d2ff] flex items-center justify-center flex-shrink-0">
                <RefreshCw className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h4 className="text-[13px] font-medium text-white/92">
                  Relaunch {platform.file_manager_name}
                </h4>
                <p className="text-[12px] text-white/50 truncate">
                  Safely restart {platform.os_label} {platform.file_manager_name} to refresh windows and recalculate disk space.
                </p>
              </div>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleRestartFileManager}
              isLoading={restartFileManagerMutation.isPending}
            >
              {completedTask === "file-manager" ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#30d158]" />
                  Restarted
                </>
              ) : (
                "Relaunch"
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
