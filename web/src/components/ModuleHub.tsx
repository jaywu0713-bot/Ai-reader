import { Layers } from "lucide-react";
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
  return (
    <section aria-label="信息板块导航" className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
      {/* All Items Card */}
      <button
        type="button"
        onClick={() => onSelect("all")}
        className={`group relative overflow-hidden rounded-xl border p-3 text-left cursor-pointer transition-all duration-200 hover:-translate-y-0.5 hover:shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-700 ${
          activeCategory === "all"
            ? "border-slate-900 bg-slate-900 text-white shadow-sm"
            : "border-slate-200 bg-white text-slate-900 hover:border-slate-300"
        }`}
      >
        <div className="flex items-center justify-between">
          <span
            className={`w-7 h-7 rounded-lg flex items-center justify-center ${
              activeCategory === "all"
                ? "bg-white/15 text-white"
                : "bg-slate-100 text-slate-700"
            }`}
          >
            <Layers className="w-4 h-4" aria-hidden="true" />
          </span>
          <span
            className={`font-mono text-xs font-semibold ${
              activeCategory === "all" ? "text-slate-200" : "text-slate-500"
            }`}
          >
            {totalItems}
          </span>
        </div>
        <div className="mt-2.5">
          <div className="text-xs font-semibold">全部情报</div>
          <div
            className={`mt-0.5 text-[11px] truncate ${
              activeCategory === "all" ? "text-slate-300" : "text-slate-500"
            }`}
          >
            全领域综合视图
          </div>
        </div>
      </button>

      {/* 7 Distinct Module Cards */}
      {ALL_CATEGORIES.map((catId) => {
        const meta = CATEGORY_META[catId];
        const Icon = meta.icon;
        const isActive = activeCategory === catId;
        const count = byCategory[catId] ?? 0;

        return (
          <button
            key={catId}
            type="button"
            onClick={() => onSelect(catId)}
            className={`group relative overflow-hidden rounded-xl border p-3 text-left cursor-pointer transition-all duration-200 hover:-translate-y-0.5 hover:shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-700 ${
              isActive
                ? meta.activeCardClass
                : "border-slate-200 bg-white hover:border-slate-300"
            }`}
          >
            {/* Subtle decorative corner thumbnail */}
            <img
              src={meta.image}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute -right-3 -bottom-3 w-14 h-14 object-cover rounded-full opacity-20 group-hover:opacity-35 transition-opacity duration-200"
            />
            <div className="relative z-10 flex items-center justify-between">
              <span className={`w-7 h-7 rounded-lg flex items-center justify-center ${meta.iconBgClass}`}>
                <Icon className="w-4 h-4" aria-hidden="true" />
              </span>
              <span className="font-mono text-xs font-semibold text-slate-600">
                {count}
              </span>
            </div>
            <div className="relative z-10 mt-2.5">
              <div className="text-xs font-semibold text-slate-900">{meta.label}</div>
              <div className="mt-0.5 text-[11px] text-slate-500 truncate">
                {meta.subtitle}
              </div>
            </div>
          </button>
        );
      })}
    </section>
  );
}
