"""Zero-Git uploader for LexiVault -> GitHub -> 1-click Render Blueprint deploy.

Uses pure Python 3.12 stdlib + GitHub REST Git Data API so Windows users
do not need Git installed locally. Strictly uses an allowlist so local SQLite
databases under data/ are NEVER uploaded.
"""

from __future__ import annotations

import argparse
import base64
import json
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent

ALLOWED_TOP_FILES = (
    "server.py",
    "render.yaml",
    "requirements.txt",
    "Procfile",
    ".gitignore",
    "DEPLOY_RENDER.md",
    "deploy_to_github.py",
)

SKIP_NAMES = {"__pycache__", ".DS_Store", ".env", "data"}
SKIP_SUFFIXES = (".pyc", ".pyo", ".sqlite3", ".sqlite3-wal", ".sqlite3-shm")
TOKEN_URL = "https://github.com/settings/tokens/new?scopes=repo,gist&description=LexiVault+Render"


def sanitize_token(raw: str) -> str:
    """Strip whitespace, Bearer prefix, quotes, and Windows Ctrl+V control bytes."""
    cleaned = str(raw or "").strip()
    if cleaned.lower().startswith("bearer "):
        cleaned = cleaned[7:].strip()
    return re.sub(r"[\x00-\x20\"']+", "", cleaned)


def _try_get_clipboard_token() -> str:
    try:
        import pyperclip  # type: ignore

        cand = sanitize_token(pyperclip.paste())
        if cand.startswith(("ghp_", "github_pat_")) and len(cand) >= 20:
            return cand
    except Exception:
        pass
    return ""


def collect_deploy_files(root_dir: Path = ROOT_DIR) -> dict[str, bytes]:
    """Collect only safe, explicitly allowlisted code files with POSIX paths."""
    root = Path(root_dir).resolve()
    files: dict[str, bytes] = {}

    for name in ALLOWED_TOP_FILES:
        path = root / name
        if path.is_file():
            files[name] = path.read_bytes()

    for sub in ("static", "tests"):
        sub_dir = root / sub
        if not sub_dir.is_dir():
            continue
        for item in sorted(sub_dir.rglob("*")):
            if not item.is_file():
                continue
            rel_parts = item.relative_to(root).parts
            if any(part in SKIP_NAMES for part in rel_parts):
                continue
            if item.name.endswith(SKIP_SUFFIXES):
                continue
            if sub == "tests" and item.suffix != ".py":
                continue
            files[item.relative_to(root).as_posix()] = item.read_bytes()

    return files


def _gh_request(
    method: str, path: str, token: str, payload: dict[str, Any] | None = None
) -> dict[str, Any]:
    url = f"https://api.github.com{path}"
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(
        url,
        data=data,
        headers={
            "Authorization": f"Bearer {token}",
            "Accept": "application/vnd.github+json",
            "Content-Type": "application/json",
            "User-Agent": "LexiVault-Deploy/1.0",
        },
        method=method,
    )
    with urllib.request.urlopen(req, timeout=20.0) as resp:
        raw = resp.read().decode("utf-8")
        return json.loads(raw) if raw else {}


def verify_github_token(token: str) -> str:
    user = _gh_request("GET", "/user", token)
    owner = str(user.get("login") or "").strip()
    if not owner:
        raise RuntimeError("Token GitHub không hợp lệ.")
    return owner


def push_to_github(
    token: str, repo_name: str = "lexivault", private: bool = False, owner: str = ""
) -> tuple[str, str]:
    owner = owner or verify_github_token(token)

    repo_exists = True
    try:
        repo_info = _gh_request("GET", f"/repos/{owner}/{repo_name}", token)
    except urllib.error.HTTPError as ex:
        if ex.code == 404:
            repo_exists = False
            repo_info = _gh_request(
                "POST",
                "/user/repos",
                token,
                {
                    "name": repo_name,
                    "description": "LexiVault — FSRS-6 English Vocabulary Learning Web App",
                    "private": private,
                    "auto_init": True,
                },
            )
        else:
            raise

    branch = str(repo_info.get("default_branch") or "main")
    ref = _gh_request("GET", f"/repos/{owner}/{repo_name}/git/ref/heads/{branch}", token)
    parent_sha = ref["object"]["sha"]
    parent_commit = _gh_request(
        "GET", f"/repos/{owner}/{repo_name}/git/commits/{parent_sha}", token
    )
    base_tree_sha = parent_commit["tree"]["sha"]

    files = collect_deploy_files(ROOT_DIR)
    print(f"Đang tải lên {len(files)} tệp vào https://github.com/{owner}/{repo_name} ...", flush=True)

    tree_entries: list[dict[str, Any]] = []
    for rel_path, content_bytes in sorted(files.items()):
        blob = _gh_request(
            "POST",
            f"/repos/{owner}/{repo_name}/git/blobs",
            token,
            {
                "content": base64.b64encode(content_bytes).decode("ascii"),
                "encoding": "base64",
            },
        )
        tree_entries.append(
            {
                "path": rel_path,
                "mode": "100644",
                "type": "blob",
                "sha": blob["sha"],
            }
        )

    new_tree = _gh_request(
        "POST",
        f"/repos/{owner}/{repo_name}/git/trees",
        token,
        {"base_tree": base_tree_sha, "tree": tree_entries},
    )
    commit_msg = "Deploy LexiVault FSRS-6 for Render" if not repo_exists else "Update LexiVault FSRS-6"
    new_commit = _gh_request(
        "POST",
        f"/repos/{owner}/{repo_name}/git/commits",
        token,
        {
            "message": commit_msg,
            "tree": new_tree["sha"],
            "parents": [parent_sha],
        },
    )
    _gh_request(
        "PATCH",
        f"/repos/{owner}/{repo_name}/git/refs/heads/{branch}",
        token,
        {"sha": new_commit["sha"], "force": False},
    )
    repo_url = f"https://github.com/{owner}/{repo_name}"
    render_url = f"https://dashboard.render.com/blueprint/new?repo={repo_url}"
    return repo_url, render_url


