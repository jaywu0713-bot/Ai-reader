import { Bot, ExternalLink, GraduationCap, Lightbulb, Sparkles } from "lucide-react";
import { useState } from "react";
import { CATEGORY_META } from "../config/categories";
import type { GlossaryEntry, ModuleDigest } from "../types";
import { GlossaryText } from "./GlossaryText";

interface ModuleDigestCardProps {
  digest: ModuleDigest;
  glossary: GlossaryEntry[];
  onAskAI?: (digest: ModuleDigest) => void;
}

export function ModuleDigestCard({ digest, glossary, onAskAI }: ModuleDigestCardProps) {
  const meta = CATEGORY_META[digest.category];
  const Icon = meta.icon;
  const [heroFailed, setHeroFailed] = useState(false);

  const primaryImage = digest.citations.find((c) => c.image_url)?.image_url;
  const showImage = !heroFailed && Boolean(primaryImage);

  return (
    <article className="bg-[#1B201E] border border-white/10 rounded-xl overflow-hidden">
      <div className="grid grid-cols-1 md:grid-cols-12 gap-0">
        <div className={`${showImage ? "md:col-span-7" : "md:col-span-12"} p-5 space-y-3.5`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-[#B7BDB8]">
              <span className={`w-2 h-2 rounded-full ${meta.dotClass}`} aria-hidden="true" />
              <Icon className="w-3.5 h-3.5 text-[#79DFC0]" aria-hidden="true" />
              <span className="font-semibold text-[#F3F1EA]">{meta.label}综述</span>
              <span className="font-mono text-[11px]">{digest.digest_date}</span>
            </div>
            {onAskAI && (
              <button
                type="button"
                onClick={() => onAskAI(digest)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-[#79DFC0]/40 text-[#79DFC0] hover:bg-[#79DFC0]/10 cursor-pointer transition-colors"
              >
                <Bot className="w-3.5 h-3.5" aria-hidden="true" />
                问 AI
              </button>
            )}
          </div>

          <h2 className="font-serif-editorial text-xl sm:text-2xl font-bold text-[#F3F1EA] leading-snug flex items-start gap-2">
            <Sparkles className="w-4 h-4 text-[#79DFC0] shrink-0 mt-1.5" aria-hidden="true" />
            <span>
              <GlossaryText text={digest.headline} glossary={glossary} />
            </span>
          </h2>

          <ul className="space-y-1.5 text-sm text-[#F3F1EA]/90">
            {digest.dynamic_summary && (
              <li>
                <span className="text-[#79DFC0] font-semibold mr-1.5">动态</span>
                <GlossaryText text={digest.dynamic_summary.replace(/^【动态】\s*/, "")} glossary={glossary} />
              </li>
            )}
            {digest.impact_summary && (
              <li>
                <span className="text-amber-300 font-semibold mr-1.5">影响</span>
                <GlossaryText text={digest.impact_summary.replace(/^【影响】\s*/, "")} glossary={glossary} />
              </li>
            )}
            {digest.action_advice && (
              <li>
                <span className="text-sky-300 font-semibold mr-1.5">建议</span>
                <GlossaryText text={digest.action_advice.replace(/^【建议】\s*/, "")} glossary={glossary} />
              </li>
            )}
            {digest.student_relevance && (
              <li className="flex items-start gap-1.5">
                <GraduationCap className="w-3.5 h-3.5 text-indigo-300 shrink-0 mt-1" aria-hidden="true" />
                <span>
                  <span className="text-indigo-300 font-semibold mr-1.5">学生关联</span>
                  <GlossaryText
                    text={digest.student_relevance.replace(/^【学生关联】\s*/, "")}
                    glossary={glossary}
                  />
                </span>
              </li>
            )}
          </ul>

          {(digest.deep_analysis || digest.short_essay) && (
            <div className="p-3 rounded-lg bg-[#141716] border border-white/10 text-xs text-[#B7BDB8] leading-relaxed">
              <span className="inline-flex items-center gap-1 font-semibold text-[#F3F1EA] mr-1.5">
                <Lightbulb className="w-3.5 h-3.5 text-[#79DFC0]" aria-hidden="true" />
                深度解析
              </span>
              <GlossaryText
                text={(digest.deep_analysis || digest.short_essay).replace(/^【深度解析】\s*/, "")}
                glossary={glossary}
              />
            </div>
          )}

          {digest.citations.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {digest.citations.map((c) => (
                <a
                  key={c.item_id}
                  href={c.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded border border-white/10 bg-[#141716] text-[#79DFC0] hover:border-[#79DFC0]/50 transition-colors"
                >
                  <span className="truncate max-w-[220px]">{c.title}</span>
                  <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                </a>
              ))}
            </div>
          )}
        </div>

        {showImage && (
          <div className="md:col-span-5 bg-[#141716] min-h-[200px]">
            <img
              src={primaryImage!}
              alt={digest.headline}
              onError={() => setHeroFailed(true)}
              className="w-full h-full object-cover"
            />
          </div>
        )}
      </div>
    </article>
  );
}
