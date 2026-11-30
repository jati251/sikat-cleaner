import React from "react";

export interface TabOption {
  id: string;
  label: string;
  count?: number;
}

export interface CategoryTabsProps {
  tabs: TabOption[];
  activeTab: string;
  onChange: (tabId: string) => void;
  className?: string;
}

export const CategoryTabs: React.FC<CategoryTabsProps> = ({
  tabs,
  activeTab,
  onChange,
  className = "",
}) => {
  return (
    <div
      role="tablist"
      className={`inline-flex items-center gap-0.5 p-[3px] rounded-[8px] bg-[#080c14]/70 border border-sky-200/[0.08] overflow-x-auto max-w-full flex-shrink-0 ${className}`}
    >
      {tabs.map((tab) => {
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(tab.id)}
            className={`px-2.5 py-1 rounded-[6px] text-[12px] font-medium cursor-pointer transition-all flex items-center gap-1.5 whitespace-nowrap select-none ${
              isActive
                ? "bg-sky-400/[0.16] text-sky-50 border border-sky-300/[0.2] shadow-[0_1px_3px_rgba(2,6,18,0.4)]"
                : "text-slate-400 border border-transparent hover:text-slate-100 hover:bg-sky-200/[0.05]"
            }`}
          >
            <span>{tab.label}</span>
            {typeof tab.count === "number" && (
              <span
                className={`text-[11px] tabular-nums ${
                  isActive ? "text-white/75" : "text-white/35"
                }`}
              >
                {tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};
