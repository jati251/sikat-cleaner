import React from "react";

export interface ViewHeaderProps {
  icon: React.ElementType;
  iconColor?: string;
  iconBg?: string;
  title: React.ReactNode;
  description: string;
  actions?: React.ReactNode;
}

export const ViewHeader: React.FC<ViewHeaderProps> = ({
  icon: Icon,
  iconColor = "text-[#0a84ff]",
  iconBg = "bg-[#0a84ff]/12 border-[#0a84ff]/20",
  title,
  description,
  actions,
}) => {
  return (
    <div className="flex items-center justify-between pb-3 border-b border-white/[0.07] flex-shrink-0 gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <div
          className={`h-9 w-9 rounded-[9px] border flex items-center justify-center flex-shrink-0 ${iconBg} ${iconColor}`}
        >
          <Icon className="h-[18px] w-[18px]" />
        </div>
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold text-white/95 tracking-[-0.015em] flex items-center gap-2 truncate leading-snug">
            {title}
          </h2>
          <p className="text-[12px] text-white/50 truncate leading-snug">
            {description}
          </p>
        </div>
      </div>

      {actions && (
        <div className="flex items-center gap-2 flex-shrink-0">{actions}</div>
      )}
    </div>
  );
};
