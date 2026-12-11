import { ExternalLink, MapPin, Sparkles } from "lucide-react";
import { useState } from "react";
import { CATEGORY_META } from "../config/categories";
import type { RadarItem } from "../types";
import { CategoryBadge, CredibilityBadge } from "./Badge";

interface FeedCardProps {
  item: RadarItem;
  isSelected: boolean;
  isRead: boolean;
  onSelect: () => void;
}

export function FeedCard({ item, isSelected, isRead, onSelect }: FeedCardProps) {
  const meta = CATEGORY_META[item.category];
  const [imgFailed, setImgFailed] = useState(false);
  const displayImg = !imgFailed && item.image_url ? item.image_url : meta.image;

  const locationHint =
    item.category === "jobs" && item.summary.startsWith("Location:")
      ? item.summary.replace("Location:", "").trim()
      : null;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
      className={`group relative overflow-hidden bg-white border rounded-xl p-3.5 pl-4 cursor-pointer transition-all duration-200 hover:-translate-y-0.5 hover:shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-700 ${
        isSelected
          ? "border-blue-700 ring-2 ring-blue-700/15 shadow-xs"
          : "border-slate-200 hover:border-slate-300"
      }`}
    >
      {/* Left category color bar */}
      <span
        aria-hidden="true"
        className={`absolute left-0 top-0 bottom-0 w-1 ${meta.stripClass}`}
      />

      <div className="flex gap-3.5 items-start">
        {/* Thumbnail */}
        <div className="hidden sm:block w-24 h-20 shrink-0 rounded-lg overflow-hidden bg-slate-100 border border-slate-200/80">
          <img
            src={displayImg}
            alt={item.title}
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
          />
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {!isRead && (
                <span
                  title="未读"
                  className="w-2 h-2 rounded-full bg-blue-600 shrink-0"
                />
              )}
              <CategoryBadge category={item.category} />
              <CredibilityBadge tier={item.credibility_tier} />
              {item.analysis && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-mono font-semibold rounded bg-amber-50 text-amber-800 border border-amber-200">
                  <Sparkles className="w-3 h-3" aria-hidden="true" />
                  {item.analysis.importance_score}/10
                </span>
              )}
              {locationHint && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] rounded bg-cyan-50 text-cyan-800 border border-cyan-200">
                  <MapPin className="w-3 h-3" aria-hidden="true" />
                  {locationHint}
                </span>
              )}
              {item.job_match && (
                <span
                  className={`inline-flex items-center px-1.5 py-0.5 text-[11px] font-medium rounded border ${
                    item.job_match.eligible
                      ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                      : "bg-slate-100 text-slate-600 border-slate-200"
                  }`}
                >
                  {item.job_match.eligible
                    ? `实习/新手适配 ${item.job_match.match_score}%`
                    : item.job_match.location_fit === "too_far"
                      ? "地点偏远"
                      : "非实习/高门槛"}
                </span>
              )}
            </div>

            <a
              href={item.original_url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              aria-label={`打开原始链接：${item.title}`}
              className="p-1 text-slate-400 hover:text-blue-700 rounded transition-colors focus:outline-none focus:ring-2 focus:ring-blue-700 shrink-0"
            >
              <ExternalLink className="w-4 h-4" />
            </a>
          </div>

          <h3
            className={`mt-1.5 text-sm font-semibold leading-snug ${
              isRead ? "text-slate-600" : "text-slate-900"
            }`}
          >
            {item.title}
          </h3>

          <p className="mt-1 text-xs text-slate-600 line-clamp-2 leading-relaxed">
            {item.analysis?.what_happened ??
              (item.summary || "暂无摘要，点击查看详情与原始链接。")}
          </p>

          <div className="mt-2 flex items-center justify-between text-[11px] font-mono text-slate-500">
            <span>{item.source_id}</span>
            <span>
              {item.published_at
                ? new Date(item.published_at).toLocaleDateString("zh-CN")
                : "最近采集"}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
