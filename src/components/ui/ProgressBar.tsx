import React from "react";
import { motion } from "motion/react";
import { cn } from "@/utils/cn";

export interface ProgressBarProps {
  value?: number; // 0 to 100
  indeterminate?: boolean;
  color?: "purple" | "cyan" | "emerald" | "rose" | "indigo" | "amber" | "gradient";
  size?: "xs" | "sm" | "md" | "lg";
  className?: string;
  showLabel?: boolean;
  label?: string;
}

export const ProgressBar: React.FC<ProgressBarProps> = ({
  value = 0,
  indeterminate = false,
  color = "cyan",
  size = "md",
  className,
  showLabel = false,
  label = "Progress",
}) => {
  const clampedValue = Math.min(100, Math.max(0, value));

  const colorStyles: Record<string, string> = {
    purple: "bg-violet-400",
    cyan: "bg-sky-400",
    emerald: "bg-emerald-400",
    rose: "bg-rose-500",
    indigo: "bg-indigo-400",
    amber: "bg-amber-400",
    gradient: "bg-gradient-to-r from-[#2563eb] via-[#0ea5e9] to-[#38bdf8]",
  };

  const heightStyles: Record<string, string> = {
    xs: "h-[4px]",
    sm: "h-[5px]",
    md: "h-[6px]",
    lg: "h-2",
  };

  return (
    <div className={cn("w-full", className)}>
      {showLabel && (
        <div className="flex justify-between text-[11.5px] text-slate-400 mb-1.5 tabular-nums">
          <span>{label}</span>
          {!indeterminate && (
            <span className="text-slate-200 font-medium">
              {clampedValue.toFixed(0)}%
            </span>
          )}
        </div>
      )}
      <div
        className={cn(
          "w-full bg-slate-800/90 rounded-full overflow-hidden relative",
          heightStyles[size]
        )}
      >
        {indeterminate ? (
          <motion.div
            className={cn(
              "h-full w-1/3 rounded-full absolute top-0 bottom-0",
              colorStyles[color]
            )}
            animate={{ left: ["-35%", "100%"] }}
            transition={{
              repeat: Infinity,
              duration: 1.35,
              ease: "easeInOut",
            }}
          />
        ) : (
          <div
            style={{ width: `${clampedValue}%` }}
            className={cn(
              "h-full rounded-full transition-all duration-300",
              colorStyles[color]
            )}
          />
        )}
      </div>
    </div>
  );
};
