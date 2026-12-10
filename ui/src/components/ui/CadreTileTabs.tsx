import { cn } from "@/lib/cn";

export interface CadreTileItem<T extends string> {
  id: T;
  label: string;
  title?: string;
  iconSrc: string;
  badge?: number | string;
}

export interface CadreTileTabsProps<T extends string> {
  items: CadreTileItem<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}

export function CadreTileTabs<T extends string>({
  items,
  value,
  onChange,
  className,
}: CadreTileTabsProps<T>) {
  return (
    <div className={cn("flex items-center gap-1.5 sm:gap-2 shrink-0", className)} role="tablist">
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            title={item.title ?? item.label}
            onClick={() => onChange(item.id)}
            className={cn(
              "flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5",
              "bg-transparent border-0 shadow-none cursor-pointer select-none transition-transform hover:scale-105 duration-150",
              active ? "opacity-100" : "opacity-80 hover:opacity-100",
            )}
          >
            <div className="w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 relative">
              <img
                src={item.iconSrc}
                alt={item.label}
                className="w-10 h-10 sm:w-11 sm:h-11 object-contain pointer-events-none"
              />
              {item.badge !== undefined && item.badge !== 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-[16px] px-1 rounded-full bg-emerald-600 text-white text-[9px] font-mono font-bold flex items-center justify-center shadow-xs">
                  {item.badge}
                </span>
              )}
            </div>
            <span
              className={cn(
                "text-[10px] font-mono tracking-tight text-center whitespace-nowrap leading-none",
                active ? "text-red-600 font-bold" : "text-[var(--text-muted)] font-medium",
              )}
            >
              {item.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
