// ===== НАСТРОЙКИ =====
// Пароль администратора хранится не в открытом виде, а как хеш (SHA-256 от «соль:пароль»).
// Сейчас пароль: admin123. Чтобы поставить свой, выполните в терминале (нужен Node.js):
//   node -e "console.log(require('crypto').createHash('sha256').update('yt-admin-salt-2026:ВАШ_ПАРОЛЬ').digest('hex'))"
// и вставьте результат в ADMIN_HASH.
// ВАЖНО: это лишь затрудняет подсмотр пароля. Настоящая защита админки возможна только на сервере.
const ADMIN_SALT = 'yt-admin-salt-2026';
const ADMIN_HASH = '762485b260fa2d4824398073824d5dd6e7d8580f10ea1a2e948bf2556d03d69a';

const STORAGE_POLLS = 'yt_polls';
const STORAGE_USERS = 'yt_users';
const STORAGE_CURRENT = 'yt_current';
const STORAGE_THEME = 'yt_theme';
const STORAGE_PALETTE = 'yt_palette';
const SESSION_ADMIN = 'yt_admin';
const STORAGE_BANNED = 'yt_banned_users';
const API_BASE_URL = String((window.YV_CONFIG && window.YV_CONFIG.API_BASE_URL) || '').trim().replace(/\/$/, '');

// Голосования, которые есть при первом запуске. Имена потом замените на настоящие.
const defaultPolls = [
  {
    id: 'p1',
    title: 'Лучший игровой ютубер',
    closed: false,
    options: [
      { name: 'Ютубер 1', votes: 0, voters: [] },
      { name: 'Ютубер 2', votes: 0, voters: [] },
      { name: 'Ютубер 3', votes: 0, voters: [] }
    ]
  },
  {
    id: 'p2',
    title: 'Лучший Shorts-креатор',
    closed: false,
    options: [
      { name: 'Ютубер 4', votes: 0, voters: [] },
      { name: 'Ютубер 5', votes: 0, voters: [] }
    ]
  }
];

// ===== ХРАНИЛИЩЕ =====
function load(storage, key, fallback) {
  try {
    const raw = storage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    return fallback;
  }
}

function save(storage, key, value) {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch (e) {
    // хранилище недоступно: сайт работает, но данные не сохранятся
  }
}

let polls = load(localStorage, STORAGE_POLLS, defaultPolls);
let users = load(localStorage, STORAGE_USERS, {}); // { логин: { name, username, email, salt, hash } }
let bannedUsers = load(localStorage, STORAGE_BANNED, []);
let currentUser = load(localStorage, STORAGE_CURRENT, null); // логин вошедшего человека
let isAdmin = load(sessionStorage, SESSION_ADMIN, false) === true;

// Данные старой версии сайта: у вариантов могло не быть списка проголосовавших
polls.forEach(function (poll) {
  poll.options.forEach(function (o) {
    if (!Array.isArray(o.voters)) o.voters = [];
  });
});

if (currentUser && !users[currentUser]) currentUser = null;
Object.keys(users).forEach(function (key) { if (!users[key].role) users[key].role = 'user'; if (!users[key].email) users[key].email = ''; });
save(localStorage, STORAGE_USERS, users);

function savePolls() {
  save(localStorage, STORAGE_POLLS, polls);
}

// ===== ЭЛЕМЕНТЫ =====
const adminBtn = document.querySelector('#adminBtn');
const loginForm = document.querySelector('#loginForm');
const loginError = document.querySelector('#loginError');
const passwordInput = document.querySelector('#passwordInput');
const createForm = document.querySelector('#createForm');
const createError = document.querySelector('#createError');
const pollsList = document.querySelector('#pollsList');
const feedList = document.querySelector('#feed');

const authBtn = document.querySelector('#authBtn');
const userBox = document.querySelector('#userBox');
const userAvatar = document.querySelector('#userAvatar');
const userNameEl = document.querySelector('#userName');
const themeBtn = document.querySelector('#themeBtn');

const profileModal = document.querySelector('#profileModal');
const authModal = document.querySelector('#authModal');
const authForm = document.querySelector('#authForm');
const authError = document.querySelector('#authError');
const nameField = document.querySelector('#nameField');
const tabLogin = document.querySelector('#tabLogin');
const tabRegister = document.querySelector('#tabRegister');
const authSubmit = document.querySelector('#authSubmit');
const emailField = document.querySelector('#emailField');
const authEmailInput = document.querySelector('#authEmail');

// Помощник для создания элементов (текст вставляется безопасно, через textContent)
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// ===== ТЕМА =====
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  if (themeBtn) themeBtn.textContent = theme === 'dark' ? '☀️' : '🌙';
}


let theme = load(localStorage, STORAGE_THEME, 'dark');
applyTheme(theme);

if (themeBtn) themeBtn.addEventListener('click', function () {
  theme = theme === 'dark' ? 'light' : 'dark';
  save(localStorage, STORAGE_THEME, theme);
  applyTheme(theme);
});

// ===== СЕРВЕРНЫЙ API (нужен для настоящей отправки email) =====
async function apiPost(path, payload) {
  if (!API_BASE_URL) throw new Error('Сервер восстановления не подключён. Настрой backend и js/config.js — инструкция есть в папке backend.');
  let response;
  try {
    response = await fetch(API_BASE_URL + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
  } catch (error) {
    throw new Error('Не удалось связаться с сервером. Проверь адрес API и доступность сайта.');
  }
  let data = {};
  try { data = await response.json(); } catch (error) { /* сервер вернул не JSON */ }
  if (!response.ok) throw new Error(data.error || 'Ошибка сервера. Попробуй ещё раз.');
  return data;
}

function validEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());
}

// ===== АККАУНТЫ =====
// Пароль не хранится в открытом виде: сохраняем только хеш с «солью».
async function hashPassword(password, salt) {
  return sha256(salt + ':' + password);
}

// SHA-256 написан вручную, чтобы работал в любом браузере (в том числе при открытии файла с диска)
function sha256(text) {
  const bytes = unescape(encodeURIComponent(text)); // текст в байты (UTF-8)
  const K = [];
  const H = [];
  let candidate = 2;
  let count = 0;
  while (count < 64) {
    let isPrime = true;
    for (let i = 2; i * i <= candidate; i++) {
      if (candidate % i === 0) { isPrime = false; break; }
    }
    if (isPrime) {
      if (count < 8) H[count] = (Math.pow(candidate, 1 / 2) % 1) * 4294967296 | 0;
      K[count] = (Math.pow(candidate, 1 / 3) % 1) * 4294967296 | 0;
      count++;
    }
    candidate++;
  }

  const words = [];
  const bitLength = bytes.length * 8;
  const totalWords = (((bitLength + 64) >> 9) << 4) + 16;
  for (let i = 0; i < totalWords; i++) words[i] = 0; // заполняем нулями, чтобы не было пропусков
  for (let i = 0; i < bytes.length; i++) {
    words[i >> 2] |= bytes.charCodeAt(i) << ((3 - i % 4) * 8);
  }
  words[bitLength >> 5] |= 0x80 << (24 - bitLength % 32);
  words[(((bitLength + 64) >> 9) << 4) + 15] = bitLength;

  function rotr(x, n) { return (x >>> n) | (x << (32 - n)); }

  for (let block = 0; block < words.length; block += 16) {
    const w = words.slice(block, block + 16);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[i] + w[i]) | 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0;
      d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
    H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
  }

  return H.map(function (x) { return ('00000000' + (x >>> 0).toString(16)).slice(-8); }).join('');
}

function randomSalt() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function avatarColor(username) {
  let sum = 0;
  for (let i = 0; i < username.length; i++) sum = (sum * 31 + username.charCodeAt(i)) % 360;
  return 'hsl(' + sum + ', 65%, 48%)';
}

function makeAvatar(name, username, small) {
  const user = users[username];
  const symbol = user && user.avatar ? user.avatar : name.charAt(0).toUpperCase();
  const avatar = el('span', small ? 'avatar small' : 'avatar', symbol);
  avatar.style.background = avatarColor(username);
  return avatar;
}

// Актуальное имя пользователя (если он сменил никнейм, везде покажется новое)
function displayName(username, fallback) {
  return users[username] ? users[username].name : fallback;
}

