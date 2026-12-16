import { ExternalLink, MapPin, Sparkles } from "lucide-react";
import { useState } from "react";
import { CATEGORY_META, getItemHeadline, getItemSummary, renderStarsText } from "../config/categories";
import { isJobResource } from "../data/feed";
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
  const showThumb = !imgFailed && Boolean(item.image_url);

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
      className={`group relative overflow-hidden bg-[#1B201E] border rounded-xl p-3.5 pl-4 cursor-pointer transition-colors focus:outline-none focus:ring-2 focus:ring-[#79DFC0] ${
        isSelected
          ? "border-[#79DFC0] ring-1 ring-[#79DFC0]/40"
          : "border-white/10 hover:border-white/25"
      }`}
    >
      <span
        aria-hidden="true"
        className={`absolute left-0 top-0 bottom-0 w-1 ${meta.stripClass}`}
      />

      <div className="flex gap-3.5 items-start">
        {showThumb && (
          <div className="hidden sm:block w-24 h-20 shrink-0 rounded-lg overflow-hidden bg-[#141716] border border-white/10">
            <img
              src={item.image_url!}
              alt={item.title}
              loading="lazy"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover"
            />
          </div>
        )}

        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {!isRead && (
                <span title="未读" className="w-2 h-2 rounded-full bg-[#79DFC0] shrink-0" />
              )}
              <CategoryBadge category={item.category} />
              <CredibilityBadge tier={item.credibility_tier} />
              {item.analysis?.credibility_stars && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-mono rounded bg-white/5 text-[#79DFC0] border border-white/10">
                  <Sparkles className="w-3 h-3" aria-hidden="true" />
                  {renderStarsText(item.analysis.credibility_stars)}
                </span>
              )}
              {locationHint && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] rounded bg-cyan-500/15 text-cyan-300 border border-cyan-400/30">
                  <MapPin className="w-3 h-3" aria-hidden="true" />
                  {locationHint}
                </span>
              )}
              {isJobResource(item) ? (
                <span className="text-xs text-[#79DFC0]">科研资源</span>
              ) : item.job_match && (
                <span
                  className={`inline-flex items-center px-1.5 py-0.5 text-[11px] font-medium rounded border ${
                    item.job_match.eligible
                      ? "bg-[#79DFC0]/15 text-[#79DFC0] border-[#79DFC0]/30"
                      : "bg-white/5 text-[#B7BDB8] border-white/10"
                  }`}
                >
                  {item.job_match.eligible
                    ? `实习适配 ${item.job_match.match_score}%`
                    : item.job_match.location_fit === "too_far"
                      ? "地点偏远"
                      : "未匹配当前求职条件"}
                </span>
              )}
            </div>

            <a
              href={item.original_url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              aria-label={`打开原始链接：${item.title}`}
              className="p-1 text-[#B7BDB8] hover:text-[#79DFC0] rounded transition-colors shrink-0"
            >
              <ExternalLink className="w-4 h-4" />
            </a>
          </div>

          <h3
            className={`mt-1.5 text-sm font-semibold leading-snug ${
              isRead ? "text-[#B7BDB8]" : "text-[#F3F1EA]"
            }`}
          >
            {getItemHeadline(item)}
          </h3>

          <p className="mt-1 text-xs text-[#B7BDB8] line-clamp-2 leading-relaxed">
            {getItemSummary(item) || "暂无摘要，点击查看详情与原始链接。"}
          </p>

          <div className="mt-2 flex items-center justify-between text-[11px] font-mono text-[#B7BDB8]/80">
            <span>{item.source_id}</span>
            <span>
              {item.published_at
                ? new Date(item.published_at).toLocaleDateString("zh-CN")
                : "发布日期未知"}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
