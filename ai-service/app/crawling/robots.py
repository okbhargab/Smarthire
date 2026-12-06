"""Robots.txt parser and per-domain cache to enforce ethical crawling."""

import logging
from urllib.parse import urlparse
from urllib.robotparser import RobotFileParser

import requests

logger = logging.getLogger(__name__)

USER_AGENT = "ProofrBot/0.1 (+https://github.com/okbhargab/Smarthire)"


class RobotsChecker:
    """Fetches and caches robots.txt rules per origin."""

    def __init__(self, user_agent: str = USER_AGENT, timeout: float = 5.0) -> None:
        self.user_agent = user_agent
        self.timeout = timeout
        self._cache: dict[str, RobotFileParser | None] = {}

    def _get_parser(self, origin: str) -> RobotFileParser | None:
        if origin in self._cache:
            return self._cache[origin]

        robots_url = f"{origin}/robots.txt"
        parser = RobotFileParser()
        parser.set_url(robots_url)

        try:
            resp = requests.get(
                robots_url,
                headers={"User-Agent": self.user_agent},
                timeout=self.timeout,
            )
            if resp.status_code in (401, 403):
                # Treat restricted robots.txt conservatively as disallow-all
                parser.parse(["User-agent: *", "Disallow: /"])
            elif resp.status_code >= 400:
                # Standard robots.txt convention: 404 means no disallow rules
                parser.allow_all = True
            else:
                parser.parse(resp.text.splitlines())
        except requests.RequestException as exc:
            logger.debug("Could not fetch %s (%s); allowing cautious fetch", robots_url, exc)
            parser.allow_all = True

        self._cache[origin] = parser
        return parser

    def can_fetch(self, url: str) -> bool:
        parsed = urlparse(url)
        if parsed.scheme not in ("http", "https") or not parsed.netloc:
            return False
        origin = f"{parsed.scheme}://{parsed.netloc}"
        parser = self._get_parser(origin)
        if parser is None:
            return True
        return parser.can_fetch(self.user_agent, url)


robots_checker = RobotsChecker()