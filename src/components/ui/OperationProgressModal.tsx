import React from "react";
import { Loader2 } from "lucide-react";
import { ProgressBar } from "./ProgressBar";

export interface OperationProgressModalProps {
  isOpen: boolean;
  title: string;
  stage: string;
  progress?: number;
  indeterminate?: boolean;
  subdetail?: string;
}

export const OperationProgressModal: React.FC<OperationProgressModalProps> = ({
  isOpen,
  title,
  stage,
  progress = 0,
  indeterminate = true,
  subdetail,
}) => {
  const dialogRef = React.useRef<HTMLDialogElement>(null);
  const titleId = React.useId();

  React.useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  const handleCancel = (e: React.SyntheticEvent<HTMLDialogElement>) => {
    // Prevent dismissing while a destructive operation is actively running
    e.preventDefault();
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={handleCancel}
      {...({ closedby: "none" } as Record<string, string>)}
      className="m-auto p-0 bg-transparent border-0 max-w-[calc(100vw-2rem)] overflow-visible text-inherit"
    >
      {isOpen && (
        <div className="animate-dialog-pop w-[380px] max-w-full rounded-[14px] border border-sky-200/[0.14] bg-[#131b2c] p-6 shadow-[0_24px_64px_rgba(2,6,18,0.75),inset_0_1px_0_rgba(219,234,254,0.1)] flex flex-col items-center text-center">
          <div className="h-11 w-11 rounded-[12px] bg-[#0a84ff]/15 border border-[#0a84ff]/25 flex items-center justify-center text-[#0a84ff] mb-3.5">
            <Loader2 className="h-5 w-5 animate-mac-spin" />
          </div>

          <h1
            id={titleId}
            className="text-[14px] font-semibold text-white/95 tracking-[-0.01em] mb-1"
          >
            {title}
          </h1>

          <p className="text-[12.5px] text-white/55 mb-4 leading-snug">
            {stage}
          </p>

          <div className="w-full space-y-2 mb-1">
            <ProgressBar
              value={progress}
              indeterminate={indeterminate}
              color="cyan"
              size="sm"
            />
            <div className="flex items-center justify-between text-[11px] text-white/40 tabular-nums">
              <span>Operation in progress</span>
              {!indeterminate && (
                <span className="text-white/75 font-medium">
                  {Math.round(progress)}%
                </span>
              )}
            </div>
          </div>

          {subdetail && (
            <p className="text-[11.5px] text-white/45 mt-2 truncate max-w-full font-mono">
              {subdetail}
            </p>
          )}
        </div>
      )}
    </dialog>
  );
};
