import { BookOpen, X } from "lucide-react";
import { useMemo, useState } from "react";
import type { GlossaryEntry } from "../types";

const KIND_LABELS: Record<GlossaryEntry["kind"], { label: string; badgeClass: string }> = {
  concept: { label: "技术概念", badgeClass: "bg-indigo-500/20 text-indigo-200 border-indigo-400/30" },
  company: { label: "AI 公司/机构", badgeClass: "bg-[var(--key)]/15 text-[var(--key)] border-[var(--key)]/30" },
  person: { label: "核心人物", badgeClass: "bg-amber-500/20 text-amber-200 border-amber-400/30" },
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
            className="inline border-b border-dotted border-[var(--key)] text-[var(--key)] font-medium hover:bg-[var(--key)]/10 rounded-xs px-0.5 cursor-pointer transition-colors focus:outline-none focus:ring-2 focus:ring-[var(--key)]"
          >
            {part}
          </button>
        );
      })}

      {activeEntry && (
        <span
          role="dialog"
          aria-label={`${activeEntry.term} 解释`}
          className="block mt-2 p-3 rounded-lg bg-[var(--paper)] text-[var(--ink)] text-xs shadow-xl border border-[var(--line)] space-y-1.5"
        >
          <span className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <BookOpen className="w-3.5 h-3.5 text-[var(--key)] shrink-0" aria-hidden="true" />
              <strong className="text-sm text-[var(--ink)]">{activeEntry.term}</strong>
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
              className="p-0.5 text-[var(--sub)] hover:text-[var(--ink)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </span>
          <span className="block text-[var(--ink)]/90 leading-relaxed">{activeEntry.summary}</span>
          {activeEntry.context && (
            <span className="block text-[var(--sub)] leading-relaxed">
              行业语境：{activeEntry.context}
            </span>
          )}
        </span>
      )}
    </span>
  );
}
