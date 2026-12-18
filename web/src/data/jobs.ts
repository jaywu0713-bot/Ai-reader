import type { JobFocus, RadarItem } from "../types";
export const stages = ["待申请", "已投递", "面试", "Offer"] as const;
export type Stage = (typeof stages)[number];
export type Job = {
  id: string;
  source: string;
  url: string;
  title: string;
  company: string;
  city: string;
  mode: string;
  level: string;
  deadline: string;
  description: string;
  verified: string;
  stage?: Stage;
  eligible?: boolean;
  focus?: JobFocus;
};
export const skills = [
  "Python",
  "SQL",
  "Java",
  "JavaScript",
  "TypeScript",
  "C++",
  "C#",
  "Go",
  "React",
  "Node.js",
  "Git",
  "Docker",
  "AWS",
  "GCP",
  "Azure",
  "PyTorch",
  "TensorFlow",
  "Pandas",
  "Machine Learning",
  "NLP",
  "LLM",
  "RAG",
  "Kubernetes",
  "Linux",
  "Excel",
  "Tableau",
  "Figma",
  "Rust",
  "Spark",
  "FastAPI",
];
const aliases: Record<string, string[]> = {
  "Machine Learning": ["ML", "机器学习"],
  LLM: ["LLMs", "大语言模型"],
  NLP: ["自然语言处理"],
  JavaScript: ["JS"],
  TypeScript: ["TS"],
  "Node.js": ["NodeJS"],
  Kubernetes: ["k8s"],
  Go: ["Golang"],
};
const patterns = skills.map((skill) =>
  [skill, ...(aliases[skill] || [])].map((word) => {
    const safe = word.replace(/[.+]/g, "\\$&");
    return new RegExp(
      "(^|[^a-z0-9_])" + safe + "(?![a-z0-9_])",
      word === "Go" ? "" : "i",
    );
  }),
);
export function matchSkills(
  job: Pick<Job, "title" | "description">,
  owned: string[],
) {
  const text = job.title + " " + job.description;
  const required = skills.filter((_, i) =>
    patterns[i].some((re) => re.test(text)),
  );
  const hit = required.filter((x) => owned.includes(x));
  return {
    hit,
    missing: required.filter((x) => !owned.includes(x)),
    percent: required.length
      ? Math.round((100 * hit.length) / required.length)
      : null,
  };
}
export function posting(url: string) {
  try {
    const u = new URL(url.replaceAll("&amp;", "&"));
    if (u.protocol !== "https:" || u.username || u.password || u.port) return;
    if (/(^|\.)linkedin\.com$/.test(u.hostname)) {
      const id =
        u.pathname.match(
          /^\/(?:comm\/)?jobs\/view\/(?:[^/]*-)?(\d+)\/?$/i,
        )?.[1] ||
        (/^\/jobs(?:\/|$)/.test(u.pathname) &&
          u.searchParams.get("currentJobId"));
      if (id && /^\d+$/.test(id))
        return {
          id: "linkedin:" + id,
          source: "LinkedIn",
          url: "https://www.linkedin.com/jobs/view/" + id + "/",
        };
    }
    if (/(^|\.)joinhandshake\.com$/.test(u.hostname)) {
      const match = u.pathname.match(
        /^\/((?:stu\/|public\/)?jobs|job-search)\/(\d+)\/?$/,
      );
      if (match)
        return {
          id: "handshake:" + match[2],
          source: "Handshake",
          url: u.origin + u.pathname,
        };
    }
  } catch {
    return;
  }
}
export function levelFrom(title: string) {
  if (/\b(intern(ship)?s?|co-op)\b|实习/i.test(title)) return "实习";
  if (/\b(new grad(uate)?|entry[ -]level|junior)\b|校招/i.test(title))
    return "校招 / 初级";
  if (/\b(sr|senior|principal|staff|lead|director)\b/i.test(title))
    return "资深";
  return "";
}
function modeFrom(text: string) {
  return /hybrid|混合/i.test(text)
    ? "混合"
    : /remote|远程/i.test(text)
      ? "远程"
      : /on[ -]?site|现场/i.test(text)
        ? "现场"
        : "";
}
export function snapshotJob(item: RadarItem): Job {
  const city =
    item.job_match?.location ||
    item.summary.match(/^Location:\s*([^|\n]+)/i)?.[1]?.trim() ||
    "";
  return {
    ...(posting(item.original_url) || {
      id: "feed:" + item.original_url,
      source: item.source_id,
      url: item.original_url,
    }),
    title: item.title,
    focus: item.job_match?.focus ?? undefined,
    company:
      item.job_match?.company ||
      (item.source_id.startsWith("greenhouse-")
        ? item.source_id.slice(11)
        : ""),
    city,
    mode: modeFrom(city),
    level: levelFrom(item.title),
    deadline: item.job_match?.focus?.deadline || "",
    description: item.summary.replace(/^Location:[^|\n]*\|?/i, "").trim(),
    verified: "",
    eligible: item.job_match?.eligible,
  };
}
function field(value: unknown, max = 160) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}
export function parseImports(raw: string) {
  const jobs = new Map<string, Job>();
  let ignored = 0;
  function add(record: Record<string, unknown>) {
    const link = posting(field(record.url || record.original_url, 4096));
    if (!link || jobs.has(link.id)) {
      ignored++;
      return;
    }
    const title = field(record.title, 250),
      city = field(record.city || record.location);
    const deadline = field(record.deadline);
    jobs.set(link.id, {
      ...link,
      title,
      company: field(record.company),
      city,
      mode: modeFrom(field(record.mode) || city),
      level: ["校招 / 初级", "资深", "其他", "实习"].includes(
        field(record.level),
      )
        ? field(record.level)
        : levelFrom(title),
      deadline: /^\d{4}-\d\d-\d\d$/.test(deadline) ? deadline : "",
      description: field(
        record.description ||
          (record.source_id === "gmail-job-alerts" ? "" : record.summary),
        12000,
      ),
      verified: "",
    });
  }
  if (/^\s*(?:\{|\[\s*(?:\{|\]))/.test(raw)) {
    const json = JSON.parse(raw);
    for (const row of Array.isArray(json) ? json : [json]) add(row || {});
  } else {
    for (const match of raw.matchAll(/https:\/\/[^\s<>"'，。]+/gi))
      add({ url: match[0].replace(/[).,;]+$/, "") });
  }
  return { jobs: [...jobs.values()], ignored };
}
export function today(date = new Date()) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
}
export function expired(job: Job) {
  return !!job.deadline && job.deadline < today();
}
export function inRegion(job: Job, region: string) {
  if (region === "远程") return job.mode === "远程";
  if (region === "Irvine") return /\birvine\b|尔湾/i.test(job.city);
  if (region === "大洛杉矶")
    return job.city
      .split(/[;|/]|\s+or\s+/i)
      .some(
        (city) =>
          /\b(los angeles|baldwin park|el monte|pasadena|alhambra|arcadia|covina|west covina|monterey park|city of industry|burbank|glendale|santa monica|culver city|el segundo|torrance|long beach|irvine|orange county|costa mesa|newport beach|tustin|santa ana|anaheim|fullerton|hawthorne|playa vista|pomona|woodland hills|west hollywood|carson|lake forest|huntington beach|redondo beach|manhattan beach|marina del rey|inglewood|santa clarita|buena park|garden grove|seal beach|chatsworth|northridge)\b|^\s*LA(?:,\s*CA)?$|洛杉矶|尔湾/i.test(
            city,
          ) &&
          !/,\s*(?!(?:CA|US|California)\b)(?:[A-Z]{2}|Texas|Arizona|Florida|New York|Illinois)\b/i.test(
            city,
          ),
      );
  return true;
}
export function fits(job: Job) {
  return (
    !expired(job) &&
    job.level === "实习" &&
    job.mode !== "远程" &&
    !/\b(remote|sr|senior|staff|lead|principal|director|intern(ship)? (program )?manager)\b|远程/i.test(
      job.title + " " + job.city,
    ) &&
    inRegion(job, "大洛杉矶")
  );
}

export function focusOf(j: Job): JobFocus {
  if (j.focus) return j.focus;
  // Private imports and older snapshots may only have a title. Never infer bachelor access.
  const ai =
    /\b(ai|ml|llms?|machine learning|artificial intelligence|deep learning|computer vision|nlp)\b|人工智能|机器学习/i.test(
      j.title,
    );
  const graduate =
    /\b(ph\.?d|master['’]?s|doctoral|mba)\b|仅限硕博/i.test(j.title) &&
    !/bachelor|undergrad/i.test(j.title);
  return {
    track: ai ? "ai" : "other",
    education: graduate ? "graduate" : "unknown",
    ai_evidence: "",
    degree_evidence: "",
  };
}

export function aiCandidate(j: Job) {
  const f = focusOf(j);
  return (
    (f.track === "ai" || f.track === "applied") && f.education !== "graduate"
  );
}

export function careerRank(j: Job) {
  const f = focusOf(j);
  if (f.education === "graduate") return 0;
  return (
    { ai: 8, applied: 7, related: 3, other: 1 }[f.track] +
    (f.education === "bachelor" ? 2 : 0)
  );
}

export function linkedinUrl(j: Job) {
  const id = j.focus?.linkedin_id;
  return id && /^\d+$/.test(id)
    ? "https://www.linkedin.com/jobs/view/" + id + "/"
    : "";
}

export function platform(j: Job) {
  const [key] = j.source.split("-");
  return (
    (
      { greenhouse: "Greenhouse", ashby: "Ashby", lever: "Lever" } as Record<
        string,
        string
      >
    )[key] || j.source
  );
}

export type Personal = { jobs: Job[]; owned: string[] };
export const careerKey = "ai-radar.career.v1";
export function loadCareer(): Personal {
  try {
    const p = JSON.parse(localStorage.getItem(careerKey) || "null");
    if (Array.isArray(p?.jobs) && Array.isArray(p?.owned)) {
      const jobs = p.jobs.filter(
        (j: Job) =>
          j &&
          typeof j.id === "string" &&
          typeof j.title === "string" &&
          typeof j.description === "string" &&
          /^https?:\/\//i.test(j.url),
      );
      return { jobs, owned: p.owned.filter((s: string) => skills.includes(s)) };
    }
  } catch {
    /* storage blocked */
  }
  return { jobs: [], owned: [] };
}
