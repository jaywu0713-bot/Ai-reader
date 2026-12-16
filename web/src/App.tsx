import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  BookOpen,
  Bot,
  ExternalLink,
  GraduationCap,
  Radar,
  Search,
} from "lucide-react";
import { BriefChatDrawer } from "./components/BriefChatDrawer";
import { DetailPanel } from "./components/DetailPanel";
import { Archive } from "./components/Archive";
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
import { categoryFeed, indexFeed, isJobResource, isStale, recommendations } from "./data/feed";
import { loadRadarData } from "./data/loader";
import type {
  GlossaryEntry,
  ModuleDigest,
  RadarItem,
  RadarPayload,
  SourceCategory,
} from "./types";

type TabMode = "feed" | "archive" | "health";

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
  const ctaLabel = getActionLinkLabel(item);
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
                {item.analysis ? "读解析" : "查看详情"}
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
              {item.analysis ? "读解析" : "查看详情"}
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
  const [eligibleJobsOnly, setEligibleJobsOnly] = useState(true);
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

  const feed = useMemo(() => indexFeed(data?.items ?? []), [data]);
  const filteredItems = useMemo(
    () => categoryFeed(feed.items, category, eligibleJobsOnly),
    [feed, category, eligibleJobsOnly]
  );
  const curatedItems = useMemo(() => recommendations(filteredItems), [filteredItems]);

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
  const stale = isStale(data.generated_at);
  const date = new Date(data.generated_at);
  const stamp = Number.isNaN(date.getTime())
    ? "更新时间未知"
    : `更新于 ${date.toLocaleString("zh-CN", { dateStyle: "medium", timeStyle: "short" })}`;
  const leadDigest = !feed.analyzed ? data.module_digests?.[0] : undefined;
  const showCover = category === "all" && !leadDigest;
  const coverStory = showCover ? curatedItems[0] : undefined;
  const secondaryStories = showCover ? curatedItems.slice(1, 3) : [];
  const compactListItems = showCover ? curatedItems.slice(3, 18) : curatedItems.slice(0, 20);
  const currentDigest = category === "all" ? leadDigest : activeCategoryDigest;

  const changeTab = (mode: TabMode) => {
    setTab(mode);
    window.scrollTo(0, 0);
  };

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
              <div className="flex flex-wrap items-center gap-x-2.5">
                <h1 className="text-base font-bold tracking-tight text-[#F3F1EA]">AI Radar</h1>
                <time
                  dateTime={data.generated_at}
                  className={stale ? "text-xs text-amber-300" : "text-xs text-[#B7BDB8]"}
                >
                  {stamp}{stale && " · 快照可能已过期"}
                </time>
              </div>
              <p className="text-[11px] text-[#B7BDB8]">
                综述 {data.module_digests?.length ?? 0}/7 · 可搜 {feed.items.length} 条 ·
                单条解析 {feed.analyzed}/{feed.items.length} · 信源 {okSourcesCount}/{data.source_health.length}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <nav
              aria-label="视图切换"
              className="inline-flex rounded-lg border border-white/10 p-0.5 bg-[#1B201E]"
            >
              {(["feed", "archive", "health"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={tab === mode}
                  onClick={() => changeTab(mode)}
                  className="inline-flex items-center gap-1 px-2 sm:px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer text-[#B7BDB8] hover:text-[#F3F1EA] aria-pressed:bg-[#79DFC0]/15 aria-pressed:text-[#79DFC0]"
                >
                  {mode === "health" && <Activity className="w-3.5 h-3.5" aria-hidden="true" />}
                  {mode === "archive" && <Search className="w-3.5 h-3.5" aria-hidden="true" />}
                  {{ feed: "板块综述", archive: "搜索收录", health: "信源健康" }[mode]}
                </button>
              ))}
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
              totalItems={feed.items.length}
              byCategory={feed.byCategory}
            />

            {(feed.items.length < data.stats.total_items || !feed.analyzed) && (
              <p className="text-sm text-[#B7BDB8]" role="status">
                {feed.items.length < data.stats.total_items && (
                  <>采集共 {data.stats.total_items} 条，当前快照可搜索 {feed.items.length} 条。</>
                )}
                {!feed.analyzed && "当前快照没有单条 AI 解析。"}
              </p>
            )}

            {category === "jobs" && (
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
                <label className="inline-flex items-center gap-2 text-[#79DFC0] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={eligibleJobsOnly}
                    onChange={(e) => setEligibleJobsOnly(e.target.checked)}
                  />
                  仅看大洛杉矶地区实习与初级岗位
                </label>
                {eligibleJobsOnly && (
                  <>
                    <span role="status" className="text-[#B7BDB8]">
                      {filteredItems.length ? `匹配 ${filteredItems.length} 条` : "暂无匹配岗位"}
                    </span>
                    <button
                      type="button"
                      onClick={() => setEligibleJobsOnly(false)}
                      className="text-[#79DFC0] hover:underline cursor-pointer"
                    >
                      查看全部 {feed.byCategory.jobs ?? 0} 条收录
                    </button>
                  </>
                )}
                <div className="flex flex-wrap items-center gap-3 text-xs text-[#B7BDB8]">
                  <span>前往平台查找更多岗位</span>
                  <a
                    className="inline-flex items-center gap-1 hover:text-[#79DFC0]"
                    href="https://uci.joinhandshake.com/"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    UCI Handshake <ExternalLink size={13} aria-hidden="true" />
                  </a>
                  <a
                    className="inline-flex items-center gap-1 hover:text-[#79DFC0]"
                    href="https://www.linkedin.com/jobs/search/?keywords=Software%20Engineer%20Intern&location=Los%20Angeles%2C%20California%2C%20United%20States"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    LinkedIn <ExternalLink size={13} aria-hidden="true" />
                  </a>
                </div>
              </div>
            )}
            {tab === "archive" ? (
              <Archive
                items={filteredItems}
                readIds={readIds}
                selectedId={detailItem?.id}
                onSelect={openDetail}
              />
            ) : (
              <>
                {currentDigest && (
                  <ModuleDigestCard
                    key={currentDigest.category}
                    digest={currentDigest}
                    glossary={glossary}
                    onAskAI={(d) => {
                      setChatFocusItem(null);
                      setChatFocusDigest(d);
                      setChatOpen(true);
                    }}
                  />
                )}

                {category === "all" && leadDigest && (data.module_digests?.length ?? 0) > 1 && (
                  <section aria-label="更多板块综述" className="grid sm:grid-cols-2 gap-x-8">
                    {data.module_digests?.slice(1).map((digest) => (
                      <button
                        key={digest.category}
                        type="button"
                        className="flex items-baseline gap-3 py-3 border-b border-white/10 text-left text-sm cursor-pointer hover:text-[#79DFC0]"
                        onClick={() => {
                          setCategory(digest.category);
                          window.scrollTo(0, 0);
                        }}
                      >
                        <span className="shrink-0 text-xs text-[#79DFC0]">
                          {CATEGORY_META[digest.category].label}
                        </span>
                        {digest.headline}
                      </button>
                    ))}
                  </section>
                )}

                {/* Cover Story Homepage Layout */}
                {coverStory && (
                  <CoverStory
                    item={coverStory}
                    glossary={glossary}
                    onReadDetail={() => openDetail(coverStory)}
                    onAskAI={() => openAskItem(coverStory)}
                  />
                )}

                {secondaryStories.length > 0 && (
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
                          ? (leadDigest ? "原始动态" : "更多具体动态")
                          : `${CATEGORY_META[category].label}具体事件`}
                      </span>
                    </div>
                    <ul className="divide-y divide-white/10">
                      {compactListItems.map((item) => {
                        const headline = getItemHeadline(item);
                        const starsText = renderStarsText(item.analysis?.credibility_stars);
                        const studentLvl = item.analysis?.student_relevance_level;
                        const eventType = isJobResource(item)
                          ? "科研资源"
                          : item.analysis?.event_type || CATEGORY_META[item.category].label;
                        const cta = getActionLinkLabel(item);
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
                {curatedItems.length > (showCover ? 18 : 20) && (
                  <button
                    type="button"
                    className="text-sm text-[#79DFC0] hover:underline cursor-pointer"
                    onClick={() => changeTab("archive")}
                  >
                    浏览当前范围内的全部 {curatedItems.length} 条收录
                  </button>
                )}
              </>
            )}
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
