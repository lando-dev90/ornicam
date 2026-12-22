"""Upload files to Cloudflare R2. Everything in the bucket is public."""

from pathlib import Path

import boto3
from boto3.exceptions import Boto3Error
from botocore.config import Config as BotoConfig
from botocore.exceptions import BotoCoreError, ClientError

from birdcam.config import R2Config

CONTENT_TYPES = {".mp4": "video/mp4", ".jpg": "image/jpeg"}


class StorageError(Exception):
    """R2 refused a request or could not be reached."""


class R2Storage:
    def __init__(self, config: R2Config, max_gb: float):
        self._bucket = config.bucket
        self._max_bytes = int(max_gb * 1e9)
        self._used_bytes: int | None = None
        self._client = boto3.client(
            "s3",
            endpoint_url=f"https://{config.account_id}.r2.cloudflarestorage.com",
            aws_access_key_id=config.access_key_id,
            aws_secret_access_key=config.secret_access_key,
            region_name="auto",
            config=BotoConfig(retries={"max_attempts": 4, "mode": "standard"}),
        )

    def used_bytes(self) -> int:
        """Return the size of everything in the bucket."""
        try:
            pages = self._client.get_paginator("list_objects_v2").paginate(
                Bucket=self._bucket
            )
            return sum(
                item["Size"] for page in pages for item in page.get("Contents", [])
            )
        except (BotoCoreError, ClientError) as error:
            raise StorageError(
                f"Could not read the bucket size: {type(error).__name__}"
            ) from None

    def upload(self, path: Path, key: str) -> None:
        """Upload a file, unless that could take the bucket out of the free tier.

        Cloudflare has no spending limit for R2, so this is the limit.
        """
        if self._used_bytes is None:
            self._used_bytes = self.used_bytes()
        size = path.stat().st_size
        if self._used_bytes + size > self._max_bytes:
            raise StorageError(
                f"The bucket is at its limit of {self._max_bytes / 1e9:g} GB. "
                "Nothing was uploaded."
            )
        try:
            self._client.upload_file(
                str(path),
                self._bucket,
                key,
                ExtraArgs={
                    "ContentType": CONTENT_TYPES[path.suffix],
                    "CacheControl": "public, max-age=31536000, immutable",
                },
            )
        except (Boto3Error, BotoCoreError, ClientError) as error:
            raise StorageError(f"Upload to R2 failed: {type(error).__name__}") from None
        self._used_bytes += size

    def download(self, key: str, dest: Path) -> None:
        try:
            self._client.download_file(self._bucket, key, str(dest))
        except (Boto3Error, BotoCoreError, ClientError) as error:
            raise StorageError(
                f"Download from R2 failed: {type(error).__name__}"
            ) from None
