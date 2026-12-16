import { useState } from "react";
import { X, ExternalLink } from "lucide-react";
import { Overlay } from "./Overlay";
import {
  levelFrom,
  posting,
  parseImports,
  today,
  type Job,
} from "../data/jobs";

export function JobImport({
  known,
  editing,
  save,
  close,
}: {
  known: Map<string, Job>;
  editing?: Job;
  save: (jobs: Job[]) => void;
  close: () => void;
}) {
  const [raw, input] = useState(""),
    [drafts, set] = useState<Job[]>(editing ? [editing] : []),
    [info, msg] = useState("");
  function fromHTML(html: string) {
    // Template contents are inert. Only copy link text and URLs into the preview.
    const template = document.createElement("template");
    template.innerHTML = html;
    const rows = Array.from(
      template.content.querySelectorAll("a[href]"),
      (a) => ({
        title: (a.textContent || "").trim(),
        url: a.getAttribute("href"),
      }),
    );
    const candidate = JSON.stringify(
      rows.filter((r) => r.url && posting(r.url)),
    );
    return parseImports(candidate).jobs.length ? candidate : "";
  }
  function preview() {
    try {
      const { jobs, ignored } = parseImports(
        /<a\s/i.test(raw) ? fromHTML(raw) || raw : raw,
      );
      const fresh = jobs.filter((j) => !known.has(j.id));
      if (!jobs.length)
        return msg("没有识别到职位，请打开具体岗位并复制 HTTPS 原帖链接。");
      const n = ignored + jobs.length - fresh.length;
      msg(
        n ? "已跳过 " + n + " 个重复或无效链接。已有岗位可在列表中编辑。" : "",
      );
      set(fresh);
    } catch {
      msg("JSON 格式有误，请检查文件或直接粘贴岗位链接。");
    }
  }
  const title = editing ? "编辑岗位" : "导入岗位";
  return (
    <Overlay title={title} close={close} kind="jobDialog">
      <div className="tools">
        <h2>{title}</h2>
        <button className="icon" aria-label="关闭导入" onClick={close}>
          <X size={19} />
        </button>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (drafts.length) save(drafts);
          else preview();
        }}
      >
        {!drafts.length && (
          <>
            <p>
              粘贴 LinkedIn 或 Handshake
              岗位链接、含链接的职位提醒，或选择扩展导出的
              JSON。可一次导入多个岗位。
            </p>
            <textarea
              aria-label="岗位链接或职位提醒"
              rows={5}
              value={raw}
              onPaste={(e) => {
                const html = e.clipboardData.getData("text/html");
                if (!html || raw.trim()) return;
                const links = fromHTML(html);
                if (links) {
                  e.preventDefault();
                  input(links);
                  msg("已提取提醒中的链接，请点击预览。");
                }
              }}
              onChange={(e) => {
                input(e.target.value);
                msg("");
              }}
              placeholder="https://www.linkedin.com/jobs/view/…"
            />
            <input
              type="file"
              accept=".json,.txt,.html"
              aria-label="读取岗位文件"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                try {
                  input(await file.text());
                  msg("");
                } catch {
                  msg("文件读取失败");
                }
              }}
            />
            <p className="muted">
              只在本机识别链接，不访问账号。登录后才能查看的岗位，请从原帖补充标题和技能要求。
            </p>
          </>
        )}
        {info && <p role="status">{info}</p>}
        {drafts.map((d, i) => {
          function update(p: Partial<Job>) {
            set((prev) => prev.map((j, k) => (k === i ? { ...j, ...p } : j)));
          }
          return (
            <fieldset key={d.id}>
              <div className="jobLine">
                <a href={d.url} target="_blank" rel="noreferrer">
                  {d.source} · 查看原帖 <ExternalLink size={14} />
                </a>
                {!editing && (
                  <button
                    type="button"
                    onClick={() => set(drafts.filter((x) => x.id !== d.id))}
                  >
                    跳过
                  </button>
                )}
              </div>
              <label>
                职位名称
                <input
                  maxLength={250}
                  placeholder={d.source + " #" + d.id.split(":")[1]}
                  value={d.title}
                  onChange={(e) =>
                    update({
                      title: e.target.value,
                      level:
                        !d.level || d.level === levelFrom(d.title)
                          ? levelFrom(e.target.value)
                          : d.level,
                    })
                  }
                />
              </label>
              <div className="jobFields">
                {(["company", "city"] as const).map((k) => (
                  <label key={k}>
                    {k === "company" ? "公司" : "城市"}
                    <input
                      maxLength={160}
                      placeholder="未知"
                      value={d[k]}
                      onChange={(e) => update({ [k]: e.target.value })}
                    />
                  </label>
                ))}
                {(["mode", "level"] as const).map((k) => (
                  <label key={k}>
                    {k === "mode" ? "工作方式" : "岗位类型"}
                    <select
                      value={d[k]}
                      onChange={(e) => update({ [k]: e.target.value })}
                    >
                      <option value="">未知</option>
                      {(k === "mode"
                        ? ["现场", "混合", "远程"]
                        : ["实习", "校招 / 初级", "资深", "其他"]
                      ).map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  </label>
                ))}
                <label>
                  截止日期
                  <input
                    type="date"
                    value={d.deadline}
                    onChange={(e) => update({ deadline: e.target.value })}
                  />
                </label>
                <label>
                  上次核实
                  <input
                    type="date"
                    max={today()}
                    value={d.verified}
                    onChange={(e) => update({ verified: e.target.value })}
                  />
                </label>
              </div>
              <label>
                岗位描述与技能要求
                <textarea
                  maxLength={12000}
                  rows={4}
                  placeholder="粘贴原帖要求，例如 Python、SQL、PyTorch"
                  value={d.description}
                  onChange={(e) => update({ description: e.target.value })}
                />
              </label>
            </fieldset>
          );
        })}
        <div className="jobLine">
          <button className="quiet" type="button" onClick={close}>
            取消
          </button>
          <button
            type="submit"
            className="primary"
            disabled={!drafts.length && !raw.trim()}
          >
            {editing
              ? "保存修改"
              : drafts.length
                ? "确认导入 " + drafts.length + " 个岗位"
                : "预览岗位"}
          </button>
        </div>
      </form>
    </Overlay>
  );
}
