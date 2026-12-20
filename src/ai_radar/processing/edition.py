"""Decide novelty before buying analysis. Only original, dated evidence can interrupt."""

import json
import re
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

from pydantic import BaseModel, Field

from ai_radar.models import ProcessedItem, SourceRef
from ai_radar.processing.cleaner import normalize_url
from ai_radar.processing.dedup import deduplicate_items
from ai_radar.processing.signals import RELEASE_CANDIDATE, Signature, metrics, same_event, signature


class Event(BaseModel):
    id: str
    status: Literal["new", "update", "repeat", "resource", "undated"]
    score: int = Field(ge=0, le=100)
    topic: str
    evidence: str
    models: list[str]
    delta: str = ""
    previous_title: str = ""
    previous_url: str = ""
    previous_date: str = ""
    brief_eligible: bool = False


SPAM = re.compile(
    r"sponsored (?:post|content|by)|\badvertorial\b|partner content"
    r"|promo code|affiliate link|"
    r"webinar signup|crypto airdrop|black friday|casino|buy now|limited time discount|"
    r"限时抢购|扫码领|商务合作推广|特约推广|广告投放|软文推广|点击购买|赞助内容|"
    r"^(?:广告|推广|赞助|ad|sponsored)[\s:：|】]|(?:stock to buy"
    r"|stocks? to watch|top \d+ .*companies)",
    re.I,
)
EMPTY = re.compile(
    r"^(?:home|news|updates|untitled|read more|learn more|sign in|access denied|"
    r"404.*|page not found|just a moment.*|首页|详情|阅读全文|点击查看详情|登录)$",
    re.I,
)
RELEVANT = re.compile(
    r"(?<![a-z])(?:ai|ml|llms?|agi|mcp|rag|gpu|tpu|swe|sdk|ide|cli|api"
    r"|mlx|vlm|nlp)(?![a-z])|"
    r"artificial intelligence|machine learning|generative|model[s]?\b|agents?\b|agentic|"
    r"openai|anthropic|deepmind|codex|copilot|cursor|ollama|hugging face|inference|"
    r"apple silicon|transformer|robotic|open source|automation|embeddings?|coding|"
    r"人工智能|算法|模型|智能体|推理|开源|芯片|自动化|具身|机器人|机器学习|多模态|编程|算力",
    re.I,
)
PRACTICAL = re.compile(
    r"codex|claude code|agent(?:ic|s)?\b|mcp\b|coding|tool call|automation|apple silicon|"
    r"\bM4\b|\bmlx\b|local inference|fine.tun|open.weights|student|free tier|"
    r"学生|免费|本地部署|智能体|自动化|编程|实战|落地|企业案例|开源|低成本",
    re.I,
)
UNCONFIRMED = re.compile(
    r"rumou?r|reportedly|leaked?|allegedly|传闻|网传|据传|爆料|未经证实|消息称", re.I
)
CHANGE = re.compile(
    r"now (?:available|supports|free)|generally available|cuts? "
    r"|drops? to|reduc(?:ed|es)|"
    r"increas(?:ed|es)|from .{1,25} to |roll(?:ed|s) out|fixed|recall|"
    r"正式上线|全面开放|现已|新增|降至|降价|涨价|扩展至|提升至|上调|下调|修复|下架|撤回|恢复服务",
    re.I,
)
DYNAMIC = {"价格与额度", "评测", "限制与故障", "能力与工具", "开源部署", "模型发布"}
GENERAL = {
    "hackernews-top",
    "arstechnica-ai",
    "mit-tech-review",
    "google-news-ai",
    "simon-willison-blog",
    "devto-ai",
}
EXCLUDE_PRIVATE = {"browser-bookmark", "gmail-job-alerts"}


def valid_url(url: str) -> bool:
    try:
        p = urlsplit(url)
        return bool(
            p.scheme in {"http", "https"}
            and p.hostname
            and not p.username
            and (p.path.strip("/") or p.query or p.fragment)
            and not re.search(r'[\s<>"\\\x00-\x1f]', url)
            and (p.port is None or p.port > 0)
        )
    except ValueError:
        return False


def rejection(item: ProcessedItem, now: datetime) -> str:
    title = item.title.strip()
    if (
        len(title) < 4
        or EMPTY.match(title)
        or title.startswith(("http://", "https://"))
        or title.endswith(("…", "..."))
    ):
        return "incomplete_title"
    if not valid_url(item.canonical_url):
        return "invalid_url"
    if item.published_at and item.published_at > now:
        return "future"
    if item.category == "jobs":
        return ""
    if SPAM.search(title + " " + item.summary[:300]):
        return "promotion"
    if item.source_id in GENERAL and not (
        RELEVANT.search(title + " " + item.summary[:240]) or signature(title).models
    ):
        return "off_topic"
    if (
        item.published_at
        and now - item.published_at > timedelta(days=30)
        and item.category not in {"learning", "opensource"}
    ):
        return "stale"
    return ""