async function register(name, username, password, email) {
  name = name.trim();
  username = username.trim().toLowerCase();
  email = String(email || '').trim().toLowerCase();

  if (name.length < 2) return 'Имя должно быть не короче 2 символов';
  if (!/^[a-z0-9_]{3,20}$/.test(username)) return 'Логин: 3–20 символов, латиница, цифры или _';
  if (!validEmail(email)) return 'Укажи корректный адрес электронной почты';
  if (password.length < 8) return 'Пароль должен быть не короче 8 символов';
  if (users[username]) return 'Такой логин уже занят';
  if (Object.keys(users).some(function (key) { return users[key].email && users[key].email.toLowerCase() === email; })) return 'Эта почта уже привязана к другому аккаунту';

  if (API_BASE_URL) {
    try {
      const result = await apiPost('/api/auth/register', { name: name, username: username, email: email, password: password });
      users[username] = Object.assign({ avatar: '', visited: [], role: 'user' }, result.user || { name: name, username: username, email: email, created: Date.now() }, { apiAccount: true });
    } catch (error) { return error.message; }
  } else {
    const salt = randomSalt();
    users[username] = {
      name: name,
      username: username,
      email: email,
      salt: salt,
      hash: await hashPassword(password, salt),
      avatar: '',
      role: 'user',
      created: Date.now(),
      visited: []
    };
  }
  save(localStorage, STORAGE_USERS, users);
  setCurrentUser(username);
  return null;
}

async function login(username, password) {
  username = username.trim().toLowerCase();
  if (bannedUsers.includes(username)) return 'Этот аккаунт заблокирован администрацией.';

  if (API_BASE_URL) {
    try {
      const result = await apiPost('/api/auth/login', { username: username, password: password });
      const onlineUser = result.user || {};
      users[username] = Object.assign({}, users[username] || {}, onlineUser, { username: username, apiAccount: true });
      if (!users[username].visited) users[username].visited = [];
      if (!users[username].role) users[username].role = 'user';
      save(localStorage, STORAGE_USERS, users);
      setCurrentUser(username);
      return null;
    } catch (error) { return error.message; }
  }

  const user = users[username];
  if (!user) return 'Неверный логин или пароль';
  const hash = await hashPassword(password, user.salt);
  if (hash !== user.hash) return 'Неверный логин или пароль';
  setCurrentUser(username);
  return null;
}

function setCurrentUser(username) {
  currentUser = username;
  save(localStorage, STORAGE_CURRENT, username);
}

function logout() {
  currentUser = null;
  try { localStorage.removeItem(STORAGE_CURRENT); } catch (e) { /* ничего */ }
  render();
}

// ===== ОКНО ВХОДА / РЕГИСТРАЦИИ =====
let authMode = 'login';

function setAuthMode(mode) {
  authMode = mode;
  tabLogin.classList.toggle('active', mode === 'login');
  tabRegister.classList.toggle('active', mode === 'register');
  nameField.classList.toggle('hidden', mode === 'login');
  if (emailField) emailField.classList.toggle('hidden', mode === 'login');
  authSubmit.textContent = mode === 'login' ? 'Войти' : 'Зарегистрироваться';
  document.querySelector('#authPassword').autocomplete = mode === 'login' ? 'current-password' : 'new-password';
  authError.classList.add('hidden');
}

function openAuth(mode) {
  setAuthMode(mode);
  authForm.reset();
  authModal.classList.remove('hidden');
  (mode === 'register' ? document.querySelector('#authName') : document.querySelector('#authUsername')).focus();
}

function closeAuth() {
  authModal.classList.add('hidden');
}

tabLogin.addEventListener('click', function () { setAuthMode('login'); });
tabRegister.addEventListener('click', function () { setAuthMode('register'); });
document.querySelector('#authClose').addEventListener('click', closeAuth);
authModal.addEventListener('click', function (event) {
  if (event.target === authModal) closeAuth();
});
document.addEventListener('keydown', function (event) {
  if (event.key === 'Escape') {
    closeAuth();
    closeResetModal();
    closeProfile();
  }
});

authForm.addEventListener('submit', async function (event) {
  event.preventDefault();

  const username = document.querySelector('#authUsername').value;
  const password = document.querySelector('#authPassword').value;

  let error;
  if (authMode === 'register') {
    error = await register(document.querySelector('#authName').value, username, password, authEmailInput ? authEmailInput.value : '');
  } else {
    error = await login(username, password);
  }

  if (error) {
    authError.textContent = error;
    authError.classList.remove('hidden');
    return;
  }

  closeAuth();
  render();
  showToast('Добро пожаловать, ' + users[currentUser].name + '! 👋');
});

authBtn.addEventListener('click', function () { openAuth('login'); });

// Восстановление пароля: код создаётся и отправляется только сервером, не браузером.
const resetModal = document.querySelector('#resetModal');
const resetRequestForm = document.querySelector('#resetRequestForm');
const resetCompleteForm = document.querySelector('#resetCompleteForm');
const resetRequestMessage = document.querySelector('#resetRequestMessage');
const resetCompleteMessage = document.querySelector('#resetCompleteMessage');
const forgotPasswordBtn = document.querySelector('#forgotPasswordBtn');
let resetEmailPending = '';
function resetMessage(node, message, good) {
  if (!node) return;
  node.textContent = message;
  node.className = 'form-message ' + (good ? 'success-text' : 'error-text');
}
function openResetModal() {
  authModal.classList.add('hidden');
  resetRequestForm.classList.remove('hidden');
  resetCompleteForm.classList.add('hidden');
  resetRequestForm.reset();
  resetCompleteForm.reset();
  resetMessage(resetRequestMessage, '', false);
  resetMessage(resetCompleteMessage, '', false);
  resetEmailPending = '';
  resetModal.classList.remove('hidden');
  document.querySelector('#resetEmail').focus();
}
function closeResetModal() { resetModal.classList.add('hidden'); }
if (forgotPasswordBtn) forgotPasswordBtn.addEventListener('click', openResetModal);
document.querySelector('#resetClose').addEventListener('click', closeResetModal);
document.querySelector('#resetBackBtn').addEventListener('click', function () { closeResetModal(); openAuth('login'); });
resetModal.addEventListener('click', function (event) { if (event.target === resetModal) closeResetModal(); });
async function requestResetCode() {
  const email = document.querySelector('#resetEmail').value.trim().toLowerCase();
  if (!validEmail(email)) { resetMessage(resetRequestMessage, 'Укажи корректную почту.', false); return; }
  try {
    await apiPost('/api/auth/request-reset', { email: email });
    resetEmailPending = email;
    resetRequestForm.classList.add('hidden');
    resetCompleteForm.classList.remove('hidden');
    resetMessage(resetCompleteMessage, 'Если аккаунт с такой почтой существует, код отправлен. Проверь входящие и папку «Спам». Код действует 10 минут.', true);
    document.querySelector('#resetCode').focus();
  } catch (error) { resetMessage(resetRequestMessage, error.message, false); }
}
if (resetRequestForm) resetRequestForm.addEventListener('submit', function (event) { event.preventDefault(); requestResetCode(); });
if (document.querySelector('#resetResendBtn')) document.querySelector('#resetResendBtn').addEventListener('click', requestResetCode);
if (resetCompleteForm) resetCompleteForm.addEventListener('submit', async function (event) {
  event.preventDefault();
  const code = document.querySelector('#resetCode').value.trim();
  const password = document.querySelector('#resetNewPassword').value;
  const confirm = document.querySelector('#resetConfirmPassword').value;
  if (!/^\d{6}$/.test(code)) { resetMessage(resetCompleteMessage, 'Введи шестизначный код из письма.', false); return; }
  if (password.length < 8) { resetMessage(resetCompleteMessage, 'Новый пароль должен содержать минимум 8 символов.', false); return; }
  if (password !== confirm) { resetMessage(resetCompleteMessage, 'Пароли не совпадают.', false); return; }
  try {
    await apiPost('/api/auth/reset-password', { email: resetEmailPending, code: code, newPassword: password });
    // Синхронизируем локальный демо-профиль, если он использовался в этом браузере.
    const target = Object.keys(users).find(function (key) { return (users[key].email || '').toLowerCase() === resetEmailPending; });
    if (target) { const salt = randomSalt(); users[target].salt = salt; users[target].hash = await hashPassword(password, salt); save(localStorage, STORAGE_USERS, users); }
    resetMessage(resetCompleteMessage, 'Пароль обновлён! Теперь можно войти с новым паролем.', true);
    resetCompleteForm.reset();
    setTimeout(function () { closeResetModal(); openAuth('login'); }, 1400);
  } catch (error) { resetMessage(resetCompleteMessage, error.message, false); }
});

