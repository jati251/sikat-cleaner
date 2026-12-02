import React from "react";
import { AnimatePresence, motion } from "motion/react";
import { useToastStore, ToastVariant } from "@/stores/useToastStore";
import {
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Info,
  X,
} from "lucide-react";

const VARIANT_STYLES: Record<
  ToastVariant,
  {
    icon: React.ElementType;
    iconColor: string;
    border: string;
    accentBar: string;
  }
> = {
  success: {
    icon: CheckCircle2,
    iconColor: "text-[#30d158]",
    border: "border-[#30d158]/28",
    accentBar: "bg-[#30d158]",
  },
  error: {
    icon: AlertCircle,
    iconColor: "text-[#ff453a]",
    border: "border-[#ff453a]/32",
    accentBar: "bg-[#ff453a]",
  },
  warning: {
    icon: AlertTriangle,
    iconColor: "text-[#ff9f0a]",
    border: "border-[#ff9f0a]/30",
    accentBar: "bg-[#ff9f0a]",
  },
  info: {
    icon: Info,
    iconColor: "text-[#5ac8fa]",
    border: "border-[#5ac8fa]/28",
    accentBar: "bg-[#5ac8fa]",
  },
};

export const Toaster: React.FC = () => {
  const toasts = useToastStore((s) => s.toasts);
  const dismissToast = useToastStore((s) => s.dismissToast);

  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="fixed bottom-9 right-4 z-50 flex flex-col gap-2 w-[340px] max-w-[calc(100vw-2rem)] pointer-events-none"
    >
      <AnimatePresence initial={false}>
        {toasts.map((item) => {
          const style = VARIANT_STYLES[item.variant];
          const Icon = style.icon;
          return (
            <motion.div
              key={item.id}
              layout
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              transition={{ duration: 0.16, ease: "easeOut" }}
              role={item.variant === "error" ? "alert" : "status"}
              className={`pointer-events-auto relative overflow-hidden rounded-[11px] bg-[#131b2c]/95 backdrop-blur-xl border ${style.border} shadow-[0_10px_28px_rgba(2,6,18,0.55)] pl-3.5 pr-2.5 py-2.5 flex items-start gap-2.5`}
            >
              <span
                className={`absolute left-0 top-0 bottom-0 w-[3px] ${style.accentBar}`}
              />
              <Icon
                className={`h-4 w-4 mt-0.5 flex-shrink-0 ${style.iconColor}`}
              />
              <div className="min-w-0 flex-1">
                <p className="text-[12.5px] font-medium text-slate-100 leading-snug">
                  {item.title}
                </p>
                {item.description && (
                  <p className="text-[11.5px] text-slate-400 mt-0.5 leading-snug line-clamp-2">
                    {item.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismissToast(item.id)}
                className="h-6 w-6 rounded-[6px] flex items-center justify-center text-slate-400 hover:text-slate-100 hover:bg-white/[0.08] transition-colors cursor-pointer flex-shrink-0"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
};
