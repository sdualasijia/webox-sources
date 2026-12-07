#!/usr/bin/env python3
"""从 t.me/ddgksf2021 自动下载缺失的 .webox.enc/.webox.js 附件到本地目录。
依赖 ~/.webox-auto/venv（telethon + python-socks）与已转换的会话 ~/.webox-auto/webox.session。
代理默认走 Surge SOCKS5 127.0.0.1:6153，可用 WEBOX_SOCKS 覆盖（host:port）。"""
import asyncio
import os
import re
import sys
from datetime import datetime, timezone

from python_socks import ProxyType
from telethon import TelegramClient

HOME = os.path.expanduser("~")
SESSION = os.path.join(HOME, ".webox-auto/webox")
CHANNEL = os.environ.get("WEBOX_CHANNEL", "ddgksf2021")
SINCE = datetime(2026, 11, 20, tzinfo=timezone.utc)
DEST = os.path.join(HOME, "Downloads/AyuGram Desktop/webox-auto")
SEARCH_DIRS = [
    os.path.join(HOME, "Downloads/AyuGram Desktop"),
    os.path.join(HOME, "Downloads/AyuGram Desktop/webox"),
    DEST,
]
API_ID = 2040
API_HASH = "b18441a1ff607e10a989891a5462e627"  # Telegram Desktop 公开 API 凭据
# 成人源不下载（里番 + 吃瓜黑料类）
ADULT = re.compile(r"hanime1|heiliao|mrds|cg51|badnews|黑料|每日大赛|51吃瓜", re.I)
# iOS 真机实测不可用（2026-12-07）：萌圈/央视频/低调影视/欧乐影院/厂长/小橘(橘汁)/酷播
IOS_BAD = re.compile(r"萌圈|央视频|低调|欧乐|厂长|小橘|酷播|mengquan|yangshipin|ddys|olehdtv|changzhang|kubb", re.I)


def proxy_tuple():
    host, port = os.environ.get("WEBOX_SOCKS", "127.0.0.1:6153").split(":")
    return (ProxyType.SOCKS5, host, int(port))


def exists_local(name):
    return any(os.path.exists(os.path.join(d, name)) for d in SEARCH_DIRS)


async def main():
    os.makedirs(DEST, exist_ok=True)
    client = TelegramClient(SESSION, API_ID, API_HASH, proxy=proxy_tuple())
    downloaded, skipped, seen = [], 0, set()
    async with client:
        if not await client.is_user_authorized():
            print("会话未授权，请重新转换 tdata", file=sys.stderr)
            sys.exit(2)
        entity = await client.get_entity(CHANNEL)
        async for msg in client.iter_messages(entity, limit=1500):
            if msg.date < SINCE:
                break
            doc = msg.document
            if not doc:
                continue
            name = next(
                (a.file_name for a in doc.attributes
                 if hasattr(a, "file_name") and a.file_name),
                None,
            )
            if not name or not re.search(r"\.webox\.(enc|js)$", name, re.I):
                continue
            if ADULT.search(name):
                continue
            if IOS_BAD.search(name):
                continue
            if name in seen:
                continue
            seen.add(name)
            if exists_local(name):
                skipped += 1
                continue
            path = os.path.join(DEST, name)
            await client.download_media(msg, file=path)
            downloaded.append(name)
            print(f"下载: {name} ({os.path.getsize(path)} B)")
    print(f"完成: 新下载 {len(downloaded)}，本地已有 {skipped}")


if __name__ == "__main__":
    asyncio.run(main())