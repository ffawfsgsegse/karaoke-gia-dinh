/* =========================================================================
   Karaoke Gia Đình — SmartK Landscape KTV Controller (60fps Lite Engine)
   ========================================================================= */

(function () {
  'use strict';

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function normalizeVi(str) {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase();
  }

  function defaultDeviceName() {
    const ua = navigator.userAgent || '';
    if (/iPad/i.test(ua)) return 'iPad Gia Đình';
    if (/Android/i.test(ua)) return 'Yuho Karaoke';
    return 'Máy tính';
  }

  // ---------- Persistent Family Frequently-Sung Songs (~25KB max) ----------
  const FAMILY_TOP_KEY = 'karaoke_family_top_v1';
  const FAMILY_TOP_MAX = 100;

  function loadFamilyTopSongs() {
    try {
      const arr = JSON.parse(localStorage.getItem(FAMILY_TOP_KEY) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }

  function saveFamilyTopSongs(list) {
    try {
      localStorage.setItem(FAMILY_TOP_KEY, JSON.stringify(list.slice(0, FAMILY_TOP_MAX)));
    } catch {}
  }

  function recordFamilyTopSong(song) {
    if (!song || !song.id) return;
    const list = loadFamilyTopSongs();
    const existing = list.find((s) => s.id === song.id);
    if (existing) {
      existing.count = (existing.count || 1) + 1;
      existing.lastSungAt = Date.now();
      if (song.title) existing.title = song.title;
      if (song.thumbnail) existing.thumbnail = song.thumbnail;
      if (song.duration) existing.duration = song.duration;
    } else {
      list.push({
        id: song.id,
        source: song.source || 'youtube',
        videoId: song.videoId || null,
        title: song.title || '',
        artist: song.artist || 'YouTube Karaoke',
        duration: song.duration || '',
        thumbnail: song.thumbnail || '',
        count: 1,
        lastSungAt: Date.now()
      });
    }
    list.sort((a, b) => (b.count - a.count) || (b.lastSungAt - a.lastSungAt));
    saveFamilyTopSongs(list);
    updateFrequentCountBadge();
  }

  // ---------- App State ----------
  const urlParams = new URLSearchParams(window.location.search);
  const savedMode = localStorage.getItem('karaoke_mode');
  const initialMode = ['ipad', 'remote'].includes(urlParams.get('mode'))
    ? urlParams.get('mode')
    : ['ipad', 'remote'].includes(savedMode)
      ? savedMode
      : 'remote';

  const initialRoom = (urlParams.get('room') || localStorage.getItem('karaoke_room') || 'GD88')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8) || 'GD88';

  const state = {
    mode: initialMode, // 'remote' (default on Yuho) | 'ipad' (direct video)
    roomCode: initialRoom,
    deviceName: localStorage.getItem('karaoke_device') || defaultDeviceName(),
    activeBottomTab: 'karaoke', // 'karaoke' | 'frequent'
    searchQuery: '',
    displayedSongs: [],
    selectedSong: null,
    serverInfo: null,
    room: {
      code: initialRoom,
      currentSong: null,
      queue: [],
      playback: { isPlaying: false, volume: 85, isMuted: false, playbackRate: 1, quality: '240p' },
      devices: []
    },
    ytPlayer: null,
    ytPlayerReady: false,
    ytInitialVideoId: null,
    pendingYtVideoId: null,
    loadedSongUid: null
  };

  // ---------- DOM Elements ----------
  const el = {
    toastContainer: $('#toastContainer'),
    searchForm: $('#searchForm'),
    searchInput: $('#searchInput'),
    btnClearSearch: $('#btnClearSearch'),
    btnVoiceSearch: $('#btnVoiceSearch'),
    btnOpenSettings: $('#btnOpenSettings'),
    autocompleteBox: $('#autocompleteBox'),
    searchSubbar: $('#searchSubbar'),
    subbarTitle: $('#subbarTitle'),
    btnResetSearch: $('#btnResetSearch'),
    songsGrid: $('#songsGrid'),
    bottomTabs: $$('.ktv-btab'),
    frequentCount: $('#frequentCount'),

    remoteStageCard: $('#remoteStageCard'),
    stageThumb: $('#stageThumb'),
    connectionPill: $('#connectionPill'),
    stageKicker: $('#stageKicker'),
    stageTitle: $('#stageTitle'),
    stageArtist: $('#stageArtist'),
    directPlayerWrap: $('#directPlayerWrap'),
    ytPlayerContainer: $('#ytPlayerContainer'),
    btnDirectFullscreen: $('#btnDirectFullscreen'),

    btnPlayPause: $('#btnPlayPause'),
    playPauseIcon: $('#playPauseIcon'),
    playPauseLabel: $('#playPauseLabel'),
    btnNext: $('#btnNext'),
    btnReplay: $('#btnReplay'),
    btnMute: $('#btnMute'),
    muteIcon: $('#muteIcon'),
    muteLabel: $('#muteLabel'),
    btnVolDown: $('#btnVolDown'),
    btnVolUp: $('#btnVolUp'),

    queueCount: $('#queueCount'),
    btnClearQueue: $('#btnClearQueue'),
    queueList: $('#queueList'),

    songActionModal: $('#songActionModal'),
    modalSongThumb: $('#modalSongThumb'),
    modalSongTitle: $('#modalSongTitle'),
    modalSongArtist: $('#modalSongArtist'),
    btnModalPick: $('#btnModalPick'),
    btnModalPriority: $('#btnModalPriority'),
    btnModalPlayNow: $('#btnModalPlayNow'),
    btnModalCancel: $('#btnModalCancel'),

    settingsModal: $('#settingsModal'),
    btnCloseSettings: $('#btnCloseSettings'),
    qualityBtns: $$('#qualityGroup .ktv-seg-btn'),
    speedBtns: $$('#speedGroup .ktv-seg-btn'),
    modeBtns: $$('#modeGroup .ktv-seg-btn'),
    inputRoomCode: $('#inputRoomCode'),
    inputDeviceName: $('#inputDeviceName'),
    btnApplyRoom: $('#btnApplyRoom'),
    modalQrImage: $('#modalQrImage'),
    deviceCount: $('#deviceCount'),
    connectedDevicesText: $('#connectedDevicesText'),
    settingsVolText: $('#settingsVolText')
  };

  function updateFrequentCountBadge() {
    el.frequentCount.textContent = loadFamilyTopSongs().length;
  }

  // ---------- Toast ----------
  let toastTimer = null;
  function showToast(msg) {
    const text = String(msg || '').trim();
    if (!text) return;
    el.toastContainer.innerHTML = '';
    clearTimeout(toastTimer);

    const node = document.createElement('div');
    let cls = 'toast';
    if (text.includes('⚡') || text.includes('⬆️') || text.includes('ưu tiên')) cls += ' toast-priority';
    else if (text.includes('🗑️') || text.includes('❌') || text.includes('Không')) cls += ' toast-warn';
    node.className = cls;
    node.textContent = text.length > 80 ? text.slice(0, 77) + '...' : text;
    el.toastContainer.appendChild(node);

    toastTimer = setTimeout(() => {
      node.remove();
    }, 2400);
  }

  // ---------- Resilient Socket.IO Connection ----------
  const socket = io({
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 800,
    reconnectionDelayMax: 4000,
    timeout: 20000
  });

  const pendingEmitQueue = [];
  let offlineBadgeTimer = null;

  function safeEmit(event, payload) {
    if (socket.connected) {
      socket.emit(event, payload);
    } else {
      pendingEmitQueue.push({ event, payload });
      if (pendingEmitQueue.length > 20) pendingEmitQueue.shift();
      try { socket.connect(); } catch {}
    }
  }

  function flushPendingEmits() {
    while (pendingEmitQueue.length && socket.connected) {
      const item = pendingEmitQueue.shift();
      socket.emit(item.event, item.payload);
    }
  }

  function joinCurrentRoom() {
    localStorage.setItem('karaoke_room', state.roomCode);
    localStorage.setItem('karaoke_device', state.deviceName);
    socket.emit('room:join', {
      roomCode: state.roomCode,
      deviceName: state.deviceName,
      role: state.mode
    });
    updateConnectionPill(socket.connected);
  }

  function ensureConnected() {
    if (!socket.connected) {
      try { socket.connect(); } catch {}
    } else {
      joinCurrentRoom();
    }
  }

  function updateConnectionPill(connected) {
    clearTimeout(offlineBadgeTimer);
    if (connected) {
      const count = state.room.devices?.length || 1;
      el.connectionPill.classList.remove('offline');
      el.connectionPill.textContent = `Phòng ${state.roomCode} • ${count} máy`;
    } else {
      offlineBadgeTimer = setTimeout(() => {
        if (!socket.connected) {
          el.connectionPill.classList.add('offline');
          el.connectionPill.textContent = 'Đang kết nối lại...';
        }
      }, 3500);
    }
  }

  socket.on('connect', () => {
    joinCurrentRoom();
    setTimeout(flushPendingEmits, 150);
  });

  socket.on('disconnect', () => updateConnectionPill(false));
  socket.on('connect_error', () => updateConnectionPill(false));

  socket.on('room:state', (roomState) => {
    state.room = roomState;
    updateConnectionPill(true);
    renderRoomState();
  });

  socket.on('player:command', (cmd) => {
    if (state.mode === 'ipad') handleDirectPlayerCommand(cmd);
  });

  socket.on('room:toast', ({ message }) => {
    if (message) showToast(message);
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') ensureConnected();
  });
  window.addEventListener('online', ensureConnected);
  window.addEventListener('pageshow', ensureConnected);

  // Keep-alive ping (every 3 min) + disconnect watchdog
  setInterval(() => {
    if (!socket.connected) {
      try { socket.connect(); } catch {}
    }
  }, 15000);
  setInterval(() => {
    fetch('/api/ping', { cache: 'no-store', keepalive: true }).catch(() => {});
  }, 3 * 60 * 1000);

  // ---------- Optional Direct Video Player (ONLY loaded if mode === 'ipad') ----------
  let ytApiLoaded = false;
  function loadYouTubeApiIfNeeded() {
    if (ytApiLoaded || (window.YT && window.YT.Player)) return;
    ytApiLoaded = true;
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.async = true;
    document.head.appendChild(s);
  }

  function destroyDirectYt() {
    try { state.ytPlayer?.destroy?.(); } catch {}
    state.ytPlayer = null;
    state.ytPlayerReady = false;
    state.ytInitialVideoId = null;
    el.ytPlayerContainer.innerHTML = '<div id="ytPlayerMount"></div>';
  }

  function loadDirectYouTube(videoId) {
    loadYouTubeApiIfNeeded();
    if (state.ytPlayer && state.ytPlayerReady && state.ytPlayer.loadVideoById) {
      state.ytPlayer.loadVideoById({ videoId, startSeconds: 0 });
      return;
    }
    if (state.ytPlayer && !state.ytPlayerReady) {
      state.pendingYtVideoId = videoId;
      return;
    }
    if (!window.YT || !window.YT.Player) {
      state.pendingYtVideoId = videoId;
      return;
    }
    destroyDirectYt();
    state.ytInitialVideoId = videoId;
    state.pendingYtVideoId = null;
    state.ytPlayer = new window.YT.Player('ytPlayerMount', {
      videoId,
      width: '100%',
      height: '100%',
      playerVars: { autoplay: 1, enablejsapi: 1, playsinline: 1, controls: 1, rel: 0, modestbranding: 1 },
      events: {
        onReady: (ev) => {
          state.ytPlayerReady = true;
          if (state.pendingYtVideoId && state.pendingYtVideoId !== state.ytInitialVideoId) {
            ev.target.loadVideoById({ videoId: state.pendingYtVideoId, startSeconds: 0 });
            state.pendingYtVideoId = null;
          } else if (state.room.playback?.isPlaying) {
            ev.target.playVideo();
          }
        },
        onStateChange: (ev) => {
          if (ev.data === window.YT?.PlayerState?.ENDED && state.room.currentSong) {
            safeEmit('player:ended', { uid: state.room.currentSong.uid });
          }
        }
      }
    });
  }

  window.onYouTubeIframeAPIReady = function () {
    if (state.mode === 'ipad' && state.pendingYtVideoId) {
      const vid = state.pendingYtVideoId;
      state.pendingYtVideoId = null;
      loadDirectYouTube(vid);
    }
  };

  function handleDirectPlayerCommand(cmd) {
    if (!cmd) return;
    const song = state.room.currentSong;
    if (cmd.type === 'loadCurrent') {
      if (!song) { destroyDirectYt(); state.loadedSongUid = null; }
      else if (song.uid !== state.loadedSongUid && song.videoId) {
        state.loadedSongUid = song.uid;
        loadDirectYouTube(song.videoId);
      }
    } else if (cmd.type === 'play') state.ytPlayer?.playVideo?.();
    else if (cmd.type === 'pause') state.ytPlayer?.pauseVideo?.();
    else if (cmd.type === 'replay') { state.ytPlayer?.seekTo?.(0, true); state.ytPlayer?.playVideo?.(); }
    else if (cmd.type === 'volume' && typeof cmd.volume === 'number') state.ytPlayer?.setVolume?.(cmd.volume);
    else if (cmd.type === 'mute') { if (cmd.isMuted) state.ytPlayer?.mute?.(); else state.ytPlayer?.unMute?.(); }
    else if (cmd.type === 'rate' && typeof cmd.rate === 'number') state.ytPlayer?.setPlaybackRate?.(cmd.rate);
  }

  function applyMode(newMode) {
    if (newMode === 'tv') {
      window.location.href = `/tv?room=${encodeURIComponent(state.roomCode)}`;
      return;
    }
    state.mode = newMode;
    localStorage.setItem('karaoke_mode', newMode);
    document.body.classList.toggle('mode-ipad', newMode === 'ipad');
    document.body.classList.toggle('mode-remote', newMode === 'remote');
    el.directPlayerWrap.classList.toggle('hidden', newMode !== 'ipad');
    el.remoteStageCard.classList.toggle('hidden', newMode === 'ipad');
    el.modeBtns.forEach((b) => b.classList.toggle('active', b.dataset.mode === newMode));

    if (newMode === 'remote') {
      destroyDirectYt();
      state.loadedSongUid = null;
    } else if (state.room.currentSong?.videoId) {
      state.loadedSongUid = state.room.currentSong.uid;
      loadDirectYouTube(state.room.currentSong.videoId);
    }

    if (socket.connected) joinCurrentRoom();
  }

  // ---------- Render Room State (Now Playing + 6 Round Buttons + BÀI KẾ TIẾP) ----------
  function renderRoomState() {
    const { currentSong, queue = [], playback = {}, devices = [] } = state.room;

    // 1. Top-Right Stage Card
    if (currentSong) {
      el.stageKicker.textContent = playback.isPlaying ? '● ĐANG PHÁT TRÊN TV' : '⏸ ĐANG TẠM DỪNG';
      el.stageTitle.textContent = currentSong.title;
      el.stageArtist.textContent = currentSong.artist || 'Karaoke Gia Đình';
      if (currentSong.thumbnail) {
        el.stageThumb.src = currentSong.thumbnail;
        el.stageThumb.classList.remove('hidden');
      } else {
        el.stageThumb.classList.add('hidden');
      }

      if (state.mode === 'ipad' && currentSong.uid !== state.loadedSongUid && currentSong.videoId) {
        state.loadedSongUid = currentSong.uid;
        loadDirectYouTube(currentSong.videoId);
      }
    } else {
      el.stageKicker.textContent = 'SẴN SÀNG CA HÁT';
      el.stageTitle.textContent = 'Chạm bài hát bên trái để chọn';
      el.stageArtist.textContent = 'Kết nối trực tiếp màn hình TV';
      el.stageThumb.classList.add('hidden');
      if (state.mode === 'ipad' && state.loadedSongUid !== null) {
        destroyDirectYt();
        state.loadedSongUid = null;
      }
    }

    // 2. Round Control Buttons State
    const playing = Boolean(playback.isPlaying);
    el.playPauseIcon.textContent = playing ? '⏸' : '▶';
    el.playPauseLabel.textContent = playing ? 'DỪNG' : 'PHÁT';
    el.btnPlayPause.classList.toggle('is-active', !playing && Boolean(currentSong));

    const muted = Boolean(playback.isMuted || playback.volume === 0);
    el.muteIcon.textContent = muted ? '🔊' : '🔇';
    el.muteLabel.textContent = muted ? 'MỞ TIẾNG' : 'TẮT TIẾNG';
    el.btnMute.classList.toggle('is-active', muted);

    // Settings modal sync
    const vol = typeof playback.volume === 'number' ? playback.volume : 85;
    el.settingsVolText.textContent = muted ? 'Đang tắt tiếng (0%)' : `${vol}%`;
    el.qualityBtns.forEach((b) => b.classList.toggle('active', b.dataset.quality === (playback.quality || '240p')));
    el.speedBtns.forEach((b) => b.classList.toggle('active', Number(b.dataset.rate) === Number(playback.playbackRate || 1)));
    el.deviceCount.textContent = devices.length;
    el.connectedDevicesText.textContent = devices.map((d) => d.name).join(', ') || 'Chưa có';

    // 3. Queue: BÀI KẾ TIẾP (N)
    el.queueCount.textContent = queue.length;
    if (!queue.length) {
      el.queueList.innerHTML = `<div class="ktv-queue-empty">Chưa có bài chờ.<br/>Hãy chọn bài hát bên trái!</div>`;
    } else {
      el.queueList.innerHTML = queue
        .map(
          (song, idx) => `
          <div class="ktv-q-row ${idx === 0 ? 'is-next' : ''}">
            <div class="ktv-q-num">${idx + 1}</div>
            <div class="ktv-q-info">
              <div class="ktv-q-title">${escapeHtml(song.title)}</div>
              <div class="ktv-q-meta">${idx === 0 ? '⚡ Sắp hát tiếp • ' : ''}${escapeHtml(song.duration || 'Karaoke')}</div>
            </div>
            <div class="ktv-q-btns">
              <button class="ktv-q-btn ktv-q-play" data-q-play="${escapeHtml(song.uid)}" title="Hát ngay">▶</button>
              ${idx > 0 ? `<button class="ktv-q-btn ktv-q-top" data-q-top="${escapeHtml(song.uid)}" title="Ưu tiên lên đầu">⬆</button>` : ''}
              <button class="ktv-q-btn ktv-q-del" data-q-del="${escapeHtml(song.uid)}" title="Xóa bài">✕</button>
            </div>
          </div>
        `
        )
        .join('');
    }
  }

  // ---------- 3-Column SmartK Song Grid ----------
  function showGridLoading(msg = 'Đang tìm bài hát Karaoke...') {
    el.songsGrid.innerHTML = `
      <div class="ktv-loading">
        <div class="ktv-spinner"></div>
        <p>${escapeHtml(msg)}</p>
      </div>
    `;
  }

  function renderSongsGrid(songs, emptyMsg = 'Không tìm thấy bài hát nào.') {
    state.displayedSongs = songs || [];
    if (!songs || !songs.length) {
      el.songsGrid.innerHTML = `<div class="ktv-empty">${escapeHtml(emptyMsg)}</div>`;
      return;
    }

    const freqMap = new Map();
    for (const s of loadFamilyTopSongs()) freqMap.set(s.id, s.count || 1);

    el.songsGrid.innerHTML = songs
      .map((song, idx) => {
        const count = song._familyCount || freqMap.get(song.id) || 0;
        const thumb = song.thumbnail || `https://i.ytimg.com/vi/${song.videoId}/mqdefault.jpg`;
        return `
          <article class="ktv-song-tile" data-song-idx="${idx}">
            <div class="ktv-tile-thumb-wrap">
              <img class="ktv-tile-thumb" src="${escapeHtml(thumb)}" alt="" loading="lazy" decoding="async" />
              ${count > 0 ? `<span class="ktv-tile-star">${count > 1 ? `⭐ ${count} lần` : '⭐ Đã hát'}</span>` : ''}
              ${song.duration ? `<span class="ktv-tile-dur">${escapeHtml(song.duration)}</span>` : ''}
            </div>
            <div class="ktv-tile-body">
              <div class="ktv-tile-title">${escapeHtml(song.title)}</div>
              <div class="ktv-tile-artist">${escapeHtml(song.artist || 'YouTube Karaoke')}</div>
            </div>
          </article>
        `;
      })
      .join('');
  }

  async function loadKaraokeHome() {
    state.activeBottomTab = 'karaoke';
    state.searchQuery = '';
    el.searchInput.value = '';
    el.btnClearSearch.classList.add('hidden');
    el.searchSubbar.classList.add('hidden');
    el.bottomTabs.forEach((b) => b.classList.toggle('active', b.dataset.btab === 'karaoke'));

    const familyTop = loadFamilyTopSongs().slice(0, 9).map((s) => ({ ...s, _familyCount: s.count }));
    if (familyTop.length) {
      renderSongsGrid(familyTop);
    } else {
      showGridLoading('Đang tải danh sách bài hát Karaoke...');
    }

    try {
      const res = await fetch('/api/suggestions?category=trending');
      const data = await res.json();
      if (state.searchQuery || state.activeBottomTab !== 'karaoke') return;
      const seen = new Set(familyTop.map((s) => s.id));
      const merged = [...familyTop, ...(data.songs || []).filter((s) => !seen.has(s.id))];
      renderSongsGrid(merged, 'Không tải được danh sách gợi ý. Hãy nhập tên bài vào ô tìm kiếm!');
    } catch {
      if (!familyTop.length) {
        renderSongsGrid([], 'Không kết nối được tới máy chủ. Hãy kiểm tra lại Wi-Fi!');
      }
    }
  }

  function loadFrequentTab() {
    state.activeBottomTab = 'frequent';
    state.searchQuery = '';
    el.searchInput.value = '';
    el.btnClearSearch.classList.add('hidden');
    el.searchSubbar.classList.add('hidden');
    el.bottomTabs.forEach((b) => b.classList.toggle('active', b.dataset.btab === 'frequent'));

    const allTop = loadFamilyTopSongs().map((s) => ({ ...s, _familyCount: s.count }));
    renderSongsGrid(
      allTop,
      'Chưa có bài tủ nào được lưu. Khi bạn chọn hát bài bất kỳ, hệ thống sẽ tự lưu ở đây vĩnh viễn!'
    );
  }

  async function performSearch(raw) {
    const q = String(raw || '').trim();
    state.searchQuery = q;
    el.btnClearSearch.classList.toggle('hidden', !q);

    if (!q) {
      if (state.activeBottomTab === 'frequent') loadFrequentTab();
      else loadKaraokeHome();
      return;
    }

    el.searchSubbar.classList.remove('hidden');
    el.subbarTitle.textContent = `🔍 Kết quả tìm kiếm: "${q}"`;

    // Instant 0ms match from saved family favorites
    const needle = normalizeVi(q);
    const localMatches = loadFamilyTopSongs()
      .filter((s) => normalizeVi(s.title).includes(needle) || normalizeVi(s.artist).includes(needle))
      .slice(0, 6)
      .map((s) => ({ ...s, _familyCount: s.count }));

    if (localMatches.length) {
      renderSongsGrid(localMatches);
    } else {
      showGridLoading(`Đang tìm "${q}"...`);
    }

    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(q)}&mode=karaoke&source=youtube`);
      const data = await res.json();
      if (state.searchQuery !== q) return;
      const ytList = data.youtube || [];
      const seen = new Set(localMatches.map((s) => s.id));
      const combined = [...localMatches, ...ytList.filter((s) => !seen.has(s.id))];
      renderSongsGrid(combined, data.youtubeError || `Không tìm thấy bài hát cho "${q}".`);
    } catch {
      if (!localMatches.length) {
        renderSongsGrid([], 'Lỗi kết nối khi tìm kiếm. Bạn hãy thử lại nhé!');
      }
    }
  }

  // ---------- Song Action Popup Modal ----------
  function openSongActionModal(song) {
    state.selectedSong = song;
    el.modalSongThumb.src = song.thumbnail || `https://i.ytimg.com/vi/${song.videoId}/mqdefault.jpg`;
    el.modalSongTitle.textContent = song.title;
    el.modalSongArtist.textContent = `${song.artist || 'YouTube Karaoke'}${song.duration ? ' • ' + song.duration : ''}`;
    el.songActionModal.classList.remove('hidden');
  }

  function closeSongActionModal() {
    el.songActionModal.classList.add('hidden');
    state.selectedSong = null;
  }

  // ---------- Settings Modal & QR ----------
  async function refreshSettingsQr() {
    if (!state.serverInfo) {
      try {
        state.serverInfo = await (await fetch('/api/info')).json();
      } catch {}
    }
    const base = state.serverInfo?.publicUrl || window.location.origin;
    const remoteUrl = `${base}/?mode=remote&room=${encodeURIComponent(state.roomCode)}`;
    el.inputRoomCode.value = state.roomCode;
    el.inputDeviceName.value = state.deviceName;
    try {
      const d = await (await fetch(`/api/qrcode?text=${encodeURIComponent(remoteUrl)}`)).json();
      if (d.dataUrl) el.modalQrImage.src = d.dataUrl;
    } catch {}
  }

  // ---------- Live Autocomplete Suggestions (0ms Family Top + Fast YouTube Vietnamese Suggest) ----------
  let acTimer = null;
  let acAbort = null;
  let acFavSongs = [];

  function hideAutocomplete() {
    el.autocompleteBox.classList.add('hidden');
    el.autocompleteBox.innerHTML = '';
  }

  function renderAutocomplete(query, ytSuggestions) {
    const q = String(query || '').trim();
    if (!q || document.activeElement !== el.searchInput) {
      hideAutocomplete();
      return;
    }

    const needle = normalizeVi(q);
    acFavSongs = loadFamilyTopSongs()
      .filter((s) => normalizeVi(s.title).includes(needle) || normalizeVi(s.artist).includes(needle))
      .slice(0, 3);

    const rows = [];
    acFavSongs.forEach((song, i) => {
      rows.push(`
        <button type="button" class="ktv-ac-item is-fav" data-ac-fav="${i}">
          <span class="ktv-ac-ico">⭐</span>
          <span class="ktv-ac-text">${escapeHtml(song.title)}</span>
          <span class="ktv-ac-tag">Bài tủ</span>
        </button>
      `);
    });

    (ytSuggestions || []).forEach((text) => {
      rows.push(`
        <button type="button" class="ktv-ac-item" data-ac-query="${escapeHtml(text)}">
          <span class="ktv-ac-ico">🔍</span>
          <span class="ktv-ac-text">${escapeHtml(text)}</span>
        </button>
      `);
    });

    if (!rows.length) {
      hideAutocomplete();
      return;
    }

    el.autocompleteBox.innerHTML = rows.join('');
    el.autocompleteBox.classList.remove('hidden');
  }

  function scheduleAutocomplete(rawValue) {
    clearTimeout(acTimer);
    if (acAbort) {
      try { acAbort.abort(); } catch {}
      acAbort = null;
    }
    const q = String(rawValue || '').trim();
    if (q.length < 2) {
      hideAutocomplete();
      return;
    }

    // Show instant 0ms family song matches immediately while fetching YouTube suggestions
    renderAutocomplete(q, []);

    acTimer = setTimeout(async () => {
      try {
        acAbort = new AbortController();
        const res = await fetch(`/api/autocomplete?q=${encodeURIComponent(q)}`, { signal: acAbort.signal });
        const data = await res.json();
        if (el.searchInput.value.trim() === q) {
          renderAutocomplete(q, data.suggestions || []);
        }
      } catch {}
    }, 160);
  }

  // ---------- Event Listeners ----------
  // Search
  el.searchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    hideAutocomplete();
    el.searchInput.blur();
    performSearch(el.searchInput.value);
  });

  el.searchInput.addEventListener('input', () => {
    const val = el.searchInput.value;
    el.btnClearSearch.classList.toggle('hidden', !val.trim());
    scheduleAutocomplete(val);
  });

  el.searchInput.addEventListener('focus', () => {
    if (el.searchInput.value.trim().length >= 2) {
      scheduleAutocomplete(el.searchInput.value);
    }
  });

  el.autocompleteBox.addEventListener('mousedown', (e) => {
    // Prevent input blur before click fires
    e.preventDefault();
  });

  el.autocompleteBox.addEventListener('click', (e) => {
    const favBtn = e.target.closest('[data-ac-fav]');
    if (favBtn) {
      const song = acFavSongs[Number(favBtn.dataset.acFav)];
      hideAutocomplete();
      el.searchInput.blur();
      if (song) openSongActionModal(song);
      return;
    }
    const qBtn = e.target.closest('[data-ac-query]');
    if (qBtn) {
      const text = qBtn.dataset.acQuery;
      el.searchInput.value = text;
      el.btnClearSearch.classList.remove('hidden');
      hideAutocomplete();
      el.searchInput.blur();
      performSearch(text);
    }
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.ktv-search-wrap')) {
      hideAutocomplete();
    }
  });

  el.btnClearSearch.addEventListener('click', () => {
    el.searchInput.value = '';
    el.btnClearSearch.classList.add('hidden');
    hideAutocomplete();
    loadKaraokeHome();
  });

  el.btnResetSearch.addEventListener('click', loadKaraokeHome);

  // Voice Search (vi-VN)
  el.btnVoiceSearch.addEventListener('click', () => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      showToast('Thiết bị chưa hỗ trợ tìm kiếm giọng nói.');
      return;
    }
    const rec = new SpeechRec();
    rec.lang = 'vi-VN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    el.btnVoiceSearch.classList.add('listening');
    showToast('🎙️ Đang nghe... Hãy đọc tên bài hát!');

    rec.onresult = (ev) => {
      const text = ev.results?.[0]?.[0]?.transcript || '';
      if (text) {
        el.searchInput.value = text;
        performSearch(text);
      }
    };
    rec.onerror = () => showToast('Không nghe rõ, bạn hãy thử đọc lại nhé!');
    rec.onend = () => el.btnVoiceSearch.classList.remove('listening');
    rec.start();
  });

  // Bottom Tabs
  el.bottomTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      if (tab.dataset.btab === 'frequent') loadFrequentTab();
      else loadKaraokeHome();
    });
  });

  // Clicking a Song Tile -> Open "Chọn bài" / "Ưu tiên lên đầu" Modal
  el.songsGrid.addEventListener('click', (e) => {
    const tile = e.target.closest('.ktv-song-tile');
    if (!tile) return;
    const song = state.displayedSongs[Number(tile.dataset.songIdx)];
    if (song) openSongActionModal(song);
  });

  // Modal Song Action Buttons
  el.btnModalPick.addEventListener('click', () => {
    if (!state.selectedSong) return;
    const song = state.selectedSong;
    recordFamilyTopSong(song);
    safeEmit('queue:add', { song, priority: false, addedBy: state.deviceName });
    closeSongActionModal();
  });

  el.btnModalPriority.addEventListener('click', () => {
    if (!state.selectedSong) return;
    const song = state.selectedSong;
    recordFamilyTopSong(song);
    safeEmit('queue:add', { song, priority: true, addedBy: state.deviceName });
    closeSongActionModal();
  });

  el.btnModalPlayNow.addEventListener('click', () => {
    if (!state.selectedSong) return;
    const song = state.selectedSong;
    recordFamilyTopSong(song);
    safeEmit('queue:playNow', { song, addedBy: state.deviceName });
    closeSongActionModal();
  });

  el.btnModalCancel.addEventListener('click', closeSongActionModal);
  el.songActionModal.addEventListener('click', (e) => {
    if (e.target === el.songActionModal) closeSongActionModal();
  });

  // 6 Round KTV Control Buttons
  el.btnPlayPause.addEventListener('click', () => safeEmit('player:togglePlay'));
  el.btnNext.addEventListener('click', () => safeEmit('player:next'));
  el.btnReplay.addEventListener('click', () => safeEmit('player:replay'));
  el.btnMute.addEventListener('click', () => safeEmit('player:mute'));

  el.btnVolDown.addEventListener('click', () => {
    const cur = typeof state.room.playback?.volume === 'number' ? state.room.playback.volume : 85;
    const next = Math.max(0, cur - 10);
    safeEmit('player:volume', { volume: next });
    showToast(`🔉 Âm lượng TV: ${next}%`);
  });

  el.btnVolUp.addEventListener('click', () => {
    const cur = typeof state.room.playback?.volume === 'number' ? state.room.playback.volume : 85;
    const next = Math.min(100, cur + 10);
    safeEmit('player:volume', { volume: next });
    showToast(`🔊 Âm lượng TV: ${next}%`);
  });

  // Queue Row Actions
  el.queueList.addEventListener('click', (e) => {
    const playBtn = e.target.closest('[data-q-play]');
    const topBtn = e.target.closest('[data-q-top]');
    const delBtn = e.target.closest('[data-q-del]');
    if (playBtn) safeEmit('queue:playQueuedNow', { uid: playBtn.dataset.qPlay });
    else if (topBtn) safeEmit('queue:prioritize', { uid: topBtn.dataset.qTop });
    else if (delBtn) safeEmit('queue:remove', { uid: delBtn.dataset.qDel });
  });

  el.btnClearQueue.addEventListener('click', () => {
    if (!state.room.queue?.length) return;
    if (confirm('Xóa toàn bộ bài trong danh sách chờ?')) {
      safeEmit('queue:clear');
    }
  });

  // Direct Fullscreen button (iPad direct mode)
  el.btnDirectFullscreen.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      el.directPlayerWrap.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  });

  // Settings Modal
  el.btnOpenSettings.addEventListener('click', () => {
    refreshSettingsQr();
    el.settingsModal.classList.remove('hidden');
  });

  el.btnCloseSettings.addEventListener('click', () => el.settingsModal.classList.add('hidden'));
  el.settingsModal.addEventListener('click', (e) => {
    if (e.target === el.settingsModal) el.settingsModal.classList.add('hidden');
  });

  el.qualityBtns.forEach((btn) => {
    btn.addEventListener('click', () => safeEmit('player:quality', { quality: btn.dataset.quality }));
  });

  el.speedBtns.forEach((btn) => {
    btn.addEventListener('click', () => safeEmit('player:rate', { rate: Number(btn.dataset.rate) }));
  });

  el.modeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      el.settingsModal.classList.add('hidden');
      applyMode(btn.dataset.mode);
    });
  });

  el.btnApplyRoom.addEventListener('click', () => {
    const newRoom = el.inputRoomCode.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'GD88';
    const newName = el.inputDeviceName.value.trim().slice(0, 28) || defaultDeviceName();
    state.roomCode = newRoom;
    state.deviceName = newName;
    joinCurrentRoom();
    refreshSettingsQr();
    showToast(`✅ Đã vào phòng ${newRoom}`);
  });

  // Register Service Worker
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }

  // ---------- Initialize ----------
  updateFrequentCountBadge();
  applyMode(state.mode);
  loadKaraokeHome();
})();
