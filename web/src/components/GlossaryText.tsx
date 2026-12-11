import { BookOpen, X } from "lucide-react";
import { useMemo, useState } from "react";
import type { GlossaryEntry } from "../types";

const KIND_LABELS: Record<GlossaryEntry["kind"], { label: string; badgeClass: string }> = {
  concept: { label: "技术概念", badgeClass: "bg-indigo-50 text-indigo-800 border-indigo-200" },
  company: { label: "AI 公司/机构", badgeClass: "bg-blue-50 text-blue-800 border-blue-200" },
  person: { label: "核心人物", badgeClass: "bg-amber-50 text-amber-800 border-amber-200" },
};

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function GlossaryText({
  text,
  glossary,
}: {
  text: string;
  glossary: GlossaryEntry[];
}) {
  const [activeEntry, setActiveEntry] = useState<GlossaryEntry | null>(null);

  const { regex, lookup } = useMemo(() => {
    const map = new Map<string, GlossaryEntry>();
    const patterns: string[] = [];

    for (const entry of glossary) {
      for (const candidate of [entry.term, ...(entry.aliases ?? [])]) {
        const trimmed = candidate.trim();
        if (!trimmed) continue;
        map.set(trimmed.toLowerCase(), entry);
        const escaped = escapeRegExp(trimmed);
        // Use ASCII word boundaries for Latin terms so "RAG" doesn't match inside "average"
        if (/^[A-Za-z0-9 ._-]+$/.test(trimmed)) {
          patterns.push(`\\b${escaped}\\b`);
        } else {
          patterns.push(escaped);
        }
      }
    }

    if (patterns.length === 0) {
      return { regex: null, lookup: map };
    }
    // Sort longer terms first so "Google DeepMind" matches before "Google"
    patterns.sort((a, b) => b.length - a.length);
    return {
      regex: new RegExp(`(${patterns.join("|")})`, "gi"),
      lookup: map,
    };
  }, [glossary]);

  if (!regex || !text) {
    return <>{text}</>;
  }

  const parts = text.split(regex);

  return (
    <span className="relative">
      {parts.map((part, idx) => {
        const matched = lookup.get(part.toLowerCase());
        if (!matched) {
          return <span key={idx}>{part}</span>;
        }
        return (
          <button
            key={idx}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setActiveEntry((prev) => (prev?.term === matched.term ? null : matched));
            }}
            title={`点击查看「${matched.term}」背景解释`}
            className="inline border-b border-dotted border-blue-600 text-blue-900 font-medium hover:bg-blue-50 rounded-xs px-0.5 cursor-pointer transition-colors focus:outline-none focus:ring-2 focus:ring-blue-700"
          >
            {part}
          </button>
        );
      })}

      {activeEntry && (
        <span
          role="dialog"
          aria-label={`${activeEntry.term} 解释`}
          className="block mt-2 p-3 rounded-lg bg-slate-900 text-slate-100 text-xs shadow-lg border border-slate-700 space-y-1.5"
        >
          <span className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <BookOpen className="w-3.5 h-3.5 text-blue-400 shrink-0" aria-hidden="true" />
              <strong className="text-sm text-white">{activeEntry.term}</strong>
              <span
                className={`px-1.5 py-0.5 text-[10px] rounded border ${
                  KIND_LABELS[activeEntry.kind].badgeClass
                }`}
              >
                {KIND_LABELS[activeEntry.kind].label}
              </span>
            </span>
            <button
              type="button"
              onClick={() => setActiveEntry(null)}
              aria-label="关闭术语解释"
              className="p-0.5 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </span>
          <span className="block text-slate-200 leading-relaxed">{activeEntry.summary}</span>
          {activeEntry.context && (
            <span className="block text-slate-400 leading-relaxed">
              行业语境：{activeEntry.context}
            </span>
          )}
        </span>
      )}
    </span>
  );
}
