const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const multer = require('multer');
const QRCode = require('qrcode');
const yts = require('yt-search');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const YOUTUBE_API_KEY = process.env.YOUTUBE_API_KEY || '';

const ROOT_DIR = __dirname;
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const MEDIA_DIR = path.join(ROOT_DIR, 'media');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');

// Ensure required directories exist
fs.mkdirSync(MEDIA_DIR, { recursive: true });
fs.mkdirSync(DATA_DIR, { recursive: true });

// Supported offline media extensions
const VIDEO_EXTS = new Set(['.mp4', '.webm', '.mkv', '.mov', '.m4v']);
const AUDIO_EXTS = new Set(['.mp3', '.m4a', '.wav', '.ogg', '.aac']);
const ALL_MEDIA_EXTS = new Set([...VIDEO_EXTS, ...AUDIO_EXTS]);

// ---------- Persistent JSON Store (Favorites, History, Playlists) ----------
const defaultStore = {
  favorites: [],
  history: [],
  playlists: [
    { id: 'pl-family', name: 'Tủ Nhạc Gia Đình', songs: [] },
    { id: 'pl-bolero', name: 'Bolero & Trữ Tình', songs: [] },
    { id: 'pl-party', name: 'Tiệc Vui Cuối Tuần', songs: [] }
  ]
};

function loadStore() {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      return {
        favorites: Array.isArray(parsed.favorites) ? parsed.favorites : [],
        history: Array.isArray(parsed.history) ? parsed.history : [],
        playlists: Array.isArray(parsed.playlists) && parsed.playlists.length
          ? parsed.playlists
          : defaultStore.playlists
      };
    }
  } catch (err) {
    console.error('[Store] Failed to load store.json:', err.message);
  }
  return JSON.parse(JSON.stringify(defaultStore));
}

let store = loadStore();

function saveStore() {
  try {
    fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), 'utf8');
  } catch (err) {
    console.error('[Store] Failed to save store.json:', err.message);
  }
}

function recordHistory(song) {
  if (!song || !song.id) return;
  const entry = {
    id: song.id,
    source: song.source,
    videoId: song.videoId || null,
    title: song.title,
    artist: song.artist || '',
    duration: song.duration || '',
    thumbnail: song.thumbnail || '',
    mediaUrl: song.mediaUrl || null,
    mediaType: song.mediaType || null,
    sungAt: Date.now()
  };
  store.history = [entry, ...store.history.filter((s) => s.id !== entry.id)].slice(0, 100);
  saveStore();
}

// ---------- Network Helper ----------
function getLanAddresses() {
  const interfaces = os.networkInterfaces();
  const addresses = [];
  for (const [name, nets] of Object.entries(interfaces)) {
    if (!nets) continue;
    for (const net of nets) {
      if (net.family === 'IPv4' && !net.internal && !net.address.startsWith('169.254.')) {
        addresses.push({ interface: name, address: net.address });
      }
    }
  }
  // Prefer typical Wi-Fi / LAN ranges (192.168.x.x, 10.x.x.x)
  addresses.sort((a, b) => {
    const score = (item) => {
      let s = 0;
      if (/wi-?fi|wlan|ethernet/i.test(item.interface)) s += 10;
      if (/vethernet|vmware|virtualbox|wsl|docker|tailscale/i.test(item.interface)) s -= 20;
      if (item.address.startsWith('192.168.')) s += 5;
      else if (item.address.startsWith('10.')) s += 3;
      return s;
    };
    return score(b) - score(a);
  });
  return addresses;
}

// ---------- Search Cache & In-Flight Deduplication ----------
const searchCache = new Map();
const inFlightSearches = new Map();
const CACHE_TTL_MS = 60 * 60 * 1000; // 60 minutes

function getCached(key) {
  const hit = searchCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    searchCache.delete(key);
    return null;
  }
  return hit.data;
}

function setCached(key, data) {
  if (searchCache.size > 500) {
    const oldestKey = searchCache.keys().next().value;
    searchCache.delete(oldestKey);
  }
  searchCache.set(key, { data, expiresAt: Date.now() + CACHE_TTL_MS });
}

// ---------- YouTube Search ----------
function buildSearchQuery(rawQuery, mode) {
  const q = String(rawQuery || '').trim();
  if (!q) return '';
  const lower = q.toLowerCase();
  const hasKaraoke = lower.includes('karaoke') || lower.includes('beat');

  switch (mode) {
    case 'tone_nam':
      return hasKaraoke ? `${q} tone nam` : `${q} karaoke tone nam`;
    case 'tone_nu':
      return hasKaraoke ? `${q} tone nữ` : `${q} karaoke tone nữ`;
    case 'song_ca':
      return hasKaraoke ? `${q} song ca` : `${q} karaoke song ca`;
    case 'remix':
      return hasKaraoke ? `${q} nhạc sống remix` : `${q} karaoke nhạc sống remix`;
    case 'original':
      return q;
    case 'karaoke':
    default:
      return hasKaraoke ? q : `${q} karaoke`;
  }
}

