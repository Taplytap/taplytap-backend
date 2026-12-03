import * as React from "react";
import { cn } from "@/lib/utils";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        "min-h-12 rounded-xl border border-line bg-white px-4 py-3 text-base font-normal text-ink shadow-[0_1px_2px_rgba(11,18,32,0.04)] outline-none transition-[border-color,box-shadow] duration-200 ease-suave placeholder:text-slateText/50 hover:border-slate-300 focus:border-brand focus:ring-4 focus:ring-brand/15",
        className
      )}
      {...props}
    />
  )
);

Input.displayName = "Input";
