import { Trend } from "./Trend";
import { CATEGORY_META } from "../config/categories";
import { HealthView } from "../components/HealthView";
import { tint } from "../components/Artwork";
import { useRadar } from "./shared";
export function Analytics() {
  const { items, briefs, data, light, read } = useRadar();
  const groups = Object.values(CATEGORY_META)
    .map((m) => ({ ...m, n: items.filter((s) => s.category === m.id).length }))
    .sort((a, b) => b.n - a.n);
  return (
    <>
      <div className="strip">
        <h2>趋势分析</h2>
        <span className="muted">{data.generated_at.slice(0, 10)}</span>
      </div>
      <Trend />
      <div className="metrics">
        {[
          ["本期收录", data.stats.total_items],
          ["可读明细", items.length],
          ["AI 分析", items.filter((s) => s.analysis).length],
          ["栏目综述", briefs.length],
          ["已读明细", items.filter(read).length],
        ].map(([k, v]) => (
          <div key={k} className="box">
            {k}
            <strong>{v}</strong>
          </div>
        ))}
      </div>
      <div className="box">
        <h3>可读明细分布</h3>
        {groups.map((m) => (
          <div key={m.id} className="bar">
            <m.icon size={16} />
            {m.label}
            <div>
              <div
                style={{
                  width: (100 * m.n) / (items.length || 1) + "%",
                  background: tint(m.id, light),
                }}
              />
            </div>
            {m.n}
          </div>
        ))}
      </div>
      <HealthView entries={data.source_health} />
    </>
  );
}
