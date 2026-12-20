import test from "node:test";
import assert from "node:assert/strict";
import {
  timeline,
  evidence,
  retrieve,
  groundedPrompt,
  readingEvidence,
  validAnswer,
} from "../src/data/history.ts";
import { defaults, suggest } from "../src/data/learning.ts";
import { annotate } from "../src/data/library.ts";
const item = (id, title, category = "company") => ({
  id,
  title,
  category,
  source_id: "feed",
  original_url: "https://example.org/" + id,
  summary: "summary",
});
const a = item("a", "Python guide"),
  b = item("b", "Claude SDK", "learning"),
  c = item("c", "PyTorch course", "research");
test("count unique event IDs, including duplicates, missing days and a baseline outside the visible window", () => {
  const days = [
    { date: "2026-12-06", items: [a, a] },
    { date: "2026-12-15", items: [a, a, b] },
  ];
  const pts = timeline(days, 7);
  assert.equal(pts.filter((p) => !p.day).length, 6);
  assert.deepEqual(pts.at(-1).fresh, [b]);
  assert.deepEqual(pts.at(-1).repeats, [a]);
  assert.equal(timeline(days, 30, "company").at(-1).fresh.length, 0);
  assert.equal(timeline(days, 30, "", "Claude").at(-1).fresh.length, 1);
});
test("retrieval returns dated evidence and excludes unrelated queries and annotations", () => {
  const docs = [
    evidence({ ...a, note: "private" }, "2026-12-11"),
    evidence(b, "2026-12-12"),
  ];
  const found = retrieve("Claude 有哪些进展？", docs);
  assert.equal(found.length, 1);
  assert.equal(found[0].date, "2026-12-12");
  assert.equal(found[0].url, b.original_url);
  assert.deepEqual(retrieve("nonexistent999", docs), []);
  assert.deepEqual(retrieve("资料", docs), []);
  assert(!groundedPrompt(docs).includes("private"));
});
test("weights prioritize skill gaps or interests, exclude acquired skills and allow undo", () => {
  const profile = {
    jobs: [{ title: "Engineer", description: "PyTorch" }],
    owned: [],
  };
  const pick = (lib, prefs) =>
    suggest([a, b, c], lib, profile, { ...defaults, ...prefs })[0].s;
  assert.equal(pick({}, {}), c);
  assert.equal(pick({}, { interest: "Python", topics: 5 }), a);
  let lib = annotate({}, c, { later: true });
  assert.equal(pick(lib, {}), b);
  lib = annotate(lib, c, { later: false });
  assert.equal(pick(lib, {}), c);
  profile.owned = ["PyTorch"];
  assert.equal(pick({}, {}), b);
  lib = annotate(lib, item("d", "previous", "company"), { read: 1 });
  assert.equal(pick(lib, {}), a);
});

test("an event can have a material update at another URL without counting repeats as new", () => {
  const history = [
    {
      date: "2026-12-10",
      items: [{ ...a, event: { id: "one", status: "new" } }],
    },
    {
      date: "2026-12-11",
      items: [{ ...b, event: { id: "one", status: "repeat" } }],
    },
    {
      date: "2026-12-12",
      items: [{ ...c, event: { id: "one", status: "update" } }],
    },
  ];
  const days = timeline(history, 7);
  assert.equal(days.at(-2).repeats[0].id, b.id);
  assert.equal(days.at(-1).fresh[0].id, c.id);
});
test("comparison retrieval covers both families and never accepts fabricated link targets", () => {
  const models = Array.from({ length: 7 }, (_, i) =>
    item("c" + i, "Claude SDK"),
  );
  models.push({ ...item("g", "GPT benchmark"), published_at: "2026-12-11" });
  const refs = readingEvidence("Claude 和 GPT 对比", models, null, null);
  assert.equal(refs.length, 5);
  assert.equal(refs[1].published, "2026-12-11");
  assert(!validAnswer("见 [4] 和 [6]", 5));
  assert(!validAnswer("https://fake.test [1]", 5));
  assert(!validAnswer("没有证据", 5));
  assert(validAnswer("比较 [1] 和 [2]", 5));
});
test("focused questions preserve primary and previous evidence with explicit unknown dates", () => {
  const ref = {
    ...a,
    event: {
      delta: "now 2x",
      previous_title: "Baseline",
      previous_url: "https://a.test",
    },
  };
  const refs = readingEvidence("具体变化", [], ref, null);
  assert.equal(refs.length, 2);
  assert.equal(refs[0].published, "未知");
  assert.match(refs[0].excerpt, /now 2x/);
  assert.equal(refs[1].title, "Baseline");
  assert(!groundedPrompt(refs).includes("https:"));
});
