import { CATEGORY_META } from "../config/categories";
import type { CredibilityTier, SourceCategory } from "../types";

const TIER_META: Record<CredibilityTier, { label: string; className: string }> = {
  official: {
    label: "官方公告",
    className: "bg-blue-50 text-blue-800 border-blue-200",
  },
  academic: {
    label: "学术研究",
    className: "bg-indigo-50 text-indigo-800 border-indigo-200",
  },
  mainstream_media: {
    label: "媒体报道",
    className: "bg-slate-100 text-slate-700 border-slate-300",
  },
  community: {
    label: "社区观点",
    className: "bg-amber-50 text-amber-800 border-amber-200",
  },
  aggregator: {
    label: "聚合来源",
    className: "bg-zinc-100 text-zinc-700 border-zinc-300",
  },
  unverified: {
    label: "未证实",
    className: "bg-rose-50 text-rose-800 border-rose-200",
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
