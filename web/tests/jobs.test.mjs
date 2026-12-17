import assert from "node:assert/strict";
import test from "node:test";
import {
  posting,
  parseImports,
  matchSkills,
  expired,
  fits,
  inRegion,
  snapshotJob,
  today,
} from "../src/data/jobs.ts";
const url = "https://www.linkedin.com/jobs/view/engineer-123/";
test("canonicalize alerts, deduplicate IDs and keep both platforms", () => {
  const { jobs, ignored } = parseImports(
    [
      url + "?token=test",
      "https://linkedin.com/jobs/search/?currentJobId=123",
      "https://uci.joinhandshake.com/stu/jobs/123?ref=tracking",
      "https://app.joinhandshake.com/jobs/123",
    ].join("\n"),
  );
  assert.equal(ignored, 2);
  assert.deepEqual(
    jobs.map((j) => j.id),
    ["linkedin:123", "handshake:123"],
  );
  assert.equal(jobs[1].url, "https://uci.joinhandshake.com/stu/jobs/123");
  assert(!JSON.stringify(jobs).includes("token"));
});
test("skip login walls, search pages and lookalike URLs", () => {
  for (const s of [
    "https://uci.joinhandshake.com/login",
    "https://linkedin.com/jobs/search/",
    "https://linkedin.com.example.org/jobs/view/1",
    "https://user@linkedin.com/jobs/view/123",
    "javascript:alert(1)",
  ])
    assert.equal(posting(s), undefined);
  assert.throws(() => parseImports("{bad json"));
});
test("bookmark title, skill boundaries, aliases and missing metadata", () => {
  const [job] = parseImports(
    JSON.stringify([
      {
        url,
        title: "ML Intern",
        summary: "JavaScript, C++, SQL, SQL and machine learning",
      },
    ]),
  ).jobs;
  assert.equal(job.level, "实习");
  assert.equal(job.city, "");
  assert(!fits(job));
  assert.deepEqual(matchSkills(job, ["SQL", "C++", "Java"]), {
    hit: ["SQL", "C++"],
    missing: ["JavaScript", "Machine Learning"],
    percent: 50,
  });
  assert.equal(
    matchSkills({ title: "Intern", description: "" }, ["Python"]).percent,
    null,
  );
});
test("Irvine, surrounding cities, deadline and remote fit", () => {
  const j = { city: "Irvine, CA", level: "实习", deadline: today() };
  assert(fits(j) && inRegion(j, "Irvine") && inRegion(j, "大洛杉矶"));
  assert.equal(inRegion({ city: "Pasadena" }, "Irvine"), false);
  assert(!expired(j));
  assert(!fits({ ...j, deadline: "2000-01-01" }));
  assert(!fits({ ...j, mode: "远程" }));
  assert(!fits({ ...j, city: "Pasadena, TX" }));
  assert(!fits({ ...j, city: "New Orleans, LA" }));
  assert(!fits({ ...j, level: "校招 / 初级", eligible: true }));
  assert(fits({ ...j, city: "Long Beach, California" }));
  assert(!fits({ ...j, level: "资深" }));
});
test("public feed stays separate from private edits", () => {
  const item = {
    title: "Data Intern",
    source_id: "greenhouse-acme",
    original_url: "https://example.com/123",
    summary: "Location: Irvine, CA",
  };
  const job = snapshotJob(item);
  assert.equal(job.city, "Irvine, CA");
  assert.equal(job.company, "acme");
  job.stage = "面试";
  assert(!item.stage);
});
