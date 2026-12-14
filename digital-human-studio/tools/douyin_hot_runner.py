#!/usr/bin/env python3
"""Douyin Hot Center (douhot.douyin.com) Playwright collector.

Reuses publish-studio's Playwright runtime and Douyin Creator Center storage_state
(or supports interactive QR login with `--headed` and saves state to `--save-state`).

Collects:
1. 榜单聚合 (https://douhot.douyin.com/analysis?active_tab=analysis_core):
   - 低粉爆款视频榜 (low_fan)
   - 高涨粉率视频榜 (high_follow)
   - 高完播率视频榜 (high_finish)
   - 视频总榜 (total)
   - 话题榜 (topics) & 搜索榜 (searchWords)
2. 内容词趋势 (https://douhot.douyin.com/square/trend?active_tab=hotword_all):
   - 飙升内容词 + 飙升指数 + 趋势曲线点
3. 数据观测 → 热门账号:
   - 垂类新增点赞榜 + 粉丝指数 + 低粉黑马标记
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
from urllib.parse import urlparse

HOTSPOT_VIDEO_URL_TMPL = "https://douhot.douyin.com/square/hotspot?active_tab=hotspot_video&date_window={dw}&sub_type={sub}"
HOTSPOT_TOPIC_URL = "https://douhot.douyin.com/square/hotspot?active_tab=hotspot_topic&date_window=24&sub_type=2002"
ANALYSIS_URL = "https://douhot.douyin.com/analysis?active_tab=analysis_core"
TREND_URL = "https://douhot.douyin.com/square/trend?active_tab=hotword_all"

TIME_LABELS = {
    "1h": "近1小时",
    "1d": "近1天",
    "3d": "近3天",
    "7d": "近7天",
}

DATE_WINDOWS = {
    "1h": "1",
    "1d": "24",
    "3d": "72",
    "7d": "168",
}

BOARD_LABELS = {
    "total": "视频总榜",
    "low_fan": "低粉爆款",
    "high_finish": "高完播率",
    "high_follow": "高涨粉率",
    "high_like": "高点赞率",
}

BOARD_SUB_TYPES = {
    "total": "1001",
    "low_fan": "1002",
    "high_finish": "1003",
    "high_follow": "1004",
    "high_like": "1005",
}

ALL_BOARDS = ("total", "low_fan", "high_finish", "high_follow", "high_like")


def build_hotspot_video_url(dw: str, sub_type: str = "1003") -> str:
    return HOTSPOT_VIDEO_URL_TMPL.format(dw=dw, sub=sub_type)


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
    path = urlparse(low).path or ""
    return (
        "/login" in path
        or "passport" in low
        or "sso" in path
        or ("auth" in path and "douhot" not in low)
    )


def parse_cn_num(val: Any) -> float:
    if isinstance(val, (int, float)) and not isinstance(val, bool):
        return float(val)
    if not isinstance(val, str):
        return 0.0
    s = val.strip().replace(",", "").replace("+", "")
    m = re.search(r"([0-9]+(?:\.[0-9]+)?)\s*([万亿wWkK])?", s)
    if not m:
        return 0.0
    n = float(m.group(1))
    unit = (m.group(2) or "").lower()
    if unit in ("万", "w"):
        n *= 10_000
    elif unit == "亿":
        n *= 100_000_000
    elif unit == "k":
        n *= 1_000
    return n


def format_cn_num(val: Any) -> str:
    if isinstance(val, str) and val.strip():
        return val.strip()
    n = parse_cn_num(val)
    if n <= 0:
        return ""
    if n >= 100_000_000:
        return f"{n / 100_000_000:.1f}亿"
    if n >= 10_000:
        return f"{n / 10_000:.1f}万"
    return str(int(round(n)))


def classify_board(url: str, key_hint: str = "") -> str:
    low = f"{url} {key_hint}".lower()
    if any(k in low for k in ("high_like", "like_rate", "digg_rate", "高点赞", "点赞率", "sub_type=1005", "sub_type\":1005", "sub_type\": 1005", "sub_type\":\"1005")):
        return "high_like"
    if any(k in low for k in ("low_fan", "lowfan", "dark_horse", "低粉", "billboard_low", "sub_type=1002", "sub_type\":1002", "sub_type\": 1002", "sub_type\":\"1002")):
        return "low_fan"
    if any(k in low for k in ("high_follow", "follow_rate", "fans_rate", "涨粉", "rise_fan", "sub_type=1004", "sub_type\":1004", "sub_type\": 1004", "sub_type\":\"1004")):
        return "high_follow"
    if any(k in low for k in ("high_finish", "finish", "complete", "完播", "play_over", "sub_type=1003", "sub_type\":1003", "sub_type\": 1003", "sub_type\":\"1003")):
        return "high_finish"
    if any(k in low for k in ("sub_type=1001", "sub_type\":1001", "sub_type\": 1001", "sub_type\":\"1001", "视频总榜", "total")):
        return "total"
    return "total"


AUDIO_EXT_RE = re.compile(r"\.(?:mp3|m4a|aac|wav|ogg|flac)(?:$|[?#])", re.I)
AWEME_ID_URL_RE = re.compile(r"(?:/video/|/note/|[?&](?:item_id|aweme_id|modal_id)=)(\d{15,22})")
DOUYIN_VIDEO_PAGE_RE = re.compile(r"^https?://(?:(?:www|m)\.douyin\.com/(?:video|note)/|(?:www\.)?iesdouyin\.com/share/video/|v\.douyin\.com/)", re.I)
SKIP_RECURSE_KEYS = {"music", "bgm", "audio", "sound", "song", "music_info", "sound_info"}
NON_VIDEO_KEY_HINTS = SKIP_RECURSE_KEYS | {"author", "owner", "user_info", "creator"}


def is_audio_or_music_url(url: Any) -> bool:
    u = str(url or "").strip()
    if not u:
        return False
    if AUDIO_EXT_RE.search(u):
        return True
    low = u.lower()
    if any(tok in low for tok in ("mime_type=audio", "media_type=audio", "track=audio", "/ies-music/", "/music/", "music_id=", "p3-music", "p6-music", "p9-music")):
        return True
    if "cdn-tos" in low and any(tok in low for tok in ("music", "audio", "bgm")):
        return True
    return False


def extract_aweme_id(raw_id: Any, *urls: Any) -> str:
    s = str(raw_id or "").strip()
    if re.fullmatch(r"\d{15,22}", s):
        return s
    for u in urls:
        m = AWEME_ID_URL_RE.search(str(u or ""))
        if m:
            return m.group(1)
    return ""


def normalize_video_page_url(raw_url: Any, aweme_id: str) -> str:
    aid = str(aweme_id or "").strip()
    if re.fullmatch(r"\d{15,22}", aid):
        return f"https://www.douyin.com/video/{aid}"
    u = str(raw_url or "").strip()
    if not u or is_audio_or_music_url(u):
        return ""
    if DOUYIN_VIDEO_PAGE_RE.match(u):
        return u
    return ""


def sanitize_play_url(raw_url: Any) -> str:
    u = str(raw_url or "").strip()
    if not u or is_audio_or_music_url(u):
        return ""
    return u


GENERIC_2CHAR_TOKENS = {
    "开发", "系统", "平台", "服务", "公司", "管理", "方案", "设计", "软件", "工具",
    "教程", "方法", "技巧", "攻略", "指南", "推荐", "测评", "对比", "避坑", "干货",
    "经验", "分享", "运营", "推广", "营销", "引流", "获客", "变现", "创业", "赚钱",
    "老板", "行业", "市场", "客户", "流量", "视频", "直播", "带货", "怎么", "什么",
    "如何", "免费", "最新", "在线", "定制", "制作", "搭建", "价格", "费用", "排行",
    "榜单", "产品", "品牌", "项目", "内容", "账号", "爆款", "热门", "趋势", "揭秘",
    "解析", "教学", "实战", "案例", "日常", "生活", "记录", "好物", "神器", "必备",
}


def score_keyword_match(blob: str, kw: str) -> int:
    """Return text relevance score of a single keyword against video title+author."""
    kw_clean = re.sub(r"\s+", "", (kw or "").strip()).lower()
    if not kw_clean or not blob:
        return 0
    if kw_clean in blob:
        return 10
    sub_tokens = [t for t in re.split(r"[\s,，、/+|·_-]+", (kw or "").strip().lower()) if len(t) >= 2]
    best = 0
    for tk in sub_tokens:
        if tk in blob:
            best = max(best, 8 if len(tk) >= 3 else 5)
    cjk_only = "".join(re.findall(r"[\u4e00-\u9fff]", kw_clean))
    if len(cjk_only) == 4:
        for half in (cjk_only[:2], cjk_only[2:]):
            if half not in GENERIC_2CHAR_TOKENS and half in blob:
                best = max(best, 5)
    elif len(cjk_only) >= 5:
        for i in range(len(cjk_only) - 2):
            gram3 = cjk_only[i : i + 3]
            if gram3 in blob:
                best = max(best, 6)
        hit2_specific = 0
        seen2: set[str] = set()
        for i in range(len(cjk_only) - 1):
            gram2 = cjk_only[i : i + 2]
            if gram2 in seen2 or gram2 in GENERIC_2CHAR_TOKENS:
                continue
            seen2.add(gram2)
            if gram2 in blob:
                hit2_specific += 1
        if hit2_specific >= 2:
            best = max(best, 5)
    return best


def match_keywords_in_video(title: str, author: str, keywords: list[str]) -> tuple[list[str], int]:
    """Return (matched_keywords, relevance_score) for a video against target keywords."""
    blob = re.sub(r"\s+", "", f"{title or ''} {author or ''}").lower()
    if not blob or not keywords:
        return ([], 0)
    matched: list[str] = []
    max_score = 0
    total_score = 0
    for kw in keywords:
        kw_s = str(kw or "").strip()
        if not kw_s:
            continue
        sc = score_keyword_match(blob, kw_s)
        if sc >= 3:
            if kw_s not in matched:
                matched.append(kw_s)
            max_score = max(max_score, sc)
            total_score += sc
    return (matched, max_score * 10 + min(total_score, 30) if max_score > 0 else 0)


def extract_from_captured(payloads: list[dict[str, Any]]) -> dict[str, Any]:
    boards: dict[str, list[dict[str, Any]]] = {
        "total": [],
        "low_fan": [],
        "high_finish": [],
        "high_follow": [],
        "high_like": [],
    }
    seen_vid: dict[str, dict[str, dict[str, Any]]] = {k: {} for k in boards}
    content_words: list[dict[str, Any]] = []
    seen_cw: set[str] = set()
    hot_accounts: list[dict[str, Any]] = []
    seen_acc: set[str] = set()
    topics: list[dict[str, Any]] = []
    seen_topic: set[str] = set()
    search_words: list[dict[str, Any]] = []
    seen_sw: set[str] = set()

    def walk(node: Any, url: str, board_hint: str = "", key_hint: str = "", depth: int = 0, kw_hint: str = "") -> None:
        if depth > 8 or node is None:
            return
        low_hint = (key_hint or "").strip().lower()
        if low_hint in SKIP_RECURSE_KEYS or any(tok in low_hint for tok in ("music", "bgm", "audio", "sound")):
            return
        if isinstance(node, list):
            for item in node[:80]:
                walk(item, url, board_hint, key_hint, depth + 1, kw_hint)
            return
        if not isinstance(node, dict):
            return

        # 1) Video item detection
        title_raw = (
            node.get("item_title")
            or node.get("aweme_title")
            or node.get("title")
            or node.get("desc")
        )
        has_vid_keys = any(
            k in node
            for k in (
                "item_id",
                "aweme_id",
                "play_count",
                "vv",
                "play_cnt",
                "digg_count",
                "like_count",
                "fans_index",
                "finish_rate",
                "follow_rate",
            )
        )
        raw_id_candidate = (
            node.get("item_id")
            or node.get("aweme_id")
            or node.get("item_id_str")
            or node.get("aweme_id_str")
            or node.get("group_id")
            or node.get("video_id")
            or node.get("id")
            or ""
        )
        has_explicit_item_id = bool(extract_aweme_id(raw_id_candidate))
        is_music_obj = (
            (any(k in node for k in ("music_id", "song_id", "mid", "audio_url", "music_url")) and not has_explicit_item_id)
            or str(node.get("media_type") or node.get("item_type") or "").strip().lower() in ("audio", "music", "bgm", "sound")
            or low_hint in NON_VIDEO_KEY_HINTS
        )
        matched_video = False
        if isinstance(title_raw, str) and has_vid_keys and not is_music_obj:
            title = re.sub(r"\s+", " ", title_raw).strip()
            if 3 <= len(title) <= 220:
                raw_vurl = str(
                    node.get("share_url")
                    or node.get("item_url")
                    or node.get("video_url")
                    or node.get("detail_url")
                    or node.get("web_url")
                    or node.get("url")
                    or node.get("link")
                    or ""
                ).strip()
                raw_play_url = str(node.get("play_url") or node.get("video_play_url") or "").strip()
                aweme_id = extract_aweme_id(raw_id_candidate, raw_vurl, raw_play_url)
                if is_audio_or_music_url(raw_vurl) and not aweme_id:
                    return
                if is_audio_or_music_url(raw_play_url) and not aweme_id and not raw_vurl:
                    return
                vurl = normalize_video_page_url(raw_vurl, aweme_id)
                play_url = sanitize_play_url(raw_play_url)
                bkey = classify_board(url, f"{board_hint} {key_hint} {node.get('board_type') or node.get('rank_type') or ''}")
                matched_video = True
                if title not in seen_vid[bkey]:
                    author = ""
                    if isinstance(node.get("author"), dict):
                        author = str(node["author"].get("nickname") or node["author"].get("name") or "").strip()
                    else:
                        author = str(node.get("author_name") or node.get("nick_name") or node.get("nickname") or "").strip()
                    fans_raw = node.get("fans_index") or node.get("follower_count") or node.get("fans_cnt") or node.get("fans_count") or ""
                    play_raw = node.get("play_count") or node.get("play_cnt") or node.get("vv") or node.get("score") or ""
                    digg_raw = node.get("like_count") or node.get("digg_count") or ""
                    fans_num = parse_cn_num(fans_raw)
                    play_num = parse_cn_num(play_raw)
                    digg_num = parse_cn_num(digg_raw)
                    viral_ratio = round(play_num / max(fans_num, 1.0), 1) if (play_num > 0 and fans_num > 0) else None
                    pub_raw = node.get("publish_time") or node.get("create_time") or ""
                    pub_date = ""
                    try:
                        ts_val = int(float(pub_raw))
                        if ts_val > 10_000_000_000:
                            ts_val = ts_val // 1000
                        if ts_val > 1_500_000_000:
                            pub_date = time.strftime("%Y-%m-%d", time.localtime(ts_val))
                    except Exception:
                        pub_s = str(pub_raw or "").strip()
                        m_dt = re.search(r"(20\d{2}[-/]\d{1,2}[-/]\d{1,2})", pub_s)
                        if m_dt:
                            pub_date = m_dt.group(1).replace("/", "-")
                    kw_clean = kw_hint.strip()
                    item_obj: dict[str, Any] = {
                        "rank": len(boards[bkey]) + 1,
                        "board": bkey,
                        "title": title,
                        "author": author,
                        "fansCount": format_cn_num(fans_raw),
                        "fansNum": int(fans_num) if fans_num > 0 else None,
                        "playCount": format_cn_num(play_raw),
                        "playNum": int(play_num) if play_num > 0 else None,
                        "likedCount": format_cn_num(digg_raw),
                        "diggNum": int(digg_num) if digg_num > 0 else None,
                        "commentCount": format_cn_num(node.get("comment_count") or ""),
                        "followGain": str(node.get("follow_rate") or node.get("fans_increase") or "").strip(),
                        "finishRate": str(node.get("finish_rate") or node.get("play_over_rate") or "").strip(),
                        "viralRatio": viral_ratio,
                        "coverUrl": str(node.get("cover_url") or node.get("item_cover_url") or "").strip(),
                        "url": vurl,
                        "playUrl": play_url,
                        "awemeId": aweme_id,
                        "publishTime": str(pub_raw).strip(),
                        "publishDate": pub_date,
                    }
                    if kw_clean:
                        real_kws, _ = match_keywords_in_video(title, author, [kw_clean])
                        if real_kws:
                            item_obj["matchedKeyword"] = real_kws[0]
                            item_obj["matchedKeywords"] = real_kws
                    seen_vid[bkey][title] = item_obj
                    boards[bkey].append(item_obj)
                elif kw_hint.strip():
                    kw_clean = kw_hint.strip()
                    existing = seen_vid[bkey][title]
                    real_kws, _ = match_keywords_in_video(title, str(existing.get("author") or ""), [kw_clean])
                    if real_kws:
                        kws = existing.get("matchedKeywords")
                        if not isinstance(kws, list):
                            kws = [existing["matchedKeyword"]] if existing.get("matchedKeyword") else []
                        for rk in real_kws:
                            if rk not in kws:
                                kws.append(rk)
                        existing["matchedKeywords"] = kws
                        if not existing.get("matchedKeyword"):
                            existing["matchedKeyword"] = kws[0]

        # 2) Content word trend detection
        cw_raw = node.get("sentence") or node.get("hotword") or node.get("word") or node.get("keyword") or node.get("content_word")
        has_cw_keys = any(
            k in node
            for k in ("surge_index", "hot_value", "trend", "trends", "trend_list", "rise_index", "score", "index_list")
        )
        if isinstance(cw_raw, str) and has_cw_keys and not has_vid_keys:
            w = cw_raw.strip()
            if 1 < len(w) <= 36:
                low_url = url.lower()
                if "topic" in low_url or "challenge" in low_url:
                    if w not in seen_topic:
                        seen_topic.add(w)
                        topics.append({
                            "word": w,
                            "score": format_cn_num(node.get("hot_value") or node.get("score") or node.get("play_count") or ""),
                        })
                elif "search" in low_url and "trend" not in low_url:
                    if w not in seen_sw:
                        seen_sw.add(w)
                        search_words.append({
                            "word": w,
                            "score": format_cn_num(node.get("hot_value") or node.get("score") or node.get("search_index") or ""),
                        })
                elif w not in seen_cw:
                    seen_cw.add(w)
                    surge_raw = node.get("surge_index") or node.get("rise_index") or node.get("hot_value") or node.get("score") or ""
                    surge_num = parse_cn_num(surge_raw)
                    pts_raw = node.get("trend") or node.get("trends") or node.get("trend_list") or node.get("index_list") or []
                    pts: list[float] = []
                    if isinstance(pts_raw, list):
                        for p in pts_raw[:30]:
                            if isinstance(p, (int, float)):
                                pts.append(float(p))
                            elif isinstance(p, dict):
                                v = parse_cn_num(p.get("value") or p.get("index") or p.get("score") or p.get("count") or 0)
                                if v > 0:
                                    pts.append(v)
                    content_words.append({
                        "word": w,
                        "surgeIndex": format_cn_num(surge_raw),
                        "surgeNum": int(surge_num) if surge_num > 0 else None,
                        "trendPoints": pts,
                    })

        # 3) Hot account detection
        acc_name = node.get("nick_name") or node.get("nickname") or node.get("author_name") or node.get("user_name")
        has_acc_keys = any(
            k in node
            for k in ("like_increase", "digg_increase", "inc_digg", "fans_index", "follower_count", "sec_uid", "uid")
        ) and not has_vid_keys
        if isinstance(acc_name, str) and has_acc_keys:
            nm = acc_name.strip()
            if 1 <= len(nm) <= 40 and nm not in seen_acc:
                seen_acc.add(nm)
                fans_raw = node.get("fans_index") or node.get("follower_count") or node.get("fans_cnt") or ""
                inc_raw = node.get("like_increase") or node.get("digg_increase") or node.get("inc_digg") or node.get("score") or ""
                fans_num = parse_cn_num(fans_raw)
                inc_num = parse_cn_num(inc_raw)
                sec_uid = str(node.get("sec_uid") or "").strip()
                purl = str(node.get("profile_url") or "").strip()
                if not purl and sec_uid:
                    purl = f"https://www.douyin.com/user/{sec_uid}"
                is_dark_horse = bool(
                    (fans_num > 0 and fans_num <= 500_000 and inc_num >= 50_000)
                    or (fans_num > 0 and inc_num >= fans_num * 0.4)
                )
                hot_accounts.append({
                    "rank": len(hot_accounts) + 1,
                    "name": nm,
                    "category": str(node.get("category") or node.get("tag") or node.get("vertical") or "").strip(),
                    "avatarUrl": str(node.get("avatar_url") or node.get("avatar") or "").strip(),
                    "fansCount": format_cn_num(fans_raw),
                    "fansNum": int(fans_num) if fans_num > 0 else None,
                    "likeIncrease": format_cn_num(inc_raw),
                    "likeIncreaseNum": int(inc_num) if inc_num > 0 else None,
                    "isDarkHorse": is_dark_horse,
                    "profileUrl": purl,
                })

        for k, v in node.items():
            if isinstance(v, (dict, list)):
                kl = str(k).strip().lower()
                if kl in SKIP_RECURSE_KEYS or (matched_video and kl in NON_VIDEO_KEY_HINTS):
                    continue
                walk(v, url, board_hint, str(k), depth + 1, kw_hint)

    for p in payloads:
        walk(p.get("data"), p.get("url") or "", p.get("board_hint") or "", "", 0, p.get("kw_hint") or "")

    return {
        "boards": {k: v[:25] for k, v in boards.items()},
        "contentWords": content_words[:30],
        "hotAccounts": hot_accounts[:20],
        "topics": topics[:20],
        "searchWords": search_words[:20],
    }


def scrape_analysis_dom(page) -> dict[str, list[dict[str, Any]]]:
    """DOM fallback for 榜单聚合 4 video board cards."""
    boards: dict[str, list[dict[str, Any]]] = {
        "low_fan": [],
        "high_follow": [],
        "high_finish": [],
        "total": [],
    }
    try:
        raw = page.evaluate(
            """() => {
              const titles = [
                { key: 'total', label: '视频总榜' },
                { key: 'low_fan', label: '低粉爆款视频榜' },
                { key: 'high_finish', label: '高完播率视频榜' },
                { key: 'high_follow', label: '高涨粉率视频榜' },
              ];
              const out = { low_fan: [], high_follow: [], high_finish: [], total: [] };
              const allNodes = Array.from(document.querySelectorAll('div, section, article'));
              for (const t of titles) {
                const header = allNodes.find(el => {
                  const txt = (el.innerText || '').trim();
                  return txt.startsWith(t.label) && txt.length > 30 && txt.length < 2500;
                });
                if (!header) continue;
                const lines = (header.innerText || '').split(/\\n+/).map(s => s.trim()).filter(Boolean);
                const items = [];
                for (let i = 0; i < lines.length; i++) {
                  const ln = lines[i];
                  if (ln.length < 5 || ln.length > 140) continue;
                  if (/^(视频总榜|低粉爆款|高完播|高涨粉|订阅|更多|垂类筛选|请选择|播放量|粉丝指数|发布时间|0?[1-9]|10)$/.test(ln)) continue;
                  if (ln.startsWith('播放量') || ln.startsWith('发布时间') || ln.includes('粉丝指数')) continue;
                  const nxt1 = lines[i + 1] || '';
                  const nxt2 = lines[i + 2] || '';
                  const playMatch = (nxt1 + ' ' + nxt2).match(/播放量[：:]\\s*([0-9\\.]+[万亿]?)/);
                  const fansMatch = (nxt1 + ' ' + nxt2).match(/粉丝指数[：:]\\s*([0-9,\\.]+[万亿]?)/);
                  items.push({
                    rank: items.length + 1,
                    board: t.key,
                    title: ln,
                    fansCount: fansMatch ? fansMatch[1] : '',
                    playCount: playMatch ? playMatch[1] : '',
                  });
                  if (items.length >= 10) break;
                }
                out[t.key] = items;
              }
              return out;
            }"""
        )
        if isinstance(raw, dict):
            for k in boards:
                if isinstance(raw.get(k), list):
                    for row in raw[k]:
                        fans_num = parse_cn_num(row.get("fansCount") or "")
                        play_num = parse_cn_num(row.get("playCount") or "")
                        row["fansNum"] = int(fans_num) if fans_num > 0 else None
                        row["playNum"] = int(play_num) if play_num > 0 else None
                        row["viralRatio"] = round(play_num / max(fans_num, 1.0), 1) if (play_num > 0 and fans_num > 0) else None
                    boards[k] = raw[k]
    except Exception:
        pass
    return boards


def scrape_trend_dom(page) -> list[dict[str, Any]]:
    """DOM fallback for 内容词趋势 cards."""
    try:
        raw = page.evaluate(
            """() => {
              const text = (document.body && document.body.innerText) ? document.body.innerText : '';
              const lines = text.split(/\\n+/).map(s => s.trim()).filter(Boolean);
              const out = [];
              const seen = new Set();
              for (let i = 0; i < lines.length; i++) {
                const m = lines[i].match(/飙升指数[：:]\\s*([0-9\\.]+[万亿]?)/);
                if (!m) continue;
                const word = (lines[i - 1] || '').replace(/[→>]/g, '').trim();
                if (!word || word.length > 30 || seen.has(word)) continue;
                if (/^(关注|全部内容词|我关注内容词|近1天|近7天|近30天)$/.test(word)) continue;
                seen.add(word);
                out.push({ word, surgeIndex: m[1] });
                if (out.length >= 24) break;
              }
              return out;
            }"""
        )
        if isinstance(raw, list):
            for row in raw:
                n = parse_cn_num(row.get("surgeIndex") or "")
                row["surgeNum"] = int(n) if n > 0 else None
            return raw
    except Exception:
        pass
    return []


def scrape_hotspot_dom(page) -> list[dict[str, Any]]:
    """DOM fallback for 热点广场 -> 热点话题榜（近24小时）."""
    try:
        raw = page.evaluate(
            r"""() => {
              const text = (document.body && document.body.innerText) ? document.body.innerText : '';
              const lines = text.split(/\n+/).map(s => s.trim()).filter(Boolean);
              const out = [];
              const seen = new Set();
              const skipRe = /^(热点广场|热点话题|热点视频|热点搜索|近24小时|近1小时|近3天|近7天|全部|更多|排名|话题|热度|热度值|浏览量|上升|新|热|爆|查看详情|去创作|登录|扫码登录)$/;
              for (let i = 0; i < lines.length; i++) {
                const ln = lines[i];
                if (ln.length < 2 || ln.length > 42) continue;
                if (skipRe.test(ln)) continue;
                if (/^[0-9]+$/.test(ln) || /^[0-9\.]+[万亿wW]?$/.test(ln)) continue;
                const isHashTopic = ln.startsWith('#') && ln.length >= 3;
                const prev = lines[i - 1] || '';
                const nxt1 = lines[i + 1] || '';
                const nxt2 = lines[i + 2] || '';
                const prevIsRank = /^0?[1-9]$|^[1-4][0-9]$|^50$/.test(prev);
                const scoreMatch = (nxt1 + ' ' + nxt2).match(/([0-9]+(?:\.[0-9]+)?\s*[万亿wW]?)/);
                const hasHotContext = isHashTopic || prevIsRank || /热度|浏览|参与|在看|上升/.test(nxt1 + ' ' + nxt2);
                if (!hasHotContext) continue;
                const word = ln.replace(/^#/, '').trim();
                if (word.length < 2 || word.length > 36 || seen.has(word)) continue;
                if (skipRe.test(word)) continue;
                seen.add(word);
                out.push({ word, score: scoreMatch ? scoreMatch[1].replace(/\s+/g, '') : '' });
                if (out.length >= 30) break;
              }
              return out;
            }"""
        )
        if isinstance(raw, list):
            return raw
    except Exception:
        pass
    return []


def scrape_accounts_dom(page) -> list[dict[str, Any]]:
    """DOM fallback for 数据观测 → 热门账号 table."""
    try:
        raw = page.evaluate(
            """() => {
              const text = (document.body && document.body.innerText) ? document.body.innerText : '';
              const lines = text.split(/\\n+/).map(s => s.trim()).filter(Boolean);
              const out = [];
              const seen = new Set();
              for (let i = 0; i < lines.length; i++) {
                const fm = lines[i].match(/粉丝指数[：:]\\s*([0-9\\.]+[万亿]?)/);
                if (!fm) continue;
                const name = (lines[i - 1] || '').trim();
                if (!name || name.length > 32 || seen.has(name)) continue;
                seen.add(name);
                let inc = '';
                for (let j = i + 1; j <= Math.min(i + 3, lines.length - 1); j++) {
                  if (/^[0-9\\.]+[万亿]?$/.test(lines[j])) {
                    inc = lines[j];
                    break;
                  }
                }
                out.push({
                  rank: out.length + 1,
                  name,
                  fansCount: fm[1],
                  likeIncrease: inc,
                });
                if (out.length >= 15) break;
              }
              return out;
            }"""
        )
        if isinstance(raw, list):
            for row in raw:
                fans_num = parse_cn_num(row.get("fansCount") or "")
                inc_num = parse_cn_num(row.get("likeIncrease") or "")
                row["fansNum"] = int(fans_num) if fans_num > 0 else None
                row["likeIncreaseNum"] = int(inc_num) if inc_num > 0 else None
                row["isDarkHorse"] = bool(
                    (fans_num > 0 and fans_num <= 500_000 and inc_num >= 50_000)
                    or (fans_num > 0 and inc_num >= fans_num * 0.4)
                )
            return raw
    except Exception:
        pass
    return []


def scrape_hotspot_video_dom(page, board_key: str) -> list[dict[str, Any]]:
    """DOM fallback for 热点广场 -> 热点视频 5 榜列表."""
    try:
        raw = page.evaluate(
            """(bkey) => {
              const out = [];
              const seen = new Set();
              const rows = Array.from(document.querySelectorAll('tr, [class*="row" i], [class*="item" i], [class*="card" i]'));
              const skipRe = /^(热点广场|热点话题|热点视频|热点搜索|视频总榜|低粉爆款|高完播率|高涨粉率|高点赞率|近1小时|近1天|近3天|近7天|类型|时间|全部|排名|视频|互动数据|操作|查看详情|去创作|登录|扫码登录)$/;
              for (const row of rows) {
                const txt = (row.innerText || '').trim();
                if (txt.length < 10 || txt.length > 600) continue;
                const lines = txt.split(/\\n+/).map(s => s.trim()).filter(Boolean);
                if (lines.length < 2) continue;
                let title = '';
                for (const ln of lines) {
                  if (ln.length < 6 || ln.length > 140) continue;
                  if (skipRe.test(ln)) continue;
                  if (/^[0-9]+$/.test(ln) || /^[0-9\\.]+[万亿wW%％]?$/.test(ln)) continue;
                  if (/^(播放量|点赞量|粉丝指数|发布时间|完播率|涨粉率|点赞率|热度)/.test(ln)) continue;
                  title = ln;
                  break;
                }
                if (!title || seen.has(title)) continue;
                const linkEl = row.querySelector('a[href*="/video/"], a[href*="douyin.com"]');
                let url = linkEl ? (linkEl.href || '') : '';
                let awemeId = row.getAttribute('data-item-id') || row.getAttribute('data-aweme-id') || '';
                if (!awemeId) {
                  try {
                    const rKey = Object.keys(row).find(k => k.startsWith('__reactProps$') || k.startsWith('__reactFiber$'));
                    if (rKey) {
                      const seenObj = new Set();
                      const scan = (obj, d) => {
                        if (!obj || typeof obj !== 'object' || d > 5 || seenObj.has(obj)) return '';
                        seenObj.add(obj);
                        for (const k of ['item_id', 'aweme_id', 'itemId', 'awemeId', 'group_id']) {
                          const val = String(obj[k] || '').trim();
                          if (/^\\d{15,22}$/.test(val)) return val;
                        }
                        for (const k of Object.keys(obj).slice(0, 20)) {
                          if (k === 'return' || k === 'stateNode' || k === '_owner') continue;
                          const res = scan(obj[k], d + 1);
                          if (res) return res;
                        }
                        return '';
                      };
                      awemeId = scan(row[rKey], 0) || '';
                    }
                  } catch (_) {}
                }
                if (!url && awemeId) url = 'https://www.douyin.com/video/' + awemeId;
                const playMatch = txt.match(/播放[量数]?[：:\\s]*([0-9\\.]+[万亿wW]?)/);
                const diggMatch = txt.match(/(?:点赞|获赞)[量数]?[：:\\s]*([0-9\\.]+[万亿wW]?)/);
                const fansMatch = txt.match(/粉丝[指数数]?[：:\\s]*([0-9,\\.]+[万亿wW]?)/);
                const dtMatch = txt.match(/(20\\d{2}[-/]\\d{1,2}[-/]\\d{1,2})/);
                seen.add(title);
                out.push({
                  rank: out.length + 1,
                  board: bkey,
                  title,
                  playCount: playMatch ? playMatch[1] : '',
                  likedCount: diggMatch ? diggMatch[1] : '',
                  fansCount: fansMatch ? fansMatch[1] : '',
                  publishDate: dtMatch ? dtMatch[1].replace(/\\//g, '-') : '',
                  url,
                  awemeId,
                });
                if (out.length >= 15) break;
              }
              return out;
            }""",
            board_key,
        )
        if isinstance(raw, list):
            for row in raw:
                fans_num = parse_cn_num(row.get("fansCount") or "")
                play_num = parse_cn_num(row.get("playCount") or "")
                digg_num = parse_cn_num(row.get("likedCount") or "")
                aweme_id = extract_aweme_id(row.get("awemeId") or "", row.get("url"))
                row["awemeId"] = aweme_id
                row["url"] = normalize_video_page_url(row.get("url") or "", aweme_id)
                row["fansNum"] = int(fans_num) if fans_num > 0 else None
                row["playNum"] = int(play_num) if play_num > 0 else None
                row["diggNum"] = int(digg_num) if digg_num > 0 else None
                row["viralRatio"] = round(play_num / max(fans_num, 1.0), 1) if (play_num > 0 and fans_num > 0) else None
            return raw
    except Exception:
        pass
    return []


def build_mixed_videos(
    boards: dict[str, list[dict[str, Any]]],
    keywords: list[str],
    limit: int = 30,
) -> list[dict[str, Any]]:
    """Deduplicate, strictly filter by keyword relevance when keywords are given, and mix videos across 5 boards."""
    clean_kws = [k.strip() for k in keywords if k and k.strip()]
    merged: dict[str, dict[str, Any]] = {}
    order_keys: list[str] = []

    for bkey in ALL_BOARDS:
        items = boards.get(bkey) or []
        label = BOARD_LABELS.get(bkey, bkey)
        for idx, it in enumerate(items):
            title = str(it.get("title") or "").strip()
            if not title:
                continue
            aweme_id = str(it.get("awemeId") or "").strip()
            norm_title = re.sub(r"\s+", "", title).lower()[:40]
            dedup_key = f"id:{aweme_id}" if aweme_id else f"t:{norm_title}"

            if dedup_key not in merged:
                entry = dict(it)
                entry["boards"] = [bkey]
                entry["boardLabels"] = [label]
                entry.pop("matchedKeyword", None)
                entry.pop("matchedKeywords", None)
                entry["_bestRank"] = idx + 1
                merged[dedup_key] = entry
                order_keys.append(dedup_key)
            else:
                entry = merged[dedup_key]
                if bkey not in entry["boards"]:
                    entry["boards"].append(bkey)
                    entry["boardLabels"].append(label)
                entry["_bestRank"] = min(entry["_bestRank"], idx + 1)
                for field in ("author", "fansCount", "fansNum", "playCount", "playNum", "likedCount", "diggNum", "commentCount", "followGain", "finishRate", "viralRatio", "coverUrl", "url", "playUrl", "awemeId", "publishTime", "publishDate"):
                    if not entry.get(field) and it.get(field):
                        entry[field] = it[field]

    candidates = [merged[k] for k in order_keys]
    if not candidates:
        return []

    if clean_kws:
        filtered: list[dict[str, Any]] = []
        for v in candidates:
            real_kws, rel_score = match_keywords_in_video(str(v.get("title") or ""), str(v.get("author") or ""), clean_kws)
            if rel_score <= 0 or not real_kws:
                continue
            v["matchedKeywords"] = real_kws
            v["matchedKeyword"] = real_kws[0]
            v["_relScore"] = rel_score
            filtered.append(v)
        candidates = filtered
        if not candidates:
            return []
    else:
        for v in candidates:
            v["_relScore"] = 0

    def engagement_val(v: dict[str, Any]) -> float:
        digg = float(v.get("diggNum") or 0)
        play = float(v.get("playNum") or 0)
        return digg if digg > 0 else (play / 20.0 if play > 0 else 0.0)

    max_eng = max([engagement_val(v) for v in candidates] or [1.0])
    if max_eng <= 0:
        max_eng = 1.0

    def sort_score(v: dict[str, Any]) -> tuple[int, int, int, float, int]:
        rel = int(v.get("_relScore") or 0)
        rel_tier = 2 if rel >= 100 else (1 if rel >= 60 else 0)
        board_cnt = len(v.get("boards") or [])
        eng = engagement_val(v)
        best_rank = int(v.get("_bestRank") or 99)
        return (rel_tier, rel, board_cnt, eng, -best_rank)

    candidates.sort(key=sort_score, reverse=True)
    out: list[dict[str, Any]] = []
    for idx, v in enumerate(candidates[:limit]):
        eng = engagement_val(v)
        if eng > 0 and max_eng > 0:
            heat = max(12, min(100, int(round((eng / max_eng) * 100))))
        else:
            heat = max(25, 100 - idx * 5)
        item = {k: val for k, val in v.items() if not k.startswith("_")}
        item["rank"] = idx + 1
        item["heat"] = heat
        out.append(item)
    return out


def merge_list(primary: list[dict[str, Any]], fallback: list[dict[str, Any]], key: str, limit: int) -> list[dict[str, Any]]:
    out = list(primary)
    seen = {str(x.get(key) or "").strip() for x in out if x.get(key)}
    for item in fallback:
        k = str(item.get(key) or "").strip()
        if not k or k in seen:
            continue
        seen.add(k)
        out.append(item)
        if len(out) >= limit:
            break
    for idx, item in enumerate(out):
        if "rank" in item:
            item["rank"] = idx + 1
    return out[:limit]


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
    ap = argparse.ArgumentParser(description="Fetch Douyin Hot Center (douhot.douyin.com) data")
    ap.add_argument("--keywords", default="")
    ap.add_argument("--category", default="")
    ap.add_argument("--time-range", default="7d")
    ap.add_argument("--storage-file", default="")
    ap.add_argument("--save-state", default="")
    ap.add_argument("--qr-out-file", default="")
    ap.add_argument("--headed", action="store_true")
    ap.add_argument("--quick", action="store_true")
    ap.add_argument("--timeout-sec", type=int, default=45)
    ap.add_argument("--login-wait-sec", type=int, default=300)
    args = ap.parse_args(argv)

    apply_runtime_env()
    try:
        from playwright.sync_api import sync_playwright
    except Exception as exc:
        return emit({"success": False, "code": "no_playwright", "error": f"Playwright 不可用：{exc}"}, 1)

    storage_file = args.storage_file.strip()
    save_state = args.save_state.strip() or storage_file
    qr_out_file = args.qr_out_file.strip()
    interactive_login = bool(args.headed or qr_out_file)
    keywords = [k.strip() for k in args.keywords.split(",") if k.strip()]
    time_label = TIME_LABELS.get(args.time_range, "近7天")
    dw = DATE_WINDOWS.get(args.time_range, "168")

    if not interactive_login and (not storage_file or not Path(storage_file).is_file()):
        return emit({
            "success": False,
            "code": "login_required",
            "error": "还没有可用的抖音创作者/热点中心登录态，请先选择已授权抖音账号或点击「扫码登录热点中心」。",
        }, 0)

    captured: list[dict[str, Any]] = []
    active_board_hint = ["high_finish" if args.quick else ""]
    active_kw_hint = [""]

    def on_response(resp) -> None:
        try:
            url = resp.url or ""
            ct = (resp.headers.get("content-type") or "").lower()
            if "json" not in ct or resp.status != 200:
                return
            low = url.lower()
            path_low = (urlparse(low).path or "").lower()
            if any(k in path_low for k in ("/music", "music_rank", "music_billboard", "/bgm", "/audio", "/sound")) and not any(k in path_low for k in ("video", "item", "aweme")):
                return
            if not any(
                k in low
                for k in ("douhot", "billboard", "hot", "rank", "trend", "word", "account", "creator", "search", "topic", "aweme", "video", "square")
            ):
                return
            post_hint = ""
            try:
                pd = resp.request.post_data or ""
                if pd:
                    post_hint = pd[:300]
            except Exception:
                pass
            data = resp.json()
            if isinstance(data, (dict, list)):
                hint = f"{active_board_hint[0]} {post_hint}".strip()
                captured.append({"url": url, "data": data, "board_hint": hint, "kw_hint": active_kw_hint[0]})
        except Exception:
            pass

    timeout_ms = max(15, args.timeout_sec) * 1000
    needs_login = False
    captcha_hit = False
    dom_boards: dict[str, list[dict[str, Any]]] = {k: [] for k in ALL_BOARDS}
    dom_words: list[dict[str, Any]] = []
    dom_topics: list[dict[str, Any]] = []
    dom_accounts: list[dict[str, Any]] = []
    entry_url = build_hotspot_video_url(dw, "1003") if args.quick else ANALYSIS_URL

    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=not args.headed)
        ctx_kwargs: dict[str, Any] = {
            "viewport": {"width": 1440, "height": 960},
            "locale": "zh-CN",
        }
        if not qr_out_file and storage_file and Path(storage_file).is_file():
            ctx_kwargs["storage_state"] = storage_file
        context = browser.new_context(**ctx_kwargs)
        page = context.new_page()
        page.on("response", on_response)

        try:
            page.goto(entry_url, wait_until="domcontentloaded", timeout=timeout_ms)
        except Exception as exc:
            context.close()
            browser.close()
            return emit({"success": False, "code": "nav_error", "error": f"打开抖音热点宝失败：{exc}"}, 1)

        page.wait_for_timeout(2500)
        cur_url = page.url or entry_url

        def page_looks_captcha() -> bool:
            try:
                body = page.locator("body").inner_text(timeout=1500)
                if re.search(r"滑块|安全验证|人机验证|验证拼图|拖动滑块|captcha", body, re.I):
                    return True
            except Exception:
                pass
            return False

        def page_looks_logged_out() -> bool:
            if is_login_url(page.url or ""):
                return True
            try:
                body = page.locator("body").inner_text(timeout=2000)
                if ("扫码登录" in body or "验证码登录" in body) and "视频总榜" not in body and "低粉爆款" not in body and "热点话题" not in body and "高完播率" not in body:
                    return True
            except Exception:
                pass
            return False

        if page_looks_captcha() and not interactive_login:
            captcha_hit = True
        elif page_looks_logged_out() or qr_out_file:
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
                    if not page_looks_logged_out() and not page_looks_captcha() and "douhot.douyin.com" in (page.url or ""):
                        break
                if page_looks_logged_out():
                    needs_login = True
                elif page_looks_captcha():
                    captcha_hit = True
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
                            "collectedAt": int(time.time() * 1000),
                            "boards": {k: [] for k in ALL_BOARDS},
                            "mixedVideos": [],
                            "contentWords": [],
                            "hotAccounts": [],
                            "topics": [],
                            "searchWords": [],
                        }, 0)
                    if (args.quick and "hotspot" not in (page.url or "")) or (not args.quick and "analysis" not in (page.url or "")):
                        try:
                            page.goto(entry_url, wait_until="domcontentloaded", timeout=timeout_ms)
                            page.wait_for_timeout(2600)
                        except Exception:
                            pass

        if captcha_hit:
            context.close()
            browser.close()
            return emit({
                "success": False,
                "code": "captcha_required",
                "finalUrl": cur_url,
                "error": "抖音热点宝触发安全验证或滑块验证码，请重新授权完成验证。",
            }, 0)

        if needs_login:
            context.close()
            browser.close()
            return emit({
                "success": False,
                "code": "login_required",
                "finalUrl": cur_url,
                "error": "抖音热点宝登录已过期或未登录，请点击授权重新扫码。",
            }, 0)

        SEARCH_INPUT_SELECTORS = (
            'input[placeholder*="搜"]',
            'input[placeholder*="关键词"]',
            'input[placeholder*="标题"]',
            'input[type="search"]',
        )

        def get_hotspot_search_value() -> str:
            for sel in SEARCH_INPUT_SELECTORS:
                try:
                    inp = page.locator(sel).first
                    if inp.count() > 0 and inp.is_visible():
                        return (inp.input_value(timeout=1000) or "").strip()
                except Exception:
                    continue
            return ""

        def try_fill_hotspot_search(kw: str) -> bool:
            if not kw:
                return False
            for sel in SEARCH_INPUT_SELECTORS:
                try:
                    inp = page.locator(sel).first
                    if inp.count() > 0 and inp.is_visible():
                        inp.click(timeout=1500)
                        inp.fill("")
                        inp.fill(kw)
                        inp.press("Enter")
                        page.wait_for_timeout(1800)
                        return True
                except Exception:
                    continue
            return False

        if args.quick:
            # Quick mode: 抖音热点宝 热点视频 5 榜混合（支持单次会话内遍历多个关键词）
            try:
                page.wait_for_load_state("networkidle", timeout=4500)
            except Exception:
                page.wait_for_timeout(1200)

            search_kws = list(dict.fromkeys([k.strip() for k in keywords if k.strip()]))[:6]
            if not search_kws:
                search_kws = [""]

            board_order = ("high_finish", "total", "low_fan", "high_follow", "high_like")
            dom_seen: dict[str, dict[str, dict[str, Any]]] = {k: {} for k in ALL_BOARDS}

            def merge_dom_items(bkey: str, rows: list[dict[str, Any]], kw: str) -> None:
                kw_clean = kw.strip()
                for row in rows:
                    t = str(row.get("title") or "").strip()
                    if not t:
                        continue
                    real_kws: list[str] = []
                    if kw_clean:
                        real_kws, rel_score = match_keywords_in_video(t, str(row.get("author") or ""), [kw_clean])
                        if rel_score <= 0 or not real_kws:
                            continue
                    if t not in dom_seen[bkey]:
                        item = dict(row)
                        if real_kws:
                            item["matchedKeyword"] = real_kws[0]
                            item["matchedKeywords"] = real_kws
                        item["rank"] = len(dom_boards[bkey]) + 1
                        dom_seen[bkey][t] = item
                        dom_boards[bkey].append(item)
                    elif real_kws:
                        existing = dom_seen[bkey][t]
                        kws = list(existing.get("matchedKeywords") or [])
                        for rk in real_kws:
                            if rk not in kws:
                                kws.append(rk)
                        existing["matchedKeywords"] = kws
                        if not existing.get("matchedKeyword"):
                            existing["matchedKeyword"] = kws[0]

            for kw_idx, cur_kw in enumerate(search_kws):
                active_board_hint[0] = "high_finish"
                if kw_idx == 0:
                    active_kw_hint[0] = cur_kw
                    if cur_kw:
                        pre_search_len = len(captured)
                        if try_fill_hotspot_search(cur_kw):
                            if len(captured) > pre_search_len:
                                captured[:] = captured[pre_search_len:]
                        else:
                            captured[:] = []
                else:
                    # 切换回第一个榜再输入下一个关键词，避免将上一个词的响应误标到当前词
                    pre_switch_len = len(captured)
                    active_kw_hint[0] = ""
                    switched = False
                    try:
                        tab0 = page.get_by_text(BOARD_LABELS["high_finish"], exact=True).first
                        if tab0.count() > 0 and tab0.is_visible():
                            tab0.click(timeout=2000)
                            page.wait_for_timeout(1000)
                            switched = True
                    except Exception:
                        switched = False
                    if not switched:
                        try:
                            page.goto(build_hotspot_video_url(dw, BOARD_SUB_TYPES["high_finish"]), wait_until="domcontentloaded", timeout=timeout_ms)
                            page.wait_for_timeout(1200)
                        except Exception:
                            pass
                    pre_fill_len = len(captured)
                    active_kw_hint[0] = cur_kw
                    if cur_kw:
                        if try_fill_hotspot_search(cur_kw) and len(captured) > pre_fill_len:
                            del captured[pre_switch_len:pre_fill_len]
                        else:
                            del captured[pre_switch_len:]

                for idx, bkey in enumerate(board_order):
                    active_board_hint[0] = bkey
                    active_kw_hint[0] = cur_kw
                    if idx > 0:
                        prev_len = len(captured)
                        clicked = False
                        label = BOARD_LABELS[bkey]
                        try:
                            tab = page.get_by_text(label, exact=True).first
                            if tab.count() > 0 and tab.is_visible():
                                tab.click(timeout=2000)
                                page.wait_for_timeout(1300)
                                clicked = True
                        except Exception:
                            clicked = False
                        if not clicked or len(captured) == prev_len:
                            try:
                                page.goto(build_hotspot_video_url(dw, BOARD_SUB_TYPES[bkey]), wait_until="domcontentloaded", timeout=timeout_ms)
                                page.wait_for_timeout(1400)
                                if cur_kw:
                                    pre_len2 = len(captured)
                                    if try_fill_hotspot_search(cur_kw) and len(captured) > pre_len2:
                                        del captured[prev_len:pre_len2]
                                    else:
                                        del captured[prev_len:]
                            except Exception:
                                pass
                        elif cur_kw and get_hotspot_search_value() != cur_kw:
                            pre_refill_len = len(captured)
                            if try_fill_hotspot_search(cur_kw) and len(captured) > pre_refill_len:
                                del captured[prev_len:pre_refill_len]
                            else:
                                del captured[prev_len:]
                    merge_dom_items(bkey, scrape_hotspot_video_dom(page, bkey), cur_kw)
        else:
            # 1) 榜单聚合: select time range if different from default
            try:
                page.wait_for_load_state("networkidle", timeout=7000)
            except Exception:
                page.wait_for_timeout(2000)

            if time_label != "近1天":
                try:
                    btn = page.get_by_text(time_label, exact=True).first
                    if btn.count() > 0:
                        btn.click()
                        page.wait_for_timeout(2200)
                except Exception:
                    pass

            dom_boards = scrape_analysis_dom(page)

            # 1b) 热点广场 -> 24小时热点话题榜
            try:
                page.goto(HOTSPOT_TOPIC_URL, wait_until="domcontentloaded", timeout=timeout_ms)
                page.wait_for_timeout(2400)
                dom_topics = scrape_hotspot_dom(page)
            except Exception:
                pass

            # 2) 内容词趋势
            try:
                page.goto(TREND_URL, wait_until="domcontentloaded", timeout=timeout_ms)
                page.wait_for_timeout(2800)
                if keywords:
                    try:
                        inp = page.locator('input[placeholder*="搜"], input[type="search"], input[type="text"]').first
                        if inp.count() > 0:
                            inp.fill(keywords[0])
                            inp.press("Enter")
                            page.wait_for_timeout(2500)
                    except Exception:
                        pass
                dom_words = scrape_trend_dom(page)
            except Exception:
                pass

            # 3) 数据观测 -> 热门账号
            try:
                obs_nav = page.get_by_text("数据观测", exact=True).first
                if obs_nav.count() > 0:
                    obs_nav.click()
                    page.wait_for_timeout(3000)
                    dom_accounts = scrape_accounts_dom(page)
            except Exception:
                pass

        if save_state and args.headed:
            try:
                Path(save_state).parent.mkdir(parents=True, exist_ok=True)
                context.storage_state(path=save_state)
            except Exception:
                pass

        context.close()
        browser.close()

    xhr = extract_from_captured(captured)

    raw_merged_boards = {
        k: ((xhr["boards"].get(k) or [])[:25] if (xhr["boards"].get(k) or []) else (dom_boards.get(k) or [])[:25])
        for k in ALL_BOARDS
    }
    if keywords:
        merged_boards = {}
        for k, vlist in raw_merged_boards.items():
            kept = []
            for it in vlist:
                real_kws, rel_score = match_keywords_in_video(str(it.get("title") or ""), str(it.get("author") or ""), keywords)
                if rel_score <= 0 or not real_kws:
                    continue
                it_copy = dict(it)
                it_copy["matchedKeywords"] = real_kws
                it_copy["matchedKeyword"] = real_kws[0]
                kept.append(it_copy)
            merged_boards[k] = kept[:25]
    else:
        merged_boards = raw_merged_boards
    mixed_videos = build_mixed_videos(merged_boards, keywords, limit=30)
    merged_words = merge_list(xhr["contentWords"], dom_words, "word", 24)
    merged_topics = merge_list(xhr["topics"], dom_topics, "word", 30)
    merged_accounts = merge_list(xhr["hotAccounts"], dom_accounts, "name", 20)

    return emit({
        "success": True,
        "collectedAt": int(time.time() * 1000),
        "timeRange": args.time_range,
        "dateWindow": dw,
        "boards": merged_boards,
        "mixedVideos": mixed_videos,
        "contentWords": merged_words,
        "hotAccounts": merged_accounts,
        "topics": merged_topics,
        "searchWords": xhr["searchWords"],
        "capturedApis": [c["url"] for c in captured[:25]],
    }, 0)


if __name__ == "__main__":
    raise SystemExit(main())
