import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  BookOpen,
  Bot,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Filter,
  GraduationCap,
  Radar,
  Search,
} from "lucide-react";
import { BriefChatDrawer } from "./components/BriefChatDrawer";
import { DetailPanel } from "./components/DetailPanel";
import { FeedCard } from "./components/FeedCard";
import { GlossaryText } from "./components/GlossaryText";
import { HealthView } from "./components/HealthView";
import { ModuleDigestCard } from "./components/ModuleDigestCard";
import { ModuleHub } from "./components/ModuleHub";
import {
  CATEGORY_META,
  getActionLinkLabel,
  getItemHeadline,
  getItemSummary,
  getItemTypeTopicEntities,
  getSourceRoleLabel,
  renderStarsText,
} from "./config/categories";
import { loadRadarData } from "./data/loader";
import type {
  CredibilityTier,
  GlossaryEntry,
  ModuleDigest,
  RadarItem,
  RadarPayload,
  SourceCategory,
} from "./types";

type TabMode = "feed" | "health";
type SortMode = "recommended" | "recent";

const READ_STORAGE_KEY = "ai_radar_read_ids_v1";

function loadReadIds(): Set<string> {
  try {
    const raw = localStorage.getItem(READ_STORAGE_KEY);
    return raw ? new Set(JSON.parse(raw) as string[]) : new Set();
  } catch {
    return new Set();
  }
}

