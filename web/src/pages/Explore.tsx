import { useState } from "react";
import { CATEGORY_META } from "../config/categories";
import {
  archiveResults,
  sourceNames,
  modelFamilies,
  statusLabels,
  evidenceLabel,
  type SortMode,
} from "../data/feed";
import type { CredibilityTier } from "../types";
import { Rows, useRadar } from "./shared";
const tiers = {
  official: "官方",
  academic: "学术",
  mainstream_media: "主流媒体",
  community: "社区",
  aggregator: "聚合",
  unverified: "未核实",
};
const defaults = {
  category: "",
  model: "",
  phase: "",
  evidence: "",
  source: "",
  date: "",
  status: "",
  q: "",
  tier: "all" as CredibilityTier | "all",
  sort: "recommended" as SortMode,
};
export function Explore() {
  const { items, read, briefs, open } = useRadar();
  const [filters, set] = useState(defaults),
    [limit, show] = useState(24);
  function apply(p: Partial<typeof defaults>) {
    set({ ...filters, ...p });
    show(24);
  }
  const {
    model,
    phase,
    evidence,
    category,
    source,
    date,
    status,
    q,
    tier,
    sort,
  } = filters;
  const results = archiveResults(
    items.filter(
      (s) =>
        (!category || s.category === category) &&
        (!source || sourceNames(s).includes(source)) &&
        (!model || modelFamilies(s).includes(model)) &&
        (!evidence || evidenceLabel(s) === evidence) &&
        (!phase || s.event?.status === phase) &&
        (!date || s.published_at?.slice(0, 10) === date) &&
        (!status || read(s) === (status === "read")),
    ),
    q,
    tier,
    sort,
  );
  const digest = briefs.find((s) => s.category === category);
  return (
    <>
      <div className="strip">
        <h2>情报库</h2>
        <span className="muted">
          {results.length} / {items.length} 条明细
        </span>
      </div>
      <div className="columns">
        <aside>
          <button
            aria-pressed={!category}
            onClick={() => apply({ category: "" })}
          >
            全部栏目 <small>{items.length}</small>
          </button>
          {Object.values(CATEGORY_META).map((m) => (
            <button
              key={m.id}
              aria-pressed={category === m.id}
              onClick={() => apply({ category: m.id })}
            >
              <m.icon size={17} />
              {m.label}
              <small>{items.filter((x) => x.category === m.id).length}</small>
            </button>
          ))}
        </aside>
        <section>
          <div className="filters">
            <input
              type="search"
              placeholder="搜索标题、摘要或标签"
              value={q}
              onChange={(e) => apply({ q: e.target.value })}
            />
            {!!items.some((i) => i.event) && (
              <select
                aria-label="事件进度"
                value={phase}
                onChange={(e) => apply({ phase: e.target.value })}
              >
                <option value="">全部进度</option>
                {Object.entries(statusLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            )}
            <select
              aria-label="模型系列"
              value={model}
              onChange={(e) => apply({ model: e.target.value })}
            >
              <option value="">全部模型及其他</option>
              {[...new Set(items.flatMap(modelFamilies))].sort().map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
            <select
              aria-label="证据类型"
              value={evidence}
              onChange={(e) => apply({ evidence: e.target.value })}
            >
              <option value="">全部证据类型</option>
              {[...new Set(items.map(evidenceLabel))].sort().map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
            <select
              aria-label="来源"
              value={source}
              onChange={(e) => apply({ source: e.target.value })}
            >
              <option value="">全部来源</option>
              {[...new Set(items.flatMap(sourceNames))].sort().map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            <select
              aria-label="可信度"
              value={tier}
              onChange={(e) => apply({ tier: e.target.value as typeof tier })}
            >
              <option value="all">全部类型</option>
              {Object.entries(tiers).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <select
              aria-label="发布日期"
              value={date}
              onChange={(e) => apply({ date: e.target.value })}
            >
              <option value="">全部日期</option>
              {[...new Set(items.map((s) => s.published_at?.slice(0, 10)))]
                .sort()
                .reverse()
                .map((x) => x && <option key={x}>{x}</option>)}
            </select>
            <select
              aria-label="阅读状态"
              value={status}
              onChange={(e) => apply({ status: e.target.value })}
            >
              <option value="">阅读状态</option>
              <option value="new">未读</option>
              <option value="read">已读</option>
            </select>
            <select
              aria-label="排序"
              value={sort}
              onChange={(e) => apply({ sort: e.target.value as SortMode })}
            >
              <option value="recommended">推荐优先</option>
              <option value="recent">最新发布</option>
            </select>
            <button className="quiet" onClick={() => apply(defaults)}>
              重置
            </button>
          </div>
          {digest &&
            !q &&
            !source &&
            !phase &&
            !evidence &&
            !model &&
            !date &&
            !status &&
            tier === "all" && (
              <button className="summaryLink" onClick={() => open(digest)}>
                栏目综述 · {digest.title}
              </button>
            )}
          <Rows stories={results.slice(0, limit)} />
          {results.length > limit && (
            <button className="borderBtn" onClick={() => show(limit + 24)}>
              加载更多（{limit} / {results.length}）
            </button>
          )}
        </section>
      </div>
    </>
  );
}
