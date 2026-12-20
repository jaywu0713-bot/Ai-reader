import { Bot, ExternalLink, ShieldCheck, X } from "lucide-react";
import { useEffect, useState } from "react";
import {
  CATEGORY_META,
  getActionLinkLabel,
  getItemHeadline,
  getItemSummary,
  getSourceRoleLabel,
  renderStarsText,
} from "../config/categories";
import type { GlossaryEntry, RadarItem } from "../types";
import { CategoryBadge } from "./Badge";
import { webUrl } from "../data/loader";
import { statusLabels, modelFamilies, evidenceLabel } from "../data/feed";
import { GlossaryText } from "./GlossaryText";

interface DetailPanelProps {
  item: RadarItem | null;
  glossary: GlossaryEntry[];
  onClose?: () => void;
  onAskAI?: (item: RadarItem) => void;
}

export function DetailPanel({
  item,
  glossary,
  onClose,
  onAskAI,
}: DetailPanelProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [item?.id]);

  if (!item) {
    return (
      <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-6 text-[var(--sub)] text-sm">
        点击任意情报卡，查看完整摘要、可信度依据、学生关联与全部原始来源。
      </div>
    );
  }

  const meta = CATEGORY_META[item.category];
  const showImage = !imgFailed && Boolean(item.image_url);
  const headline = getItemHeadline(item);
  const shortSummary = getItemSummary(item);
  const { event, analysis } = item;
  const typeTopic = [
    modelFamilies(item).join(" / "),
    event?.topic || analysis?.topic || analysis?.event_type,
  ]
    .filter(Boolean)
    .join(" · ");
  const stars = item.analysis?.credibility_stars;
  const starsText = renderStarsText(stars);
  const rows = [
    ["核心事实", analysis?.what_happened],
    ["实际影响", analysis?.why_important],
    [
      "对你的项目",
      analysis?.relevance_to_me || analysis?.student_relevance_reason,
    ],
    ["对比与限制", analysis?.subtext_and_context],
    ["可选行动", analysis?.action_advice],
  ];
  const seen = new Set([shortSummary, headline, item.title]);
  const details = rows.filter(([, text]) => {
    if (!text?.trim() || seen.has(text.trim())) return false;
    seen.add(text.trim());
    return true;
  });
  const sources = [
    ...new Map(
      [
        {
          url: item.original_url,
          source_id: item.source_id,
          credibility_tier: item.credibility_tier,
        },
        ...(item.related_sources ?? []),
      ]
        .filter((s) => webUrl(s.url))
        .map((s) => [s.url, s]),
    ).values(),
  ];
  const ctaLabel = getActionLinkLabel(item);

  return (
    <article
      aria-label="情报详情"
      className="bg-[var(--panel)] border border-[var(--line)] rounded-xl overflow-hidden text-[var(--ink)]"
    >
      {showImage && (
        <div className="relative h-44 w-full bg-[var(--bg)] overflow-hidden border-b border-[var(--line)]">
          <img
            src={item.image_url!}
            alt={headline}
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭详情"
              className="absolute top-3 right-3 p-1.5 rounded-full bg-[var(--bg)]/85 text-[var(--ink)] hover:bg-[var(--bg)] cursor-pointer focus:outline-none focus:ring-2 focus:ring-[var(--key)]"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      <div className="p-5 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <CategoryBadge category={item.category} />
            <span className="text-xs text-[var(--key)]">
              {[evidenceLabel(item), event && statusLabels[event.status]]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {onAskAI && (
              <button
                type="button"
                onClick={() => onAskAI(item)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-[var(--key)]/40 text-[var(--key)] hover:bg-[var(--key)]/10 cursor-pointer"
              >
                <Bot className="w-3.5 h-3.5" aria-hidden="true" />问 AI
              </button>
            )}
            {!showImage && onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="关闭详情"
                className="p-1.5 rounded-md text-[var(--sub)] hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        <div>
          <p className="text-xs font-mono text-[var(--key)]">{typeTopic}</p>
          <h2 className="mt-1 font-serif-editorial text-xl font-bold text-[var(--ink)] leading-snug">
            <GlossaryText text={headline} glossary={glossary} />
          </h2>
          {headline !== item.title && (
            <p className="mt-1 text-xs text-[var(--sub)]">{item.title}</p>
          )}
          <p className="mt-1.5 text-xs font-mono text-[var(--sub)]">
            {item.source_id}
            {item.published_at
              ? " · 发布于 " + item.published_at.slice(0, 10)
              : " · 发布日期未知"}
          </p>
        </div>

        {shortSummary && shortSummary !== headline && (
          <div className="text-sm leading-relaxed border-t border-[var(--line)] pt-3">
            <h3 className="text-xs text-[var(--key)]">
              {event?.delta ? "新增信息" : analysis ? "AI 摘要" : "资料摘录"}
            </h3>
            <GlossaryText text={shortSummary} glossary={glossary} />
          </div>
        )}
        {event?.previous_title && (
          <div className="text-xs leading-relaxed rounded-lg bg-[var(--bg)] p-3">
            <span className="text-[var(--sub)]">
              前次记录 {event.previous_date?.slice(0, 10)} ·{" "}
            </span>
            {webUrl(event.previous_url) ? (
              <a
                href={event.previous_url}
                target="_blank"
                rel="noreferrer"
                className="underline"
              >
                {event.previous_title}
              </a>
            ) : (
              event.previous_title
            )}
          </div>
        )}
        {analysis?.credibility_reason && (
          <p className="text-xs text-[var(--sub)]">
            AI 可信度判断 {starsText} · {analysis.credibility_reason}
          </p>
        )}
        {details.length > 0 && (
          <div className="space-y-3 border-t border-[var(--line)] pt-3">
            <h3 className="text-sm font-semibold">AI 解读</h3>
            <dl className="space-y-2.5 text-sm">
              {details.map(([label, text]) => (
                <div key={label}>
                  <dt className="font-semibold text-[var(--key)]">{label}</dt>
                  <dd className="mt-0.5 text-[var(--ink)]/90 leading-relaxed">
                    <GlossaryText text={text!} glossary={glossary} />
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        )}
        {item.summary && !seen.has(item.summary.trim()) && (
          <details className="text-sm text-[var(--sub)]">
            <summary>核对采集摘录</summary>
            <p>{item.summary}</p>
          </details>
        )}

        {/* Original Links & Sources */}
        <div className="border-t border-[var(--line)] pt-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink)]">
              <ShieldCheck
                className="w-4 h-4 text-[var(--key)]"
                aria-hidden="true"
              />
              原文与全部来源（{meta.label}）
            </span>
            <a
              href={item.original_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md bg-[var(--key)] text-[var(--button)] hover:opacity-90 transition-opacity"
            >
              {ctaLabel}
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
          </div>
          <ul className="space-y-1">
            {sources.map((ref) => (
              <li key={ref.url} className="text-xs">
                <a
                  href={ref.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-[var(--key)] hover:underline break-all"
                >
                  <ExternalLink
                    className="w-3 h-3 shrink-0"
                    aria-hidden="true"
                  />
                  <span className="font-mono text-[var(--sub)]">
                    [{getSourceRoleLabel(ref.credibility_tier, item.category)} ·{" "}
                    {ref.source_id}]
                  </span>
                  <span>{ref.url}</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </article>
  );
}
