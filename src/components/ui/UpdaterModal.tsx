import React from "react";
import { Modal } from "./Modal";
import { Button } from "./Button";
import { ProgressBar } from "./ProgressBar";
import { formatBytes } from "@/utils/formatters";
import { useAppUpdate } from "@/hooks/useAppUpdate";
import {
  Sparkles,
  CheckCircle2,
  ArrowUpCircle,
  RotateCcw,
  AlertCircle,
  Loader2,
} from "lucide-react";

interface UpdaterModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const UpdaterModal: React.FC<UpdaterModalProps> = ({
  isOpen,
  onClose,
}) => {
  const {
    updateInfo,
    isChecking,
    checkError,
    recheck,
    resetDownloadState,
    downloadUpdate,
    isDownloading,
    downloadError,
    downloadProgress,
    isReadyToRestart,
    relaunch,
    isRelaunching,
  } = useAppUpdate({ enabled: isOpen });

  const handleClose = React.useCallback(() => {
    if (!isDownloading && !isRelaunching) {
      resetDownloadState();
    }
    onClose();
  }, [isDownloading, isRelaunching, resetDownloadState, onClose]);

  const progressPercent =
    downloadProgress.total > 0
      ? (downloadProgress.downloaded / downloadProgress.total) * 100
      : 0;

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="Software Update"
      preventClose={isDownloading || isRelaunching}
    >
      <div className="flex flex-col items-center text-center py-1 space-y-4">
        {/* State 1: Checking */}
        {isChecking && (
          <div className="py-6 flex flex-col items-center gap-2.5">
            <div className="h-11 w-11 rounded-[12px] bg-[#0a84ff]/15 border border-[#0a84ff]/25 flex items-center justify-center text-[#0a84ff] mb-1">
              <Loader2 className="h-5 w-5 animate-mac-spin" />
            </div>
            <h4 className="text-[14px] font-semibold text-white/90">
              Checking for updates…
            </h4>
            <p className="text-[12.5px] text-white/50">
              Connecting to update server…
            </p>
          </div>
        )}

        {/* State 2: Error */}
        {!isChecking && checkError && (
          <div className="py-4 flex flex-col items-center gap-2.5">
            <div className="h-11 w-11 rounded-[12px] bg-[#ff453a]/15 border border-[#ff453a]/25 flex items-center justify-center text-[#ff453a] mb-1">
              <AlertCircle className="h-5 w-5" />
            </div>
            <h4 className="text-[14px] font-semibold text-white/90">
              Update Check Failed
            </h4>
            <p className="text-[12.5px] text-white/55 max-w-sm leading-relaxed">
              {checkError}
            </p>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => recheck()}
              className="mt-2"
            >
              Try Again
            </Button>
          </div>
        )}

        {/* State 3: Up to date */}
        {!isChecking && !checkError && updateInfo && !updateInfo.available && (
          <div className="py-4 flex flex-col items-center gap-2.5">
            <div className="h-11 w-11 rounded-[12px] bg-[#30d158]/15 border border-[#30d158]/25 flex items-center justify-center text-[#30d158] mb-1">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <h4 className="text-[14px] font-semibold text-white/95">
              You’re Up to Date
            </h4>
            <p className="text-[12.5px] text-white/55 max-w-xs leading-relaxed">
              Sikat Cleaner{" "}
              <span className="text-white/90 font-medium tabular-nums">
                v{updateInfo.currentVersion}
              </span>{" "}
              is the latest version available.
            </p>
            <Button
              variant="secondary"
              size="md"
              onClick={onClose}
              className="mt-2 px-6"
            >
              OK
            </Button>
          </div>
        )}

        {/* State 4: Update Available */}
        {!isChecking && !checkError && updateInfo && updateInfo.available && (
          <div className="w-full flex flex-col items-center gap-3.5 text-left">
            <div className="h-11 w-11 rounded-[12px] bg-[#0a84ff]/15 border border-[#0a84ff]/25 flex items-center justify-center text-[#0a84ff]">
              <ArrowUpCircle className="h-5 w-5" />
            </div>

            <div className="text-center w-full">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#30d158]">
                Update Available
              </span>
              <h4 className="text-[15px] font-semibold text-white/95 mt-0.5">
                Sikat Cleaner v{updateInfo.version}
              </h4>
              <p className="text-[12px] text-white/45 tabular-nums">
                Installed version: v{updateInfo.currentVersion}
              </p>
            </div>

            {/* Release notes */}
            <div className="w-full p-3.5 rounded-[9px] border border-white/[0.08] bg-black/25 space-y-1">
              <span className="text-white/50 text-[11px] font-semibold uppercase tracking-wide block">
                Release Notes
              </span>
              <p className="text-white/80 text-[12.5px] leading-relaxed">
                {updateInfo.body}
              </p>
            </div>

            {/* Download progress */}
            {isDownloading && (
              <div className="w-full space-y-1.5 pt-1">
                <div className="flex items-center justify-between text-[12px] tabular-nums">
                  <span className="text-white/55">Downloading update…</span>
                  <span className="text-white/85 font-medium">
                    {formatBytes(downloadProgress.downloaded)} /{" "}
                    {formatBytes(downloadProgress.total)}
                  </span>
                </div>
                <ProgressBar value={progressPercent} color="cyan" size="sm" />
              </div>
            )}

            {/* Download error */}
            {downloadError && (
              <div className="w-full p-2.5 rounded-[8px] border border-[#ff453a]/25 bg-[#ff453a]/10 text-[#ff8a80] text-[12px] flex items-center gap-2">
                <AlertCircle className="h-4 w-4 flex-shrink-0 text-[#ff453a]" />
                <span>{downloadError}</span>
              </div>
            )}

            {/* Actions */}
            <div className="w-full flex items-center justify-end gap-2 pt-3 border-t border-white/[0.08]">
              <Button
                variant="secondary"
                size="md"
                onClick={onClose}
                disabled={isDownloading || isRelaunching}
              >
                Later
              </Button>

              {isReadyToRestart ? (
                <Button
                  variant="primary"
                  size="md"
                  onClick={() => void relaunch()}
                  isLoading={isRelaunching}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restart &amp; Apply
                </Button>
              ) : (
                <Button
                  variant="primary"
                  size="md"
                  onClick={() => void downloadUpdate().catch(() => {})}
                  isLoading={isDownloading}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Install Update
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