// Клик по своему аватару или имени в шапке открывает профиль
userBox.addEventListener('click', function (event) {
  if (event.target.closest('#logoutBtn')) return;
  openProfile(currentUser);
});
document.querySelector('#profileClose').addEventListener('click', closeProfile);
profileModal.addEventListener('click', function (event) {
  if (event.target === profileModal) closeProfile();
});
document.querySelector('#logoutBtn').addEventListener('click', logout);

// ===== ГОЛОСОВАНИЕ =====
function getMyVote(poll) {
  if (!currentUser) return null;
  for (let i = 0; i < poll.options.length; i++) {
    const found = poll.options[i].voters.some(function (v) { return v.username === currentUser; });
    if (found) return i;
  }
  return null;
}

function vote(pollId, index, clickEvent) {
  if (!currentUser) {
    openAuth('login');
    return;
  }

  const poll = polls.find(function (p) { return p.id === pollId; });
  if (!poll || poll.closed || getMyVote(poll) !== null) return;

  const badgesBefore = earnedBadgeIds(currentUser);

  const option = poll.options[index];
  option.votes++;
  option.voters.push({ username: currentUser, name: users[currentUser].name, time: Date.now() });
  savePolls();
  markVisited(pollId);
  pushNotification(currentUser, 'Голос учтён', 'Твой выбор в номинации «' + poll.title + '» сохранён.', 'vote');

  lastVoted = { pollId: pollId, index: index }; // для анимации
  render();
  lastVoted = null;

  if (clickEvent) {
    launchConfetti(clickEvent.clientX, clickEvent.clientY);
  }
  showToast('Спасибо за голос! 🎉');

  // Если голос принёс новый значок, поздравляем
  earnedBadgeIds(currentUser).forEach(function (id) {
    if (badgesBefore.indexOf(id) === -1) {
      const badge = BADGES.find(function (b) { return b.id === id; });
      setTimeout(function () {
        showToast('Новый значок: ' + badge.icon + ' ' + badge.title);
      }, 2400);
    }
  });
}

// ===== ПРОФИЛИ =====
const AVATARS = ['😎', '🤖', '🦊', '🐼', '🦁', '🐯', '🐸', '🐵', '👾', '🎮', '🎬', '🚀'];

const BADGES = [
  { id: 'newbie', icon: '🌱', title: 'Новичок', desc: 'Зарегистрироваться на сайте', check: function () { return true; } },
  { id: 'first', icon: '🗳️', title: 'Первый голос', desc: 'Проголосовать впервые', check: function (s) { return s.votes >= 1; } },
  { id: 'active', icon: '🔥', title: 'Активист', desc: 'Проголосовать в 3 номинациях', check: function (s) { return s.votes >= 3; } },
  { id: 'legend', icon: '👑', title: 'Легенда', desc: 'Отдать 10 голосов', check: function (s) { return s.votes >= 10; } },
  { id: 'explorer', icon: '🔭', title: 'Исследователь', desc: 'Посетить 3 номинации', check: function (s) { return s.visited >= 3; } },
  { id: 'pioneer', icon: '⚡', title: 'Первопроходец', desc: 'Проголосовать первым в номинации', check: function (s) { return s.firstVotes >= 1; } },
  { id: 'bullseye', icon: '🎯', title: 'В яблочко', desc: 'Выбрать победителя закрытой номинации', check: function (s) { return s.correctPicks >= 1; } },
  { id: 'full', icon: '💎', title: 'Полный набор', desc: 'Проголосовать во всех номинациях (их минимум 2)', check: function (s) { return s.allVoted; } }
];

// Запоминаем, какие номинации человек посетил (увидел на экране)
function markVisited(pollId) {
  if (!currentUser || !users[currentUser]) return;
  const user = users[currentUser];
  if (!Array.isArray(user.visited)) user.visited = [];
  if (user.visited.indexOf(pollId) === -1) {
    user.visited.push(pollId);
    save(localStorage, STORAGE_USERS, users);
  }
}

let visitObserver = null;
if ('IntersectionObserver' in window) {
  visitObserver = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (entry.isIntersecting) {
        markVisited(entry.target.dataset.pollId);
        visitObserver.unobserve(entry.target);
      }
    });
  }, { threshold: 0.4 });
}

// Вся статистика человека считается из данных голосований
function getUserStats(username) {
  const history = [];
  const votedIds = [];
  let firstVotes = 0;
  let correctPicks = 0;

  polls.forEach(function (poll) {
    let mine = null;
    let myIndex = -1;
    let earliest = Infinity;

    poll.options.forEach(function (option, i) {
      option.voters.forEach(function (voter) {
        if (voter.time < earliest) earliest = voter.time;
        if (voter.username === username) {
          mine = voter;
          myIndex = i;
        }
      });
    });
    if (!mine) return;

    const maxVotes = Math.max.apply(null, poll.options.map(function (o) { return o.votes; }));
    const won = poll.closed && maxVotes > 0 && poll.options[myIndex].votes === maxVotes;

    votedIds.push(poll.id);
    history.push({ poll: poll.title, option: poll.options[myIndex].name, time: mine.time, won: won });
    if (mine.time === earliest) firstVotes++;
    if (won) correctPicks++;
  });

  history.sort(function (a, b) { return b.time - a.time; });

  const visitedIds = (users[username].visited || []).filter(function (id) {
    return polls.some(function (p) { return p.id === id; });
  });
  votedIds.forEach(function (id) {
    if (visitedIds.indexOf(id) === -1) visitedIds.push(id);
  });

  return {
    votes: history.length,
    visited: visitedIds.length,
    totalPolls: polls.length,
    firstVotes: firstVotes,
    correctPicks: correctPicks,
    allVoted: polls.length >= 2 && history.length === polls.length,
    history: history
  };
}

function earnedBadgeIds(username) {
  const stats = getUserStats(username);
  return BADGES.filter(function (b) { return b.check(stats); }).map(function (b) { return b.id; });
}

let profileUser = null;

function openProfile(username) {
  if (!users[username]) return;
  profileUser = username;
  renderProfile();
  profileModal.classList.remove('hidden');
}

function closeProfile() {
  profileModal.classList.add('hidden');
  profileUser = null;
}

function formatDateTime(timestamp) {
  return new Date(timestamp).toLocaleString('ru-RU', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
  });
}

