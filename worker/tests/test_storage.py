import pytest

from birdcam.config import R2Config
from birdcam.storage_r2 import R2Storage, StorageError


class FakeClient:
    def __init__(self, sizes):
        self.sizes, self.uploads = sizes, []

    def get_paginator(self, _):
        return self

    def paginate(self, Bucket):  # noqa: N803
        return [{"Contents": [{"Size": s}]} for s in self.sizes] + [{}]

    def upload_file(self, path, bucket, key, ExtraArgs):  # noqa: N803
        self.uploads.append(key)


def test_upload_stops_at_the_limit(tmp_path):
    storage = R2Storage(R2Config("a", "b", "c", "bucket"), max_gb=1e-6)  # 1000 bytes
    storage._client = FakeClient([300, 300])
    path = tmp_path / "a.jpg"
    path.write_bytes(b"x" * 200)
    storage.upload(path, "1.jpg")
    storage.upload(path, "2.jpg")
    with pytest.raises(StorageError, match="limit"):
        storage.upload(path, "3.jpg")
    assert storage._client.uploads == ["1.jpg", "2.jpg"]
