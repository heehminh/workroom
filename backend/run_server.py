"""콘솔 창 없이 백그라운드로 서버를 띄운다 (PC 시작 시 자동 실행용).

    .venv\\Scripts\\pythonw.exe run_server.py --port 8765

- pythonw 는 콘솔이 없으므로 모든 출력은 data/server.log 에 남긴다 (5MB 넘으면 server.log.1 로 넘김).
- 이미 그 포트에서 서버가 돌고 있으면 아무것도 하지 않고 끝난다.
- 실행 중에는 data/server.pid 에 프로세스 번호를 적어 둔다 (stop.cmd 가 사용).
"""
import argparse
import os
import socket
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(BACKEND_DIR))
os.chdir(BACKEND_DIR)

from app.config import DB_PATH  # noqa: E402

LOG_MAX_BYTES = 5 * 1024 * 1024


def port_in_use(host: str, port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.5)
        return s.connect_ex((host, port)) == 0


def open_log(data_dir: Path):
    log_path = data_dir / "server.log"
    if log_path.exists() and log_path.stat().st_size > LOG_MAX_BYTES:
        log_path.replace(data_dir / "server.log.1")
    return open(log_path, "a", encoding="utf-8", buffering=1)


def main() -> None:
    parser = argparse.ArgumentParser(description="내 작업실 서버 (백그라운드)")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=int(os.environ.get("WORKROOM_PORT") or os.environ.get("CSV_VIEWER_PORT") or 8765))
    args = parser.parse_args()

    data_dir = DB_PATH.parent
    data_dir.mkdir(parents=True, exist_ok=True)
    log = open_log(data_dir)
    sys.stdout = sys.stderr = log  # pythonw 에서는 둘 다 None 이라 uvicorn 로그가 실패한다

    if port_in_use(args.host, args.port):
        print(f"포트 {args.port} 가 이미 사용 중이라 시작하지 않습니다.", flush=True)
        return

    pid_file = data_dir / "server.pid"
    pid_file.write_text(str(os.getpid()), encoding="ascii")
    try:
        import uvicorn

        print(f"서버 시작: http://{args.host}:{args.port} (pid {os.getpid()})", flush=True)
        uvicorn.run("app.main:app", host=args.host, port=args.port, use_colors=False)
    finally:
        pid_file.unlink(missing_ok=True)


if __name__ == "__main__":
    main()
