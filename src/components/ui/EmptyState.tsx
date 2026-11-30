import React from "react";
import { CheckCircle2 } from "lucide-react";

export interface EmptyStateProps {
  icon?: React.ElementType;
  iconColor?: string;
  title: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon: Icon = CheckCircle2,
  iconColor = "text-[#30d158]",
  title,
  description,
  action,
  className = "",
}) => {
  return (
    <div
      className={`min-h-[240px] w-full px-6 py-10 flex flex-col items-center justify-center text-center gap-2 ${className}`}
    >
      <div
        className={`h-11 w-11 rounded-[12px] bg-white/[0.05] border border-white/[0.08] flex items-center justify-center ${iconColor} mb-1`}
      >
        <Icon className="h-5 w-5" />
      </div>
      <h3 className="text-[14px] font-semibold text-white/90 tracking-[-0.01em]">
        {title}
      </h3>
      <p className="text-[12.5px] text-white/50 max-w-sm leading-relaxed">
        {description}
      </p>
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
};
