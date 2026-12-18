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
  aiCandidate,
  careerRank,
  linkedinUrl,
  platform,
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

test("career priority distinguishes confirmed bachelor, unverified and graduate AI openings", () => {
  const job = snapshotJob({
    source_id: "ashby-test",
    original_url: "https://jobs.ashbyhq.com/org/123",
    title: "Data Engineer Intern",
    summary: "Location: Irvine, CA | Acme | Python",
    job_match: {
      location: "Irvine, CA",
      company: "Acme",
      focus: { track: "applied", education: "bachelor", linkedin_id: "123" },
    },
  });
  const unverified = { title: "Machine Learning Intern" };
  assert(fits(job) && aiCandidate(job) && aiCandidate(unverified));
  assert.equal(platform(job), "Ashby");
  assert.equal(job.city, "Irvine, CA");
  assert.equal(linkedinUrl(job), "https://www.linkedin.com/jobs/view/123/");
  assert.equal(linkedinUrl({ focus: { linkedin_id: "not-a-number" } }), "");
  assert(careerRank(job) > careerRank(unverified));
  assert(!aiCandidate({ title: "AI Intern (Masters/PhD)" }));
  assert(!aiCandidate({ title: "Marketing Intern" }));
  assert(
    !aiCandidate({ ...job, focus: { track: "ai", education: "graduate" } }),
  );
});
test("public Handshake postings retain platform and deadline", () => {
  const job = snapshotJob({
    source_id: "handshake-123",
    original_url: "https://app.joinhandshake.com/public/jobs/123",
    title: "AI Intern",
    summary: "Location: Los Angeles, CA",
    job_match: {
      focus: { track: "ai", education: "bachelor", deadline: "2001-01-01" },
    },
  });
  assert.equal(platform(job), "Handshake");
  assert(expired(job) && !fits(job));
});
