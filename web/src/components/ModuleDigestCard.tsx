import { ExternalLink, Sparkles } from "lucide-react";
import { CATEGORY_META } from "../config/categories";
import type { GlossaryEntry, ModuleDigest } from "../types";
import { GlossaryText } from "./GlossaryText";

interface ModuleDigestCardProps {
  digest: ModuleDigest;
  glossary: GlossaryEntry[];
  onSelectCategory?: () => void;
}

export function ModuleDigestCard({
  digest,
  glossary,
  onSelectCategory,
}: ModuleDigestCardProps) {
  const meta = CATEGORY_META[digest.category];
  const Icon = meta.icon;

  return (
    <article className="relative overflow-hidden bg-white border border-slate-200 rounded-xl shadow-xs flex flex-col">
      {/* Top category color bar */}
      <span aria-hidden="true" className={`h-1.5 w-full ${meta.stripClass}`} />

      {/* Header with subtle category illustration */}
      <div className="relative px-5 pt-4 pb-3 border-b border-slate-100 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className={`w-8 h-8 rounded-lg flex items-center justify-center ${meta.iconBgClass}`}>
            <Icon className="w-4 h-4" aria-hidden="true" />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onSelectCategory}
                className="text-sm font-bold text-slate-900 hover:text-blue-800 cursor-pointer focus:outline-none"
              >
                {meta.label}
              </button>
              <span className="text-[11px] font-mono text-slate-400">{digest.digest_date}</span>
            </div>
            <p className="text-[11px] text-slate-500">{meta.subtitle}</p>
          </div>
        </div>

        <img
          src={meta.image}
          alt=""
          aria-hidden="true"
          className="w-16 h-10 object-cover rounded-md border border-slate-200/70 shrink-0"
        />
      </div>

      {/* Essay & Key Takeaways */}
      <div className="p-5 space-y-4 flex-1">
        <h3 className="text-base font-bold text-slate-900 leading-snug flex items-start gap-2">
          <Sparkles className="w-4 h-4 text-amber-500 shrink-0 mt-1" aria-hidden="true" />
          <span>
            <GlossaryText text={digest.headline} glossary={glossary} />
          </span>
        </h3>

        <p className="text-sm text-slate-700 leading-relaxed">
          <GlossaryText text={digest.short_essay} glossary={glossary} />
        </p>

        {digest.key_takeaways.length > 0 && (
          <ul className="space-y-1.5 bg-slate-50 border border-slate-100 rounded-lg p-3 text-xs text-slate-700">
            {digest.key_takeaways.map((point, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <span className="font-mono text-blue-700 font-semibold">•</span>
                <span>
                  <GlossaryText text={point} glossary={glossary} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Citations / Original Links */}
      {digest.citations.length > 0 && (
        <div className="px-5 py-3.5 bg-slate-50/70 border-t border-slate-100 space-y-1.5">
          <div className="text-[11px] font-semibold text-slate-600">对应原始链接</div>
          <ul className="space-y-1">
            {digest.citations.map((c) => (
              <li key={c.item_id} className="text-xs">
                <a
                  href={c.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-blue-700 hover:text-blue-900 hover:underline focus:outline-none focus:ring-2 focus:ring-blue-700 rounded"
                >
                  <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span className="line-clamp-1">{c.title}</span>
                  <span className="font-mono text-[10px] text-slate-500 shrink-0">
                    [{c.source_id}]
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}
