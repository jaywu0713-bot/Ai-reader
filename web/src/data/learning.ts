import { matchSkills, expired, type Personal } from "./jobs.ts";
import { identity, type Library, type Story } from "./library.ts";
export const defaults = { interest: "", jobs: 3, reading: 1, topics: 3 };
export function suggest(
  candidates: Story[],
  lib: Library,
  profile: Personal,
  weights: typeof defaults,
) {
  const gaps = new Set(
    profile.jobs
      .filter((j) => !expired(j))
      .flatMap((j) => matchSkills(j, profile.owned).missing),
  );
  const topics = weights.interest
    .split(/[,，、\n]/)
    .map((w) => w.trim())
    .filter(Boolean);
  const history = Object.values(lib)
    .filter((e) => e.read)
    .sort((a, b) => b.read - a.read)
    .slice(0, 30);
  const ranked = candidates
    .filter(
      (s) =>
        s.category !== "jobs" &&
        !lib[identity(s)]?.read &&
        !lib[identity(s)]?.later,
    )
    .map((s) => {
      const text = [
        s.title,
        s.summary,
        s.analysis?.headline_zh,
        s.analysis?.summary_zh,
        ...(s.analysis?.tags || []),
      ].join(" ");
      const matches =
        gaps.size && weights.jobs
          ? matchSkills({ title: text, description: "" }, []).missing.filter(
              (skill) => gaps.has(skill),
            )
          : [];
      const interests = topics.filter((t) =>
        text.toLowerCase().includes(t.toLowerCase()),
      );
      const recent = history.filter(
        (e) => e.story.category === s.category,
      ).length;
      const reasons = [];
      if (matches.length && weights.jobs)
        reasons.push("岗位待补 · " + matches.join("、"));
      if (interests.length && weights.topics)
        reasons.push("关注 · " + interests.join("、"));
      if (recent && weights.reading)
        reasons.push("同栏目读过 " + recent + " 篇");
      const score =
        matches.length * weights.jobs +
        interests.length * weights.topics +
        Math.min(1, recent / 3) * weights.reading;
      if (!reasons.length)
        reasons.push(s.category === "learning" ? "学习资源" : "本期与历史选读");
      return {
        s,
        reasons,
        score: score + (s.category === "learning" ? 0.1 : 0),
      };
    });
  return ranked.sort((a, b) => b.score - a.score).slice(0, 3);
}