def main() -> int:
    parser = argparse.ArgumentParser(description="Upload LexiVault to GitHub without Git CLI")
    parser.add_argument("--token", default="", help="GitHub Personal Access Token (repo + gist)")
    parser.add_argument("--repo", default="", help="Repository name (default: lexivault)")
    parser.add_argument("--private", action="store_true", help="Create as private repository")
    args = parser.parse_args()

    print("=== Đưa LexiVault lên GitHub & Render (Không cần cài Git) ===\n")
    token = sanitize_token(args.token)
    if not token:
        clip = _try_get_clipboard_token()
        if clip:
            masked = f"{clip[:8]}...{clip[-4:]}"
            print(f"Đã phát hiện GitHub Token trong Clipboard ({masked}).")
            entered = input("Nhấn Enter để dùng mã này, hoặc dán mã khác rồi Enter: ")
            token = sanitize_token(entered) or clip
        else:
            print("1) Đăng nhập GitHub rồi mở link sau để tạo Token (đã tích sẵn quyền repo + gist):")
            print(f"   {TOKEN_URL}\n")
            entered = input(
                "2) Dán mã GitHub Token (bắt đầu bằng ghp_...) rồi nhấn Enter (chuột phải hoặc Ctrl+V): "
            )
            token = sanitize_token(entered)

    if not token:
        print("Chưa nhập token. Đã hủy.")
        return 1

    print("Đang kiểm tra GitHub Token...", flush=True)
    try:
        owner = verify_github_token(token)
        print(f"Xác thực thành công tài khoản GitHub: @{owner}!\n")
    except urllib.error.HTTPError as ex:
        if ex.code == 401:
            print("\nLỗi 401 (Bad credentials): Mã token không đúng hoặc chưa được tạo xong.")
            print("Hãy kiểm tra lại 4 bước nhanh:")
            print("  1. Đăng nhập tài khoản GitHub trên trình duyệt trước.")
            print(f"  2. Mở lại link: {TOKEN_URL}")
            print("  3. Kéo xuống cuối trang, bấm nút màu xanh lá 'Generate token'.")
            print("  4. Bấm biểu tượng Copy lấy mã bắt đầu bằng 'ghp_...' rồi chạy lại lệnh này.")
            return 1
        detail = ex.read().decode("utf-8", errors="ignore")
        print(f"\nLỗi GitHub API ({ex.code}): {detail}")
        return 1
    except Exception as ex:
        print(f"\nKhông kết nối được GitHub: {ex}")
        return 1

    repo = args.repo.strip()
    if not repo:
        entered = input("3) Tên kho GitHub (nhấn Enter để dùng mặc định 'lexivault'): ").strip()
        repo = entered or "lexivault"

    private = args.private
    if not args.token and not args.private:
        vis = input("4) Chế độ kho [1] Public (khuyên dùng cho Render 1-click) / [2] Private (mặc định 1): ").strip()
        private = vis == "2"

    try:
        repo_url, render_url = push_to_github(token, repo_name=repo, private=private, owner=owner)
    except urllib.error.HTTPError as ex:
        detail = ex.read().decode("utf-8", errors="ignore")
        print(f"\nLỗi GitHub API ({ex.code}): {detail}")
        return 1
    except Exception as ex:
        print(f"\nLỗi: {ex}")
        return 1

    print("\n=== THÀNH CÔNG! ===")
    print(f"Kho GitHub của bạn: {repo_url}")
    print("\nBước cuối — Mở link dưới đây để Render tự động tạo web 24/7:")
    print(f"  {render_url}")
    print("\nMẸO QUAN TRỌNG (để tài khoản không bao giờ bị mất khi Render free ngủ sau 15 phút):")
    print("  Trên màn hình Render, dán chính GitHub Token vừa dùng vào ô:")
    print("  LEXIVAULT_BACKUP_GIST_TOKEN")
    print("  rồi bấm 'Deploy Blueprint' (hoặc 'Apply').")
    return 0


if __name__ == "__main__":
    sys.exit(main())
