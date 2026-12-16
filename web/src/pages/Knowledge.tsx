import { useState } from "react";
import { Download } from "lucide-react";
import { markdown, identity } from "../data/library";
import { getItemHeadline } from "../config/categories";
import { Tile, useRadar } from "./shared";
export function Knowledge() {
  const { lib } = useRadar(),
    [tab, set] = useState(0),
    [q, search] = useState("");
  const entries = Object.values(lib).sort((a, b) =>
    tab === 4 ? b.read - a.read : b.updated - a.updated,
  );
  const groups = [
    entries.filter((e) => e.saved || e.later || e.tags || e.note),
    entries.filter((e) => e.saved),
    entries.filter((e) => e.later),
    entries.filter((e) => e.note || e.tags),
    entries.filter((e) => e.read),
  ];
  const results = groups[tab].filter((e) =>
    [getItemHeadline(e.story), e.story.title, e.tags, e.note]
      .join(" ")
      .toLowerCase()
      .includes(q.trim().toLowerCase()),
  );
  function download() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([markdown(results)], { type: "text/markdown;charset=utf-8" }),
    );
    a.download = "AI-Radar.md";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  }
  return (
    <>
      <div className="strip">
        <h2>知识库</h2>
        <button
          className="borderBtn"
          disabled={!results.length}
          onClick={download}
        >
          <Download size={16} />
          导出 Markdown
        </button>
      </div>
      <div className="columns">
        <aside>
          {["我的资料", "我的收藏", "学习清单", "笔记与标签", "阅读历史"].map(
            (name, i) => (
              <button key={i} onClick={() => set(i)} aria-pressed={tab === i}>
                {name}
                <small>{groups[i].length}</small>
              </button>
            ),
          )}
        </aside>
        <section>
          <div className="filters">
            <input
              type="search"
              placeholder="搜索标题、笔记或标签"
              value={q}
              onChange={(e) => search(e.target.value)}
            />
            <span className="muted">仅存于本浏览器 · 导出当前结果</span>
          </div>
          {results.map((e) => (
            <div key={identity(e.story)}>
              <Tile s={e.story} />
              {(e.note || e.tags) && (
                <p className="memo">
                  {e.tags && <b>{e.tags}　</b>}
                  {e.note}
                </p>
              )}
            </div>
          ))}
          {!results.length && (
            <div className="empty">
              {q
                ? "没有符合条件的资料"
                : "阅读时点收藏、加入学习清单或写下笔记，就能在这里找回。"}{" "}
              <a href="#explore">浏览情报 →</a>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
