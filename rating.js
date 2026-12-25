// ===== ГЛОБАЛЬНЫЙ РЕЙТИНГ =====
// Страница читает те же данные, что и главная (голосования хранятся в localStorage).

const STORAGE_POLLS = 'yt_polls';
const STORAGE_THEME = 'yt_theme';
const STORAGE_PALETTE = 'yt_palette';
const DAY = 24 * 60 * 60 * 1000; // окно для «быстрее всех набирает популярность»

function load(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    return fallback;
  }
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// Правильное склонение: 1 голос, 2 голоса, 5 голосов
function plural(n, forms) {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return forms[2];
  if (b > 1 && b < 5) return forms[1];
  if (b === 1) return forms[0];
  return forms[2];
}

function votesText(n) {
  return n + ' ' + plural(n, ['голос', 'голоса', 'голосов']);
}

// ===== ТЕМА =====
const themeBtn = document.querySelector('#themeBtn');
let theme = load(STORAGE_THEME, 'dark');
let palette = load(STORAGE_PALETTE, 'violet-green');

function applyTheme() {
  document.documentElement.setAttribute('data-theme', theme);
  document.documentElement.setAttribute('data-palette', palette);
  themeBtn.textContent = theme === 'dark' ? '☀️' : '🌙';
}
const paletteSelect = document.querySelector('#paletteSelect');
if (paletteSelect) { paletteSelect.value = palette; paletteSelect.addEventListener('change', function () { palette = paletteSelect.value; localStorage.setItem(STORAGE_PALETTE, JSON.stringify(palette)); applyTheme(); }); }
applyTheme();

themeBtn.addEventListener('click', function () {
  theme = theme === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem(STORAGE_THEME, JSON.stringify(theme)); } catch (e) { /* ничего */ }
  applyTheme();
});

// ===== ПОДСЧЁТ =====
function collect() {
  const polls = load(STORAGE_POLLS, []);
  const now = Date.now();
  const byName = {};
  let totalVotes = 0;
  let closestRace = null;

  polls.forEach(function (poll) {
    const maxVotes = Math.max.apply(null, poll.options.map(function (o) { return o.votes; }));

    poll.options.forEach(function (option) {
      const key = option.name.trim().toLowerCase();
      if (!byName[key]) {
        byName[key] = { name: option.name.trim(), votes: 0, polls: 0, wins: 0, recent: 0 };
      }
      const row = byName[key];
      const voters = Array.isArray(option.voters) ? option.voters : [];

      row.votes += option.votes;
      row.polls++;
      row.recent += voters.filter(function (v) { return now - v.time <= DAY; }).length;
      if (poll.closed && maxVotes > 0 && option.votes === maxVotes) row.wins++;
      totalVotes += option.votes;
    });

    // Самый близкий результат: минимальный разрыв между первым и вторым местом
    const sorted = poll.options.slice().sort(function (a, b) { return b.votes - a.votes; });
    if (sorted.length >= 2 && sorted[1].votes >= 1) {
      const margin = sorted[0].votes - sorted[1].votes;
      const pollTotal = poll.options.reduce(function (s, o) { return s + o.votes; }, 0);
      const better = !closestRace || margin < closestRace.margin || (margin === closestRace.margin && pollTotal > closestRace.total);
      if (better) {
        closestRace = { poll: poll.title, first: sorted[0], second: sorted[1], margin: margin, total: pollTotal, closed: !!poll.closed };
      }
    }
  });

  const rows = Object.keys(byName).map(function (k) { return byName[k]; });
  rows.sort(function (a, b) {
    return b.votes - a.votes || b.wins - a.wins || a.name.localeCompare(b.name);
  });

  // Быстрее всех набирает популярность: больше всего голосов за последние 24 часа
  const trending = rows.filter(function (r) { return r.recent > 0; }).sort(function (a, b) {
    return b.recent - a.recent || b.votes - a.votes;
  })[0] || null;
  const recentTotal = rows.reduce(function (s, r) { return s + r.recent; }, 0);

  return { rows: rows, polls: polls, totalVotes: totalVotes, closestRace: closestRace, trending: trending, recentTotal: recentTotal };
}

