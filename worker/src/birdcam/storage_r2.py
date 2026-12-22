"""Upload files to Cloudflare R2. Everything in the bucket is public."""

from pathlib import Path

import boto3
from boto3.exceptions import Boto3Error
from botocore.config import Config as BotoConfig
from botocore.exceptions import BotoCoreError, ClientError

from birdcam.config import R2Config

CONTENT_TYPES = {".mp4": "video/mp4", ".jpg": "image/jpeg"}


class StorageError(Exception):
    """R2 refused an upload or could not be reached."""


class R2Storage:
    def __init__(self, config: R2Config):
        self._bucket = config.bucket
        self._client = boto3.client(
            "s3",
            endpoint_url=f"https://{config.account_id}.r2.cloudflarestorage.com",
            aws_access_key_id=config.access_key_id,
            aws_secret_access_key=config.secret_access_key,
            region_name="auto",
            config=BotoConfig(retries={"max_attempts": 4, "mode": "standard"}),
        )

    def upload(self, path: Path, key: str) -> None:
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
