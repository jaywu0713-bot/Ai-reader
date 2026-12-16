import { Recovery } from "./components/Recovery";
import { Suspense, lazy, useEffect, useState, useMemo } from "react";
import {
  Radar,
  House,
  Compass,
  Briefcase,
  Library,
  ChartColumn,
  Search,
  Sun,
  Moon,
  Sparkles,
} from "lucide-react";
import { loadRadarData, validItem } from "./data/loader";
import { indexFeed, isStale } from "./data/feed";
import {
  annotate,
  edition,
  identity,
  libraryKey,
  type Story,
  type Library as Records,
} from "./data/library";
import type { RadarPayload } from "./types";
import { Home } from "./pages/Home";
import { Context, type Workspace } from "./pages/shared";
import { Overlay, Reader, SearchBox } from "./components/Overlay";

const Explore = lazy(() =>
  import("./pages/Explore").then((m) => ({ default: m.Explore })),
);
const Career = lazy(() =>
  import("./pages/Career").then((m) => ({ default: m.Career })),
);
const Knowledge = lazy(() =>
  import("./pages/Knowledge").then((m) => ({ default: m.Knowledge })),
);
const Analytics = lazy(() =>
  import("./pages/Analytics").then((m) => ({ default: m.Analytics })),
);
const BriefChatDrawer = lazy(() =>
  import("./components/BriefChatDrawer").then((m) => ({
    default: m.BriefChatDrawer,
  })),
);

