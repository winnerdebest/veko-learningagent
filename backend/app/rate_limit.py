"""Lightweight in-memory sliding-window rate limiter for auth and upload endpoints."""

from collections import deque
import threading
import time

from fastapi import HTTPException, Request

from app.config import settings


def get_client_ip(request: Request) -> str:
    """Resolve client IP safely behind Koyeb/Render/Cloudflare reverse proxies."""
    xff = request.headers.get("x-forwarded-for", "").strip()
    if xff:
        first = xff.split(",")[0].strip()
        if first:
            return first
    real_ip = request.headers.get("x-real-ip", "").strip()
    if real_ip:
        return real_ip
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


class SlidingWindowRateLimiter:
    def __init__(self, max_buckets: int = 10_000) -> None:
        self._lock = threading.Lock()
        self._hits: dict[tuple[str, str], deque[float]] = {}
        self._max_buckets = max_buckets

    def check(
        self,
        request: Request,
        bucket: str,
        *,
        limit: int,
        window_seconds: int,
        detail: str = "Too many requests. Please wait a moment and try again.",
    ) -> None:
        if not settings.rate_limit_enabled:
            return
        ip = get_client_ip(request)
        now = time.monotonic()
        cutoff = now - window_seconds
        key = (bucket, ip)

        with self._lock:
            if len(self._hits) > self._max_buckets:
                # Prune empty/expired buckets to cap memory
                stale = [k for k, dq in self._hits.items() if not dq or dq[-1] < cutoff]
                for k in stale:
                    self._hits.pop(k, None)

            dq = self._hits.get(key)
            if dq is None:
                dq = deque()
                self._hits[key] = dq
            while dq and dq[0] <= cutoff:
                dq.popleft()
            if len(dq) >= limit:
                retry_after = max(1, int(window_seconds - (now - dq[0])))
                raise HTTPException(
                    status_code=429,
                    detail=detail,
                    headers={"Retry-After": str(retry_after)},
                )
            dq.append(now)

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


rate_limiter = SlidingWindowRateLimiter()
