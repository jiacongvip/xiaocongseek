#!/usr/bin/env python3
"""Free Douyin video/audio stream resolver & downloader for transcript extraction.

Resolution order (all free, no paid API):
1. Mobile share page HTTP fetch (`https://www.iesdouyin.com/share/video/<awemeId>/`)
   parsing `window._ROUTER_DATA` -> `play_addr.url_list` (`/playwm/` -> `/play/`).
2. Headless Playwright using saved Douyin cookies (`--storage-file`) visiting
   `https://www.douyin.com/video/<awemeId>` to capture:
   - `aweme/detail` JSON (`play_addr.url_list` muxed MP4 & `music.play_url`)
   - DASH audio streams (`audio/*` or `media_type=audio`)
   - `<video>` DOM `src` / `douyinvod.com` muxed streams
   Every downloaded file is verified with `ffprobe` to ensure it actually contains
   an audio track (rejecting video-only DASH streams that would fail ASR).
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import urllib.request
from pathlib import Path
from typing import Any

MOBILE_UA = (
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) "
    "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1"
)
DESKTOP_UA = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)


def emit(payload: dict[str, Any], code: int = 0) -> int:
    sys.stdout.write(json.dumps(payload, ensure_ascii=False))
    sys.stdout.write("\n")
    return code


def apply_runtime_env() -> None:
    for key in ("NODE_OPTIONS", "NODE_EXTRA_CA_CERTS"):
        os.environ.pop(key, None)
    default_bp = Path.home() / ".dsh" / "publish-studio" / "runtime" / "ms-playwright"
    if not os.environ.get("PLAYWRIGHT_BROWSERS_PATH") and default_bp.exists():
        os.environ["PLAYWRIGHT_BROWSERS_PATH"] = str(default_bp)


def find_ffprobe() -> str:
    candidates = [
        shutil.which("ffprobe") or "",
        str(Path.home() / ".local" / "bin" / "ffprobe"),
        "/opt/homebrew/bin/ffprobe",
        "/usr/local/bin/ffprobe",
    ]
    for c in candidates:
        if c and Path(c).is_file():
            return c
    return ""


def has_audio_stream(file_path: Path, raw_bytes: bytes | None = None) -> bool:
    if not file_path.is_file() or file_path.stat().st_size < 4096:
        return False
    ffprobe = find_ffprobe()
    if ffprobe:
        try:
            proc = subprocess.run(
                [
                    ffprobe,
                    "-v",
                    "error",
                    "-select_streams",
                    "a",
                    "-show_entries",
                    "stream=codec_type",
                    "-of",
                    "csv=p=0",
                    str(file_path),
                ],
                capture_output=True,
                text=True,
                timeout=10,
            )
            return "audio" in (proc.stdout or "").lower()
        except Exception:
            pass
    # Fallback heuristic if ffprobe is unavailable
    sample = raw_bytes if raw_bytes is not None else file_path.read_bytes()
    return any(sig in sample for sig in (b"soun", b"mp4a", b"Opus", b"ID3", b"\xff\xfb", b"\xff\xf3"))


def extract_aweme_id(aweme_id: str, share_url: str) -> str:
    aid = re.sub(r"\D+", "", (aweme_id or "").strip())
    if len(aid) >= 15:
        return aid
    url = (share_url or "").strip()
    if not url:
        return ""
    for pat in (
        r"/video/(\d{15,22})",
        r"/note/(\d{15,22})",
        r"modal_id=(\d{15,22})",
        r"aweme_id=(\d{15,22})",
        r"item_id=(\d{15,22})",
    ):
        m = re.search(pat, url)
        if m:
            return m.group(1)
    if "douyin.com" in url:
        try:
            req = urllib.request.Request(url, headers={"User-Agent": MOBILE_UA})
            with urllib.request.urlopen(req, timeout=12) as resp:
                final_url = resp.geturl() or ""
            for pat in (r"/video/(\d{15,22})", r"/note/(\d{15,22})", r"modal_id=(\d{15,22})"):
                m = re.search(pat, final_url)
                if m:
                    return m.group(1)
        except Exception:
            pass
    return ""


def collect_play_urls_from_obj(node: Any, out: list[str], depth: int = 0) -> None:
    if depth > 12 or node is None:
        return
    if isinstance(node, list):
        for item in node[:40]:
            collect_play_urls_from_obj(item, out, depth + 1)
        return
    if not isinstance(node, dict):
        return

    for key in ("play_addr", "play_addr_h264", "play_addr_lowbr", "download_addr"):
        addr = node.get(key)
        if isinstance(addr, dict):
            url_list = addr.get("url_list")
            if isinstance(url_list, list):
                for u in url_list:
                    if isinstance(u, str) and u.startswith("http"):
                        clean = u.replace("/playwm/", "/play/")
                        if clean not in out:
                            out.append(clean)

    for _k, v in node.items():
        if isinstance(v, (dict, list)):
            collect_play_urls_from_obj(v, out, depth + 1)


def looks_like_media_bytes(data: bytes) -> bool:
    if not data or len(data) < 4096:
        return False
    head = data[:256].lstrip().lower()
    if head.startswith(b"<!doctype") or head.startswith(b"<html") or head.startswith(b"{"):
        return False
    return True


def is_likely_audio_url(url: str, content_type: str = "") -> bool:
    low = url.lower()
    ct = content_type.lower()
    if "audio/" in ct:
        return True
    if any(k in low for k in ("mime_type=audio", "media_type=audio", "track=audio", ".m4a", ".mp3", ".aac")):
        return True
    return False


def is_likely_video_only_dash(url: str) -> bool:
    low = url.lower()
    if "mime_type=video" in low or "media_type=video" in low:
        return True
    return False


def http_download_media_with_audio(
    urls: list[str],
    out_file: Path,
    referer: str,
    ua: str,
    timeout_sec: int = 25,
) -> tuple[bool, str, int]:
    for u in urls:
        if not u or not u.startswith("http"):
            continue
        try:
            req = urllib.request.Request(
                u,
                headers={
                    "User-Agent": ua,
                    "Referer": referer,
                    "Accept": "*/*",
                },
            )
            with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
                ct = (resp.headers.get("Content-Type") or "").lower()
                if "text/html" in ct or "application/json" in ct:
                    continue
                data = resp.read(80 * 1024 * 1024)
            if not looks_like_media_bytes(data):
                continue
            out_file.parent.mkdir(parents=True, exist_ok=True)
            out_file.write_bytes(data)
            if has_audio_stream(out_file, data):
                return True, u, len(data)
            # Reject video-only stream without audio track
            try:
                out_file.unlink(missing_ok=True)
            except Exception:
                pass
        except Exception:
            continue
    return False, "", 0


def try_iesdouyin_http(aweme_id: str, out_file: Path, timeout_sec: int) -> tuple[bool, str, int, str]:
    share_page = f"https://www.iesdouyin.com/share/video/{aweme_id}/"
    try:
        req = urllib.request.Request(
            share_page,
            headers={
                "User-Agent": MOBILE_UA,
                "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                "Accept-Language": "zh-CN,zh;q=0.9",
            },
        )
        with urllib.request.urlopen(req, timeout=min(15, timeout_sec)) as resp:
            html = resp.read().decode("utf-8", errors="ignore")
    except Exception as exc:
        return False, "", 0, f"iesdouyin_fetch_error: {exc}"

    candidates: list[str] = []
    m = re.search(r"window\._ROUTER_DATA\s*=\s*(\{.*?\})\s*</script>", html, re.S)
    if m:
        try:
            router_data = json.loads(m.group(1))
            collect_play_urls_from_obj(router_data, candidates)
        except Exception:
            pass

    if not candidates:
        for raw_u in re.findall(r"https?://[^\"'\\\s<>]+(?:playwm|play|douyinvod\.com|aweme/v1/play)[^\"'\\\s<>]*", html):
            u = raw_u.replace("\\u002F", "/").replace("\\/", "/").replace("/playwm/", "/play/")
            if u not in candidates:
                candidates.append(u)

    if not candidates:
        return False, "", 0, "iesdouyin_no_play_url"

    ok, used_url, size = http_download_media_with_audio(
        candidates[:8],
        out_file,
        referer="https://www.iesdouyin.com/",
        ua=MOBILE_UA,
        timeout_sec=min(25, timeout_sec),
    )
    if ok:
        return True, used_url, size, ""
    return False, candidates[0], 0, "iesdouyin_no_audio_or_download_failed"


def try_playwright(
    aweme_id: str,
    share_url: str,
    storage_file: str,
    out_file: Path,
    timeout_sec: int,
) -> tuple[bool, str, int, str]:
    apply_runtime_env()
    try:
        from playwright.sync_api import sync_playwright
    except Exception as exc:
        return False, "", 0, f"no_playwright: {exc}"

    target_url = f"https://www.douyin.com/video/{aweme_id}" if aweme_id else share_url
    priority_urls: list[str] = []  # Full muxed play_addr from aweme/detail JSON or explicit audio streams
    media_urls: list[str] = []     # Other intercepted media / <video> URLs

    def clean_url(u: str) -> str:
        if not u or not isinstance(u, str):
            return ""
        u = u.strip()
        if u.startswith("//"):
            u = "https:" + u
        if not u.startswith("http"):
            return ""
        if any(bad in u.lower() for bad in (".jpg", ".jpeg", ".png", ".webp", ".gif", ".js", ".css", "blob:")):
            return ""
        return u

    def add_priority(u: str) -> None:
        cu = clean_url(u)
        if cu and cu not in priority_urls:
            priority_urls.append(cu)

    def add_media(u: str) -> None:
        cu = clean_url(u)
        if cu and cu not in priority_urls and cu not in media_urls:
            media_urls.append(cu)

    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        ctx_kwargs: dict[str, Any] = {
            "viewport": {"width": 1280, "height": 800},
            "locale": "zh-CN",
            "user_agent": DESKTOP_UA,
        }
        if storage_file and Path(storage_file).is_file():
            ctx_kwargs["storage_state"] = storage_file
        context = browser.new_context(**ctx_kwargs)
        page = context.new_page()

        def on_response(resp) -> None:
            try:
                url = resp.url or ""
                low = url.lower()
                ct = (resp.headers.get("content-type") or "").lower()
                if "json" in ct and resp.status == 200 and any(k in low for k in ("aweme/detail", "aweme/v1/web", "iteminfo")):
                    data = resp.json()
                    found: list[str] = []
                    collect_play_urls_from_obj(data, found)
                    for fu in found:
                        add_priority(fu)
                    return
                if is_likely_audio_url(url, ct):
                    add_priority(url)
                    return
                if "video/" in ct or "douyinvod.com" in low or "video/tos/" in low or "/aweme/v1/play" in low:
                    if is_likely_video_only_dash(url):
                        add_media(url)
                    else:
                        add_media(url)
            except Exception:
                pass

        page.on("response", on_response)

        try:
            page.goto(target_url, wait_until="domcontentloaded", timeout=min(25, timeout_sec) * 1000)
        except Exception:
            pass

        # Wait up to 8s for high-priority muxed play_addr JSON or explicit audio stream
        for step in range(16):
            if priority_urls:
                break
            try:
                dom_urls = page.evaluate(
                    """() => {
                      const out = [];
                      for (const el of document.querySelectorAll('video, audio')) {
                        if (el.currentSrc && el.currentSrc.startsWith('http')) out.push(el.currentSrc);
                        if (el.src && el.src.startsWith('http')) out.push(el.src);
                        for (const s of el.querySelectorAll('source')) {
                          if (s.src && s.src.startsWith('http')) out.push(s.src);
                        }
                      }
                      return out;
                    }"""
                )
                if isinstance(dom_urls, list):
                    for du in dom_urls:
                        if is_likely_audio_url(du):
                            add_priority(du)
                        else:
                            add_media(du)
            except Exception:
                pass
            # After 4s, if we already have several media URLs (including non-DASH), we can proceed
            if step >= 8 and len(media_urls) >= 3:
                break
            page.wait_for_timeout(500)

        # Also inspect page HTML for embedded play_addr JSON if priority_urls is still empty
        if not priority_urls:
            try:
                html = page.content()
                for raw_u in re.findall(r"https?://[^\"'\\\s<>]+(?:/aweme/v1/play|douyinvod\.com)[^\"'\\\s<>]*", html):
                    u = raw_u.replace("\\u002F", "/").replace("\\/", "/").replace("/playwm/", "/play/")
                    if is_likely_audio_url(u) or "/aweme/v1/play" in u:
                        add_priority(u)
                    else:
                        add_media(u)
            except Exception:
                pass

        # Ordered candidate list: priority (muxed play_addr / audio streams) first, then other media (non-video-only first)
        ordered = (
            priority_urls
            + [u for u in media_urls if not is_likely_video_only_dash(u)]
            + [u for u in media_urls if is_likely_video_only_dash(u)]
        )

        # Try downloading via Playwright context.request (with browser cookies), verifying audio track exists
        for u in ordered[:14]:
            try:
                r = context.request.get(
                    u,
                    headers={
                        "Referer": "https://www.douyin.com/",
                        "User-Agent": DESKTOP_UA,
                        "Accept": "*/*",
                    },
                    timeout=min(25, timeout_sec) * 1000,
                )
                if not r.ok:
                    continue
                data = r.body()
                if not looks_like_media_bytes(data):
                    continue
                out_file.parent.mkdir(parents=True, exist_ok=True)
                out_file.write_bytes(data)
                if has_audio_stream(out_file, data):
                    context.close()
                    browser.close()
                    return True, u, len(data), ""
                try:
                    out_file.unlink(missing_ok=True)
                except Exception:
                    pass
            except Exception:
                continue

        context.close()
        browser.close()

    if ordered:
        ok, used_url, size = http_download_media_with_audio(
            ordered[:8],
            out_file,
            referer="https://www.douyin.com/",
            ua=DESKTOP_UA,
            timeout_sec=min(25, timeout_sec),
        )
        if ok:
            return True, used_url, size, ""
        return False, ordered[0], 0, "playwright_streams_had_no_audio"
    return False, "", 0, "playwright_no_video_stream"


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Resolve and download Douyin video/audio stream for transcript extraction")
    ap.add_argument("--aweme-id", default="")
    ap.add_argument("--share-url", default="")
    ap.add_argument("--storage-file", default="")
    ap.add_argument("--out-file", required=True)
    ap.add_argument("--timeout-sec", type=int, default=35)
    args = ap.parse_args(argv)

    aweme_id = extract_aweme_id(args.aweme_id, args.share_url)
    share_url = (args.share_url or "").strip()
    out_file = Path(args.out_file)

    if not aweme_id and not share_url:
        return emit({"success": False, "error": "缺少视频 ID 或原视频链接"}, 1)

    err1 = ""
    if aweme_id:
        ok, url, size, err1 = try_iesdouyin_http(aweme_id, out_file, args.timeout_sec)
        if ok:
            return emit({
                "success": True,
                "method": "iesdouyin_http",
                "awemeId": aweme_id,
                "playUrl": url,
                "sizeBytes": size,
            }, 0)

    ok2, url2, size2, err2 = try_playwright(aweme_id, share_url, args.storage_file.strip(), out_file, args.timeout_sec)
    if ok2:
        return emit({
            "success": True,
            "method": "playwright",
            "awemeId": aweme_id,
            "playUrl": url2,
            "sizeBytes": size2,
        }, 0)

    return emit({
        "success": False,
        "awemeId": aweme_id,
        "error": f"未能解析到带音轨的可下载视频流（{err1 or 'http_skip'} / {err2}）",
    }, 1)


if __name__ == "__main__":
    raise SystemExit(main())