async function searchYouTubeApi(query, limit = 24) {
  const url = new URL('https://www.googleapis.com/youtube/v3/search');
  url.searchParams.set('part', 'snippet');
  url.searchParams.set('type', 'video');
  url.searchParams.set('videoEmbeddable', 'true');
  url.searchParams.set('maxResults', String(Math.min(limit, 30)));
  url.searchParams.set('q', query);
  url.searchParams.set('key', YOUTUBE_API_KEY);

  const res = await fetch(url);
  if (!res.ok) throw new Error(`YouTube API HTTP ${res.status}`);
  const data = await res.json();
  return (data.items || []).map((item) => ({
    id: `yt:${item.id.videoId}`,
    source: 'youtube',
    videoId: item.id.videoId,
    title: item.snippet.title,
    artist: item.snippet.channelTitle || 'YouTube Karaoke',
    duration: '',
    views: 0,
    thumbnail:
      item.snippet.thumbnails?.high?.url ||
      item.snippet.thumbnails?.medium?.url ||
      `https://i.ytimg.com/vi/${item.id.videoId}/hqdefault.jpg`
  }));
}

function parseDurationToSeconds(dur) {
  if (!dur) return 0;
  const parts = String(dur).split(':').map((n) => parseInt(n, 10));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

// Ultra-fast YouTube InnerTube JSON search (5-8x faster than HTML scraping on Render Free 0.1 CPU)
async function searchYouTubeInnerTube(query, limit = 24) {
  const res = await fetch('https://www.youtube.com/youtubei/v1/search?prettyPrint=false', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
    },
    body: JSON.stringify({
      context: {
        client: {
          clientName: 'WEB',
          clientVersion: '2.20241001.00.00',
          hl: 'vi',
          gl: 'VN'
        }
      },
      query
    }),
    signal: AbortSignal.timeout(7000)
  });

  if (!res.ok) throw new Error(`InnerTube HTTP ${res.status}`);
  const data = await res.json();
  const sections =
    data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
  const results = [];

  for (const sec of sections) {
    const items = sec?.itemSectionRenderer?.contents || [];
    for (const item of items) {
      const v = item?.videoRenderer;
      if (!v || !v.videoId) continue;
      const title = v.title?.runs?.map((r) => r.text).join('') || v.title?.simpleText || '';
      if (!title) continue;
      const duration = v.lengthText?.simpleText || '';
      const artist = v.ownerText?.runs?.[0]?.text || v.longBylineText?.runs?.[0]?.text || 'YouTube Karaoke';
      results.push({
        id: `yt:${v.videoId}`,
        source: 'youtube',
        videoId: v.videoId,
        title,
        artist,
        duration,
        seconds: parseDurationToSeconds(duration),
        views: 0,
        thumbnail: `https://i.ytimg.com/vi/${v.videoId}/mqdefault.jpg`
      });
      if (results.length >= limit) break;
    }
    if (results.length >= limit) break;
  }

  return results;
}

async function searchYouTube(query, limit = 24) {
  const cacheKey = `yt::${query.toLowerCase()}::${limit}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  if (inFlightSearches.has(cacheKey)) {
    return inFlightSearches.get(cacheKey);
  }

  const promise = (async () => {
    let results = [];
    if (YOUTUBE_API_KEY) {
      try {
        results = await searchYouTubeApi(query, limit);
      } catch (err) {
        console.warn('[YouTube API] Falling back:', err.message);
      }
    }

    if (!results.length) {
      try {
        results = await searchYouTubeInnerTube(query, limit);
      } catch (err) {
        console.warn('[InnerTube] Falling back to yt-search:', err.message);
      }
    }

    if (!results.length) {
      const r = await yts(query);
      results = (r.videos || []).slice(0, limit).map((v) => ({
        id: `yt:${v.videoId}`,
        source: 'youtube',
        videoId: v.videoId,
        title: v.title,
        artist: v.author?.name || 'YouTube Karaoke',
        duration: v.timestamp || '',
        seconds: v.seconds || 0,
        views: v.views || 0,
        thumbnail: `https://i.ytimg.com/vi/${v.videoId}/mqdefault.jpg`
      }));
    }

    setCached(cacheKey, results);
    return results;
  })();

  inFlightSearches.set(cacheKey, promise);
  try {
    return await promise;
  } finally {
    inFlightSearches.delete(cacheKey);
  }
}

// Curated karaoke categories for instant home discovery
const CATEGORY_QUERIES = {
  trending: 'karaoke beat chuẩn nhạc trẻ bolero hay nhất',
  nhactre: 'karaoke nhạc trẻ việt nam hot beat chuẩn',
  bolero: 'karaoke bolero trữ tình chọn lọc beat chuẩn',
  remix: 'karaoke nhạc sống remix sôi động gia đình',
  songca: 'karaoke song ca nam nữ hay nhất',
  nhacdo: 'karaoke nhạc đỏ quê hương đất nước beat chuẩn',
  nhacngoai: 'karaoke english popular hits lyrics',
  thieunhi: 'karaoke nhạc thiếu nhi vui nhộn có lời'
};

