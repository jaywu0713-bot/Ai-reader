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
  aiCandidate,
  careerRank,
  focusOf,
  platform,
  linkedinUrl,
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
    [direction, setDirection] = useState("ai"),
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
  for (const [id, item] of originals) {
    const current = snapshotJob(item);
    const existing = known.get(id);
    known.set(
      id,
      existing
        ? {
            ...existing,
            focus: current.focus,
            deadline: current.deadline || existing.deadline,
          }
        : current,
    );
  }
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
    setDirection("ai");
    hide(false);
  }
  const filtered = all.filter(
    (j) =>
      (!source ||
        source === platform(j) ||
        (source === "LinkedIn" && linkedinUrl(j))) &&
      (!eligible || fits(j)) &&
      (!active || !expired(j)) &&
      inRegion(j, region) &&
      [
        label(j),
        j.company,
        j.city,
        j.level,
        j.description,
        j.mode,
        j.source,
        aiCandidate(j) ? "AI" : "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const groups = [
    { id: "ai", label: "AI 推荐", jobs: filtered.filter(aiCandidate) },
    {
      id: "bachelor",
      label: "明确接受本科",
      jobs: filtered.filter(
        (j) => aiCandidate(j) && focusOf(j).education === "bachelor",
      ),
    },
    { id: "all", label: "全部方向", jobs: filtered },
  ];
  const visible = groups
    .find((g) => g.id === direction)!
    .jobs.map((j) => ({ j, ...matchSkills(j, owned) }))
    .sort(
      (a, b) =>
        Number(expired(a.j)) - Number(expired(b.j)) ||
        careerRank(b.j) - careerRank(a.j) ||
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
        <h2>AI Career Radar</h2>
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
              <div className="focusTabs" role="group" aria-label="岗位方向">
                {groups.map((g) => (
                  <button
                    key={g.id}
                    aria-pressed={direction === g.id}
                    onClick={() => setDirection(g.id)}
                  >
                    {g.label} <b>{g.jobs.length}</b>
                  </button>
                ))}
              </div>
              <p className="focusHint">
                AI
                推荐优先显示明确接受本科生的实习，其次为学历待核实的岗位。仅限研究生的岗位可在「全部方向」查看。
              </p>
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
                    if (e.target.value === "远程") {
                      limit(false);
                      setDirection("all");
                    }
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
                  {[
                    ...new Set(
                      all.flatMap((j) =>
                        linkedinUrl(j)
                          ? [platform(j), "LinkedIn"]
                          : [platform(j)],
                      ),
                    ),
                  ].map((x) => (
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
                const focus = focusOf(j);
                return (
                  <article className="position" key={j.id}>
                    <div className="jobLine">
                      <span>
                        {j.company || "公司未知"} · {platform(j)}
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
                    <div className="jobBadges">
                      <span>
                        {
                          {
                            ai: "AI 岗位",
                            applied: "AI 相关职责或技能",
                            related: "技术相关",
                            other: "其他方向",
                          }[focus.track]
                        }
                      </span>
                      <span data-degree={focus.education}>
                        {
                          {
                            bachelor: "学历符合本科在读",
                            graduate: "研究生要求",
                            unknown: "学历待核实",
                          }[focus.education]
                        }
                      </span>
                    </div>
                    {focus.track === "applied" && (
                      <p className="evidence">AI 相关 · {focus.ai_evidence}</p>
                    )}
                    {focus.degree_evidence && (
                      <p className="evidence">
                        学历原文 · {focus.degree_evidence}
                      </p>
                    )}
                    {focus.restrictions && (
                      <p className="evidence">
                        资格提示 · {focus.restrictions}
                      </p>
                    )}
                    {linkedinUrl(j) && (
                      <a
                        className="discovery"
                        href={linkedinUrl(j)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        LinkedIn 职位线索 <ExternalLink size={14} /> ·
                        请以雇主官网为准
                      </a>
                    )}
                    <p className={expired(j) ? "late" : "muted"}>
                      {expired(j)
                        ? "已截止 "
                        : j.deadline
                          ? "截止 "
                          : "截止日期未知"}
                      {j.deadline} ·{" "}
                      {j.verified
                        ? "核实于 " + j.verified
                        : item
                          ? "收录于 " + item.collected_at.slice(0, 10)
                          : "尚未核实"}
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
                  暂无符合条件的岗位　
                  {direction !== "all" && (
                    <button onClick={() => setDirection("all")}>
                      查看全部方向 ·{" "}
                    </button>
                  )}
                  <button onClick={reset}>重置筛选</button>
                </div>
              )}
              <p className="muted">
                覆盖大洛杉矶和橙县，含多地可选岗位。同类岗位按技能匹配度排序。学籍、毕业时间、工作许可及开放状态请以原帖为准。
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
                      query.trim() || "AI OR Machine Learning OR LLM Intern",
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
              if (changes.some((j) => !aiCandidate(j))) setDirection("all");
              view("岗位库");
            } else alert("存储失败，请检查本地空间。");
          }}
        />
      )}
    </div>
  );
}
