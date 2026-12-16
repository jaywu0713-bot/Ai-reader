import test from "node:test";
import assert from "node:assert/strict";
import {
  timeline,
  evidence,
  retrieve,
  groundedPrompt,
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