function renderProfile() {
  const box = document.querySelector('#profileContent');
  box.innerHTML = '';

  const user = users[profileUser];
  if (!user) return;
  const stats = getUserStats(profileUser);
  const isMe = profileUser === currentUser;
  const earned = BADGES.filter(function (b) { return b.check(stats); }).length;

  // Аватар и никнейм
  const head = el('div', 'profile-head');
  const bigAvatar = makeAvatar(user.name, user.username, false);
  bigAvatar.classList.add('large');
  head.appendChild(bigAvatar);

  const info = el('div');
  info.appendChild(el('h2', 'profile-name', user.name + (isMe ? ' (это вы)' : '')));
  info.appendChild(el('div', 'profile-login', '@' + user.username));
  if (user.created) {
    info.appendChild(el('div', 'profile-login', 'На сайте с ' + new Date(user.created).toLocaleDateString('ru-RU')));
  }
  head.appendChild(info);
  box.appendChild(head);

  // Цифры
  const grid = el('div', 'profile-stats');
  [
    [stats.votes, 'голосов'],
    [stats.visited + ' из ' + stats.totalPolls, 'номинаций посещено'],
    [earned + ' из ' + BADGES.length, 'значков']
  ].forEach(function (item) {
    const card = el('div', 'stat');
    card.appendChild(el('span', 'stat-num', String(item[0])));
    card.appendChild(el('span', 'stat-label', item[1]));
    grid.appendChild(card);
  });
  box.appendChild(grid);

  // Значки за активность
  box.appendChild(el('h3', 'profile-title', 'Значки'));
  const badgeGrid = el('div', 'badges');
  BADGES.forEach(function (b) {
    const got = b.check(stats);
    const card = el('div', got ? 'badge-card earned' : 'badge-card locked');
    card.title = b.desc;
    card.appendChild(el('span', 'badge-icon', got ? b.icon : '🔒'));
    card.appendChild(el('strong', undefined, b.title));
    card.appendChild(el('small', undefined, b.desc));
    badgeGrid.appendChild(card);
  });
  box.appendChild(badgeGrid);

  // История голосований
  box.appendChild(el('h3', 'profile-title', 'История голосований'));
  if (stats.history.length === 0) {
    box.appendChild(el('p', 'feed-empty', 'Голосов пока нет.'));
  } else {
    const list = el('ul', 'history');
    stats.history.forEach(function (item) {
      const li = el('li');
      li.appendChild(el('span', 'history-icon', item.won ? '🏆' : '🗳️'));
      const text = el('div');
      text.appendChild(el('strong', undefined, item.poll));
      text.appendChild(document.createTextNode(' → ' + item.option));
      text.appendChild(el('span', 'feed-time', formatDateTime(item.time) + (item.won ? ' · ваш выбор победил' : '')));
      li.appendChild(text);
      list.appendChild(li);
    });
    box.appendChild(list);
  }

  // Редактирование (только в своём профиле)
  if (isMe) {
    box.appendChild(el('h3', 'profile-title', 'Редактировать профиль'));
    const form = el('form', 'profile-edit');
    let chosenAvatar = user.avatar || '';

    form.appendChild(el('label', undefined, 'Никнейм'));
    const nameInput = el('input');
    nameInput.type = 'text';
    nameInput.maxLength = 30;
    nameInput.value = user.name;
    form.appendChild(nameInput);

    form.appendChild(el('label', undefined, 'Почта для восстановления'));
    const emailInput = el('input');
    emailInput.type = 'email'; emailInput.maxLength = 180; emailInput.placeholder = 'name@example.com'; emailInput.value = user.email || '';
    form.appendChild(emailInput);
    if (!user.email) form.appendChild(el('small', 'field-hint', 'Добавь почту, чтобы в будущем можно было восстановить пароль.'));
    form.appendChild(el('small', 'field-hint', user.apiAccount ? 'Серверный аккаунт подключён: восстановление через email доступно.' : 'Старый локальный аккаунт. При сохранении профиля можно подключить его к серверному восстановлению.'));

    form.appendChild(el('label', undefined, 'Аватар'));
    const picker = el('div', 'avatar-picker');
    [''].concat(AVATARS).forEach(function (symbol) {
      const btn = el('button', 'avatar-choice', symbol === '' ? user.name.charAt(0).toUpperCase() : symbol);
      btn.type = 'button';
      btn.title = symbol === '' ? 'Первая буква имени' : symbol;
      if (symbol === '') btn.style.background = avatarColor(user.username);
      if (symbol === chosenAvatar) btn.classList.add('selected');
      btn.addEventListener('click', function () {
        chosenAvatar = symbol;
        picker.querySelectorAll('.avatar-choice').forEach(function (b) { b.classList.remove('selected'); });
        btn.classList.add('selected');
      });
      picker.appendChild(btn);
    });
    form.appendChild(picker);

    const error = el('p', 'error hidden');
    form.appendChild(error);
    form.appendChild(el('button', 'btn btn-wide', 'Сохранить'));
    form.lastChild.type = 'submit';

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      const newName = nameInput.value.trim();
      if (newName.length < 2) {
        error.textContent = 'Никнейм должен быть не короче 2 символов';
        error.classList.remove('hidden');
        return;
      }
      const newEmail = emailInput.value.trim().toLowerCase();
      if (newEmail && !validEmail(newEmail)) { error.textContent = 'Укажи корректный адрес почты'; error.classList.remove('hidden'); return; }
      if (Object.keys(users).some(function (key) { return key !== profileUser && users[key].email && users[key].email.toLowerCase() === newEmail && newEmail; })) { error.textContent = 'Эта почта уже используется'; error.classList.remove('hidden'); return; }
      if (API_BASE_URL && (!user.apiAccount || newEmail !== (user.email || '').toLowerCase())) {
        if (!newEmail) { error.textContent = 'Для серверного восстановления нужна почта.'; error.classList.remove('hidden'); return; }
        const currentPassword = window.prompt('Для подключения или смены почты введи текущий пароль:');
        if (!currentPassword) return;
        (async function () {
          try {
            if (user.apiAccount) {
              await apiPost('/api/auth/update-email', { username: profileUser, password: currentPassword, email: newEmail });
            } else {
              const localHash = await hashPassword(currentPassword, user.salt);
              if (!user.salt || localHash !== user.hash) throw new Error('Неверный текущий пароль.');
              await apiPost('/api/auth/register', { name: user.name, username: profileUser, email: newEmail, password: currentPassword });
              user.apiAccount = true;
            }
            user.email = newEmail; user.name = newName; user.avatar = chosenAvatar;
            save(localStorage, STORAGE_USERS, users); render(); renderProfile();
            showToast('Почта и серверное восстановление подключены ✅');
          } catch (apiError) { error.textContent = apiError.message; error.classList.remove('hidden'); }
        })();
        return;
      }
      user.name = newName;
      user.email = newEmail;
      user.avatar = chosenAvatar;
      save(localStorage, STORAGE_USERS, users);
      render();
      renderProfile();
      showToast('Профиль обновлён ✅');
    });
    box.appendChild(form);
  }
}

// ===== АНИМАЦИИ =====
let lastVoted = null;
let firstRender = true;

const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const CONFETTI_COLORS = ['#4f46e5', '#f59e0b', '#10b981', '#ef4444', '#06b6d4', '#ec4899'];

function launchConfetti(x, y) {
  if (reduceMotion) return;

  for (let i = 0; i < 40; i++) {
    const piece = el('div', 'confetti');
    const angle = Math.random() * Math.PI * 2;
    const distance = 80 + Math.random() * 140;

    piece.style.left = x + 'px';
    piece.style.top = y + 'px';
    piece.style.background = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
    piece.style.setProperty('--dx', Math.cos(angle) * distance + 'px');
    piece.style.setProperty('--dy', Math.sin(angle) * distance - 60 + 'px');
    piece.style.setProperty('--rot', Math.round(Math.random() * 720 - 360) + 'deg');

    document.body.appendChild(piece);
    setTimeout(function () { piece.remove(); }, 1300);
  }
}

function showToast(message) {
  const toast = el('div', 'toast', message);
  document.body.appendChild(toast);
  setTimeout(function () { toast.remove(); }, 2300);
}

// Полоски результатов вырастают от 0 до нужной ширины
function animateBars() {
  const bars = document.querySelectorAll('.option-bar[data-target]');
  if (bars.length === 0) return;

  document.body.offsetWidth; // принудительно применяем начальную ширину 0%
  bars.forEach(function (bar) {
    bar.style.width = bar.dataset.target + '%';
    bar.removeAttribute('data-target');
  });
}

