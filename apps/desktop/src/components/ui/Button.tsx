import type { ButtonHTMLAttributes, ReactNode } from "react";

type Variant = "primary" | "secondary" | "danger" | "ghost";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: "sm" | "md";
  children: ReactNode;
}

const VARIANT_CLASSES: Record<Variant, string> = {
  primary:
    "bg-[var(--navy-primary)] text-[#171717] hover:bg-[var(--navy-hover)] border-transparent shadow-xs",
  secondary:
    "bg-[var(--bg-subtle)] text-[var(--text-main)] border-[var(--border-soft)] hover:bg-[var(--bg-raised)]",
  danger:
    "bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100",
  ghost:
    "bg-transparent text-[var(--text-muted)] border-transparent hover:bg-[var(--bg-raised)] hover:text-[var(--text-main)]",
};

const SIZE_CLASSES: Record<"sm" | "md", string> = {
  sm: "px-3 py-2 text-xs rounded-lg",
  md: "px-4 py-2.5 text-sm rounded-xl",
};

export function Button({
  variant = "secondary",
  size = "md",
  className = "",
  type = "button",
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex cursor-pointer items-center justify-center gap-1.5 border font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