function CoverStory({
  item,
  glossary,
  onReadDetail,
  onAskAI,
}: {
  item: RadarItem;
  glossary: GlossaryEntry[];
  onReadDetail: () => void;
  onAskAI: () => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  useEffect(() => {
    setImgFailed(false);
  }, [item.id]);

  const showImage = !imgFailed && Boolean(item.image_url);
  const headline = getItemHeadline(item);
  const summary = getItemSummary(item);
  const typeTopic = getItemTypeTopicEntities(item);
  const starsText = renderStarsText(item.analysis?.credibility_stars);
  const sourceRole = getSourceRoleLabel(item.credibility_tier, item.category);
  const ctaLabel = getActionLinkLabel(item.analysis?.event_type, item.category);
  const studentLevel = item.analysis?.student_relevance_level;
  const studentReason = item.analysis?.student_relevance_reason;

  return (
    <article className="bg-[#1B201E] border border-white/10 rounded-2xl overflow-hidden">
      <div
        className={`grid grid-cols-1 ${
          showImage ? "lg:grid-cols-[1.22fr_1fr]" : ""
        } items-stretch`}
      >
        {/* Left 55% Text Column (Always first on mobile too) */}
        <div className="p-6 sm:p-8 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#79DFC0]">
              <span className="uppercase tracking-wider">封面故事</span>
              <span className="text-white/25">/</span>
              <span className="text-[#B7BDB8]">{typeTopic}</span>
            </div>

            <h2 className="font-serif-editorial text-[30px] sm:text-[36px] lg:text-[46px] font-bold text-[#F3F1EA] leading-[1.16] tracking-tight break-words">
              <GlossaryText text={headline} glossary={glossary} />
            </h2>

            {summary && (
              <p className="text-sm sm:text-base text-[#B7BDB8] leading-relaxed max-w-2xl">
                <GlossaryText text={summary} glossary={glossary} />
              </p>
            )}

            {(studentLevel || studentReason) && (
              <div className="flex items-start gap-2 text-xs sm:text-sm text-[#F3F1EA]/90 pt-1">
                <GraduationCap className="w-4 h-4 text-[#79DFC0] shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  <strong className="text-[#79DFC0] mr-1.5">
                    学生关联 {studentLevel || ""}
                  </strong>
                  <span className="text-[#B7BDB8]">
                    {studentReason || item.analysis?.relevance_to_me}
                  </span>
                </span>
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-mono text-[#B7BDB8] flex flex-wrap items-center gap-2">
              <span className="text-[#79DFC0]">{starsText}</span>
              <span>·</span>
              <span>
                {item.source_id} ({sourceRole})
              </span>
              {item.published_at && (
                <>
                  <span>·</span>
                  <span>{new Date(item.published_at).toLocaleDateString("zh-CN")}</span>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onReadDetail}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-white/15 text-[#F3F1EA] hover:border-[#79DFC0]/60 hover:text-[#79DFC0] cursor-pointer transition-colors"
              >
                <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                读解析
              </button>
              <button
                type="button"
                onClick={onAskAI}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#79DFC0]/40 text-[#79DFC0] hover:bg-[#79DFC0]/10 cursor-pointer transition-colors"
              >
                <Bot className="w-3.5 h-3.5" aria-hidden="true" />
                问 AI
              </button>
              <a
                href={item.original_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#79DFC0] text-[#141716] hover:opacity-90 transition-opacity"
              >
                {ctaLabel}
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>

        {/* Right 45% Cover Image (Hidden cleanly on missing/broken image) */}
        {showImage && (
          <div className="bg-[#141716] min-h-[220px] lg:min-h-[340px] border-t lg:border-t-0 lg:border-l border-white/10">
            <img
              src={item.image_url!}
              alt={headline}
              onLoad={(e) => {
                if (e.currentTarget.naturalWidth < 20) setImgFailed(true);
              }}
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover"
            />
          </div>
        )}
      </div>
    </article>
  );
}

function SecondaryStoryCard({
  item,
  glossary,
  onReadDetail,
  onAskAI,
}: {
  item: RadarItem;
  glossary: GlossaryEntry[];
  onReadDetail: () => void;
  onAskAI: () => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const showImage = !imgFailed && Boolean(item.image_url);
  const headline = getItemHeadline(item);
  const summary = getItemSummary(item);
  const starsText = renderStarsText(item.analysis?.credibility_stars);
  const sourceRole = getSourceRoleLabel(item.credibility_tier, item.category);
  const studentLevel = item.analysis?.student_relevance_level;

  return (
    <article className="bg-[#1B201E] border border-white/10 rounded-xl overflow-hidden flex flex-col">
      {showImage && (
        <div className="h-40 w-full bg-[#141716] border-b border-white/10 overflow-hidden">
          <img
            src={item.image_url!}
            alt={headline}
            loading="lazy"
            onLoad={(e) => {
              if (e.currentTarget.naturalWidth < 20) setImgFailed(true);
            }}
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
        </div>
      )}
      <div className="p-5 flex-1 flex flex-col justify-between gap-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[#B7BDB8]">
            <span className="text-[#79DFC0]">{CATEGORY_META[item.category].label}</span>
            <span>{starsText}</span>
          </div>
          <h3 className="font-serif-editorial text-xl font-bold text-[#F3F1EA] leading-snug">
            <GlossaryText text={headline} glossary={glossary} />
          </h3>
          {summary && (
            <p className="text-xs text-[#B7BDB8] line-clamp-2 leading-relaxed">{summary}</p>
          )}
        </div>

        <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="font-mono text-[11px] text-[#B7BDB8] truncate">
            {studentLevel ? `学生:${studentLevel} · ` : ""}
            {item.source_id} ({sourceRole})
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onReadDetail}
              className="text-[#B7BDB8] hover:text-[#79DFC0] cursor-pointer"
            >
              读解析
            </button>
            <button
              type="button"
              onClick={onAskAI}
              className="text-[#79DFC0] hover:underline cursor-pointer"
            >
              问 AI
            </button>
            <a
              href={item.original_url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`打开原文：${headline}`}
              className="text-[#F3F1EA] hover:text-[#79DFC0]"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </div>
    </article>
  );
}

export default function App() {
  const [data, setData] = useState<RadarPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabMode>("feed");
  const [category, setCategory] = useState<SourceCategory | "all">("all");
  const [showArchive, setShowArchive] = useState(false);
  const [tier, setTier] = useState<CredibilityTier | "all">("all");
  const [eligibleJobsOnly, setEligibleJobsOnly] = useState(true);
  const [sortBy, setSortBy] = useState<SortMode>("recommended");
  const [query, setQuery] = useState("");
  const [detailItem, setDetailItem] = useState<RadarItem | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatFocusDigest, setChatFocusDigest] = useState<ModuleDigest | null>(null);
  const [chatFocusItem, setChatFocusItem] = useState<RadarItem | null>(null);
  const [readIds, setReadIds] = useState<Set<string>>(() => loadReadIds());

  useEffect(() => {
    loadRadarData()
      .then((payload) => setData(payload))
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
        // ignore
      }
      return next;
    });
  };

  // Deduplicated curated stream for Cover Story / Category feed
  const curatedItems = useMemo(() => {
    if (!data) return [];
    const seen = new Set<string>();
    const unique: RadarItem[] = [];
    for (const item of data.items) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      if (category !== "all" && item.category !== category) continue;
      if (
        category === "jobs" &&
        eligibleJobsOnly &&
        item.job_match &&
        !item.job_match.eligible
      ) {
        continue;
      }
      unique.push(item);
    }

    return unique.sort((a, b) => {
      if (sortBy === "recommended") {
        const aHas = a.analysis ? 1 : 0;
        const bHas = b.analysis ? 1 : 0;
        if (bHas !== aHas) return bHas - aHas;
        const sa = (a.analysis?.importance_score ?? 0) + (a.analysis?.personal_relevance_score ?? 0);
        const sb = (b.analysis?.importance_score ?? 0) + (b.analysis?.personal_relevance_score ?? 0);
        if (sb !== sa) return sb - sa;
        const aRich = (a.published_at ? 2 : 0) + (a.summary ? 1 : 0);
        const bRich = (b.published_at ? 2 : 0) + (b.summary ? 1 : 0);
        if (bRich !== aRich) return bRich - aRich;
      }
      const ta = new Date(a.published_at ?? a.collected_at).getTime();
      const tb = new Date(b.published_at ?? b.collected_at).getTime();
      return tb - ta;
    });
  }, [data, category, eligibleJobsOnly, sortBy]);

  // Archive search/filter list
  const archiveItems = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    return data.items.filter((item) => {
      if (category !== "all" && item.category !== category) return false;
      if (tier !== "all" && item.credibility_tier !== tier) return false;
      if (category === "jobs" && eligibleJobsOnly && item.job_match && !item.job_match.eligible) {
        return false;
      }
      if (q) {
        const text = `${item.title} ${item.summary} ${item.source_id}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });
  }, [data, category, tier, eligibleJobsOnly, query]);

  const activeCategoryDigest = useMemo(() => {
    if (category === "all" || !data?.module_digests) return null;
    return data.module_digests.find((d) => d.category === category) ?? null;
  }, [data, category]);

  const okSourcesCount = useMemo(
    () => data?.source_health.filter((s) => s.status === "ok").length ?? 0,
    [data]
  );

  if (error) {
    return (
      <main className="max-w-4xl mx-auto p-6">
        <div className="bg-rose-500/10 border border-rose-400/30 text-rose-200 rounded-xl p-4 text-sm">
          数据加载失败：{error}
        </div>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="max-w-7xl mx-auto p-6 text-sm text-[#B7BDB8]">
        正在加载 AI Radar 封面情报...
      </main>
    );
  }

  const glossary = data.glossary ?? [];
  const briefDate = new Date(data.generated_at).toLocaleDateString("zh-CN");
  const coverStory = category === "all" ? curatedItems[0] : undefined;
  const secondaryStories = category === "all" ? curatedItems.slice(1, 3) : [];
  const compactListItems =
    category === "all" ? curatedItems.slice(3, 18) : curatedItems.slice(0, 20);

  const openDetail = (item: RadarItem) => {
    setDetailItem(item);
    markAsRead(item.id);
  };

  const openAskItem = (item: RadarItem) => {
    setChatFocusItem(item);
    setChatFocusDigest(null);
    setChatOpen(true);
  };

  return (
    <div className="min-h-screen bg-[#141716] text-[#F3F1EA]">
      {/* Top Magazine Header */}
      <header className="bg-[#141716]/95 backdrop-blur-xs border-b border-white/10 sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-[#79DFC0]/15 border border-[#79DFC0]/40 text-[#79DFC0] flex items-center justify-center">
              <Radar className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-base font-bold tracking-tight text-[#F3F1EA]">AI Radar</h1>
                <span className="text-[11px] font-mono text-[#B7BDB8]">{briefDate}</span>
              </div>
              <p className="text-[11px] font-mono text-[#B7BDB8]/80">
                综述 {data.module_digests?.length ?? 0}/7 · 收录 {data.stats.total_items} · 信源{" "}
                {okSourcesCount}/{data.source_health.length}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <nav
              aria-label="视图切换"
              className="inline-flex rounded-lg border border-white/10 p-0.5 bg-[#1B201E]"
            >
              <button
                type="button"
                onClick={() => setTab("feed")}
                className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer transition-colors ${
                  tab === "feed"
                    ? "bg-[#79DFC0]/15 text-[#79DFC0]"
                    : "text-[#B7BDB8] hover:text-[#F3F1EA]"
                }`}
              >
                板块综述
              </button>
              <button
                type="button"
                onClick={() => setTab("health")}
                className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md cursor-pointer transition-colors ${
                  tab === "health"
                    ? "bg-[#79DFC0]/15 text-[#79DFC0]"
                    : "text-[#B7BDB8] hover:text-[#F3F1EA]"
                }`}
              >
                <Activity className="w-3.5 h-3.5" aria-hidden="true" />
                信源健康
              </button>
            </nav>

            <button
              type="button"
              onClick={() => {
                setChatFocusItem(null);
                setChatFocusDigest(activeCategoryDigest);
                setChatOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#79DFC0] text-[#141716] hover:opacity-90 cursor-pointer transition-opacity"
            >
              <Bot className="w-3.5 h-3.5" aria-hidden="true" />
              AI 问简报
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-5 space-y-6">
        {tab === "health" ? (
          <HealthView entries={data.source_health} />
        ) : (
          <>
            {/* Compact Category Bar */}
            <ModuleHub
              activeCategory={category}
              onSelect={setCategory}
              totalItems={data.stats.total_items}
              byCategory={data.stats.by_category}
            />

            {/* Category View: Show Module Digest First */}
            {category !== "all" && activeCategoryDigest && (
              <ModuleDigestCard
                digest={activeCategoryDigest}
                glossary={glossary}
                onAskAI={(d) => {
                  setChatFocusItem(null);
                  setChatFocusDigest(d);
                  setChatOpen(true);
                }}
              />
            )}

            {/* Cover Story Homepage Layout */}
            {category === "all" && coverStory && (
              <CoverStory
                item={coverStory}
                glossary={glossary}
                onReadDetail={() => openDetail(coverStory)}
                onAskAI={() => openAskItem(coverStory)}
              />
            )}

            {category === "all" && secondaryStories.length > 0 && (
              <section
                aria-label="次要故事"
                className="grid grid-cols-1 md:grid-cols-2 gap-4"
              >
                {secondaryStories.map((item) => (
                  <SecondaryStoryCard
                    key={item.id}
                    item={item}
                    glossary={glossary}
                    onReadDetail={() => openDetail(item)}
                    onAskAI={() => openAskItem(item)}
                  />
                ))}
              </section>
            )}

            {/* Compact Event List */}
            {compactListItems.length > 0 && (
              <section aria-label="情报速览列表" className="bg-[#1B201E] border border-white/10 rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 border-b border-white/10 flex items-center justify-between text-xs text-[#B7BDB8]">
                  <span className="font-semibold text-[#F3F1EA]">
                    {category === "all"
                      ? "更多具体动态"
                      : `${CATEGORY_META[category].label}具体事件`}
                  </span>
                  {category === "jobs" && (
                    <label className="inline-flex items-center gap-1.5 text-[#79DFC0] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={eligibleJobsOnly}
                        onChange={(e) => setEligibleJobsOnly(e.target.checked)}
                      />
                      <span>仅看实习/新手 &amp; 洛杉矶周边</span>
                    </label>
                  )}
                </div>
                <ul className="divide-y divide-white/10">
                  {compactListItems.map((item) => {
                    const headline = getItemHeadline(item);
                    const starsText = renderStarsText(item.analysis?.credibility_stars);
                    const studentLvl = item.analysis?.student_relevance_level;
                    const eventType =
                      item.analysis?.event_type || CATEGORY_META[item.category].label;
                    const cta = getActionLinkLabel(item.analysis?.event_type, item.category);
                    const isRead = readIds.has(item.id);

                    return (
                      <li
                        key={item.id}
                        className="px-4 py-3 hover:bg-white/[0.03] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <button
                          type="button"
                          onClick={() => openDetail(item)}
                          className="text-left min-w-0 flex-1 cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#79DFC0] rounded"
                        >
                          <div className="flex items-center gap-2">
                            {!isRead && (
                              <span
                                className="w-1.5 h-1.5 rounded-full bg-[#79DFC0] shrink-0"
                                aria-hidden="true"
                              />
                            )}
                            <span
                              className={`text-sm font-medium leading-snug ${
                                isRead ? "text-[#B7BDB8]" : "text-[#F3F1EA]"
                              }`}
                            >
                              {headline}
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] font-mono text-[#B7BDB8]">
                            <span>{eventType}</span>
                            <span>·</span>
                            <span className="text-[#79DFC0]">{starsText}</span>
                            {studentLvl && (
                              <>
                                <span>·</span>
                                <span>学生:{studentLvl}</span>
                              </>
                            )}
                            <span>·</span>
                            <span>{item.source_id}</span>
                          </div>
                        </button>

                        <div className="flex items-center gap-3 shrink-0 text-xs">
                          <button
                            type="button"
                            onClick={() => openDetail(item)}
                            className="text-[#B7BDB8] hover:text-[#79DFC0] cursor-pointer"
                          >
                            详情/依据
                          </button>
                          <a
                            href={item.original_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#79DFC0] hover:underline"
                          >
                            {cta}
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          </a>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {/* Collapsible Raw Archive */}
            <section aria-label="原始收录归档" className="pt-2 border-t border-white/10 space-y-3">
              <button
                type="button"
                onClick={() => setShowArchive((v) => !v)}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#B7BDB8] bg-[#1B201E] border border-white/10 rounded-lg hover:text-[#F3F1EA] hover:border-white/25 cursor-pointer transition-colors"
              >
                {showArchive ? (
                  <ChevronUp className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-4 h-4" aria-hidden="true" />
                )}
                <span>
                  {showArchive ? "收起原始收录归档" : "展开查看全部原始收录归档"}（
                  {archiveItems.length} 条）
                </span>
              </button>

              {showArchive && (
                <div className="space-y-4">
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
                        placeholder="搜索全部原始收录（标题、摘要、来源）..."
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
                        className="px-2.5 py-1.5 border border-white/15 rounded-lg bg-[#141716] text-[#F3F1EA] cursor-pointer"
                      >
                        <option value="all">全部来源角色</option>
                        <option value="official">官方公告</option>
                        <option value="academic">原始论文</option>
                        <option value="mainstream_media">媒体报道</option>
                        <option value="community">社区原帖</option>
                        <option value="aggregator">聚合来源</option>
                      </select>
                      <select
                        aria-label="排序方式"
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value as SortMode)}
                        className="px-2.5 py-1.5 border border-white/15 rounded-lg bg-[#141716] text-[#F3F1EA] cursor-pointer"
                      >
                        <option value="recommended">推荐优先</option>
                        <option value="recent">最新发布</option>
                      </select>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {archiveItems.map((item) => (
                      <FeedCard
                        key={item.id}
                        item={item}
                        isSelected={detailItem?.id === item.id}
                        isRead={readIds.has(item.id)}
                        onSelect={() => openDetail(item)}
                      />
                    ))}
                  </div>
                </div>
              )}
            </section>
          </>
        )}
      </main>

      {/* Event Detail Modal / Drawer (works seamlessly on Desktop & Mobile) */}
      {detailItem && (
        <div
          className="fixed inset-0 z-30 bg-black/70 flex items-end sm:items-center justify-center p-3"
          onClick={() => setDetailItem(null)}
        >
          <div
            className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-xl shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <DetailPanel
              item={detailItem}
              glossary={glossary}
              onClose={() => setDetailItem(null)}
              onAskAI={(item) => {
                setDetailItem(null);
                openAskItem(item);
              }}
            />
          </div>
        </div>
      )}

      <BriefChatDrawer
        open={chatOpen}
        onClose={() => setChatOpen(false)}
        digests={data.module_digests ?? []}
        focusedDigest={chatFocusDigest}
        focusedItem={chatFocusItem}
      />
    </div>
  );
}
