import { useEffect, useMemo, useState } from "react";
import { Activity, Bot, ChevronDown, ChevronUp, Filter, Radar, Search } from "lucide-react";
import { BriefChatDrawer } from "./components/BriefChatDrawer";
import { DetailPanel } from "./components/DetailPanel";
import { FeedCard } from "./components/FeedCard";
import { HealthView } from "./components/HealthView";
import { ModuleDigestCard } from "./components/ModuleDigestCard";
import { ModuleHub } from "./components/ModuleHub";
import { loadRadarData } from "./data/loader";
import type {
  CredibilityTier,
  ModuleDigest,
  RadarItem,
  RadarPayload,
  SourceCategory,
} from "./types";

type TabMode = "feed" | "health";
type SortMode = "importance" | "relevance" | "recent";

const READ_STORAGE_KEY = "ai_radar_read_ids_v1";

function loadReadIds(): Set<string> {
  try {
    const raw = localStorage.getItem(READ_STORAGE_KEY);
    return raw ? new Set(JSON.parse(raw) as string[]) : new Set();
  } catch {
    return new Set();
  }
}

export default function App() {
  const [data, setData] = useState<RadarPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabMode>("feed");
  const [category, setCategory] = useState<SourceCategory | "all">("all");
  const [showRawItems, setShowRawItems] = useState(false);
  const [tier, setTier] = useState<CredibilityTier | "all">("all");
  const [eligibleJobsOnly, setEligibleJobsOnly] = useState(true);
  const [sortBy, setSortBy] = useState<SortMode>("recent");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatFocusDigest, setChatFocusDigest] = useState<ModuleDigest | null>(null);
  const [readIds, setReadIds] = useState<Set<string>>(() => loadReadIds());

  useEffect(() => {
    loadRadarData()
      .then((payload) => {
        setData(payload);
        setSelectedId(payload.items[0]?.id ?? null);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "无法加载数据");
      });
  }, []);

  const markAsRead = (id: string) => {
    setReadIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      try {
        localStorage.setItem(READ_STORAGE_KEY, JSON.stringify([...next]));
      } catch {
        // ignore storage quota issues
      }
      return next;
    });
  };

  const visibleDigests = useMemo(() => {
    const all = data?.module_digests ?? [];
    if (category === "all") return all;
    return all.filter((d) => d.category === category);
  }, [data, category]);

  const filteredItems = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    const list = data.items.filter((item) => {
      if (category !== "all" && item.category !== category) return false;
      if (tier !== "all" && item.credibility_tier !== tier) return false;
      if (
        category === "jobs" &&
        eligibleJobsOnly &&
        item.job_match &&
        !item.job_match.eligible
      ) {
        return false;
      }
      if (q) {
        const text = `${item.title} ${item.summary} ${item.source_id}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === "importance") {
        const sa = a.analysis?.importance_score ?? 0;
        const sb = b.analysis?.importance_score ?? 0;
        if (sb !== sa) return sb - sa;
      } else if (sortBy === "relevance") {
        const sa = a.analysis?.personal_relevance_score ?? 0;
        const sb = b.analysis?.personal_relevance_score ?? 0;
        if (sb !== sa) return sb - sa;
      }
      const ta = new Date(a.published_at ?? a.collected_at).getTime();
      const tb = new Date(b.published_at ?? b.collected_at).getTime();
      return tb - ta;
    });
  }, [data, category, tier, eligibleJobsOnly, query, sortBy]);

  const selectedItem: RadarItem | null = useMemo(() => {
    if (!data) return null;
    return (
      filteredItems.find((i) => i.id === selectedId) ??
      data.items.find((i) => i.id === selectedId) ??
      filteredItems[0] ??
      null
    );
  }, [data, filteredItems, selectedId]);

  const okSourcesCount = useMemo(
    () => data?.source_health.filter((s) => s.status === "ok").length ?? 0,
    [data]
  );

  if (error) {
    return (
      <main className="max-w-4xl mx-auto p-6">
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-4 text-sm">
          数据加载失败：{error}。
        </div>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="max-w-7xl mx-auto p-6 text-sm text-slate-500">
        正在加载 AI Radar 板块综述...
      </main>
    );
  }

  const glossary = data.glossary ?? [];

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      {/* Top Navigation & KPI Strip */}
      <header className="bg-white/95 backdrop-blur-xs border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-blue-800 to-indigo-700 text-white flex items-center justify-center shadow-xs">
              <Radar className="w-4.5 h-4.5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900 leading-tight">AI Radar</h1>
              <p className="text-xs text-slate-500">
                7 大板块每日 AI 短篇综述 · 点击虚线词条可看大白话解释
              </p>
            </div>
          </div>

          <div className="flex items-center gap-5 text-xs">
            <div className="hidden md:flex items-center gap-4 font-mono text-slate-600">
              <span>
                板块综述{" "}
                <strong className="text-blue-800">{data.module_digests?.length ?? 0}/7</strong>
              </span>
              <span>
                原始收录 <strong className="text-slate-900">{data.stats.total_items}</strong>
              </span>
              <span>
                信源正常{" "}
                <strong className="text-emerald-700">
                  {okSourcesCount}/{data.source_health.length}
                </strong>
              </span>
            </div>

            <nav
              aria-label="视图切换"
              className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-100/80"
            >
              <button
                type="button"
                onClick={() => setTab("feed")}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer transition-all focus:outline-none focus:ring-2 focus:ring-blue-700 ${
                  tab === "feed"
                    ? "bg-white text-blue-800 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                板块综述
              </button>
              <button
                type="button"
                onClick={() => setTab("health")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer transition-all focus:outline-none focus:ring-2 focus:ring-blue-700 ${
                  tab === "health"
                    ? "bg-white text-blue-800 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Activity className="w-3.5 h-3.5" aria-hidden="true" />
                信源健康
              </button>
            </nav>

            <button
              type="button"
              onClick={() => {
                setChatFocusDigest(null);
                setChatOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-800 text-white hover:bg-blue-900 cursor-pointer transition-colors focus:outline-none focus:ring-2 focus:ring-blue-700"
            >
              <Bot className="w-3.5 h-3.5" aria-hidden="true" />
              AI 问简报
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-5 space-y-5">
        {tab === "health" ? (
          <HealthView entries={data.source_health} />
        ) : (
          <>
            {/* 7-Module Bento Navigation Hub */}
            <ModuleHub
              activeCategory={category}
              onSelect={setCategory}
              totalItems={data.stats.total_items}
              byCategory={data.stats.by_category}
            />

            {/* Primary View: Per-Module AI Short-Essay Digests */}
            <section aria-label="每日板块短篇解析" className="space-y-3">
              {visibleDigests.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-500">
                  暂无板块短篇解析，请运行 <code className="font-mono">ai-radar digest</code> 生成。
                </div>
              ) : (
                <div
                  className={`grid gap-4 ${
                    visibleDigests.length === 1
                      ? "grid-cols-1"
                      : "grid-cols-1 lg:grid-cols-2"
                  }`}
                >
                  {visibleDigests.map((digest) => (
                    <ModuleDigestCard
                      key={`${digest.category}-${digest.digest_date}`}
                      digest={digest}
                      glossary={glossary}
                      onSelectCategory={() => setCategory(digest.category)}
                      onAskAI={(d) => {
                        setChatFocusDigest(d);
                        setChatOpen(true);
                      }}
                    />
                  ))}
                </div>
              )}
            </section>

            {/* Collapsible Raw Collected Archive */}
            <section aria-label="原始收录条目" className="pt-2 border-t border-slate-200 space-y-3">
              <button
                type="button"
                onClick={() => setShowRawItems((v) => !v)}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer transition-colors focus:outline-none focus:ring-2 focus:ring-blue-700"
              >
                {showRawItems ? (
                  <ChevronUp className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-4 h-4" aria-hidden="true" />
                )}
                <span>
                  {showRawItems ? "收起原始收录条目" : "展开查看原始收录条目"}（
                  {filteredItems.length} 条）
                </span>
              </button>

              {showRawItems && (
                <div className="space-y-4">
                  <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="relative flex-1 min-w-[220px]">
                      <Search
                        className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="在原始条目中搜索标题、关键词、来源..."
                        aria-label="搜索原始条目"
                        className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-700"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <Filter className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                      <select
                        aria-label="按可信度筛选"
                        value={tier}
                        onChange={(e) => setTier(e.target.value as CredibilityTier | "all")}
                        className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-700 cursor-pointer"
                      >
                        <option value="all">全部可信度</option>
                        <option value="official">官方公告</option>
                        <option value="academic">学术研究</option>
                        <option value="mainstream_media">媒体报道</option>
                        <option value="community">社区观点</option>
                        <option value="aggregator">聚合来源</option>
                      </select>

                      <select
                        aria-label="排序方式"
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value as SortMode)}
                        className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-700 cursor-pointer"
                      >
                        <option value="recent">按最新发布排序</option>
                        <option value="importance">按重要性排序</option>
                        <option value="relevance">按相关性排序</option>
                      </select>

                      {category === "jobs" && (
                        <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-emerald-200 rounded-lg bg-emerald-50/70 text-emerald-900 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={eligibleJobsOnly}
                            onChange={(e) => setEligibleJobsOnly(e.target.checked)}
                            className="rounded border-emerald-300 text-emerald-700"
                          />
                          <span>仅看实习/新手 &amp; 本地/远程</span>
                        </label>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                    <div className="lg:col-span-7 space-y-2.5">
                      {filteredItems.map((item) => (
                        <FeedCard
                          key={item.id}
                          item={item}
                          isSelected={selectedItem?.id === item.id}
                          isRead={readIds.has(item.id)}
                          onSelect={() => {
                            setSelectedId(item.id);
                            markAsRead(item.id);
                            setMobileDetailOpen(true);
                          }}
                        />
                      ))}
                    </div>
                    <aside className="hidden lg:block lg:col-span-5 sticky top-20">
                      <DetailPanel item={selectedItem} glossary={glossary} />
                    </aside>
                  </div>
                </div>
              )}
            </section>
          </>
        )}
      </main>

      {mobileDetailOpen && selectedItem && (
        <div className="lg:hidden fixed inset-0 z-30 bg-slate-900/40 flex items-end sm:items-center justify-center p-3">
          <div className="w-full max-w-lg max-h-[88vh] overflow-y-auto rounded-xl shadow-xl">
            <DetailPanel
              item={selectedItem}
              glossary={glossary}
              onClose={() => setMobileDetailOpen(false)}
            />
          </div>
        </div>
      )}

      <BriefChatDrawer
        open={chatOpen}
        onClose={() => setChatOpen(false)}
        digests={data.module_digests ?? []}
        focusedDigest={chatFocusDigest}
      />
    </div>
  );
}