def evidence(item: ProcessedItem, topic: str) -> str:
    if item.category == "jobs":
        return "招聘平台" if item.source_id.startswith("handshake-") else "雇主原帖"
    if UNCONFIRMED.search(item.title) or item.credibility_tier == "unverified":
        return "未经证实"
    if item.source_id == "artificial-analysis":
        return "独立测试"
    if item.credibility_tier == "academic":
        return "论文"
    if item.credibility_tier == "official":
        if topic == "评测" or re.search(r"benchmark|基准测试|跑分", item.summary, re.I):
            return "厂商自测"
        return "官方公告"
    if topic == "评测" and re.search(
        r"实测|we tested|i tested|our tests|our benchmark|we evaluated",
        item.title + " " + item.summary,
        re.I,
    ):
        return "独立测试"
    return "社区观点" if item.credibility_tier == "community" else "媒体报道"


def topic_of(item: ProcessedItem, sig: Signature) -> str:
    if item.category == "jobs":
        return "实习"
    if re.search(
        r"fine.tuning|tutorial|how to|教程|写作心得|投稿经验|论文写作技巧", item.title, re.I
    ):
        return "学习资源"
    if item.source_id in {"mlx-releases", "claude-code-releases", "mcp-blog", "ollama-releases"}:
        return "能力与工具"
    if sig.topic != "其他":
        return sig.topic
    if item.category == "research":
        return "研究"
    if item.category == "learning":
        return "学习资源"
    if item.category == "opensource":
        return "开源部署"
    if PRACTICAL.search(item.title):
        return "能力与工具"
    return "其他"


def priority(item: ProcessedItem, topic: str, kind: str, sig: Signature, hours: float) -> int:
    """Bounded signals. Repeating a keyword or a statistic doesn't add weight."""
    fresh = 16 if hours <= 24 else 12 if hours <= 36 else 6 if hours <= 72 else 0
    if item.category == "jobs":
        focus = item.raw_metadata.get("focus") or {}
        if focus.get("education") != "bachelor" or focus.get("track") not in {
            "ai",
            "applied",
            "related",
        }:
            return 25
        if focus["track"] == "related" and not re.search(
            "software|data science|robotics", item.title, re.I
        ):
            return 30
        return (72 if focus["track"] == "ai" else 57) + fresh
    trust = {
        "official": 26,
        "academic": 21,
        "mainstream_media": 18,
        "community": 10,
        "aggregator": 6,
    }.get(item.credibility_tier.value, 0)
    if kind == "独立测试":
        trust = 22
    important = topic in DYNAMIC
    direct = bool(sig.models) and important
    weight = 40 if direct else 24 if important or topic == "研究" else 14
    practical = (
        12
        if PRACTICAL.search(item.title + " " + item.summary[:120]) or topic == "价格与额度"
        else 0
    )
    facts = 8 if metrics(item.title + " " + item.summary[:250]) or sig.versions else 0
    if re.search(
        r"学生福利|student (?:discount|plan)|free (?:credits?|tier)|免费额度|免费课程",
        item.title,
        re.I,
    ):
        weight = 36
    if topic == "模型发布" and re.search(
        r"\b(?:new|real.time|open.weight) (?:ai )?model\b|新模型", item.title, re.I
    ):
        weight = 40
    score = fresh + trust + weight + practical + facts
    if item.source_id in {"mlx-releases", "claude-code-releases", "mcp-blog", "ollama-releases"}:
        if re.search(
            r"generally available|tier 1|apple silicon|breaking change", item.summary, re.I
        ):
            score = min(84, max(score, 74))
    if (
        item.source_id == "claude-code-releases"
        and "generally available" not in item.summary.lower()
    ):
        score = min(score, 66)
    if kind == "未经证实" or topic == "预告" or item.credibility_tier == "aggregator":
        score = min(score, 64)
    if kind == "社区观点":
        score = min(score, 66)
    if RELEASE_CANDIDATE.search(sig.text):
        score = min(score, 58)
    if not item.summary or re.search(r"剧透|之后|融资|fundraising|raises? \$", item.title, re.I):
        score = min(score, 67)
    if kind == "媒体报道" and len(item.summary) < 16:
        score = min(score, 66)
    if kind == "媒体报道":
        score = min(score, 81)
    return min(100, score)


@dataclass
class Prior:
    id: str
    title: str
    url: str
    published: str
    summary: str
    sig: Signature
    refs: list[SourceRef]


