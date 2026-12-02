import logging
from pathlib import Path

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError

from app.config import settings

logger = logging.getLogger("veko.storage")


class StorageService:
    """Stores uploaded PDFs and slide images in Cloudflare R2 (or local disk if R2 is unset)."""

    def __init__(self, local_dir: Path | None = None, force_local: bool = False) -> None:
        self._local_dir = local_dir or (settings.data_dir.parent / "uploads")
        self._local_dir.mkdir(parents=True, exist_ok=True)
        self._force_local = force_local
        self._client = None

    @property
    def uses_r2(self) -> bool:
        return (not self._force_local) and settings.r2_configured

    def _get_client(self):
        if self._client is None:
            self._client = boto3.client(
                "s3",
                endpoint_url=settings.r2_endpoint_url.strip(),
                aws_access_key_id=settings.r2_access_key_id.strip(),
                aws_secret_access_key=settings.r2_secret_access_key.strip(),
                region_name="auto",
                config=Config(signature_version="s3v4"),
            )
        return self._client

    def _local_path(self, key: str) -> Path:
        safe = key.lstrip("/").replace("..", "")
        path = self._local_dir / safe
        path.parent.mkdir(parents=True, exist_ok=True)
        return path

    def upload_bytes(self, key: str, data: bytes, content_type: str = "application/octet-stream") -> str:
        if self.uses_r2:
            self._get_client().put_object(
                Bucket=settings.r2_bucket_name.strip(),
                Key=key,
                Body=data,
                ContentType=content_type,
            )
            return key
        self._local_path(key).write_bytes(data)
        return key

    def download_bytes(self, key: str) -> bytes | None:
        if self.uses_r2:
            try:
                resp = self._get_client().get_object(
                    Bucket=settings.r2_bucket_name.strip(),
                    Key=key,
                )
                return resp["Body"].read()
            except ClientError as exc:
                code = exc.response.get("Error", {}).get("Code", "")
                if code in ("NoSuchKey", "404"):
                    return None
                logger.warning("R2 download failed for %s: %s", key, exc)
                return None
        path = self._local_path(key)
        return path.read_bytes() if path.exists() else None

    def delete_object(self, key: str) -> None:
        if self.uses_r2:
            try:
                self._get_client().delete_object(
                    Bucket=settings.r2_bucket_name.strip(),
                    Key=key,
                )
            except Exception as exc:
                logger.warning("R2 delete failed for %s: %s", key, exc)
            return
        path = self._local_path(key)
        if path.exists():
            path.unlink()


storage_service = StorageService()
