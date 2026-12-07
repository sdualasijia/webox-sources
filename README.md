# webox-sources

自动聚合 t.me/ddgksf2021（Cuttlefishの自留地）频道 #webox 资源为 WeBox 订阅。

**订阅地址（WeBox → 导入 → 原始脚本或订阅地址）：**

```
https://raw.githubusercontent.com/sdualasijia/webox-sources/main/index.json
```

## 更新流程

1. 在 AyuGram Desktop 下载频道新发的 `.webox.enc` / `.webox.js` 附件（默认落在 `~/Downloads/AyuGram Desktop/`）。
2. 运行 `node fetch_webox.js`（需代理时默认走 `http://127.0.0.1:6152`，可用 `WEBOX_PROXY` 覆盖，`direct` 为直连）。
3. 脚本抓频道清单 → 匹配本地文件 → 按源 ID/版本去重（本地「修正」版优先）→ 生成 `index.json` 并推送。
4. WeBox 内对该订阅检查更新即可拿到新源。

`--dry-run` 只报告不写文件；`--no-push` 只提交不推送。

## 说明

- `sources/` 内为频道原始文件（.enc 由 WeBox 客户端自行解密，无需预处理）。
- 轻源 = requires 仅 html/crypto；重源（compute/dom/browserSession/mediaProcessor/CENC 等）在 iOS 上可能报「iOS 暂不支持能力」或加载较慢。
- 文件名按源 ID 重命名，避免中文 URL 编码问题。