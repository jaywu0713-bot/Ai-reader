"""Connectivity and payload parsability prober for Phase 1 Source Registry."""

import re
from collections.abc import Mapping

import feedparser
import httpx

from ai_radar.models import ProbeResult, SourceDefinition, SourceType

USER_AGENT = "ai-radar-probe/0.1 (+https://github.com/ai-radar; Phase 1 connectivity check)"
DEFAULT_TIMEOUT = 15.0

_SSO_PATTERNS = (
    "login.uci.edu",
    "shibboleth",
    "cas/login",
    "okta.com",
    "duosecurity",
    "accounts.google.com/signin",
    "sso/login",
)

_ANTIBOT_MARKERS = (
    "just a moment...",
    "attention required! | cloudflare",
    "enable javascript and cookies to continue",
    "access denied",
    "verify you are human",
)


def _is_sso_redirect(final_url: str, body_preview: str) -> bool:
    lower_url = final_url.lower()
    if any(pat in lower_url for pat in _SSO_PATTERNS):
        return True
    lower_body = body_preview.lower()
    return "ucinetid" in lower_body and "password" in lower_body


def _is_anti_bot(status_code: int, headers: Mapping[str, str], body_preview: str) -> bool:
    if status_code not in {403, 429, 503}:
        return False
    lower_body = body_preview.lower()
    if any(marker in lower_body for marker in _ANTIBOT_MARKERS):
        return True
    server = headers.get("server", "").lower()
    return status_code == 403 and ("cloudflare" in server or "akamai" in server)


def _count_json_items(payload: object) -> int | None:
    if isinstance(payload, list):
        return len(payload)
    if isinstance(payload, dict):
        for key in ("items", "jobs", "data", "articles", "results", "feed", "posts"):
            val = payload.get(key)
            if isinstance(val, list):
                return len(val)
        return 1 if payload else 0
    return None


def _inspect_response(
    source: SourceDefinition, response: httpx.Response
) -> tuple[str, int | None, str]:
    final_url = str(response.url)
    body_text = response.text or ""
    preview = body_text[:4000]

    if _is_sso_redirect(final_url, preview):
        return "sso_gated", None, f"Redirected or gated by SSO login ({final_url})"

    if _is_anti_bot(response.status_code, response.headers, preview):
        return "blocked", None, f"HTTP {response.status_code} anti-bot / WAF challenge"

    if response.status_code >= 400:
        return "blocked", None, f"HTTP {response.status_code}"

    if source.source_type == SourceType.RSS:
        parsed = feedparser.parse(body_text)
        count = len(parsed.entries)
        if count > 0:
            title = parsed.feed.get("title", "RSS/Atom feed")
            return "verified", count, f"Parsed {count} entries ({title})"
        if parsed.bozo:
            return "blocked", 0, f"Invalid RSS/Atom payload: {parsed.bozo_exception}"
        return "parse_warning", 0, "Feed parsed with 0 entries"

    if source.source_type == SourceType.OFFICIAL_API:
        try:
            payload = response.json()
        except ValueError as exc:
            return "blocked", None, f"Invalid JSON response: {exc}"
        count = _count_json_items(payload)
        return "verified", count, f"Valid JSON response (items={count})"

    if source.source_type == SourceType.WEB_EXTRACT:
        stripped = re.sub(r"<[^>]+>", " ", body_text)
        text_len = len(" ".join(stripped.split()))
        if text_len < 150:
            return "parse_warning", None, f"Very little HTML text ({text_len} chars; likely JS SPA)"
        return "verified", None, f"Accessible HTML ({text_len} text chars)"

    return "verified", None, f"HTTP {response.status_code}"


def probe_source(source: SourceDefinition, client: httpx.Client) -> ProbeResult:
    """Probe a single SourceDefinition for connectivity and payload parsability."""
    if source.url is None:
        return ProbeResult(
            source_id=source.id,
            category=source.category,
            source_type=source.source_type,
            detected_status="skipped",
            detail="No URL (email_alert / non-HTTP source)",
        )

    url_str = str(source.url)
    try:
        response = client.get(url_str)
        detected, count, detail = _inspect_response(source, response)
        return ProbeResult(
            source_id=source.id,
            category=source.category,
            source_type=source.source_type,
            url=url_str,
            http_status=response.status_code,
            final_url=str(response.url),
            content_type=response.headers.get("content-type"),
            detected_status=detected,
            item_count=count,
            detail=detail,
        )
    except httpx.HTTPError as exc:
        return ProbeResult(
            source_id=source.id,
            category=source.category,
            source_type=source.source_type,
            url=url_str,
            detected_status="error",
            detail=f"{type(exc).__name__}: {exc}",
        )


def probe_sources(
    sources: list[SourceDefinition],
    client: httpx.Client | None = None,
) -> list[ProbeResult]:
    """Probe a list of sources, reusing a single HTTPX client."""
    if client is not None:
        return [probe_source(src, client) for src in sources]

    with httpx.Client(
        headers={"User-Agent": USER_AGENT},
        timeout=DEFAULT_TIMEOUT,
        follow_redirects=True,
    ) as managed_client:
        return [probe_source(src, managed_client) for src in sources]


def format_probe_markdown(results: list[ProbeResult]) -> str:
    """Render probe results as a Markdown summary table."""
    lines = [
        "| Source ID | Category | Type | HTTP | Status | Items | Detail |",
        "| :--- | :--- | :--- | :--- | :--- | :--- | :--- |",
    ]
    for r in results:
        http_str = str(r.http_status) if r.http_status is not None else "-"
        items_str = str(r.item_count) if r.item_count is not None else "-"
        detail_safe = r.detail.replace("|", "\\|")
        lines.append(
            f"| `{r.source_id}` | {r.category} | {r.source_type} | {http_str} "
            f"| **{r.detected_status}** | {items_str} | {detail_safe} |"
        )
    return "\n".join(lines)