const pages = [
  ["home", "今日简报", House, Home],
  ["explore", "情报库", Compass, Explore],
  ["career", "职业中心", Briefcase, Career],
  ["knowledge", "知识库", Library, Knowledge],
  ["analytics", "趋势分析", ChartColumn, Analytics],
] as const;
function route() {
  return pages.find((p) => p[0] === location.hash.slice(1)) || pages[0];
}
function local<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) || "null") ?? fallback;
  } catch {
    return fallback;
  }
}
export default function App() {
  const [data, set] = useState<RadarPayload>(),
    [failed, fail] = useState(false);
  useEffect(() => {
    let active = true;
    loadRadarData()
      .then((d) => {
        if (active) set(d);
      })
      .catch(() => {
        if (active) fail(true);
      });
    return () => {
      active = false;
    };
  }, []);
  if (failed)
    return (
      <div className="empty">
        无法加载快照。
        <button onClick={() => location.reload()}>重新加载</button>
      </div>
    );
  return data ? (
    <Dashboard data={data} />
  ) : (
    <div className="empty">正在加载 AI Radar…</div>
  );
}
function Dashboard({ data }: { data: RadarPayload }) {
  const [[page, , , Page], go] = useState(route);
  const [light, theme] = useState(() => local("radar.light", false));
  const [search, show] = useState(false),
    [story, focus] = useState<Story>();
  const [chat, ask] = useState<Story | null | undefined>();
  const [initial] = useState(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(libraryKey) ?? "{}");
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
        throw Error();
      const entries = Object.entries(parsed as Records);
      const good = entries.filter(
        ([, e]) =>
          e?.story &&
          (e.story.digest
            ? Array.isArray(e.story.digest.citations)
            : validItem(e.story)),
      );
      return {
        records: Object.fromEntries(good),
        invalid: good.length !== entries.length,
      };
    } catch {
      return { records: {}, invalid: true };
    }
  });
  const [lib, setLib] = useState<Records>(initial.records),
    [warning, warn] = useState(false);
  const legacy = useMemo(() => {
    const ids = local<string[]>("ai_radar_read_ids_v1", []);
    return new Set(Array.isArray(ids) ? ids : []);
  }, []);
  const { items, analyzed } = useMemo(() => indexFeed(data.items), [data]);
  const briefs = useMemo(
    () => (data.module_digests || []).map(edition),
    [data],
  );
  useEffect(() => {
    document.documentElement.classList.toggle("light", light);
    try {
      localStorage.setItem("radar.light", JSON.stringify(light));
    } catch {
      /* in-memory theme */
    }
  }, [light]);
  useEffect(() => {
    try {
      if (initial.invalid) {
        const backup = localStorage.getItem(libraryKey);
        if (backup && !localStorage.getItem(libraryKey + ".backup"))
          localStorage.setItem(libraryKey + ".backup", backup);
      }
      if (lib !== initial.records)
        localStorage.setItem(libraryKey, JSON.stringify(lib));
      warn(false);
    } catch {
      warn(true);
    }
  }, [lib, initial]);
  useEffect(() => {
    function navigate() {
      go(route());
      show(false);
      focus(undefined);
      ask(undefined);
      window.scrollTo(0, 0);
    }
    function key(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (!document.querySelector("dialog[open]")) show(true);
      }
    }
    addEventListener("hashchange", navigate);
    addEventListener("keydown", key);
    return () => {
      removeEventListener("hashchange", navigate);
      removeEventListener("keydown", key);
    };
  }, []);
  const change: Workspace["change"] = (s, p) =>
    setLib((old) => annotate(old, s, p));
  const workspace: Workspace = {
    warning,
    data,
    items,
    briefs,
    light,
    lib,
    change,
    read: (s) => !!lib[identity(s)]?.read || legacy.has(s.id),
    open: (s) => {
      change(s, { read: Date.now() });
      focus(s);
    },
    ask: (s) => ask(s ?? null),
  };
  const nav = (
    <nav className="rail">
      {pages.map(([id, label, Icon]) => (
        <button
          key={id}
          aria-current={id === page ? "page" : undefined}
          onClick={() => {
            location.hash = id;
            window.scrollTo(0, 0);
          }}
        >
          <Icon size={19} />
          {label}
        </button>
      ))}
    </nav>
  );
  return (
    <Context.Provider value={workspace}>
      <header id="head">
        <div className="wrap top">
          <a className="brand" href="#home">
            <Radar size={31} />
            AI Radar
          </a>
          {nav}
          <div className="controls">
            <button
              aria-label="搜索情报 ⌘ K"
              aria-keyshortcuts="Meta+K Control+K"
              className="searchBtn"
              onClick={() => show(true)}
            >
              <Search size={17} />
              <span>搜索情报</span>
              <kbd>⌘ K</kbd>
            </button>
            <button
              aria-label="切换主题"
              className="icon"
              onClick={() => theme(!light)}
            >
              {light ? <Moon size={19} /> : <Sun size={19} />}
            </button>
            <button className="aibtn" onClick={() => ask(null)}>
              <Sparkles size={17} />
              AI 助手
            </button>
          </div>
        </div>
      </header>
      <div className="bottom">{nav}</div>
      <main className="wrap">
        {initial.invalid && (
          <p role="alert">
            部分阅读记录无法识别，已跳过。原始记录会在保存前备份。
          </p>
        )}
        {warning && <p role="alert">浏览器存储不可用，请及时导出资料。</p>}
        {isStale(data.generated_at) && (
          <p className="notice">
            快照已超过 36 小时，最后更新于 {data.generated_at.slice(0, 10)}
          </p>
        )}
        {!analyzed && (
          <p className="notice">
            本期暂无单条 AI 分析，仍可阅读{briefs.length ? "栏目综述与" : ""}
            原文。
          </p>
        )}
        <Recovery key={page}>
          <Suspense
            fallback={
              <p className="empty" role="status">
                正在加载…
              </p>
            }
          >
            <Page />
          </Suspense>
        </Recovery>
        <footer>
          AI Radar 2.0 · 收录 {data.stats.total_items} 条 · 可读 {items.length}{" "}
          条 · AI 分析 {analyzed} 条 <a href="#analytics">信源健康</a>
        </footer>
      </main>
      {search && <SearchBox close={() => show(false)} />}
      {story && <Reader story={story} close={() => focus(undefined)} />}
      {chat !== undefined && (
        <Overlay kind="chat" title="AI 助手" close={() => ask(undefined)}>
          <Recovery>
            <Suspense fallback={<p role="status">正在加载助手…</p>}>
              <BriefChatDrawer
                key={chat ? identity(chat) : "all"}
                scope={chat ? identity(chat) : data.generated_at}
                open
                digests={data.module_digests || []}
                fallbackItems={items}
                focusedDigest={chat?.digest || null}
                focusedItem={chat?.digest ? null : chat}
                onClose={() => ask(undefined)}
              />
            </Suspense>
          </Recovery>
        </Overlay>
      )}
    </Context.Provider>
  );
}
