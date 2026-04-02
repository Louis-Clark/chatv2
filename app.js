import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {
  getDatabase,
  ref,
  push,
  onValue,
  set,
  update,
  remove,
  get,
  serverTimestamp,
  onDisconnect,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js';
import {
  getStorage,
  ref as storageRef,
  uploadBytes,
  getDownloadURL,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js';

const config = {
  firebase: {
    apiKey: 'REPLACE_ME',
    authDomain: 'REPLACE_ME',
    databaseURL: 'REPLACE_ME',
    projectId: 'REPLACE_ME',
    storageBucket: 'REPLACE_ME',
    messagingSenderId: 'REPLACE_ME',
    appId: 'REPLACE_ME',
  },
  cloudinary: {
    cloudName: 'REPLACE_ME',
    uploadPreset: 'REPLACE_ME',
  },
};

const app = initializeApp(config.firebase);
const db = getDatabase(app);
const storage = getStorage(app);
const state = {
  username: localStorage.getItem('chatv2.username') || `guest${Math.floor(Math.random() * 1000)}`,
  color: localStorage.getItem('chatv2.color') || '#4dabf7',
  theme: localStorage.getItem('chatv2.theme') || 'dark',
  sound: localStorage.getItem('chatv2.sound') !== 'off',
  status: localStorage.getItem('chatv2.status') || '',
  room: localStorage.getItem('chatv2.room') || 'general',
  replyTo: null,
  currentPath: '',
  youtubePlayers: new Map(),
  mediaRecorder: null,
  mediaChunks: [],
  recordStart: 0,
  recordTimer: null,
};

const $ = (id) => document.getElementById(id);
const el = {
  usernameInput: $('usernameInput'), colorPicker: $('colorPicker'), saveIdentityBtn: $('saveIdentityBtn'),
  statusInput: $('statusInput'), roomInput: $('roomInput'), addRoomBtn: $('addRoomBtn'), roomList: $('roomList'),
  dmInput: $('dmInput'), openDmBtn: $('openDmBtn'), dmList: $('dmList'), themeToggleBtn: $('themeToggleBtn'),
  soundToggle: $('soundToggle'), onlineCount: $('onlineCount'), typingStatus: $('typingStatus'),
  activeConversationLabel: $('activeConversationLabel'), messageList: $('messageList'), composer: $('composer'),
  messageInput: $('messageInput'), fileInput: $('fileInput'), uploadBtn: $('uploadBtn'), emojiBtn: $('emojiBtn'),
  recordBtn: $('recordBtn'), stopRecordBtn: $('stopRecordBtn'), recordingTimer: $('recordingTimer'),
  clearBtn: $('clearBtn'), resetBtn: $('resetBtn'), replyPreview: $('replyPreview'),
  announcement: $('announcement'), searchBtn: $('searchBtn'), searchDialog: $('searchDialog'), searchInput: $('searchInput'),
  searchResults: $('searchResults'), pinsBtn: $('pinsBtn'), pinsDialog: $('pinsDialog'), pinsList: $('pinsList'),
  eventsBtn: $('eventsBtn'), eventsDialog: $('eventsDialog'), eventText: $('eventText'), eventWhen: $('eventWhen'), saveEventBtn: $('saveEventBtn'), eventsList: $('eventsList'),
};

function init() {
  el.usernameInput.value = state.username;
  el.colorPicker.value = state.color;
  el.statusInput.value = state.status;
  el.soundToggle.checked = state.sound;
  document.body.classList.toggle('light', state.theme === 'light');
  watchPresence();
  mountConversation(state.room, false);
  bindEvents();
  renderRooms();
}

function bindEvents() {
  el.saveIdentityBtn.onclick = saveIdentity;
  el.addRoomBtn.onclick = () => switchRoom(el.roomInput.value.trim());
  el.openDmBtn.onclick = () => openDm(el.dmInput.value.trim());
  el.themeToggleBtn.onclick = toggleTheme;
  el.soundToggle.onchange = () => {
    state.sound = el.soundToggle.checked;
    localStorage.setItem('chatv2.sound', state.sound ? 'on' : 'off');
  };
  el.composer.onsubmit = sendMessage;
  el.uploadBtn.onclick = () => el.fileInput.click();
  el.fileInput.onchange = uploadSelectedFile;
  el.emojiBtn.onclick = () => el.messageInput.focus();
  el.messageInput.oninput = () => signalTyping(true);
  el.clearBtn.onclick = clearConversation;
  el.resetBtn.onclick = resetLocal;
  el.searchBtn.onclick = () => el.searchDialog.showModal();
  el.searchInput.oninput = doSearch;
  el.pinsBtn.onclick = () => { renderPins(); el.pinsDialog.showModal(); };
  el.eventsBtn.onclick = () => { renderEvents(); el.eventsDialog.showModal(); };
  el.saveEventBtn.onclick = saveEvent;
  el.recordBtn.onclick = startRecording;
  el.stopRecordBtn.onclick = stopRecording;
}

function saveIdentity() {
  state.username = (el.usernameInput.value || 'guest').trim().slice(0, 24);
  state.color = el.colorPicker.value;
  state.status = el.statusInput.value.trim().slice(0, 60);
  localStorage.setItem('chatv2.username', state.username);
  localStorage.setItem('chatv2.color', state.color);
  localStorage.setItem('chatv2.status', state.status);
  set(ref(db, `profiles/${safe(state.username)}`), {
    username: state.username, color: state.color, status: state.status, updatedAt: serverTimestamp(),
  });
}

function switchRoom(name) {
  const room = safe(name || 'general');
  state.room = room;
  localStorage.setItem('chatv2.room', room);
  mountConversation(room, false);
  renderRooms();
}

function openDm(peer) {
  if (!peer || safe(peer) === safe(state.username)) return;
  const sorted = [safe(state.username), safe(peer)].sort().join('__');
  mountConversation(sorted, true, peer);
  renderDMs(peer);
}

function getPath(id, isDm) {
  return isDm ? `dms/${id}` : `rooms/${id}`;
}

function mountConversation(id, isDm, label = '') {
  destroyPlayers();
  state.currentPath = getPath(id, isDm);
  el.activeConversationLabel.textContent = isDm ? `@${label}` : `#${id}`;
  el.messageInput.placeholder = `Message ${el.activeConversationLabel.textContent}`;
  onValue(ref(db, `${state.currentPath}/messages`), (snap) => renderMessages(snap.val() || {}));
  onValue(ref(db, `${state.currentPath}/typing`), (snap) => renderTyping(snap.val() || {}));
  onValue(ref(db, `${state.currentPath}/pins`), () => {});
}

function sendMessage(evt) {
  evt.preventDefault();
  const raw = el.messageInput.value.trim();
  if (!raw) return;
  const msg = {
    username: state.username,
    color: state.color,
    text: raw,
    createdAt: Date.now(),
    replyTo: state.replyTo,
    mentions: extractMentions(raw),
    edits: [],
    deleted: false,
    reactions: {},
    status: state.status,
  };
  const media = detectMedia(raw);
  if (media) msg.media = media;
  push(ref(db, `${state.currentPath}/messages`), msg);
  el.messageInput.value = '';
  state.replyTo = null;
  el.replyPreview.classList.add('hidden');
  signalTyping(false);
}

function renderMessages(obj) {
  const entries = Object.entries(obj).sort((a, b) => (a[1].createdAt || 0) - (b[1].createdAt || 0));
  el.messageList.innerHTML = '';
  entries.forEach(([id, msg]) => {
    const div = document.createElement('article');
    div.className = 'message';
    div.id = `msg-${id}`;
    const body = msg.deleted ? '<p class="deleted">🗑️ This message was deleted</p>' : formatText(msg.text || '');
    const edited = msg.edits?.length ? '<span class="edited-badge">(edited)</span>' : '';
    const replyBlock = msg.replyTo ? `<blockquote>${escapeHtml(msg.replyTo.preview || 'Reply')}</blockquote>` : '';
    div.innerHTML = `
      <div class="message-header">
        <strong style="color:${msg.color || '#fff'}">${escapeHtml(msg.username || 'unknown')}</strong>
        <span class="meta">${relativeTime(msg.createdAt)}</span>
        ${edited}
        <div class="message-actions">
          <button data-action="reply">🗨️</button>
          <button data-action="react">😀</button>
          <button data-action="pin">📌</button>
          ${(msg.username === state.username && !msg.deleted) ? '<button data-action="edit">✏️</button><button data-action="delete">🗑️</button>' : ''}
        </div>
      </div>
      ${replyBlock}
      <div>${body}</div>
      ${renderMedia(id, msg.media)}
      ${renderReactions(msg.reactions)}
    `;
    div.querySelectorAll('button[data-action]').forEach((btn) => {
      btn.onclick = () => handleAction(id, msg, btn.dataset.action);
    });
    el.messageList.appendChild(div);
    if (msg.mentions?.includes(safe(state.username)) && msg.username !== state.username) playTone(900, 0.15);
  });
  el.messageList.scrollTop = el.messageList.scrollHeight;
}

function handleAction(id, msg, action) {
  const path = `${state.currentPath}/messages/${id}`;
  if (action === 'delete') {
    update(ref(db, path), { deleted: true, text: '', media: null });
    destroyPlayer(id);
  }
  if (action === 'edit') {
    const next = prompt('Edit message:', msg.text || '');
    if (next && next !== msg.text) {
      const edits = [...(msg.edits || []), { from: msg.text, at: Date.now() }];
      update(ref(db, path), { text: next, edits });
    }
  }
  if (action === 'reply') {
    state.replyTo = { id, preview: (msg.text || '[media]').slice(0, 80) };
    el.replyPreview.classList.remove('hidden');
    el.replyPreview.textContent = `Replying to ${msg.username}: ${state.replyTo.preview}`;
    playTone(650, 0.07);
  }
  if (action === 'react') {
    const key = `emoji_${safe(state.username)}`;
    update(ref(db, `${path}/reactions`), { [key]: '👍' });
  }
  if (action === 'pin') {
    set(ref(db, `${state.currentPath}/pins/${id}`), msg);
  }
}

function renderMedia(id, media) {
  if (!media) return '';
  if (media.type === 'image') return `<img src="${media.url}" alt="image" style="max-width:260px;border-radius:8px" />`;
  if (media.type === 'video') return `<video src="${media.url}" controls style="max-width:320px"></video>`;
  if (media.type === 'audio' || media.type === 'voice') return `<audio src="${media.url}" controls></audio>`;
  if (media.type === 'youtube') {
    queueMicrotask(() => mountYouTube(id, media.videoId));
    return `<div id="yt-${id}" class="youtube-slot">Loading YouTube…</div>`;
  }
  return '';
}

function renderReactions(reactions = {}) {
  const vals = Object.values(reactions);
  if (!vals.length) return '';
  return `<p class="meta">Reactions: ${vals.join(' ')}</p>`;
}

function uploadSelectedFile() {
  const file = el.fileInput.files?.[0];
  if (!file) return;
  const type = file.type;
  const limit = type.startsWith('image/') ? 20 : type.startsWith('video/') ? 100 : type.startsWith('audio/') ? 50 : 0;
  if (!limit) return alert('Unsupported file type');
  if (file.size > limit * 1024 * 1024) return alert(`File too large; max ${limit}MB`);
  uploadToCloud(file).then((uploaded) => {
    const mediaType = type.startsWith('image/') ? 'image' : type.startsWith('video/') ? 'video' : 'audio';
    push(ref(db, `${state.currentPath}/messages`), {
      username: state.username,
      color: state.color,
      text: '',
      createdAt: Date.now(),
      deleted: false,
      edits: [],
      mentions: [],
      reactions: {},
      media: { type: mediaType, url: uploaded.secure_url },
    });
  }).catch(() => alert('Upload failed'));
}

async function uploadToCloud(file) {
  if (config.cloudinary.cloudName !== 'REPLACE_ME') {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('upload_preset', config.cloudinary.uploadPreset);
    const res = await fetch(`https://api.cloudinary.com/v1_1/${config.cloudinary.cloudName}/auto/upload`, { method: 'POST', body: fd });
    if (!res.ok) throw new Error('Cloudinary failed');
    return res.json();
  }
  const p = `uploads/${Date.now()}_${file.name}`;
  const sref = storageRef(storage, p);
  await uploadBytes(sref, file);
  const secure_url = await getDownloadURL(sref);
  return { secure_url };
}

function detectMedia(text) {
  const ytId = parseYouTube(text);
  if (ytId) return { type: 'youtube', videoId: ytId };
  const imageUrl = extractImageUrl(text);
  if (imageUrl) return { type: 'image', url: imageUrl };
  return null;
}

function parseYouTube(url) {
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/|youtube\.com\/live\/|youtube\.com\/embed\/)([\w-]{11})/,
  ];
  for (const p of patterns) {
    const m = url.match(p);
    if (m) return m[1];
  }
  return null;
}

