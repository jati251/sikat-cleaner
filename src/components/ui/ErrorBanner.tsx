import React from "react";
import { AlertTriangle, X } from "lucide-react";

export interface ErrorBannerProps {
  message: string;
  onDismiss?: () => void;
  variant?: "danger" | "warn";
}

export const ErrorBanner: React.FC<ErrorBannerProps> = ({
  message,
  onDismiss,
  variant = "danger",
}) => {
  const isWarn = variant === "warn";

  return (
    <div
      role="alert"
      className={`flex items-center justify-between px-3.5 py-2.5 rounded-[9px] border text-[12.5px] flex-shrink-0 ${
        isWarn
          ? "bg-[#ff9f0a]/10 border-[#ff9f0a]/25 text-[#ffd180]"
          : "bg-[#ff453a]/10 border-[#ff453a]/25 text-[#ff8a80]"
      }`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <AlertTriangle
          className={`h-4 w-4 flex-shrink-0 ${
            isWarn ? "text-[#ff9f0a]" : "text-[#ff453a]"
          }`}
        />
        <span className="break-words leading-snug">{message}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="h-6 w-6 rounded-[6px] flex items-center justify-center text-white/50 hover:text-white hover:bg-white/[0.08] cursor-pointer ml-3 flex-shrink-0 transition-colors"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
};
