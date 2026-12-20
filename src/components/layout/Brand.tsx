import { cn } from "@/lib/utils";

export function Brand({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5 font-display text-xl font-extrabold tracking-tight", className)}>
      <span aria-hidden="true" className="sunset h-8 w-8 rounded-[10px]" />
      Escapade
    </span>
  );
}