// Число плавно «докручивается» до нового значения
function countUp(node, to) {
  if (reduceMotion) {
    node.textContent = to;
    return;
  }
  const from = Number(node.textContent) || 0;
  if (from === to) {
    node.textContent = to;
    return;
  }
  const duration = 700;
  const start = performance.now();
  function step(now) {
    const t = Math.min((now - start) / duration, 1);
    node.textContent = Math.round(from + (to - from) * t);
    if (t < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

// ===== ДЕЙСТВИЯ АДМИНА =====
function createPoll(title, optionsText) {
  const names = [];
  optionsText.split('\n').forEach(function (line) {
    const parts = line.split('|').map(function (part) { return part.trim(); });
    const name = parts[0] || '';
    const url = safeYouTubeUrl(parts[1] || '');
    const description = (parts[2] || '').slice(0, 180);
    if (name && !names.some(function (item) { return item.name.toLowerCase() === name.toLowerCase(); })) {
      names.push({ name: name, url: url, description: description });
    }
  });

  if (!title.trim()) return 'Введите название номинации';
  if (names.length < 2) return 'Нужно минимум 2 разных участника';

  polls.unshift({
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    title: title.trim(),
    closed: false,
    options: names.map(function (item) { return { name: item.name, url: item.url, description: item.description, votes: 0, voters: [] }; })
  });
  savePolls();
  return null;
}

function toggleClosed(pollId) {
  const poll = polls.find(function (p) { return p.id === pollId; });
  if (!poll) return;
  poll.closed = !poll.closed;
  if (poll.closed) {
    archivePollWinner(poll);
    Object.keys(users).forEach(function (username) {
      pushNotification(username, 'Опубликованы итоги', 'Номинация «' + poll.title + '» завершена. Победители уже в Зале славы.', 'results');
    });
  }
  savePolls();
  render();
}

function resetVotes(pollId) {
  if (!confirm('Сбросить все голоса в этой номинации?')) return;
  const poll = polls.find(function (p) { return p.id === pollId; });
  poll.options.forEach(function (o) {
    o.votes = 0;
    o.voters = []; // после сброса люди снова могут проголосовать
  });
  savePolls();
  render();
}

function deletePoll(pollId) {
  if (!confirm('Удалить это голосование полностью?')) return;
  polls = polls.filter(function (p) { return p.id !== pollId; });
  savePolls();
  render();
}

// ===== ОТРИСОВКА =====
function timeAgo(timestamp) {
  const seconds = Math.floor((Date.now() - timestamp) / 1000);
  if (seconds < 60) return 'только что';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return minutes + ' мин назад';
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours + ' ч назад';
  return Math.floor(hours / 24) + ' дн назад';
}

function renderVoters(option) {
  const box = el('div', 'voters');
  const MAX_SHOWN = 8;

  option.voters.slice(-MAX_SHOWN).reverse().forEach(function (voter) {
    const name = displayName(voter.username, voter.name);
    const chip = el('span', 'voter clickable');
    chip.title = 'Открыть профиль';
    chip.appendChild(makeAvatar(name, voter.username, true));
    chip.appendChild(document.createTextNode(name));
    chip.addEventListener('click', function () { openProfile(voter.username); });
    box.appendChild(chip);
  });

  if (option.voters.length > MAX_SHOWN) {
    box.appendChild(el('span', 'voter more', '+' + (option.voters.length - MAX_SHOWN)));
  }
  return box;
}

function renderPoll(poll, pollIndex) {
  const myVote = getMyVote(poll);
  const canVote = !poll.closed && myVote === null;
  const showResults = myVote !== null || poll.closed || isAdmin;
  const total = poll.options.reduce(function (sum, o) { return sum + o.votes; }, 0);
  const maxVotes = Math.max.apply(null, poll.options.map(function (o) { return o.votes; }));

  const card = el('article', firstRender ? 'poll enter' : 'poll');
  if (firstRender) card.style.animationDelay = pollIndex * 0.1 + 's';

  // Для профиля: отмечаем, что вошедший человек увидел эту номинацию
  card.dataset.pollId = poll.id;
  if (currentUser) {
    if (visitObserver) {
      visitObserver.observe(card);
    } else {
      markVisited(poll.id);
    }
  }

  const head = el('div', 'poll-head');
  head.appendChild(el('h2', 'poll-title', poll.title));
  head.appendChild(el('span', poll.closed ? 'badge closed' : 'badge', poll.closed ? 'Закрыто' : 'Идёт голосование'));
  card.appendChild(head);

  poll.options.forEach(function (option, index) {
    const percent = total ? Math.round(option.votes / total * 100) : 0;
    const isWinner = poll.closed && maxVotes > 0 && option.votes === maxVotes;
    const justVoted = lastVoted && lastVoted.pollId === poll.id;

    let cls = 'option';
    if (isWinner) cls += ' winner';
    if (myVote === index) cls += ' mine';
    if (justVoted && lastVoted.index === index) cls += ' just-voted';
    const row = el('div', cls);

    if (showResults) {
      const bar = el('div', 'option-bar');
      if (justVoted) {
        bar.style.width = '0%';
        bar.dataset.target = percent; // вырастет в animateBars()
      } else {
        bar.style.width = percent + '%';
      }
      row.appendChild(bar);
    }

    const top = el('div', 'option-top');

    let name = option.name;
    if (isWinner) name = '🏆 ' + name;
    if (myVote === index) name += ' (ваш голос)';
    top.appendChild(el('span', 'option-name', name));

    if (showResults) {
      top.appendChild(el('span', 'option-info', option.votes + ' (' + percent + '%)'));
    }

    if (canVote) {
      const btn = el('button', 'btn btn-small', 'Голосовать');
      btn.addEventListener('click', function (event) { vote(poll.id, index, event); });
      top.appendChild(btn);
    }

    row.appendChild(top);
    if (option.url) {
      const channelLink = el('a', 'channel-link', 'Открыть YouTube-канал ↗');
      channelLink.href = option.url;
      channelLink.target = '_blank';
      channelLink.rel = 'noopener noreferrer';
      row.appendChild(channelLink);
    }
    if (option.description) row.appendChild(el('p', 'nominee-description', option.description));

    if (showResults && option.voters.length > 0) {
      row.appendChild(renderVoters(option));
    }

    card.appendChild(row);
  });

  if (showResults) {
    card.appendChild(el('p', 'poll-total', 'Всего голосов: ' + total));
  } else if (!currentUser && !poll.closed) {
    card.appendChild(el('p', 'poll-total', 'Войдите или зарегистрируйтесь, чтобы проголосовать'));
  } else {
    card.appendChild(el('p', 'poll-total', 'Результаты и список проголосовавших появятся после вашего голоса'));
  }

  if (isAdmin) {
    const actions = el('div', 'admin-actions');

    const closeBtn = el('button', 'btn btn-small btn-gray', poll.closed ? 'Открыть' : 'Закрыть');
    closeBtn.addEventListener('click', function () { toggleClosed(poll.id); });

    const resetBtn = el('button', 'btn btn-small btn-gray', 'Сбросить голоса');
    resetBtn.addEventListener('click', function () { resetVotes(poll.id); });

    const delBtn = el('button', 'btn btn-small btn-danger', 'Удалить');
    delBtn.addEventListener('click', function () { deletePoll(poll.id); });

    actions.appendChild(closeBtn);
    actions.appendChild(resetBtn);
    actions.appendChild(delBtn);
    card.appendChild(actions);
  }

  return card;
}

function renderBallot() {
  const list=document.querySelector('#ballotItems'), count=document.querySelector('#ballotCount'), progress=document.querySelector('#ballotProgress'), hint=document.querySelector('#ballotHint');
  if(!list||!count||!progress||!hint)return; list.innerHTML='';
  const completed=currentUser?polls.filter(p=>getMyVote(p)!==null).length:0, total=polls.length;
  count.textContent=completed+' из '+total; progress.style.width=(total?Math.round(completed/total*100):0)+'%';
  hint.textContent=currentUser?(completed===total&&total?'Бюллетень заполнен. Спасибо за участие!':'Выбирай номинантов — прогресс обновится автоматически.'):'Войди или зарегистрируйся, чтобы заполнить свой бюллетень.';
  polls.forEach(function(poll){const voted=currentUser&&getMyVote(poll)!==null;const item=el('button','ballot-item'+(voted?' is-done':''),'');item.type='button';const copy=el('span','ballot-copy');copy.appendChild(el('strong','',poll.title));copy.appendChild(el('small','',voted?'Голос отдан':(poll.closed?'Голосование завершено':'Ожидает голосования')));item.appendChild(copy);item.appendChild(el('span','ballot-status',voted?'✓':(poll.closed?'—':'→')));item.addEventListener('click',function(){const card=document.querySelector('[data-poll-id="'+poll.id+'"]');if(card)card.scrollIntoView({behavior:'smooth',block:'center'});if(!currentUser)openAuth('login');});list.appendChild(item);});
}

function renderFeed() {
  const items = [];
  polls.forEach(function (poll) {
    poll.options.forEach(function (option) {
      option.voters.forEach(function (voter) {
        items.push({ voter: voter, option: option.name, poll: poll.title });
      });
    });
  });
  items.sort(function (a, b) { return b.voter.time - a.voter.time; });

  feedList.innerHTML = '';
  if (items.length === 0) {
    feedList.appendChild(el('li', 'feed-empty', 'Пока никто не голосовал. Будьте первым!'));
    return;
  }

  items.slice(0, 8).forEach(function (item) {
    const name = displayName(item.voter.username, item.voter.name);
    const li = el('li', 'clickable');
    li.title = 'Открыть профиль';
    li.addEventListener('click', function () { openProfile(item.voter.username); });
    li.appendChild(makeAvatar(name, item.voter.username, false));

    const text = el('div');
    const who = el('strong', undefined, name);
    text.appendChild(who);
    text.appendChild(document.createTextNode(' → ' + item.option + ' («' + item.poll + '»)'));
    text.appendChild(el('span', 'feed-time', timeAgo(item.voter.time)));

    li.appendChild(text);
    feedList.appendChild(li);
  });
}

function renderStats() {
  const totalVotes = polls.reduce(function (sum, poll) {
    return sum + poll.options.reduce(function (s, o) { return s + o.votes; }, 0);
  }, 0);

  countUp(document.querySelector('#statUsers'), Object.keys(users).length);
  countUp(document.querySelector('#statVotes'), totalVotes);
  countUp(document.querySelector('#statPolls'), polls.length);
}

function render() {
  // Шапка
  adminBtn.textContent = isAdmin ? 'Выйти из админа' : (currentUser && users[currentUser] && users[currentUser].role === 'moderator' ? 'Модератор' : 'Админ');
  adminBtn.disabled = !!(currentUser && users[currentUser] && users[currentUser].role === 'moderator' && !isAdmin);
  createForm.classList.toggle('hidden', !isAdmin);

  const user = currentUser ? users[currentUser] : null;
  authBtn.classList.toggle('hidden', !!user);
  userBox.classList.toggle('hidden', !user);
  if (user) {
    userAvatar.innerHTML = '';
    userAvatar.appendChild(makeAvatar(user.name, user.username, false));
    userNameEl.textContent = user.name;
  }

  // Голосования
  if (visitObserver) visitObserver.disconnect(); // карточки пересоздаются, следим заново
  pollsList.innerHTML = '';
  if (polls.length === 0) {
    pollsList.appendChild(el('p', 'empty', 'Голосований пока нет.'));
  } else {
    polls.forEach(function (poll, i) {
      pollsList.appendChild(renderPoll(poll, i));
    });
  }
  firstRender = false;
  animateBars();

  renderBallot();
  renderFeed();
  renderStats();
  renderExtraFeatures();
}

// ===== АДМИН =====
adminBtn.addEventListener('click', function () {
  if (isAdmin) {
    isAdmin = false;
    save(sessionStorage, SESSION_ADMIN, false);
    render();
  } else {
    loginForm.classList.toggle('hidden');
    loginError.classList.add('hidden');
    passwordInput.focus();
  }
});

loginForm.addEventListener('submit', async function (event) {
  event.preventDefault();
  const hash = await hashPassword(passwordInput.value, ADMIN_SALT);
  if (hash === ADMIN_HASH) {
    isAdmin = true;
    save(sessionStorage, SESSION_ADMIN, true);
    passwordInput.value = '';
    loginForm.classList.add('hidden');
    render();
  } else {
    loginError.classList.remove('hidden');
  }
});

document.querySelector('#loginCancel').addEventListener('click', function () {
  loginForm.classList.add('hidden');
  passwordInput.value = '';
});

createForm.addEventListener('submit', function (event) {
  event.preventDefault();
  const error = createPoll(
    document.querySelector('#pollTitle').value,
    document.querySelector('#pollOptions').value
  );
  if (error) {
    createError.textContent = error;
    createError.classList.remove('hidden');
    return;
  }
  createError.classList.add('hidden');
  createForm.reset();
  render();
});

// Обновляем «5 мин назад» в ленте раз в минуту
setInterval(renderFeed, 60000);


// =========================================================
// COMMUNITY FEATURES — Purple × Neon Green
// These browser-only data features are ready for demo use.
// A shared public database still requires a backend connection.
// =========================================================
const STORAGE_SUGGESTIONS = 'yt_suggestions';
const STORAGE_HALL = 'yt_hall';
const STORAGE_NOTIFICATIONS = 'yt_notifications';
const STORAGE_DEADLINE = 'yt_deadline';
const STORAGE_PALETTE_KEY = 'yt_palette';
let suggestions = load(localStorage, STORAGE_SUGGESTIONS, []);
let hallRecords = load(localStorage, STORAGE_HALL, []);
let notifications = load(localStorage, STORAGE_NOTIFICATIONS, {});
let eventDeadline = load(localStorage, STORAGE_DEADLINE, '');
let palette = load(localStorage, STORAGE_PALETTE_KEY, 'violet-green');

function safeYouTubeUrl(value) {
  if (!value) return '';
  try {
    const parsed = new URL(value);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (parsed.protocol !== 'https:' || !['youtube.com','m.youtube.com','youtu.be'].includes(host)) return '';
    return parsed.href;
  } catch (e) { return ''; }
}

function saveSuggestions() { save(localStorage, STORAGE_SUGGESTIONS, suggestions); }
function saveHall() { save(localStorage, STORAGE_HALL, hallRecords); }
function saveNotifications() { save(localStorage, STORAGE_NOTIFICATIONS, notifications); }

function pushNotification(username, title, body, type) {
  if (!username) return;
  if (!Array.isArray(notifications[username])) notifications[username] = [];
  notifications[username].unshift({ id: Date.now() + Math.random(), title: title, body: body, type: type || 'info', time: Date.now(), read: false });
  notifications[username] = notifications[username].slice(0, 30);
  saveNotifications();
  renderNotifications();
}

function getMyNotifications() {
  return currentUser && Array.isArray(notifications[currentUser]) ? notifications[currentUser] : [];
}

function renderNotifications() {
  const count = document.querySelector('#notificationCount');
  const list = document.querySelector('#notificationList');
  if (!count || !list) return;
  const items = getMyNotifications();
  const unread = items.filter(function (item) { return !item.read; }).length;
  count.textContent = String(unread);
  count.classList.toggle('hidden', unread === 0);
  list.innerHTML = '';
  if (!currentUser) {
    list.appendChild(el('p', 'notification-empty', 'Войди в аккаунт, чтобы получать уведомления о голосованиях и предложениях.'));
    return;
  }
  if (!items.length) {
    list.appendChild(el('p', 'notification-empty', 'Пока уведомлений нет.'));
    return;
  }
  items.slice(0, 12).forEach(function (item) {
    const card = el('div', 'notification-item' + (item.read ? '' : ' unread'));
    card.appendChild(el('strong', '', item.title));
    card.appendChild(el('p', '', item.body));
    card.appendChild(el('small', '', timeAgo(item.time)));
    list.appendChild(card);
  });
}

function renderPalette() {
  document.documentElement.setAttribute('data-palette', palette);
  const select = document.querySelector('#paletteSelect');
  if (select) select.value = palette;
}
renderPalette();
const paletteSelect = document.querySelector('#paletteSelect');
if (paletteSelect) paletteSelect.addEventListener('change', function () {
  palette = paletteSelect.value;
  save(localStorage, STORAGE_PALETTE_KEY, palette);
  renderPalette();
  showToast('Цветовая тема обновлена ✨');
});

const notificationBtn = document.querySelector('#notificationBtn');
const notificationPanel = document.querySelector('#notificationPanel');
if (notificationBtn && notificationPanel) {
  notificationBtn.addEventListener('click', function () {
    notificationPanel.classList.toggle('hidden');
    if (!notificationPanel.classList.contains('hidden') && currentUser) {
      getMyNotifications().forEach(function (item) { item.read = true; });
      saveNotifications();
      renderNotifications();
    }
  });
  document.addEventListener('click', function (event) {
    if (!event.target.closest('.notification-wrap')) notificationPanel.classList.add('hidden');
  });
}
const clearNotificationsBtn = document.querySelector('#clearNotificationsBtn');
if (clearNotificationsBtn) clearNotificationsBtn.addEventListener('click', function () {
  if (currentUser) { notifications[currentUser] = []; saveNotifications(); renderNotifications(); }
});

function archivePollWinner(poll) {
  const total = poll.options.reduce(function (sum, option) { return sum + option.votes; }, 0);
  const max = Math.max.apply(null, poll.options.map(function (option) { return option.votes; }));
  const winners = total ? poll.options.filter(function (option) { return option.votes === max; }).map(function (option) { return { name: option.name, url: option.url || '', votes: option.votes }; }) : [];
  const record = { id: poll.id, title: poll.title, closedAt: Date.now(), total: total, winners: winners };
  const existing = hallRecords.findIndex(function (item) { return item.id === poll.id; });
  if (existing >= 0) hallRecords[existing] = record; else hallRecords.unshift(record);
  saveHall();
}

function renderCountdown() {
  const title = document.querySelector('#countdownTitle');
  const caption = document.querySelector('#countdownCaption');
  const digits = document.querySelector('#countdownDigits');
  if (!title || !caption || !digits) return;
  if (!eventDeadline) {
    title.textContent = 'Финал ещё впереди';
    caption.textContent = isAdmin ? 'Назначь дату в настройках управления премией ниже.' : 'Дата завершения голосования скоро появится.';
    digits.innerHTML = '<div><strong>—</strong><small>ДНЕЙ</small></div><div><strong>—</strong><small>ЧАСОВ</small></div><div><strong>—</strong><small>МИНУТ</small></div><div><strong>—</strong><small>СЕКУНД</small></div>';
    return;
  }
  const end = new Date(eventDeadline).getTime();
  if (!Number.isFinite(end)) { caption.textContent = 'Дата финала указана некорректно.'; return; }
  let diff = Math.max(0, end - Date.now());
  if (diff <= 0) {
    title.textContent = 'Время голосования вышло';
    caption.textContent = 'Публикация итогов зависит от администратора премии.';
  } else {
    title.textContent = 'До завершения голосования';
    caption.textContent = 'Успей поддержать любимых авторов до финала.';
  }
  const day = Math.floor(diff / 86400000); diff %= 86400000;
  const hour = Math.floor(diff / 3600000); diff %= 3600000;
  const minute = Math.floor(diff / 60000); diff %= 60000;
  const second = Math.floor(diff / 1000);
  digits.innerHTML = '';
  [[day,'ДНЕЙ'],[hour,'ЧАСОВ'],[minute,'МИНУТ'],[second,'СЕКУНД']].forEach(function (pair) {
    const item = el('div', 'countdown-unit');
    item.appendChild(el('strong', '', String(pair[0]).padStart(2,'0')));
    item.appendChild(el('small', '', pair[1]));
    digits.appendChild(item);
  });
}

function setupDeadlineControls() {
  const panel = document.querySelector('#adminDeadlinePanel');
  const form = document.querySelector('#deadlineForm');
  const input = document.querySelector('#deadlineInput');
  const clear = document.querySelector('#clearDeadlineBtn');
  if (!panel || !form || !input) return;
  panel.classList.toggle('hidden', !isAdmin);
  if (eventDeadline && !input.value) input.value = eventDeadline;
  form.onsubmit = function (event) {
    event.preventDefault();
    if (!input.value) { showToast('Сначала выбери дату финала.'); return; }
    eventDeadline = input.value;
    save(localStorage, STORAGE_DEADLINE, eventDeadline);
    renderCountdown();
    showToast('Дата финала сохранена 💚');
  };
  if (clear) clear.onclick = function () {
    eventDeadline = '';
    input.value = '';
    save(localStorage, STORAGE_DEADLINE, '');
    renderCountdown();
    showToast('Дата финала удалена.');
  };
}

function renderInsights() {
  const box = document.querySelector('#communityInsights');
  if (!box) return;
  box.innerHTML = '';
  const totalVotes = polls.reduce(function (sum, poll) { return sum + poll.options.reduce(function (s, o) { return s + o.votes; }, 0); }, 0);
  const uniqueVoters = new Set();
  let popularNomination = null;
  const creatorTotals = {};
  let topCreator = null;
  let recentVotes = 0;
  polls.forEach(function (poll) {
    const pollTotal = poll.options.reduce(function (s, o) { return s + o.votes; }, 0);
    if (!popularNomination || pollTotal > popularNomination.votes) popularNomination = { title: poll.title, votes: pollTotal };
    poll.options.forEach(function (option) {
      const key = option.name.trim().toLowerCase();
      if (!creatorTotals[key]) creatorTotals[key] = { name: option.name, votes: 0 };
      creatorTotals[key].votes += option.votes;
      option.voters.forEach(function (voter) { uniqueVoters.add(voter.username); if (Date.now() - voter.time <= 86400000) recentVotes++; });
    });
  });
  Object.keys(creatorTotals).forEach(function (key) {
    const item = creatorTotals[key];
    if (!topCreator || item.votes > topCreator.votes) topCreator = item;
  });
  const cards = [
    ['👥','Уникальных голосующих',String(uniqueVoters.size),'Пользователи, уже отдавшие голос'],
    ['🔥','Самая активная номинация',popularNomination ? popularNomination.title : 'Пока нет данных',popularNomination ? popularNomination.votes + ' голосов' : 'Голоса появятся здесь'],
    ['⭐','Лидер по голосам',topCreator ? topCreator.name : 'Пока нет лидера',topCreator ? topCreator.votes + ' голосов' : 'Поддержи своего автора'],
    ['🟢','Голосов за 24 часа',String(recentVotes),'Свежая активность сообщества']
  ];
  cards.forEach(function (item, index) {
    const card = el('article', 'insight-card');
    card.style.animationDelay = (index * 70) + 'ms';
    card.appendChild(el('span', 'insight-icon', item[0]));
    card.appendChild(el('small', '', item[1]));
    card.appendChild(el('strong', '', item[2]));
    card.appendChild(el('p', '', item[3]));
    box.appendChild(card);
  });
}

function renderSuggestionForm() {
  const select = document.querySelector('#suggestionPoll');
  if (!select) return;
  const current = select.value;
  select.innerHTML = '';
  polls.forEach(function (poll) {
    if (!poll.closed) {
      const option = document.createElement('option');
      option.value = poll.id;
      option.textContent = poll.title;
      select.appendChild(option);
    }
  });
  if (!select.options.length) {
    const option = document.createElement('option'); option.value = ''; option.textContent = 'Нет открытых номинаций'; select.appendChild(option);
  } else if (current && Array.from(select.options).some(function (o) { return o.value === current; })) select.value = current;
  select.disabled = !select.options.length || !select.value;
}

function renderSuggestionQueue() {
  const area = document.querySelector('#suggestionAdmin');
  const list = document.querySelector('#suggestionQueue');
  const count = document.querySelector('#suggestionPendingCount');
  if (!area || !list || !count) return;
  area.classList.toggle('hidden', !hasModeratorAccess());
  if (!hasModeratorAccess()) return;
  const pending = suggestions.filter(function (item) { return item.status === 'pending'; });
  count.textContent = String(pending.length);
  list.innerHTML = '';
  if (!pending.length) { list.appendChild(el('p','notification-empty','Новых предложений пока нет.')); return; }
  pending.forEach(function (item) {
    const card = el('article','suggestion-card');
    const info = el('div','suggestion-card-info');
    info.appendChild(el('strong','',item.name));
    const link = el('a','channel-link','Открыть канал ↗'); link.href = item.url; link.target = '_blank'; link.rel = 'noopener noreferrer'; info.appendChild(link);
    const poll = polls.find(function (p) { return p.id === item.pollId; });
    info.appendChild(el('small','', 'Номинация: ' + (poll ? poll.title : 'удалена')));
    if (item.reason) info.appendChild(el('p','',item.reason));
    card.appendChild(info);
    const actions = el('div','suggestion-actions');
    const approve = el('button','btn btn-small','Добавить'); approve.type = 'button';
    approve.disabled = !poll || poll.closed;
    approve.addEventListener('click', function () {
      if (!poll || poll.closed) return;
      if (poll.options.some(function (o) { return o.name.toLowerCase() === item.name.toLowerCase(); })) { showToast('Этот канал уже есть в номинации.'); return; }
      poll.options.push({ name: item.name, url: item.url, description: item.reason, votes: 0, voters: [] });
      item.status = 'approved'; item.reviewedAt = Date.now(); savePolls(); saveSuggestions();
      pushNotification(item.username, 'Номинант добавлен', 'Канал «' + item.name + '» добавлен в номинацию «' + poll.title + '».', 'approved');
      showToast('Номинант добавлен 💚'); render();
    });
    const reject = el('button','btn btn-small btn-gray','Отклонить'); reject.type = 'button';
    reject.addEventListener('click', function () { item.status = 'rejected'; item.reviewedAt = Date.now(); saveSuggestions(); showToast('Предложение отклонено.'); renderSuggestionQueue(); });
    actions.appendChild(approve); actions.appendChild(reject); card.appendChild(actions); list.appendChild(card);
  });
}

const suggestionForm = document.querySelector('#suggestionForm');
if (suggestionForm) suggestionForm.addEventListener('submit', function (event) {
  event.preventDefault();
  const message = document.querySelector('#suggestionMessage');
  if (!currentUser) { openAuth('login'); message.textContent = 'Войди в аккаунт, чтобы предложить номинанта.'; message.className = 'form-message error-text'; return; }
  const name = document.querySelector('#suggestionName').value.trim();
  const url = safeYouTubeUrl(document.querySelector('#suggestionUrl').value.trim());
  const pollId = document.querySelector('#suggestionPoll').value;
  const reason = document.querySelector('#suggestionReason').value.trim();
  if (name.length < 2 || !url || !pollId) { message.textContent = 'Проверь название канала, ссылку YouTube и номинацию.'; message.className = 'form-message error-text'; return; }
  const duplicate = suggestions.some(function (item) { return item.status === 'pending' && item.pollId === pollId && item.name.toLowerCase() === name.toLowerCase(); });
  if (duplicate) { message.textContent = 'Такое предложение уже ожидает проверки.'; message.className = 'form-message error-text'; return; }
  suggestions.unshift({ id: Date.now() + Math.random(), name: name, url: url, pollId: pollId, reason: reason, username: currentUser, status: 'pending', created: Date.now() });
  saveSuggestions();
  pushNotification(currentUser, 'Предложение отправлено', 'Администратор рассмотрит канал «' + name + '».', 'suggestion');
  suggestionForm.reset(); message.textContent = 'Предложение отправлено на проверку. Спасибо!'; message.className = 'form-message success-text';
  renderSuggestionQueue();
});

// ===== РАСШИРЕННЫЕ ПРИВИЛЕГИИ АДМИНИСТРАТОРА =====
function hasModeratorAccess() {
  return isAdmin || !!(currentUser && users[currentUser] && users[currentUser].role === 'moderator');
}

function renderAdminUserManager() {
  const panel = document.querySelector('#adminToolsPanel');
  const list = document.querySelector('#adminUserList');
  const count = document.querySelector('#adminUserCount');
  if (!panel || !list || !count) return;
  panel.classList.toggle('hidden', !isAdmin);
  if (!isAdmin) return;
  const query = (document.querySelector('#adminUserSearch').value || '').trim().toLowerCase();
  const entries = Object.keys(users).filter(function (key) {
    const u = users[key];
    return [key, u.name || '', u.email || ''].some(function (v) { return String(v).toLowerCase().includes(query); });
  });
  count.textContent = String(Object.keys(users).length);
  list.innerHTML = '';
  if (!entries.length) { list.appendChild(el('p', 'notification-empty', 'Пользователи не найдены.')); return; }
  entries.forEach(function (username) {
    const user = users[username];
    const card = el('article', 'admin-user-card');
    const info = el('div', 'admin-user-info');
    info.appendChild(el('strong', '', user.name || username));
    info.appendChild(el('small', '', '@' + username + ' · ' + (user.email || 'почта не указана')));
    info.appendChild(el('span', 'admin-role-chip', user.role === 'moderator' ? 'Модератор' : 'Участник'));
    if (bannedUsers.includes(username)) info.appendChild(el('span', 'admin-banned-chip', 'Заблокирован'));
    const actions = el('div', 'admin-user-actions');
    const roleBtn = el('button', 'btn btn-small btn-ghost', user.role === 'moderator' ? 'Снять модератора' : 'Назначить модератором');
    roleBtn.type = 'button';
    roleBtn.addEventListener('click', function () {
      user.role = user.role === 'moderator' ? 'user' : 'moderator';
      save(localStorage, STORAGE_USERS, users);
      renderAdminUserManager();
      showToast(user.role === 'moderator' ? 'Модератор назначен.' : 'Права модератора сняты.');
    });
    const banBtn = el('button', 'btn btn-small btn-gray', bannedUsers.includes(username) ? 'Разблокировать' : 'Заблокировать');
    banBtn.type = 'button';
    banBtn.addEventListener('click', function () {
      if (bannedUsers.includes(username)) bannedUsers = bannedUsers.filter(function (x) { return x !== username; });
      else bannedUsers.push(username);
      save(localStorage, STORAGE_BANNED, bannedUsers);
      renderAdminUserManager();
      showToast(bannedUsers.includes(username) ? 'Аккаунт заблокирован.' : 'Аккаунт разблокирован.');
    });
    const deleteBtn = el('button', 'btn btn-small btn-danger', 'Удалить');
    deleteBtn.type = 'button';
    deleteBtn.addEventListener('click', function () {
      if (!window.confirm('Удалить аккаунт @' + username + ' и убрать его голоса из всех номинаций?')) return;
      polls.forEach(function (poll) { poll.options.forEach(function (option) { option.voters = option.voters.filter(function (v) { return v.username !== username; }); option.votes = option.voters.length; }); });
      delete users[username]; bannedUsers = bannedUsers.filter(function (x) { return x !== username; });
      delete notifications[username]; savePolls(); save(localStorage, STORAGE_USERS, users); save(localStorage, STORAGE_BANNED, bannedUsers); saveNotifications();
      render(); showToast('Аккаунт и связанные голоса удалены.');
    });
    actions.appendChild(roleBtn); actions.appendChild(banBtn); actions.appendChild(deleteBtn);
    card.appendChild(info); card.appendChild(actions); list.appendChild(card);
  });
}

function renderAdminTools() { renderAdminUserManager(); }

const adminSearch = document.querySelector('#adminUserSearch');
if (adminSearch) adminSearch.addEventListener('input', renderAdminUserManager);
const announcementForm = document.querySelector('#announcementForm');
if (announcementForm) announcementForm.addEventListener('submit', function (event) {
  event.preventDefault();
  if (!isAdmin) return;
  const title = document.querySelector('#announcementTitle').value.trim();
  const body = document.querySelector('#announcementBody').value.trim();
  if (!title || !body) return;
  Object.keys(users).forEach(function (username) { pushNotification(username, title, body, 'announcement'); });
  announcementForm.reset();
  showToast('Объявление отправлено ' + Object.keys(users).length + ' пользователям.');
});
const exportDataBtn = document.querySelector('#exportDataBtn');
if (exportDataBtn) exportDataBtn.addEventListener('click', function () {
  if (!isAdmin) return;
  const backup = {
    exportedAt: new Date().toISOString(),
    polls: polls, users: users, bannedUsers: bannedUsers,
    suggestions: suggestions, hallRecords: hallRecords,
    notifications: notifications, eventDeadline: eventDeadline, palette: palette
  };
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a'); link.href = url; link.download = 'youtuber-vote-backup-' + new Date().toISOString().slice(0,10) + '.json';
  document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
  showToast('Резервная копия скачана. Храни её в безопасном месте.');
});
const resetAllVotesBtn = document.querySelector('#resetAllVotesBtn');
if (resetAllVotesBtn) resetAllVotesBtn.addEventListener('click', function () {
  if (!isAdmin) return;
  if (!window.confirm('Точно сбросить голоса ВО ВСЕХ номинациях? Сначала скачай резервную копию.')) return;
  polls.forEach(function (poll) { poll.options.forEach(function (option) { option.votes = 0; option.voters = []; }); });
  savePolls(); render(); showToast('Голоса во всех номинациях сброшены.');
});

function renderExtraFeatures() {
  renderAdminTools();
  renderNotifications();
  renderCountdown();
  setupDeadlineControls();
  renderInsights();
  renderSuggestionForm();
  renderSuggestionQueue();
}

renderExtraFeatures();
setInterval(renderCountdown, 1000);

render();

window.addEventListener('storage', function (event) {
  if (event.key === STORAGE_POLLS) { polls = load(localStorage, STORAGE_POLLS, defaultPolls); render(); }
  if (event.key === STORAGE_SUGGESTIONS) { suggestions = load(localStorage, STORAGE_SUGGESTIONS, []); renderSuggestionQueue(); }
  if (event.key === STORAGE_HALL) { hallRecords = load(localStorage, STORAGE_HALL, []); }
  if (event.key === STORAGE_NOTIFICATIONS) { notifications = load(localStorage, STORAGE_NOTIFICATIONS, {}); renderNotifications(); }
});
