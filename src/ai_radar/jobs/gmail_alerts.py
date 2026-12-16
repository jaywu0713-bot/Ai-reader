"""Gmail API job alert parser for LinkedIn / Indeed / Handshake emails.

NOTE: When configuring Google Cloud OAuth for Gmail API, set the app publishing
status to 'In production' — apps left in 'Testing' expire refresh tokens every 7 days.
"""

import base64
import os
import re
from typing import Any
from urllib.parse import parse_qs, urlsplit

import httpx
from bs4 import BeautifulSoup
from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials

from ai_radar.models import CredibilityTier, RawItem, SourceCategory

GMAIL_API_BASE = "https://gmail.googleapis.com/gmail/v1/users/me"
GMAIL_TOKEN_URI = "https://oauth2.googleapis.com/token"
_JOB_LINK_HINTS = (
    "linkedin.com/jobs",
    "linkedin.com/comm/jobs",
    "indeed.com/",
    "joinhandshake.com/",
    "greenhouse.io",
)


def _decode_base64url(data: str) -> str:
    padded = data + "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8", errors="replace")


def _extract_email_body(payload: dict[str, Any]) -> str:
    body_data = (payload.get("body") or {}).get("data")
    if body_data:
        return _decode_base64url(body_data)
    for part in payload.get("parts") or []:
        mime = part.get("mimeType", "")
        if mime in {"text/html", "text/plain"}:
            part_data = (part.get("body") or {}).get("data")
            if part_data:
                return _decode_base64url(part_data)
        nested = _extract_email_body(part)
        if nested:
            return nested
    return ""


def parse_job_alert_email(
    subject: str,
    sender: str,
    body_html_or_text: str,
    source_id: str = "gmail-job-alerts",
) -> list[RawItem]:
    """Parse job links and titles from a LinkedIn / Indeed / Handshake alert email."""
    items: list[RawItem] = []
    seen_urls: set[str] = set()

    if "<" in body_html_or_text and ">" in body_html_or_text:
        soup = BeautifulSoup(body_html_or_text, "html.parser")
        for anchor in soup.find_all("a", href=True):
            href = anchor["href"].strip()
            title = " ".join(anchor.get_text(" ", strip=True).split())
            if not title or len(title) < 6:
                continue
            if not any(hint in href.lower() for hint in _JOB_LINK_HINTS):
                continue
            if href in seen_urls:
                continue
            seen_urls.add(href)
            items.append(
                RawItem(
                    source_id=source_id,
                    category=SourceCategory.JOBS,
                    credibility_tier=CredibilityTier.AGGREGATOR,
                    title=title[:200],
                    url=href,
                    summary=f"From email alert: {subject} ({sender})",
                )
            )
    else:
        for match in re.finditer(r"(https?://\S+)", body_html_or_text):
            href = match.group(1).rstrip(").,>")
            if not any(hint in href.lower() for hint in _JOB_LINK_HINTS):
                continue
            if href in seen_urls:
                continue
            seen_urls.add(href)
            items.append(
                RawItem(
                    source_id=source_id,
                    category=SourceCategory.JOBS,
                    credibility_tier=CredibilityTier.AGGREGATOR,
                    title=subject[:200] or "Job Alert",
                    raw_metadata={"title_from_subject": True},
                    url=href,
                    summary=f"From email alert: {subject} ({sender})",
                )
            )

    return items


def _get_access_token(
    client_id: str | None = None,
    client_secret: str | None = None,
    refresh_token: str | None = None,
) -> str:
    cid = client_id or os.getenv("GMAIL_CLIENT_ID")
    csec = client_secret or os.getenv("GMAIL_CLIENT_SECRET")
    rtok = refresh_token or os.getenv("GMAIL_REFRESH_TOKEN")
    if not cid or not csec or not rtok:
        raise ValueError(
            "GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, and GMAIL_REFRESH_TOKEN must be set."
        )
    creds = Credentials(
        token=None,
        refresh_token=rtok,
        token_uri=GMAIL_TOKEN_URI,
        client_id=cid,
        client_secret=csec,
    )
    creds.refresh(Request())
    return str(creds.token)


def fetch_gmail_job_alerts(
    max_messages: int = 10,
    query: str | None = None,
    access_token: str | None = None,
    client: httpx.Client | None = None,
) -> list[RawItem]:
    """Fetch and parse recent job alert emails from Gmail API."""
    token = access_token or _get_access_token()
    search_q = query or os.getenv("GMAIL_QUERY", "label:ai-radar-jobs newer_than:2d")
    headers = {"Authorization": f"Bearer {token}"}

    def _run(active_client: httpx.Client) -> list[RawItem]:
        list_resp = active_client.get(
            f"{GMAIL_API_BASE}/messages",
            headers=headers,
            params={"q": search_q, "maxResults": max_messages},
        )
        list_resp.raise_for_status()
        msg_refs = list_resp.json().get("messages") or []

        parsed_items: list[RawItem] = []
        for ref in msg_refs:
            msg_id = ref["id"]
            msg_resp = active_client.get(
                f"{GMAIL_API_BASE}/messages/{msg_id}",
                headers=headers,
                params={"format": "full"},
            )
            msg_resp.raise_for_status()
            payload = msg_resp.json().get("payload") or {}
            hdrs = {h["name"].lower(): h["value"] for h in payload.get("headers") or []}
            body = _extract_email_body(payload)
            parsed_items.extend(
                parse_job_alert_email(
                    subject=hdrs.get("subject", "Job Alert"),
                    sender=hdrs.get("from", "unknown"),
                    body_html_or_text=body,
                )
            )
        return parsed_items

    if client is not None:
        return _run(client)

    with httpx.Client(timeout=15.0) as managed_client:
        return _run(managed_client)


def career_links(items: list[RawItem]) -> list[dict[str, str]]:
    """Only pass canonical posting URLs and anchor titles to the private career view."""
    links: dict[str, dict[str, str]] = {}
    for item in items:
        try:
            u = urlsplit(str(item.url))
            host = u.hostname or ""
            if u.scheme != "https" or u.username or u.password or u.port:
                continue
        except ValueError:
            continue
        if re.fullmatch(r"(?:[a-z0-9-]+\.)*linkedin\.com", host):
            match = re.fullmatch(r"/(?:comm/)?jobs/view/(?:[^/]*-)?(\d+)/?", u.path)
            job_id = match[1] if match else parse_qs(u.query).get("currentJobId", [""])[0]
            if not u.path.startswith(("/jobs/", "/comm/jobs/")) or not job_id.isdecimal():
                continue
            url = f"https://www.linkedin.com/jobs/view/{job_id}/"
        elif re.fullmatch(r"(?:[a-z0-9-]+\.)*joinhandshake\.com", host) and re.fullmatch(
            r"/(?:(?:stu/|public/)?jobs|job-search)/\d+/?", u.path
        ):
            url = f"https://{host}{u.path}"
        else:
            continue
        links[url] = {
            "url": url,
            "title": "" if item.raw_metadata.get("title_from_subject") else item.title,
        }
    return list(links.values())
