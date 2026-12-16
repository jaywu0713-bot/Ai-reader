import { useEffect, useRef, useState, type ReactNode } from "react";
import { X, BookOpen } from "lucide-react";
import { identity, type Story } from "../data/library";
import { Rows, Save, useRadar } from "../pages/shared";
import { archiveResults } from "../data/feed";
import { DetailPanel } from "./DetailPanel";
import { ModuleDigestCard } from "./ModuleDigestCard";
export function Overlay({
  title,
  close,
  children,
  kind = "",
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  kind?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      aria-label={title}
      className={kind}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div>{children}</div>
    </dialog>
  );
}
export function SearchBox({ close }: { close: () => void }) {
  const { items, briefs, open } = useRadar(),
    [q, set] = useState("");
  const [limit, more] = useState(24);
  const results = archiveResults(
    [...items, ...briefs],
    q,
    "all",
    "recommended",
  );
  return (
    <Overlay title="全局搜索" close={close}>
      <div className="tools">
        <input
          autoFocus
          type="search"
          placeholder="搜索情报、综述和岗位"
          value={q}
          onChange={(e) => {
            set(e.target.value);
            more(24);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing && results[0])
              open(results[0]);
          }}
        />
        <button className="icon" onClick={close} aria-label="关闭搜索">
          <X />
        </button>
      </div>
      <div className="results">
        <p className="muted">{results.length} 条结果 · 回车打开第一条</p>
        <Rows stories={results.slice(0, limit)} />
        {limit < results.length && (
          <button className="borderBtn" onClick={() => more(limit + 24)}>
            加载更多（{limit} / {results.length}）
          </button>
        )}
      </div>
    </Overlay>
  );
}
export function Reader({
  story: s,
  close,
}: {
  story: Story;
  close: () => void;
}) {
  const { data, ask, lib, change, warning } = useRadar(),
    entry = lib[identity(s)];
  const [edit, toggle] = useState(!!entry?.tags || !!entry?.note);
  return (
    <Overlay title="阅读详情" close={close}>
      {warning && <p role="alert">本次更改仅暂存于页面，请先导出资料。</p>}
      <div className="tools">
        <Save s={s} wide />
        <button
          className="quiet"
          aria-pressed={!!entry?.later}
          onClick={() => change(s, { later: !entry?.later })}
        >
          <BookOpen size={16} />
          {entry?.later ? "已加入" : "学习清单"}
        </button>
        <button
          className="quiet"
          aria-expanded={edit}
          onClick={() => toggle(!edit)}
        >
          笔记
        </button>
        <button className="icon" aria-label="关闭详情" onClick={close}>
          <X size={19} />
        </button>
      </div>
      {edit && (
        <div className="notes">
          <textarea
            rows={3}
            aria-label="笔记"
            placeholder="写下笔记，自动保存在本机"
            value={entry?.note || ""}
            onChange={(e) => change(s, { note: e.target.value })}
          />
          <input
            aria-label="标签"
            placeholder="标签，用逗号分隔"
            value={entry?.tags || ""}
            onChange={(e) => change(s, { tags: e.target.value })}
          />
        </div>
      )}
      {s.digest ? (
        <ModuleDigestCard
          digest={s.digest}
          glossary={data.glossary || []}
          onAskAI={() => ask(s)}
        />
      ) : (
        <DetailPanel
          item={s}
          glossary={data.glossary || []}
          onAskAI={() => ask(s)}
        />
      )}
    </Overlay>
  );
}