class Memory:
    """Rolling index of public material; stored analyses never count as primary evidence."""

    def __init__(self):
        self.urls: dict[str, Prior] = {}
        self.subjects: dict[tuple, list[Prior]] = defaultdict(list)
        self.titles: dict[str, Prior] = {}

    def remember(self, row: dict) -> None:
        url = row["original_url"]
        if not valid_url(url) or row["source_id"] in EXCLUDE_PRIVATE:
            return
        sig = signature(row["title"])
        prior = Prior(
            (row.get("event") or {}).get("id") or row["id"],
            row["title"],
            url,
            row.get("published_at") or "",
            row.get("summary", ""),
            sig,
            [
                SourceRef(
                    source_id=row["source_id"], url=url, credibility_tier=row["credibility_tier"]
                )
            ],
        )
        self.urls[url] = prior
        for ref in row.get("related_sources", []):
            if valid_url(ref["url"]) and ref["source_id"] not in EXCLUDE_PRIVATE:
                prior.refs.append(SourceRef.model_validate(ref))
                self.urls[normalize_url(ref["url"], keep_fragment=True)] = prior
        if row["category"] != "jobs":
            self.subjects[sig.key].append(prior)
            self.titles[sig.text] = prior

    def find(self, item: ProcessedItem, sig: Signature) -> Prior | None:
        direct = self.urls.get(item.canonical_url)
        if direct or item.category == "jobs":
            return direct
        for ref in item.related_sources:
            if prev := self.urls.get(normalize_url(ref.url, keep_fragment=True)):
                return prev
        if sig.text in self.titles:
            return self.titles[sig.text]
        related = self.subjects[sig.key]
        # Prefer exact topic over simply sharing a version. Independent tests have
        # separate evidence; release coverage alone cannot suppress those results.
        for old in reversed(related):
            if same_event(sig, old.sig):
                return old
        if sig.versions and sig.topic in DYNAMIC:
            for old in reversed(related):
                if old.sig.topic == sig.topic and sig.topic in {"价格与额度", "限制与故障"}:
                    return old
                if old.sig.topic in {"模型发布", "预告"} and old.sig.topic != sig.topic:
                    return old
        return None


def history_memory(path: Path, now: datetime) -> Memory:
    index = Memory()
    if path.exists():
        latest = {}
        edition_date = now.astimezone(UTC).date()
        for day in sorted(json.loads(path.read_text()), key=lambda d: d["generated_at"]):
            stamp = datetime.fromisoformat(day["generated_at"])
            if stamp.astimezone(UTC).date() == edition_date:
                continue
            if not timedelta(0) < now - stamp <= timedelta(days=30):
                continue
            for row in day["items"]:
                latest[row["id"]] = row
        for row in latest.values():
            index.remember(row)
    return index


def delta(item: ProcessedItem, sig: Signature, old: Prior) -> str:
    if item.category == "jobs" or not item.published_at:
        return ""
    if old.published and item.published_at <= datetime.fromisoformat(old.published):
        return ""
    # A repost date, traffic counts or a refreshed introduction are not changes.
    changed_topic = sig.topic != old.sig.topic and sig.topic in DYNAMIC
    if changed_topic or (sig.versions and sig.versions != old.sig.versions):
        return item.title
    if sig.topic not in DYNAMIC and not CHANGE.search(item.title + " " + item.summary):
        return ""
    previous = metrics(old.title + " " + old.summary)
    for part in (item.title, *re.split(r"(?<=[。！？])|(?<=[.!?])\s+", item.summary)):
        if metrics(part) - previous and (
            CHANGE.search(part) or sig.topic in {"评测", "价格与额度"}
        ):
            return part[:220]
    if sig.topic == "限制与故障" and ("restored" in sig.aspects - old.sig.aspects):
        return item.title
    return ""


def curate(
    items: list[ProcessedItem], memory: Memory, now: datetime
) -> tuple[list[ProcessedItem], dict[str, int]]:
    """Make one edition. The archive remains read-only; repeats stay searchable."""
    accepted = []
    counts = Counter()
    for item in items:
        if item.published_at and not item.published_at.tzinfo:
            item.published_at = None
        rejected = rejection(item, now)
        if rejected:
            counts[rejected] += 1
            continue
        item.related_sources = [r for r in item.related_sources if valid_url(r.url)]
        accepted.append(item)
    result = deduplicate_items(accepted)
    counts["merged"] = len(accepted) - len(result)
    for item in result:
        sig = signature(item.title)
        old = memory.find(item, sig)
        topic = topic_of(item, sig)
        kind = evidence(item, topic)
        age = (
            (now - item.published_at).total_seconds() / 3600 if item.published_at else float("inf")
        )
        change = ""
        status = "new"
        if item.source_id in {"github-ai-repos", "uci-urop"} or age > 72:
            status = "resource"
        if not item.published_at and item.source_id not in {"github-ai-repos", "uci-urop"}:
            status = "undated"
        if old:
            change = delta(item, sig, old) if age <= 72 else ""
            status = "update" if change else "repeat"
            if not change:
                known = {(r.source_id, r.url) for r in item.related_sources}
                for ref in old.refs:
                    if (ref.source_id, ref.url) not in known:
                        item.related_sources.append(ref)
                        known.add((ref.source_id, ref.url))
        score = priority(item, topic, kind, sig, age)
        event = Event(
            id=old.id if old else item.id,
            status=status,
            score=score,
            topic=topic,
            evidence=kind,
            models=list(sig.models),
            delta=change,
            previous_title=old.title if change else "",
            previous_url=old.url if change else "",
            previous_date=old.published[:10] if change else "",
            brief_eligible=status in {"new", "update"} and age <= 36 and score >= 70,
        )
        counts[status] += 1
        item.cluster_id = event.id
        item.raw_metadata["event"] = event.model_dump()
    return result, dict(counts)
