import { Bot, ExternalLink, GraduationCap, Lightbulb, Sparkles } from "lucide-react";
import { useState } from "react";
import { CATEGORY_META } from "../config/categories";
import type { GlossaryEntry, ModuleDigest } from "../types";
import { GlossaryText } from "./GlossaryText";

interface ModuleDigestCardProps {
  digest: ModuleDigest;
  glossary: GlossaryEntry[];
  onSelectCategory?: () => void;
  onAskAI?: (digest: ModuleDigest) => void;
}

function CitationThumb({
  url,
  fallback,
  alt,
}: {
  url?: string | null;
  fallback: string;
  alt: string;
}) {
  const [failed, setFailed] = useState(false);
  const src = !failed && url ? url : fallback;
  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(true)}
      className="w-12 h-9 rounded object-cover border border-slate-200 shrink-0 bg-slate-100"
    />
  );
}

export function ModuleDigestCard({
  digest,
  glossary,
  onSelectCategory,
  onAskAI,
}: ModuleDigestCardProps) {
  const meta = CATEGORY_META[digest.category];
  const Icon = meta.icon;
  const [heroFailed, setHeroFailed] = useState(false);

  const primaryImage = digest.citations.find((c) => c.image_url)?.image_url;
  const heroSrc = !heroFailed && primaryImage ? primaryImage : meta.image;

  const hasStructured = Boolean(
    digest.dynamic_summary || digest.impact_summary || digest.action_advice
  );

  return (
    <article className="relative overflow-hidden bg-white border border-slate-200 rounded-xl shadow-xs flex flex-col">
      {/* 16:9 Hero Image (Real og:image / Webpage Screenshot / Category Fallback) */}
      <div className="relative h-44 w-full bg-slate-100 overflow-hidden">
        <img
          src={heroSrc}
          alt={digest.headline}
          loading="lazy"
          onError={() => setHeroFailed(true)}
          className="w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/25 to-transparent" />
        <span
          aria-hidden="true"
          className={`absolute top-0 left-0 right-0 h-1 ${meta.stripClass}`}
        />

        <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between gap-2 text-white">
          <div className="flex items-center gap-2">
            <span className={`w-7 h-7 rounded-lg flex items-center justify-center ${meta.iconBgClass}`}>
              <Icon className="w-4 h-4" aria-hidden="true" />
            </span>
            <div>
              <button
                type="button"
                onClick={onSelectCategory}
                className="text-sm font-bold text-white hover:underline cursor-pointer focus:outline-none"
              >
                {meta.label}
              </button>
              <p className="text-[11px] font-mono text-slate-200">
                {digest.digest_date} · {meta.subtitle}
              </p>
            </div>
          </div>

          {onAskAI && (
            <button
              type="button"
              onClick={() => onAskAI(digest)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md bg-white/90 text-slate-900 hover:bg-white cursor-pointer shadow-xs transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <Bot className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
              问 AI
            </button>
          )}
        </div>
      </div>

      {/* Scannable 3-Second Summary + Deep Analysis */}
      <div className="p-5 space-y-3.5 flex-1">
        <h3 className="text-base font-bold text-slate-900 leading-snug flex items-start gap-2">
          <Sparkles className="w-4 h-4 text-amber-500 shrink-0 mt-1" aria-hidden="true" />
          <span>
            <GlossaryText text={digest.headline} glossary={glossary} />
          </span>
        </h3>

        {hasStructured ? (
          <ul className="space-y-2 text-sm text-slate-700">
            {digest.dynamic_summary && (
              <li className="flex items-start gap-2">
                <span className="shrink-0 px-1.5 py-0.5 text-[11px] font-semibold rounded bg-blue-50 text-blue-800 border border-blue-200">
                  动态
                </span>
                <span className="leading-snug">
                  <GlossaryText text={digest.dynamic_summary} glossary={glossary} />
                </span>
              </li>
            )}
            {digest.impact_summary && (
              <li className="flex items-start gap-2">
                <span className="shrink-0 px-1.5 py-0.5 text-[11px] font-semibold rounded bg-amber-50 text-amber-800 border border-amber-200">
                  影响
                </span>
                <span className="leading-snug">
                  <GlossaryText text={digest.impact_summary} glossary={glossary} />
                </span>
              </li>
            )}
            {digest.action_advice && (
              <li className="flex items-start gap-2">
                <span className="shrink-0 px-1.5 py-0.5 text-[11px] font-semibold rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                  建议
                </span>
                <span className="leading-snug">
                  <GlossaryText text={digest.action_advice} glossary={glossary} />
                </span>
              </li>
            )}
            {digest.student_relevance && (
              <li className="flex items-start gap-2">
                <span className="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-semibold rounded bg-indigo-50 text-indigo-800 border border-indigo-200">
                  <GraduationCap className="w-3 h-3" aria-hidden="true" />
                  学生
                </span>
                <span className="leading-snug">
                  <GlossaryText text={digest.student_relevance} glossary={glossary} />
                </span>
              </li>
            )}
          </ul>
        ) : (
          <p className="text-sm text-slate-700 leading-relaxed">
            <GlossaryText text={digest.short_essay} glossary={glossary} />
          </p>
        )}

        {/* Deep Analysis (Cause & Effect) */}
        {(digest.deep_analysis || digest.short_essay) && (
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
              <Lightbulb className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />
              <span>深度解析（前因后果）</span>
            </div>
            <p className="text-xs text-slate-700 leading-relaxed">
              <GlossaryText
                text={digest.deep_analysis || digest.short_essay}
                glossary={glossary}
              />
            </p>
          </div>
        )}
      </div>

      {/* Citations with Thumbnails */}
      {digest.citations.length > 0 && (
        <div className="px-5 py-3.5 bg-slate-50/70 border-t border-slate-100 space-y-2">
          <div className="text-[11px] font-semibold text-slate-600">对应原文与链接</div>
          <ul className="space-y-2">
            {digest.citations.map((c) => (
              <li key={c.item_id}>
                <a
                  href={c.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex items-center gap-2.5 p-1.5 -mx-1.5 rounded-lg hover:bg-white transition-colors focus:outline-none focus:ring-2 focus:ring-blue-700"
                >
                  <CitationThumb url={c.image_url} fallback={meta.image} alt={c.title} />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium text-blue-800 group-hover:underline line-clamp-1">
                      {c.title}
                    </div>
                    <div className="text-[10px] font-mono text-slate-500">{c.source_id}</div>
                  </div>
                  <ExternalLink
                    className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-700 shrink-0"
                    aria-hidden="true"
                  />
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}
