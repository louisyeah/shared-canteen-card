#!/usr/bin/env python3
"""仓库结构与敏感信息自检。

用法：python3 scripts/check_repo.py
用于本地提交前自检，也由 .github/workflows/ci.yml 在 PR 上调用。
"""
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ERRORS = []

REQUIRED_FILES = [
    "LICENSE",
    "README.md",
    "CONTRIBUTING.md",
    "CHANGELOG.md",
    "SECURITY.md",
    "CODE_OF_CONDUCT.md",
    ".gitignore",
    "project.config.json",
    "cloudfunctions/cardApi/index.js",
    "miniprogram/app.json",
]

# 只匹配具体的凭据形态，避免把文档中的说明文字误报为泄露。
SECRET_PATTERNS = [
    (re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"), "私钥内容"),
    (re.compile(r"\b[0-9a-f]{32}\b", re.I), "疑似 AppSecret / 32 位十六进制密钥"),
    (re.compile(r"canteen-card-[0-9a-z]{16,}", re.I), "云环境 ID"),
    (re.compile(r"(?:appsecret|api[_-]?key|access[_-]?token)\s*[:=]\s*['\"][^'\"]+['\"]", re.I), "硬编码凭据"),
]

SCAN_EXTENSIONS = {".js", ".json", ".wxml", ".wxss", ".md", ".yml", ".yaml", ".html", ""}
SKIP_DIRS = {".git", ".workbuddy", "node_modules"}


def rel(path):
    return path.relative_to(ROOT).as_posix()


def repo_files():
    """返回会进入仓库的文件：已跟踪 + 未被 .gitignore 排除的新文件。"""
    try:
        out = subprocess.check_output(
            ["git", "ls-files", "--cached", "--others", "--exclude-standard"],
            cwd=ROOT, text=True,
        )
        return [ROOT / line.strip() for line in out.splitlines() if line.strip()]
    except (OSError, subprocess.CalledProcessError):
        return [p for p in ROOT.rglob("*")
                if p.is_file() and not any(part in SKIP_DIRS for part in p.parts)]


def check_required_files():
    for name in REQUIRED_FILES:
        if not (ROOT / name).is_file():
            ERRORS.append(f"缺少必要文件: {name}")


def check_json(files):
    for path in files:
        if path.suffix != ".json":
            continue
        try:
            json.loads(path.read_text(encoding="utf-8"))
        except (ValueError, UnicodeDecodeError) as exc:
            ERRORS.append(f"JSON 无法解析: {rel(path)} ({exc})")


def check_pages():
    app = ROOT / "miniprogram" / "app.json"
    if not app.is_file():
        return
    config = json.loads(app.read_text(encoding="utf-8"))
    for page in config.get("pages", []):
        for ext in (".js", ".json", ".wxml", ".wxss"):
            target = ROOT / "miniprogram" / f"{page}{ext}"
            if not target.is_file():
                ERRORS.append(f"页面文件缺失: miniprogram/{page}{ext}")
    for item in config.get("tabBar", {}).get("list", []):
        if item.get("pagePath") not in config.get("pages", []):
            ERRORS.append(f"tabBar 指向未注册页面: {item.get('pagePath')}")


def check_wxss(files):
    for path in files:
        if path.suffix != ".wxss":
            continue
        text = path.read_text(encoding="utf-8")
        # 去掉注释后再数括号
        text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
        balance = 0
        for ch in text:
            if ch == "{":
                balance += 1
            elif ch == "}":
                balance -= 1
                if balance < 0:
                    ERRORS.append(f"WXSS 出现多余的 '}}': {rel(path)}")
                    break
        if balance != 0:
            ERRORS.append(f"WXSS 大括号不平衡 (差值 {balance}): {rel(path)}")


def check_secrets(files):
    for path in files:
        if path.suffix.lower() not in SCAN_EXTENSIONS:
            continue
        try:
            text = path.read_text(encoding="utf-8")
        except (UnicodeDecodeError, OSError):
            continue
        for pattern, label in SECRET_PATTERNS:
            match = pattern.search(text)
            if match:
                ERRORS.append(f"疑似敏感信息 [{label}]: {rel(path)} -> {match.group(0)[:40]}")


def main():
    files = repo_files()
    check_required_files()
    check_json(files)
    check_pages()
    check_wxss(files)
    check_secrets(files)
    if ERRORS:
        print("自检未通过：")
        for item in ERRORS:
            print("  - " + item)
        return 1
    print("自检通过：必需文件、JSON、页面结构、WXSS 括号与敏感信息扫描均正常。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