// ===== ОТРИСОВКА =====
let firstRender = true;

function renderPodium(data) {
  const box = document.querySelector('#podium');
  box.innerHTML = '';

  const ranked = data.rows.filter(function (r) { return r.votes > 0; });
  if (ranked.length === 0) {
    const empty = el('p', 'empty', 'Пока никто не проголосовал. Рейтинг появится, как только пойдут голоса.');
    box.appendChild(empty);
    return;
  }

  const podium = el('div', 'podium');
  const medals = ['🥇', '🥈', '🥉'];
  const titles = ['Первое место', 'Второе место', 'Третье место'];
  const order = [1, 0, 2]; // на пьедестале второй слева, первый в центре, третий справа

  order.forEach(function (i) {
    const row = ranked[i];
    const place = el('div', 'podium-place place-' + (i + 1));

    const info = el('div', 'podium-info');
    if (row) {
      info.appendChild(el('div', 'podium-medal', medals[i]));
      info.appendChild(el('div', 'podium-name', row.name));
      info.appendChild(el('div', 'podium-votes', votesText(row.votes)));
      const share = data.totalVotes ? Math.round(row.votes / data.totalVotes * 100) : 0;
      info.appendChild(el('div', 'podium-share', share + '% всех голосов'));
    } else {
      info.appendChild(el('div', 'podium-medal', '❔'));
      info.appendChild(el('div', 'podium-name', 'Свободно'));
      info.appendChild(el('div', 'podium-share', titles[i]));
    }
    place.appendChild(info);

    const pedestal = el('div', firstRender ? 'pedestal animate' : 'pedestal', String(i + 1));
    if (firstRender) pedestal.style.animationDelay = (i === 0 ? 0.5 : i === 1 ? 0.25 : 0) + 's';
    place.appendChild(pedestal);

    podium.appendChild(place);
  });

  box.appendChild(podium);
}

function renderHighlights(data) {
  const box = document.querySelector('#highlights');
  box.innerHTML = '';

  // 🚀 Быстрее всех набирает популярность
  const trendCard = el('div', 'panel highlight');
  trendCard.appendChild(el('div', 'highlight-icon', '🚀'));
  trendCard.appendChild(el('h3', undefined, 'Быстрее всех набирает популярность'));
  if (data.trending) {
    const share = Math.round(data.trending.recent / data.recentTotal * 100);
    trendCard.appendChild(el('div', 'highlight-name', data.trending.name));
    trendCard.appendChild(el('p', 'highlight-text',
      '+' + votesText(data.trending.recent) + ' за последние 24 часа (' + share + '% всех свежих голосов)'));
  } else {
    trendCard.appendChild(el('p', 'highlight-text muted', 'За последние 24 часа голосов не было.'));
  }
  box.appendChild(trendCard);

  // Сравнение лидеров в номинации
  const closeCard = el('div', 'panel highlight');
  closeCard.appendChild(el('div', 'highlight-icon', '📊'));
  closeCard.appendChild(el('h3', undefined, 'Самый близкий результат'));
  if (data.closestRace) {
    const b = data.closestRace;
    closeCard.appendChild(el('div', 'highlight-name', b.poll));

    const versus = el('div', 'versus');
    versus.appendChild(el('span', 'versus-name', b.first.name + ' · ' + b.first.votes));
    versus.appendChild(el('span', 'versus-vs', '·'));
    versus.appendChild(el('span', 'versus-name', b.second.name + ' · ' + b.second.votes));
    closeCard.appendChild(versus);

    const tug = el('div', 'tug');
    const left = el('div', 'tug-left');
    left.style.width = Math.round(b.first.votes / (b.first.votes + b.second.votes) * 100) + '%';
    tug.appendChild(left);
    closeCard.appendChild(tug);

    closeCard.appendChild(el('p', 'highlight-text',
      b.margin === 0
        ? 'Ничья! Голоса разделились поровну.'
        : 'Разрыв всего ' + votesText(b.margin) + (b.closed ? '.' : ', всё ещё может измениться!')));
  } else {
    closeCard.appendChild(el('p', 'highlight-text muted', 'Показатель появится, когда в номинациях будет больше голосов.'));
  }
  box.appendChild(closeCard);
}

