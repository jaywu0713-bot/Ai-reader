import { useMemo, useState } from "react";
import { getItemHeadline } from "../config/categories";
import {
  coreModels,
  evidenceLabel,
  modelFamilies,
  modelUpdates,
  statusLabels,
} from "../data/feed";
import { useRadar } from "./shared";

export function Models({ featured }: { featured?: string }) {
  const { items, data, open } = useRadar();
  const [model, setModel] = useState(""),
    [topic, setTopic] = useState(""),
    [past, showPast] = useState(false);
  const [limit, expand] = useState(6);
  const all = useMemo(
    () => modelUpdates(items, data.generated_at, true),
    [items, data.generated_at],
  );
  const active = useMemo(
    () => modelUpdates(items, data.generated_at, false),
    [items, data.generated_at],
  );
  const families = [...new Set([...coreModels, ...all.flatMap(modelFamilies)])];
  const topics = [...new Set(all.map((x) => x.event?.topic).filter(Boolean))];
  const selected = (past ? all : active).filter(
    (item) =>
      (!model || modelFamilies(item).includes(model)) &&
      (!topic || item.event?.topic === topic),
  );
  const hasLead = selected.some((x) => x.id === featured);
  const rows = selected.filter((x) => x.id !== featured);
  return (
    <section aria-label="模型动态">
      <div className="strip">
        <div className="row">
          <h2>模型动态</h2>
          <span className="counts">{selected.length} 条</span>
        </div>
        <button
          className="borderBtn"
          aria-pressed={past}
          onClick={() => {
            showPast(!past);
            expand(6);
          }}
        >
          {past ? "只看本期进展" : "含近期旧闻"}
        </button>
      </div>
      <div className="modelFilters">
        <div role="group" aria-label="模型系列">
          {["", ...families].map((name) => (
            <button
              key={name}
              aria-pressed={model === name}
              onClick={() => {
                setModel(name);
                expand(6);
              }}
            >
              {name || "全部"}
            </button>
          ))}
        </div>
        {topics.length > 0 && (
          <select
            aria-label="模型动态主题"
            value={topic}
            onChange={(e) => {
              setTopic(e.target.value);
              expand(6);
            }}
          >
            <option value="">全部主题</option>
            {topics.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        )}
      </div>
      {past && (
        <p className="muted">
          本期情报库内近 30 天发布的模型消息，往期快照可在
          <a href="#analytics">趋势分析</a>查看。
        </p>
      )}
      {hasLead && (
        <button className="leadLink" onClick={() => window.scrollTo(0, 0)}>
          返回顶部查看已展示的头条 ↑
        </button>
      )}
      {!!rows.length && (
        <div className="modelUpdates">
          {rows.slice(0, limit).map((item) => (
            <button key={item.id} onClick={() => open(item)}>
              <span>
                {[
                  item.published_at?.slice(5, 10),
                  item.event && statusLabels[item.event.status],
                  evidenceLabel(item),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              <strong>{getItemHeadline(item)}</strong>
              {item.event?.delta &&
                item.event.delta !== getItemHeadline(item) && (
                  <small>{item.event.delta}</small>
                )}
              <em>
                {[
                  modelFamilies(item).join(" / "),
                  item.event?.topic,
                  item.source_id,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </em>
            </button>
          ))}
        </div>
      )}
      {!selected.length && (
        <p className="muted">
          {past
            ? "当前筛选下没有可核实日期的模型消息。"
            : "本期没有符合筛选条件的新进展。"}
        </p>
      )}
      {rows.length > limit && (
        <button className="borderBtn" onClick={() => expand(limit + 6)}>
          更多模型动态（{rows.length - limit}）
        </button>
      )}
    </section>
  );
}
