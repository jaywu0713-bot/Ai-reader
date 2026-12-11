"""Base collector abstraction with Tenacity retry and polite rate limiting."""

import time
from abc import ABC, abstractmethod

import httpx
from tenacity import retry, retry_if_exception_type, stop_after_attempt, wait_exponential_jitter

from ai_radar.models import RawItem, SourceDefinition

USER_AGENT = "ai-radar-collector/0.1 (+https://github.com/ai-radar)"
RETRYABLE_STATUS_CODES = {429, 500, 502, 503, 504}


class RetryableHTTPError(Exception):
    """Raised on transient HTTP status codes (429 / 5xx) to trigger Tenacity retry."""

    def __init__(self, status_code: int, url: str) -> None:
        self.status_code = status_code
        self.url = url
        super().__init__(f"Retryable HTTP {status_code} for {url}")


class BaseCollector(ABC):
    """Abstract base class for all source collectors."""

    def __init__(self, request_delay: float = 0.2) -> None:
        self.request_delay = request_delay

    @retry(
        reraise=True,
        stop=stop_after_attempt(3),
        wait=wait_exponential_jitter(max=4.0),
        retry=retry_if_exception_type(
            (httpx.TimeoutException, httpx.TransportError, RetryableHTTPError)
        ),
    )
    def fetch(self, client: httpx.Client, url: str) -> httpx.Response:
        """Perform an HTTP GET with Tenacity exponential backoff on transient failures."""
        if self.request_delay > 0:
            time.sleep(self.request_delay)
        response = client.get(url)
        if response.status_code in RETRYABLE_STATUS_CODES:
            raise RetryableHTTPError(response.status_code, url)
        response.raise_for_status()
        return response

    @abstractmethod
    def collect(
        self,
        source: SourceDefinition,
        client: httpx.Client,
        limit: int = 20,
    ) -> list[RawItem]:
        """Fetch and normalize items from the given source."""
