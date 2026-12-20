import { download } from "../data/download";
import { useState, useRef, useEffect } from "react";
import { CATEGORY_META } from "../config/categories";
import { eventKey, timeline, trendReport } from "../data/history";
import { Rows } from "./shared";
import { coreModels } from "../data/feed";
import { useHistory } from "./useHistory";
import "./insights.css";
export function Trend() {
  const { days, status } = useHistory();
  const [span, range] = useState(7),
    [category, filter] = useState(""),
    [selected, pick] = useState(""),
    [repeat, toggle] = useState(false);
  const [topic, topicFilter] = useState("");
  const plot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (plot.current) plot.current.scrollLeft = plot.current.scrollWidth;
  }, [span]);
  const points = timeline(days, span, category, topic);
  const max = Math.max(
    1,
    ...points.map((p) => p.fresh.length + p.repeats.length),
  );
  const current = points.find((p) => p.date === selected) || points.at(-1)!;
  const rows = repeat ? current.repeats : current.fresh;
  const count = points.filter((p) => p.day).length;
  const partial = points.filter(
    (p) => p.day && p.day.total > p.day.items.length,
  ).length;
  const total = new Set(
    points.flatMap((p) => [...p.fresh, ...p.repeats].map(eventKey)),
  ).size;
  return (
    <section className="box trends">
      <div className="insightTop">
        <h3>事件追踪</h3>
        <div className="filters">
          <select
            aria-label="趋势栏目"
            value={category}
            onChange={(e) => filter(e.target.value)}
          >
            <option value="">全部栏目</option>
            {Object.values(CATEGORY_META).map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
          {[7, 30].map((n) => (
            <button
              className="borderBtn"
              key={n}
              aria-pressed={n === span}
              onClick={() => {
                range(n);
                pick("");
              }}
            >
              {n} 天
            </button>
          ))}
        </div>
      </div>
      <div className="topicFilter">
        {["", ...coreModels, "Agent", "Python"].map((q) => (
          <button
            key={q}
            aria-pressed={topic === q}
            onClick={() => topicFilter(q)}
          >
            {q || "全部主题"}
          </button>
        ))}
      </div>
      <div className="insightTop">
        <p className="muted">
          {status ||
            "共 " +
              total +
              " 个不同事件 · " +
              count +
              " 天有记录 · " +
              partial +
              " 天明细不全"}
        </p>
        <button
          className="quiet"
          disabled={!total}
          onClick={() =>
            download(
              trendReport(
                points,
                [
                  Object.values(CATEGORY_META).find((m) => m.id === category)
                    ?.label || "全部栏目",
                  topic || "全部主题",
                ].join(" · "),
              ),
              "AI-Radar-" + span + "d.md",
            )
          }
        >
          {span === 7 ? "导出周报" : "导出 30 天报告"} ↓
        </button>
      </div>
      <div className="plot" ref={plot}>
        {points.map((p, i) => {
          const title =
            p.date +
            (p.day
              ? " 新增与进展 " +
                p.fresh.length +
                " 已报及存量 " +
                p.repeats.length
              : " 无快照");
          return (
            <button
              title={title}
              key={p.date}
              disabled={!p.day}
              aria-pressed={p === current}
              onClick={() => pick(p.date)}
            >
              <span className="sr-only">{title}</span>
              <span>{p.day ? p.fresh.length + p.repeats.length : "–"}</span>
              <div>
                {p.day && (
                  <>
                    <i style={{ height: (100 * p.fresh.length) / max + "%" }} />
                    <i
                      style={{ height: (100 * p.repeats.length) / max + "%" }}
                    />
                  </>
                )}
              </div>
              <small>
                {span === 7 || i % 5 === 0 || i === 29
                  ? p.date.slice(5).replace("-", "/")
                  : " "}
              </small>
            </button>
          );
        })}
      </div>
      <div className="insightTop">
        <strong>{current.date} UTC</strong>
        <div className="switcher">
          {["新增与进展", "已报及存量"].map((t, i) => (
            <button
              key={t}
              aria-pressed={repeat === !!i}
              onClick={() => toggle(!!i)}
            >
              {t} {i ? current.repeats.length : current.fresh.length}
            </button>
          ))}
        </div>
      </div>
      <p className="muted">
        绿色表示新事件或实质进展，紫色表示已报事件、存量资源或日期未核实的内容。斜纹代表缺少快照。旧记录按条目
        ID 近似去重。
      </p>
      <details key={current.date + repeat + category}>
        <summary>
          核对{repeat ? "已报及存量" : "新增与进展"}的 {rows.length} 条明细
        </summary>
        <Rows stories={rows} />
      </details>
    </section>
  );
}
