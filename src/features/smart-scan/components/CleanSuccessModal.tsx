import React from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { formatBytesParts } from "@/utils/formatters";
import { usePlatform } from "@/context/PlatformContext";
import { CheckCircle2 } from "lucide-react";

interface CleanSuccessModalProps {
  isOpen: boolean;
  onClose: () => void;
  reclaimedBytes: number;
}

export const CleanSuccessModal: React.FC<CleanSuccessModalProps> = ({
  isOpen,
  onClose,
  reclaimedBytes,
}) => {
  const { platform } = usePlatform();
  const parts = formatBytesParts(reclaimedBytes);

  React.useEffect(() => {
    if (!isOpen) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    let cancelled = false;
    void import("canvas-confetti")
      .then(({ default: confetti }) => {
        if (cancelled) return;
        confetti({
          particleCount: 65,
          spread: 60,
          origin: { y: 0.6 },
          colors: ["#0a84ff", "#30d158", "#5ac8fa", "#bf5af2", "#ffffff"],
        });
      })
      .catch(() => {
        // Safe in non-canvas env
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Cleanup Complete">
      <div className="flex flex-col items-center text-center py-2 select-none">
        <div className="h-12 w-12 rounded-[14px] bg-[#30d158]/15 border border-[#30d158]/25 text-[#30d158] flex items-center justify-center mb-3">
          <CheckCircle2 className="h-6 w-6" />
        </div>

        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#30d158] mb-1">
          Storage Reclaimed
        </span>

        {/* Big Reclaimed Metric */}
        <div className="flex items-baseline justify-center gap-1.5 my-1 tabular-nums">
          <span className="text-[42px] font-semibold text-white tracking-tight leading-none">
            {parts.value}
          </span>
          <span className="text-[18px] font-medium text-white/60">
            {parts.unit}
          </span>
        </div>

        <p className="text-[12.5px] text-white/55 max-w-xs mt-2 mb-5 leading-relaxed">
          Selected caches, build artifacts, and temporary logs have been safely
          cleared from your {platform.device_noun}.
        </p>

        <Button
          variant="primary"
          size="lg"
          onClick={onClose}
          className="w-full max-w-[200px]"
        >
          Done
        </Button>
      </div>
    </Modal>
  );
};
