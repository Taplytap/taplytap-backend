import * as React from "react";
import { cn } from "@/lib/utils";

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "default" | "outline" | "ghost" | "secondary";
  size?: "default" | "sm" | "lg";
};

const variants = {
  default:
    "bg-brand text-white shadow-brand hover:bg-brandHover",
  outline:
    "border border-line bg-white text-ink shadow-[0_1px_2px_rgba(11,18,32,0.04)] hover:border-brandBorder hover:bg-brandSoft",
  ghost:
    "bg-transparent text-brand hover:bg-brandSoft hover:text-brandHover",
  secondary:
    "border border-brandBorder bg-brandSoft text-brand hover:bg-white"
};

const sizes = {
  default: "min-h-11 px-4 py-2.5 text-sm",
  sm: "min-h-9 px-3 py-2 text-sm",
  lg: "min-h-12 px-5 py-3 text-base"
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "default", size = "default", ...props }, ref) => (
    <button
      ref={ref}
      className={cn(
        "inline-flex select-none items-center justify-center gap-2 rounded-xl font-semibold transition-[background-color,border-color,color,box-shadow,transform,opacity] duration-200 ease-suave active:scale-[0.97] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand/20 disabled:cursor-not-allowed disabled:opacity-60 disabled:active:scale-100",
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    />
  )
);

Button.displayName = "Button";
