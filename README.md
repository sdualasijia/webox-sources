# webox-sources

自动聚合 t.me/ddgksf2021（Cuttlefishの自留地）频道 webox 资源为 WeBox 订阅。每天 17:00 自动更新（launchd）。

**iOS 轻源订阅（推荐，WeBox → 导入 → 原始脚本或订阅地址）：**

```
https://raw.githubusercontent.com/sdualasijia/webox-sources/main/index.json
```

全量订阅（含重源，安卓/TV 用）：`…/main/index-all.json`

## 自动化链路

1. `download_webox.py`：Telethon（会话由 AyuGram tdata 转换，存 `~/.webox-auto/webox.session`）走 Surge SOCKS5 下载频道缺失附件到 `~/Downloads/AyuGram Desktop/webox-auto/`。
2. `fetch_webox.js`：抓频道清单 + 匹配本地文件（含 AyuGram 手动下载目录）→ 解密读元数据、按源 ID/版本去重（本地「修正」版优先）→ 生成轻源 `index.json` 与全量 `index-all.json` → git 推送。
3. `update_webox.sh`：串联以上两步，日志在 `~/.webox-auto/update.log`；launchd `com.adam.webox-update` 每天 17:00 触发。

手动跑：`bash update_webox.sh`；只看报告：`node fetch_webox.js --dry-run`。

## 说明

- 轻源 = requires 仅 html/crypto 或为空；重源（compute/dom/browserSession/mediaProcessor/CENC 等）在 iOS 上可能报「iOS 暂不支持能力」，故 iOS 订阅只收轻源。
- `sources/` 为频道原始文件（.enc 由 WeBox 客户端自行解密）；文件名按源 ID 重命名。
- 代理：TG 下载走 `WEBOX_SOCKS`（默认 127.0.0.1:6153），网页抓取走 `WEBOX_PROXY`（默认 http://127.0.0.1:6152，`direct` 直连）。
- 会话失效时重新转换：AyuGram 保持登录，用 opentele2 `TDesktop.ToTelethon(flag=UseCurrentSession, proxy=…)` 覆盖 `~/.webox-auto/webox.session`。