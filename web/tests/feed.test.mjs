import assert from "node:assert/strict";
import test from "node:test";
import {
  archiveResults,
  modelUpdates,
  dailyHighlights,
  coreModels,
  modelFamilies,
  categoryFeed,
  indexFeed,
  isJobResource,
  isStale,
  recommendations,
} from "../src/data/feed.ts";

const item = (id, category = "media", source_id = id, extra = {}) => ({
  id,
  category,
  source_id,
  title: id,
  summary: "Summary",
  credibility_tier: "community",
  published_at: "2026-12-11T12:00:00Z",
  collected_at: "2026-12-11T15:00:00Z",
  analysis: null,
  ...extra,
});

const day = "2026-12-11T20:00:00Z";
const event = (id, status, score, extra = {}) =>
  item(id, "company", "feed", { event: { id, status, score, ...extra } });

test("homepage ranks real progress without filling out category slots", () => {
  const ranked = [
    event("alpha", "update", 91),
    event("beta", "new", 83),
    event("gamma", "new", 61),
  ];
  const rest = [
    event("paid", "new", 39),
    event("old", "repeat", 100),
    event("resource", "resource", 100),
    event("undated", "undated", 100),
    event("claim", "new", 99, { evidence: "未经证实" }),
    { ...event("missing-date", "new", 95), published_at: null },
    { ...event("future", "new", 94), published_at: "2026-12-12" },
    { ...event("jobs", "new", 95), category: "jobs" },
  ];
  assert.deepEqual(
    dailyHighlights([...rest, ...ranked.toReversed()], day),
    ranked,
  );
  assert.deepEqual(dailyHighlights(rest, day), []);
  assert.equal(
    recommendations([...rest, ...ranked]).length,
    rest.length + ranked.length,
  );
  assert.equal(
    archiveResults([...rest, ...ranked], "", "all", "recommended").length,
    rest.length + ranked.length,
  );
});

test("model radar separates current progress from older coverage and retains multiple developments", () => {
  const core = coreModels.map((model) =>
    event(model, "new", 80, { models: [model] }),
  );
  const extra = event("price", "update", 90, {
    models: ["Claude", "GPT"],
    topic: "价格与额度",
    delta: "API now cheaper",
  });
  const duplicate = { ...extra, id: "mirror" };
  const old = event("old", "repeat", 100, { models: ["Gemini"] });
  const news = [...core, extra, duplicate, old];
  const current = modelUpdates(news, day, false);
  assert.equal(current.length, 7);
  assert(current.includes(extra) && !current.includes(old));
  assert(modelUpdates(news, day, true).includes(old));
  assert.deepEqual(
    archiveResults(news, "GPT 价格 cheaper", "all", "recommended"),
    [extra, duplicate],
  );
  for (const name of coreModels)
    assert(modelFamilies(item(name + " 5")).includes(name));
  assert.deepEqual(modelFamilies(item("Claude Intern", "jobs")), []);
  assert.deepEqual(modelFamilies(item("通义千问更新")), ["Qwen"]);
});
test("sort controls change archive order only; missing publication dates come last", () => {
  const rows = [
    item("news"),
    item("analysis", "media", "other", {
      analysis: {
        importance_score: 9,
        personal_relevance_score: 7,
        headline_zh: "多模态",
      },
      published_at: "2026-12-10T12:00:00Z",
    }),
    item("old", "media", "third", { published_at: null }),
  ];
  const ranked = archiveResults(rows, "", "all", "recommended");
  assert.equal(ranked[0].id, "analysis");
  assert.deepEqual(
    archiveResults(rows, "", "all", "recent").map((t) => t.id),
    ["news", "analysis", "old"],
  );
  assert.equal(rows[0].id, "news");
});

test("filters search every record including Chinese summaries and secondary sources", () => {
  const rows = Array.from({ length: 150 }, (_, i) => item("post" + i));
  const hit = item("last", "company", "apple", {
    credibility_tier: "official",
    analysis: { summary_zh: "多模态 API" },
    related_sources: [{ source_id: "mac-news" }],
  });
  rows.push(hit);
  for (const q of [" 多模态 api ", "MAC-news", "apple", "last"]) {
    assert.deepEqual(archiveResults(rows, q, "official", "recent"), [hit]);
  }
  assert.deepEqual(
    archiveResults(rows, "多模态", "community", "recommended"),
    [],
  );
});

test("empty job filters can be lifted; UCI resources and unclassified postings are not matches", () => {
  const rows = [
    item("guide", "jobs", "uci-urop", { job_match: { eligible: true } }),
    item("other", "jobs", "college", {
      job_match: { eligible: true, kind: "resource" },
    }),
    item("job", "jobs", "job-feed", { job_match: { eligible: false } }),
    item("unknown", "jobs"),
  ];
  assert.ok(isJobResource(rows[0]));
  assert.ok(isJobResource(rows[1]));
  assert.deepEqual(categoryFeed(rows, "jobs", true), []);
  assert.deepEqual(categoryFeed(rows, "jobs", false), rows);
  const match = item("match", "jobs", "company", {
    job_match: { eligible: true },
  });
  assert.deepEqual(categoryFeed([...rows, match], "jobs", true), [match]);
  assert.deepEqual(categoryFeed(rows, "all", true), rows);
});

test("counts refer to distinct, actually available events", () => {
  const rows = [item("a"), item("a"), item("b", "jobs")];
  const feed = indexFeed(rows);
  assert.equal(feed.items.length, 2);
  assert.deepEqual(feed.byCategory, { media: 1, jobs: 1 });
});

test("daily snapshot allows schedule jitter but flags missed updates and invalid timestamps", () => {
  const now = Date.parse("2026-12-12T15:17:00Z");
  assert.equal(isStale("2026-12-11T14:00:00Z", now), false);
  assert.equal(isStale("2026-12-10T15:17:00Z", now), true);
  assert.equal(isStale("bad", now), true);
});

test("model updates and search tolerate version separators", () => {
  const release = item(
    "DeepSeek-V4.1-Flash-1214 更新",
    "company",
    "deepseek-news",
  );
  const repo = item(
    "deepseek-ai/DeepSeek-V4.1-Flash-1214",
    "opensource",
    "hf-deepseek-ai",
    { published_at: "2026-12-10T00:00:00Z" },
  );
  const paper = item("A research paper", "research", "hf-daily-papers");
  assert.deepEqual(modelUpdates([repo], "2026-12-17"), [repo]);
  assert.deepEqual(modelUpdates([paper, repo, release], "2026-12-17"), [
    release,
  ]);
  assert.deepEqual(modelUpdates([release], "2027-02-01"), []);
  assert.deepEqual(
    archiveResults(
      [release, repo, item("DeepSeek-V4.1-1017")],
      "deepseek v4.1 1214",
      "all",
      "recent",
    ),
    [release, repo],
  );
});
