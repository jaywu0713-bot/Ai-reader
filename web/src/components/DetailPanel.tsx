import { BookOpen, ExternalLink, MessageCircleQuestion, ShieldCheck, Sparkles, X } from "lucide-react";
import { useEffect, useState } from "react";
import { CATEGORY_META } from "../config/categories";
import type { GlossaryEntry, RadarItem } from "../types";
import { CategoryBadge, CredibilityBadge } from "./Badge";
import { GlossaryText } from "./GlossaryText";

interface DetailPanelProps {
  item: RadarItem | null;
  glossary: GlossaryEntry[];
  onClose?: () => void;
}

function ScoreBar({ label, score, barClass }: { label: string; score: number; barClass: string }) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-600 font-medium">{label}</span>
        <span className="font-mono font-semibold text-slate-900">{score}/10</span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-300 ${barClass}`}
          style={{ width: `${Math.min(100, Math.max(0, score * 10))}%` }}
        />
      </div>
    </div>
  );
}

export function DetailPanel({ item, glossary, onClose }: DetailPanelProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [item?.id]);

  if (!item) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-6 text-slate-500 text-sm">
        点击左侧任意一条情报，查看完整的 6 问结构化解析与原始出处。
      </div>
    );
  }

  const meta = CATEGORY_META[item.category];
  const heroImage = !imgFailed && item.image_url ? item.image_url : meta.image;

  return (
    <article
      aria-label="情报详情"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs"
    >
      {/* Hero Cover Image */}
      <div className="relative h-40 w-full bg-slate-100 overflow-hidden">
        <img
          src={heroImage}
          alt={item.title}
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/20 to-transparent" />
        <div className="absolute top-3 left-3 right-3 flex items-center justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            <CategoryBadge category={item.category} />
            <CredibilityBadge tier={item.credibility_tier} />
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭详情"
              className="lg:hidden p-1.5 rounded-full bg-white/90 text-slate-700 hover:bg-white cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-700"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        <div className="absolute bottom-3 left-4 right-4 text-white">
          <p className="text-[11px] font-mono text-slate-200">
            {item.source_id}
            {item.published_at
              ? ` · ${new Date(item.published_at).toLocaleString("zh-CN")}`
              : ""}
          </p>
        </div>
      </div>

      <div className="p-5 space-y-5">
        <h2 className="text-base font-bold text-slate-900 leading-snug">
          <GlossaryText text={item.title} glossary={glossary} />
        </h2>

        {glossary.length > 0 && (
          <p className="text-[11px] text-slate-500 flex items-center gap-1">
            <BookOpen className="w-3.5 h-3.5 text-blue-600 shrink-0" aria-hidden="true" />
            <span>带蓝色虚线下划线的 AI 词汇/公司可直接点击查看通俗解释</span>
          </p>
        )}

        {item.analysis ? (
          <>
            <div className="grid grid-cols-2 gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200/80">
              <ScoreBar
                label="行业重要度"
                score={item.analysis.importance_score}
                barClass="bg-amber-500"
              />
              <ScoreBar
                label="个人相关性"
                score={item.analysis.personal_relevance_score}
                barClass="bg-blue-700"
              />
            </div>

            <dl className="space-y-3 text-sm">
              <div className="p-3 rounded-lg bg-slate-50/70 border border-slate-100">
                <dt className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
                  1. 发生了什么
                </dt>
                <dd className="mt-1 text-slate-700 leading-relaxed">
                  <GlossaryText text={item.analysis.what_happened} glossary={glossary} />
                </dd>
              </div>
              <div className="p-3 rounded-lg bg-slate-50/70 border border-slate-100">
                <dt className="text-xs font-semibold text-slate-800">2. 为什么重要</dt>
                <dd className="mt-1 text-slate-700 leading-relaxed">
                  <GlossaryText text={item.analysis.why_important} glossary={glossary} />
                </dd>
              </div>
              <div className="p-3 rounded-lg bg-slate-50/70 border border-slate-100">
                <dt className="text-xs font-semibold text-slate-800">3. 与我的关系</dt>
                <dd className="mt-1 text-slate-700 leading-relaxed">
                  <GlossaryText text={item.analysis.relevance_to_me} glossary={glossary} />
                </dd>
              </div>
              <div className="p-3 rounded-lg bg-blue-50/50 border border-blue-100">
                <dt className="text-xs font-semibold text-blue-900">4. 行动建议</dt>
                <dd className="mt-1 text-slate-700 leading-relaxed">
                  <GlossaryText text={item.analysis.action_advice} glossary={glossary} />
                </dd>
              </div>
              {item.analysis.subtext_and_context && (
                <div className="p-3 rounded-lg bg-amber-50/60 border border-amber-200/80">
                  <dt className="text-xs font-semibold text-amber-900 flex items-center gap-1.5">
                    <MessageCircleQuestion className="w-3.5 h-3.5 text-amber-700" aria-hidden="true" />
                    语境与动机解读（为什么这么说）
                  </dt>
                  <dd className="mt-1 text-slate-700 leading-relaxed">
                    <GlossaryText text={item.analysis.subtext_and_context} glossary={glossary} />
                  </dd>
                </div>
              )}
            </dl>

            {item.analysis.key_terms && item.analysis.key_terms.length > 0 && (
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80 space-y-2">
                <div className="text-xs font-semibold text-slate-800">本条关键生词速解</div>
                <ul className="space-y-1.5 text-xs text-slate-700">
                  {item.analysis.key_terms.map((kt) => (
                    <li key={kt.term}>
                      <strong className="text-slate-900">{kt.term}</strong>：{kt.explanation}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        ) : (
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/70 space-y-1.5 text-sm">
            <p className="text-xs font-medium text-slate-500">
              尚未经过 AI 解析（原始清洗摘要）
            </p>
            <p className="text-slate-700 leading-relaxed">
              {item.summary ? (
                <GlossaryText text={item.summary} glossary={glossary} />
              ) : (
                "该条目暂无正文摘要，请点击下方原始链接查看详情。"
              )}
            </p>
          </div>
        )}

        <div className="border-t border-slate-100 pt-4 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <ShieldCheck className="w-4 h-4 text-blue-700" aria-hidden="true" />
            <span>5. 信息来自哪里 &amp; 6. 原始链接</span>
          </div>
          <ul className="space-y-1.5">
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
                  className="inline-flex items-center gap-1.5 text-blue-700 hover:text-blue-900 hover:underline break-all focus:outline-none focus:ring-2 focus:ring-blue-700 rounded"
                >
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="font-mono text-slate-600">[{ref.source_id}]</span>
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
