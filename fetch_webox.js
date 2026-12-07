#!/usr/bin/env node
// 聚合 t.me/ddgksf2021 频道的 #webox 资源为 WeBox 订阅（index.json + 原始脚本文件）。
// 用法: node fetch_webox.js [--dry-run] [--no-push]
// 依赖: curl（走代理抓 TG 网页预览）、git/ssh（推送）；TG 附件需先在 AyuGram 下载到本地目录。
'use strict';
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');

const PROXY = process.env.WEBOX_PROXY || 'http://127.0.0.1:6152'; // 设为 direct 则直连
const CHANNEL = process.env.WEBOX_CHANNEL || 'ddgksf2021';
const GH_USER = process.env.WEBOX_GH_USER || 'sdualasijia';
const REPO = process.env.WEBOX_REPO || 'webox-sources';
const BRANCH = 'main';
const RAW_BASE = `https://raw.githubusercontent.com/${GH_USER}/${REPO}/${BRANCH}`;
const HOME = os.homedir();
const DL_DIRS = [
  path.join(HOME, 'Downloads/AyuGram Desktop'),
  path.join(HOME, 'Downloads/AyuGram Desktop/webox'),
  path.join(HOME, 'Downloads/AyuGram Desktop/webox-auto'),
];
const REPO_DIR = __dirname;
// WeBox 客户端内置的公开脚本密钥（webox-script-keys.json keyId=1），仅用于读取元数据去重
const SCRIPT_KEY = Buffer.from('VcfsUmEk7bexW5FRFZHXtPw0vy4C8wLEaAZdRcG+uJM=', 'base64');
const DRY = process.argv.includes('--dry-run');
const NO_PUSH = process.argv.includes('--no-push');
// 成人源排除（用户口径：里番 + 吃瓜黑料类爆料站均算成人）
const ADULT = /hanime1|heiliao|mrds|cg51|news\.bad|黑料|每日大赛|51吃瓜|badnews/i;
// iOS 真机实测不可用排除（2026-12-07，WeBox iOS 0.1.20）：
// 萌圈(compute缺失null.message)/央视频(JCE字段超限)/低调影视(browserSession加载失败)/
// 欧乐影院(官方网页播放器)/厂长(16MiB缓冲超限)/橘汁=小橘(源加载失败)/酷播(拒绝访客)
const IOS_BAD = /mengquan|yangshipin|央视频|ddys|低调|olehdtv|欧乐|changzhang|厂长|juzi|小橘|橘汁|kubb|酷播|萌圈/i;

function curl(url) {
  const args = ['-s', '--max-time', '40', '-A', 'Mozilla/5.0'];
  if (PROXY !== 'direct') args.push('-x', PROXY);
  args.push(url);
  let lastErr;
  for (let i = 0; i < 3; i++) {
    try { return execFileSync('curl', args, { maxBuffer: 64 * 1024 * 1024 }).toString('utf8'); }
    catch (e) { lastErr = e; }
  }
  throw lastErr;
}

