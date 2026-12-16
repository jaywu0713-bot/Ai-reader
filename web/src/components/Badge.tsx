import { CATEGORY_META } from "../config/categories";
import type { CredibilityTier, SourceCategory } from "../types";

const TIER_META: Record<CredibilityTier, { label: string; className: string }> = {
  official: {
    label: "官方公告",
    className: "bg-[var(--key)]/12 text-[var(--key)] border-[var(--key)]/30",
  },
  academic: {
    label: "原始论文",
    className: "bg-indigo-500/15 text-indigo-300 border-indigo-400/30",
  },
  mainstream_media: {
    label: "媒体报道",
    className: "bg-white/5 text-[var(--sub)] border-[var(--line)]",
  },
  community: {
    label: "社区原帖",
    className: "bg-amber-500/15 text-amber-300 border-amber-400/30",
  },
  aggregator: {
    label: "聚合来源",
    className: "bg-white/5 text-[var(--sub)] border-[var(--line)]",
  },
  unverified: {
    label: "待核实",
    className: "bg-rose-500/15 text-rose-300 border-rose-400/30",
  },
};

export function CredibilityBadge({ tier }: { tier: CredibilityTier }) {
  const meta = TIER_META[tier];
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium rounded border ${meta.className}`}
    >
      {meta.label}
    </span>
  );
}

export function CategoryBadge({ category }: { category: SourceCategory }) {
  const meta = CATEGORY_META[category];
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium rounded border ${meta.badgeClass}`}
    >
      {meta.label}
    </span>
  );
}