// ---------- Local / Offline Songs Scanner ----------
function scanLocalMedia() {
  const results = [];
  function walk(dir, relPrefix = '') {
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const fullPath = path.join(dir, entry.name);
      const relPath = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        walk(fullPath, relPath);
      } else {
        const ext = path.extname(entry.name).toLowerCase();
        if (!ALL_MEDIA_EXTS.has(ext)) continue;
        let stats;
        try {
          stats = fs.statSync(fullPath);
        } catch {
          continue;
        }
        const baseName = path.basename(entry.name, ext);
        const isVideo = VIDEO_EXTS.has(ext);
        const encoded = Buffer.from(relPath, 'utf8').toString('base64url');
        results.push({
          id: `local:${encoded}`,
          source: 'local',
          relPath,
          title: baseName.replace(/[_-]+/g, ' ').trim(),
          artist: isVideo ? 'Video Offline (Máy tính)' : 'Nhạc Offline (MP3)',
          duration: formatFileSize(stats.size),
          mediaType: isVideo ? 'video' : 'audio',
          mediaUrl: `/api/media/${encoded}`,
          thumbnail: '',
          size: stats.size,
          mtime: stats.mtimeMs
        });
      }
    }
  }
  walk(MEDIA_DIR);
  results.sort((a, b) => a.title.localeCompare(b.title, 'vi'));
  return results;
}

function formatFileSize(bytes) {
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const map = {
    '.mp4': 'video/mp4',
    '.m4v': 'video/mp4',
    '.webm': 'video/webm',
    '.mkv': 'video/x-matroska',
    '.mov': 'video/quicktime',
    '.mp3': 'audio/mpeg',
    '.m4a': 'audio/mp4',
    '.wav': 'audio/wav',
    '.ogg': 'audio/ogg',
    '.aac': 'audio/aac'
  };
  return map[ext] || 'application/octet-stream';
}

function normalizeText(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

// ---------- Express Setup ----------
const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' },
  pingInterval: 15000,
  pingTimeout: 30000,
  connectionStateRecovery: {
    maxDisconnectionDuration: 2 * 60 * 1000,
    skipMiddlewares: true
  }
});

app.use(cors());
app.use(express.json({ limit: '2mb' }));
app.use(express.static(PUBLIC_DIR));

// Multer setup for uploading offline karaoke files
const uploadStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, MEDIA_DIR),
  filename: (_req, file, cb) => {
    // Fix UTF-8 filename encoding from multipart headers
    const original = Buffer.from(file.originalname, 'latin1').toString('utf8');
    const ext = path.extname(original).toLowerCase();
    const base = path.basename(original, ext).replace(/[<>:"/\\|?*]/g, '').trim() || `karaoke-${Date.now()}`;
    const safeName = `${base}${ext}`;
    cb(null, safeName);
  }
});

const upload = multer({
  storage: uploadStorage,
  limits: { fileSize: 500 * 1024 * 1024 }, // up to 500MB per karaoke video
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ALL_MEDIA_EXTS.has(ext)) cb(null, true);
    else cb(new Error('Chỉ hỗ trợ định dạng video/nhạc (.mp4, .webm, .mkv, .mov, .mp3, .m4a, .wav)'));
  }
});

// Lightweight keep-alive & health endpoint (keeps Render awake while TV/Yuho are open)
app.get('/api/ping', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ ok: true, ts: Date.now() });
});

// ---------- REST API Routes ----------
app.get('/api/info', (req, res) => {
  const lan = getLanAddresses();
  const primaryIp = lan[0]?.address || 'localhost';
  const isLocalHost =
    req.hostname === 'localhost' ||
    req.hostname === '127.0.0.1' ||
    /^\d+\.\d+\.\d+\.\d+$/.test(req.hostname);

  const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const lanUrl = `http://${primaryIp}:${PORT}`;
  const publicUrl = isLocalHost ? lanUrl : `${protocol}://${req.get('host')}`;

  res.json({
    appName: 'Karaoke Gia Đình',
    port: PORT,
    lanAddresses: lan,
    lanUrl,
    publicUrl,
    localSongsCount: scanLocalMedia().length,
    activeRooms: rooms.size,
    hasYoutubeApiKey: Boolean(YOUTUBE_API_KEY)
  });
});

app.get('/api/autocomplete', async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) return res.json({ suggestions: [] });
  const cacheKey = `ac::${q.toLowerCase()}`;
  const cached = getCached(cacheKey);
  if (cached) return res.json({ suggestions: cached });

  try {
    const url = `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&hl=vi&gl=VN&q=${encodeURIComponent(q)}`;
    const r = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(3000)
    });
    if (!r.ok) return res.json({ suggestions: [] });
    const data = await r.json();
    const raw = Array.isArray(data?.[1]) ? data[1] : [];

    // Deduplicate near-identical entries (keep clean readable Vietnamese suggestions)
    const seen = new Set();
    const cleaned = [];
    for (const item of raw) {
      const text = String(item || '').trim();
      if (!text) continue;
      const baseKey = normalizeText(text).replace(/\bkaraoke\b/g, '').replace(/\s+/g, ' ').trim();
      if (!baseKey || seen.has(baseKey)) continue;
      seen.add(baseKey);
      cleaned.push(text);
      if (cleaned.length >= 7) break;
    }

    setCached(cacheKey, cleaned);
    res.json({ suggestions: cleaned });
  } catch {
    res.json({ suggestions: [] });
  }
});

