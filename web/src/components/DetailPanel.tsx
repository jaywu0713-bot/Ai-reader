import { Bot, ExternalLink, GraduationCap, ShieldCheck, Sparkles, X } from "lucide-react";
import { useEffect, useState } from "react";
import {
  CATEGORY_META,
  getActionLinkLabel,
  getItemHeadline,
  getItemSummary,
  getItemTypeTopicEntities,
  getSourceRoleLabel,
  renderStarsText,
} from "../config/categories";
import type { GlossaryEntry, RadarItem } from "../types";
import { CategoryBadge, CredibilityBadge } from "./Badge";
import { GlossaryText } from "./GlossaryText";

interface DetailPanelProps {
  item: RadarItem | null;
  glossary: GlossaryEntry[];
  onClose?: () => void;
  onAskAI?: (item: RadarItem) => void;
}

export function DetailPanel({ item, glossary, onClose, onAskAI }: DetailPanelProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [item?.id]);

  if (!item) {
    return (
      <div className="bg-[#1B201E] border border-white/10 rounded-xl p-6 text-[#B7BDB8] text-sm">
        点击任意情报卡，查看完整摘要、可信度依据、学生关联与全部原始来源。
      </div>
    );
  }

  const meta = CATEGORY_META[item.category];
  const showImage = !imgFailed && Boolean(item.image_url);
  const headline = getItemHeadline(item);
  const shortSummary = getItemSummary(item);
  const typeTopic = getItemTypeTopicEntities(item);
  const stars = item.analysis?.credibility_stars;
  const starsText = renderStarsText(stars);
  const credibilityReason = item.analysis?.credibility_reason?.trim();
  const studentLevel = item.analysis?.student_relevance_level?.trim();
  const studentReason = item.analysis?.student_relevance_reason?.trim();
  const sourceRole = getSourceRoleLabel(item.credibility_tier, item.category);
  const ctaLabel = getActionLinkLabel(item.analysis?.event_type, item.category);

  return (
    <article
      aria-label="情报详情"
      className="bg-[#1B201E] border border-white/10 rounded-xl overflow-hidden text-[#F3F1EA]"
    >
      {showImage && (
        <div className="relative h-44 w-full bg-[#141716] overflow-hidden border-b border-white/10">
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
              className="absolute top-3 right-3 p-1.5 rounded-full bg-[#141716]/85 text-[#F3F1EA] hover:bg-[#141716] cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#79DFC0]"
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
            <CredibilityBadge tier={item.credibility_tier} />
          </div>
          <div className="flex items-center gap-2">
            {onAskAI && (
              <button
                type="button"
                onClick={() => onAskAI(item)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-[#79DFC0]/40 text-[#79DFC0] hover:bg-[#79DFC0]/10 cursor-pointer"
              >
                <Bot className="w-3.5 h-3.5" aria-hidden="true" />
                问 AI
              </button>
            )}
            {!showImage && onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="关闭详情"
                className="p-1.5 rounded-md text-[#B7BDB8] hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        <div>
          <p className="text-xs font-mono text-[#79DFC0]">{typeTopic}</p>
          <h2 className="mt-1 font-serif-editorial text-xl font-bold text-[#F3F1EA] leading-snug">
            <GlossaryText text={headline} glossary={glossary} />
          </h2>
          {headline !== item.title && (
            <p className="mt-1 text-xs text-[#B7BDB8]">{item.title}</p>
          )}
          <p className="mt-1.5 text-xs font-mono text-[#B7BDB8]">
            {item.source_id} · {sourceRole}
            {item.published_at
              ? ` · ${new Date(item.published_at).toLocaleDateString("zh-CN")}`
              : ""}
          </p>
        </div>

        {/* Short summary */}
        {shortSummary && (
          <p className="text-sm text-[#F3F1EA]/90 leading-relaxed border-t border-white/10 pt-3">
            <GlossaryText text={shortSummary} glossary={glossary} />
          </p>
        )}

        {/* Credibility & Student Relevance Evidence */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="p-3 rounded-lg bg-[#141716] border border-white/10 space-y-1">
            <div className="font-semibold text-[#F3F1EA] flex items-center justify-between">
              <span>可信程度</span>
              <span className="font-mono text-[#79DFC0]">{starsText}</span>
            </div>
            <p className="text-[#B7BDB8] leading-relaxed">
              {credibilityReason || "待核实：暂无额外人工或模型证据说明。"}
            </p>
          </div>

          <div className="p-3 rounded-lg bg-[#141716] border border-white/10 space-y-1">
            <div className="font-semibold text-[#F3F1EA] flex items-center justify-between">
              <span className="inline-flex items-center gap-1">
                <GraduationCap className="w-3.5 h-3.5 text-[#79DFC0]" aria-hidden="true" />
                学生关联度
              </span>
              <span className="font-mono text-[#79DFC0]">
                {studentLevel || "待评估"}
              </span>
            </div>
            <p className="text-[#B7BDB8] leading-relaxed">
              {studentReason ||
                item.analysis?.relevance_to_me ||
                "未提供具体学生关联说明，可点击原文核对。"}
            </p>
          </div>
        </div>

        {/* Existing Dynamic / Impact / Advice + Subtext */}
        {item.analysis && (
          <dl className="space-y-2.5 text-xs border-t border-white/10 pt-3">
            <div>
              <dt className="font-semibold text-[#79DFC0] flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                动态
              </dt>
              <dd className="mt-0.5 text-[#F3F1EA]/90 leading-relaxed">
                <GlossaryText text={item.analysis.what_happened} glossary={glossary} />
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-amber-300">影响</dt>
              <dd className="mt-0.5 text-[#F3F1EA]/90 leading-relaxed">
                <GlossaryText text={item.analysis.why_important} glossary={glossary} />
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-sky-300">建议</dt>
              <dd className="mt-0.5 text-[#F3F1EA]/90 leading-relaxed">
                <GlossaryText text={item.analysis.action_advice} glossary={glossary} />
              </dd>
            </div>
            {item.analysis.subtext_and_context && (
              <div className="p-2.5 rounded-lg bg-[#141716] border border-white/10">
                <dt className="font-semibold text-[#F3F1EA]">语境与背景</dt>
                <dd className="mt-0.5 text-[#B7BDB8] leading-relaxed">
                  <GlossaryText text={item.analysis.subtext_and_context} glossary={glossary} />
                </dd>
              </div>
            )}
          </dl>
        )}

        {/* Original Links & Sources */}
        <div className="border-t border-white/10 pt-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F3F1EA]">
              <ShieldCheck className="w-4 h-4 text-[#79DFC0]" aria-hidden="true" />
              原文与全部来源（{meta.label}）
            </span>
            <a
              href={item.original_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md bg-[#79DFC0] text-[#141716] hover:opacity-90 transition-opacity"
            >
              {ctaLabel}
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
          </div>
          <ul className="space-y-1">
            {(item.related_sources.length > 0
              ? item.related_sources
              : [
                  {
                    source_id: item.source_id,
                    url: item.original_url,
                    credibility_tier: item.credibility_tier,
                  },
                ]
            ).map((ref) => (
              <li key={ref.url} className="text-xs">
                <a
                  href={ref.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-[#79DFC0] hover:underline break-all"
                >
                  <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span className="font-mono text-[#B7BDB8]">[{ref.source_id}]</span>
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
