const http = require('http');
const fs = require('fs');
const path = require('path');
const https = require('https');
const crypto = require('crypto');
const { execFile } = require('child_process');

const PORT = process.env.PORT || 3000;
const ADMIN_PASS_HASH = process.env.ADMIN_PASSWORD
  ? crypto.createHash('sha256').update(String(process.env.ADMIN_PASSWORD)).digest()
  : Buffer.from('8472f4e2344da5249d7f2d168ffacec3665afdf014c8c42969494b7414183584', 'hex');

function isAdminAuthorized(req) {
  const raw = req.headers['x-admin-password']
    || (req.headers.authorization ? String(req.headers.authorization).replace(/^Bearer\s+/i, '') : '');
  if (!raw) return false;
  const candidate = crypto.createHash('sha256').update(String(raw)).digest();
  return candidate.length === ADMIN_PASS_HASH.length && crypto.timingSafeEqual(candidate, ADMIN_PASS_HASH);
}
const BASE_DIR = __dirname;
const GIT_CACHE_DIR = path.join(BASE_DIR, '.gitcache');
const CONFIG_FILE = path.join(BASE_DIR, '.tracker-config.json');
const STATE_FILE = path.join(BASE_DIR, '.tracker-state.json');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg'
};

// Tracked Git Repositories (100% tokenless via git + GitHub public web)
const REPO_DEFS = {
  portwatch: { key: 'portwatch-vi', url: 'https://github.com/4lwayz/portwatch-vi.git', slug: '4lwayz/portwatch-vi' },
  victory:   { key: 'victory',      url: 'https://github.com/Marvisak/VIctory.git',    slug: 'Marvisak/VIctory' },
  xcl:       { key: 'xcl',          url: 'https://github.com/xcl-dev/xcl.git',         slug: 'xcl-dev/xcl' },
  fork:      { key: 'victory-fork', url: 'https://github.com/fxceless/victory-fork.git', slug: 'fxceless/victory-fork' }
};

// ============================================================================
// PortWatch VI Official Scoring Engine (mirrors portwatch-vi.xyz/assets/js/scoring.js)
// ============================================================================
const PW_MILESTONES = [
  { key: 'groundwork', label: 'Groundwork', at: 0 },
  { key: 'loads', label: 'Exe runs', at: 10 },
  { key: 'boots', label: 'First frame', at: 20 },
  { key: 'menu', label: 'Main menu', at: 30 },
  { key: 'world', label: 'In the world', at: 40 },
  { key: 'playable', label: 'Playable', at: 50 },
  { key: 'complete', label: 'Complete', at: 100 }
];
const PW_TICK = Object.fromEntries(PW_MILESTONES.map(m => [m.key, m.at]));
const PW_LADDER = ['loads', 'boots', 'menu', 'world', 'playable'];
const PW_TRACKS = [
  { key: 'story', weight: 0.35 },
  { key: 'render', weight: 0.25 },
  { key: 'perf', weight: 0.2 },
  { key: 'stability', weight: 0.2 }
];
const PW_GROUNDWORK = [
  { key: 'loader', weight: 0.2 },
  { key: 'shaders', weight: 0.28 },
  { key: 'graphics', weight: 0.32 },
  { key: 'proven', weight: 0.2 }
];
const PW_STABILITY = {
  unknown: 0, constant: 0, often: 0.25, sometimes: 0.55, rarely: 0.8, stable: 1
};

function clamp01(v) {
  return Number.isFinite(+v) ? Math.min(1, Math.max(0, +v)) : 0;
}

function ladderValue(v) {
  if (v === true) return 1;
  if (v === false || v == null) return 0;
  return clamp01(v);
}

function scoreEffort(effort) {
  const gw = PW_GROUNDWORK.reduce((sum, g) => sum + g.weight * clamp01(effort.groundwork?.[g.key]), 0);
  const gta = effort.gta || {};
  let score = PW_TICK.loads * gw;
  let reached = 'groundwork';
  let prevTick = score;

  for (const key of PW_LADDER) {
    const v = ladderValue(gta[key]);
    if (v >= 1) {
      score = PW_TICK[key];
      prevTick = score;
      reached = key;
      continue;
    }
    if (v > 0) score = Math.max(score, prevTick + v * (PW_TICK[key] - prevTick));
    break;
  }

  const quality = PW_TRACKS.reduce((sum, tr) => {
    let val = 0;
    if (tr.key === 'story') val = clamp01(gta.story);
    else if (tr.key === 'render') val = clamp01(gta.render);
    else if (tr.key === 'perf') val = clamp01((+gta.fps || 0) / 30);
    else if (tr.key === 'stability') {
      val = typeof gta.stability === 'number'
        ? clamp01(gta.stability)
        : (PW_STABILITY[gta.stability] ?? 0);
    }
    return sum + tr.weight * val;
  }, 0);

  if (reached === 'playable') {
    score = PW_TICK.playable + quality * (PW_TICK.complete - PW_TICK.playable);
    if (quality >= 1) reached = 'complete';
  }
  if (Number.isFinite(effort.manualScore)) {
    score = Math.min(100, Math.max(0, effort.manualScore));
  }

  return {
    score: Math.round(score * 10) / 10,
    groundwork: gw,
    reached,
    reachedLabel: PW_MILESTONES.find(m => m.key === reached)?.label || reached,
    playable: reached === 'playable' || reached === 'complete'
  };
}

// ============================================================================
// Persistent Config & State
// ============================================================================
const DEFAULT_CONFIG = {
  channelName: 'GTA6PC PORT',
  channelSub: 'GTA 6 PC PORT RACE · LIVE TRACKER 24/7',
  wantedLabel: 'Wanted Level: Broke',
  wantedStars: 5,
  goalPctText: '3% of $150 Goal',
  supportUrl: 'https://ko-fi.com/gta6pcport',
  supportLabel: 'Support at Ko-fi.com/gta6pcport',
  showSupport: true,
  soundAlerts: true,
  youtubeUrl: process.env.YOUTUBE_URL || 'https://www.youtube.com/watch?v=InzDrrUkxwk',
  discordWebhookUrl: process.env.DISCORD_WEBHOOK_URL || ''
};

function getPublicConfig() {
  return {
    ...appConfig,
    discordWebhookUrl: undefined,
    hasDiscordWebhook: Boolean(appConfig.discordWebhookUrl)
  };
}

function loadJsonFile(filePath, fallback) {
  try {
    if (fs.existsSync(filePath)) {
      return { ...fallback, ...JSON.parse(fs.readFileSync(filePath, 'utf8')) };
    }
  } catch (e) { /* ignore */ }
  return { ...fallback };
}

function saveJsonFile(filePath, data) {
  try {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
  } catch (e) { /* ignore */ }
  if (filePath === STATE_FILE || filePath === CONFIG_FILE) {
    scheduleGistBackup(filePath === CONFIG_FILE);
  }
}

// ============================================================================
// Permanent History & Config Sync via Optional GitHub Gist (Render Restart Safe)
// ============================================================================
const GIST_ID = String(process.env.GIST_ID || '').trim().replace(/[^a-zA-Z0-9]/g, '');
const GITHUB_TOKEN = String(process.env.GITHUB_TOKEN || '').trim();
const persistenceMeta = {
  mode: (GIST_ID && GITHUB_TOKEN) ? 'github-gist' : 'local-disk',
  restoredAt: null,
  lastBackupAt: null,
  lastError: null
};
let gistBackupTimer = null;

function hasGistConfig() {
  return Boolean(GIST_ID && GITHUB_TOKEN);
}

function gistApiRequest(method, bodyObj = null) {
  return new Promise((resolve, reject) => {
    const body = bodyObj ? JSON.stringify(bodyObj) : null;
    const headers = {
      'User-Agent': 'GTA6PC-PORT-Tracker',
      'Accept': 'application/vnd.github+json',
      'Authorization': `Bearer ${GITHUB_TOKEN}`
    };
    if (body) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(body);
    }
    const req = https.request({
      hostname: 'api.github.com',
      path: `/gists/${GIST_ID}`,
      method,
      headers
    }, (res) => {
      let raw = '';
      res.on('data', chunk => { raw += chunk; });
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          try { resolve(JSON.parse(raw || '{}')); } catch { resolve({}); }
        } else {
          reject(new Error(`Gist HTTP ${res.statusCode}`));
        }
      });
    });
    req.on('error', reject);
    req.setTimeout(8000, () => req.destroy(new Error('Gist request timeout')));
    if (body) req.write(body);
    req.end();
  });
}

async function restoreFromGist() {
  if (!hasGistConfig()) return;
  try {
    const gist = await gistApiRequest('GET');
    const files = gist?.files || {};
    if (files['tracker-state.json']?.content) {
      const parsed = JSON.parse(files['tracker-state.json'].content);
      if (parsed && typeof parsed === 'object') {
        persistedState = { ...persistedState, ...parsed };
        fs.writeFileSync(STATE_FILE, JSON.stringify(persistedState, null, 2));
      }
    }
    if (files['tracker-config.json']?.content) {
      const parsedCfg = JSON.parse(files['tracker-config.json'].content);
      if (parsedCfg && typeof parsedCfg === 'object') {
        appConfig = { ...appConfig, ...parsedCfg };
        if (!appConfig.youtubeUrl && process.env.YOUTUBE_URL) appConfig.youtubeUrl = process.env.YOUTUBE_URL;
        if (!appConfig.discordWebhookUrl && process.env.DISCORD_WEBHOOK_URL) appConfig.discordWebhookUrl = process.env.DISCORD_WEBHOOK_URL;
        fs.writeFileSync(CONFIG_FILE, JSON.stringify(appConfig, null, 2));
      }
    }
    persistenceMeta.restoredAt = new Date().toISOString();
    persistenceMeta.lastError = null;
  } catch (e) {
    persistenceMeta.lastError = e.message;
  }
}

async function flushGistBackup() {
  if (!hasGistConfig()) return;
  try {
    const compactState = {
      ...persistedState,
      prActivityCache: Array.isArray(persistedState.prActivityCache) ? persistedState.prActivityCache.slice(0, 30) : [],
      scoreHistory: Array.isArray(persistedState.scoreHistory) ? persistedState.scoreHistory.slice(-240) : []
    };
    await gistApiRequest('PATCH', {
      files: {
        'tracker-state.json': { content: JSON.stringify(compactState, null, 2) },
        'tracker-config.json': { content: JSON.stringify(appConfig, null, 2) }
      }
    });
    persistenceMeta.lastBackupAt = new Date().toISOString();
    persistenceMeta.lastError = null;
  } catch (e) {
    persistenceMeta.lastError = e.message;
  }
}

