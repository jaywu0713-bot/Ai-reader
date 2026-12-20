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
import { dailyHighlights, evidenceLabel, modelFamilies } from "../data/feed";
import { Models } from "./Models";
export function Home() {
  const { data, items, light, open, ask } = useRadar();
  const ranked = useMemo(
    () => dailyHighlights(items, data.generated_at),
    [items, data.generated_at],
  );
  const slides = ranked.slice(0, 3);
  const [index, setIndex] = useState(0),
    [list, setList] = useState(false);
  const s = slides[index];
  // A model in the hero already appears in the model panel. Don't also repeat
  // it further down the homepage as a category preview.
  const picks = ranked.filter((x) => x !== s && !modelFamilies(x).length);
  if (!s)
    return (
      <>
        <section className="box">
          <h2>本期没有需要优先阅读的消息</h2>
          <p className="muted">
            你可以跳过本期，或<a href="#explore">查看全部情报 →</a>
          </p>
        </section>
        <Models />
      </>
    );
  const move = (delta: number) =>
    setIndex((index + delta + slides.length) % slides.length);
  return (
    <>
      <section
        className="hero"
        id="featured"
        style={{ "--tint": tint(s.category, light) } as CSSProperties}
      >
        <div className="lead">
          <div className="meta">
            <Radio size={19} />
            {s.event?.status === "update" ? "新进展" : "本期头条"}
            <i />
            <span>{CATEGORY_META[s.category].label}</span>
          </div>
          <h1 aria-live="polite">{getItemHeadline(s)}</h1>
          <p>{getItemSummary(s)}</p>
          <div className="source">
            {evidenceLabel(s)} · {s.source_id} · {s.published_at?.slice(0, 10)}
          </div>
          <div className="actions">
            <button className="primary" onClick={() => open(s)}>
              阅读详情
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
      <Models featured={s.id} />
      {picks.length > 0 && (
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
            {picks.slice(0, 6).map((x) => (
              <Tile s={x} key={x.id} card={!list} />
            ))}
          </section>
        </>
      )}
      <div className="strip">
        <h2>{picks.length > 6 ? "更多进展" : "情报库"}</h2>
        <a href="#explore">全部情报 →</a>
      </div>
      {picks.length > 6 && <Rows stories={picks.slice(6, 11)} />}
    </>
  );
}
