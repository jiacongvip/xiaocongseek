#!/usr/bin/env python3
"""Read-only Douyin Creator Center Arithmetic Index (抖音指数) fetcher.

Reuses publish-studio's Playwright runtime and Douyin Creator Center
(`creator.douyin.com`) storage_state session, or allows interactive QR login
when `--headed` is passed and saves the session to `--save-state`.
"""
from __future__ import annotations

import argparse
import base64
import json
import os
import re
import sys
import time
from pathlib import Path
from typing import Any
from urllib.parse import quote, urlparse

INDEX_HOME_URL = "https://creator.douyin.com/creator-micro/creator-count/arithmetic-index"
INDEX_ANALYSIS_URL = (
    "https://creator.douyin.com/creator-micro/creator-count/arithmetic-index/analysis"
    "?source=creator&keyword={kw}&appName=aweme"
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


def is_login_url(url: str) -> bool:
    low = (url or "").lower()
    path = (urlparse(low).path or "")
    return (
        "/login" in path
        or "passport" in low
        or "sso" in path
        or "auth" in path and "creator-count" not in path
    )


def first_num(val: Any) -> float | None:
    if isinstance(val, (int, float)) and not isinstance(val, bool):
        return float(val)
    if isinstance(val, str):
        s = val.strip().replace(",", "")
        m = re.match(r"^([0-9]+(?:\.[0-9]+)?)\s*([万亿wWkK])?$", s)
        if m:
            n = float(m.group(1))
            unit = (m.group(2) or "").lower()
            if unit in ("万", "w"):
                n *= 10000
            elif unit == "亿":
                n *= 100000000
            elif unit == "k":
                n *= 1000
            return n
    return None


def extract_from_captured_json(payloads: list[dict[str, Any]]) -> dict[str, Any]:
    summary: dict[str, Any] = {}
    trend_points: list[dict[str, Any]] = []
    related_keywords: list[dict[str, Any]] = []
    hot_videos: list[dict[str, Any]] = []
    seen_kw: set[str] = set()
    seen_vid: set[str] = set()

    def walk(node: Any, depth: int = 0) -> None:
        if depth > 8 or node is None:
            return
        if isinstance(node, list):
            # Check if this list looks like a daily trend series
            if len(node) >= 3 and all(isinstance(x, dict) for x in node[:3]):
                sample = node[0]
                date_key = next(
                    (k for k in ("datetime", "date", "day", "time", "stat_date", "dt") if k in sample),
                    None,
                )
                val_key = next(
                    (
                        k
                        for k in (
                            "index",
                            "value",
                            "score",
                            "hot_index",
                            "search_index",
                            "composite_index",
                            "count",
                            "num",
                        )
                        if k in sample
                    ),
                    None,
                )
                if date_key and val_key and not trend_points:
                    pts = []
                    for row in node:
                        if not isinstance(row, dict):
                            continue
                        d = str(row.get(date_key) or "").strip()
                        v = first_num(row.get(val_key))
                        if d and v is not None:
                            pts.append({"date": d, "value": round(v, 2)})
                    if len(pts) >= 3:
                        trend_points.extend(pts[-60:])

            for item in node[:60]:
                walk(item, depth + 1)
            return

        if not isinstance(node, dict):
            return

        # Summary index keys
        for src_k, dst_k in (
            ("composite_index", "compositeIndex"),
            ("comprehensive_index", "compositeIndex"),
            ("hot_index", "compositeIndex"),
            ("avg_index", "compositeIndex"),
            ("search_index", "searchIndex"),
            ("content_index", "contentIndex"),
            ("week_ratio", "weekTrend"),
            ("ring_ratio", "weekTrend"),
            ("mom", "weekTrend"),
            ("yoy", "monthTrend"),
        ):
            if src_k in node and dst_k not in summary and node[src_k] not in (None, ""):
                val = node[src_k]
                if isinstance(val, (int, float, str)):
                    summary[dst_k] = val

        # Related keyword object heuristic
        kw_val = node.get("keyword") or node.get("word") or node.get("query") or node.get("relate_word") or node.get("tag_name")
        if isinstance(kw_val, str):
            kw = kw_val.strip()
            if 1 < len(kw) <= 32 and kw not in seen_kw and any(
                k in node for k in ("score", "index", "hot_index", "relation_score", "correlation", "trend", "ratio", "search_index")
            ):
                seen_kw.add(kw)
                score = (
                    node.get("score")
                    or node.get("index")
                    or node.get("hot_index")
                    or node.get("relation_score")
                    or node.get("search_index")
                    or ""
                )
                trend = node.get("trend") or node.get("ratio") or node.get("rise_rate") or ""
                related_keywords.append({
                    "word": kw,
                    "score": score,
                    "trend": str(trend) if trend not in (None, "") else "",
                })

        # Hot video / item heuristic
        title_val = node.get("item_title") or node.get("desc") or node.get("title") or node.get("aweme_title")
        if isinstance(title_val, str):
            title = re.sub(r"\s+", " ", title_val).strip()
            has_video_signal = any(
                k in node
                for k in (
                    "aweme_id",
                    "item_id",
                    "digg_count",
                    "like_count",
                    "play_count",
                    "comment_count",
                    "share_url",
                    "video_url",
                )
            )
            if 4 <= len(title) <= 200 and has_video_signal and title not in seen_vid:
                seen_vid.add(title)
                aweme_id = str(node.get("aweme_id") or node.get("item_id") or "").strip()
                url = str(node.get("share_url") or node.get("video_url") or node.get("url") or "").strip()
                if not url and aweme_id.isdigit():
                    url = f"https://www.douyin.com/video/{aweme_id}"
                author = ""
                if isinstance(node.get("author"), dict):
                    author = str(node["author"].get("nickname") or node["author"].get("name") or "").strip()
                else:
                    author = str(node.get("author_name") or node.get("nickname") or "").strip()
                hot_videos.append({
                    "rank": len(hot_videos) + 1,
                    "title": title,
                    "author": author,
                    "url": url,
                    "awemeId": aweme_id,
                    "likedCount": str(node.get("digg_count") or node.get("like_count") or node.get("liked_count") or ""),
                    "commentCount": str(node.get("comment_count") or ""),
                    "playCount": str(node.get("play_count") or node.get("vv") or ""),
                    "score": node.get("hot_score") or node.get("score") or "",
                })

        for v in node.values():
            if isinstance(v, (dict, list)):
                walk(v, depth + 1)

    for p in payloads:
        walk(p.get("data"), 0)

    return {
        "summary": summary,
        "trendPoints": trend_points[:60],
        "relatedKeywords": related_keywords[:24],
        "hotVideos": hot_videos[:20],
    }


def extract_from_dom(page) -> dict[str, Any]:
    """Fallback DOM scraper for visible metrics, related words, and video cards."""
    try:
        data = page.evaluate(
            """() => {
              const text = (document.body && document.body.innerText) ? document.body.innerText : '';
              const lines = text.split(/\\n+/).map(s => s.trim()).filter(Boolean);
              const links = Array.from(document.querySelectorAll('a[href]')).map(a => ({
                text: (a.innerText || '').trim().replace(/\\s+/g, ' '),
                href: a.href || ''
              })).filter(x => x.text.length >= 2 && x.href);
              return {
                title: document.title || '',
                lines: lines.slice(0, 160),
                links: links.slice(0, 80)
              };
            }"""
        )
    except Exception:
        return {"summary": {}, "relatedKeywords": [], "hotVideos": [], "snippets": []}

    lines: list[str] = data.get("lines") or []
    links: list[dict[str, str]] = data.get("links") or []
    summary: dict[str, Any] = {}
    related: list[dict[str, Any]] = []
    videos: list[dict[str, Any]] = []

    for i, line in enumerate(lines):
        nxt = lines[i + 1] if i + 1 < len(lines) else ""
        if any(k in line for k in ("综合指数", "抖音指数")) and "compositeIndex" not in summary:
            m = re.search(r"([0-9][0-9,\.]*\s*[万亿wW]?)", line) or re.search(r"^([0-9][0-9,\.]*\s*[万亿wW]?)$", nxt)
            if m:
                summary["compositeIndex"] = m.group(1).strip()
        if "搜索指数" in line and "searchIndex" not in summary:
            m = re.search(r"([0-9][0-9,\.]*\s*[万亿wW]?)", line) or re.search(r"^([0-9][0-9,\.]*\s*[万亿wW]?)$", nxt)
            if m:
                summary["searchIndex"] = m.group(1).strip()
        if "内容指数" in line and "contentIndex" not in summary:
            m = re.search(r"([0-9][0-9,\.]*\s*[万亿wW]?)", line) or re.search(r"^([0-9][0-9,\.]*\s*[万亿wW]?)$", nxt)
            if m:
                summary["contentIndex"] = m.group(1).strip()
        if ("环比" in line or "同比" in line) and "weekTrend" not in summary:
            m = re.search(r"([+-]?[0-9]+(?:\.[0-9]+)?%)", line) or re.search(r"([+-]?[0-9]+(?:\.[0-9]+)?%)", nxt)
            if m:
                summary["weekTrend"] = m.group(1)

    seen_href: set[str] = set()
    for lk in links:
        href = lk.get("href") or ""
        txt = lk.get("text") or ""
        if "/video/" in href and href not in seen_href and len(txt) >= 4:
            seen_href.add(href)
            videos.append({
                "rank": len(videos) + 1,
                "title": txt[:140],
                "url": href,
                "author": "",
                "likedCount": "",
                "commentCount": "",
            })

    snippets = [ln for ln in lines if 4 <= len(ln) <= 120][:24]
    return {
        "summary": summary,
        "relatedKeywords": related,
        "hotVideos": videos[:15],
        "snippets": snippets,
    }


def write_qr_snapshot(qr_out_file: str, png_bytes: bytes) -> None:
    if not qr_out_file or not png_bytes:
        return
    b64 = base64.b64encode(png_bytes).decode("ascii")
    payload = json.dumps(
        {"dataUrl": f"data:image/png;base64,{b64}", "updatedAt": int(time.time() * 1000)},
        ensure_ascii=False,
    )
    target = Path(qr_out_file)
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.with_suffix(".tmp")
    tmp.write_text(payload, encoding="utf-8")
    os.replace(tmp, target)


def capture_qr_to_file(page, qr_out_file: str) -> bool:
    if not qr_out_file:
        return False
    try:
        for txt in ("扫码登录", "二维码登录", "抖音扫码"):
            tab = page.get_by_text(txt, exact=False).first
            if tab.count() > 0 and tab.is_visible():
                try:
                    tab.click(timeout=1000)
                    page.wait_for_timeout(400)
                except Exception:
                    pass
                break
    except Exception:
        pass
    selectors = [
        'img[src^="data:image"]',
        'img[class*="qr" i]',
        'img[alt*="二维码"]',
        'canvas[class*="qr" i]',
        '[class*="qrcode" i] img',
        '[class*="qrcode" i] canvas',
        '[class*="qr-code" i] img',
        '[class*="qr-code" i] canvas',
    ]
    for sel in selectors:
        try:
            loc = page.locator(sel)
            cnt = min(loc.count(), 6)
            for i in range(cnt):
                el = loc.nth(i)
                if not el.is_visible():
                    continue
                box = el.bounding_box()
                if not box:
                    continue
                w, h = box.get("width", 0), box.get("height", 0)
                if 90 <= w <= 460 and 90 <= h <= 460 and abs(w - h) <= max(w, h) * 0.25:
                    png = el.screenshot(timeout=2500)
                    if png and len(png) > 500:
                        write_qr_snapshot(qr_out_file, png)
                        return True
        except Exception:
            continue
    try:
        for sel in ('[class*="login" i]', '[class*="modal" i]', 'form'):
            loc = page.locator(sel).first
            if loc.count() > 0 and loc.is_visible():
                box = loc.bounding_box()
                if box and box.get("width", 0) >= 200 and box.get("height", 0) >= 200:
                    png = loc.screenshot(timeout=2500)
                    if png and len(png) > 1000:
                        write_qr_snapshot(qr_out_file, png)
                        return True
    except Exception:
        pass
    return False


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Fetch Douyin Creator Arithmetic Index via Playwright")
    ap.add_argument("--keyword", default="")
    ap.add_argument("--storage-file", default="")
    ap.add_argument("--save-state", default="")
    ap.add_argument("--qr-out-file", default="")
    ap.add_argument("--headed", action="store_true")
    ap.add_argument("--timeout-sec", type=int, default=45)
    ap.add_argument("--login-wait-sec", type=int, default=300)
    args = ap.parse_args(argv)

    apply_runtime_env()
    try:
        from playwright.sync_api import sync_playwright
    except Exception as exc:
        return emit({"success": False, "code": "no_playwright", "error": f"Playwright 不可用：{exc}"}, 1)

    kw = args.keyword.strip()
    target_url = INDEX_ANALYSIS_URL.format(kw=quote(kw)) if kw else INDEX_HOME_URL
    storage_file = args.storage_file.strip()
    save_state = args.save_state.strip() or storage_file
    qr_out_file = args.qr_out_file.strip()
    interactive_login = bool(args.headed or qr_out_file)

    if not interactive_login and (not storage_file or not Path(storage_file).is_file()):
        return emit({
            "success": False,
            "code": "login_required",
            "error": "还没有可用的抖音创作者中心登录态，请先选择已授权的抖音账号或点「扫码登录抖音指数」。",
        }, 0)

    captured: list[dict[str, Any]] = []

    def on_response(resp) -> None:
        try:
            url = resp.url or ""
            ct = (resp.headers.get("content-type") or "").lower()
            if "json" not in ct:
                return
            if not any(
                k in url.lower()
                for k in ("arithmetic", "index", "trend", "hot", "keyword", "relate", "search", "aweme", "video", "portrait", "count")
            ):
                return
            if resp.status != 200:
                return
            data = resp.json()
            if isinstance(data, (dict, list)):
                captured.append({"url": url, "data": data})
        except Exception:
            pass

    timeout_ms = max(15, args.timeout_sec) * 1000
    final_url = target_url
    needs_login = False

    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=not args.headed)
        ctx_kwargs: dict[str, Any] = {
            "viewport": {"width": 1366, "height": 900},
            "locale": "zh-CN",
        }
        if not qr_out_file and storage_file and Path(storage_file).is_file():
            ctx_kwargs["storage_state"] = storage_file
        context = browser.new_context(**ctx_kwargs)
        page = context.new_page()
        page.on("response", on_response)

        try:
            page.goto(target_url, wait_until="domcontentloaded", timeout=timeout_ms)
        except Exception as exc:
            context.close()
            browser.close()
            return emit({"success": False, "code": "nav_error", "error": f"打开抖音指数页面失败：{exc}"}, 1)

        page.wait_for_timeout(2000)
        final_url = page.url or target_url

        if is_login_url(final_url) or qr_out_file:
            if not interactive_login:
                needs_login = True
            else:
                deadline = time.time() + max(30, args.login_wait_sec)
                last_qr_ts = 0.0
                while time.time() < deadline:
                    if qr_out_file and (time.time() - last_qr_ts >= 2.0):
                        capture_qr_to_file(page, qr_out_file)
                        last_qr_ts = time.time()
                    page.wait_for_timeout(1200)
                    cur = page.url or ""
                    if not is_login_url(cur) and "creator.douyin.com" in cur:
                        break
                final_url = page.url or target_url
                if is_login_url(final_url):
                    needs_login = True
                else:
                    if save_state:
                        Path(save_state).parent.mkdir(parents=True, exist_ok=True)
                        context.storage_state(path=save_state)
                    if qr_out_file:
                        context.close()
                        browser.close()
                        return emit({
                            "success": True,
                            "authOnly": True,
                            "keyword": kw,
                            "sourceUrl": final_url,
                            "collectedAt": int(time.time() * 1000),
                            "summary": {},
                            "trendPoints": [],
                            "relatedKeywords": [],
                            "hotVideos": [],
                            "snippets": [],
                        }, 0)
                    # Navigate to target keyword page after login
                    if "arithmetic-index" not in final_url or (kw and quote(kw) not in final_url):
                        captured.clear()
                        try:
                            page.goto(target_url, wait_until="domcontentloaded", timeout=timeout_ms)
                            page.wait_for_timeout(3500)
                        except Exception:
                            pass
                        final_url = page.url or target_url

        if needs_login:
            context.close()
            browser.close()
            return emit({
                "success": False,
                "code": "login_required",
                "finalUrl": final_url,
                "error": "抖音创作者中心登录已过期或未登录，请点击「扫码登录抖音指数」重新扫码。",
            }, 0)

        # Wait a bit more for XHR charts/tables to settle
        try:
            page.wait_for_load_state("networkidle", timeout=8000)
        except Exception:
            page.wait_for_timeout(2500)

        # If we landed on the home page with a keyword and didn't go to analysis, try filling search box
        if kw and not captured:
            try:
                inp = page.locator('input[placeholder*="搜索"], input[placeholder*="关键词"], input[type="search"]').first
                if inp.count() > 0:
                    inp.fill(kw)
                    inp.press("Enter")
                    page.wait_for_timeout(3500)
            except Exception:
                pass

        if save_state and args.headed:
            try:
                Path(save_state).parent.mkdir(parents=True, exist_ok=True)
                context.storage_state(path=save_state)
            except Exception:
                pass

        dom_data = extract_from_dom(page)
        final_url = page.url or target_url
        context.close()
        browser.close()

    xhr_data = extract_from_captured_json(captured)

    summary = {**dom_data.get("summary", {}), **xhr_data.get("summary", {})}
    related = xhr_data.get("relatedKeywords") or dom_data.get("relatedKeywords") or []
    videos = xhr_data.get("hotVideos") or dom_data.get("hotVideos") or []
    trend_points = xhr_data.get("trendPoints") or []
    snippets = dom_data.get("snippets") or []

    return emit({
        "success": True,
        "keyword": kw,
        "sourceUrl": final_url,
        "collectedAt": int(time.time() * 1000),
        "summary": summary,
        "trendPoints": trend_points,
        "relatedKeywords": related,
        "hotVideos": videos,
        "snippets": snippets,
        "capturedApis": [c["url"] for c in captured[:15]],
    }, 0)


if __name__ == "__main__":
    raise SystemExit(main())