function scheduleGistBackup(immediate = false) {
  if (!hasGistConfig()) return;
  if (immediate) {
    if (gistBackupTimer) {
      clearTimeout(gistBackupTimer);
      gistBackupTimer = null;
    }
    flushGistBackup();
    return;
  }
  if (gistBackupTimer) return;
  gistBackupTimer = setTimeout(() => {
    gistBackupTimer = null;
    flushGistBackup();
  }, 60 * 1000);
}

let appConfig = loadJsonFile(CONFIG_FILE, DEFAULT_CONFIG);
if (!appConfig.youtubeUrl && process.env.YOUTUBE_URL) {
  appConfig.youtubeUrl = process.env.YOUTUBE_URL;
}
if (!appConfig.discordWebhookUrl && process.env.DISCORD_WEBHOOK_URL) {
  appConfig.discordWebhookUrl = process.env.DISCORD_WEBHOOK_URL;
}
let persistedState = loadJsonFile(STATE_FILE, {
  starSnapshots: {},
  repoStatsCache: {},
  prActivityCache: [],
  diffStatsCache: {},
  knownContenders: [],
  knownAllContenders: [],
  knownScoutRepos: [],
  celebrated100Ids: [],
  prevLeaderId: null,
  chatVotes: {},
  scoreHistory: [],
  predictorStats: {}
});

function classifyActivityImpact(title) {
  const t = String(title || '').toLowerCase();
  if (/shader|dxil|rdna|render|light|texture|gpu|blend|mesh|pixel|vertex|color|mip|rt\b/.test(t)) {
    return { badge: '🎨 GRAPHICS', impact: 'Rendering / shader / texture pipeline update' };
  }
  if (/fps|perf|speed|fast|cache|opt|pipeline|latency|async/.test(t)) {
    return { badge: '⚡ FPS / PERF', impact: 'Performance & frame pacing optimization' };
  }
  if (/crash|fix|fault|abort|null|panic|hang|freeze|bug|guard|bounds|oob/.test(t)) {
    return { badge: '💥 CRASH FIX', impact: 'Stability / crash / memory guard fix' };
  }
  if (/audio|sound|xaudio|voice|pcm/.test(t)) {
    return { badge: '🔊 AUDIO', impact: 'Audio engine / sound decoding progress' };
  }
  if (/loader|hle|kernel|pe|tls|iat|input|pad|menu|title|boot|xmem/.test(t)) {
    return { badge: '🧩 HLE / SYSTEM', impact: 'Core loader, kernel, or input system' };
  }
  if (/test|validate|ci|lint|spec/.test(t)) {
    return { badge: '🧪 TESTS', impact: 'Automated verification & regression test' };
  }
  return { badge: '🔧 ENGINE', impact: 'Runtime / compiler infrastructure update' };
}

function sendDiscordWebhook(title, description, color = 0x22d3ee, fields = []) {
  const rawUrl = (appConfig.discordWebhookUrl || '').trim();
  if (!rawUrl || !/^https:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/api\/webhooks\//.test(rawUrl)) return;
  try {
    const u = new URL(rawUrl);
    const body = JSON.stringify({
      username: appConfig.channelName || 'GTA6PC PORT',
      embeds: [{
        title,
        description,
        color,
        fields,
        timestamp: new Date().toISOString(),
        footer: { text: 'GTA6PC PORT Live Race Tracker' }
      }]
    });
    const req = https.request({
      hostname: u.hostname,
      path: u.pathname + u.search,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body)
      }
    }, res => res.resume());
    req.on('error', () => {});
    req.setTimeout(5000, () => req.destroy());
    req.write(body);
    req.end();
  } catch (e) { /* ignore webhook errors */ }
}

// ============================================================================
// Shell / Git Helpers
// ============================================================================
function execCmd(cmd, args, cwd, timeoutMs = 18000) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { cwd, timeout: timeoutMs, maxBuffer: 12 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) return reject(new Error(stderr || err.message));
      resolve(stdout);
    });
  });
}

const lastRepoPullMs = {};

async function ensureAndPullRepo(def, force = false) {
  if (!fs.existsSync(GIT_CACHE_DIR)) fs.mkdirSync(GIT_CACHE_DIR, { recursive: true });
  const repoDir = path.join(GIT_CACHE_DIR, def.key);
  const lockFile = path.join(repoDir, '.git', 'index.lock');
  const shallowLock = path.join(repoDir, '.git', 'shallow.lock');
  [lockFile, shallowLock].forEach(lf => {
    try {
      if (fs.existsSync(lf) && Date.now() - fs.statSync(lf).mtimeMs > 60000) fs.unlinkSync(lf);
    } catch (e) { /* ignore lock cleanup error */ }
  });
  const now = Date.now();
  if (!fs.existsSync(path.join(repoDir, '.git'))) {
    await execCmd('git', ['clone', '--depth=150', '--single-branch', def.url, repoDir], GIT_CACHE_DIR, 45000);
    lastRepoPullMs[def.key] = now;
  } else if (force || !lastRepoPullMs[def.key] || now - lastRepoPullMs[def.key] >= 120 * 1000) {
    // Stagger heavy git fetch to every 2 minutes to protect 512MB Render container memory
    await execCmd('git', ['fetch', '--depth=150', 'origin', 'HEAD'], repoDir, 25000);
    await execCmd('git', ['reset', '--hard', 'FETCH_HEAD'], repoDir, 10000);
    lastRepoPullMs[def.key] = now;
  }
  return repoDir;
}

// ============================================================================
// Tokenless HTTPS Scrapers (GitHub Web + PortWatch VI + YouTube Live)
// ============================================================================
function httpsGetText(urlStr, extraHeaders = {}, timeoutMs = 9000) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const req = https.request({
      hostname: u.hostname,
      path: u.pathname + u.search,
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
        ...extraHeaders
      }
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        const nextUrl = res.headers.location.startsWith('http')
          ? res.headers.location
          : new URL(res.headers.location, urlStr).toString();
        res.resume();
        return httpsGetText(nextUrl, extraHeaders, timeoutMs).then(resolve, reject);
      }
      let body = '';
      res.on('data', chunk => { body += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on('error', reject);
    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`Timeout fetching ${urlStr}`));
    });
    req.end();
  });
}

function extractEmbeddedReactJson(html) {
  const m = html.match(/<script type="application\/json" data-target="react-app\.embeddedData">([\s\S]*?)<\/script>/);
  if (!m) return null;
  try {
    return JSON.parse(m[1]);
  } catch (e) {
    return null;
  }
}

async function scrapeGithubRepoMeta(slug) {
  const res = await httpsGetText(`https://github.com/${slug}`);
  if (res.status !== 200) throw new Error(`GitHub repo page HTTP ${res.status}`);
  const starsMatch = res.body.match(/"stargazerCount":(\d+)/);
  const forksMatch = res.body.match(/"forksCount":(\d+)/);
  const watchersMatch = res.body.match(/"watcherCount":(\d+)/);
  return {
    stars: starsMatch ? parseInt(starsMatch[1], 10) : null,
    forks: forksMatch ? parseInt(forksMatch[1], 10) : null,
    watchers: watchersMatch ? parseInt(watchersMatch[1], 10) : null
  };
}

async function scrapeGithubPulls(slug, query = 'is:pr sort:updated-desc', page = 1) {
  const q = encodeURIComponent(query);
  const res = await httpsGetText(`https://github.com/${slug}/pulls?page=${page}&q=${q}`);
  if (res.status !== 200) throw new Error(`GitHub pulls page HTTP ${res.status}`);
  const embedded = extractEmbeddedReactJson(res.body);
  const route = embedded?.payload?.repoPullsDashboardContentRoute;
  if (!route) throw new Error(`No embedded PR payload for ${slug}`);
  return {
    totalCount: route.totalCount ?? 0,
    openCount: route.openCount ?? 0,
    closedCount: route.closedCount ?? 0,
    results: Array.isArray(route.results) ? route.results : []
  };
}

async function fetchPrDiffStats(slug, prNumber) {
  const key = `${slug}#${prNumber}`;
  if (persistedState.diffStatsCache[key]) return persistedState.diffStatsCache[key];
  try {
    const res = await httpsGetText(`https://github.com/${slug}/pull/${prNumber}.diff`, {}, 6000);
    if (res.status === 200 && res.body) {
      let additions = 0;
      let deletions = 0;
      let files = 0;
      const lines = res.body.split('\n');
      for (const line of lines) {
        if (line.startsWith('diff --git ')) files += 1;
        else if (line.startsWith('+') && !line.startsWith('+++')) additions += 1;
        else if (line.startsWith('-') && !line.startsWith('---')) deletions += 1;
      }
      const stats = { additions, deletions, files: Math.max(1, files) };
      persistedState.diffStatsCache[key] = stats;
      const cacheKeys = Object.keys(persistedState.diffStatsCache);
      if (cacheKeys.length > 120) {
        delete persistedState.diffStatsCache[cacheKeys[0]];
      }
      return stats;
    }
  } catch (e) { /* ignore diff fetch error */ }
  return null;
}