function parsePage(html, posts, remoteUrls) {
  const chunks = html.split('<div class="tgme_widget_message ').slice(1);
  let minId = Infinity, minDate = '9999', added = 0;
  for (const p of chunks) {
    const pm = p.match(/data-post="[^/]+\/(\d+)"/);
    if (!pm) continue;
    const id = Number(pm[1]);
    minId = Math.min(minId, id);
    const dm = p.match(/<time[^>]*datetime="([^"]+)"/);
    const date = dm ? dm[1] : '';
    if (date && date < minDate) minDate = date;
    const docs = p.matchAll(/document_title[^>]*>(.*?)<\/div>\s*<div class="tgme_widget_message_document_extra[^>]*>(.*?)<\/div>/gs);
    for (const d of docs) {
      const name = d[1].replace(/<[^>]+>/g, '').trim();
      if (!/\.webox\.(enc|js)$/i.test(name)) continue;
      const prev = posts.get(name);
      if (!prev || id > prev.post) { posts.set(name, { post: id, date, size: d[2] }); added++; }
    }
    const tm = p.match(/js-message_text[^>]*>([\s\S]*?)<\/div>/);
    if (tm) {
      for (const um of tm[1].matchAll(/https?:\/\/[^\s<>"']+\.webox\.(?:enc|js)/g)) {
        const prev = remoteUrls.get(um[0]);
        if (!prev || id > prev.post) { remoteUrls.set(um[0], { post: id, date }); added++; }
      }
    }
  }
  return { minId, minDate, added };
}

function scrapeChannel() {
  const posts = new Map(); // filename -> {post, date, size}
  const remoteUrls = new Map(); // url -> {post, date}
  // 1) #webox 标签搜索（全历史）
  let before = null;
  for (let page = 0; page < 30; page++) {
    const url = `https://t.me/s/${CHANNEL}?q=webox${before ? `&before=${before}` : ''}`;
    const { minId, added } = parsePage(curl(url), posts, remoteUrls);
    if (!isFinite(minId) || minId >= (before || Infinity)) break;
    if (added === 0 && before !== null) break;
    before = minId;
  }
  // 2) 回扫近期全量历史，补齐未打标签的早期 webox 附件
  const since = process.env.WEBOX_SINCE || '2026-11-20';
  before = null;
  for (let page = 0; page < 60; page++) {
    const url = `https://t.me/s/${CHANNEL}${before ? `?before=${before}` : ''}`;
    const { minId, minDate } = parsePage(curl(url), posts, remoteUrls);
    if (!isFinite(minId) || minId >= (before || Infinity)) break;
    if (minDate < since) break;
    before = minId;
  }
  return { posts, remoteUrls };
}

function decryptEnc(buf) {
  const s = buf.toString('utf8').replace(/^\uFEFF/, '').trim();
  if (!s.startsWith('WBXJS1.')) throw new Error('bad magic');
  const body = Buffer.from(s.slice(7), 'base64url');
  const id = body[0];
  const d = crypto.createDecipheriv('aes-256-gcm', SCRIPT_KEY, body.slice(1, 13));
  d.setAuthTag(body.slice(-16));
  d.setAAD(Buffer.concat([Buffer.from('WBXJS1.'), Buffer.from([id])]));
  return Buffer.concat([d.update(body.slice(13, -16)), d.final()]).toString('utf8');
}
function encryptEnc(text) {
  const nonce = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', SCRIPT_KEY, nonce);
  c.setAAD(Buffer.concat([Buffer.from('WBXJS1.'), Buffer.from([1])]));
  const ct = Buffer.concat([c.update(Buffer.from(text, 'utf8')), c.final()]);
  return 'WBXJS1.' + Buffer.concat([Buffer.from([1]), nonce, ct, c.getAuthTag()]).toString('base64url');
}
// 死线路自动跳过补丁（蒙太奇/粉猪追剧同款模板）：play() 当前线路失败时按同名选集试其他线路
const PATCH_TARGETS = /montage|pinkpig/;
const PATCH_HEAD = [
  "    const { groups } = await show(ctx, req.contentId);\n",
  "    const group = groups.find(value => value.id === req.groupId);\n",
  "    const episode = group?.episodes.find(value => value.id === req.episodeId);\n",
  "    if (!episode) ctx.fail('NOT_FOUND', '选集已变化，请重新打开详情');\n",
].join('');
const PATCH_PLAY = `  async play(ctx, req) {
    const { groups } = await show(ctx, req.contentId);
    const group = groups.find(value => value.id === req.groupId);
    const episode = group?.episodes.find(value => value.id === req.episodeId);
    if (!episode) ctx.fail('NOT_FOUND', '选集已变化，请重新打开详情');
    const order = [group, ...groups.filter(g => g !== group)];
    let lastErr, fallback;
    for (const g of order) {
      const ep = g === group ? episode : (g.episodes.find(e => e.name === episode.name) || g.episodes[group.episodes.indexOf(episode)]);
      if (!ep) continue;
      try { return await resolveLine(ctx, g, ep); }
      catch (e) { ctx.signal.throwIfAborted(); if (e.wbxSkip && !fallback) fallback = e.wbxSkip; lastErr = e; }
    }
    if (fallback) return { sources: [media(ctx, fallback.address, { name: fallback.name })] };
    if (lastErr) throw lastErr;
    ctx.fail('INVALID_RESPONSE', '所有线路都没有返回媒体地址');
  }`;
// 预探媒体地址是否会触发 iOS 16MiB 代理缓冲超限：HLS/DASH 或支持 Range(206) 安全；
// 不支持 Range(回 200) 的大单文件会被原生代理整段缓冲而超限，跳过。
const PATCH_HELPERS = `function skipLine(name, address) { const e = new Error('线路缓冲不可用，尝试其他线路'); e.wbxSkip = { name: name, address: address }; return e; }
async function probePlayable(ctx, address) {
  if (/\\.(m3u8|mpd)(?:$|[?#])/i.test(address)) return true;
  try {
    const r = await ctx.http.get(address, { headers: { 'User-Agent': CONFIG.user_agent, Range: 'bytes=0-1023' }, responseType: 'text', timeoutMs: 8000, maxResponseBytes: 1048576 });
    if (r.status === 206) return true;
    if (r.status === 200 && String(r.data).indexOf('#EXTM3U') === 0) return true;
    return false;
  } catch (e) { ctx.signal.throwIfAborted(); return false; }
}
`;
function lineSkipPatch(text) {
  text = text.replace(/\r\n/g, '\n');
  const start = text.indexOf('  async play(ctx, req) {');
  if (start < 0) return null;
  let i = text.indexOf('{', start), depth = 0, end = -1;
  for (; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}') { depth--; if (depth === 0) { end = i + 1; break; } }
  }
  if (end < 0) return null;
  let body = text.slice(start, end).replace('  async play(ctx, req) {', '');
  body = body.slice(0, body.lastIndexOf('}'));
  if (!body.includes(PATCH_HEAD)) return null;
  body = body.replace(PATCH_HEAD, '');
  const directRet = '      return { sources: [media(ctx, episode.address, { name: group.name })] };';
  const parserRet = '        if (final) return { sources: [media(ctx, final, { name: group.name })] };';
  if (!body.includes(directRet) || !body.includes(parserRet)) return null;
  body = body.replace(directRet, '      if (await probePlayable(ctx, episode.address)) return { sources: [media(ctx, episode.address, { name: group.name })] }; throw skipLine(group.name, episode.address);');
  body = body.replace(parserRet, '        if (final) { if (await probePlayable(ctx, final)) return { sources: [media(ctx, final, { name: group.name })] }; throw skipLine(group.name, final); }');
  const resolveLine = 'async function resolveLine(ctx, group, episode) {' + body + '}\n\n';
  let out = text.slice(0, start) + PATCH_PLAY + text.slice(end);
  const defIdx = out.indexOf('WeBox.define(');
  if (defIdx < 0) return null;
  return out.slice(0, defIdx) + PATCH_HELPERS + resolveLine + out.slice(defIdx);
}

function readMeta(file) {
  let txt;
  if (file.endsWith('.enc')) txt = decryptEnc(fs.readFileSync(file));
  else txt = fs.readFileSync(file, 'utf8');
  // 锚定 WeBox.define 头部，避免误抓线路/分组里的 id/name
  const di = txt.indexOf('WeBox.define');
  const head = di >= 0 ? txt.slice(di, di + 4000) : txt;
  const grab = (re, s) => ((s || head).match(re) || [])[1];
  // 新式结构：顶部 const CONFIG = {"id":...,"name":...,"version":...} + WeBox.define(meta({...}))
  const cfg = (txt.match(/const CONFIG\s*=\s*\{([\s\S]*?)\n\}/) || [])[1] || '';
  const cfgGrab = (k) => grab(new RegExp('"' + k + '"\\s*:\\s*"([^"]+)"'), cfg);
  return {
    id: cfgGrab('id') || grab(/\bid\s*:\s*['"]([^'"]+)['"]/),
    name: cfgGrab('name') || grab(/\bname\s*:\s*['"]([^'"]+)['"]/),
    version: cfgGrab('version') || grab(/\bversion\s*:\s*['"]([\d.]+)['"]/),
    api: grab(/\bapi\s*:\s*['"]([\d.]+)['"]/, txt),
    requires: (grab(/requires\s*:\s*\[([^\]]*)\]/, txt) || '').replace(/['"\s]/g, ''),
  };
}

function cmpVer(a, b) {
  const pa = (a || '0').split('.').map(Number), pb = (b || '0').split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

function findLocal(filename) {
  for (const dir of DL_DIRS) {
    const f = path.join(dir, filename);
    if (fs.existsSync(f)) return f;
  }
  return null;
}

function main() {
  console.log(`抓取频道 t.me/${CHANNEL} #webox …`);
  const { posts, remoteUrls } = scrapeChannel();
  console.log(`频道附件 ${posts.size} 个，正文直链 ${remoteUrls.size} 条`);

  const entries = new Map(); // sourceId -> entry
  const missing = [];
  const noMeta = [];
  for (const [filename, info] of [...posts.entries()].sort((a, b) => a[1].post - b[1].post)) {
    if (ADULT.test(filename)) continue;
    if (IOS_BAD.test(filename)) continue;
    const local = findLocal(filename);
    if (!local) { missing.push({ filename, ...info }); continue; }
    let meta;
    try { meta = readMeta(local); } catch (e) { noMeta.push({ filename, err: e.message }); continue; }
    if (!meta.id) { noMeta.push({ filename, err: '未找到 WeBox.define id' }); continue; }
    if (ADULT.test(meta.id) || ADULT.test(meta.name || '')) continue;
    if (IOS_BAD.test(meta.id) || IOS_BAD.test(meta.name || '')) continue;
    const entry = { filename, local, meta, post: info.post, date: info.date };
    const prev = entries.get(meta.id);
    if (!prev || cmpVer(meta.version, prev.meta.version) > 0 ||
        (cmpVer(meta.version, prev.meta.version) === 0 && info.post > prev.post)) {
      entries.set(meta.id, entry);
    }
  }

  // 本地修正版优先（如 大师兄-修正.webox.js，修复 identifyRow 探测 bug）
  for (const dir of DL_DIRS) {
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir).filter((x) => x.includes('修正') && x.endsWith('.webox.js'))) {
      try {
        const meta = readMeta(path.join(dir, f));
        if (meta.id && entries.has(meta.id)) {
          entries.set(meta.id, { filename: f, local: path.join(dir, f), meta, post: Infinity, date: '本地修正版' });
        }
      } catch { /* 忽略无法解析的修正版 */ }
    }
  }

  const light = (r) => !r || r.split(',').every((c) => ['html', 'crypto', ''].includes(c));
  const sources = [];
  const report = [];
  const usedSlugs = new Set();
  for (const [id, e] of entries) {
    let slug = id.replace(/^dev\.webox\.(native\.)?/, '').replace(/[^A-Za-z0-9._-]/g, '_') || 'source';
    while (usedSlugs.has(slug)) slug += '_';
    usedSlugs.add(slug);
    const ext = e.filename.endsWith('.enc') ? '.webox.enc' : '.webox.js';
    const target = `sources/${slug}${ext}`;
    sources.push({ name: e.meta.name || e.filename.replace(/\.webox\.(enc|js)$/, ''), type: 'js', url: `${RAW_BASE}/${target}` });
    report.push({ ...e, slug, target, light: light(e.meta.requires) });
    if (!DRY) {
      fs.mkdirSync(path.join(REPO_DIR, 'sources'), { recursive: true });
      const dest = path.join(REPO_DIR, target);
      let patched = false;
      if (PATCH_TARGETS.test(slug) && target.endsWith('.enc')) {
        const p = lineSkipPatch(decryptEnc(fs.readFileSync(e.local)));
        if (p) { fs.writeFileSync(dest, encryptEnc(p)); patched = true; }
      }
      if (!patched) fs.copyFileSync(e.local, dest);
    }
  }
  for (const [url, info] of remoteUrls) {
    if (ADULT.test(url)) continue;
    if (IOS_BAD.test(url)) continue;
    sources.push({ name: url.split('/').pop().replace(/\.webox\.(enc|js)$/, ''), type: 'js', url });
    report.push({ filename: url, meta: { name: '(正文直链)', requires: '' }, light: true, target: url, date: info.date });
  }

  const lightSources = sources.filter((s) => {
    const r = report.find((x) => `${RAW_BASE}/${x.target}` === s.url || x.target === s.url);
    return r ? r.light : true;
  });
  const index = { name: 'Cuttlefish WeBox 聚合（iOS 轻源）', version: 1, author: `auto from t.me/${CHANNEL}`, sources: lightSources };
  const indexAll = { name: 'Cuttlefish WeBox 聚合（全量）', version: 1, author: `auto from t.me/${CHANNEL}`, sources };
  if (!DRY) {
    fs.writeFileSync(path.join(REPO_DIR, 'index.json'), JSON.stringify(index, null, 2) + '\n');
    fs.writeFileSync(path.join(REPO_DIR, 'index-all.json'), JSON.stringify(indexAll, null, 2) + '\n');
  }

  console.log('\n== 已聚合 ==');
  for (const r of report.sort((a, b) => (a.light === b.light ? 0 : a.light ? -1 : 1))) {
    console.log(`${r.light ? '轻' : '重'}  ${(r.meta.name || r.filename).padEnd(14)} api=${r.meta.api || '?'} [${r.meta.requires || '无'}]  ${r.target}`);
  }
  if (missing.length) {
    console.log('\n== 频道有但本地未下载（去 AyuGram 下载后重跑）==');
    for (const m of missing) console.log(`https://t.me/${CHANNEL}/${m.post}  ${m.filename}  (${m.size})`);
  }
  if (noMeta.length) {
    console.log('\n== 解析失败 ==');
    for (const m of noMeta) console.log(`${m.filename}: ${m.err}`);
  }
  console.log(`\niOS 轻源订阅: ${RAW_BASE}/index.json  (${lightSources.length} 个)`);
  console.log(`全量订阅:     ${RAW_BASE}/index-all.json  (${sources.length} 个)`);
  if (DRY) { console.log('(dry-run，未写文件)'); return; }

  const git = (...a) => execFileSync('git', a, { cwd: REPO_DIR, stdio: 'inherit' });
  if (!fs.existsSync(path.join(REPO_DIR, '.git'))) {
    git('init', '-b', BRANCH);
    git('remote', 'add', 'origin', `git@github.com:${GH_USER}/${REPO}.git`);
  }
  git('add', 'index.json', 'index-all.json', 'sources', 'fetch_webox.js', 'download_webox.py', 'update_webox.sh', 'README.md');
  const status = execFileSync('git', ['status', '--porcelain'], { cwd: REPO_DIR }).toString().trim();
  if (!status) { console.log('无变更，跳过提交'); return; }
  git('commit', '-m', `update: ${sources.length} sources from t.me/${CHANNEL} (${new Date().toISOString().slice(0, 10)})`);
  if (!NO_PUSH) git('push', '-u', 'origin', BRANCH);
}

main();