app.get('/api/search', async (req, res) => {
  try {
    const rawQuery = String(req.query.q || '').trim();
    const mode = String(req.query.mode || 'karaoke');
    const source = String(req.query.source || 'all'); // all | youtube | local
    const limit = Math.min(Number(req.query.limit) || 14, 30);

    let localResults = [];
    if (source === 'all' || source === 'local') {
      const allLocal = scanLocalMedia();
      if (!rawQuery) {
        localResults = allLocal;
      } else {
        const needle = normalizeText(rawQuery);
        localResults = allLocal.filter((s) => normalizeText(s.title).includes(needle));
      }
    }

    let youtubeResults = [];
    let youtubeError = null;
    if ((source === 'all' || source === 'youtube') && rawQuery) {
      const searchQuery = buildSearchQuery(rawQuery, mode);
      try {
        youtubeResults = await searchYouTube(searchQuery, limit);
      } catch (err) {
        console.error('[Search] YouTube search failed:', err.message);
        youtubeError = 'Không thể kết nối YouTube (hãy kiểm tra kết nối Internet). Nhạc Offline vẫn hoạt động bình thường.';
      }
    }

    res.json({
      query: rawQuery,
      effectiveQuery: rawQuery ? buildSearchQuery(rawQuery, mode) : '',
      mode,
      youtube: youtubeResults,
      local: localResults,
      youtubeError
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/suggestions', async (req, res) => {
  const category = String(req.query.category || 'trending');
  if (category === 'local') {
    return res.json({ category, songs: scanLocalMedia() });
  }
  const query = CATEGORY_QUERIES[category] || CATEGORY_QUERIES.trending;
  try {
    const raw = await searchYouTube(query, 32);
    // Keep real single karaoke songs (1–10 mins) and skip 1-hour compilation mixes
    const filtered = raw.filter((s) => !s.seconds || (s.seconds >= 60 && s.seconds <= 600));
    res.json({ category, songs: (filtered.length ? filtered : raw).slice(0, 20) });
  } catch (err) {
    res.status(502).json({
      category,
      songs: [],
      error: 'Không tải được gợi ý từ YouTube. Kiểm tra kết nối mạng nhé!'
    });
  }
});

app.get('/api/local-songs', (_req, res) => {
  res.json({ songs: scanLocalMedia(), mediaDir: MEDIA_DIR });
});

app.post('/api/local-songs/upload', (req, res) => {
  upload.array('files', 20)(req, res, (err) => {
    if (err) {
      return res.status(400).json({ error: err.message });
    }
    const uploaded = (req.files || []).map((f) => f.filename);
    res.json({ ok: true, uploaded, songs: scanLocalMedia() });
  });
});

app.delete('/api/local-songs/:encoded', (req, res) => {
  try {
    const relPath = Buffer.from(req.params.encoded, 'base64url').toString('utf8');
    const resolved = path.resolve(MEDIA_DIR, relPath);
    if (!resolved.startsWith(path.resolve(MEDIA_DIR) + path.sep)) {
      return res.status(403).json({ error: 'Đường dẫn không hợp lệ' });
    }
    if (!fs.existsSync(resolved)) {
      return res.status(404).json({ error: 'Không tìm thấy file' });
    }
    fs.unlinkSync(resolved);
    res.json({ ok: true, songs: scanLocalMedia() });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Stream local media with HTTP Range support (essential for iPad Safari seeking)
app.get('/api/media/:encoded', (req, res) => {
  try {
    const relPath = Buffer.from(req.params.encoded, 'base64url').toString('utf8');
    const resolved = path.resolve(MEDIA_DIR, relPath);
    if (!resolved.startsWith(path.resolve(MEDIA_DIR) + path.sep)) {
      return res.status(403).send('Forbidden');
    }
    if (!fs.existsSync(resolved)) {
      return res.status(404).send('File not found');
    }

    const stat = fs.statSync(resolved);
    const fileSize = stat.size;
    const contentType = getMimeType(resolved);
    const range = req.headers.range;

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : Math.min(start + 2 * 1024 * 1024 - 1, fileSize - 1);
      if (isNaN(start) || start >= fileSize || end >= fileSize || start > end) {
        res.status(416).set('Content-Range', `bytes */${fileSize}`).end();
        return;
      }
      const chunkSize = end - start + 1;
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize,
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=3600'
      });
      fs.createReadStream(resolved, { start, end }).pipe(res);
    } else {
      res.writeHead(200, {
        'Content-Length': fileSize,
        'Content-Type': contentType,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'public, max-age=3600'
      });
      fs.createReadStream(resolved).pipe(res);
    }
  } catch (err) {
    res.status(500).send(err.message);
  }
});

app.get('/api/qrcode', async (req, res) => {
  const text = String(req.query.text || '').trim();
  if (!text) return res.status(400).json({ error: 'Missing text' });
  try {
    const dataUrl = await QRCode.toDataURL(text, {
      width: 320,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' }
    });
    res.json({ dataUrl, text });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Favorites
app.get('/api/favorites', (_req, res) => res.json({ favorites: store.favorites }));

app.post('/api/favorites', (req, res) => {
  const song = req.body?.song;
  if (!song || !song.id) return res.status(400).json({ error: 'Thiếu thông tin bài hát' });
  const exists = store.favorites.some((s) => s.id === song.id);
  if (exists) {
    store.favorites = store.favorites.filter((s) => s.id !== song.id);
  } else {
    store.favorites.unshift({
      id: song.id,
      source: song.source,
      videoId: song.videoId || null,
      title: song.title,
      artist: song.artist || '',
      duration: song.duration || '',
      thumbnail: song.thumbnail || '',
      mediaUrl: song.mediaUrl || null,
      mediaType: song.mediaType || null,
      savedAt: Date.now()
    });
  }
  saveStore();
  io.emit('library:favorites', store.favorites);
  res.json({ favorited: !exists, favorites: store.favorites });
});

// History
app.get('/api/history', (_req, res) => res.json({ history: store.history }));

app.delete('/api/history', (_req, res) => {
  store.history = [];
  saveStore();
  res.json({ ok: true, history: [] });
});

// Playlists
app.get('/api/playlists', (_req, res) => res.json({ playlists: store.playlists }));

app.post('/api/playlists', (req, res) => {
  const name = String(req.body?.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Vui lòng nhập tên danh sách' });
  const pl = { id: `pl-${crypto.randomBytes(4).toString('hex')}`, name, songs: [] };
  store.playlists.push(pl);
  saveStore();
  res.json({ playlist: pl, playlists: store.playlists });
});

app.post('/api/playlists/:id/songs', (req, res) => {
  const pl = store.playlists.find((p) => p.id === req.params.id);
  const song = req.body?.song;
  if (!pl) return res.status(404).json({ error: 'Không tìm thấy danh sách' });
  if (!song || !song.id) return res.status(400).json({ error: 'Thiếu bài hát' });
  if (!pl.songs.some((s) => s.id === song.id)) {
    pl.songs.push({
      id: song.id,
      source: song.source,
      videoId: song.videoId || null,
      title: song.title,
      artist: song.artist || '',
      duration: song.duration || '',
      thumbnail: song.thumbnail || '',
      mediaUrl: song.mediaUrl || null,
      mediaType: song.mediaType || null
    });
    saveStore();
  }
  res.json({ playlist: pl, playlists: store.playlists });
});

app.delete('/api/playlists/:id/songs/:songId', (req, res) => {
  const pl = store.playlists.find((p) => p.id === req.params.id);
  if (!pl) return res.status(404).json({ error: 'Không tìm thấy danh sách' });
  const songId = decodeURIComponent(req.params.songId);
  pl.songs = pl.songs.filter((s) => s.id !== songId);
  saveStore();
  res.json({ playlist: pl, playlists: store.playlists });
});

app.delete('/api/playlists/:id', (req, res) => {
  store.playlists = store.playlists.filter((p) => p.id !== req.params.id);
  saveStore();
  res.json({ playlists: store.playlists });
});

// ---------- Real-Time Karaoke Rooms (Socket.IO) ----------
const rooms = new Map();

function sanitizeRoomCode(code) {
  const cleaned = String(code || 'HOME')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
  return cleaned || 'HOME';
}

function getOrCreateRoom(rawCode) {
  const code = sanitizeRoomCode(rawCode);
  if (!rooms.has(code)) {
    rooms.set(code, {
      code,
      currentSong: null,
      queue: [],
      playback: {
        isPlaying: false,
        volume: 85,
        isMuted: false,
        currentTime: 0,
        duration: 0,
        playbackRate: 1,
        quality: '240p',
        updatedAt: Date.now()
      },
      devices: new Map(), // socketId -> { name, role }
      createdAt: Date.now()
    });
  }
  return rooms.get(code);
}

function serializeRoom(room) {
  const devices = [];
  for (const [id, info] of room.devices.entries()) {
    devices.push({ id, ...info });
  }
  return {
    code: room.code,
    currentSong: room.currentSong,
    queue: room.queue,
    playback: room.playback,
    devices
  };
}

function broadcastRoom(room) {
  io.to(`room:${room.code}`).emit('room:state', serializeRoom(room));
}

function makeQueueItem(song, addedBy = 'Thành viên') {
  return {
    uid: crypto.randomBytes(6).toString('hex'),
    id: song.id,
    source: song.source || 'youtube',
    videoId: song.videoId || null,
    title: song.title || 'Bài hát Karaoke',
    artist: song.artist || '',
    duration: song.duration || '',
    thumbnail: song.thumbnail || '',
    mediaUrl: song.mediaUrl || null,
    mediaType: song.mediaType || null,
    addedBy,
    addedAt: Date.now()
  };
}

function advanceToNextSong(room) {
  if (room.currentSong) {
    recordHistory(room.currentSong);
  }
  if (room.queue.length > 0) {
    room.currentSong = room.queue.shift();
    room.playback.isPlaying = true;
    room.playback.currentTime = 0;
    room.playback.duration = 0;
    room.playback.updatedAt = Date.now();
  } else {
    room.currentSong = null;
    room.playback.isPlaying = false;
    room.playback.currentTime = 0;
    room.playback.duration = 0;
    room.playback.updatedAt = Date.now();
  }
  broadcastRoom(room);
  io.to(`room:${room.code}`).emit('player:command', { type: 'loadCurrent' });
}

io.on('connection', (socket) => {
  let currentRoomCode = null;

  socket.on('room:join', ({ roomCode, deviceName, role } = {}) => {
    const code = sanitizeRoomCode(roomCode);
    if (currentRoomCode && currentRoomCode !== code) {
      const prev = rooms.get(currentRoomCode);
      if (prev) {
        prev.devices.delete(socket.id);
        socket.leave(`room:${currentRoomCode}`);
        broadcastRoom(prev);
      }
    }

    const room = getOrCreateRoom(code);
    const name = String(deviceName || 'Thiết bị').slice(0, 30);
    const nextRole = role || 'ipad';
    const existing = room.devices.get(socket.id);
    const unchanged = existing && existing.name === name && existing.role === nextRole && currentRoomCode === code;

    currentRoomCode = code;
    room.devices.set(socket.id, { name, role: nextRole });
    socket.join(`room:${code}`);

    // If re-syncing the exact same device, reply only to that device so the TV isn't disturbed while singing
    if (unchanged) {
      socket.emit('room:state', serializeRoom(room));
    } else {
      broadcastRoom(room);
    }
  });

  socket.on('queue:add', ({ song, priority = false, addedBy } = {}) => {
    if (!currentRoomCode || !song) return;
    const room = getOrCreateRoom(currentRoomCode);
    const device = room.devices.get(socket.id);
    const item = makeQueueItem(song, addedBy || device?.name || 'Gia đình');

    if (!room.currentSong) {
      room.currentSong = item;
      room.playback.isPlaying = true;
      room.playback.currentTime = 0;
      room.playback.duration = 0;
      room.playback.updatedAt = Date.now();
      broadcastRoom(room);
      io.to(`room:${room.code}`).emit('player:command', { type: 'loadCurrent' });
    } else if (priority) {
      room.queue.unshift(item);
      broadcastRoom(room);
    } else {
      room.queue.push(item);
      broadcastRoom(room);
    }

    io.to(`room:${room.code}`).emit('room:toast', {
      message: priority
        ? `⚡ ${item.addedBy} ưu tiên: ${item.title}`
        : `🎤 ${item.addedBy} đã chọn: ${item.title}`
    });
  });

  socket.on('queue:playNow', ({ song, addedBy } = {}) => {
    if (!currentRoomCode || !song) return;
    const room = getOrCreateRoom(currentRoomCode);
    const device = room.devices.get(socket.id);
    const item = makeQueueItem(song, addedBy || device?.name || 'Gia đình');
    if (room.currentSong) {
      recordHistory(room.currentSong);
    }
    room.currentSong = item;
    room.playback.isPlaying = true;
    room.playback.currentTime = 0;
    room.playback.duration = 0;
    room.playback.updatedAt = Date.now();
    broadcastRoom(room);
    io.to(`room:${room.code}`).emit('player:command', { type: 'loadCurrent' });
    io.to(`room:${room.code}`).emit('room:toast', {
      message: `▶️ Phát ngay: ${item.title}`
    });
  });

  socket.on('queue:prioritize', ({ uid } = {}) => {
    if (!currentRoomCode || !uid) return;
    const room = getOrCreateRoom(currentRoomCode);
    const idx = room.queue.findIndex((s) => s.uid === uid);
    if (idx > 0) {
      const [item] = room.queue.splice(idx, 1);
      room.queue.unshift(item);
      broadcastRoom(room);
      io.to(`room:${room.code}`).emit('room:toast', {
        message: `⬆️ Đã đẩy "${item.title}" lên hát tiếp theo`
      });
    }
  });

  socket.on('queue:playQueuedNow', ({ uid } = {}) => {
    if (!currentRoomCode || !uid) return;
    const room = getOrCreateRoom(currentRoomCode);
    const idx = room.queue.findIndex((s) => s.uid === uid);
    if (idx !== -1) {
      if (room.currentSong) recordHistory(room.currentSong);
      const [item] = room.queue.splice(idx, 1);
      room.currentSong = item;
      room.playback.isPlaying = true;
      room.playback.currentTime = 0;
      room.playback.duration = 0;
      room.playback.updatedAt = Date.now();
      broadcastRoom(room);
      io.to(`room:${room.code}`).emit('player:command', { type: 'loadCurrent' });
    }
  });

  socket.on('queue:remove', ({ uid } = {}) => {
    if (!currentRoomCode || !uid) return;
    const room = getOrCreateRoom(currentRoomCode);
    room.queue = room.queue.filter((s) => s.uid !== uid);
    broadcastRoom(room);
  });

  socket.on('queue:clear', () => {
    if (!currentRoomCode) return;
    const room = getOrCreateRoom(currentRoomCode);
    room.queue = [];
    broadcastRoom(room);
    io.to(`room:${room.code}`).emit('room:toast', { message: '🗑️ Đã xóa toàn bộ danh sách chờ' });
  });

  socket.on('queue:addMany', ({ songs = [], addedBy } = {}) => {
    if (!currentRoomCode || !Array.isArray(songs) || !songs.length) return;
    const room = getOrCreateRoom(currentRoomCode);
    const device = room.devices.get(socket.id);
    const who = addedBy || device?.name || 'Gia đình';
    const items = songs.map((s) => makeQueueItem(s, who));
    const wasEmpty = !room.currentSong;
    if (wasEmpty) {
      room.currentSong = items.shift();
      room.playback.isPlaying = true;
      room.playback.currentTime = 0;
    }
    room.queue.push(...items);
    broadcastRoom(room);
    if (wasEmpty) {
      io.to(`room:${room.code}`).emit('player:command', { type: 'loadCurrent' });
    }
    io.to(`room:${room.code}`).emit('room:toast', {
      message: `🎶 Đã thêm ${songs.length} bài vào hàng đợi`
    });
  });

  socket.on('player:next', () => {
    if (!currentRoomCode) return;
    const room = getOrCreateRoom(currentRoomCode);
    advanceToNextSong(room);
  });

  socket.on('player:ended', ({ uid } = {}) => {
    if (!currentRoomCode) return;
    const room = getOrCreateRoom(currentRoomCode);
    // Avoid double-advancing when multiple players exist
    if (room.currentSong && (!uid || room.currentSong.uid === uid)) {
      advanceToNextSong(room);
    }
  });

  socket.on('player:replay', () => {
    if (!currentRoomCode) return;
    const room = getOrCreateRoom(currentRoomCode);
    room.playback.currentTime = 0;
    room.playback.isPlaying = true;
    room.playback.updatedAt = Date.now();
    broadcastRoom(room);
    io.to(`room:${room.code}`).emit('player:command', { type: 'replay' });
  });

  socket.on('player:togglePlay', () => {
    if (!currentRoomCode) return;
    const room = getOrCreateRoom(currentRoomCode);
    room.playback.isPlaying = !room.playback.isPlaying;
    room.playback.updatedAt = Date.now();
    broadcastRoom(room);
    io.to(`room:${room.code}`).emit('player:command', {
      type: room.playback.isPlaying ? 'play' : 'pause'
    });
  });

  socket.on('player:seek', ({ seconds } = {}) => {
    if (!currentRoomCode || typeof seconds !== 'number') return;
    const room = getOrCreateRoom(currentRoomCode);
    room.playback.currentTime = Math.max(0, seconds);
    room.playback.updatedAt = Date.now();
    io.to(`room:${room.code}`).emit('player:command', { type: 'seek', seconds: room.playback.currentTime });
    broadcastRoom(room);
  });

  socket.on('player:volume', ({ volume } = {}) => {
    if (!currentRoomCode || typeof volume !== 'number') return;
    const room = getOrCreateRoom(currentRoomCode);
    room.playback.volume = Math.max(0, Math.min(100, Math.round(volume)));
    if (room.playback.volume > 0) room.playback.isMuted = false;
    room.playback.updatedAt = Date.now();
    io.to(`room:${room.code}`).emit('player:command', { type: 'volume', volume: room.playback.volume });
    broadcastRoom(room);
  });

  socket.on('player:mute', () => {
    if (!currentRoomCode) return;
    const room = getOrCreateRoom(currentRoomCode);
    room.playback.isMuted = !room.playback.isMuted;
    room.playback.updatedAt = Date.now();
    io.to(`room:${room.code}`).emit('player:command', { type: 'mute', isMuted: room.playback.isMuted });
    broadcastRoom(room);
  });

  socket.on('player:rate', ({ rate } = {}) => {
    if (!currentRoomCode || typeof rate !== 'number') return;
    const room = getOrCreateRoom(currentRoomCode);
    room.playback.playbackRate = Math.max(0.75, Math.min(1.25, rate));
    io.to(`room:${room.code}`).emit('player:command', { type: 'rate', rate: room.playback.playbackRate });
    broadcastRoom(room);
  });

  socket.on('player:quality', ({ quality } = {}) => {
    if (!currentRoomCode) return;
    const allowed = ['240p', '360p', '480p', '720p'];
    if (!allowed.includes(quality)) return;
    const room = getOrCreateRoom(currentRoomCode);
    room.playback.quality = quality;
    room.playback.updatedAt = Date.now();
    io.to(`room:${room.code}`).emit('player:command', { type: 'quality', quality });
    broadcastRoom(room);
    const label = quality === '240p' ? '240p (Cực nhẹ)' : quality === '360p' ? '360p (Siêu mượt)' : quality === '480p' ? '480p (Mượt)' : '720p (HD)';
    io.to(`room:${room.code}`).emit('room:toast', { message: `📺 Chất lượng TV: ${label}` });
  });

  socket.on('player:syncProgress', ({ currentTime, duration, isPlaying } = {}) => {
    if (!currentRoomCode) return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    if (typeof currentTime === 'number' && isFinite(currentTime)) room.playback.currentTime = currentTime;
    if (typeof duration === 'number' && isFinite(duration)) room.playback.duration = duration;
    if (typeof isPlaying === 'boolean') room.playback.isPlaying = isPlaying;
    room.playback.updatedAt = Date.now();
    socket.to(`room:${room.code}`).emit('player:progress', room.playback);
  });

  socket.on('cheer:send', ({ emoji, label, sender } = {}) => {
    if (!currentRoomCode) return;
    const room = rooms.get(currentRoomCode);
    const device = room?.devices.get(socket.id);
    io.to(`room:${currentRoomCode}`).emit('cheer:burst', {
      emoji: String(emoji || '👏').slice(0, 8),
      label: String(label || '').slice(0, 30),
      sender: String(sender || device?.name || 'Gia đình').slice(0, 30),
      ts: Date.now()
    });
  });

  socket.on('disconnect', () => {
    if (!currentRoomCode) return;
    const room = rooms.get(currentRoomCode);
    if (room) {
      room.devices.delete(socket.id);
      broadcastRoom(room);
    }
  });
});

// Ultra-light dedicated TV endpoint with true viewport-based YouTube resolution cap
const DEFAULT_FAMILY_ROOM = sanitizeRoomCode(process.env.DEFAULT_ROOM || 'GD88');
const TV_VIEWPORT_WIDTHS = { '240p': '214', '360p': '320', '480p': '426', '720p': '640' };
const tvHtmlTemplate = fs.readFileSync(path.join(PUBLIC_DIR, 'tv.html'), 'utf8');

app.get('/tv', (req, res) => {
  const roomCode = sanitizeRoomCode(req.query.room || DEFAULT_FAMILY_ROOM);
  const room = rooms.get(roomCode);
  const requestedQ = String(req.query.q || room?.playback?.quality || '240p');
  const quality = TV_VIEWPORT_WIDTHS[requestedQ] ? requestedQ : '240p';
  const viewportWidth = TV_VIEWPORT_WIDTHS[quality];
  const html = tvHtmlTemplate
    .replace(/__TV_VIEWPORT_WIDTH__/g, viewportWidth)
    .replace(/__TV_ROOM__/g, roomCode)
    .replace(/__TV_QUALITY__/g, quality);
  res.set('Cache-Control', 'no-store');
  res.type('html').send(html);
});
app.get(['/yuho', '/remote', '/r', '/m'], (_req, res) => {
  res.redirect(`/?mode=remote&room=${DEFAULT_FAMILY_ROOM}`);
});
app.get('/apk', (_req, res) => {
  res.redirect('https://github.com/ffawfsgsegse/karaoke-gia-dinh/releases/download/tv-latest/karaoke-tv.apk');
});

// Fallback to index.html for SPA/deep links
app.get('*', (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

// Prevent any unexpected single-request error from crashing the server process
process.on('uncaughtException', (err) => {
  console.error('[Process] Uncaught exception:', err);
});
process.on('unhandledRejection', (err) => {
  console.error('[Process] Unhandled rejection:', err);
});

server.listen(PORT, HOST, () => {
  const lan = getLanAddresses();
  console.log('\n======================================================');
  console.log('  🎤 KARAOKE GIA ĐÌNH — ĐÃ SẴN SÀNG!');
  console.log('======================================================');
  console.log(`  💻 Trên máy tính này : http://localhost:${PORT}`);
  if (lan.length) {
    console.log(`  📱 Trên iPad / TV    : http://${lan[0].address}:${PORT}`);
    if (lan.length > 1) {
      lan.slice(1).forEach((l) => {
        console.log(`     (Mạng khác)       : http://${l.address}:${PORT} (${l.interface})`);
      });
    }
  }
  console.log(`  📂 Thư mục nhạc Offline: ${MEDIA_DIR}`);
  console.log('======================================================\n');

  // Pre-warm default trending karaoke list so opening Yuho loads instantly (~100ms)
  searchYouTube(CATEGORY_QUERIES.trending, 32).catch(() => {});
  setInterval(() => {
    searchYouTube(CATEGORY_QUERIES.trending, 32).catch(() => {});
  }, 45 * 60 * 1000);
});
