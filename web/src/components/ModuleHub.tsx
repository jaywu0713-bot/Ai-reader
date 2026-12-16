import { useEffect, useRef } from "react";
import { ALL_CATEGORIES, CATEGORY_META } from "../config/categories";
import type { SourceCategory } from "../types";

interface ModuleHubProps {
  activeCategory: SourceCategory | "all";
  onSelect: (category: SourceCategory | "all") => void;
  totalItems: number;
  byCategory: Record<string, number>;
}

export function ModuleHub({
  activeCategory,
  onSelect,
  totalItems,
  byCategory,
}: ModuleHubProps) {
  const selected = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // A digest link can select a category outside the mobile tab strip.
    const button = selected.current;
    const strip = button?.parentElement;
    if (!strip || !button) return;
    const bounds = button.getBoundingClientRect();
    const viewport = strip.getBoundingClientRect();
    if (bounds.left < viewport.left || bounds.right > viewport.right) {
      strip.scrollLeft += bounds.left - viewport.left - (viewport.width - bounds.width) / 2;
    }
  }, [activeCategory]);

  return (
    <nav
      aria-label="信息板块栏目栏"
      className="flex items-center gap-2 overflow-x-auto pb-1.5 border-b border-white/10 no-scrollbar"
    >
      <button
        ref={activeCategory === "all" ? selected : null}
        aria-pressed={activeCategory === "all"}
        type="button"
        onClick={() => onSelect("all")}
        className={`shrink-0 inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium border cursor-pointer transition-colors focus:outline-none focus:ring-2 focus:ring-[#79DFC0] ${
          activeCategory === "all"
            ? "bg-[#79DFC0]/15 text-[#79DFC0] border-[#79DFC0]/60"
            : "bg-transparent text-[#B7BDB8] border-white/10 hover:text-[#F3F1EA] hover:border-white/25"
        }`}
      >
        <span className="w-1.5 h-1.5 rounded-full bg-[#79DFC0]" aria-hidden="true" />
        <span>全部情报</span>
        <span className="font-mono text-[11px] opacity-75">{totalItems}</span>
      </button>

      {ALL_CATEGORIES.map((catId) => {
        const meta = CATEGORY_META[catId];
        const isActive = activeCategory === catId;
        const count = byCategory[catId] ?? 0;

        return (
          <button
            key={catId}
            ref={isActive ? selected : null}
            aria-pressed={isActive}
            type="button"
            onClick={() => onSelect(catId)}
            className={`shrink-0 inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium border cursor-pointer transition-colors focus:outline-none focus:ring-2 focus:ring-[#79DFC0] ${
              isActive
                ? "bg-[#79DFC0]/15 text-[#79DFC0] border-[#79DFC0]/60"
                : "bg-transparent text-[#B7BDB8] border-white/10 hover:text-[#F3F1EA] hover:border-white/25"
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} aria-hidden="true" />
            <span>{meta.label}</span>
            <span className="font-mono text-[11px] opacity-75">{count}</span>
          </button>
        );
      })}
    </nav>
  );
}
