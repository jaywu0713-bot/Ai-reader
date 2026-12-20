import { createContext, useContext, type CSSProperties } from "react";
import { Bookmark } from "lucide-react";
import { CATEGORY_META, getItemHeadline } from "../config/categories";
import {
  identity,
  type Story,
  type Library,
  type Entry,
} from "../data/library";
import { isJobResource, statusLabels, evidenceLabel } from "../data/feed";
import { Artwork, tint } from "../components/Artwork";
import type { RadarPayload } from "../types";
export interface Workspace {
  warning: boolean;
  data: RadarPayload;
  items: Story[];
  briefs: Story[];
  light: boolean;
  lib: Library;
  change: (s: Story, p: Partial<Omit<Entry, "story">>) => void;
  open: (s: Story) => void;
  ask: (s?: Story) => void;
  read: (s: Story) => boolean;
}
export const Context = createContext<Workspace | null>(null);
export function useRadar() {
  return useContext(Context)!;
}
export function Save({ s, wide = false }: { s: Story; wide?: boolean }) {
  const { lib, change } = useRadar(),
    saved = !!lib[identity(s)]?.saved;
  const label = saved ? "已收藏" : "收藏";
  return (
    <button
      className={wide ? "quiet save" : "icon save"}
      aria-label={label}
      title={label}
      aria-pressed={saved}
      onClick={() => change(s, { saved: !saved })}
    >
      <Bookmark size={18} />
      {wide && label}
    </button>
  );
}
export function Tile({ s, card = false }: { s: Story; card?: boolean }) {
  const { light, read, open } = useRadar(),
    meta = CATEGORY_META[s.category];
  return (
    <div
      className={card ? "card" : "feedrow"}
      style={{ "--tint": tint(s.category, light) } as CSSProperties}
    >
      <button className="open" onClick={() => open(s)}>
        <span className="tag">
          <meta.icon size={16} />
          {s.digest
            ? meta.label + "综述"
            : isJobResource(s)
              ? "求职资源"
              : s.event
                ? statusLabels[s.event.status]
                : meta.label}
        </span>
        <strong>{getItemHeadline(s)}</strong>
        <span className="source">
          {s.digest
            ? s.digest.citations.length + " 条引用"
            : [evidenceLabel(s), s.source_id].join(" · ")}
          {!card &&
            !s.digest &&
            (s.published_at
              ? " · " + s.published_at.slice(0, 10)
              : " · 发布日期未知")}
          {read(s) && " · 已读"}
        </span>
      </button>
      {card && (
        <div className="art">
          <Artwork category={s.category} light={light} />
        </div>
      )}
      <Save s={s} />
    </div>
  );
}
export function Rows({ stories }: { stories: Story[] }) {
  return stories.length ? (
    <>
      {stories.map((s) => (
        <Tile key={s.id} s={s} />
      ))}
    </>
  ) : (
    <p className="empty">没有符合条件的内容</p>
  );
}
