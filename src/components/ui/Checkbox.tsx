import React from "react";
import { Check, Minus } from "lucide-react";
import { cn } from "@/utils/cn";

export interface CheckboxProps {
  checked: boolean;
  indeterminate?: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
  id?: string;
  "aria-label"?: string;
}

export const Checkbox: React.FC<CheckboxProps> = ({
  checked,
  indeterminate = false,
  onChange,
  disabled = false,
  className,
  id,
  "aria-label": ariaLabel,
}) => {
  const isActive = checked || indeterminate;

  return (
    <button
      type="button"
      id={id}
      role="checkbox"
      aria-label={ariaLabel}
      aria-checked={indeterminate && !checked ? "mixed" : checked}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        if (!disabled) {
          onChange(!checked);
        }
      }}
      className={cn(
        "h-4 w-4 rounded-[4px] flex items-center justify-center border transition-colors cursor-pointer select-none flex-shrink-0",
        isActive
          ? "bg-sky-500 border-sky-400 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]"
          : "bg-sky-200/[0.04] border-slate-600 hover:border-sky-400/70 text-transparent",
        disabled && "opacity-40 cursor-not-allowed",
        className
      )}
    >
      {checked ? (
        <Check className="h-3 w-3 stroke-[2.75]" />
      ) : indeterminate ? (
        <Minus className="h-3 w-3 stroke-[2.75]" />
      ) : null}
    </button>
  );
};
