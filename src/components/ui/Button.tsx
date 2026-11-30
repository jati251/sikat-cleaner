import React from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/utils/cn";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  children?: React.ReactNode;
  variant?: "primary" | "secondary" | "danger" | "ghost" | "gradient";
  size?: "sm" | "md" | "lg" | "xl";
  isLoading?: boolean;
}

export const Button: React.FC<ButtonProps> = ({
  children,
  className,
  variant = "primary",
  size = "md",
  isLoading = false,
  disabled,
  type = "button",
  ...props
}) => {
  const baseStyles =
    "inline-flex items-center justify-center font-medium select-none cursor-pointer disabled:pointer-events-none disabled:opacity-40 transition-all duration-150 rounded-[8px] whitespace-nowrap";

  const variantStyles = {
    primary:
      "bg-gradient-to-b from-[#0ea5e9] to-[#0284c7] text-white border border-sky-300/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_2px_8px_rgba(14,165,233,0.32)] hover:brightness-110 active:brightness-95",
    gradient:
      "bg-gradient-to-r from-[#2563eb] via-[#0ea5e9] to-[#38bdf8] text-white border border-sky-200/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.32),0_6px_24px_rgba(14,165,233,0.38)] hover:brightness-110 active:brightness-95",
    secondary:
      "bg-sky-200/[0.06] text-slate-100 border border-sky-200/[0.12] shadow-[inset_0_1px_0_rgba(219,234,254,0.08)] hover:bg-sky-200/[0.11] hover:border-sky-200/[0.2] active:bg-sky-200/[0.05]",
    danger:
      "bg-gradient-to-b from-[#f43f5e] to-[#e11d48] text-white border border-rose-300/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.24),0_2px_8px_rgba(244,63,94,0.32)] hover:brightness-110 active:brightness-95",
    ghost:
      "bg-transparent text-slate-400 border border-transparent hover:bg-sky-200/[0.07] hover:text-slate-100 active:bg-sky-200/[0.04]",
  };

  const sizeStyles = {
    sm: "h-7 px-2.5 text-[12px] gap-1.5 rounded-[7px]",
    md: "h-8 px-3.5 text-[12.5px] gap-1.5",
    lg: "h-9 px-4 text-[13px] gap-2 rounded-[9px]",
    xl: "h-11 px-7 text-[14px] gap-2 rounded-full font-semibold tracking-[-0.01em]",
  };

  const isDisabled = Boolean(disabled || isLoading);

  return (
    <button
      type={type}
      className={cn(
        baseStyles,
        variantStyles[variant],
        sizeStyles[size],
        className
      )}
      disabled={isDisabled}
      {...props}
    >
      {isLoading ? (
        <span className="inline-flex items-center gap-1.5">
          <Loader2 className="h-3.5 w-3.5 animate-mac-spin" />
          <span>Working…</span>
        </span>
      ) : (
        children
      )}
    </button>
  );
};
