import React from "react";

export interface TopProgressBarProps {
  isLoading: boolean;
}

export const TopProgressBar: React.FC<TopProgressBarProps> = ({ isLoading }) => {
  if (!isLoading) return null;

  return (
    <div
      role="progressbar"
      aria-label="Loading"
      className="absolute top-0 left-0 right-0 z-40 h-[2px] bg-white/[0.06] overflow-hidden"
    >
      <div className="h-full w-1/3 bg-gradient-to-r from-[#2563eb] via-[#0ea5e9] to-[#38bdf8] rounded-full animate-indeterminate-bar" />
    </div>
  );
};
