import { useMemo, useState } from "react";
import { Sparkles, Plus, Undo2 } from "lucide-react";
import { Overlay } from "../components/Overlay";
import { BriefChatDrawer } from "../components/BriefChatDrawer";
import { useHistory } from "./useHistory";
import { useRadar } from "./shared";
import { identity, type Story } from "../data/library";
import { evidence } from "../data/history";
import { aiCandidate, fits, loadCareer, snapshotJob } from "../data/jobs";
import { isJobResource } from "../data/feed";
import { suggest, defaults } from "../data/learning";
import { getItemHeadline, CATEGORY_META } from "../config/categories";
import "./insights.css";
const key = "ai-radar.learn.v1";
function preferences(): typeof defaults {
  try {
    const p = JSON.parse(localStorage.getItem(key) || "{}");
    return {
      ...defaults,
      interest: typeof p?.interest === "string" ? p.interest : "",
      ...Object.fromEntries(
        ["jobs", "reading", "topics"]
          .filter((k) => Number.isFinite(p?.[k]))
          .map((k) => [k, p[k]]),
      ),
    };
  } catch {
    return defaults;
  }
}
export function Study({ list }: { list: () => void }) {
  const { lib, open, change, items, data } = useRadar(),
    { days, status } = useHistory();
  const [chat, show] = useState(false),
    [mine, scope] = useState(false),
    [last, undo] = useState<Story>(),
    [prefs, set] = useState(preferences),
    [error, warn] = useState(false);
  const [profile] = useState(loadCareer);
  const pool = useMemo(() => {
    const rows = new Map<string, Story>();
    for (const d of days) for (const s of d.items) rows.set(identity(s), s);
    return [...rows.values()].reverse();
  }, [days]);
  const personal = Object.values(lib)
    .filter((e) => e.saved || e.later || e.note || e.tags || e.goal)
    .map((e) => e.story);
  const sources = (mine ? personal : pool).filter((s) =>
    /^https?:\/\//.test(s.original_url),
  );
  const docs = chat
    ? sources.map((s) => evidence(s, s.collected_at.slice(0, 10)))
    : [];
  const cards = useMemo(() => {
    const jobs = new Map(
      items
        .filter((s) => s.category === "jobs" && !isJobResource(s))
        .map((s) => {
          const j = snapshotJob(s);
          return [j.id, j];
        }),
    );
    for (const j of profile.jobs) jobs.set(j.id, j);
    return suggest(
      pool,
      lib,
      {
        owned: profile.owned,
        jobs: [...jobs.values()].filter((j) => fits(j) && aiCandidate(j)),
      },
      prefs,
    );
  }, [pool, lib, profile, prefs, items]);
  function update(p: Partial<typeof prefs>) {
    const next = { ...prefs, ...p };
    set(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
      warn(false);
    } catch {
      warn(true);
    }
  }
  return (
    <section className="box study">
      <div className="insightTop">
        <h3>知识库助手</h3>
        <div className="filters">
          <select
            aria-label="助手范围"
            value={mine ? "mine" : "all"}
            onChange={(e) => scope(e.target.value === "mine")}
          >
            <option value="all">最近 30 天</option>
            <option value="mine">我的资料</option>
          </select>
          <button className="aibtn" onClick={() => show(true)}>
            <Sparkles size={16} />
            向知识库提问
          </button>
        </div>
      </div>
      <p className="muted">
        {(!mine && status) ||
          "可检索 " + sources.length + " 条 · 仅使用文章内容，不读取私人笔记"}
      </p>
      <details>
        <summary>调整学习偏好</summary>
        <div className="weights">
          <label>
            兴趣关键词
            <input
              value={prefs.interest}
              onChange={(e) => update({ interest: e.target.value })}
              placeholder="例如 Claude，Python"
            />
          </label>
          {(["jobs", "reading", "topics"] as const).map((k, i) => (
            <label key={k}>
              {["岗位缺口", "阅读历史", "兴趣"][i]} · {prefs[k]}
              <input
                type="range"
                min="0"
                max="5"
                value={prefs[k]}
                onChange={(e) => update({ [k]: Number(e.target.value) })}
              />
            </label>
          ))}
        </div>
        <p className="muted">
          权重为 0 时忽略该项。岗位技能来自<a href="#career">职业中心</a>
          ，阅读偏好取最近 30 篇的栏目。
        </p>
        {error && <p role="alert">偏好未保存</p>}
      </details>
      <div className="studyGrid">
        {cards.map(({ s, reasons }) => (
          <article key={s.id}>
            <small>
              {CATEGORY_META[s.category].label} · {s.collected_at.slice(0, 10)}
            </small>
            <button onClick={() => open(s)}>{getItemHeadline(s)}</button>
            <p>{reasons.join(" / ")}</p>
            <div className="insightTop">
              <a href={s.original_url} target="_blank" rel="noreferrer">
                原文 ↗
              </a>
              <button
                onClick={() => {
                  change(s, { later: true });
                  undo(s);
                }}
              >
                <Plus size={15} />
                学习清单
              </button>
            </div>
          </article>
        ))}
      </div>
      {last && lib[identity(last)]?.later && (
        <div className="insightTop undo">
          <button onClick={list}>已加入学习清单 · 查看</button>
          <button
            onClick={() => {
              change(last, { later: false });
              undo(undefined);
            }}
          >
            <Undo2 size={15} />
            撤销
          </button>
        </div>
      )}
      {chat && (
        <Overlay title="知识库助手" kind="chat" close={() => show(false)}>
          <BriefChatDrawer
            documents={docs}
            scope={"knowledge:" + data.generated_at + mine}
            open
            onClose={() => show(false)}
            fallbackItems={[]}
            digests={[]}
            focusedDigest={null}
            focusedItem={null}
          />
        </Overlay>
      )}
    </section>
  );
}
