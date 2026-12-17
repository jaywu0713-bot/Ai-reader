import { useMemo, useState, type CSSProperties } from "react";
import {
  ArrowRight,
  Radio,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  LayoutGrid,
  List,
} from "lucide-react";
import {
  CATEGORY_META,
  getItemHeadline,
  getItemSummary,
} from "../config/categories";
import { Artwork, tint } from "../components/Artwork";
import { Rows, Save, Tile, useRadar } from "./shared";
import { recommendations, modelUpdates } from "../data/feed";
export function Home() {
  const { data, briefs, items, light, open, ask } = useRadar();
  const ranked = useMemo(() => recommendations(items), [items]);
  const updates = useMemo(
    () => modelUpdates(items, data.generated_at),
    [items, data.generated_at],
  );
  const slides = [...briefs];
  for (const item of ranked)
    if (!slides.some((s) => s.category === item.category)) slides.push(item);
  const [index, setIndex] = useState(0),
    [list, setList] = useState(false);
  const s = slides[index];
  if (!s) return <p className="empty">本期暂无可读内容</p>;
  const move = (delta: number) =>
    setIndex((index + delta + slides.length) % slides.length);
  return (
    <>
      <section
        className="hero"
        style={{ "--tint": tint(s.category, light) } as CSSProperties}
      >
        <div className="lead">
          <div className="meta">
            <Radio size={19} />
            本期头条
            <i />
            <span>{CATEGORY_META[s.category].label}</span>
          </div>
          <h1 aria-live="polite">{getItemHeadline(s)}</h1>
          <p>{getItemSummary(s)}</p>
          <div className="actions">
            <button className="primary" onClick={() => open(s)}>
              阅读{s.digest ? "简报" : "详情"}
              <ArrowRight size={18} />
            </button>
            <button className="quiet" onClick={() => ask(s)}>
              <Sparkles size={17} />问 AI
            </button>
            <Save wide s={s} />
          </div>
        </div>
        <div className="visual">
          <Artwork hero category={s.category} light={light} />
        </div>
        {slides.length > 1 && (
          <div className="pager">
            <button
              className="icon"
              aria-label="上一条头条"
              onClick={() => move(-1)}
            >
              <ChevronLeft size={18} />
            </button>
            <b>0{index + 1}</b>
            <div className="meter">
              <span
                style={{ width: ((index + 1) * 100) / slides.length + "%" }}
              />
            </div>
            0{slides.length}
            <button
              className="icon"
              aria-label="下一条头条"
              onClick={() => move(1)}
            >
              <ChevronRight size={18} />
            </button>
          </div>
        )}
      </section>
      {updates.length > 0 && (
        <section aria-label="模型动态">
          <div className="strip">
            <h2>模型动态</h2>
            <span className="counts">近 30 天 · 各团队最新一条</span>
          </div>
          <div className="modelUpdates">
            {updates.map((item) => (
              <button key={item.id} onClick={() => open(item)}>
                <span>
                  {item.published_at?.slice(5, 10)} ·{" "}
                  {item.source_id === "deepseek-news"
                    ? "官方公告"
                    : "Hugging Face 新仓库"}
                </span>
                <strong>{item.title}</strong>
              </button>
            ))}
          </div>
        </section>
      )}
      {slides.length > 1 && (
        <>
          <div className="strip">
            <div className="row">
              <h2>今日精选</h2>
              <span className="counts">{data.generated_at.slice(0, 10)}</span>
            </div>
            <div className="switcher">
              {[LayoutGrid, List].map((Icon, i) => (
                <button
                  key={i}
                  className="icon"
                  aria-label={i ? "列表视图" : "卡片视图"}
                  aria-pressed={list === !!i}
                  onClick={() => setList(!!i)}
                >
                  <Icon size={17} />
                </button>
              ))}
            </div>
          </div>
          <section className={list ? "" : "decks"}>
            {slides
              .filter((x) => x !== s)
              .map((x) => (
                <Tile s={x} key={x.id} card={!list} />
              ))}
          </section>
        </>
      )}
      <div className="strip">
        <h2>值得一读</h2>
        <a href="#explore">全部情报 →</a>
      </div>
      <Rows stories={ranked.filter((x) => !slides.includes(x)).slice(0, 5)} />
    </>
  );
}
