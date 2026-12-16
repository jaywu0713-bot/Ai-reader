import test from "node:test";
import assert from "node:assert/strict";
import { identity, annotate, edition, markdown } from "../src/data/library.ts";

const item = {
  id: "a",
  title: "Example",
  original_url: "https://example.com/a/?utm_campaign=b&b=2&a=1#top",
  summary: "intro",
  source_id: "test",
};
test("stable URL keys ignore tracking, trailing slash, fragments and daily IDs but retain job IDs", () => {
  assert.equal(
    identity(item),
    identity({
      ...item,
      id: "b",
      original_url: "https://example.com/a?a=1&b=2",
    }),
  );
  assert.notEqual(
    identity(item),
    identity({ ...item, original_url: "https://example.com/a?a=2&b=2" }),
  );
});
test("new editions do not overwrite notes for previous days", () => {
  const d = {
    category: "jobs",
    digest_date: "2026-12-15",
    headline: "brief",
    short_essay: "summary",
    citations: [{ title: "Source", url: "https://example.org/job" }],
  };
  const s = edition(d);
  assert.notEqual(
    identity(s),
    identity(edition({ ...d, digest_date: "2026-12-16" })),
  );
  assert.match(
    markdown(Object.values(annotate({}, s, { saved: true }))),
    /\[Source\]\(https:\/\/example.org\/job\)/,
  );
});
test("annotations survive daily IDs and current feed removal, export includes the original URL", () => {
  let lib = annotate({}, item, { saved: true, note: "my notes", tags: "AI" });
  lib = annotate(lib, { ...item, id: "tomorrow" }, { later: true, read: 5 });
  const records = Object.values(JSON.parse(JSON.stringify(lib)));
  assert.equal(records.length, 1);
  assert.equal(records[0].saved, true);
  for (const t of ["my notes", "AI", "学习清单", item.original_url])
    assert(markdown(records).includes(t));
});
test("passive history is bounded and never displaces annotations", () => {
  let lib = annotate({}, item, { note: "keep", read: 1 });
  for (let n = 1; n <= 160; n++)
    lib = annotate(
      lib,
      { ...item, original_url: "https://example.com/" + n },
      { read: n },
    );
  assert.equal(Object.keys(lib).length, 151);
  assert.equal(lib[identity(item)].note, "keep");
});
