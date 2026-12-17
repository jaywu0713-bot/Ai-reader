import { useState } from "react";
import {
  ExternalLink,
  Plus,
  SlidersHorizontal,
  Columns3,
  Search,
  ArrowUpRight,
} from "lucide-react";
import { JobImport } from "../components/JobImport";
import { archiveResults, isJobResource } from "../data/feed";
import {
  skills,
  matchSkills,
  stages,
  snapshotJob,
  expired,
  inRegion,
  fits,
  type Stage,
  type Job,
} from "../data/jobs";
import { Rows, useRadar, Save } from "./shared";
import "./career.css";
import { type Personal, careerKey, loadCareer } from "../data/jobs";
const label = (j: Job) =>
  j.title.trim() || j.source + " #" + j.id.split(":")[1];
export function Career() {
  const [expanded, expand] = useState(false);
  const { items, open } = useRadar();
  const [personal, set] = useState(loadCareer),
    [warning, warn] = useState(false);
  const [tab, view] = useState("岗位库"),
    [query, search] = useState(""),
    [region, locate] = useState(""),
    [source, filter] = useState("");
  const [eligible, limit] = useState(true),
    [active, hide] = useState(false),
    [edit, dialog] = useState<Job | null | undefined>(),
    [drag, grab] = useState("");
  const { owned, jobs } = personal;
  function persist(next: Personal) {
    try {
      localStorage.setItem(careerKey, JSON.stringify(next));
      warn(false);
      set(next);
      return true;
    } catch {
      warn(true);
      return false;
    }
  }
  const feed = items.filter((i) => i.category === "jobs");
  const resources = feed.filter(isJobResource);
  const originals = new Map(
    feed.filter((i) => !isJobResource(i)).map((i) => [snapshotJob(i).id, i]),
  );
  const known = new Map(jobs.map((j) => [j.id, j]));
  for (const [id, item] of originals)
    if (!known.has(id)) known.set(id, snapshotJob(item));
  const all = [...known.values()],
    tracked = all.filter((j) => j.stage);
  function save(changes: Job[]) {
    const ids = new Set(changes.map((j) => j.id));
    return persist({
      owned,
      jobs: [...changes, ...jobs.filter((j) => !ids.has(j.id))],
    });
  }
  function move(j: Job, stage?: Stage) {
    save([{ ...j, stage }]);
  }
  function stagePicker(j: Job) {
    return (
      <select
        aria-label={"投递进度 · " + label(j)}
        value={j.stage || ""}
        onChange={(e) =>
          move(j, (e.target.value || undefined) as Stage | undefined)
        }
      >
        <option value="">{j.stage ? "移出看板" : "＋ 加入看板"}</option>
        {stages.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
    );
  }
  function reset() {
    search("");
    locate("");
    filter("");
    limit(true);
    hide(false);
  }
  const visible = all
    .filter(
      (j) =>
        (!source || source === j.source) &&
        (!eligible || fits(j)) &&
        (!active || !expired(j)) &&
        inRegion(j, region) &&
        [label(j), j.company, j.city, j.level, j.description, j.mode, j.source]
          .join(" ")
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    )
    .map((j) => ({ j, ...matchSkills(j, owned) }))
    .sort(
      (a, b) =>
        Number(expired(a.j)) - Number(expired(b.j)) ||
        (b.percent ?? -1) - (a.percent ?? -1),
    );
  const tabs = [
    ["岗位库", visible.length],
    ["投递看板", tracked.length],
    ["科研资源", resources.length],
  ] as const;
  return (
    <div className="career">
      <div className="strip">
        <h2>职业中心</h2>
        <button className="primary" onClick={() => dialog(null)}>
          <Plus size={17} />
          导入岗位
        </button>
      </div>
      <div className="jobLine jobTabs">
        {tabs.map(([name, n]) => (
          <button
            key={name}
            aria-pressed={tab === name}
            onClick={() => {
              view(name);
              reset();
            }}
          >
            {name}
            <small>{n}</small>
          </button>
        ))}
      </div>
      {warning && (
        <p role="alert">
          浏览器无法保存，修改未生效。请检查站点存储权限和空间。
        </p>
      )}
      {tab === "投递看板" ? (
        <>
          <div className="jobLine guidance">
            <Columns3 size={16} />
            拖动卡片或选择阶段，仅记录本机进度，不会发送申请。
          </div>
          <div className="board">
            {stages.map((stage) => {
              const list = tracked.filter((j) => j.stage === stage);
              return (
                <section
                  key={stage}
                  onDragOver={(e) => {
                    if (drag) e.preventDefault();
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const j = known.get(drag);
                    if (j) move(j, stage);
                    grab("");
                  }}
                >
                  <h3>
                    {stage}
                    <span>{list.length}</span>
                  </h3>
                  {list.map((j) => (
                    <article
                      key={j.id}
                      draggable
                      onDragStart={(e) => {
                        grab(j.id);
                        e.dataTransfer.setData("text/plain", j.id);
                      }}
                      onDragEnd={() => grab("")}
                    >
                      <small>{j.company || j.source}</small>
                      <a href={j.url} target="_blank" rel="noreferrer">
                        {label(j)} <ArrowUpRight size={15} />
                      </a>
                      <p className={expired(j) ? "late" : "muted"}>
                        {expired(j)
                          ? "已截止"
                          : j.deadline
                            ? "截止 " + j.deadline
                            : j.city || "地点未知"}
                      </p>
                      {stagePicker(j)}
                    </article>
                  ))}
                  {!list.length && <div className="vacant">暂无岗位</div>}
                </section>
              );
            })}
          </div>
          {!tracked.length && (
            <button className="borderBtn" onClick={() => view("岗位库")}>
              从岗位库加入 →
            </button>
          )}
        </>
      ) : tab === "科研资源" ? (
        <>
          <div className="filters">
            <input
              type="search"
              value={query}
              placeholder="搜索科研资源"
              onChange={(e) => search(e.target.value)}
            />
          </div>
          <Rows
            stories={archiveResults(resources, query, "all", "recommended")}
          />
        </>
      ) : (
        <>
          <div className="jobSplit">
            <section>
              <div className="filters">
                <label className="jobLine">
                  <Search size={16} />
                  <input
                    type="search"
                    placeholder="搜索岗位、公司或技能"
                    value={query}
                    onChange={(e) => search(e.target.value)}
                  />
                </label>
                <select
                  aria-label="地区"
                  value={region}
                  onChange={(e) => {
                    locate(e.target.value);
                    if (e.target.value === "远程") limit(false);
                  }}
                >
                  <option value="">全部地区</option>
                  {["大洛杉矶", "Irvine", "远程"].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
                <select
                  aria-label="岗位来源"
                  value={source}
                  onChange={(e) => filter(e.target.value)}
                >
                  <option value="">全部来源</option>
                  {[...new Set(all.map((j) => j.source))].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </div>
              <div className="jobLine refiners">
                <button
                  aria-pressed={eligible}
                  onClick={() => {
                    if (region === "远程") locate("");
                    limit(!eligible);
                  }}
                >
                  <SlidersHorizontal size={15} />
                  洛杉矶周边实习
                </button>
                <button aria-pressed={active} onClick={() => hide(!active)}>
                  隐藏已截止
                </button>
                <span>{visible.length} 个岗位</span>
              </div>
              {visible.map(({ j, hit, missing, percent }) => {
                const item = originals.get(j.id);
                return (
                  <article className="position" key={j.id}>
                    <div className="jobLine">
                      <span>
                        {j.source} · {j.company || "公司未知"}
                      </span>
                      {item && <Save s={item} />}
                    </div>
                    <h3>
                      <a href={j.url} target="_blank" rel="noreferrer">
                        {label(j)} <ExternalLink size={16} />
                      </a>
                    </h3>
                    <p>
                      {[
                        j.city || "地点未知",
                        j.mode || "工作方式未知",
                        j.level || "类型未知",
                      ].join(" · ")}
                    </p>
                    <p className={expired(j) ? "late" : "muted"}>
                      {expired(j)
                        ? "已截止 "
                        : j.deadline
                          ? "截止 "
                          : "截止日期未知"}
                      {j.deadline} ·{" "}
                      {j.verified ? "核实于 " + j.verified : "尚未核实"}
                    </p>
                    <div className="overlap">
                      {percent === null ? (
                        "未识别到技能，请编辑并补充岗位要求"
                      ) : (
                        <>
                          <strong>
                            {owned.length
                              ? "技能匹配 " + percent + "%"
                              : "选择个人技能后计算匹配度"}
                          </strong>
                          {hit.length > 0 && (
                            <span>命中 · {hit.join("、")}</span>
                          )}
                          {missing.length > 0 && (
                            <span>
                              {owned.length ? "待补充" : "岗位技能"} ·{" "}
                              {missing.join("、")}
                            </span>
                          )}
                        </>
                      )}
                    </div>
                    {j.description && (
                      <details>
                        <summary>岗位描述</summary>
                        <p>{j.description}</p>
                      </details>
                    )}
                    <div className="jobLine operations">
                      {stagePicker(j)}
                      <button onClick={() => dialog(j)}>编辑</button>
                      {item ? (
                        <button onClick={() => open(item)}>情报详情</button>
                      ) : (
                        <button
                          onClick={() => {
                            if (confirm("删除本地岗位及投递记录？"))
                              persist({
                                owned,
                                jobs: jobs.filter((x) => x.id !== j.id),
                              });
                          }}
                        >
                          删除
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
              {!visible.length && (
                <div className="empty">
                  未找到岗位　<button onClick={reset}>重置筛选</button>
                </div>
              )}
              <p className="muted">
                按技能覆盖率排序。默认仅显示大洛杉矶和橙县实习。关闭筛选可查看其他导入记录，开放状态以原帖为准。
              </p>
            </section>
            <section className="jobSide">
              <div className="box">
                <h3>
                  我的技能 <small>{owned.length} 已选</small>
                </h3>
                <p>
                  勾选已掌握的技能。匹配度为标题和描述中识别出的技能里，你已掌握的比例。
                </p>
                <div className="pills" data-expanded={expanded}>
                  {skills.map((s) => (
                    <button
                      key={s}
                      aria-pressed={owned.includes(s)}
                      onClick={() =>
                        persist({
                          jobs,
                          owned: owned.includes(s)
                            ? owned.filter((x) => x !== s)
                            : [...owned, s],
                        })
                      }
                    >
                      {s}
                    </button>
                  ))}
                </div>
                <button
                  className="skillToggle"
                  aria-expanded={expanded}
                  onClick={() => expand(!expanded)}
                >
                  {expanded ? "收起技能" : "展开全部技能"}
                </button>
              </div>
              <div className="box">
                <h3>寻找新岗位</h3>
                <a
                  href="https://uci.joinhandshake.com/"
                  target="_blank"
                  rel="noreferrer"
                >
                  UCI Handshake <ArrowUpRight size={16} />
                </a>
                <a
                  href={
                    "https://www.linkedin.com/jobs/search/?keywords=" +
                    encodeURIComponent(
                      query.trim() || "Software Engineer Intern",
                    ) +
                    "&location=Los%20Angeles%2C%20California&f_E=1&distance=50"
                  }
                  target="_blank"
                  rel="noreferrer"
                >
                  LinkedIn · 洛杉矶实习 <ArrowUpRight size={16} />
                </a>
                <p>
                  在平台打开岗位，复制原帖链接到「导入岗位」。仅存本机，可能需学校账号登录。
                </p>
              </div>
            </section>
          </div>
        </>
      )}
      {edit !== undefined && (
        <JobImport
          known={known}
          editing={edit || undefined}
          close={() => dialog(undefined)}
          save={(changes) => {
            if (save(changes.map((j) => ({ ...j, eligible: undefined })))) {
              dialog(undefined);
              reset();
              if (changes.some((j) => !fits(j))) limit(false);
              view("岗位库");
            } else alert("存储失败，请检查本地空间。");
          }}
        />
      )}
    </div>
  );
}
