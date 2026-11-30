import React from "react";
import { cn } from "@/utils/cn";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: "purple" | "cyan" | "emerald" | "amber" | "rose" | "neutral";
}

export const Badge: React.FC<BadgeProps> = ({
  children,
  className,
  variant = "neutral",
  ...props
}) => {
  const variantStyles = {
    purple: "bg-violet-400/15 text-violet-300 border-violet-300/25",
    cyan: "bg-sky-400/15 text-sky-300 border-sky-300/25",
    emerald: "bg-emerald-400/15 text-emerald-300 border-emerald-300/25",
    amber: "bg-amber-400/15 text-amber-300 border-amber-300/25",
    rose: "bg-rose-400/15 text-rose-300 border-rose-300/25",
    neutral: "bg-sky-200/[0.07] text-slate-300 border-sky-200/[0.1]",
  };

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 px-1.5 py-[1px] rounded-[5px] text-[11px] font-medium border leading-tight",
        variantStyles[variant],
        className
      )}
      {...props}
    >
      {children}
    </span>
  );
};