function renderTable(data) {
  const box = document.querySelector('#table');
  box.innerHTML = '';

  if (data.rows.length === 0) {
    box.appendChild(el('p', 'empty', 'Данных пока нет.'));
    return;
  }

  const top = data.rows[0].votes;
  const medals = ['🥇', '🥈', '🥉'];

  data.rows.forEach(function (row, i) {
    const line = el('div', 'rank-row');
    line.appendChild(el('span', 'rank-num', row.votes > 0 && i < 3 ? medals[i] : String(i + 1)));

    const main = el('div', 'rank-main');
    main.appendChild(el('strong', undefined, row.name));
    main.appendChild(el('small', undefined,
      row.polls + ' ' + plural(row.polls, ['номинация', 'номинации', 'номинаций']) +
      (row.wins ? ' · побед: ' + row.wins : '')));

    const track = el('div', 'rank-track');
    const bar = el('div', 'rank-bar');
    bar.style.width = top ? Math.round(row.votes / top * 100) + '%' : '0%';
    track.appendChild(bar);
    main.appendChild(track);

    line.appendChild(main);
    line.appendChild(el('span', 'rank-votes', String(row.votes)));
    box.appendChild(line);
  });
}


function renderClosedResults(data) {
  const box = document.querySelector('#closedResults');
  if (!box) return;
  box.innerHTML = '';
  const closed = data.polls.filter(function (poll) { return poll.closed; });
  if (!closed.length) { box.appendChild(el('p','notification-empty','Завершённых номинаций пока нет. Победители появятся здесь после финала.')); return; }
  closed.forEach(function (poll) {
    const total = poll.options.reduce(function (sum, option) { return sum + option.votes; }, 0);
    const high = total ? Math.max.apply(null, poll.options.map(function (option) { return option.votes; })) : 0;
    const winners = total ? poll.options.filter(function (option) { return option.votes === high; }) : [];
    const card = el('article','closed-result-card');
    const head = el('div','closed-result-head');
    head.appendChild(el('span','winner-kicker','ИТОГИ НОМИНАЦИИ'));
    head.appendChild(el('span','closed-result-total', total + ' голосов'));
    card.appendChild(head);
    card.appendChild(el('h3','',poll.title));
    if (!winners.length) card.appendChild(el('p','muted','Голосов не было.'));
    winners.forEach(function (winner) {
      const line = el('div','closed-winner');
      line.appendChild(el('span','closed-winner-crown','👑'));
      const info = el('div','closed-winner-info');
      info.appendChild(el('strong','',winner.name));
      info.appendChild(el('small','',winner.votes + ' · ' + (total ? Math.round(winner.votes/total*100) : 0) + '% голосов'));
      line.appendChild(info);
      if (winner.url) { const a=el('a','channel-link','Канал ↗'); a.href=winner.url; a.target='_blank'; a.rel='noopener noreferrer'; line.appendChild(a); }
      card.appendChild(line);
    });
    const reveal = el('button','btn btn-small reveal-result-btn','✨ Переиграть момент победы');
    reveal.type='button';
    reveal.addEventListener('click',function(){
      card.classList.remove('winner-reveal'); void card.offsetWidth; card.classList.add('winner-reveal');
      for (let i=0;i<24;i++){const bit=el('i','mini-confetti');bit.style.left=(Math.random()*100)+'%';bit.style.setProperty('--spin',(Math.random()*500-250)+'deg');card.appendChild(bit);setTimeout(function(){bit.remove();},1500);}
    });
    card.appendChild(reveal);
    box.appendChild(card);
  });
}

function render() {
  const data = collect();

  document.querySelector('#rVotes').textContent = data.totalVotes;
  document.querySelector('#rYoutubers').textContent = data.rows.length;
  document.querySelector('#rPolls').textContent = data.polls.length;

  renderPodium(data);
  renderHighlights(data);
  renderTable(data);
  renderClosedResults(data);
  firstRender = false;
}

// Если кто-то проголосовал на главной (в другой вкладке), рейтинг обновится сам
window.addEventListener('storage', function (event) {
  if (event.key === STORAGE_POLLS) render();
});

render();
