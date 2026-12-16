import { Filter, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { archiveResults, type SortMode } from "../data/feed";
import type { CredibilityTier, RadarItem } from "../types";
import { FeedCard } from "./FeedCard";

interface ArchiveProps {
  items: RadarItem[];
  selectedId?: string;
  readIds: Set<string>;
  onSelect: (item: RadarItem) => void;
}

const PAGE_SIZE = 24;

function ArchiveList({ items, selectedId, readIds, onSelect }: ArchiveProps) {
  const [limit, setLimit] = useState(PAGE_SIZE);
  return (
    <div className="space-y-2.5">
      {items.slice(0, limit).map((item) => (
        <FeedCard
          key={item.id}
          item={item}
          isSelected={selectedId === item.id}
          isRead={readIds.has(item.id)}
          onSelect={() => onSelect(item)}
        />
      ))}
      {limit < items.length && (
        <button
          type="button"
          className="w-full rounded-lg py-3 text-sm text-[#79DFC0] hover:bg-white/5 cursor-pointer"
          onClick={() => setLimit((n) => n + PAGE_SIZE)}
        >
          加载更多（已显示 {limit} / {items.length}）
        </button>
      )}
    </div>
  );
}

export function Archive({ items, ...listProps }: ArchiveProps) {
  const [tier, setTier] = useState<CredibilityTier | "all">("all");
  const [sort, setSort] = useState<SortMode>("recommended");
  const [query, setQuery] = useState("");
  const results = useMemo(
    () => archiveResults(items, query, tier, sort),
    [items, query, tier, sort]
  );
  const selectClass =
    "px-2.5 py-1.5 border border-white/15 rounded-lg bg-[#141716] text-[#F3F1EA] cursor-pointer";

  return (
    <section aria-label="原始收录归档" className="space-y-4">
      <div className="bg-[#1B201E] border border-white/10 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search
            className="w-4 h-4 text-[#B7BDB8] absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索当前范围内的标题、摘要或来源"
            aria-label="搜索原始收录"
            className="w-full pl-9 pr-3 py-1.5 text-sm border border-white/15 rounded-lg bg-[#141716] text-[#F3F1EA] placeholder-[#B7BDB8]/60 focus:outline-none focus:ring-2 focus:ring-[#79DFC0]"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Filter className="w-3.5 h-3.5 text-[#B7BDB8]" aria-hidden="true" />
          <select
            aria-label="按可信度筛选"
            value={tier}
            onChange={(e) => setTier(e.target.value as CredibilityTier | "all")}
            className={selectClass}
          >
            <option value="all">全部来源角色</option>
            <option value="official">官方公告</option>
            <option value="academic">原始论文</option>
            <option value="mainstream_media">媒体报道</option>
            <option value="community">社区原帖</option>
            <option value="aggregator">聚合来源</option>
            <option value="unverified">待核实</option>
          </select>
          <select
            aria-label="排序方式"
            value={sort}
            onChange={(e) => setSort(e.target.value as SortMode)}
            className={selectClass}
          >
            <option value="recommended">推荐优先</option>
            <option value="recent">最新发布</option>
          </select>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 items-center justify-between text-xs text-[#B7BDB8]">
        <p role="status">
          {results.length ? `匹配 ${results.length} 条，当前范围共 ${items.length} 条` : "没有匹配的收录"}
        </p>
        {(query || tier !== "all") && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setTier("all");
            }}
            className="cursor-pointer text-[#79DFC0] hover:underline"
          >
            清除关键词和来源筛选
          </button>
        )}
      </div>
      <ArchiveList
        key={JSON.stringify([query, tier, sort, items[0]?.id, items.length])}
        items={results}
        {...listProps}
      />
    </section>
  );
}
