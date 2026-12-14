import React from "react";
import { Loader2 } from "lucide-react";
import { ProgressBar } from "./ProgressBar";
import { usePlatform } from "@/context/PlatformContext";

export interface LoadingStateProps {
  title?: string;
  label?: string;
  stages?: string[];
  className?: string;
}

export const LoadingState: React.FC<LoadingStateProps> = ({
  title = "Scanning System Directories",
  label = "Reading disk metadata and inspecting caches…",
  stages,
  className = "",
}) => {
  const { platform } = usePlatform();
  const defaultStages = [
    label,
    "Reading filesystem metadata…",
    `Querying ${platform.os_label} cache registries…`,
    "Analyzing item sizes and dependencies…",
  ];

  const activeStages = stages && stages.length > 0 ? stages : defaultStages;
  const [stageIdx, setStageIdx] = React.useState(0);

  React.useEffect(() => {
    const timer = setInterval(() => {
      setStageIdx((prev) => (prev + 1) % activeStages.length);
    }, 1500);
    return () => clearInterval(timer);
  }, [activeStages.length]);

  return (
    <div
      className={`min-h-[260px] w-full px-6 py-10 flex flex-col items-center justify-center text-center gap-2.5 ${className}`}
    >
      <div className="h-10 w-10 rounded-[11px] bg-[#0a84ff]/12 border border-[#0a84ff]/20 flex items-center justify-center text-[#0a84ff] mb-1">
        <Loader2 className="h-5 w-5 animate-mac-spin" />
      </div>

      <h3 className="text-[14px] font-semibold text-white/90 tracking-[-0.01em]">
        {title}
      </h3>

      <p className="text-[12.5px] text-white/50 max-w-md">
        {activeStages[stageIdx % activeStages.length]}
      </p>

      <div className="w-full max-w-[240px] mt-2">
        <ProgressBar indeterminate color="cyan" size="xs" />
      </div>
    </div>
  );
};
