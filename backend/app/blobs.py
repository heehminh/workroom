"""파일 보관함의 파일 내용 저장소.

파일은 내용의 SHA-256 해시를 이름으로 저장한다 (root/ab/abcdef...).
같은 내용은 한 번만 저장되고, 이름이 곧 무결성 검사값이 된다.
어떤 버전이 이 파일을 쓰는지는 DB(vault_versions.sha256)가 관리한다.
"""
import hashlib
import os
import uuid
from pathlib import Path

CHUNK = 1024 * 1024


class TooLarge(Exception):
    pass


class BlobStore:
    def __init__(self, root: Path):
        self.root = root

    def path_for(self, sha256: str) -> Path:
        return self.root / sha256[:2] / sha256

    async def save(self, read_chunk, max_bytes: int) -> tuple[str, int]:
        """read_chunk(n) 로 조금씩 읽어 저장하고 (sha256, 크기) 를 돌려준다.
        max_bytes 를 넘으면 쓰던 파일을 지우고 TooLarge 를 던진다."""
        tmp_dir = self.root / "tmp"
        tmp_dir.mkdir(parents=True, exist_ok=True)
        tmp = tmp_dir / uuid.uuid4().hex
        digest = hashlib.sha256()
        size = 0
        try:
            with open(tmp, "wb") as out:
                while chunk := await read_chunk(CHUNK):
                    size += len(chunk)
                    if size > max_bytes:
                        raise TooLarge()
                    digest.update(chunk)
                    out.write(chunk)
            sha = digest.hexdigest()
            final = self.path_for(sha)
            if final.exists():
                tmp.unlink()
            else:
                final.parent.mkdir(parents=True, exist_ok=True)
                os.replace(tmp, final)
            return sha, size
        except BaseException:
            tmp.unlink(missing_ok=True)
            raise

    def delete(self, sha256: str) -> None:
        self.path_for(sha256).unlink(missing_ok=True)
