import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { archiveResults, categoryFeed, isJobResource } from "../data/feed";
import { Rows, useRadar } from "./shared";
export function Career() {
  const { items } = useRadar();
  const [tab, set] = useState(0),
    [q, search] = useState("");
  const jobs = categoryFeed(items, "jobs", false);
  const groups = [
    jobs.filter((s) => !isJobResource(s)),
    categoryFeed(jobs, "jobs", true),
    jobs.filter(isJobResource),
  ];
  const query = encodeURIComponent(q.trim() || "Software Engineer Intern");
  return (
    <>
      <div className="strip">
        <h2>职业中心</h2>
      </div>
      <div className="box">
        <div className="links">
          <a
            className="primary"
            href="https://uci.joinhandshake.com/"
            target="_blank"
            rel="noreferrer"
          >
            UCI Handshake <ExternalLink size={16} />
          </a>
          <a
            className="borderBtn"
            href={
              "https://www.linkedin.com/jobs/search/?keywords=" +
              query +
              "&location=Los%20Angeles%2C%20California%2C%20United%20States"
            }
            target="_blank"
            rel="noreferrer"
          >
            LinkedIn · 洛杉矶 <ExternalLink size={16} />
          </a>
        </div>
        <p className="muted">
          以上为外部入口，可能需要登录。LinkedIn
          使用下方关键词，默认搜索软件工程实习。
        </p>
      </div>
      <div className="filters">
        {["全部岗位", "符合条件", "科研资源"].map((label, i) => (
          <button
            className="borderBtn"
            aria-pressed={tab === i}
            key={i}
            onClick={() => set(i)}
          >
            {label} {groups[i].length}
          </button>
        ))}
        <input
          type="search"
          value={q}
          onChange={(e) => search(e.target.value)}
          placeholder="搜索岗位或资源"
        />
      </div>
      <p className="muted">
        按地区和职级初筛。请在原帖核实开放状态与申请条件。
      </p>
      <Rows stories={archiveResults(groups[tab], q, "all", "recommended")} />
    </>
  );
}