// ============================================================================
// README & Git Log Analyzers
// ============================================================================
function parseVictoryReadme(txt) {
  const m = txt.match(/mesh\s+([\d,]+)\s+of\s+([\d,]+).*?vertex\/pixel\s+([\d,]+)\s+of\s+([\d,]+).*?compute\s+([\d,]+)\s+of\s+([\d,]+)/i);
  let shaderPct = null;
  let shaderDetail = 'Console GPU code recompiled to DXIL';
  if (m) {
    const num = [m[1], m[3], m[5]].reduce((s, v) => s + parseInt(v.replace(/,/g, ''), 10), 0);
    const den = [m[2], m[4], m[6]].reduce((s, v) => s + parseInt(v.replace(/,/g, ''), 10), 0);
    if (den > 0) {
      shaderPct = Math.round((num / den) * 1000) / 10;
      shaderDetail = `${num.toLocaleString()} / ${den.toLocaleString()} world shaders compiled`;
    }
  }
  const statusMatch = txt.match(/##\s*Status[^\n]*\n+([^\n#]+(?:\n[^\n|#]+)*)/i);
  const statusText = statusMatch ? statusMatch[1].replace(/\*\*/g, '').replace(/\s+/g, ' ').trim() : '';
  return { shaderPct, shaderDetail, statusText };
}

function parseXclReadme(txt) {
  const m = txt.match(/(\d+)\s*%\s*of\s*a\s*retail\s*game's\s*shaders\s*translate[^\n]*?([\d\s,]+)\s*RDNA2\s*programs/i);
  const shaderPct = m ? parseFloat(m[1]) : 100;
  const countStr = m ? m[2].trim().replace(/\s+/g, ',') : '26,698';
  const shaderDetail = `All ${countStr} RDNA2 shaders translated to HLSL/DXIL`;
  const statusMatch = txt.match(/A newer retail game[^|\n]*\|[^|\n]*\|[^|\n]*\|\s*([^|\n]+)/i);
  const statusText = statusMatch ? statusMatch[1].replace(/\*\*/g, '').trim() : '';
  return { shaderPct, shaderDetail, statusText };
}

function parseForkReadme(txt) {
  const m = txt.match(/(\d+)\s+of\s+the\s+(\d+)\s+trace\s+programs\s+translate/i);
  const shaderPct = m ? Math.round((parseInt(m[1], 10) / parseInt(m[2], 10)) * 1000) / 10 : null;
  const shaderDetail = m ? `${m[1]}/${m[2]} ray-trace programs translated` : 'Custom DXIL & meshlet culling fixes';
  const statusMatch = txt.match(/##\s*Status of this fork[^\n]*\n+([^\n#]+)/i);
  const statusText = statusMatch ? statusMatch[1].replace(/\*\*/g, '').replace(/\s+/g, ' ').trim() : '';
  return { shaderPct, shaderDetail, statusText };
}

function readGitFileSafe(repoKey, relPath) {
  try {
    const p = path.join(GIT_CACHE_DIR, repoKey, relPath);
    if (fs.existsSync(p)) return fs.readFileSync(p, 'utf8');
  } catch (e) { /* ignore */ }
  return '';
}

async function getGitCommitHistory(repoKey, sinceStr = '13 hours ago', mergesOnly = false) {
  const repoDir = path.join(GIT_CACHE_DIR, repoKey);
  if (!fs.existsSync(path.join(repoDir, '.git'))) return [];
  const args = ['log'];
  if (mergesOnly) args.push('--merges');
  args.push(`--since=${sinceStr}`, '--format=%H%x1f%aI%x1f%an%x1f%s%x1f%b%x1e');
  const out = await execCmd('git', args, repoDir, 8000);
  return out.split('\x1e').map(r => r.trim()).filter(Boolean).map(rec => {
    const [sha, iso, author, subject = '', body = ''] = rec.split('\x1f');
    const prMatch = subject.match(/#(\d+)/);
    const bodyTitle = body.split('\n').map(l => l.trim()).find(Boolean) || '';
    const displayTitle = subject.startsWith('Merge pull request') && bodyTitle ? bodyTitle : subject;
    const branchAuthorMatch = subject.match(/Merge pull request #\d+ from ([^/]+)\//);
    return {
      sha,
      timestamp: iso,
      author: branchAuthorMatch ? branchAuthorMatch[1] : author,
      subject: displayTitle,
      isMerge: subject.startsWith('Merge pull request'),
      pr: prMatch ? parseInt(prMatch[1], 10) : sha.slice(0, 7)
    };
  });
}

async function getGitCodePulse(repoKey, repoLabel, limit = 5) {
  const repoDir = path.join(GIT_CACHE_DIR, repoKey);
  if (!fs.existsSync(path.join(repoDir, '.git'))) return [];
  try {
    const out = await execCmd(
      'git',
      ['log', `-n`, `${limit}`, '--no-merges', '--numstat', '--format=COMMIT%x1f%h%x1f%aI%x1f%an%x1f%s'],
      repoDir,
      8000
    );
    const entries = [];
    let current = null;
    for (const rawLine of out.split('\n')) {
      const line = rawLine.trim();
      if (!line) continue;
      if (line.startsWith('COMMIT\x1f')) {
        if (current) entries.push(current);
        const [, sha, timestamp, author, subject = ''] = line.split('\x1f');
        current = { repo: repoLabel, sha, timestamp, author, subject, files: [], totalAdd: 0, totalDel: 0 };
      } else if (current) {
        const parts = line.split('\t');
        if (parts.length >= 3) {
          const add = parseInt(parts[0], 10) || 0;
          const del = parseInt(parts[1], 10) || 0;
          const filePath = parts.slice(2).join('\t');
          current.totalAdd += add;
          current.totalDel += del;
          if (current.files.length < 3) {
            current.files.push({ path: filePath, add, del });
          }
        }
      }
    }
    if (current) entries.push(current);
    return entries;
  } catch (e) {
    return [];
  }
}

// ============================================================================
// Star Delta Tracking (Real hourly growth from snapshots)
// ============================================================================
function recordStarSnapshot(slug, currentStars) {
  if (!Number.isFinite(currentStars) || currentStars <= 0) return 0;
  const now = Date.now();
  const list = persistedState.starSnapshots[slug] || [];
  const last = list[list.length - 1];
  if (!last || now - last.ts >= 60 * 1000 || last.stars !== currentStars) {
    list.push({ ts: now, stars: currentStars });
  }
  const cutoff = now - 4 * 3600 * 1000;
  persistedState.starSnapshots[slug] = list.filter(item => item.ts >= cutoff);

  const oneHourAgo = now - 3600 * 1000;
  const listAll = persistedState.starSnapshots[slug];
  const inWindow = listAll.find(item => item.ts >= oneHourAgo && item.ts < now);
  if (inWindow) return Math.max(0, currentStars - inWindow.stars);
  const oldest = listAll[0];
  if (!oldest || oldest.ts >= now) return 0;
  const elapsedHours = Math.max(1, (now - oldest.ts) / 3600000);
  return Math.max(0, Math.round((currentStars - oldest.stars) / elapsedHours));
}

// ============================================================================
// Live State Aggregation (PortWatch Live Site + Git Mirrors + GitHub Web)
// ============================================================================
let liveState = {
  portwatch: null,
  repos: {},
  reposBySlug: {},
  merges12h: { hours: [], buckets: [], victoryTotal: 0, xclTotal: 0 },
  activities: [],
  codePulse: [],
  history: [],
  hourlyRecap: null,
  telemetry: { fastestRepo: null, topContributor: null, biggestDiff: null },
  chatPoll: { totalVotes: 0, options: [], recentVoter: null },
  youtube: { connected: true, url: 'https://www.youtube.com/watch?v=InzDrrUkxwk', channelName: 'Kratos', watching: 1, subs: 16, isLive: true, title: '', recentChat: [] },
  viewers: {
    countries: [
      { code: 'GB', name: 'UK', flag: '🇬🇧', count: 3 },
      { code: 'RU', name: 'Russia', flag: '🇷🇺', count: 1 },
      { code: 'LV', name: 'Latvia', flag: '🇱🇻', count: 1 },
      { code: 'BR', name: 'Brazil', flag: '🇧🇷', count: 1 },
      { code: 'US', name: 'USA', flag: '🇺🇸', count: 1 },
      { code: 'BG', name: 'Bulgaria', flag: '🇧🇬', count: 1 }
    ],
    totalCountries: 12,
    totalViewers: 14,
    sessions: {}
  },
  syncIntervalMs: 30000,
  checkedAt: new Date().toISOString(),
  nextSyncAt: new Date(Date.now() + 30000).toISOString(),
  portwatchCheckedAt: new Date().toISOString(),
  syncError: null
};

async function refreshPortWatchData() {
  let raw = null;
  let community = null;
  const fetchHeaders = {
    'Accept': 'application/json',
    'Cache-Control': 'no-cache',
    'Pragma': 'no-cache'
  };

  // 1. Check live portwatch-vi.xyz (both Lab community.json driving homepage & tracker.json)
  await Promise.all([
    (async () => {
      try {
        const res = await httpsGetText(`https://portwatch-vi.xyz/data/community.json?ts=${Date.now()}`, fetchHeaders, 8000);
        if (res.status === 200) community = JSON.parse(res.body);
      } catch (e) { /* fallback below */ }
    })(),
    (async () => {
      try {
        const res = await httpsGetText(`https://portwatch-vi.xyz/data/tracker.json?ts=${Date.now()}`, fetchHeaders, 8000);
        if (res.status === 200) {
          raw = JSON.parse(res.body);
          liveState.portwatchCheckedAt = new Date().toISOString();
        }
      } catch (e) { /* fallback below */ }
    })()
  ]);

  // 2. Fallback / backup from local git mirror of 4lwayz/portwatch-vi
  if (!raw) {
    const localJson = readGitFileSafe('portwatch-vi', 'data/tracker.json');
    if (localJson) {
      try { raw = JSON.parse(localJson); } catch (e) { /* ignore */ }
    }
  }
  if (!community) {
    const localComm = readGitFileSafe('portwatch-vi', 'data/community.json');
    if (localComm) {
      try { community = JSON.parse(localComm); } catch (e) { /* ignore */ }
    }
  }

  if ((!raw || !Array.isArray(raw.efforts)) && (!community || !community.builds)) return;

  const effortsList = Array.isArray(raw?.efforts) ? raw.efforts : [];
  const effortsById = Object.fromEntries(effortsList.map(e => [e.id, e]));
  const effortsByRepo = {};
  for (const e of effortsList) {
    if (typeof e.repo === 'string' && e.repo.includes('/')) {
      effortsByRepo[e.repo.toLowerCase()] = e;
    }
  }

  // Mirror portwatch-vi.xyz homepage Lab leaderboard (data/community.json, >= 25 testers, status: 'testing')
  const LAB_MIN_TESTERS = 25;
  const labBuildsRaw = Object.entries(community?.builds || {})
    .filter(([, b]) => (b?.status ?? 'testing') === 'testing' && Number(b?.testers || 0) >= LAB_MIN_TESTERS && Number.isFinite(b?.lab?.score))
    .map(([id, b]) => {
      const repo = (typeof b.repo === 'string' && b.repo.includes('/')) ? b.repo : null;
      const linked = effortsById[b.effortId] || effortsById[id] || (repo ? effortsByRepo[repo.toLowerCase()] : null);
      if (linked?.nuked && linked.nuked.keepScore !== true) return null;
      const rtLabel = b.rt === 'on' ? 'RT ON' : 'RT OFF';
      const fpsVal = b.gta?.fps ? Number(b.gta.fps) : null;
      const renderPct = Math.round((b.gta?.render || 0) * 100);
      const reachedKey = b.lab?.reached || (b.gta?.playable >= 1 ? 'playable' : 'groundwork');
      const reachedLabel = PW_MILESTONES.find(m => m.key === reachedKey)?.label || reachedKey;

      const synthHighlights = [];
      synthHighlights.push(`PortWatch Lab: ${b.testers} testers (${b.reports || b.testers} reports · ${b.withEvidence || 0} with logs)`);
      if (b.byVendor) {
        const vp = Object.entries(b.byVendor).map(([k, v]) => `${k} ~${v.fps} fps`).join(' · ');
        if (vp) synthHighlights.push(vp);
      }
      if (b.worksShare != null) {
        const mem = b.gta?.vramGb ? ` · VRAM ~${b.gta.vramGb} GB / RAM ~${b.gta.ramGb || '?'} GB` : '';
        synthHighlights.push(`${Math.round(b.worksShare * 100)}% test pass rate (${rtLabel})${mem}`);
      }

      const synthBlockers = [];
      if (fpsVal && fpsVal < 20) synthBlockers.push(`~${fpsVal} FPS avg (target 20+ FPS for full fidelity)`);
      if (b.crashesPerHour != null && b.crashesPerHour > 0.8) synthBlockers.push(`~${b.crashesPerHour} crashes/hr reported`);
      if (b.features?.raytracing != null && b.features.raytracing < 0.35) synthBlockers.push('Ray-traced lighting mostly missing in this mode');

      const synthSummary = `PortWatch Lab (${b.testers} testers, ${rtLabel}): ${fpsVal ? `~${fpsVal} FPS` : 'benchmarking'} at 1440p upscaled to 4K, ${renderPct}% fidelity${b.crashesPerHour != null ? `, ${b.crashesPerHour} crashes/hr` : ''}.`;

      return {
        id,
        name: b.name || linked?.name || id,
        byline: linked?.byline || (repo ? '' : `Private build · ${b.testers} PortWatch Lab testers`),
        repo: repo || linked?.repo || null,
        evidence: `${b.testers} Lab testers · ${rtLabel}`,
        summary: linked?.summary || synthSummary,
        highlights: (Array.isArray(linked?.highlights) && linked.highlights.length > 0) ? linked.highlights : synthHighlights,
        blockers: (Array.isArray(linked?.blockers) && linked.blockers.length > 0) ? linked.blockers : synthBlockers,
        verification: 'portwatch-lab',
        stats: linked?.stats || {},
        gta: { ...(linked?.gta || {}), ...(b.gta || {}) },
        groundwork: linked?.groundwork || null,
        proof: linked?.proof || null,
        approach: linked?.approach || `${rtLabel} Benchmark`,
        verifiedBy: 'PortWatch Lab',
        labMeta: {
          testers: b.testers,
          reports: b.reports || b.testers,
          withEvidence: b.withEvidence || 0,
          rt: b.rt || 'off',
          crashesPerHour: b.crashesPerHour ?? null,
          worksShare: b.worksShare ?? null,
          byVendor: b.byVendor || null,
          vramGb: b.gta?.vramGb ?? null,
          ramGb: b.gta?.ramGb ?? null
        },
        score: Math.round(Number(b.lab.score) * 10) / 10,
        reached: reachedKey,
        reachedLabel,
        playable: Boolean(b.lab?.playable || b.gta?.playable >= 1),
        isPrivate: !repo
      };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score || ((b.labMeta?.testers || 0) - (a.labMeta?.testers || 0)));

  const legacyRanked = effortsList
    .filter(e => !e.nuked && e.id !== 'rockstar')
    .map(e => {
      const scored = scoreEffort(e);
      return {
        id: e.id,
        name: e.name,
        byline: e.byline || '',
        repo: e.repo || null,
        evidence: e.evidence || '',
        summary: e.summary || '',
        highlights: e.highlights || [],
        blockers: e.blockers || [],
        verification: e.verification || 'self-reported',
        stats: e.stats || {},
        gta: e.gta || {},
        groundwork: e.groundwork || null,
        proof: e.proof || null,
        approach: e.approach || '',
        verifiedBy: e.assessedBy || '',
        score: scored.score,
        reached: scored.reached,
        reachedLabel: scored.reachedLabel,
        playable: scored.playable,
        isPrivate: !(typeof e.repo === 'string' && e.repo.includes('/'))
      };
    })
    .sort((a, b) => b.score - a.score || ((b.stats?.stars || 0) - (a.stats?.stars || 0)));

  const ranked = labBuildsRaw.length > 0 ? labBuildsRaw : legacyRanked;
  if (ranked.length === 0) return;

  const top4 = ranked.slice(0, 4);

  // Persist 7-day / 24h snapshot history for Rank Deltas & Race Timeline chart
  const nowMs = Date.now();
  const hist = Array.isArray(persistedState.scoreHistory) ? persistedState.scoreHistory : [];
  const lastSnap = hist[hist.length - 1];
  const topScoresKey = top4.map(e => `${e.id}:${e.score}`).join('|');
  const prevScoresKey = lastSnap ? top4.map(e => `${e.id}:${lastSnap.scores?.[e.id] ?? ''}`).join('|') : '';
  if (!lastSnap || nowMs - lastSnap.ts >= 5 * 60 * 1000 || topScoresKey !== prevScoresKey) {
    const ranks = {};
    const scores = {};
    ranked.slice(0, 12).forEach((e, idx) => {
      ranks[e.id] = idx + 1;
      scores[e.id] = e.score;
    });
    hist.push({ ts: nowMs, ranks, scores });
    const sevenDaysAgo = nowMs - 7 * 24 * 3600 * 1000;
    persistedState.scoreHistory = hist.filter(h => h.ts >= sevenDaysAgo).slice(-240);
  }

  const dayAgoCutoff = nowMs - 24 * 3600 * 1000;
  const baselineSnap = persistedState.scoreHistory.find(h => h.ts >= dayAgoCutoff) || persistedState.scoreHistory[0] || null;
  ranked.forEach((e, idx) => {
    const currentRank = idx + 1;
    const baseRank = baselineSnap?.ranks?.[e.id];
    const baseScore = baselineSnap?.scores?.[e.id];
    e.rankDelta = Number.isFinite(baseRank) ? baseRank - currentRank : 0;
    e.scoreDelta = Number.isFinite(baseScore) ? Math.round((e.score - baseScore) * 10) / 10 : 0;
  });

  if (!Array.isArray(persistedState.knownAllContenders)) persistedState.knownAllContenders = [];
  if (!Array.isArray(persistedState.knownScoutRepos)) persistedState.knownScoutRepos = [];

  if (persistedState.knownContenders.length === 0) {
    persistedState.knownContenders = top4.map(e => e.id);
    persistedState.prevLeaderId = top4[0]?.id || null;
  } else {
    top4.forEach((e, idx) => {
      if (!persistedState.knownContenders.includes(e.id)) {
        persistedState.knownContenders.push(e.id);
        sendDiscordWebhook(
          `✨ NEW ENTRY IN TOP 4: ${e.name} (#${idx + 1})`,
          `${e.name} climbed into Rank #${idx + 1} at **${e.score.toFixed(1)}%** (${e.reachedLabel})!`,
          0x22d3ee,
          [{ name: 'Summary', value: e.summary || e.byline || 'Tracked on PortWatch VI' }]
        );
      }
    });
    if (top4[0] && persistedState.prevLeaderId && persistedState.prevLeaderId !== top4[0].id) {
      sendDiscordWebhook(
        `👑 NEW #1 LEADER: ${top4[0].name} (${top4[0].score.toFixed(1)}%)`,
        `${top4[0].name} just overtook #1 place on PortWatch VI!`,
        0xfacc15,
        [
          { name: 'Stage', value: top4[0].reachedLabel, inline: true },
          { name: 'FPS', value: top4[0].gta?.fps ? `~${top4[0].gta.fps} FPS` : 'N/A', inline: true }
        ]
      );
    }
    if (top4[0]) persistedState.prevLeaderId = top4[0].id;
  }

  if (persistedState.knownAllContenders.length === 0) {
    persistedState.knownAllContenders = ranked.map(e => e.id);
  } else {
    ranked.forEach((e, idx) => {
      if (!persistedState.knownAllContenders.includes(e.id)) {
        persistedState.knownAllContenders.push(e.id);
        if (!top4.some(t => t.id === e.id)) {
          sendDiscordWebhook(
            `🆕 NEW CONTENDER ADDED: ${e.name} (#${idx + 1})`,
            `${e.name} joined PortWatch VI at **${e.score.toFixed(1)}%** (${e.reachedLabel})!`,
            0x34d399,
            [
              ...(e.repo ? [{ name: 'GitHub Repo', value: `https://github.com/${e.repo}`, inline: false }] : []),
              { name: 'Summary', value: e.summary || e.byline || 'Tracked on PortWatch VI' }
            ]
          );
        }
      }
    });
  }

  if (!Array.isArray(persistedState.celebrated100Ids)) persistedState.celebrated100Ids = [];
  ranked.forEach((e, idx) => {
    if ((e.score >= 99.95 || e.reached === 'complete') && !persistedState.celebrated100Ids.includes(e.id)) {
      persistedState.celebrated100Ids.push(e.id);
      sendDiscordWebhook(
        `🏆 MISSION PASSED! ${e.name} HIT 100.0% COMPLETE ON PC!`,
        `HISTORIC MOMENT: **${e.name}** reached Rank #${idx + 1} at **100.0% (${e.reachedLabel})** on PortWatch VI!`,
        0xfacc15,
        [
          ...(e.repo ? [{ name: 'Repository', value: `https://github.com/${e.repo}`, inline: false }] : []),
          { name: 'FPS', value: e.gta?.fps ? `~${e.gta.fps} FPS` : 'Playable', inline: true },
          { name: 'Live Tracker', value: 'https://gta6pc-port-tracker.onrender.com/', inline: true }
        ]
      );
    }
  });

  const scoutList = Array.isArray(raw?.candidates) ? raw.candidates : [];
  if (persistedState.knownScoutRepos.length === 0) {
    persistedState.knownScoutRepos = scoutList.map(c => c.repo).filter(Boolean);
  } else {
    scoutList.forEach(c => {
      if (c?.repo && !persistedState.knownScoutRepos.includes(c.repo)) {
        persistedState.knownScoutRepos.push(c.repo);
        sendDiscordWebhook(
          `🛰️ NEW GIT REPO SPOTTED: ${c.repo}`,
          c.description || 'PortWatch Scout discovered a new GTA 6 PC port repository!',
          0xa855f7,
          [
            { name: 'Stars', value: String(c.stars ?? 0), inline: true },
            { name: 'Language', value: c.language || 'Unknown', inline: true },
            { name: 'Link', value: `https://github.com/${c.repo}`, inline: false }
          ]
        );
      }
    });
  }

  const nukedEfforts = effortsList
    .filter(e => e.nuked && e.id !== 'rockstar')
    .map(e => ({
      id: e.id,
      name: e.name,
      nuked: e.nuked,
      score: scoreEffort(e).score,
      repo: e.repo || null
    }));

  // Sample up to 24 points for smooth frontend Race Timeline
  const hLen = persistedState.scoreHistory.length;
  const step = Math.max(1, Math.floor(hLen / 24));
  liveState.history = persistedState.scoreHistory.filter((_, i) => i % step === 0 || i === hLen - 1).slice(-24);

  const dmcaList = Array.isArray(raw?.dmca)
    ? raw.dmca
    : (raw?.dmca && typeof raw.dmca === 'object' ? Object.values(raw.dmca) : []);

  liveState.portwatch = {
    updated: community?.updated || raw?.updated || new Date().toISOString(),
    checkedAt: liveState.portwatchCheckedAt || new Date().toISOString(),
    source: labBuildsRaw.length > 0 ? 'portwatch-lab' : 'tracker',
    labTotals: community?.totals || null,
    top4,
    allRanked: ranked.slice(0, 16),
    nuked: nukedEfforts,
    news: (raw?.news || []).slice(0, 10),
    headlines: (raw?.headlines || []).slice(0, 10),
    changes: (raw?.changes || []).slice(0, 8),
    candidates: (raw?.candidates || []).slice(0, 8),
    toolsCount: Array.isArray(raw?.tools) ? raw.tools.length : 0,
    dmcaCount: dmcaList.length,
    latestDmca: dmcaList[0]?.title || dmcaList[0]?.name || dmcaList[0]?.repo || ''
  };
}

async function getRecentMergedPrs(slug, cutoffMs) {
  const merged = [];
  for (let page = 1; page <= 3; page++) {
    try {
      const data = await scrapeGithubPulls(slug, 'is:pr is:merged sort:updated-desc', page);
      if (!data.results.length) break;
      let oldestOnPage = Infinity;
      for (const r of data.results) {
        const ts = new Date(r.updatedAt).getTime();
        if (ts < oldestOnPage) oldestOnPage = ts;
        if (ts >= cutoffMs) merged.push(r);
      }
      if (oldestOnPage < cutoffMs || data.results.length < 25) break;
    } catch (e) {
      break;
    }
  }
  return merged;
}

async function refreshGitAndGithubWeb() {
  const now = new Date();
  const nowMs = now.getTime();
  const twentyFourHoursAgoMs = nowMs - 24 * 3600 * 1000;
  const twelveHoursAgoMs = nowMs - 12 * 3600 * 1000;

  const vicReadme = parseVictoryReadme(readGitFileSafe('victory', 'README.md'));
  const xclReadme = parseXclReadme(readGitFileSafe('xcl', 'README.md'));
  const forkReadme = parseForkReadme(readGitFileSafe('victory-fork', 'README.md'));

  const buckets = [];
  for (let i = 11; i >= 0; i--) {
    const dt = new Date(nowMs - i * 3600 * 1000);
    const key = dt.toISOString().slice(0, 13);
    const label = i === 0 ? 'NOW' : `${String(dt.getUTCHours()).padStart(2, '0')}:00`;
    buckets.push({ key, label, victory: 0, xcl: 0 });
  }
  const bucketMap = Object.fromEntries(buckets.map(b => [b.key, b]));

  const [xclGitMerges, vicGitMerges, vicGitCommits, forkGitCommits] = await Promise.all([
    getGitCommitHistory('xcl', '13 hours ago', true),
    getGitCommitHistory('victory', '13 hours ago', true),
    getGitCommitHistory('victory', '13 hours ago', false),
    getGitCommitHistory('victory-fork', '13 hours ago', false)
  ]);

  const pwEffortsMap = Object.fromEntries((liveState.portwatch?.allRanked || []).map(e => [e.id, e]));
  const repoTargets = [
    { key: 'victory', tag: 'VICTORY', slug: 'Marvisak/VIctory', pwId: 'marvis', gitMerges: vicGitMerges, readme: vicReadme, gitCommits: vicGitCommits },
    { key: 'xcl',     tag: 'XCL',     slug: 'xcl-dev/xcl',      pwId: 'xcl',    gitMerges: xclGitMerges, readme: xclReadme, gitCommits: xclGitMerges },
    { key: 'fork',    tag: 'HYPHENNN', slug: 'fxceless/victory-fork', pwId: 'victory-gta6', gitMerges: [], readme: forkReadme, gitCommits: forkGitCommits }
  ];

  // Dynamically include any public GitHub repos currently in Top 4 (e.g. Zettrox/ztrx, uiliannn/VItoriaBr)
  const seenSlugs = new Set(repoTargets.map(t => t.slug.toLowerCase()));
  const dynamicTargets = [];
  for (const eff of (liveState.portwatch?.top4 || [])) {
    if (!eff.isPrivate && eff.repo && !seenSlugs.has(eff.repo.toLowerCase())) {
      seenSlugs.add(eff.repo.toLowerCase());
      const safeKey = `dyn-${eff.id.replace(/[^a-z0-9_-]/gi, '').toLowerCase()}`;
      const cleanTag = String(eff.name || eff.id).split(/['\s]+/)[0].replace(/[^a-z0-9-]/gi, '').toUpperCase().slice(0, 10) || eff.id.toUpperCase().slice(0, 10);
      dynamicTargets.push({
        key: safeKey,
        tag: cleanTag,
        slug: eff.repo,
        pwId: eff.id,
        gitMerges: [],
        readme: {},
        gitCommits: [],
        isDynamic: true,
        gitUrl: `https://github.com/${eff.repo}.git`
      });
    }
  }

  if (dynamicTargets.length > 0) {
    const activeDynKeys = new Set(dynamicTargets.map(d => d.key));
    try {
      fs.readdirSync(GIT_CACHE_DIR).filter(name => name.startsWith('dyn-') && !activeDynKeys.has(name)).forEach(old => {
        fs.rmSync(path.join(GIT_CACHE_DIR, old), { recursive: true, force: true });
      });
    } catch (e) { /* ignore cleanup */ }
    await Promise.allSettled(dynamicTargets.map(async dt => {
      try {
        await ensureAndPullRepo({ key: dt.key, url: dt.gitUrl, slug: dt.slug });
        dt.gitCommits = await getGitCommitHistory(dt.key, '72 hours ago', false);
      } catch (e) { /* ignore mirror failure */ }
    }));
  }

  const allTargets = [...repoTargets, ...dynamicTargets];
  const activityItems = [];

  for (const target of allTargets) {
    const prev = persistedState.repoStatsCache[target.slug] || { stars: 0, openPrs: 0, mergedToday: 0, allPrs: 0 };

    try {
      const meta = await scrapeGithubRepoMeta(target.slug);
      if (Number.isFinite(meta.stars)) {
        if ((!persistedState.starSnapshots[target.slug] || persistedState.starSnapshots[target.slug].length === 0) && liveState.portwatch?.updated) {
          const pwEntry = pwEffortsMap[target.pwId];
          const pwUpdatedMs = new Date(liveState.portwatch.updated).getTime();
          if (pwEntry?.stats?.stars && Number.isFinite(pwUpdatedMs) && nowMs - pwUpdatedMs < 4 * 3600 * 1000) {
            persistedState.starSnapshots[target.slug] = [{ ts: pwUpdatedMs, stars: pwEntry.stats.stars }];
          }
        }
        prev.stars = meta.stars;
        prev.starsHourDelta = recordStarSnapshot(target.slug, meta.stars);
        prev.forks = meta.forks ?? prev.forks;
      }
    } catch (e) { /* keep cached */ }

    try {
      const [allPulls, recentMerged] = await Promise.all([
        scrapeGithubPulls(target.slug, 'is:pr sort:updated-desc', 1),
        getRecentMergedPrs(target.slug, twentyFourHoursAgoMs)
      ]);
      prev.openPrs = allPulls.openCount;
      prev.allPrs = allPulls.openCount + allPulls.closedCount;
      prev.mergedToday = recentMerged.length;

      if (target.key === 'xcl' || target.key === 'victory') {
        const seenNums = new Set();
        target.gitMerges.forEach(m => {
          const ms = new Date(m.timestamp).getTime();
          if (ms >= twelveHoursAgoMs) {
            if (typeof m.pr === 'number') seenNums.add(m.pr);
            const utcKey = new Date(ms).toISOString().slice(0, 13);
            if (bucketMap[utcKey]) bucketMap[utcKey][target.key] += 1;
          }
        });
        recentMerged.forEach(pr => {
          const ms = new Date(pr.updatedAt).getTime();
          if (ms >= twelveHoursAgoMs && !seenNums.has(pr.number)) {
            seenNums.add(pr.number);
            const utcKey = new Date(ms).toISOString().slice(0, 13);
            if (bucketMap[utcKey]) bucketMap[utcKey][target.key] += 1;
          }
        });
      }

      allPulls.results.slice(0, 10).forEach(pr => {
        let action = 'UPDATED';
        if (pr.displayState === 'REPO_PULL_REQUEST_DISPLAY_STATE_MERGED') action = 'MERGED';
        else if (pr.displayState === 'REPO_PULL_REQUEST_DISPLAY_STATE_CLOSED') action = 'CLOSED';
        else if (pr.createdAt === pr.updatedAt) action = 'OPENED';
        activityItems.push({
          id: `${target.tag}-${pr.number}-${pr.updatedAt}`,
          repo: target.tag,
          slug: target.slug,
          action,
          pr: pr.number,
          title: pr.title,
          author: pr.author?.displayLogin || 'dev',
          timestamp: pr.updatedAt,
          url: pr.permalink
        });
      });

      // Ensure Top-4 direct commits appear even when a repo pushes straight to master without PRs
      if (target.isDynamic && target.gitCommits.length > 0 && activityItems.filter(a => a.repo === target.tag).length < 2) {
        target.gitCommits.slice(0, 4).forEach(c => {
          activityItems.push({
            id: `${target.tag}-${c.sha}`,
            repo: target.tag,
            slug: target.slug,
            action: c.isMerge ? 'MERGED' : 'UPDATED',
            pr: c.sha.slice(0, 7),
            title: c.subject,
            author: c.author,
            timestamp: c.timestamp
          });
        });
      }
    } catch (e) { /* keep cached */ }

    persistedState.repoStatsCache[target.slug] = prev;
  }

  if (activityItems.length === 0) {
    for (const [tag, slug, list] of [
      ['XCL', 'xcl-dev/xcl', xclGitMerges],
      ['VICTORY', 'Marvisak/VIctory', vicGitCommits],
      ['HYPHENNN', 'fxceless/victory-fork', forkGitCommits]
    ]) {
      list.slice(0, 6).forEach(c => {
        activityItems.push({
          id: `${tag}-${c.sha}`,
          repo: tag,
          slug,
          action: c.isMerge ? 'MERGED' : 'UPDATED',
          pr: c.pr,
          title: c.subject,
          author: c.author,
          timestamp: c.timestamp
        });
      });
    }
  }

  activityItems.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

  // Attach Plain-English Impact tags & detect newly merged PRs for Discord
  const prevKnownIds = new Set((persistedState.prActivityCache || []).map(a => a.id));
  for (const item of activityItems) {
    const info = classifyActivityImpact(item.title);
    item.impactBadge = info.badge;
    item.impactText = info.impact;
  }
  if (prevKnownIds.size > 0) {
    const newMerged = activityItems.find(a => a.action === 'MERGED' && !prevKnownIds.has(a.id));
    if (newMerged) {
      sendDiscordWebhook(
        `⚡ MERGED: ${newMerged.repo} #${newMerged.pr}`,
        `${newMerged.title}\n**Impact:** ${newMerged.impactBadge} — ${newMerged.impactText}`,
        0x22c55e,
        [{ name: 'Author', value: newMerged.author || 'dev', inline: true }]
      );
    }
  }

  if (activityItems.length > 0) {
    // Guarantee every active repo (including Top-4 dynamic builds like Belobug/ZETTROX) surfaces before pruning to 14
    const seenPerRepo = {};
    const priorityItems = [];
    const overflowItems = [];
    for (const item of activityItems) {
      const cnt = seenPerRepo[item.repo] || 0;
      if (cnt < 2) {
        seenPerRepo[item.repo] = cnt + 1;
        priorityItems.push(item);
      } else {
        overflowItems.push(item);
      }
    }
    const mergedFeed = [...priorityItems, ...overflowItems]
      .slice(0, 14)
      .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

    await Promise.allSettled(
      mergedFeed.slice(0, 3).map(async item => {
        if (typeof item.pr === 'number' && item.slug) {
          const stats = await fetchPrDiffStats(item.slug, item.pr);
          if (stats) item.diffStats = stats;
        }
      })
    );
    liveState.activities = mergedFeed;
    persistedState.prActivityCache = liveState.activities;
  } else if (persistedState.prActivityCache?.length) {
    liveState.activities = persistedState.prActivityCache;
  }

  const applyPwFallback = (slug, pwId) => {
    const cache = persistedState.repoStatsCache[slug] || {};
    const pwStats = pwEffortsMap[pwId]?.stats || {};
    if (!cache.stars && pwStats.stars) cache.stars = pwStats.stars;
    return cache;
  };

  const reposBySlug = {};
  for (const target of allTargets) {
    reposBySlug[target.slug.toLowerCase()] = {
      ...applyPwFallback(target.slug, target.pwId),
      ...(target.readme || {}),
      commits12h: (target.gitCommits || []).length
    };
  }
  liveState.reposBySlug = reposBySlug;
  liveState.repos = {
    victory: reposBySlug['marvisak/victory'] || { ...applyPwFallback('Marvisak/VIctory', 'marvis'), ...vicReadme, commits12h: vicGitCommits.length },
    xcl:     reposBySlug['xcl-dev/xcl']      || { ...applyPwFallback('xcl-dev/xcl', 'xcl'),          ...xclReadme, commits12h: xclGitMerges.length },
    fork:    reposBySlug['fxceless/victory-fork'] || { ...applyPwFallback('fxceless/victory-fork', 'victory-gta6'), ...forkReadme, commits12h: forkGitCommits.length }
  };

  liveState.merges12h = {
    utcHour: now.getUTCHours(),
    buckets,
    victoryTotal: buckets.reduce((s, b) => s + b.victory, 0),
    xclTotal: buckets.reduce((s, b) => s + b.xcl, 0)
  };

  // Real modified-file code pulse from local .gitcache mirrors (including dynamic Top-4 repos)
  const pulsePromises = [
    getGitCodePulse('victory', 'VIctory', 5),
    getGitCodePulse('xcl', 'XCL', 5),
    getGitCodePulse('victory-fork', 'Hyphennn', 4),
    ...dynamicTargets.map(dt => getGitCodePulse(dt.key, dt.tag, 4))
  ];
  const pulseResults = await Promise.all(pulsePromises);
  liveState.codePulse = pulseResults.flat()
    .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
    .slice(0, 12);

  // Real telemetry highlights (Fastest repo, Top contributor, Biggest PR diff)
  const vic12 = liveState.merges12h.victoryTotal;
  const xcl12 = liveState.merges12h.xclTotal;
  const fastestRepo = xcl12 >= vic12
    ? { label: `XCL (${xcl12} PRs merged / 12h)` }
    : { label: `VIctory (${vic12} PRs merged / 12h)` };

  const authorCounts = {};
  for (const act of liveState.activities) {
    if (act.author && act.author !== 'dev') {
      authorCounts[act.author] = (authorCounts[act.author] || 0) + 1;
    }
  }
  const topAuthorEntry = Object.entries(authorCounts).sort((a, b) => b[1] - a[1])[0];
  const topContributor = topAuthorEntry
    ? { label: `${topAuthorEntry[0]} (${topAuthorEntry[1]} recent PR${topAuthorEntry[1] === 1 ? '' : 's'})` }
    : null;

  let biggestDiff = null;
  for (const act of liveState.activities) {
    if (act.diffStats) {
      const churn = (act.diffStats.additions || 0) + (act.diffStats.deletions || 0);
      if (!biggestDiff || churn > biggestDiff.churn) {
        biggestDiff = {
          churn,
          label: `${act.repo} #${act.pr} (+${act.diffStats.additions} / -${act.diffStats.deletions})`
        };
      }
    }
  }
  liveState.telemetry = { fastestRepo, topContributor, biggestDiff };

  // Hourly Race Recap summary
  const lastBucket = buckets[buckets.length - 1] || { victory: 0, xcl: 0 };
  const leader = liveState.portwatch?.top4?.[0];
  const runnerUp = liveState.portwatch?.top4?.[1];
  liveState.hourlyRecap = {
    mergesLast1h: (lastBucket.victory || 0) + (lastBucket.xcl || 0),
    merges12hTotal: vic12 + xcl12,
    leaderName: leader?.name || '—',
    leaderScore: leader?.score ?? 0,
    gapToSecond: (leader && runnerUp) ? Math.max(0, Math.round((leader.score - runnerUp.score) * 10) / 10) : 0,
    fastestLabel: fastestRepo?.label || '',
    topContributorLabel: topContributor?.label || 'Active devs'
  };

  saveJsonFile(STATE_FILE, persistedState);
}

// ============================================================================
// Chat Poll, Top Predictors & YouTube Live Stream / Chat Scraper
// ============================================================================
const seenYoutubeChatIds = new Set();

function buildChatPollSnapshot() {
  const contenders = (liveState.portwatch?.top4 || []).slice(0, 4);
  const leaderId = contenders[0]?.id || null;
  const votesMap = persistedState.chatVotes || {};
  const totalVotes = contenders.reduce((sum, c) => sum + (votesMap[c.id] || 0), 0);
  const options = contenders.map(c => {
    const count = votesMap[c.id] || 0;
    const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
    return { id: c.id, name: c.name, count, pct };
  });
  const topPredictors = Object.entries(persistedState.predictorStats || {})
    .filter(([name]) => name && name !== 'Web Viewer' && name !== 'Viewer')
    .map(([author, st]) => ({
      author,
      votes: st.votes || 1,
      lastPick: st.lastPickName || st.lastPickId,
      pickedLeader: Boolean(leaderId && st.lastPickId === leaderId)
    }))
    .sort((a, b) => (Number(b.pickedLeader) - Number(a.pickedLeader)) || (b.votes - a.votes))
    .slice(0, 4);
  return {
    totalVotes,
    options,
    recentVoter: liveState.chatPoll?.recentVoter || null,
    topPredictors
  };
}

function recordChatVote(targetQuery, voterName = 'Viewer') {
  const contenders = (liveState.portwatch?.top4 || []).slice(0, 4);
  if (contenders.length === 0) return false;
  const q = String(targetQuery || '').toLowerCase().trim();
  if (!q) return false;
  const rankIdx = q.replace(/^#/, '');
  const matched = (/^[1-4]$/.test(rankIdx) && contenders[parseInt(rankIdx, 10) - 1])
    ? contenders[parseInt(rankIdx, 10) - 1]
    : contenders.find(c =>
        c.id.toLowerCase() === q ||
        c.name.toLowerCase().includes(q) ||
        (q === 'victory' && c.id.includes('victory')) ||
        (q === 'hyphennn' && c.id === 'victory-gta6') ||
        ((q === 'uilian' || q === 'vitoria') && c.id === 'vitoriabr')
      );
  if (!matched) return false;
  persistedState.chatVotes[matched.id] = (persistedState.chatVotes[matched.id] || 0) + 1;
  if (!persistedState.predictorStats) persistedState.predictorStats = {};
  const cleanName = String(voterName || 'Viewer').slice(0, 32);
  const prevP = persistedState.predictorStats[cleanName] || { votes: 0 };
  persistedState.predictorStats[cleanName] = {
    votes: prevP.votes + 1,
    lastPickId: matched.id,
    lastPickName: matched.name,
    ts: Date.now()
  };
  liveState.chatPoll = buildChatPollSnapshot();
  liveState.chatPoll.recentVoter = { author: cleanName, pick: matched.name, ts: Date.now() };
  saveJsonFile(STATE_FILE, persistedState);
  if (typeof broadcastSseState === 'function') broadcastSseState();
  return true;
}

async function pollYoutubeChatVotes(videoId) {
  if (!videoId) return;
  try {
    const res = await httpsGetText(`https://www.youtube.com/live_chat?is_popout=1&v=${encodeURIComponent(videoId)}`, {}, 6000);
    if (res.status !== 200 || !res.body) return;

    const extracted = [];
    const dataMatch = res.body.match(/window\["ytInitialData"\]\s*=\s*(\{[\s\S]*?\});\s*<\/script>/);
    if (dataMatch) {
      try {
        const ytData = JSON.parse(dataMatch[1]);
        const actions = ytData?.continuationContents?.liveChatContinuation?.actions || [];
        for (const act of actions) {
          const r = act?.addChatItemAction?.item?.liveChatTextMessageRenderer;
          if (!r) continue;
          const author = r.authorName?.simpleText || '';
          const text = (r.message?.runs || []).map(p => p.text || p.emoji?.shortcuts?.[0] || '').join('');
          if (author && text) extracted.push({ id: r.id || `${author}::${text}`, author, text });
        }
      } catch (e) { /* fallback to regex below */ }
    }

    if (extracted.length === 0) {
      const msgMatches = [...res.body.matchAll(/"liveChatTextMessageRenderer":\{"message":\{"runs":\[([\s\S]{1,400}?)\]\},"authorName":\{"simpleText":"([^"]{1,60})"\}/g)];
      for (const m of msgMatches.slice(-30)) {
        const text = [...m[1].matchAll(/"text":"([^"]*)"/g)].map(t => t[1]).join('');
        extracted.push({ id: `${m[2]}::${text}`, author: m[2], text });
      }
    }

    let added = false;
    for (const msg of extracted.slice(-30)) {
      if (!liveState.youtube.recentChat) liveState.youtube.recentChat = [];
      if (!seenYoutubeChatIds.has(msg.id)) {
        seenYoutubeChatIds.add(msg.id);
        if (seenYoutubeChatIds.size > 500) {
          const first = seenYoutubeChatIds.values().next().value;
          seenYoutubeChatIds.delete(first);
        }
        liveState.youtube.recentChat.push({ author: msg.author.slice(0, 24), text: msg.text.slice(0, 90), ts: Date.now() });
        if (liveState.youtube.recentChat.length > 5) liveState.youtube.recentChat.shift();
        const voteCmd = msg.text.match(/(?:^|\s)!?vote\s+([A-Za-z0-9_-]+)/i);
        if (voteCmd && recordChatVote(voteCmd[1], msg.author)) {
          added = true;
        }
      }
    }
    if (added) saveJsonFile(STATE_FILE, persistedState);
  } catch (e) { /* ignore non-live chat fetch errors */ }
}

function parseCompactCount(str) {
  if (!str) return null;
  const cleaned = String(str).replace(/,/g, '').trim().toUpperCase();
  const m = cleaned.match(/([\d.]+)\s*([KM]?)/);
  if (!m) return null;
  let num = parseFloat(m[1]);
  if (m[2] === 'K') num *= 1000;
  else if (m[2] === 'M') num *= 1000000;
  return Math.round(num);
}

function extractYoutubeVideoId(rawUrl) {
  const s = (rawUrl || '').trim();
  if (!s) return '';
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  const m = s.match(/(?:\/live\/|v=|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : '';
}

function normalizeYoutubeUrl(rawUrl) {
  const s = (rawUrl || '').trim();
  if (!s) return '';
  const vid = extractYoutubeVideoId(s);
  if (vid) return `https://www.youtube.com/watch?v=${vid}`;
  return s.startsWith('http') ? s : `https://${s}`;
}

let ytLastPollMs = 0;
let ytBackoffUntilMs = 0;

async function fetchYoutubeOEmbed(url) {
  const oe = await httpsGetText(`https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`, {}, 6000);
  if (oe.status === 200 && oe.body) {
    return JSON.parse(oe.body);
  }
  return null;
}

async function fetchYoutubeLiveStats(rawUrl, forceFresh = false) {
  const url = normalizeYoutubeUrl(rawUrl);
  if (!url) {
    return { connected: false, url: '', channelName: appConfig.channelName, watching: 0, subs: 0, isLive: false };
  }
  const vid = extractYoutubeVideoId(rawUrl);
  const apiKey = (process.env.YOUTUBE_API_KEY || '').trim();

  // Fast path: official YouTube Data API v3 when YOUTUBE_API_KEY is configured in Render
  if (apiKey && vid) {
    try {
      const vRes = await httpsGetText(`https://www.googleapis.com/youtube/v3/videos?part=snippet,liveStreamingDetails,statistics&id=${encodeURIComponent(vid)}&key=${encodeURIComponent(apiKey)}`, {}, 7000);
      if (vRes.status === 200) {
        const item = JSON.parse(vRes.body)?.items?.[0];
        if (item) {
          const chId = item.snippet?.channelId;
          let subs = liveState.youtube.subs ?? 16;
          if (chId) {
            const cRes = await httpsGetText(`https://www.googleapis.com/youtube/v3/channels?part=statistics&id=${encodeURIComponent(chId)}&key=${encodeURIComponent(apiKey)}`, {}, 6000);
            if (cRes.status === 200) {
              const sVal = parseInt(JSON.parse(cRes.body)?.items?.[0]?.statistics?.subscriberCount, 10);
              if (Number.isFinite(sVal)) subs = sVal;
            }
          }
          const concurrent = parseInt(item.liveStreamingDetails?.concurrentViewers, 10);
          const isLive = item.snippet?.liveBroadcastContent === 'live' || Number.isFinite(concurrent);
          return {
            connected: true,
            url,
            channelName: item.snippet?.channelTitle || liveState.youtube.channelName || 'Kratos',
            watching: Number.isFinite(concurrent) ? concurrent : (liveState.youtube.watching ?? 1),
            subs,
            isLive,
            title: item.snippet?.title || liveState.youtube.title || '',
            recentChat: liveState.youtube.recentChat || []
          };
        }
      }
    } catch (e) { /* fall through to web/oEmbed */ }
  }

  const now = Date.now();
  const inCooldown = !forceFresh && now < ytBackoffUntilMs;
  if (!inCooldown) {
    try {
      const res = await httpsGetText(url, {}, 9000);
      if (res.status === 429) {
        ytBackoffUntilMs = now + 10 * 60 * 1000;
      } else if (res.status >= 200 && res.status < 400) {
        ytBackoffUntilMs = 0;
        const html = res.body;
        const channelMatch = html.match(/"ownerChannelName":"([^"]+)"/);
        const titleMatch = html.match(/<title>([^<]+)<\/title>/);
        const subMatch = html.match(/"subscriberCountText":\{"accessibility":\{"accessibilityData":\{"label":"([^"]+)"\}\},"simpleText":"([^"]+)"/)
          || html.match(/"subscriberCountText":\{"simpleText":"([^"]+)"/);
        const isLive = /"isLive":true/.test(html) || /"text":"[0-9,]+\s+watching now"/i.test(html);
        const watchingMatch = html.match(/"concurrentViewers":"(\d+)"/)
          || html.match(/"text":"([0-9,]+)\s+watching now"/i)
          || html.match(/"runs":\[\{"text":"([0-9,]+)"\},\{"text":"\s*watching now"\}/i)
          || (isLive ? html.match(/"originalViewCount":"([0-9,]+)"/) : null);

        if (isLive && vid) await pollYoutubeChatVotes(vid);

        const watching = watchingMatch ? parseCompactCount(watchingMatch[1]) : (isLive ? 1 : 0);
        const subs = subMatch ? parseCompactCount(subMatch[2] || subMatch[1]) : null;
        return {
          connected: true,
          url,
          channelName: channelMatch ? channelMatch[1].trim() : (liveState.youtube.channelName || 'Kratos'),
          watching: Number.isFinite(watching) ? watching : (liveState.youtube.watching ?? 1),
          subs: subs ?? liveState.youtube.subs ?? 16,
          isLive,
          title: titleMatch ? titleMatch[1].replace(/\s*-\s*YouTube\s*$/, '') : (liveState.youtube.title || ''),
          recentChat: liveState.youtube.recentChat || []
        };
      }
    } catch (e) { /* fall back to oEmbed below */ }
  }

  // Rate-limit safe fallback via YouTube official oEmbed (never 429s)
  try {
    const oe = await fetchYoutubeOEmbed(url);
    if (oe) {
      return {
        connected: true,
        url,
        channelName: (oe.author_name || liveState.youtube.channelName || 'Kratos').trim(),
        watching: liveState.youtube.watching ?? 1,
        subs: liveState.youtube.subs ?? 16,
        isLive: liveState.youtube.isLive ?? true,
        title: oe.title || liveState.youtube.title || '',
        recentChat: liveState.youtube.recentChat || []
      };
    }
  } catch (e) { /* ignore oEmbed fallback error */ }

  return {
    connected: true,
    url,
    channelName: liveState.youtube.channelName || 'Kratos',
    watching: liveState.youtube.watching ?? 1,
    subs: liveState.youtube.subs ?? 16,
    isLive: liveState.youtube.isLive ?? true,
    title: liveState.youtube.title || '',
    recentChat: liveState.youtube.recentChat || []
  };
}

async function refreshYoutube(forceFresh = false) {
  if (!appConfig.youtubeUrl) {
    liveState.youtube.connected = false;
    return;
  }
  const now = Date.now();
  // Stagger YouTube polling to every 90s unless manually refreshed
  if (!forceFresh && now - ytLastPollMs < 90 * 1000 && liveState.youtube.title) return;
  ytLastPollMs = now;
  try {
    liveState.youtube = await fetchYoutubeLiveStats(appConfig.youtubeUrl, forceFresh);
  } catch (e) {
    liveState.youtube.error = e.message;
  }
}

// ============================================================================
// Periodic Live Sync Loop (Every 30 seconds — zero API tokens!)
// ============================================================================
let isSyncing = false;
async function runFullSync(forceGit = false) {
  if (isSyncing) return;
  isSyncing = true;
  try {
    await Promise.allSettled(Object.values(REPO_DEFS).map(d => ensureAndPullRepo(d, forceGit)));
    await refreshPortWatchData();
    await refreshGitAndGithubWeb();
    await refreshYoutube();
    liveState.chatPoll = buildChatPollSnapshot();
    const nowMs = Date.now();
    liveState.checkedAt = new Date(nowMs).toISOString();
    liveState.nextSyncAt = new Date(nowMs + 30000).toISOString();
    liveState.syncError = null;
    if (typeof broadcastSseState === 'function') broadcastSseState();
  } catch (err) {
    liveState.syncError = err.message;
  } finally {
    isSyncing = false;
  }
}

(async () => {
  await restoreFromGist();
  await runFullSync();
})();
setInterval(() => runFullSync(), 30 * 1000);

// ============================================================================
// HTTP Server + Server-Sent Events (Instant Push)
// ============================================================================
const sseClients = new Set();

function buildPublicState() {
  return {
    ...liveState,
    config: getPublicConfig(),
    persistence: {
      mode: persistenceMeta.mode,
      restoredAt: persistenceMeta.restoredAt,
      lastBackupAt: persistenceMeta.lastBackupAt,
      sseClients: sseClients.size
    },
    viewers: {
      countriesCount: liveState.viewers.totalCountries,
      totalViewers: liveState.viewers.totalViewers,
      countries: liveState.viewers.countries
    }
  };
}

function broadcastSseEvent(eventName, dataObj) {
  if (sseClients.size === 0) return;
  const payload = `event: ${eventName}\ndata: ${JSON.stringify(dataObj)}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(payload);
    } catch (e) {
      sseClients.delete(client);
    }
  }
}

function broadcastSseState() {
  broadcastSseEvent('state', buildPublicState());
}

setInterval(() => {
  for (const client of sseClients) {
    try {
      client.write(': keepalive\n\n');
    } catch (e) {
      sseClients.delete(client);
    }
  }
}, 20 * 1000);

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(payload));
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 2 * 1024 * 1024) reject(new Error('Payload too large'));
    });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Password'
    });
    return res.end();
  }

  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  let pathname = parsedUrl.pathname;

  if (pathname === '/api/stream') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*'
    });
    res.write(`event: state\ndata: ${JSON.stringify(buildPublicState())}\n\n`);
    sseClients.add(res);
    req.on('close', () => sseClients.delete(res));
    return;
  }

  if (pathname === '/api/state') {
    return sendJson(res, 200, buildPublicState());
  }

  if (pathname === '/api/auth-check' && req.method === 'POST') {
    if (!isAdminAuthorized(req)) {
      return sendJson(res, 401, { error: 'Incorrect admin password' });
    }
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === '/api/remote-command' && req.method === 'POST') {
    if (!isAdminAuthorized(req)) {
      return sendJson(res, 401, { error: 'Admin password required' });
    }
    try {
      const raw = await readRequestBody(req);
      const body = JSON.parse(raw || '{}');
      const allowed = new Set(['chartMode', 'cycleTheme', 'setTheme', 'triggerAlert', 'reloadScreens', 'audioCommand', 'setAutoPilot', 'discordRecap', 'testVictory']);
      if (!allowed.has(body.action)) {
        return sendJson(res, 400, { error: 'Unknown remote action' });
      }
      if (body.action === 'discordRecap') {
        if (!appConfig.discordWebhookUrl) {
          return sendJson(res, 400, { error: 'Save a Discord Webhook URL first' });
        }
        const top4 = liveState.portwatch?.top4 || [];
        const fields = top4.map((e, i) => ({
          name: `#${i + 1} ${e.name} — ${Number(e.score || 0).toFixed(1)}%`,
          value: `${e.reachedLabel} · ${e.gta?.fps ? `~${e.gta.fps} FPS · ` : ''}${Math.round((e.gta?.render || 0) * 100)}% Render`,
          inline: false
        }));
        sendDiscordWebhook(
          '🏆 GTA6PC PORT · Live Top-4 Race Standings',
          'Live PortWatch VI & GitHub progression snapshot from https://gta6pc-port-tracker.onrender.com',
          0xfacc15,
          fields
        );
        return sendJson(res, 200, { ok: true, postedDiscord: true, deliveredTo: sseClients.size });
      }
      if (body.action === 'triggerAlert' && body.useLiveLeader && liveState.portwatch?.top4?.[0]) {
        const l = liveState.portwatch.top4[0];
        body.alert = {
          type: 'LEADER',
          repo: 'PORTWATCH',
          repoLabel: l.name,
          eyebrow: 'NEW #1 LEADER ON PORTWATCH VI',
          headline: 'NEW #1!',
          bigNum: `${Number(l.score || 0).toFixed(1)}%`,
          title: l.summary || l.byline || `${l.name} leads PortWatch VI`,
          author: 'PortWatch VI',
          statPills: [
            { cls: 'pill-gold', text: '👑 RANK #1' },
            { cls: 'pill-cyan', text: `${Math.round((l.gta?.render || 0) * 100)}% RENDER` },
            ...(l.gta?.fps ? [{ cls: 'pill-green', text: `~${l.gta.fps} FPS` }] : [])
          ],
          sourceNote: 'Remote Control'
        };
      }
      if (body.action === 'triggerAlert' && body.alert && body.pushDiscord) {
        sendDiscordWebhook(
          `🚨 ${body.alert.headline || 'BREAKING'}: ${body.alert.repoLabel || 'GTA6PC PORT'}`,
          body.alert.title || 'Live broadcast update',
          0xff2a85
        );
      }
      broadcastSseEvent('remote', {
        action: body.action,
        mode: body.mode,
        theme: body.theme,
        command: body.command,
        enabled: body.enabled,
        alert: body.alert,
        ts: Date.now()
      });
      return sendJson(res, 200, { ok: true, deliveredTo: sseClients.size });
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (pathname === '/api/sync' && req.method === 'POST') {
    if (!isAdminAuthorized(req)) {
      return sendJson(res, 401, { error: 'Admin password required' });
    }
    await runFullSync(true);
    return sendJson(res, 200, { ok: true, checkedAt: liveState.checkedAt });
  }

  if (pathname === '/api/test-webhook' && req.method === 'POST') {
    if (!isAdminAuthorized(req)) {
      return sendJson(res, 401, { error: 'Admin password required' });
    }
    if (!appConfig.discordWebhookUrl) {
      return sendJson(res, 400, { error: 'Save a Discord Webhook URL first' });
    }
    sendDiscordWebhook(
      '🚀 GTA6PC PORT Webhook Test',
      'Discord webhook alerts are live! You will receive #1 changes, Top-4 new entries, and merged PRs here.',
      0xff2a85
    );
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === '/api/portwatch') {
    return sendJson(res, 200, liveState.portwatch || { top4: [], allRanked: [] });
  }

  if (pathname === '/api/youtube') {
    if (parsedUrl.searchParams.has('url') && !isAdminAuthorized(req)) {
      return sendJson(res, 401, { error: 'Admin password required to connect YouTube stream' });
    }
    const testUrl = parsedUrl.searchParams.get('url') || appConfig.youtubeUrl;
    try {
      const yt = await fetchYoutubeLiveStats(testUrl, Boolean(parsedUrl.searchParams.get('url')));
      if (!parsedUrl.searchParams.get('preview')) liveState.youtube = yt;
      return sendJson(res, 200, yt);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (pathname === '/api/config' && req.method === 'GET') {
    return sendJson(res, 200, getPublicConfig());
  }

  if (pathname === '/api/config' && req.method === 'POST') {
    if (!isAdminAuthorized(req)) {
      return sendJson(res, 401, { error: 'Invalid or missing admin password' });
    }
    try {
      const raw = await readRequestBody(req);
      const patch = JSON.parse(raw || '{}');
      for (const k of Object.keys(DEFAULT_CONFIG)) {
        if (k in patch) {
          if (k === 'discordWebhookUrl' && patch[k] === '') continue;
          appConfig[k] = patch[k];
        }
      }
      saveJsonFile(CONFIG_FILE, appConfig);
      if ('youtubeUrl' in patch) await refreshYoutube(true);
      broadcastSseState();
      return sendJson(res, 200, { config: getPublicConfig(), youtube: liveState.youtube });
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (pathname === '/api/viewer-ping' && req.method === 'POST') {
    try {
      const raw = await readRequestBody(req);
      const body = JSON.parse(raw || '{}');
      const sid = String(body.sessionId || '').slice(0, 64);
      const edgeGeo = String(req.headers['cf-ipcountry'] || req.headers['x-country-code'] || '').toUpperCase().slice(0, 2);
      const geoMap = {
        US: ['USA', '🇺🇸'], GB: ['UK', '🇬🇧'], IN: ['India', '🇮🇳'], RU: ['Russia', '🇷🇺'],
        BR: ['Brazil', '🇧🇷'], DE: ['Germany', '🇩🇪'], FR: ['France', '🇫🇷'], CA: ['Canada', '🇨🇦'],
        AU: ['Australia', '🇦🇺'], PL: ['Poland', '🇵🇱'], LV: ['Latvia', '🇱🇻'], BG: ['Bulgaria', '🇧🇬']
      };
      const useEdge = edgeGeo && edgeGeo !== 'XX' && edgeGeo !== 'T1';
      const code = useEdge ? edgeGeo : String(body.code || 'US').toUpperCase().slice(0, 2);
      const mapped = geoMap[code];
      const name = mapped ? mapped[0] : String(body.name || code || 'USA').slice(0, 24);
      const flag = mapped ? mapped[1] : String(body.flag || '🌐').slice(0, 8);
      const now = Date.now();
      for (const [k, v] of Object.entries(liveState.viewers.sessions)) {
        if (now - (v?.ts || 0) > 15 * 60 * 1000) delete liveState.viewers.sessions[k];
      }
      if (sid && !liveState.viewers.sessions[sid]) {
        const sKeys = Object.keys(liveState.viewers.sessions);
        if (sKeys.length >= 800) delete liveState.viewers.sessions[sKeys[0]];
        liveState.viewers.sessions[sid] = { code, ts: now };
        const existing = liveState.viewers.countries.find(c => c.code === code || c.name.toLowerCase() === name.toLowerCase());
        if (existing) existing.count += 1;
        else {
          liveState.viewers.countries.push({ code, name, flag, count: 1 });
          liveState.viewers.totalCountries += 1;
        }
        liveState.viewers.countries.sort((a, b) => b.count - a.count);
        liveState.viewers.totalViewers += 1;
      } else if (sid && liveState.viewers.sessions[sid]) {
        liveState.viewers.sessions[sid].ts = now;
      }
      return sendJson(res, 200, {
        countriesCount: liveState.viewers.totalCountries,
        totalViewers: liveState.viewers.totalViewers,
        countries: liveState.viewers.countries.slice(0, 6)
      });
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (pathname === '/api/vote' && req.method === 'POST') {
    try {
      const raw = await readRequestBody(req);
      const body = JSON.parse(raw || '{}');
      const ok = recordChatVote(body.target, String(body.author || 'Web Viewer').slice(0, 32));
      return sendJson(res, ok ? 200 : 400, { ok, chatPoll: buildChatPollSnapshot() });
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  if (pathname === '/api/health') {
    return sendJson(res, 200, {
      status: 'ok',
      uptime: process.uptime(),
      checkedAt: liveState.checkedAt,
      sseClients: sseClients.size,
      persistence: persistenceMeta.mode,
      lastGistBackupAt: persistenceMeta.lastBackupAt
    });
  }

  if (pathname === '/') pathname = '/index.html';
  if (pathname === '/remote') pathname = '/remote.html';
  if (pathname === '/check' || pathname === '/specs') pathname = '/check.html';
  const isAllowedAsset =
    pathname === '/index.html' ||
    pathname === '/remote.html' ||
    pathname === '/check.html' ||
    pathname === '/manifest.json' ||
    pathname.startsWith('/css/') ||
    pathname.startsWith('/js/') ||
    pathname.startsWith('/images/');
  const safePath = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '');
  const filePath = path.join(BASE_DIR, safePath);
  const relParts = safePath.split(path.sep).filter(Boolean);
  if (!isAllowedAsset || !filePath.startsWith(BASE_DIR) || relParts.some(p => p.startsWith('.'))) {
    res.writeHead(403);
    return res.end('Forbidden');
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404);
      return res.end('Not Found');
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Content-Length': stats.size,
      'Cache-Control': pathname.startsWith('/images/') ? 'public, max-age=86400' : 'no-cache',
      'Access-Control-Allow-Origin': '*'
    });
    fs.createReadStream(filePath).pipe(res);
  });
});

server.listen(PORT, () => {
  console.log(`GTA 6 PC Port Race Live Tracker running at http://localhost:${PORT}`);
  console.log(`OBS Broadcast Source: http://localhost:${PORT}/?obs=true`);
});
