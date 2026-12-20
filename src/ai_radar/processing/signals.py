"""Language-independent anchors for conservative event matching. No network or embeddings."""

import re
import unicodedata
from dataclasses import dataclass

from rapidfuzz import fuzz

FAMILIES = {
    "GPT": r"(?:chat\s*)?gpt|openai\s+o[134]",
    "Claude": r"claude|克劳德",
    "Gemini": r"gemini|双子座",
    "Grok": r"grok",
    "DeepSeek": r"deep[\s-]?seek|深度求索",
    "Qwen": r"qwen|通义千问|千问",
    "GLM": r"(?:chat)?glm|智谱清言",
    "Kimi": r"kimi",
    "MiniMax": r"minimax",
    "Llama": r"llama",
    "Mistral": r"mistral|codestral",
    "Gemma": r"gemma",
    "Gpt-oss": r"gpt-oss",
    "Hunyuan": r"hunyuan|混元",
    "Nemotron": r"nemotron",
    "Grok Imagine": r"grok imagine",
    "Muse": r"meta.s muse",
    "Molmo": r"molmo",
}
FAMILY_RE = {
    name: re.compile(r"(?<![a-z])(?:" + pat + r")(?!(?:[a-uw-z]|v[a-z]))", re.I)
    for name, pat in FAMILIES.items()
}
VARIANT = (
    r"flash|mini|nano|pro|ultra|sonnet|opus|haiku|fable|mythos|live"
    r"|lite|turbo|plus|max|coder|vl|thinking|instruct|decision[s]?"
    r"|image|oss|fast|air|code|vision|preview|\d+b|\d{4}"
)
RELEASE_CANDIDATE = re.compile(r"[-.]rc[.-]?(\d+)\b", re.I)
VERSION = re.compile(
    rf"^[\s-]*(?:(?:{VARIANT})[\s-]+)?[vk]?\s*(\d{{1,2}}(?:\.\d+){{0,2}}o?)"
    rf"(?!\d)(?:[\s-]+(?:{VARIANT})(?![a-z])){{0,3}}"
)
TOPICS = {
    "预告": (
        r"rumou?r|leak(?:ed)?|reportedly|may launch|plans? to|coming soon"
        r"|previewed|传闻|泄露|据传|消息称|计划推出|爆料|预告|即将"
    ),
    "价格与额度": (
        r"pric(?:ing|es?)|降本|cheaper|discount|subscription|free tier"
        r"|rate limits?|quota|cost cuts?|价格|降价|涨价|定价|免费额度|限额|资费|订阅|费率|降至"
        r"|下调"
    ),
    "限制与故障": (
        r"outage|degrad|regression|rollback|deprecated?|retir(?:es?|ing)"
        r"|resolved|bug fix|故障|宕机|退步|退化|回滚|下线|恢复服务|停用|弃用|漏洞"
    ),
    "评测": (
        r"bench(?:marks?)?|eval(?:uation)?s?\b|hands.on|\bvs\.? "
        r"|compar(?:ed|ing|ison)|tested|实测|横评|测试|对比|评测|跑分|基准"
    ),
    "开源部署": (
        r"open[- ](?:source|weights)|quantiz|local deployment|mlx\b|gguf"
        r"|开源|量化|本地部署|显存|开放权重"
    ),
    "能力与工具": (
        r"context (?:length|window)|tool (?:calling|use)|function calling"
        r"|adds? support|now supports|multimodal|context caching|上下文|工具调用"
        r"|函数调用|新增|支持|多模态"
    ),
    "模型发布": (
        r"launch|releas|announc|introduc|unveil|rolls? out|debuts?"
        r"|now available|generally available|goes live|发布|推出|首发|上线|更新|升级"
        r"|开放|登场"
    ),
    "学习资源": (
        r"tutorial|guide to|course|how to|for students"
        r"|student[s’']? (?:plan|offer)|教程|课程|学生福利|学生优惠|入门"
    ),
}
PATTERNS = {k: re.compile(v, re.I) for k, v in TOPICS.items()}
METRIC = re.compile(
    (
        r"[$¥€]\s*\d+(?:\.\d+)?|\d+(?:\.\d+)?\s*(?:%|美元|元|万\s*token|[km]\b"
        r"|[km]?\s*tokens?|gb\b|ms\b|倍|分\b)"
    ),
    re.I,
)
ACTIONS = {
    "agent": r"agents?|智能体",
    "tool": r"tool use|function call|tool call|工具调用|函数调用",
    "audio": r"audio|voice|speech|语音|音频",
    "vision": r"image|vision|图像|视觉",
    "video": r"video|视频",
    "context": r"context|上下文",
    "coding": r"coding|编程|代码",
    "reasoning": r"reasoning|推理",
    "mcp": r"\bmcp\b",
    "search": r"search|搜索",
    "memory": r"memory|记忆",
    "cache": r"cach(?:e|ing)|缓存",
    "multimodal": r"多模态|multimodal",
    "input": r"input|输入",
    "output": r"output|输出",
    "increase": r"increase|raises?|涨价|上调",
    "cut": r"cuts?|reduc|降价|下调",
    "subscription": r"subscription|订阅",
    "api": r"api",
    "restored": r"resolved|restored|恢复",
    "outage": r"outage|宕机|故障",
    "web": r"网页|browser|browsing",
    "free": r"免费|free",
}
ANCHORS = {k: re.compile(v, re.I) for k, v in ACTIONS.items()}