function extractImageUrl(input) {
  const direct = input.match(/https?:\/\/\S+\.(?:jpg|jpeg|png|gif|webp|bmp|svg)/i);
  if (direct) return direct[0];
  const u = tryURL(input);
  if (!u) return null;
  if (u.hostname.includes('bing.com')) return u.searchParams.get('mediaurl') || u.searchParams.get('rurl');
  if (u.hostname.includes('google.') && u.pathname.includes('/imgres')) return u.searchParams.get('imgurl');
  return null;
}

function tryURL(s) { try { return new URL(s); } catch { return null; } }
function extractMentions(text) {
  return [...text.matchAll(/@([a-zA-Z0-9_-]{1,24})/g)].map((m) => safe(m[1]));
}

function formatText(text) {
  const escaped = escapeHtml(text);
  return escaped.replace(/@([a-zA-Z0-9_-]{1,24})/g, '<span class="mention">@$1</span>');
}

function relativeTime(ts) {
  const now = Date.now();
  const d = Math.floor((now - (ts || now)) / 1000);
  if (d < 5) return 'now';
  if (d < 60) return `${d}s ago`;
  if (d < 3600) return `${Math.floor(d / 60)}m ago`;
  if (d < 86400) return `${Math.floor(d / 3600)}h ago`;
  if (d < 172800) return 'yesterday';
  return new Date(ts).toLocaleString();
}

