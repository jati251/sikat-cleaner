import React from "react";
import { Button } from "@/components/ui/Button";
import { openFullDiskAccessSettings } from "@/services/tauri";
import { usePlatform } from "@/context/PlatformContext";
import { ShieldAlert, ExternalLink, RefreshCw } from "lucide-react";

export interface SpaceLensPermissionDeniedProps {
  currentPath?: string;
  onRescan: () => void;
  onGoHome: () => void;
}

export const SpaceLensPermissionDenied: React.FC<
  SpaceLensPermissionDeniedProps
> = ({ currentPath, onRescan, onGoHome }) => {
  const { platform } = usePlatform();
  const hasFda = platform.capabilities.full_disk_access;

  return (
    <div className="h-full w-full mac-card p-6 flex flex-col items-center justify-center text-center relative select-none">
      <div className="h-12 w-12 rounded-[14px] bg-[#ff453a]/15 border border-[#ff453a]/25 text-[#ff453a] flex items-center justify-center mb-3.5">
        <ShieldAlert className="h-6 w-6" />
      </div>

      <h3 className="text-[15px] font-semibold text-white/95 tracking-[-0.01em] mb-1.5">
        {hasFda ? "Full Disk Access Required" : "Protected System Folder"}
      </h3>
      <p className="text-[12.5px] text-white/55 max-w-md mb-4 leading-relaxed">
        {hasFda ? (
          <>
            macOS Privacy &amp; Security limits access to{" "}
            <span className="font-mono text-[11.5px] text-white/85 bg-white/[0.06] px-1.5 py-0.5 rounded-[5px] border border-white/[0.08]">
              {currentPath || "this folder"}
            </span>
            . Grant Full Disk Access in System Settings to inspect protected
            directories.
          </>
        ) : (
          <>
            {platform.os_label} security permissions restrict reading{" "}
            <span className="font-mono text-[11.5px] text-white/85 bg-white/[0.06] px-1.5 py-0.5 rounded-[5px] border border-white/[0.08]">
              {currentPath || "this folder"}
            </span>
            . System-owned directories (such as System Volume Information or
            WindowsApps) require elevated administrator access.
          </>
        )}
      </p>

      {hasFda && (
        <div className="w-full max-w-md rounded-[9px] bg-black/25 border border-white/[0.08] p-3.5 mb-5 text-left space-y-2 text-[12.5px] text-white/75">
          <div className="flex items-start gap-2.5">
            <span className="h-5 w-5 rounded-full bg-[#0a84ff]/20 text-[#64b5ff] text-[11px] font-semibold flex items-center justify-center flex-shrink-0">
              1
            </span>
            <span>
              Click <strong className="text-white">Open System Settings</strong>{" "}
              below.
            </span>
          </div>
          <div className="flex items-start gap-2.5">
            <span className="h-5 w-5 rounded-full bg-[#0a84ff]/20 text-[#64b5ff] text-[11px] font-semibold flex items-center justify-center flex-shrink-0">
              2
            </span>
            <span>
              Enable the toggle for{" "}
              <strong className="text-white">Sikat Cleaner</strong>.
            </span>
          </div>
          <div className="flex items-start gap-2.5">
            <span className="h-5 w-5 rounded-full bg-[#0a84ff]/20 text-[#64b5ff] text-[11px] font-semibold flex items-center justify-center flex-shrink-0">
              3
            </span>
            <span>
              Return here and click{" "}
              <strong className="text-white">Rescan Folder</strong>.
            </span>
          </div>
        </div>
      )}

      <div className="flex items-center gap-2 flex-wrap justify-center">
        {hasFda && (
          <Button
            variant="primary"
            size="sm"
            onClick={openFullDiskAccessSettings}
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Open System Settings
          </Button>
        )}
        <Button variant="secondary" size="sm" onClick={onRescan}>
          <RefreshCw className="h-3.5 w-3.5" />
          Rescan Folder
        </Button>
        <Button variant="ghost" size="sm" onClick={onGoHome}>
          Go to Home
        </Button>
      </div>
    </div>
  );
};
