/* 大师兄影视 · WeBox 原生源 1.0.3
 * 协议来源：用户提供的原版 4.1.2 APK；只调用普通读取接口。
 * 按用户授权内置原客户端响应解包参数；不修改会员状态、不执行解析页脚本。
 * 默认 APK 路径是已通过接口验证的格式样例，并非 WeBox 的真实安装路径。
 * API 1.2 / requires crypto；单文件导入，不需要 Node/npm。
 */
(function () {
  'use strict';
  const ROOTS = ['http://app2.dsx.ac', 'http://app.arkplansuk.com', 'http://app.zgwanyuan.com'];
  const PROFILE = { version: '4.1.2', build: '4012', time: '1793979269225', package: 'com.suishenji.cdscc.zaad' };
  const PATH = '/ndsx.php/v7/logs', MARKER = 'eGRkYXBwc2VjcmV0a2V5';
  // APK response-unwrapping key, embedded at the user's explicit request.
  const PARSER_RSA = {
    "n": "ef689ac8becacedf9811f7c357740dfbd1010963d302c1d412375ec6fd5928aee2511cd4c7be5ee6e7cd3c5a40f0816e7b995117ab46b3bdf359fd1a1b109037169ad5be5f59a90a594e5adf1b6e75b028fb07a9e9911719dc0d613f7749c0f72ad99fa9cb572fc9ec327771526522cf5b34b02ba84891f0a56b01fd4f3522d7",
    "e": "10001",
    "p": "fbc7ab9d75533e39971e41b554990a57149ea3d115298d9d17630138a40f315339b7a69c6254dde2ffed520f5ad8c48fd2ef18ffd6c97ea0ca8d7329cf0146d5",
    "q": "f36bda059d298c1cf92fae597fcccc5ccb715e3935b485cb4185d20c6c19a3249ca195f4e604ebf1c26f08f75174e72764499d722ee2e10232f16e3aacd9f0fb",
    "dp": "7f28e1d0bd6f944eabb6d942c67e208dc85932ad273dfc4aa984141ad228e6257d51f670a6ecebbf78b81828af1e296fe5fd61a7dc87994f85dd189bb5f3941d",
    "dq": "6d86a9a2bd0464b6e4a83f9aa596509db02c6268fb712e8236093069c67a029e069bee0d333223b7b3f4a1e42612a3af65c079c756b15eecce5f3369d33c7ce1",
    "qi": "88911352f605c0254a3464d8333520eefdd06e5a985c1f88873714dfbb0764e9fa6b8e95e5e24369d6af22fb849a8c491d64f26e2fb566437b2de514838ca50b"
};
  let parserRsaParts = null;
  const PAGE_SIZE = 21, MAX_ROWS = 1000, PLAY_DETAIL_AGE = 30000;
  const CACHE = new Map();
  let stateKey = '', stateGeneration = null, goodRoot = '';
  const own = (v, k) => Object.prototype.hasOwnProperty.call(v, k);
  const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const now = () => typeof performance !== 'undefined' ? performance.now() : Date.now();
  function cancel(ctx) { ctx.signal.throwIfAborted(); }
  function clean(v, limit) {
    return String(v == null ? '' : v).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '').replace(/<br\s*\/?>|<\/p\s*>/gi, '\n')
      .replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ').replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[ \t]+/g, ' ')
      .replace(/ *\n */g, '\n').trim().slice(0, limit || 1024);
  }
  function fail(ctx, code, message, detail) { return ctx.fail(code, message, detail); }
  function id(ctx, value) {
    const s = String(value == null ? '' : value);
    if (!/^[1-9]\d{0,9}$/.test(s)) fail(ctx, 'NOT_FOUND', '影片标识无效，请重新打开目录');
    return s;
  }
  function configured(ctx) {
    const s = ctx.settings || {}, raw = String(s.apiBase || ROOTS[0]).trim();
    let base;
    try {
      if (!/^https?:\/\//i.test(raw) || /[?#]/.test(raw)) throw new Error('base');
      base = ctx.url.resolve(raw, raw).replace(/\/+$/, '').replace(/\/ndsx\.php\/v7(?:\/logs)?$/, '');
      if (base !== ctx.url.origin(base)) throw new Error('path');
    } catch (_) { fail(ctx, 'CONFIG_REQUIRED', '服务地址请填写 HTTP(S) 域名，不附查询参数', { fields: ['apiBase'] }); }
    const sign = String(s.signMd5 || '').trim().toLowerCase(), apkPath = String(s.apkPath || '').trim();
    const length = Number(s.apkLength), token = String(s.token || '');
    if (!/^[a-f0-9]{32}$/.test(sign)) fail(ctx, 'CONFIG_REQUIRED', '签名块 MD5 必须是 32 位十六进制', { fields: ['signMd5'] });
    if (!apkPath.startsWith('/') || !/\.apk$/i.test(apkPath) || /[\r\n]/.test(apkPath))
      fail(ctx, 'CONFIG_REQUIRED', '请填写 Android APK 安装路径或明确的路径格式样例', { fields: ['apkPath'] });
    if (!Number.isInteger(length) || length < 1 || length > 2147483647)
      fail(ctx, 'CONFIG_REQUIRED', 'APK 长度必须是正整数字节数', { fields: ['apkLength'] });
    const result = { base, sign, apkPath, length, token, mirrors: s.mirrors !== false, parsers: s.parsers !== false,
      timeout: Math.max(4000, Math.min(30000, Math.round(Number(s.timeout || 12) * 1000))) };
    const key = JSON.stringify([base, sign, apkPath, length, token, result.mirrors, result.parsers]);
    const generation = ctx.cache.generation;
    if (stateKey !== key || stateGeneration !== generation) {
      CACHE.clear(); goodRoot = ''; stateKey = key; stateGeneration = generation;
    }
    result.cacheKey = key; result.generation = generation;
    return result;
  }
  function cacheGet(ctx, key, fresh, maxAge) {
    if (fresh) return null;
    const item = CACHE.get(key);
    if (!item) return null;
    const age = Date.now() - item.at;
    if (item.generation !== ctx.cache.generation || age < 0 || age >= item.ttl || (maxAge != null && age >= maxAge)) {
      CACHE.delete(key); return null;
    }
    return item.value;
  }
  function cachePut(ctx, key, value, seconds, owner) {
    if (owner && (owner.cacheKey !== stateKey || owner.generation !== stateGeneration || owner.generation !== ctx.cache.generation)) return;
    const n = Number(ctx.cache.seconds(seconds));
    if (!(n > 0)) return;
    CACHE.delete(key);
    CACHE.set(key, { value, generation: ctx.cache.generation, at: Date.now(), ttl: n * 1000 });
    while (CACHE.size > 24) CACHE.delete(CACHE.keys().next().value);
  }
  function byteHex(bytes) {
    let out = '';
    for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, '0');
    return out;
  }
  function fromHex(hex) {
    if (!/^(?:[a-f0-9]{2})*$/i.test(hex)) throw new Error('Invalid binary encoding');
    const out = new Uint8Array(hex.length / 2);
    for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    return out;
  }
  function b64Bytes(bytes) {
    let text = '';
    for (let i = 0; i < bytes.length; i++) text += String.fromCharCode(bytes[i]);
    return btoa(text);
  }
  function bytesB64(text) {
    if (typeof text !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(text) || text.length % 4 === 1)
      throw new Error('Invalid Base64 encoding');
    const raw = atob(text + '='.repeat((4 - text.length % 4) % 4)), bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return bytes;
  }
  function parserBudget(ctx, cfg) {
    cancel(ctx);
    if (cfg.deadline != null && now() >= cfg.deadline) fail(ctx, 'TIMEOUT', '播放解析已超过总时间预算');
  }
  function rsaInt(bytes) {
    let value = 0n;
    for (const byte of bytes) value = (value << 8n) | BigInt(byte);
    return value;
  }
  function rsaPower(ctx, value, exponent, modulus, cfg) {
    let result = 1n, count = 0; value %= modulus;
    while (exponent > 0n) {
      if ((count++ & 63) === 0) parserBudget(ctx, cfg);
      if (exponent & 1n) result = result * value % modulus;
      exponent >>= 1n; value = value * value % modulus;
    }
    return result;
  }
  function rsaInverse(ctx, value, modulus, cfg) {
    let a = modulus, b = value, x = 0n, y = 1n, count = 0;
    while (b) {
      if ((count++ & 63) === 0) parserBudget(ctx, cfg);
      const quotient = a / b, next = a - quotient * b, coefficient = x - quotient * y;
      a = b; b = next; x = y; y = coefficient;
    }
    if (a !== 1n) throw new Error('Invalid parser blinding factor');
    return (x % modulus + modulus) % modulus;
  }
  function decodeParser(ctx, input, cfg) {
    const text = String(input || '').trim();
    try { return JSON.parse(text); } catch (_) {}
    if (!text || text.length > 5500 || !/^[A-Za-z0-9+/]+={0,2}$/.test(text)) return null;
    const bytes = bytesB64(text);
    if (!bytes.length || bytes.length % 128 || bytes.length > 128 * 32) return null;
    if (!parserRsaParts) {
      parserRsaParts = {};
      for (const k of Object.keys(PARSER_RSA)) parserRsaParts[k] = BigInt('0x' + PARSER_RSA[k]);
    }
    const key = parserRsaParts, chunks = [];
    for (let at = 0; at < bytes.length; at += 128) {
      parserBudget(ctx, cfg);
      const cipher = rsaInt(bytes.subarray(at, at + 128));
      if (cipher >= key.n) throw new Error('Invalid parser ciphertext');
      // Blinded CRT preserves raw bytes; the host's per-block UTF-8 decoding would
      // corrupt characters split at the 117-byte boundary (observed in real responses).
      const random = new Uint8Array(128); crypto.getRandomValues(random);
      const factor = rsaInt(random) % (key.n - 1n) + 1n;
      const blinded = cipher * rsaPower(ctx, factor, key.e, key.n, cfg) % key.n;
      const first = rsaPower(ctx, blinded % key.p, key.dp, key.p, cfg);
      const second = rsaPower(ctx, blinded % key.q, key.dq, key.q, cfg);
      const difference = ((first - second) % key.p + key.p) % key.p;
      let plain = (second + difference * key.qi % key.p * key.q) * rsaInverse(ctx, factor, key.n, cfg) % key.n;
      if (rsaPower(ctx, plain, key.e, key.n, cfg) !== cipher) throw new Error('Invalid parser RSA result');
      const block = new Uint8Array(128);
      for (let i = 127; i >= 0; i--) { block[i] = Number(plain & 255n); plain >>= 8n; }
      if (block[0] !== 0 || block[1] !== 2) throw new Error('Invalid parser padding');
      let delimiter = 2; while (delimiter < block.length && block[delimiter]) delimiter++;
      if (delimiter < 10 || delimiter >= 127) throw new Error('Invalid parser padding');
      const chunk = block.subarray(delimiter + 1); chunks.push(chunk);
    }
    let escaped = '';
    for (const chunk of chunks) for (const byte of chunk) escaped += '%' + byte.toString(16).padStart(2, '0');
    parserBudget(ctx, cfg);
    return JSON.parse(decodeURIComponent(escaped));
  }
  function keyHex(ctx) { return ctx.crypto.md5(PROFILE.time + '^~!@#[-' + PROFILE.package); }
  function pack(ctx, method, params, cfg) {
    cancel(ctx);
    const data = Object.assign({}, params || {}, { token: cfg.token });
    const text = JSON.stringify({ method, data, csrf: Date.now() });
    const iv = new Uint8Array(16); crypto.getRandomValues(iv);
    const ivHex = byteHex(iv);
    const cipher = ctx.crypto.aesEncrypt(text, keyHex(ctx), ivHex, { mode: 'CBC', padding: 'Pkcs7',
      keyEncoding: 'hex', ivEncoding: 'hex', inputEncoding: 'utf8', outputEncoding: 'hex' });
    return b64Bytes(fromHex(ivHex + cipher)).replace(/=+$/, '');
  }
  function unpack(ctx, text) {
    if (typeof text !== 'string' || text.length > 8 * 1024 * 1024) throw new Error('Invalid API body');
    const s = text.trim();
    if (!s) throw new Error('Empty API body');
    if (s[0] === '{' || s[0] === '[') return JSON.parse(s);
    let bytes;
    const pos = s.indexOf(MARKER);
    if (pos >= 0) {
      if (s.indexOf(MARKER, pos + MARKER.length) >= 0) throw new Error('Repeated envelope marker');
      const prefix = s.slice(0, pos), tail = s.slice(pos + MARKER.length);
      const countText = ctx.crypto.base64Decode(b64Bytes(bytesB64(tail)));
      if (!/^\d{1,8}$/.test(countText)) throw new Error('Invalid envelope length');
      const count = Number(countText);
      if (count < 1 || count > prefix.length) throw new Error('Invalid envelope boundary');
      const left = ctx.crypto.base64Decode(b64Bytes(bytesB64(prefix.slice(0, count))));
      if (!/^(?:0x\d{1,3})+$/.test(left)) throw new Error('Invalid decimal byte envelope');
      const values = []; const numbers = /0x(\d+?)(?=0x|$)/g; let match;
      while ((match = numbers.exec(left)) !== null) values.push(Number(match[1]));
      values.reverse();
      if (values.length > 2 * 1024 * 1024 || values.some(v => v > 266)) throw new Error('Invalid byte range');
      const right = bytesB64(prefix.slice(count)); bytes = new Uint8Array(values.length + right.length);
      for (let i = 0; i < values.length; i++) {
        if ((i & 4095) === 0) cancel(ctx);
        const delta = i % 2 === 0 ? 11 : i % 3 === 0 ? 4 : i % 5 === 0 ? 2 : 3;
        bytes[i] = (values[i] - delta) & 255;
      }
      bytes.set(right, values.length);
    } else bytes = bytesB64(s);
    if (bytes.length < 32 || bytes.length % 16 !== 0) throw new Error('Invalid AES packet');
    const plain = ctx.crypto.aesDecrypt(byteHex(bytes.slice(16)), keyHex(ctx), byteHex(bytes.slice(0, 16)),
      { mode: 'CBC', padding: 'Pkcs7', keyEncoding: 'hex', ivEncoding: 'hex', inputEncoding: 'hex', outputEncoding: 'utf8' });
    cancel(ctx); return JSON.parse(plain);
  }
  async function rpc(ctx, method, params, cfg) {
    cfg = cfg || configured(ctx); cancel(ctx);
    const pool = [cfg.base];
    // A custom service receives the token only itself, never the built-in mirrors.
    if (cfg.mirrors && ROOTS.includes(cfg.base)) {
      if (goodRoot && ROOTS.includes(goodRoot) && goodRoot !== cfg.base) pool.unshift(goodRoot);
      for (const root of ROOTS) if (!pool.includes(root)) pool.push(root);
    }
    const start = now(); let lastStatus = 0;
    for (let attempt = 0; attempt < Math.min(2, pool.length); attempt++) {
      cancel(ctx);
      const remaining = Math.min(22000 - (now() - start), cfg.deadline == null ? Infinity : cfg.deadline - now());
      if (remaining < 1000) break;
      let r;
      try {
        r = await ctx.http.post(pool[attempt] + PATH, { text: pack(ctx, method, params, cfg), responseType: 'text',
          timeoutMs: Math.floor(Math.min(cfg.timeout, remaining)), headers: { 'Content-Type': 'text/plain',
            'User-Agent': 'Dart/3.13 (dart:io)', version: PROFILE.version, 'version-number': PROFILE.build,
            'build-time': PROFILE.time, 'pk-id': PROFILE.package, platform: 'android', 'platform-version': '16' } });
      } catch (e) { cancel(ctx); if (/WBX_ERROR:/.test(String(e && e.message)) && !/NETWORK|TIMEOUT/.test(String(e.message))) throw e; continue; }
      cancel(ctx); lastStatus = r.status;
      if (r.status === 401 || r.status === 403) fail(ctx, 'AUTH_REQUIRED', '服务端拒绝当前访问，请确认正常访问权限');
      if (r.status === 429) fail(ctx, 'RATE_LIMITED', '服务请求过于频繁，请稍后重试');
      if (r.status < 200 || r.status >= 300) continue;
      let body;
      try { body = unpack(ctx, r.data); } catch (e) { cancel(ctx); fail(ctx, 'INVALID_RESPONSE', '服务响应解包失败，可能是协议版本变化'); }
      if (!isObject(body) || !own(body, 'code')) fail(ctx, 'INVALID_RESPONSE', '服务响应缺少业务状态');
      const code = Number(body.code);
      if (code === 666) fail(ctx, 'CONFIG_REQUIRED', '详情校验未通过，请核对原版协议参数；不能据此判断 APK 被修改',
        { fields: ['signMd5', 'apkPath', 'apkLength'] });
      if (code === 401 || code === 403) fail(ctx, 'AUTH_REQUIRED', '源站要求有效会话或权限，脚本不会修改会员状态');
      if (code !== 1) fail(ctx, 'INVALID_RESPONSE', code === 999 ? '接口验证失败，请检查设备时间和脚本版本' : '源站未接受当前请求参数，请刷新后重试');
      if (!own(body, 'data')) fail(ctx, 'INVALID_RESPONSE', '服务响应缺少 data');
      goodRoot = pool[attempt]; return body.data;
    }
    cancel(ctx); fail(ctx, 'NETWORK', lastStatus ? '服务暂时不可达，请稍后重试' : '服务连接失败，请检查网络或服务地址');
  }
  async function catalog(ctx, type, refresh) {
    const cfg = configured(ctx), key = cfg.cacheKey + '\n' + type;
    const saved = cacheGet(ctx, key, refresh); if (saved) return saved;
    const result = await rpc(ctx, type === 'nav' ? 'nav' : 'index_recommend', {}, cfg);
    if (type === 'nav' ? !Array.isArray(result) : !isObject(result) || !Array.isArray(result.videos))
      fail(ctx, 'INVALID_RESPONSE', '分类或推荐目录格式已变化');
    cancel(ctx); cachePut(ctx, key, result, type === 'nav' ? 3600 : 120, cfg); return result;
  }
  function options(text) {
    const seen = new Set(), result = [];
    for (const value of String(text || '').split(',')) { const v = value.trim(); if (v && !seen.has(v)) { seen.add(v); result.push({ label: clean(v, 80), value: v }); } }
    return result.slice(0, 499);
  }
  async function filters(ctx, req) {
    const nav = await catalog(ctx, 'nav', !!(req && req.refresh)), home = await catalog(ctx, 'home', !!(req && req.refresh));
    const categories = [{ label: '全部推荐', value: 'home', home: false }], seen = new Set(['home']);
    for (const block of home.videos) {
      const n = String(block.id == null ? '' : block.id), title = clean(block.name, 80);
      if (!/^[1-9]\d{0,9}$/.test(n) || !title || seen.has('rec:' + n)) continue;
      seen.add('rec:' + n); categories.push({ label: title, value: 'rec:' + n });
    }
    for (const n of nav) {
      const v = String(n.type_id == null ? '' : n.type_id), title = clean(n.type_name, 80);
      if (/^[1-9]\d{0,9}$/.test(v) && title && !seen.has('cat:' + v)) {
        seen.add('cat:' + v); categories.push({ label: title, value: 'cat:' + v, home: false });
      }
    }
    if (categories.length === 1) fail(ctx, 'INVALID_RESPONSE', '服务没有有效分类');
    const usedFields = new Set();
    const fs = [{ key: 'category', label: '栏目', type: 'select', default: 'home', options: categories }];
    const dims = [['genre', 'class', '题材'], ['area', 'area', '地区'], ['language', 'lang', '语言'], ['year', 'year', '年份']];
    for (const n of nav) {
      const v = String(n.type_id || ''); if (!seen.has('cat:' + v) || usedFields.has(v)) continue; usedFields.add(v);
      for (const dim of dims) {
        const values = options(isObject(n.type_extend) ? n.type_extend[dim[1]] : ''); if (!values.length) continue;
        fs.push({ key: dim[0] + '_' + v, label: dim[2], type: 'select', default: '',
          options: [{ label: '全部', value: '' }].concat(values), showWhen: { key: 'category', equals: 'cat:' + v } });
      }
    }
    const cats = categories.filter(x => x.value.startsWith('cat:')).map(x => x.value);
    if (cats.length) fs.push({ key: 'sort', label: '排序', type: 'select', default: '',
      options: [{ label: '服务默认', value: '' }, { label: '最新', value: 'time' }, { label: '热度', value: 'hits' }, { label: '评分', value: 'score' }],
      showWhen: { key: 'category', oneOf: cats } });
    if (fs.length > 64) fail(ctx, 'INVALID_RESPONSE', '源站筛选项过多，需要更新脚本');
    return fs;
  }
  function remote(ctx, value, base) {
    const s = String(value == null ? '' : value).trim();
    if (!s || /^(?:javascript|data|file|content|webox):/i.test(s) || /[\r\n]/.test(s)) return '';
    try { const u = ctx.url.resolve(s, base); return /^https?:\/\//i.test(u) ? u : ''; } catch (_) { return ''; }
  }
  function kind(info) {
    const type = Number(info.type_id_1 || info.type_id);
    return type === 1 ? 'movie' : [2, 3, 4, 62, 63, 64].includes(type) ? 'series' : 'unknown';
  }
  function cards(ctx, rows) {
    if (!Array.isArray(rows) || rows.length > MAX_ROWS) fail(ctx, 'INVALID_RESPONSE', '影片列表格式无效');
    const seen = new Set(), out = [];
    for (const v of rows) {
      cancel(ctx); if (!isObject(v)) continue;
      const n = String(v.vod_id == null ? '' : v.vod_id), title = clean(v.vod_name, 240);
      if (!/^[1-9]\d{0,9}$/.test(n) || !title || seen.has(n)) continue;
      const item = { id: n, title, kind: kind(v) }, poster = remote(ctx, v.vod_pic, ROOTS[0]);
      if (poster) item.poster = poster;
      const sub = clean(v.vod_remarks || v.vod_year, 1024); if (sub) item.subtitle = sub;
      const score = Number(v.vod_douban_score || v.vod_score);
      if (score > 0 && score <= 10) item.rating = { value: score, scale: 10, label: Number(v.vod_douban_score) > 0 ? '豆瓣' : '评分' };
      seen.add(n); out.push(item);
    }
    return out;
  }
  function limit(req) { return Math.max(1, Math.min(1000, Math.floor(Number(req.limit) || 30))); }
  function cursor(ctx, req, scope) {
    if (req.cursor == null) return { p: 1, o: 0, ps: '' };
    let c;
    try { c = JSON.parse(req.cursor); } catch (_) { fail(ctx, 'INVALID_RESPONSE', '分页状态无效，请刷新目录'); }
    if (!isObject(c) || c.v !== 1 || c.s !== scope || !Number.isInteger(c.p) || c.p < 1 || c.p > 100000 ||
      !Number.isInteger(c.o) || c.o < 0 || c.o >= MAX_ROWS || typeof c.ps !== 'string' || !/^(?:[a-f0-9]{32})?$/.test(c.ps))
      fail(ctx, 'INVALID_RESPONSE', '分页状态与当前筛选不符，请刷新目录');
    return c;
  }
  function next(scope, p, o, ps) { return JSON.stringify({ v: 1, s: scope, p, o, ps }); }
  function scopeKey(ctx, cfg, route, params) { return ctx.crypto.md5(JSON.stringify([cfg.base, cfg.sign, cfg.apkPath, cfg.length, route, params])); }
  async function apiPage(ctx, req, method, params) {
    const cfg = configured(ctx), scope = scopeKey(ctx, cfg, method, params), c = cursor(ctx, req, scope);
    const key = cfg.cacheKey + '\npage\n' + scope + '\n' + c.p;
    let data = cacheGet(ctx, key, !!req.refresh);
    if (!data) { data = await rpc(ctx, method, Object.assign({}, params, { pg: c.p }), cfg); cachePut(ctx, key, data, 120, cfg); }
    const rows = cards(ctx, data);
    if (data.length && !rows.length) fail(ctx, 'INVALID_RESPONSE', '影片列表没有有效标识或标题');
    const signature = ctx.crypto.md5(rows.map(x => x.id).join(','));
    if (rows.length && c.ps === signature) fail(ctx, 'INVALID_RESPONSE', '源站重复返回上一页，请刷新后重试');
    if (c.o > rows.length) fail(ctx, 'INVALID_RESPONSE', '本页内容已变化，请刷新目录');
    const end = Math.min(rows.length, c.o + limit(req));
    return { items: rows.slice(c.o, end), nextCursor: end < rows.length ? next(scope, c.p, end, c.ps)
      : data.length >= PAGE_SIZE ? next(scope, c.p + 1, 0, signature) : null };
  }
  async function list(ctx, req) {
    const cfg = configured(ctx), f = req.filters || {}, category = String(f.category || 'home');
    const homeCategory = req.surface === 'home' && /^cat:[1-9]\d{0,9}$/.test(category);
    if (category === 'home' || category.startsWith('rec:') || homeCategory) {
      const home = await catalog(ctx, 'home', !!req.refresh);
      if (category.startsWith('rec:') && req.surface !== 'home') {
        const recId = id(ctx, category.slice(4));
        if (!home.videos.some(x => String(x.id) === recId)) fail(ctx, 'NOT_FOUND', '推荐栏目已变化，请刷新分类');
        return apiPage(ctx, req, 'index_recommend_video_list', { recommend_id: Number(recId) });
      }
      const blocks = category === 'home' || homeCategory ? home.videos : home.videos.filter(x => 'rec:' + x.id === category);
      if (!blocks.length) fail(ctx, 'NOT_FOUND', '推荐栏目已变化，请刷新分类');
      const raw = [];
      for (const b of blocks) { if (!Array.isArray(b.vlist)) fail(ctx, 'INVALID_RESPONSE', '推荐列表结构已变化'); raw.push.apply(raw, b.vlist); }
      const visible = homeCategory ? raw.filter(v => isObject(v) && Number(v.type_id_1 || v.type_id) === Number(category.slice(4))) : raw;
      const rows = cards(ctx, visible), scope = scopeKey(ctx, cfg, 'home', [category, req.surface || 'browse']);
      const c = cursor(ctx, req, scope); if (c.p !== 1 || c.o > rows.length) fail(ctx, 'INVALID_RESPONSE', '推荐分页已变化，请刷新');
      const end = Math.min(rows.length, c.o + limit(req));
      return { items: rows.slice(c.o, end), nextCursor: end < rows.length ? next(scope, 1, end, '') : null };
    }
    if (!/^cat:[1-9]\d{0,9}$/.test(category)) fail(ctx, 'INVALID_RESPONSE', '栏目标识无效，请刷新分类');
    const type = category.slice(4), nav = await catalog(ctx, 'nav', !!req.refresh), row = nav.find(x => String(x.type_id) === type);
    if (!row) fail(ctx, 'NOT_FOUND', '分类已变化，请刷新分类');
    const dims = isObject(row.type_extend) ? row.type_extend : {};
    function choice(key, dimension) {
      const v = String(f[key + '_' + type] || '');
      return options(dims[dimension]).some(x => x.value === v) ? v : '';
    }
    const sort = ['', 'time', 'hits', 'score'].includes(String(f.sort || '')) ? String(f.sort || '') : '';
    return apiPage(ctx, req, 'video_list', { tid: Number(type), 'class': choice('genre', 'class'),
      area: choice('area', 'area'), lang: choice('language', 'lang'), year: choice('year', 'year'), order: sort });
  }
  async function search(ctx, req) {
    const query = String(req.query || '').trim(); if (!query) return { items: [], nextCursor: null };
    if (query.length > 200) fail(ctx, 'INVALID_RESPONSE', '搜索词过长');
    return apiPage(ctx, req, 'search', { text: query });
  }
  async function getDetail(ctx, value, fresh, playback, config) {
    const n = id(ctx, value), cfg = config || configured(ctx), key = cfg.cacheKey + '\ndetail\n' + n;
    const saved = cacheGet(ctx, key, fresh, playback ? PLAY_DETAIL_AGE : null); if (saved) return saved;
    const d = await rpc(ctx, 'video_detail', { id: Number(n), sign_md5: cfg.sign, apk_path: cfg.apkPath, apk_length: cfg.length }, cfg);
    if (!isObject(d) || !isObject(d.vod_info) || String(d.vod_info.vod_id) !== n || !Array.isArray(d.vod_info.vod_url_with_player))
      fail(ctx, 'INVALID_RESPONSE', '详情不属于当前影片或播放源结构已变化');
    cancel(ctx); cachePut(ctx, key, d, 60, cfg); return d;
  }
  function groupRows(ctx, info, warnings) {
    const result = [], seenSources = new Set(), movie = kind(info) === 'movie';
    for (const source of info.vod_url_with_player) {
      cancel(ctx); if (!isObject(source)) continue;
      const code = clean(source.code, 120), name = clean(source.name, 160);
      if (!code || !name || typeof source.url !== 'string') continue;
      if (seenSources.has(code)) fail(ctx, 'INVALID_RESPONSE', '播放源 code 重复，无法建立稳定身份');
      seenSources.add(code);
      const entries = [], labels = new Map(), conflicts = new Set();
      for (const part of source.url.split('#')) {
        if (!part.trim()) continue;
        const at = part.indexOf('$'); if (at < 1) continue;
        const label = clean(part.slice(0, at), 240), origin = part.slice(at + 1).trim(); if (!label || !origin) continue;
        if (labels.has(label)) {
          if (labels.get(label) === origin) continue;
          conflicts.add(label); continue;
        }
        labels.set(label, origin); entries.push({ id: 'e:' + ctx.crypto.md5(label), name: label, origin });
      }
      // No upstream episode ID distinguishes conflicting labels. Isolate only those labels;
      // never choose the first URL, use an array index, or key identity by a signed URL.
      if (conflicts.size) {
        for (let i = entries.length - 1; i >= 0; i--) if (conflicts.has(entries[i].name)) entries.splice(i, 1);
        if (warnings) warnings.push(name + '：' + Array.from(conflicts).slice(0, 6).join('、')
          + (conflicts.size > 6 ? '等 ' + conflicts.size + ' 个集号' : '')
          + '存在同名不同地址，已隐藏这些有歧义的选集；请使用其他线路。');
      }
      if (entries.length > MAX_ROWS) fail(ctx, 'INVALID_RESPONSE', '单源选集过多');
      const gid = 'g:' + ctx.crypto.md5(code);
      if (movie) for (const e of entries) result.push({ id: gid + ':' + e.id.slice(2), name: entries.length > 1 ? name + ' · ' + e.name : name,
        source, entries: [e] });
      else if (entries.length) result.push({ id: gid, name, source, entries });
    }
    // Ordering is presentation only: IDs still depend on source code and episode name.
    // Never promote a directly playable trailer ahead of full-length entries.
    function priority(g) {
      const preview = g.entries.every(e => /预告|片花|花絮|\btrailer\b|\bpreview\b/i.test(e.name));
      const direct = g.entries.every(e => /^https?:\/\//i.test(e.origin) && !!mime(e.origin));
      const name = clean(g.source.name, 160), numbered = /^独家\s*(\d{1,6})(?!\d)/.exec(name);
      const exclusive = /^独家/.test(name);
      return [preview ? 1 : 0, numbered ? 0 : exclusive ? 1 : 2, numbered ? Number(numbered[1]) : 0, direct ? 0 : 1];
    }
    return result.sort((a, b) => {
      const left = priority(a), right = priority(b);
      for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) return left[i] - right[i];
      return 0;
    });
  }
  async function detail(ctx, req) {
    // The host owns detail caching; every actual detail invocation observes refresh.
    const n = id(ctx, req.id), d = await getDetail(ctx, n, true, false), info = d.vod_info;
    const title = clean(info.vod_name, 240); if (!title) fail(ctx, 'INVALID_RESPONSE', '详情缺少真实片名');
    const warnings = [];
    const groups = groupRows(ctx, info, warnings).map(g => ({ id: g.id, name: g.name,
      episodes: g.entries.map(e => ({ id: e.id, name: e.name })) }));
    const result = { id: n, title, kind: kind(info), groups }, poster = remote(ctx, info.vod_pic, ROOTS[0]);
    if (poster) result.poster = poster;
    const about = [['年份', info.vod_year], ['地区', info.vod_area], ['语言', info.vod_lang], ['类型', info.vod_class],
      ['导演', info.vod_director], ['主演', info.vod_actor], ['时长', info.vod_duration], ['状态', info.vod_remarks]]
      .filter(x => clean(x[1])).map(x => x[0] + '：' + clean(x[1], 1024));
    const synopsis = clean(info.vod_content || info.vod_blurb, 60000);
    if (warnings.length) about.push('\n选集数据提示：\n' + warnings.join('\n'));
    if (synopsis) about.push('\n' + synopsis);
    if (about.length) result.summary = about.join('\n').slice(0, 65536);
    return result;
  }
  function mediaUrl(ctx, value, base) {
    const u = remote(ctx, value, base); if (!u) return '';
    let origin;
    try { origin = ctx.url.origin(u).toLowerCase(); } catch (_) { return ''; }
    const host = origin.replace(/^https?:\/\//, '').replace(/:\d+$/, '');
    if (/^(?:localhost(?:$|\.)|127\.|0\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.)/i.test(host) || /^\d+$/.test(host) || /\.(?:local|internal)$/i.test(host) || /^\[(?:::1\]|::\]|f[cd][0-9a-f]{2}:|fe[89ab][0-9a-f]:)/i.test(host) || /\/error\.mp4(?:[?#]|$)/i.test(u)) return '';
    return u;
  }
  function mime(url, hint) {
    const h = String(hint || '').toLowerCase(), p = url.split(/[?#]/)[0].toLowerCase();
    if (/m3u8|mpegurl|\bhls\b/.test(h) || /\.m3u8$/.test(p)) return 'application/vnd.apple.mpegurl';
    if (/\bmpd\b|dash/.test(h) || /\.mpd$/.test(p)) return 'application/dash+xml';
    if (/\bmp4\b/.test(h) || /\.mp4$/.test(p)) return 'video/mp4';
    return '';
  }
  function headerMap(ctx, input, context) {
    const label = context || '播放源';
    function invalid(message) { fail(ctx, 'INVALID_RESPONSE', label + '：' + message); }
    let value = input;
    for (let depth = 0; typeof value === 'string'; depth++) {
      if (depth >= 3) invalid('播放请求头嵌套过深');
      const text = value.trim();
      if (!text || /^(?:null|undefined)$/i.test(text)) return {};
      if (text.length > 65536) invalid('播放请求头文本过长');
      try { value = JSON.parse(text); continue; } catch (_) {}
      if (/^(?:\{|\[|")/.test(text)) invalid('播放请求头不是有效 JSON');
      // Only raw HTTP header text uses line delimiters. JSON values are never repaired.
      const lines = text.replace(/\\r\\n|\\n|\\r/g, '\n').split(/\r\n|\n|\r/).filter(line => line.trim());
      if (lines.length > 64) invalid('播放请求头过多');
      value = lines.map(line => {
        const colon = line.indexOf(':');
        if (colon < 1) invalid('播放请求头格式无效，仅支持对象、JSON、头部文本或键值数组');
        return [line.slice(0, colon).trim(), line.slice(colon + 1).trim()];
      });
    }
    if (value == null) return {};
    let pairs;
    if (Array.isArray(value)) {
      if (value.length > 64) invalid('播放请求头过多');
      pairs = value.map(item => {
        if (Array.isArray(item) && item.length === 2) return item;
        if (isObject(item) && own(item, 'name') && own(item, 'value')) return [item.name, item.value];
        invalid('播放请求头键值数组格式无效');
      });
    } else if (isObject(value)) {
      const names = Object.keys(value);
      if (names.length > 64) invalid('播放请求头过多');
      pairs = names.map(name => [name, value[name]]);
    } else invalid('播放请求头格式无效');
    const result = {}, names = new Map();
    for (const pair of pairs) {
      const k = pair[0], v = pair[1];
      if (typeof k !== 'string') invalid('播放请求头包含非法字段');
      if (/^(?:__proto__|constructor|prototype|host|content-length|connection|range)$/i.test(k)) continue;
      if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(k) || typeof v !== 'string' || v.length > 8192 || /[\u0000-\u0008\u000a-\u001f\u007f]/.test(v))
        invalid('播放请求头包含非法字段');
      const lower = k.toLowerCase(), previous = names.get(lower);
      if (previous) delete result[previous];
      names.set(lower, k); result[k] = v;
    }
    return result;
  }
  function mergeHeaders(ctx, inherited, extra) {
    const result = {}, names = new Map();
    for (const headers of [inherited, extra]) for (const k of Object.keys(headers)) {
      const lower = k.toLowerCase(), previous = names.get(lower);
      if (previous) delete result[previous];
      names.set(lower, k); result[k] = headers[k];
    }
    if (names.size > 64) fail(ctx, 'INVALID_RESPONSE', '解析响应：合并后的播放请求头过多');
    return result;
  }
  function parserPrefixes(value) {
    if (typeof value !== 'string' || value.length > 65536) return [];
    return value.replace(/\\r\\n|\\n|\\r/g, '\n').split(/\r\n|\n|\r/).slice(0, 16).map(s => s.trim()).filter(Boolean);
  }
  function parserAddress(ctx, prefix, origin) {
    const s = String(prefix || '').trim(); if (!/^https?:\/\//i.test(s)) return '';
    const encoded = encodeURIComponent(origin);
    let address;
    if (/#url|\{\{url\}\}|\{url\}|%s/.test(s)) address = s.replace(/#url|\{\{url\}\}|\{url\}|%s/g, encoded);
    else if (/[?&](?:url|v|id)=$/i.test(s)) address = s + encoded;
    else address = s + (s.includes('?') ? '&' : '?') + 'url=' + encoded;
    return mediaUrl(ctx, address, address);
  }
  function resolvedCandidates(ctx, body, base, inherited) {
    const out = [], seen = new Set();
    function visit(v, headers, hint, depth) {
      if (depth > 6 || out.length >= 12 || !v) return;
      if (Array.isArray(v)) { for (const item of v.slice(0, 12)) visit(item, headers, hint, depth + 1); return; }
      if (typeof v === 'string') {
        const u = mediaUrl(ctx, v, base), type = u && mime(u, hint);
        if (u && !seen.has(u)) { seen.add(u); out.push({ url: u, mime: type, headers }); }
        return;
      }
      if (!isObject(v)) return;
      let hs = mergeHeaders(ctx, headers, headerMap(ctx, own(v, 'headers') ? v.headers : v.header, '解析响应'));
      if (typeof v.UA === 'string' && v.UA.trim()) hs = mergeHeaders(ctx, hs, headerMap(ctx, { 'User-Agent': v.UA }, '解析响应 UA'));
      const type = v.mime || v.type || v.format || hint;
      for (const k of ['url', 'play_url', 'playUrl', 'm3u8', 'src']) if (own(v, k)) visit(v[k], hs, k === 'm3u8' ? 'hls' : type, depth + 1);
      for (const k of ['data', 'result', 'video', 'play', 'source', 'sources', 'urls']) if (own(v, k)) visit(v[k], hs, type, depth + 1);
    }
    visit(body, inherited, '', 0); return out;
  }
  function retryableMediaError(error) {
    const message = String(error && error.message);
    return /WBX_ERROR:/.test(message) && /"code"\s*:\s*"(?:NETWORK|NOT_FOUND|UNSUPPORTED|INVALID_RESPONSE)"/.test(message);
  }
  async function identifyRows(ctx, rows, cfg, force) {
    let lastError;
    for (const row of rows.slice(0, 3)) {
      try { return [await identifyRow(ctx, row, cfg, force)]; }
      catch (error) {
        cancel(ctx);
        if (!retryableMediaError(error)) throw error;
        lastError = error;
      }
    }
    if (lastError) throw lastError;
    return [];
  }
  async function identifyRow(ctx, row, cfg, force) {
    const probePath = String(row.url || '').split(/[?#]/)[0].toLowerCase();
    // HLS 提示但 URL 不是 .m3u8 时探测实际格式；避免把单文件 MP4 误判为 HLS
    if (row.mime && !force && !(row.mime === 'application/vnd.apple.mpegurl' && !/\.m3u8$/.test(probePath))) return row;
    parserBudget(ctx, cfg);
    const remaining = cfg.deadline == null ? 4000 : cfg.deadline - now();
    if (remaining < 1000) {
      fail(ctx, 'TIMEOUT', '播放解析没有足够时间识别实际媒体格式');
    }
    let response;
    try {
      response = await ctx.http.get(row.url, { responseType: 'base64', timeoutMs: Math.floor(Math.min(4000, remaining)),
        headers: Object.assign({}, row.headers, { Range: 'bytes=0-511', 'Accept-Encoding': 'identity' }) });
    } catch (e) {
      cancel(ctx);
      if (/WBX_ERROR:/.test(String(e && e.message)) && !/NETWORK|TIMEOUT/.test(String(e.message))) throw e;
      fail(ctx, 'NETWORK', '媒体格式识别连接失败，未把未知或误报格式强行当作 HLS');
    }
    cancel(ctx);
    if ([401, 402, 403].includes(response.status)) fail(ctx, 'AUTH_REQUIRED', '媒体服务拒绝访问，脚本不会绕过访问限制');
    if (response.status === 429) fail(ctx, 'RATE_LIMITED', '媒体服务请求过于频繁');
    if (response.status === 404) fail(ctx, 'NOT_FOUND', '解析出的媒体地址当前不存在');
    if (response.status < 200 || response.status >= 300) fail(ctx, 'NETWORK', '媒体格式识别请求失败');
    if (typeof response.data !== 'string' || response.data.length > 12 * 1024 * 1024) fail(ctx, 'INVALID_RESPONSE', '媒体探测响应无效');
    const bytes = bytesB64(response.data.slice(0, 684)).subarray(0, 512);
    let prefix = ''; for (const byte of bytes) prefix += String.fromCharCode(byte);
    const text = prefix.replace(/^(?:\xef\xbb\xbf)?\s*/, '');
    let actual = '';
    if (bytes.length >= 12 && prefix.slice(4, 8) === 'ftyp') actual = 'video/mp4';
    else if (text.startsWith('#EXTM3U')) actual = 'application/vnd.apple.mpegurl';
    else if (/<MPD(?:\s|>)/.test(text)) actual = 'application/dash+xml';
    else if (/^(?:<(?:!doctype|html)|\{|\[)/i.test(text)) fail(ctx, 'INVALID_RESPONSE', '媒体地址返回的是页面或接口文本，不是可识别视频');
    if (!actual) fail(ctx, 'UNSUPPORTED', '无法确认实际媒体格式，请选择其他线路');
    row.mime = actual;
    const finalUrl = mediaUrl(ctx, response.url || row.url, row.url);
    if (finalUrl) row.url = finalUrl;
    return row;
  }
  async function resolve(ctx, source, origin, cfg, inherited) {
    const direct = /^https?:\/\//i.test(origin) ? mediaUrl(ctx, origin, cfg.base) : '', type = direct && mime(direct);
    if (direct && type) return [{ url: direct, mime: type, headers: inherited }];
    if (!cfg.parsers) fail(ctx, 'UNSUPPORTED', '该选集不是直链，请开启源站解析或选择 HLS/MP4 播放源');
    if (source.parse_secret === true) {
      const body = await rpc(ctx, 'secret_parse_api_url', { url: origin, player_code: source.code }, cfg);
      const rows = resolvedCandidates(ctx, body, cfg.base, inherited);
      if (!rows.length) fail(ctx, 'INVALID_RESPONSE', '源站解析未返回可识别媒体地址');
      return identifyRows(ctx, rows, cfg, source.code === 'Ace');
    }
    const addresses = [], used = new Set();
    for (const p of parserPrefixes(source.parse_api).concat(parserPrefixes(source.extra_parse_api))) {
      const address = parserAddress(ctx, p, origin); if (address && !used.has(address)) { used.add(address); addresses.push(address); }
    }
    if (!addresses.length) fail(ctx, 'UNSUPPORTED', '该源没有可用解析 API，请选择直链播放源');
    const start = now(); let received = false, parserNotFound = false, lastMediaError = null;
    for (const address of addresses.slice(0, 2)) {
      cancel(ctx); const remaining = Math.min(18000 - (now() - start), cfg.deadline == null ? Infinity : cfg.deadline - now()); if (remaining < 1000) break;
      let r;
      try { r = await ctx.http.get(address, { responseType: 'text', timeoutMs: Math.floor(Math.min(cfg.timeout, remaining)),
        headers: { 'User-Agent': 'Dart/3.13 (dart:io)', Accept: 'application/json,text/plain;q=0.9' } }); }
      catch (e) { cancel(ctx); if (/WBX_ERROR:/.test(String(e && e.message)) && !/NETWORK|TIMEOUT/.test(String(e.message))) throw e; continue; }
      cancel(ctx);
      if (r.status === 401 || r.status === 403) fail(ctx, 'AUTH_REQUIRED', '解析服务拒绝访问，脚本不会绕过验证或权限限制');
      if (r.status === 429) fail(ctx, 'RATE_LIMITED', '解析服务请求过于频繁');
      if (r.status < 200 || r.status >= 300 || typeof r.data !== 'string') continue;
      received = true;
      if (r.data.trimStart().startsWith('#EXTM3U')) {
        const url = mediaUrl(ctx, r.url || address, address);
        if (url) return [{ url, mime: 'application/vnd.apple.mpegurl', headers: inherited }];
      }
      let body;
      try { body = decodeParser(ctx, r.data, cfg); } catch (e) {
        cancel(ctx); if (/WBX_ERROR:/.test(String(e && e.message))) throw e; continue;
      }
      if (isObject(body) && (Number(body.code) === 401 || Number(body.code) === 403)) fail(ctx, 'AUTH_REQUIRED', '解析服务要求有效访问权限');
      if (isObject(body) && Number(body.code) === 429) fail(ctx, 'RATE_LIMITED', '解析服务请求过于频繁');
      if (isObject(body) && Number(body.code) === 404) {
        parserNotFound = true;
        continue;
      }
      if (isObject(body) && (body.success === false || body.ok === false || Number(body.code) >= 400)) continue;
      const rows = resolvedCandidates(ctx, body, r.url || address, inherited);
      if (rows.length) {
        try { return await identifyRows(ctx, rows, cfg, source.code === 'Ace'); } catch (e) {
          cancel(ctx);
          if (!retryableMediaError(e)) throw e;
          lastMediaError = e;
        }
      }
    }
    cancel(ctx); if (lastMediaError) throw lastMediaError;
    if (parserNotFound) fail(ctx, 'NOT_FOUND', '该线路的解析服务返回业务码 404，暂未找到可播放内容', { stage: 'play_parser' });
    if (!received) fail(ctx, 'NETWORK', '解析服务连接失败，请稍后重试或选择其他源');
    fail(ctx, 'UNSUPPORTED', '该源解析未返回可识别的 JSON/RSA/HLS 媒体地址，请尝试其他播放源');
  }
  async function play(ctx, req) {
    if (req.purpose === 'download') fail(ctx, 'UNSUPPORTED', '本版尚未验证离线下载，仅提供在线播放');
    const cfg = configured(ctx); cfg.deadline = now() + 26000;
    const d = await getDetail(ctx, req.contentId, !!req.refresh, true, cfg);
    const groups = groupRows(ctx, d.vod_info), group = groups.find(g => g.id === req.groupId);
    const episode = group && group.entries.find(e => e.id === req.episodeId);
    if (!episode) fail(ctx, 'NOT_FOUND', '播放源或选集已变化，请重新打开详情');
    const rows = await resolve(ctx, group.source, episode.origin, cfg, headerMap(ctx, group.source.headers, '播放源 ' + clean(group.name, 100)));
    const r = rows[0];
    return { sources: [{ id: group.id + ':' + episode.id, name: group.name + ' · ' + episode.name,
      url: r.url, mime: r.mime, headers: r.headers, downloadable: false }] };
  }
  WeBox.define({
    api: '1.2', id: 'dev.webox.native.dsx', name: '大师兄', version: '1.0.5', allowHttp: true,
    icon: 'https://dsxys.com/assets/monkey.png',
    requires: ['crypto'], cache: { list: 120, detail: 60, filters: 3600 },
    settings: { fields: [
      { key: 'apiBase', label: '服务地址', type: 'url', required: true, default: ROOTS[0], help: '填写域名；内置服务使用 HTTP，令牌只发给 API，不发给解析站或媒体 CDN。' },
      { key: 'mirrors', label: '连接失败时尝试内置备用服务', type: 'boolean', default: true, help: '只对内置服务启用；自定义地址不会向内置域名发送令牌。' },
      { key: 'token', label: '正常会话令牌（可选）', type: 'secret', maxLength: 8192, help: '普通目录可留空；不提供登录或会员解锁。' },
      { key: 'parsers', label: '允许调用源站播放解析 API', type: 'boolean', default: true, help: '支持普通 JSON 与原客户端分块 RSA 响应；不执行网页代码或绕过权限限制。' },
      { key: 'timeout', label: '单次请求超时（秒）', type: 'number', default: 12, min: 4, max: 30, step: 1 },
      { key: 'signMd5', label: '4.1.2 签名块 MD5', type: 'text', required: true, default: '1aeb3180604b9dc9b22ef9f6293f3b28', maxLength: 32, help: '取原版 APK 内 META-INF/CERT.RSA/CERT.DSA 内容的 MD5；不是证书或整个 APK 的 MD5。' },
      { key: 'apkLength', label: '4.1.2 APK 长度（字节）', type: 'number', required: true, default: 38769877, min: 1, max: 2147483647, step: 1 },
      { key: 'apkPath', label: '原客户端 APK 路径（协议参数）', type: 'text', required: true, default: '/data/app/com.suishenji.cdscc.zaad/base.apk', maxLength: 1024,
        help: '默认是已通过只读接口验证的路径格式样例，并非手机观测结果或 WeBox 的安装路径。' }
    ] },
    filters, list, search, detail, play
  });
})();