def normalized(title: str) -> str:
    text = unicodedata.normalize("NFKC", title).lower()
    return re.sub(r"\s+", " ", text.replace("–", "-").replace("‑", "-").replace("_", " ")).strip()


def metrics(text: str) -> frozenset[str]:
    return frozenset(
        re.sub(r"\s+", "", x.lower()).replace("美元", "").strip("$") for x in METRIC.findall(text)
    )


@dataclass(frozen=True)
class Signature:
    text: str
    models: tuple[str, ...]
    versions: tuple[str, ...]
    topic: str
    aspects: frozenset[str]
    numbers: frozenset[str]
    project: str

    @property
    def key(self) -> tuple:
        return self.versions, self.models, self.project


def signature(title: str) -> Signature:
    text = normalized(title)
    versions = set()
    models = []
    for name, pattern in FAMILY_RE.items():
        matches = list(pattern.finditer(text))
        if not matches:
            continue
        models.append(name)
        for m in matches:
            suffix = text[m.end() :]
            version = VERSION.match(suffix)
            if version:
                modifiers = sorted(
                    re.findall(
                        rf"(?<![a-z])(?:{VARIANT})(?![a-z])",
                        version[0].replace("decisions", "decision"),
                    )
                )
                versions.add("-".join([name, version[1], *modifiers]))
    if versions:
        versions.update(f"rc{number}" for number in RELEASE_CANDIDATE.findall(text))
    topic = next((k for k, p in PATTERNS.items() if p.search(text)), "其他")
    # A model can be mentioned by a tutorial or product integration without being released.
    if topic == "模型发布" and not models and not re.search(r"model|模型|llm", text):
        topic = "其他"
    if versions and topic == "其他" and re.search("首秀|亮相|面世|来了", text):
        topic = "模型发布"
    if (
        topic == "其他"
        and versions
        and len(text) < 60
        and re.fullmatch(r"[a-z0-9./ ,_-]+", text)
        and not re.search(r"\b(?:how|using|with|why|from|at|on|for|via|tested|my|in)\b", text)
    ):
        topic = (
            "模型发布"
            if re.fullmatch(
                (
                    r"(?:[\w.-]+/)?(?:deepseek|qwen|gpt|claude|gemini|grok|llama"
                    r"|mistral|glm|kimi|minimax)[\s\d.-].{0,32}"
                ),
                text,
            )
            else "其他"
        )
    aspects = frozenset(k for k, p in ANCHORS.items() if p.search(text))
    # Specific Latin project names shared by English and Chinese headlines.
    project = ""
    if not models:
        names = re.findall(r"(?<![a-z])[A-Z][a-zA-Z\d.-]{3,}", title)
        ignored = {
            "the",
            "openai",
            "google",
            "anthropic",
            "deepmind",
            "apple",
            "microsoft",
            "meta",
            "introducing",
            "launches",
            "releases",
            "alibaba",
            "china",
            "amazon",
            "new",
            "model",
            "models",
            "research",
            "agent",
            "agents",
            "coding",
            "github",
            "into",
            "using",
            "what",
            "how",
            "this",
            "announces",
            "with",
            "from",
        }
        project = next(
            (
                n.lower().strip(".")
                for n in names
                if n.lower() not in ignored and (re.search(r"[a-z][A-Z]|\d", n) or n.isupper())
            ),
            "",
        )
    return Signature(
        text, tuple(models), tuple(sorted(versions)), topic, aspects, metrics(text), project
    )


def same_event(a: Signature, b: Signature, threshold: float = 88) -> bool:
    if a.text == b.text:
        return True
    if a.versions != b.versions or a.models != b.models or a.topic != b.topic:
        return False
    if (
        a.topic in {"价格与额度", "评测", "能力与工具", "限制与故障"}
        and a.numbers
        and b.numbers
        and a.numbers != b.numbers
    ):
        return False
    if a.versions and a.topic == "模型发布":
        return True
    if a.aspects != b.aspects and a.topic in {"能力与工具", "价格与额度", "限制与故障"}:
        # Translations often omit the generic word "API".
        if (a.aspects ^ b.aspects) - {"api"}:
            return False
    if (
        a.versions
        and a.topic in {"价格与额度", "能力与工具", "限制与故障"}
        and (a.aspects or a.numbers)
    ):
        return True
    if (
        a.project
        and a.project == b.project
        and a.topic != "其他"
        and a.aspects == b.aspects
        and a.numbers == b.numbers
    ):
        return True
    if re.findall(r"\d+(?:\.\d+)*", a.text) != re.findall(r"\d+(?:\.\d+)*", b.text):
        return False
    return fuzz.token_sort_ratio(a.text, b.text) >= threshold
