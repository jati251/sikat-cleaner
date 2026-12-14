import React from "react";
import { X } from "lucide-react";
import { cn } from "@/utils/cn";

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  className?: string;
  preventClose?: boolean;
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  children,
  className,
  preventClose = false,
}) => {
  const dialogRef = React.useRef<HTMLDialogElement>(null);
  const titleId = React.useId();
  const pressedOutsideRef = React.useRef(false);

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

  const isOutsideDialog = (e: React.PointerEvent<HTMLDialogElement>) => {
    const dialog = dialogRef.current;
    if (!dialog) return false;
    const rect = dialog.getBoundingClientRect();
    return (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    );
  };

  const handleCancel = (e: React.SyntheticEvent<HTMLDialogElement>) => {
    if (preventClose) {
      e.preventDefault();
    }
    // Note: when not prevented, native <dialog> immediately fires `onClose` next,
    // which invokes `onClose()` once without double-firing.
  };

  const handleClose = () => {
    const dialog = dialogRef.current;
    if (dialog) {
      dialog.returnValue = "";
    }
    if (!preventClose && isOpen) {
      onClose();
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDialogElement>) => {
    if (preventClose) {
      pressedOutsideRef.current = false;
      return;
    }
    // Fallback for WebKit/Safari where <dialog closedby="any"> is not yet supported
    if (!("closedBy" in HTMLDialogElement.prototype)) {
      pressedOutsideRef.current = isOutsideDialog(e);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDialogElement>) => {
    if (preventClose) return;
    if (
      !("closedBy" in HTMLDialogElement.prototype) &&
      pressedOutsideRef.current &&
      isOutsideDialog(e)
    ) {
      pressedOutsideRef.current = false;
      dialogRef.current?.close();
    }
  };

  const closedByAttr = preventClose ? "none" : "any";

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ closedby: closedByAttr } as Record<string, string>)}
      onCancel={handleCancel}
      onClose={handleClose}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      className={cn(
        "m-auto w-[calc(100%-2rem)] max-w-[460px] rounded-[14px] border border-sky-200/[0.14] bg-[#131b2c] p-5 text-slate-100 shadow-[0_24px_64px_rgba(2,6,18,0.75),inset_0_1px_0_rgba(219,234,254,0.1)]",
        className
      )}
    >
      {isOpen && (
        <>
          <div className="flex items-center justify-between pb-3.5 border-b border-white/[0.08]">
            <h2
              id={titleId}
              className="text-[14px] font-semibold text-white/95 tracking-[-0.01em] truncate pr-3"
            >
              {title}
            </h2>
            {!preventClose && (
              <button
                type="button"
                aria-label="Close dialog"
                onClick={onClose}
                className="h-6 w-6 rounded-full bg-white/[0.07] text-white/60 hover:bg-white/[0.14] hover:text-white flex items-center justify-center transition-colors cursor-pointer flex-shrink-0"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <div className="mt-4">{children}</div>
        </>
      )}
    </dialog>
  );
};
