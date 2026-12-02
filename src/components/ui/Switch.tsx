import React from "react";

interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  ariaLabel: string;
}

type NativeSwitchInputProps = React.InputHTMLAttributes<HTMLInputElement> & {
  switch?: "";
};

const supportsNativeSwitch =
  typeof window !== "undefined" &&
  typeof HTMLInputElement !== "undefined" &&
  "switch" in HTMLInputElement.prototype;

export const Switch: React.FC<SwitchProps> = ({
  checked,
  onChange,
  disabled = false,
  ariaLabel,
}) => {
  if (supportsNativeSwitch) {
    const inputProps: NativeSwitchInputProps = {
      type: "checkbox",
      switch: "",
      checked,
      disabled,
      "aria-label": ariaLabel,
      onChange: (e) => onChange(e.target.checked),
      className: "h-5 w-9 cursor-pointer",
    };
    return <input {...inputProps} />;
  }

  // Accessible fallback for runtimes without native <input type="checkbox" switch>
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-[20px] w-[36px] items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
        checked
          ? "bg-[#30d158]"
          : "bg-white/[0.16] hover:bg-white/[0.22]"
      }`}
    >
      <span
        className={`inline-block h-[16px] w-[16px] transform rounded-full bg-white shadow-sm transition-transform ${
          checked ? "translate-x-[18px]" : "translate-x-[2px]"
        }`}
      />
    </button>
  );
};