function escapeHtml(s = '') {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function toggleTheme() {
  state.theme = state.theme === 'dark' ? 'light' : 'dark';
  document.body.classList.toggle('light', state.theme === 'light');
  localStorage.setItem('chatv2.theme', state.theme);
}

function renderRooms() {
  const rooms = ['general', 'support', 'announcements', state.room].filter(Boolean);
  el.roomList.innerHTML = [...new Set(rooms.map(safe))].map((r) => `<li><button class="${state.currentPath === getPath(r, false) ? 'active' : ''}" data-room="${r}">#${r}</button></li>`).join('');
  el.roomList.querySelectorAll('button').forEach((b) => { b.onclick = () => switchRoom(b.dataset.room); });
}

function renderDMs(extra) {
  const raw = JSON.parse(localStorage.getItem('chatv2.dms') || '[]');
  if (extra) raw.push(extra);
  const dms = [...new Set(raw.map(safe))];
  localStorage.setItem('chatv2.dms', JSON.stringify(dms));
  el.dmList.innerHTML = dms.map((d) => `<li><button data-dm="${d}">@${d}</button></li>`).join('');
  el.dmList.querySelectorAll('button').forEach((b) => { b.onclick = () => openDm(b.dataset.dm); });
}

function watchPresence() {
  const me = safe(state.username);
  const meRef = ref(db, `presence/${me}`);
  set(meRef, { online: true, at: Date.now(), status: state.status });
  onDisconnect(meRef).remove();
  onValue(ref(db, 'presence'), (snap) => {
    const val = snap.val() || {};
    el.onlineCount.textContent = `${Object.keys(val).length} online`;
  });
  window.addEventListener('beforeunload', () => remove(meRef));
}

function signalTyping(flag) {
  const p = ref(db, `${state.currentPath}/typing/${safe(state.username)}`);
  if (flag) {
    set(p, Date.now());
    clearTimeout(signalTyping.timer);
    signalTyping.timer = setTimeout(() => remove(p), 1600);
  } else {
    remove(p);
  }
}

function renderTyping(obj) {
  const names = Object.keys(obj).filter((n) => n !== safe(state.username));
  if (!names.length) {
    el.typingStatus.textContent = '';
    return;
  }
  el.typingStatus.textContent = `${names.slice(0, 2).join(', ')} typing`;
  el.typingStatus.classList.add('typing-dots');
}

function clearConversation() {
  if (confirm('Clear this conversation?')) remove(ref(db, `${state.currentPath}/messages`));
}

function resetLocal() {
  destroyPlayers();
  ['chatv2.room', 'chatv2.dms'].forEach((k) => localStorage.removeItem(k));
  location.reload();
}

function doSearch() {
  const q = el.searchInput.value.trim().toLowerCase();
  get(ref(db, `${state.currentPath}/messages`)).then((snap) => {
    const messages = Object.entries(snap.val() || {})
      .filter(([, m]) => JSON.stringify(m).toLowerCase().includes(q))
      .slice(-20);
    el.searchResults.innerHTML = messages.map(([id, m]) => `<p><button data-jump="${id}">${escapeHtml(m.username)}: ${escapeHtml((m.text || '[media]').slice(0, 60))}</button></p>`).join('');
    el.searchResults.querySelectorAll('button[data-jump]').forEach((b) => { b.onclick = () => jumpToMessage(b.dataset.jump); });
  });
}

function jumpToMessage(id) {
  const node = document.getElementById(`msg-${id}`);
  if (!node) return;
  node.scrollIntoView({ behavior: 'smooth', block: 'center' });
  node.classList.add('highlight');
  setTimeout(() => node.classList.remove('highlight'), 1400);
}

function renderPins() {
  get(ref(db, `${state.currentPath}/pins`)).then((snap) => {
    const pins = Object.entries(snap.val() || {});
    el.pinsList.innerHTML = pins.length
      ? pins.map(([id, p]) => `<p><button data-jump="${id}">${escapeHtml(p.username)}: ${escapeHtml((p.text || '[media]').slice(0, 80))}</button></p>`).join('')
      : '<p>No pinned messages.</p>';
    el.pinsList.querySelectorAll('button[data-jump]').forEach((b) => { b.onclick = () => jumpToMessage(b.dataset.jump); });
  });
}

function saveEvent() {
  if (!el.eventText.value || !el.eventWhen.value) return;
  push(ref(db, `${state.currentPath}/events`), {
    text: el.eventText.value.trim(), when: new Date(el.eventWhen.value).toISOString(), by: state.username,
  }).then(() => {
    el.eventText.value = '';
    el.eventWhen.value = '';
    renderEvents();
  });
}

function renderEvents() {
  onValue(ref(db, `${state.currentPath}/events`), (snap) => {
    const events = Object.values(snap.val() || {});
    el.eventsList.innerHTML = events.length ? events.map((e) => `<p>${escapeHtml(e.text)} — ${new Date(e.when).toLocaleString()}</p>`).join('') : '<p>No events.</p>';
  });
}

function playTone(freq, duration) {
  if (!state.sound) return;
  const ctx = new AudioContext();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.value = freq;
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start();
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
  osc.stop(ctx.currentTime + duration);
}

async function startRecording() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    state.mediaChunks = [];
    state.mediaRecorder = new MediaRecorder(stream);
    state.recordStart = Date.now();
    el.recordBtn.classList.add('hidden');
    el.stopRecordBtn.classList.remove('hidden');
    el.recordingTimer.classList.remove('hidden');
    state.recordTimer = setInterval(() => {
      const secs = Math.floor((Date.now() - state.recordStart) / 1000);
      el.recordingTimer.textContent = `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;
    }, 1000);
    state.mediaRecorder.ondataavailable = (e) => state.mediaChunks.push(e.data);
    state.mediaRecorder.onstop = async () => {
      clearInterval(state.recordTimer);
      el.recordBtn.classList.remove('hidden');
      el.stopRecordBtn.classList.add('hidden');
      el.recordingTimer.classList.add('hidden');
      const blob = new Blob(state.mediaChunks, { type: 'audio/webm' });
      if (blob.size > 50 * 1024 * 1024) return alert('Voice too large');
      const uploaded = await uploadToCloud(new File([blob], `voice_${Date.now()}.webm`, { type: 'audio/webm' }));
      push(ref(db, `${state.currentPath}/messages`), {
        username: state.username, color: state.color, text: '', createdAt: Date.now(), mentions: [], reactions: {}, edits: [],
        deleted: false, media: { type: 'voice', url: uploaded.secure_url },
      });
      stream.getTracks().forEach((t) => t.stop());
    };
    state.mediaRecorder.start();
  } catch {
    alert('Microphone permission denied or unavailable');
  }
}

function stopRecording() {
  if (state.mediaRecorder && state.mediaRecorder.state !== 'inactive') state.mediaRecorder.stop();
}

window.onYouTubeIframeAPIReady = () => {};
function mountYouTube(id, videoId) {
  if (!window.YT?.Player) return;
  destroyPlayer(id);
  const container = document.getElementById(`yt-${id}`);
  if (!container) return;
  const player = new YT.Player(container, {
    height: '200', width: '320', videoId,
    events: {
      onError: () => { container.textContent = 'YouTube embed error (invalid/video unavailable/embedding disabled).'; },
    },
  });
  state.youtubePlayers.set(id, player);
}
function destroyPlayer(id) {
  const p = state.youtubePlayers.get(id);
  if (p && p.destroy) p.destroy();
  state.youtubePlayers.delete(id);
}
function destroyPlayers() { [...state.youtubePlayers.keys()].forEach(destroyPlayer); }

function safe(s = '') { return s.toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 24); }

init();
