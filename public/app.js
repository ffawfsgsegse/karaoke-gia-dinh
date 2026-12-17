/* =========================================================================
   Karaoke Gia Đình — iPad / TV / Remote Frontend
   ========================================================================= */

(function () {
  'use strict';

  // ---------- Utility Helpers ----------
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

  function formatTime(sec) {
    if (!isFinite(sec) || sec < 0) return '0:00';
    const s = Math.floor(sec);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    const pad = (n) => (n < 10 ? '0' + n : '' + n);
    return h > 0 ? `${h}:${pad(m)}:${pad(r)}` : `${m}:${pad(r)}`;
  }

  function defaultDeviceName() {
    const ua = navigator.userAgent || '';
    if (/iPad/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
      return 'iPad Gia Đình';
    }
    if (/iPhone/i.test(ua)) return 'iPhone';
    if (/Android/i.test(ua)) return 'Điện thoại';
    return 'Máy tính / TV';
  }

  // ---------- Application State ----------
  const urlParams = new URLSearchParams(window.location.search);
  const savedMode = localStorage.getItem('karaoke_mode');
  const initialMode = ['ipad', 'tv', 'remote'].includes(urlParams.get('mode'))
    ? urlParams.get('mode')
    : ['ipad', 'tv', 'remote'].includes(savedMode)
      ? savedMode
      : 'ipad';
  const initialRoom = (urlParams.get('room') || localStorage.getItem('karaoke_room') || 'HOME')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8) || 'HOME';

  const state = {
    mode: initialMode, // 'ipad' | 'tv' | 'remote'
    roomCode: initialRoom,
    deviceName: localStorage.getItem('karaoke_device') || defaultDeviceName(),
    serverInfo: null,
    room: {
      code: initialRoom,
      currentSong: null,
      queue: [],
      playback: { isPlaying: false, volume: 85, isMuted: false, currentTime: 0, duration: 0, playbackRate: 1 },
      devices: []
    },
    activeTab: 'trending',
    searchMode: 'karaoke',
    searchQuery: '',
    displayedSongs: [],
    favorites: [],
    history: [],
    playlists: [],
    selectedPlaylistId: null,
    playlistTargetSong: null,
    loadedSongUid: null,
    isSeeking: false,
    ytReady: false,
    ytPlayerReady: false,
    ytInitialVideoId: null,
    ytPlayer: null,
    pendingYtVideoId: null,
    ytReadyWatchdog: null,
    bufferingWatchdog: null,
    autoplayCheckTimer: null,
    tvHudTimer: null,
    lastAppliedVolume: null,
    lastAppliedMuted: null,
    lastAppliedRate: null,
    lastTvHudSongUid: null
  };

  // ---------- DOM Elements ----------
  const el = {
    connectionBadge: $('#connectionBadge'),
    modeBtns: $$('.mode-btn'),
    btnOpenConnect: $('#btnOpenConnect'),
    btnOpenQueueMobile: $('#btnOpenQueueMobile'),
    btnCloseQueueMobile: $('#btnCloseQueueMobile'),
    btnExpandQueue: $('#btnExpandQueue'),
    queueCountBadge: $('#queueCountBadge'),
    queueCountText: $('#queueCountText'),
    queuePanel: $('#queuePanel'),
    queueList: $('#queueList'),
    btnClearQueue: $('#btnClearQueue'),
    rightSwitchBtns: $$('.right-switch-btn'),
    rightBrowseView: $('#rightBrowseView'),
    rightQueueView: $('#rightQueueView'),
    rightQueueBadge: $('#rightQueueBadge'),
    rightQueueCountText: $('#rightQueueCountText'),
    fullQueueNowBody: $('#fullQueueNowBody'),
    fullQueueList: $('#fullQueueList'),
    btnBackToBrowse: $('#btnBackToBrowse'),
    btnClearQueueFull: $('#btnClearQueueFull'),

    playerViewport: $('#playerViewport'),
    ytPlayerContainer: $('#ytPlayerContainer'),
    ytPlayerMount: $('#ytPlayerMount'),
    localVideoPlayer: $('#localVideoPlayer'),
    localAudioStage: $('#localAudioStage'),
    localAudioPlayer: $('#localAudioPlayer'),
    audioTitle: $('#audioTitle'),
    audioArtist: $('#audioArtist'),

    idleOverlay: $('#idleOverlay'),
    btnIdleBrowse: $('#btnIdleBrowse'),
    btnIdleQr: $('#btnIdleQr'),
    unlockOverlay: $('#unlockOverlay'),
    btnUnlockAudio: $('#btnUnlockAudio'),
    errorOverlay: $('#errorOverlay'),
    errorTitle: $('#errorTitle'),
    errorDesc: $('#errorDesc'),
    btnFindAlternative: $('#btnFindAlternative'),
    btnErrorNext: $('#btnErrorNext'),
    btnOpenOnYouTube: $('#btnOpenOnYouTube'),

    tvNowTitle: $('#tvNowTitle'),
    tvNextTitle: $('#tvNextTitle'),
    tvQrWidget: $('#tvQrWidget'),
    tvQrImage: $('#tvQrImage'),
    tvQrRoomCode: $('#tvQrRoomCode'),
    btnTvToggleQr: $('#btnTvToggleQr'),
    btnTvExit: $('#btnTvExit'),

    nowTitle: $('#nowTitle'),
    nowSub: $('#nowSub'),
    nowSourceBadge: $('#nowSourceBadge'),
    nowSingerBadge: $('#nowSingerBadge'),
    timeCurrent: $('#timeCurrent'),
    timeDuration: $('#timeDuration'),
    seekSlider: $('#seekSlider'),
    btnReplay: $('#btnReplay'),
    btnPlayPause: $('#btnPlayPause'),
    playPauseIcon: $('#playPauseIcon'),
    playPauseLabel: $('#playPauseLabel'),
    btnNext: $('#btnNext'),
    speedBtns: $$('.speed-btn'),
    btnMute: $('#btnMute'),
    volumeSlider: $('#volumeSlider'),
    btnFullscreen: $('#btnFullscreen'),
    cheerBtns: $$('.cheer-btn'),
    cheerLayer: $('#cheerLayer'),
    toastContainer: $('#toastContainer'),

    searchBoxWrap: $('#searchBoxWrap'),
    searchForm: $('#searchForm'),
    searchInput: $('#searchInput'),
    btnClearSearch: $('#btnClearSearch'),
    btnVoiceSearch: $('#btnVoiceSearch'),
    librarySubbar: $('#librarySubbar'),
    subbarTitle: $('#subbarTitle'),
    subbarActions: $('#subbarActions'),
    songsContainer: $('#songsContainer'),

    connectModal: $('#connectModal'),
    modalQrImage: $('#modalQrImage'),
    remoteShareUrl: $('#remoteShareUrl'),
    ipadShareUrl: $('#ipadShareUrl'),
    btnCopyRemoteUrl: $('#btnCopyRemoteUrl'),
    btnCopyIpadUrl: $('#btnCopyIpadUrl'),
    inputDeviceName: $('#inputDeviceName'),
    inputRoomCode: $('#inputRoomCode'),
    btnRandomRoom: $('#btnRandomRoom'),
    btnApplyRoom: $('#btnApplyRoom'),
    deviceCount: $('#deviceCount'),
    connectedDevicesList: $('#connectedDevicesList'),

    playlistModal: $('#playlistModal'),
    playlistModalSongTitle: $('#playlistModalSongTitle'),
    playlistModalChoices: $('#playlistModalChoices')
  };

  // ---------- Toast & Cheer UI ----------
  let toastHideTimer = null;
  function showToast(message) {
    const text = String(message || '').trim();
    if (!text) return;
    el.toastContainer.innerHTML = '';
    clearTimeout(toastHideTimer);

    const node = document.createElement('div');
    let variant = '';
    if (text.includes('⚡') || text.includes('⬆️') || text.includes('ưu tiên')) variant = ' toast-priority';
    else if (text.includes('🗑️') || text.includes('❌') || text.includes('Không thể')) variant = ' toast-warn';

    node.className = `toast${variant}`;
    node.textContent = text.length > 90 ? text.slice(0, 87) + '...' : text;
    el.toastContainer.appendChild(node);

    toastHideTimer = setTimeout(() => {
      node.style.opacity = '0';
      node.style.transition = 'opacity 0.28s ease';
      setTimeout(() => node.remove(), 300);
    }, 2500);
  }

  function spawnCheerBurst({ emoji, label, sender }) {
    const count = 4;
    for (let i = 0; i < count; i++) {
      setTimeout(() => {
        const node = document.createElement('div');
        node.className = 'cheer-float';
        const left = 12 + Math.random() * 76;
        node.style.left = `${left}%`;
        node.innerHTML = `
          <div class="cheer-float-emoji">${escapeHtml(emoji)}</div>
          ${i === 0 ? `<div class="cheer-float-tag">${escapeHtml(sender)}${label ? ' • ' + escapeHtml(label) : ''}</div>` : ''}
        `;
        el.cheerLayer.appendChild(node);
        setTimeout(() => node.remove(), 3300);
      }, i * 140);
    }
  }

  // ---------- Socket.IO Real-Time Connection (Resilient Auto-Reconnect + Action Queue + Keep-Alive) ----------
  const socket = io({
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 800,
    reconnectionDelayMax: 4000,
    randomizationFactor: 0.3,
    timeout: 20000
  });

  const pendingEmitQueue = [];
  let disconnectBadgeTimer = null;
  let lastQrRoomKey = '';

  // Resilient emit: if Wi-Fi briefly flickers when user taps a button, queue and deliver immediately on reconnect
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
      const next = pendingEmitQueue.shift();
      socket.emit(next.event, next.payload);
    }
  }

  function joinCurrentRoom(forceQr = false) {
    localStorage.setItem('karaoke_room', state.roomCode);
    localStorage.setItem('karaoke_device', state.deviceName);
    socket.emit('room:join', {
      roomCode: state.roomCode,
      deviceName: state.deviceName,
      role: state.mode
    });
    updateConnectionBadge(socket.connected);
    const qrKey = `${state.serverInfo?.publicUrl || ''}|${state.roomCode}`;
    if (forceQr || qrKey !== lastQrRoomKey) {
      lastQrRoomKey = qrKey;
      refreshQrCodes();
    }
  }

  function ensureConnected() {
    if (!socket.connected) {
      try { socket.connect(); } catch {}
    } else {
      socket.emit('room:join', {
        roomCode: state.roomCode,
        deviceName: state.deviceName,
        role: state.mode
      });
    }
  }

  function updateConnectionBadge(connected) {
    clearTimeout(disconnectBadgeTimer);
    el.tvQrRoomCode.textContent = state.roomCode;
    if (connected) {
      const devCount = state.room.devices?.length || 1;
      el.connectionBadge.textContent = `Phòng: ${state.roomCode} • ${devCount} thiết bị`;
    } else {
      // Wait 3.5s before showing reconnecting badge so brief 0.5s Wi-Fi blips feel completely seamless
      disconnectBadgeTimer = setTimeout(() => {
        if (!socket.connected) {
          el.connectionBadge.textContent = `Phòng: ${state.roomCode} • Đang tự kết nối lại...`;
        }
      }, 3500);
    }
  }

  socket.on('connect', () => {
    joinCurrentRoom(false);
    setTimeout(flushPendingEmits, 150);
  });

  socket.on('disconnect', () => {
    updateConnectionBadge(false);
  });

  socket.on('connect_error', () => {
    updateConnectionBadge(false);
  });

  // Instant self-healing when Yuho/iPad wakes up from screen sleep or Wi-Fi reconnects
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      ensureConnected();
    }
  });
  window.addEventListener('online', ensureConnected);
  window.addEventListener('pageshow', ensureConnected);

  // Periodic health watchdog: never stay disconnected even after prolonged idle
  setInterval(() => {
    if (!socket.connected) {
      try { socket.connect(); } catch {}
    }
  }, 15000);

  // Keep Render free server awake continuously while TV or Yuho stays open (every 3 minutes)
  setInterval(() => {
    fetch('/api/ping', { cache: 'no-store', keepalive: true }).catch(() => {});
  }, 3 * 60 * 1000);

  socket.on('room:state', (roomState) => {
    state.room = roomState;
    updateConnectionBadge(true);
    renderRoomState();
  });

  socket.on('player:command', (cmd) => {
    handlePlayerCommand(cmd);
  });

  socket.on('player:progress', (playback) => {
    state.room.playback = { ...state.room.playback, ...playback };
    if (state.mode === 'remote' && !state.isSeeking) {
      updateProgressUI(playback.currentTime, playback.duration);
    }
  });

  socket.on('room:toast', ({ message }) => {
    if (message) showToast(message);
  });

  socket.on('cheer:burst', (payload) => {
    spawnCheerBurst(payload);
  });

  socket.on('library:favorites', (favs) => {
    state.favorites = favs || [];
    if (state.activeTab === 'favorites') renderSongsList(state.favorites);
    else updateFavoriteButtons();
  });

  // Scale TV YouTube iframe to crisp 480p physical pixels (prevents Android TV WebView
  // from auto-upgrading to heavy 1080p60/4K VP9 streams that stutter every 3-4 seconds)
  function applyTvVideoScale() {
    if (state.mode !== 'tv') {
      el.ytPlayerContainer.style.width = '';
      el.ytPlayerContainer.style.height = '';
      el.ytPlayerContainer.style.transform = '';
      return;
    }
    const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 720;
    // Target ~854x480 physical pixels so YouTube serves lightweight, smooth 480p H.264
    const targetW = Math.max(426, Math.round(854 / dpr));
    const targetH = Math.max(240, Math.round(480 / dpr));
    const scale = Math.min(vw / targetW, vh / targetH);
    el.ytPlayerContainer.style.width = `${targetW}px`;
    el.ytPlayerContainer.style.height = `${targetH}px`;
    el.ytPlayerContainer.style.transform = `translate(-50%, -50%) scale(${scale.toFixed(4)})`;
  }

  window.addEventListener('resize', applyTvVideoScale);

  // ---------- Mode Switching (iPad / TV / Remote) ----------
  function setMode(newMode, { userTriggered = false } = {}) {
    const prevMode = state.mode;
    const wasPlayer = prevMode === 'ipad' || prevMode === 'tv';
    state.mode = newMode;
    localStorage.setItem('karaoke_mode', newMode);
    document.body.classList.remove('mode-ipad', 'mode-tv', 'mode-remote');
    document.body.classList.add(`mode-${newMode}`);
    el.modeBtns.forEach((b) => b.classList.toggle('active', b.dataset.mode === newMode));
    applyTvVideoScale();

    if (newMode === 'remote') {
      stopAllLocalMedia();
      state.loadedSongUid = null;
    } else if (!wasPlayer) {
      // Coming from remote -> load current song into this player
      state.loadedSongUid = null;
      syncPlayerWithRoom(true);
    } else {
      // Switching smoothly between iPad <-> TV without restarting the playing song
      syncPlayerWithRoom(false);
    }

    if (newMode === 'tv') {
      wakeTvHud();
      if (userTriggered && !document.fullscreenElement && document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => {});
      }
    } else {
      document.body.classList.remove('tv-hud-hidden');
      if (userTriggered && document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    }

    if (socket.connected) joinCurrentRoom();
  }

  function wakeTvHud() {
    if (state.mode !== 'tv') return;
    document.body.classList.remove('tv-hud-hidden');
    clearTimeout(state.tvHudTimer);
    if (state.room.currentSong) {
      state.tvHudTimer = setTimeout(() => {
        if (state.mode === 'tv' && state.room.currentSong) {
          document.body.classList.add('tv-hud-hidden');
        }
      }, 4000);
    }
  }

  // ---------- Dual Playback Engine (YouTube IFrame + HTML5 Local Video/Audio) ----------
  function isPlayerMode() {
    return state.mode === 'ipad' || state.mode === 'tv';
  }

  function stopHtmlMedia() {
    el.localVideoPlayer.pause();
    el.localVideoPlayer.removeAttribute('src');
    el.localVideoPlayer.load();
    el.localAudioPlayer.pause();
    el.localAudioPlayer.removeAttribute('src');
    el.localAudioPlayer.load();
    el.localVideoPlayer.classList.add('hidden');
    el.localAudioStage.classList.add('hidden');
  }

  function destroyYouTubePlayer() {
    clearTimeout(state.ytReadyWatchdog);
    try {
      if (state.ytPlayer && typeof state.ytPlayer.destroy === 'function') {
        state.ytPlayer.destroy();
      }
    } catch {}
    state.ytPlayer = null;
    state.ytPlayerReady = false;
    state.ytInitialVideoId = null;
    state.lastAppliedVolume = null;
    state.lastAppliedMuted = null;
    state.lastAppliedRate = null;
    el.ytPlayerContainer.innerHTML = '<div id="ytPlayerMount"></div>';
  }

  function stopAllLocalMedia() {
    clearTimeout(state.autoplayCheckTimer);
    clearTimeout(state.ytReadyWatchdog);
    try {
      if (state.ytPlayer && state.ytPlayerReady && typeof state.ytPlayer.stopVideo === 'function') {
        state.ytPlayer.stopVideo();
      } else if (state.ytPlayer) {
        destroyYouTubePlayer();
      }
    } catch {
      destroyYouTubePlayer();
    }

    stopHtmlMedia();
    el.ytPlayerContainer.classList.add('hidden');
    el.unlockOverlay.classList.add('hidden');
    el.errorOverlay.classList.add('hidden');
  }

  function mountFallbackYouTubeIframe(videoId) {
    destroyYouTubePlayer();
    el.ytPlayerContainer.classList.remove('hidden');
    const src = `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?autoplay=1&playsinline=1&rel=0&modestbranding=1&enablejsapi=1`;
    el.ytPlayerContainer.innerHTML = `<iframe src="${src}" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen></iframe>`;
  }

  function ensureYouTubePlayer(videoId) {
    el.ytPlayerContainer.classList.remove('hidden');
    el.unlockOverlay.classList.add('hidden');
    el.errorOverlay.classList.add('hidden');

    // Case 1: Player is already ready -> switch smoothly via loadVideoById (480p fast-start ABR prevents stutter on Wi-Fi)
    if (state.ytPlayer && state.ytPlayerReady && typeof state.ytPlayer.loadVideoById === 'function') {
      try {
        state.pendingYtVideoId = null;
        state.ytPlayer.loadVideoById({ videoId, startSeconds: 0, suggestedQuality: 'large' });
        applyVolumeAndRate();
        scheduleAutoplayCheck();
        return;
      } catch {
        destroyYouTubePlayer();
      }
    }

    // Case 2: Player is currently initializing -> queue videoId for onReady
    if (state.ytPlayer && !state.ytPlayerReady) {
      state.pendingYtVideoId = videoId;
      return;
    }

    // Case 3: YouTube IFrame API script hasn't finished loading yet
    if (!window.YT || !window.YT.Player) {
      state.pendingYtVideoId = videoId;
      // Fallback to direct iframe if YT API script fails/blocked after 2.5s
      clearTimeout(state.ytReadyWatchdog);
      state.ytReadyWatchdog = setTimeout(() => {
        if ((!window.YT || !window.YT.Player) && state.room.currentSong?.videoId) {
          mountFallbackYouTubeIframe(state.room.currentSong.videoId);
        }
      }, 2500);
      return;
    }

    // Case 4: Freshly create YT.Player on a clean mount element
    destroyYouTubePlayer();
    state.ytInitialVideoId = videoId;
    state.pendingYtVideoId = null;

    state.ytPlayer = new window.YT.Player('ytPlayerMount', {
      videoId,
      width: '100%',
      height: '100%',
      playerVars: {
        autoplay: 1,
        enablejsapi: 1,
        controls: state.mode === 'tv' ? 0 : 1,
        playsinline: 1,
        rel: 0,
        modestbranding: 1,
        fs: 1,
        iv_load_policy: 3
      },
      events: {
        onReady: (ev) => {
          clearTimeout(state.ytReadyWatchdog);
          state.ytReady = true;
          state.ytPlayerReady = true;

          // If user already skipped to another song while player was booting
          if (state.pendingYtVideoId && state.pendingYtVideoId !== state.ytInitialVideoId) {
            const nextVid = state.pendingYtVideoId;
            state.pendingYtVideoId = null;
            ev.target.loadVideoById({ videoId: nextVid, startSeconds: 0, suggestedQuality: 'large' });
          } else if (state.room.playback?.isPlaying) {
            ev.target.playVideo();
          }

          applyVolumeAndRate(true);
          scheduleAutoplayCheck();
        },
        onStateChange: (ev) => {
          const YTState = window.YT?.PlayerState;
          if (!YTState) return;
          if (ev.data === YTState.PLAYING) {
            el.unlockOverlay.classList.add('hidden');
            el.errorOverlay.classList.add('hidden');
            clearTimeout(state.autoplayCheckTimer);
            clearTimeout(state.bufferingWatchdog);
          } else if (ev.data === YTState.BUFFERING) {
            // If Wi-Fi hiccups and YouTube gets stuck buffering > 15s, gently nudge playback
            clearTimeout(state.bufferingWatchdog);
            state.bufferingWatchdog = setTimeout(() => {
              if (!isPlayerMode() || !state.room.playback?.isPlaying || !state.ytPlayer) return;
              try {
                if (state.ytPlayer.getPlayerState?.() === YTState.BUFFERING) {
                  const pos = state.ytPlayer.getCurrentTime?.() || 0;
                  state.ytPlayer.seekTo(pos + 0.5, true);
                  state.ytPlayer.playVideo();
                }
              } catch {}
            }, 15000);
          } else if (ev.data === YTState.ENDED) {
            clearTimeout(state.bufferingWatchdog);
            if (isPlayerMode() && state.room.currentSong) {
              socket.emit('player:ended', { uid: state.room.currentSong.uid });
            }
          } else {
            clearTimeout(state.bufferingWatchdog);
          }
        },
        onError: (ev) => {
          const code = ev.data;
          const song = state.room.currentSong;
          if (!song) return;
          // On TV HTML5 decode glitch (Error 5), retry once via clean player recreation before showing error
          if (code === 5 && state.lastErrorRetryUid !== song.uid) {
            state.lastErrorRetryUid = song.uid;
            showToast('🔄 Đang tải lại luồng phát mượt hơn cho TV...');
            destroyYouTubePlayer();
            setTimeout(() => {
              if (state.room.currentSong?.uid === song.uid) {
                ensureYouTubePlayer(song.videoId);
              }
            }, 700);
            return;
          }
          el.unlockOverlay.classList.add('hidden');
          el.errorOverlay.classList.remove('hidden');
          if (code === 101 || code === 150) {
            el.errorTitle.textContent = 'Video này không cho phép phát nhúng';
            el.errorDesc.textContent =
              'Chủ kênh YouTube đã tắt phát nhúng. Bấm "Tìm bản Karaoke khác" bên dưới để chọn bản khác hát ngay nhé!';
          } else {
            el.errorTitle.textContent = 'Không thể phát video YouTube này';
            el.errorDesc.textContent = `Mã lỗi ${code}. Bạn có thể tìm bản Karaoke khác hoặc chuyển sang bài tiếp theo.`;
          }
          el.btnOpenOnYouTube.href = `https://www.youtube.com/watch?v=${encodeURIComponent(song.videoId || '')}`;
        }
      }
    });

    // Safety watchdog: if a browser extension blocks YouTube postMessage handshake
    clearTimeout(state.ytReadyWatchdog);
    state.ytReadyWatchdog = setTimeout(() => {
      if (!state.ytPlayerReady && state.pendingYtVideoId) {
        const nextVid = state.pendingYtVideoId;
        state.pendingYtVideoId = null;
        mountFallbackYouTubeIframe(nextVid);
      }
    }, 4000);
  }

  // YouTube API global callback
  window.onYouTubeIframeAPIReady = function () {
    state.ytReady = true;
    if (state.pendingYtVideoId && isPlayerMode()) {
      const vid = state.pendingYtVideoId;
      state.pendingYtVideoId = null;
      ensureYouTubePlayer(vid);
    }
  };

  function scheduleAutoplayCheck() {
    clearTimeout(state.autoplayCheckTimer);
    state.autoplayCheckTimer = setTimeout(() => {
      if (!isPlayerMode() || !state.room.currentSong || !state.room.playback?.isPlaying) return;
      if (state.room.currentSong.source === 'youtube' && state.ytPlayer?.getPlayerState) {
        const st = state.ytPlayer.getPlayerState();
        // Only prompt tap-to-unmute if truly blocked (-1 unstarted / 5 cued), never while buffering (3)
        if (st === -1 || st === 5) {
          el.unlockOverlay.classList.remove('hidden');
        }
      }
    }, 4500);
  }

  function loadSongIntoPlayer(song) {
    if (!isPlayerMode()) return;

    if (!song) {
      stopAllLocalMedia();
      el.idleOverlay.classList.remove('hidden');
      state.loadedSongUid = null;
      return;
    }

    el.idleOverlay.classList.add('hidden');
    state.loadedSongUid = song.uid;

    if (song.source === 'youtube' && song.videoId) {
      stopHtmlMedia();
      ensureYouTubePlayer(song.videoId);
    } else if (song.source === 'local' && song.mediaUrl) {
      stopAllLocalMedia();
      if (song.mediaType === 'audio') {
        el.localAudioStage.classList.remove('hidden');
        el.audioTitle.textContent = song.title;
        el.audioArtist.textContent = song.artist || 'Nhạc Offline';
        el.localAudioPlayer.src = song.mediaUrl;
        applyVolumeAndRate();
        el.localAudioPlayer.play().catch(() => {
          el.unlockOverlay.classList.remove('hidden');
        });
      } else {
        el.localVideoPlayer.classList.remove('hidden');
        el.localVideoPlayer.src = song.mediaUrl;
        applyVolumeAndRate();
        el.localVideoPlayer.play().catch(() => {
          el.unlockOverlay.classList.remove('hidden');
        });
      }
    }
  }

  function getActiveHtmlMedia() {
    const song = state.room.currentSong;
    if (!song || song.source !== 'local') return null;
    return song.mediaType === 'audio' ? el.localAudioPlayer : el.localVideoPlayer;
  }

  function applyVolumeAndRate(force = false) {
    const { volume = 85, isMuted = false, playbackRate = 1 } = state.room.playback || {};
    const volFraction = isMuted ? 0 : volume / 100;

    if (state.ytPlayer && state.ytPlayerReady && typeof state.ytPlayer.setVolume === 'function') {
      try {
        if (force || state.lastAppliedVolume !== volume) {
          state.ytPlayer.setVolume(volume);
          state.lastAppliedVolume = volume;
        }
        if (force || state.lastAppliedMuted !== isMuted) {
          if (isMuted) state.ytPlayer.mute();
          else state.ytPlayer.unMute();
          state.lastAppliedMuted = isMuted;
        }
        if ((force || state.lastAppliedRate !== playbackRate) && typeof state.ytPlayer.setPlaybackRate === 'function') {
          state.ytPlayer.setPlaybackRate(playbackRate);
          state.lastAppliedRate = playbackRate;
        }
      } catch {}
    }

    [el.localVideoPlayer, el.localAudioPlayer].forEach((m) => {
      m.volume = volFraction;
      m.muted = isMuted;
      m.playbackRate = playbackRate;
    });
  }

  function handlePlayerCommand(cmd) {
    if (!isPlayerMode() || !cmd) return;
    const song = state.room.currentSong;
    const htmlMedia = getActiveHtmlMedia();

    switch (cmd.type) {
      case 'loadCurrent':
        if (!song) {
          if (state.loadedSongUid !== null) loadSongIntoPlayer(null);
        } else if (song.uid !== state.loadedSongUid) {
          loadSongIntoPlayer(song);
        }
        break;
      case 'play':
        if (song?.source === 'youtube' && state.ytPlayer?.playVideo) {
          state.ytPlayer.playVideo();
        } else if (htmlMedia) {
          htmlMedia.play().catch(() => el.unlockOverlay.classList.remove('hidden'));
        }
        wakeTvHud();
        break;
      case 'pause':
        if (song?.source === 'youtube' && state.ytPlayer?.pauseVideo) {
          state.ytPlayer.pauseVideo();
        } else if (htmlMedia) {
          htmlMedia.pause();
        }
        wakeTvHud();
        break;
      case 'replay':
        if (song?.source === 'youtube' && state.ytPlayer?.seekTo) {
          state.ytPlayer.seekTo(0, true);
          state.ytPlayer.playVideo();
        } else if (htmlMedia) {
          htmlMedia.currentTime = 0;
          htmlMedia.play().catch(() => {});
        }
        break;
      case 'seek':
        if (song?.source === 'youtube' && state.ytPlayer?.seekTo) {
          state.ytPlayer.seekTo(cmd.seconds, true);
        } else if (htmlMedia) {
          htmlMedia.currentTime = cmd.seconds;
        }
        break;
      case 'volume':
      case 'mute':
      case 'rate':
        applyVolumeAndRate();
        break;
    }
  }

  function syncPlayerWithRoom(forceLoad = false) {
    if (!isPlayerMode()) return;
    const song = state.room.currentSong;
    if (!song) {
      if (state.loadedSongUid !== null || forceLoad) {
        loadSongIntoPlayer(null);
      }
      return;
    }
    if (forceLoad || song.uid !== state.loadedSongUid) {
      loadSongIntoPlayer(song);
    }
    applyVolumeAndRate();
  }

  // Local media ended handlers
  [el.localVideoPlayer, el.localAudioPlayer].forEach((mediaEl) => {
    mediaEl.addEventListener('ended', () => {
      if (isPlayerMode() && state.room.currentSong) {
        socket.emit('player:ended', { uid: state.room.currentSong.uid });
      }
    });
    mediaEl.addEventListener('playing', () => {
      el.unlockOverlay.classList.add('hidden');
      wakeTvHud();
    });
  });

  // Periodic Progress Polling & Broadcast (every 3s on Player to keep TV CPU ultra-light)
  setInterval(() => {
    if (!isPlayerMode() || !state.room.currentSong) return;
    let cur = 0;
    let dur = 0;
    let playing = state.room.playback?.isPlaying || false;

    if (state.room.currentSong.source === 'youtube' && state.ytPlayer?.getCurrentTime) {
      try {
        cur = state.ytPlayer.getCurrentTime() || 0;
        dur = state.ytPlayer.getDuration() || 0;
        const st = state.ytPlayer.getPlayerState?.();
        if (st === 1) playing = true;
        else if (st === 2) playing = false;
      } catch {}
    } else {
      const m = getActiveHtmlMedia();
      if (m) {
        cur = m.currentTime || 0;
        dur = isFinite(m.duration) ? m.duration : 0;
        playing = !m.paused;
      }
    }

    if (state.mode !== 'tv' && !state.isSeeking) {
      updateProgressUI(cur, dur);
    }

    if (dur > 0) {
      socket.emit('player:syncProgress', { currentTime: cur, duration: dur, isPlaying: playing });
    }
  }, 3000);

  function updateProgressUI(cur, dur) {
    el.timeCurrent.textContent = formatTime(cur);
    el.timeDuration.textContent = formatTime(dur);
    if (dur > 0) {
      el.seekSlider.max = Math.floor(dur);
      el.seekSlider.value = Math.min(Math.floor(dur), Math.floor(cur));
    } else {
      el.seekSlider.max = 100;
      el.seekSlider.value = 0;
    }
  }

  // ---------- Render Room State (Now Playing, Controls, Queue, Devices) ----------
  function renderRoomState() {
    const { currentSong, queue = [], playback = {}, devices = [] } = state.room;

    // Now Playing
    document.body.classList.toggle('tv-playing', Boolean(currentSong));
    if (currentSong) {
      if (state.mode === 'tv' && state.lastTvHudSongUid !== currentSong.uid) {
        state.lastTvHudSongUid = currentSong.uid;
        wakeTvHud();
      }
      el.tvNowTitle.textContent = currentSong.title;
    } else {
      state.lastTvHudSongUid = null;
      el.tvNowTitle.textContent = 'Chưa chọn bài hát';
    }

    // TV Next Up
    el.tvNextTitle.textContent = queue.length > 0 ? queue[0].title : 'Chưa có bài kế tiếp';

    // In TV mode, skip updating hidden queue/control DOM to save TV CPU & prevent video stutter!
    if (state.mode === 'tv') {
      syncPlayerWithRoom(false);
      return;
    }

    if (currentSong) {
      el.nowTitle.textContent = currentSong.title;
      el.nowSub.textContent = currentSong.artist || 'Karaoke Gia Đình';
      el.nowSourceBadge.hidden = false;
      el.nowSourceBadge.textContent = currentSong.source === 'local' ? '💾 Offline' : '▶ YouTube';
      el.nowSingerBadge.hidden = false;
      el.nowSingerBadge.textContent = `🎤 ${currentSong.addedBy || 'Gia đình'}`;
    } else {
      el.nowTitle.textContent = 'Chưa có bài hát nào đang phát';
      el.nowSub.textContent = 'Hãy tìm và chọn bài hát yêu thích của gia đình';
      el.nowSourceBadge.hidden = true;
      el.nowSingerBadge.hidden = true;
      updateProgressUI(0, 0);
    }

    // Transport Controls
    el.playPauseIcon.textContent = playback.isPlaying ? '⏸️' : '▶️';
    el.playPauseLabel.textContent = playback.isPlaying ? 'Tạm dừng' : 'Phát';
    el.volumeSlider.value = playback.volume ?? 85;
    el.btnMute.textContent = playback.isMuted || playback.volume === 0 ? '🔇' : '🔊';
    el.speedBtns.forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.rate) === Number(playback.playbackRate || 1));
    });

    // Queue list (both Left compact panel & Right spacious full-height view)
    el.queueCountBadge.textContent = queue.length;
    el.queueCountText.textContent = queue.length;
    el.rightQueueBadge.textContent = queue.length;
    el.rightQueueCountText.textContent = queue.length;

    if (currentSong) {
      el.fullQueueNowBody.innerHTML = `
        <div class="full-queue-now-info">
          <div class="full-queue-now-title">${escapeHtml(currentSong.title)}</div>
          <div class="full-queue-now-meta">🎤 ${escapeHtml(currentSong.addedBy || 'Gia đình')} • ${
        currentSong.source === 'local' ? '💾 Offline' : escapeHtml(currentSong.artist || 'YouTube Karaoke')
      }</div>
        </div>
        <button class="btn btn-primary btn-sm" id="btnFullQueueNext">⏭️ Qua bài</button>
      `;
    } else {
      el.fullQueueNowBody.innerHTML = `<span class="empty-inline">Chưa có bài hát nào đang phát. Hãy chọn bài hát yêu thích!</span>`;
    }

    if (!queue.length) {
      el.queueList.innerHTML = `<div class="empty-state-mini">Chưa có bài nào trong hàng đợi. Hãy chọn bài hát tiếp theo nhé!</div>`;
      el.fullQueueList.innerHTML = `<div class="empty-state"><p>Danh sách chờ đang trống. Bấm <b>+ Chọn thêm bài</b> để thêm bài hát cho gia đình nhé!</p></div>`;
    } else {
      el.queueList.innerHTML = queue
        .map(
          (song, idx) => `
          <div class="queue-item ${idx === 0 ? 'is-next' : ''}">
            <div class="queue-index">${idx + 1}</div>
            ${
              song.thumbnail
                ? `<img class="queue-thumb" src="${escapeHtml(song.thumbnail)}" alt="" loading="lazy" />`
                : `<div class="queue-thumb">${song.mediaType === 'audio' ? '🎵' : '🎬'}</div>`
            }
            <div class="queue-info">
              <div class="queue-title">${escapeHtml(song.title)}</div>
              <div class="queue-meta">${idx === 0 ? '⚡ Sắp hát • ' : ''}🎤 ${escapeHtml(song.addedBy || 'Gia đình')} • ${
            song.source === 'local' ? 'Offline' : escapeHtml(song.duration || 'YouTube')
          }</div>
            </div>
            <div class="queue-actions">
              <button class="q-btn" data-q-play="${escapeHtml(song.uid)}" title="Phát ngay">▶️</button>
              ${idx > 0 ? `<button class="q-btn q-btn-priority" data-q-top="${escapeHtml(song.uid)}" title="Ưu tiên lên #1">⬆️</button>` : ''}
              <button class="q-btn q-btn-danger" data-q-del="${escapeHtml(song.uid)}" title="Xóa khỏi hàng đợi">✕</button>
            </div>
          </div>
        `
        )
        .join('');

      el.fullQueueList.innerHTML = queue
        .map(
          (song, idx) => `
          <div class="full-queue-card ${idx === 0 ? 'is-next' : ''}">
            <div class="full-queue-num">${idx + 1}</div>
            ${
              song.thumbnail
                ? `<img class="full-queue-thumb" src="${escapeHtml(song.thumbnail)}" alt="" loading="lazy" />`
                : `<div class="full-queue-thumb">${song.mediaType === 'audio' ? '🎵' : '🎬'}</div>`
            }
            <div class="full-queue-info">
              <div class="full-queue-title">${escapeHtml(song.title)}</div>
              <div class="full-queue-meta">${idx === 0 ? '<span class="next-up-pill">⚡ SẮP HÁT TIẾP THEO</span>' : ''}🎤 ${escapeHtml(song.addedBy || 'Gia đình')} • ${
            song.source === 'local' ? '💾 Offline' : escapeHtml(song.duration || 'YouTube')
          }</div>
            </div>
            <div class="full-queue-actions">
              <button class="btn btn-primary btn-sm" data-q-play="${escapeHtml(song.uid)}">▶️ Hát ngay</button>
              ${idx > 0 ? `<button class="btn-queue-priority" data-q-top="${escapeHtml(song.uid)}">⬆️ Ưu tiên</button>` : ''}
              <button class="btn-queue-delete" data-q-del="${escapeHtml(song.uid)}" title="Xóa khỏi hàng đợi">✕ Xóa</button>
            </div>
          </div>
        `
        )
        .join('');
    }

    // Connected Devices List in Modal
    el.deviceCount.textContent = devices.length;
    el.connectedDevicesList.innerHTML = devices
      .map((d) => {
        const icon = d.role === 'tv' ? '📺' : d.role === 'remote' ? '📱' : '🎤';
        return `<li class="device-pill">${icon} ${escapeHtml(d.name)}</li>`;
      })
      .join('');

    syncPlayerWithRoom(false);
  }

  // ---------- Search, Discovery & Library ----------
  const TAB_LABELS = {
    trending: '🔥 Karaoke Thịnh Hành Hôm Nay',
    nhactre: '🎵 Karaoke Nhạc Trẻ Hot',
    bolero: '🎻 Karaoke Bolero & Trữ Tình',
    remix: '🥁 Karaoke Nhạc Sống / Remix',
    songca: '👫 Karaoke Song Ca Nam Nữ',
    nhacdo: '🇻🇳 Karaoke Nhạc Đỏ & Quê Hương',
    nhacngoai: '🌍 Karaoke Nhạc Quốc Tế',
    thieunhi: '🧸 Karaoke Thiếu Nhi Vui Nhộn',
    local: '💾 Kho Nhạc Offline Trên Máy',
    favorites: '❤️ Bài Hát Yêu Thích Của Gia Đình',
    playlists: '📂 Bộ Sưu Tập Gia Đình',
    history: '🕒 Lịch Sử Bài Đã Hát'
  };

  function showLoading(msg = 'Đang tìm kiếm kho bài hát Karaoke...') {
    el.songsContainer.innerHTML = `
      <div class="loading-state">
        <div class="spinner"></div>
        <p>${escapeHtml(msg)}</p>
      </div>
    `;
  }

  function isFavorited(songId) {
    return state.favorites.some((s) => s.id === songId);
  }

  function updateFavoriteButtons() {
    $$('[data-fav-id]').forEach((btn) => {
      const fav = isFavorited(btn.dataset.favId);
      btn.classList.toggle('active', fav);
      btn.textContent = fav ? '❤️' : '🤍';
    });
  }

  // ---------- Persistent Family Frequently-Sung Songs (saved permanently in device storage, max 100 songs ~25KB) ----------
  const FAMILY_TOP_KEY = 'karaoke_family_top_v1';
  const FAMILY_TOP_MAX = 100;

  function normalizeVi(str) {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase();
  }

  function loadFamilyTopSongs() {
    try {
      const raw = localStorage.getItem(FAMILY_TOP_KEY);
      const arr = JSON.parse(raw || '[]');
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
  }

  function getFamilyCountMap() {
    const map = new Map();
    for (const s of loadFamilyTopSongs()) {
      map.set(s.id, s.count || 1);
    }
    return map;
  }

  function renderSongsList(songs, opts = {}) {
    state.displayedSongs = songs || [];
    if (!songs || !songs.length) {
      el.songsContainer.innerHTML = `
        <div class="empty-state">
          <p>${escapeHtml(opts.emptyMessage || 'Chưa có bài hát nào ở mục này.')}</p>
        </div>
      `;
      return;
    }

    const freqMap = getFamilyCountMap();

    el.songsContainer.innerHTML = songs
      .map((song, idx) => {
        const isLocal = song.source === 'local';
        const sungCount = song._familyCount || freqMap.get(song.id) || 0;
        return `
          <article class="song-card ${sungCount > 0 ? 'is-frequent' : ''}" data-song-idx="${idx}">
            <div class="song-thumb-wrap" data-action="pick" data-idx="${idx}" title="Chọn hát bài này">
              ${
                song.thumbnail
                  ? `<img class="song-thumb" src="${escapeHtml(song.thumbnail)}" alt="" loading="lazy" />`
                  : `<div class="song-thumb-offline">${song.mediaType === 'audio' ? '🎵' : '🎬'}</div>`
              }
              ${sungCount > 0 ? `<span class="song-source-tag tag-frequent">${sungCount > 1 ? `⭐ ${sungCount} lần` : '⭐ Đã hát'}</span>` : isLocal ? `<span class="song-source-tag tag-local">Offline</span>` : ''}
              ${song.duration ? `<span class="song-duration">${escapeHtml(song.duration)}</span>` : ''}
            </div>

            <div class="song-info">
              <div class="song-title">${escapeHtml(song.title)}</div>
              <div class="song-artist">${escapeHtml(song.artist || 'YouTube Karaoke')}</div>
            </div>

            <div class="song-actions">
              <button class="btn-pick" data-action="pick" data-idx="${idx}">+ Chọn bài</button>
              <button class="btn-priority" data-action="priority" data-idx="${idx}" title="Ưu tiên hát kế tiếp">⚡ Ưu tiên</button>
            </div>
          </article>
        `;
      })
      .join('');
  }

  async function performSearch(query) {
    const q = String(query || '').trim();
    state.searchQuery = q;
    el.btnClearSearch.classList.toggle('hidden', !q);

    if (!q) {
      loadTab(state.activeTab);
      return;
    }

    el.librarySubbar.classList.remove('hidden');
    el.subbarTitle.textContent = `🔍 Kết quả: "${q}"`;
    el.subbarActions.innerHTML = `<button class="btn btn-ghost btn-sm" id="btnBackToTabs">✕ Xóa tìm kiếm</button>`;

    // Instant 0ms local match from family's saved frequent songs while YouTube loads!
    const needle = normalizeVi(q);
    const localMatches = loadFamilyTopSongs()
      .filter((s) => normalizeVi(s.title).includes(needle) || normalizeVi(s.artist).includes(needle))
      .slice(0, 6)
      .map((s) => ({ ...s, _familyCount: s.count }));

    if (localMatches.length) {
      renderSongsList(localMatches);
    } else {
      showLoading(`Đang tìm "${q}" trên YouTube...`);
    }

    try {
      const res = await fetch(
        `/api/search?q=${encodeURIComponent(q)}&mode=${encodeURIComponent(state.searchMode)}&source=youtube`
      );
      const data = await res.json();
      if (state.searchQuery !== q) return;
      const ytList = data.youtube || [];
      const seen = new Set(localMatches.map((s) => s.id));
      const combined = [...localMatches, ...ytList.filter((s) => !seen.has(s.id))];
      if (data.youtubeError) {
        showToast(data.youtubeError);
      }
      renderSongsList(combined, {
        emptyMessage: data.youtubeError || `Không tìm thấy bài hát nào cho "${q}". Hãy thử từ khóa ngắn hơn nhé!`
      });
    } catch {
      if (!localMatches.length) {
        renderSongsList([], { emptyMessage: 'Không kết nối được tới máy chủ Karaoke.' });
      }
    }
  }

  async function loadTab(tab) {
    state.activeTab = tab;
    state.searchQuery = '';
    el.searchInput.value = '';
    el.btnClearSearch.classList.add('hidden');

    el.searchBoxWrap.classList.remove('hidden');
    el.librarySubbar.classList.add('hidden');
    el.subbarActions.innerHTML = '';

    // Show family's frequently-sung songs IMMEDIATELY (0ms) right at the top!
    const familyTop = loadFamilyTopSongs()
      .slice(0, 15)
      .map((s) => ({ ...s, _familyCount: s.count }));

    if (familyTop.length) {
      renderSongsList(familyTop);
    } else {
      showLoading('Đang tải danh sách bài hát Karaoke...');
    }

    // Fetch trending suggestions in background and append below family top songs
    try {
      const res = await fetch(`/api/suggestions?category=${encodeURIComponent(tab)}`);
      const data = await res.json();
      if (state.searchQuery) return; // user started searching in the meantime
      if (data.error) showToast(data.error);
      const seen = new Set(familyTop.map((s) => s.id));
      const merged = [...familyTop, ...(data.songs || []).filter((s) => !seen.has(s.id))];
      renderSongsList(merged, {
        emptyMessage: data.error || 'Không tải được gợi ý bài hát.'
      });
    } catch {
      if (!familyTop.length) {
        renderSongsList([], { emptyMessage: 'Không kết nối được YouTube. Hãy kiểm tra lại mạng Wi-Fi nhé!' });
      }
    }
  }

  async function fetchFavorites() {
    try {
      const res = await fetch('/api/favorites');
      const data = await res.json();
      state.favorites = data.favorites || [];
    } catch {}
  }

  async function fetchHistory() {
    try {
      const res = await fetch('/api/history');
      const data = await res.json();
      state.history = data.history || [];
    } catch {}
  }

  async function fetchPlaylists() {
    try {
      const res = await fetch('/api/playlists');
      const data = await res.json();
      state.playlists = data.playlists || [];
      if (!state.selectedPlaylistId || !state.playlists.some((p) => p.id === state.selectedPlaylistId)) {
        state.selectedPlaylistId = state.playlists[0]?.id || null;
      }
    } catch {}
  }

  function renderPlaylistsView() {
    el.playlistsChips.innerHTML = state.playlists
      .map(
        (pl) => `
        <button class="pl-chip ${pl.id === state.selectedPlaylistId ? 'active' : ''}" data-select-pl="${escapeHtml(pl.id)}">
          <span>📂 ${escapeHtml(pl.name)}</span>
          <small>(${pl.songs.length})</small>
        </button>
      `
      )
      .join('');

    const current = state.playlists.find((p) => p.id === state.selectedPlaylistId);
    if (!current) {
      renderSongsList([], { emptyMessage: 'Hãy tạo một bộ sưu tập mới bên trên!' });
      return;
    }

    el.subbarTitle.textContent = `📂 ${current.name} (${current.songs.length} bài)`;
    el.subbarActions.innerHTML = current.songs.length
      ? `<button class="btn btn-primary btn-sm" id="btnQueueWholePlaylist">▶️ Hát cả bộ sưu tập</button>`
      : '';

    renderSongsList(current.songs, {
      playlistRemoveId: current.id,
      emptyMessage: `Bộ sưu tập "${current.name}" chưa có bài nào. Bấm nút 📂 ở bất kỳ bài hát nào để thêm vào đây!`
    });
  }

  async function toggleFavorite(song) {
    try {
      const res = await fetch('/api/favorites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ song })
      });
      const data = await res.json();
      state.favorites = data.favorites || [];
      updateFavoriteButtons();
      showToast(data.favorited ? `❤️ Đã lưu "${song.title}" vào Yêu thích` : `Đã bỏ yêu thích "${song.title}"`);
      if (state.activeTab === 'favorites') {
        renderSongsList(state.favorites, {
          emptyMessage: 'Chưa có bài yêu thích nào.'
        });
      }
    } catch {
      showToast('Không thể lưu bài yêu thích');
    }
  }

  async function openPlaylistModal(song) {
    state.playlistTargetSong = song;
    await fetchPlaylists();
    el.playlistModalSongTitle.textContent = `🎤 ${song.title}`;
    el.playlistModalChoices.innerHTML = state.playlists
      .map(
        (pl) => `
        <button class="playlist-choice-btn" data-add-to-pl="${escapeHtml(pl.id)}">
          <span>📂 ${escapeHtml(pl.name)}</span>
          <span>${pl.songs.length} bài +</span>
        </button>
      `
      )
      .join('');
    el.playlistModal.classList.remove('hidden');
  }

  // ---------- QR Code & Server Info ----------
  async function loadServerInfo() {
    try {
      const res = await fetch('/api/info');
      state.serverInfo = await res.json();
      refreshQrCodes();
    } catch {}
  }

  async function refreshQrCodes() {
    const baseUrl = state.serverInfo?.publicUrl || window.location.origin;
    const remoteUrl = `${baseUrl}/?mode=remote&room=${encodeURIComponent(state.roomCode)}`;
    const ipadUrl = `${baseUrl}/?mode=ipad&room=${encodeURIComponent(state.roomCode)}`;

    el.remoteShareUrl.value = remoteUrl;
    el.ipadShareUrl.value = ipadUrl;
    el.inputRoomCode.value = state.roomCode;
    el.inputDeviceName.value = state.deviceName;

    try {
      const res = await fetch(`/api/qrcode?text=${encodeURIComponent(remoteUrl)}`);
      const data = await res.json();
      if (data.dataUrl) {
        el.modalQrImage.src = data.dataUrl;
        el.tvQrImage.src = data.dataUrl;
      }
    } catch {}
  }

  // ---------- Event Listeners ----------
  // Mode Switcher
  el.modeBtns.forEach((btn) => {
    btn.addEventListener('click', () => setMode(btn.dataset.mode, { userTriggered: true }));
  });

  el.btnTvExit.addEventListener('click', () => setMode('ipad', { userTriggered: true }));
  el.btnTvToggleQr.addEventListener('click', () => {
    el.tvQrWidget.classList.toggle('qr-collapsed');
  });

  // Wake TV HUD on mouse/touch
  ['mousemove', 'touchstart', 'click'].forEach((evt) => {
    el.playerViewport.addEventListener(evt, wakeTvHud, { passive: true });
  });

  // Unlock Audio Overlay (iPad Safari)
  el.btnUnlockAudio.addEventListener('click', () => {
    el.unlockOverlay.classList.add('hidden');
    const song = state.room.currentSong;
    if (!song) return;
    if (song.source === 'youtube' && state.ytPlayer?.playVideo) {
      state.ytPlayer.unMute?.();
      state.ytPlayer.playVideo();
    } else {
      const m = getActiveHtmlMedia();
      if (m) {
        m.muted = false;
        m.play().catch(() => {});
      }
    }
  });

  // Error Recovery Overlay
  el.btnFindAlternative.addEventListener('click', () => {
    const song = state.room.currentSong;
    el.errorOverlay.classList.add('hidden');
    if (state.mode === 'tv') setMode('ipad');
    setRightView('browse');
    if (song) {
      const cleanTitle = song.title.replace(/\[.*?\]|\(.*?\)/g, '').trim();
      el.searchInput.value = cleanTitle;
      performSearch(cleanTitle);
    }
  });

  el.btnErrorNext.addEventListener('click', () => {
    el.errorOverlay.classList.add('hidden');
    socket.emit('player:next');
  });

  // Idle Buttons
  el.btnIdleBrowse.addEventListener('click', () => {
    if (state.mode === 'tv') setMode('ipad');
    el.searchInput.focus();
  });
  el.btnIdleQr.addEventListener('click', () => {
    refreshQrCodes();
    el.connectModal.classList.remove('hidden');
  });

  // Transport Controls (buffered via safeEmit so no tap is ever lost during brief Wi-Fi blips)
  el.btnPlayPause.addEventListener('click', () => safeEmit('player:togglePlay'));
  el.btnNext.addEventListener('click', () => safeEmit('player:next'));
  el.btnReplay.addEventListener('click', () => safeEmit('player:replay'));
  el.btnMute.addEventListener('click', () => safeEmit('player:mute'));

  el.volumeSlider.addEventListener('input', (e) => {
    safeEmit('player:volume', { volume: Number(e.target.value) });
  });

  el.seekSlider.addEventListener('pointerdown', () => {
    state.isSeeking = true;
  });
  el.seekSlider.addEventListener('input', (e) => {
    el.timeCurrent.textContent = formatTime(Number(e.target.value));
  });
  el.seekSlider.addEventListener('change', (e) => {
    state.isSeeking = false;
    socket.emit('player:seek', { seconds: Number(e.target.value) });
  });

  el.speedBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      socket.emit('player:rate', { rate: Number(btn.dataset.rate) });
    });
  });

  el.btnFullscreen.addEventListener('click', () => {
    const target = state.mode === 'tv' ? document.documentElement : el.playerViewport;
    if (!document.fullscreenElement && !document.webkitFullscreenElement) {
      if (target.requestFullscreen) target.requestFullscreen().catch(() => {});
      else if (target.webkitRequestFullscreen) target.webkitRequestFullscreen();
      else if (el.localVideoPlayer.webkitEnterFullscreen && !el.localVideoPlayer.classList.contains('hidden')) {
        el.localVideoPlayer.webkitEnterFullscreen();
      } else {
        setMode(state.mode === 'tv' ? 'ipad' : 'tv');
      }
    } else {
      if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
      else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
    }
  });

  // Cheer Buttons
  el.cheerBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      socket.emit('cheer:send', {
        emoji: btn.dataset.emoji,
        label: btn.dataset.label,
        sender: state.deviceName
      });
    });
  });

  // Right Panel View Switcher (Browse Songs vs Full Queue)
  function setRightView(view) {
    const isQueue = view === 'queue';
    el.rightBrowseView.classList.toggle('hidden', isQueue);
    el.rightQueueView.classList.toggle('hidden', !isQueue);
    el.rightSwitchBtns.forEach((b) => b.classList.toggle('active', b.dataset.rightView === view));
  }

  el.rightSwitchBtns.forEach((btn) => {
    btn.addEventListener('click', () => setRightView(btn.dataset.rightView));
  });

  el.btnExpandQueue.addEventListener('click', () => setRightView('queue'));
  el.btnBackToBrowse.addEventListener('click', () => setRightView('browse'));

  el.fullQueueNowBody.addEventListener('click', (e) => {
    if (e.target.closest('#btnFullQueueNext')) safeEmit('player:next');
  });

  // Queue Actions (Event Delegation for both left & full right queue)
  function handleQueueListClick(e) {
    const playBtn = e.target.closest('[data-q-play]');
    const topBtn = e.target.closest('[data-q-top]');
    const delBtn = e.target.closest('[data-q-del]');
    if (playBtn) safeEmit('queue:playQueuedNow', { uid: playBtn.dataset.qPlay });
    else if (topBtn) safeEmit('queue:prioritize', { uid: topBtn.dataset.qTop });
    else if (delBtn) safeEmit('queue:remove', { uid: delBtn.dataset.qDel });
  }

  el.queueList.addEventListener('click', handleQueueListClick);
  el.fullQueueList.addEventListener('click', handleQueueListClick);

  function confirmClearQueue() {
    if (!state.room.queue.length) return;
    if (confirm('Xóa toàn bộ bài hát trong danh sách chờ?')) {
      socket.emit('queue:clear');
    }
  }

  el.btnClearQueue.addEventListener('click', confirmClearQueue);
  el.btnClearQueueFull.addEventListener('click', confirmClearQueue);

  el.btnOpenQueueMobile.addEventListener('click', () => {
    const isQueueOpen = !el.rightQueueView.classList.contains('hidden');
    setRightView(isQueueOpen ? 'browse' : 'queue');
  });
  el.btnCloseQueueMobile.addEventListener('click', () => {
    el.queuePanel.classList.remove('mobile-open');
  });

  // Search Form & Filter Chips
  el.searchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    el.searchInput.blur();
    performSearch(el.searchInput.value);
  });

  el.searchInput.addEventListener('input', () => {
    el.btnClearSearch.classList.toggle('hidden', !el.searchInput.value.trim());
  });

  el.btnClearSearch.addEventListener('click', () => {
    el.searchInput.value = '';
    el.btnClearSearch.classList.add('hidden');
    loadTab(state.activeTab);
  });

  // Voice Search (vi-VN)
  el.btnVoiceSearch.addEventListener('click', () => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      showToast('Trình duyệt này chưa hỗ trợ tìm kiếm giọng nói. Hãy gõ tên bài hát nhé!');
      return;
    }
    const rec = new SpeechRec();
    rec.lang = 'vi-VN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    el.btnVoiceSearch.classList.add('listening');
    showToast('🎙️ Đang nghe... Hãy nói tên bài hát!');

    rec.onresult = (ev) => {
      const text = ev.results?.[0]?.[0]?.transcript || '';
      if (text) {
        el.searchInput.value = text;
        performSearch(text);
      }
    };
    rec.onerror = () => showToast('Không nghe rõ, bạn hãy thử lại nhé!');
    rec.onend = () => el.btnVoiceSearch.classList.remove('listening');
    rec.start();
  });

  // Subbar dynamic actions
  el.subbarActions.addEventListener('click', async (e) => {
    if (e.target.closest('#btnBackToTabs')) {
      loadTab(state.activeTab);
    } else if (e.target.closest('#btnClearHistory')) {
      await fetch('/api/history', { method: 'DELETE' });
      state.history = [];
      renderSongsList([], { emptyMessage: 'Đã xóa lịch sử hát.' });
      el.subbarActions.innerHTML = '';
    } else if (e.target.closest('#btnQueueWholePlaylist')) {
      const pl = state.playlists.find((p) => p.id === state.selectedPlaylistId);
      if (pl && pl.songs.length) {
        socket.emit('queue:addMany', { songs: pl.songs, addedBy: state.deviceName });
      }
    }
  });

  // Song List Actions (Event Delegation)
  el.songsContainer.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;

    if (action === 'delete-local') {
      if (!confirm('Xóa file nhạc Offline này khỏi máy?')) return;
      const res = await fetch(`/api/local-songs/${encodeURIComponent(btn.dataset.encoded)}`, {
        method: 'DELETE'
      });
      if (res.ok) {
        showToast('🗑️ Đã xóa file nhạc Offline');
        loadTab('local');
      }
      return;
    }

    if (action === 'remove-from-pl') {
      const plId = btn.dataset.plId;
      const songId = btn.dataset.songId;
      const res = await fetch(`/api/playlists/${encodeURIComponent(plId)}/songs/${encodeURIComponent(songId)}`, {
        method: 'DELETE'
      });
      if (res.ok) {
        const data = await res.json();
        state.playlists = data.playlists || [];
        renderPlaylistsView();
        showToast('Đã bỏ bài khỏi bộ sưu tập');
      }
      return;
    }

    const idx = Number(btn.dataset.idx);
    const song = state.displayedSongs[idx];
    if (!song) return;

    if (action === 'pick') {
      recordFamilyTopSong(song);
      safeEmit('queue:add', { song, priority: false, addedBy: state.deviceName });
      const orig = btn.textContent;
      if (btn.classList.contains('btn-pick')) {
        btn.textContent = '✓ Đã chọn';
        setTimeout(() => { btn.textContent = orig; }, 900);
      }
    } else if (action === 'priority') {
      recordFamilyTopSong(song);
      safeEmit('queue:add', { song, priority: true, addedBy: state.deviceName });
      const orig = btn.textContent;
      btn.textContent = '✓ Đã ưu tiên';
      setTimeout(() => { btn.textContent = orig; }, 900);
    } else if (action === 'fav') {
      toggleFavorite(song);
    } else if (action === 'playlist') {
      openPlaylistModal(song);
    }
  });

  // Playlist modal selection

  el.playlistModalChoices.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-add-to-pl]');
    if (!btn || !state.playlistTargetSong) return;
    const plId = btn.dataset.addToPl;
    const res = await fetch(`/api/playlists/${encodeURIComponent(plId)}/songs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ song: state.playlistTargetSong })
    });
    if (res.ok) {
      const data = await res.json();
      state.playlists = data.playlists || [];
      el.playlistModal.classList.add('hidden');
      showToast(`✅ Đã thêm vào "${data.playlist.name}"`);
      if (state.activeTab === 'playlists') renderPlaylistsView();
    }
  });

  // Connect & QR Modal
  el.btnOpenConnect.addEventListener('click', () => {
    refreshQrCodes();
    el.connectModal.classList.remove('hidden');
  });

  $$('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById(btn.dataset.closeModal)?.classList.add('hidden');
    });
  });

  [el.connectModal, el.playlistModal].forEach((modal) => {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.classList.add('hidden');
    });
  });

  el.btnRandomRoom.addEventListener('click', () => {
    const code = String(Math.floor(1000 + Math.random() * 9000));
    el.inputRoomCode.value = code;
  });

  el.btnApplyRoom.addEventListener('click', () => {
    const newCode = el.inputRoomCode.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'HOME';
    const newName = el.inputDeviceName.value.trim().slice(0, 28) || defaultDeviceName();
    state.roomCode = newCode;
    state.deviceName = newName;
    joinCurrentRoom();
    showToast(`✅ Đã vào phòng ${newCode} (${newName})`);
  });

  async function copyText(text, label) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`📋 Đã sao chép ${label}`);
    } catch {
      showToast('Hãy bôi đen đường link và sao chép thủ công nhé!');
    }
  }

  el.btnCopyRemoteUrl.addEventListener('click', () => copyText(el.remoteShareUrl.value, 'link Điều khiển'));
  el.btnCopyIpadUrl.addEventListener('click', () => copyText(el.ipadShareUrl.value, 'link iPad'));

  // Register PWA Service Worker
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }

  // ---------- Initialize App ----------
  setMode(state.mode);
  loadServerInfo();
  fetchFavorites().then(() => loadTab('trending'));
})();
