import {
  habits, bonusHabits, lifts, xpPerLevel, previousLevelCost, levelPrize, bundle, localDate, summarize
} from './progress.js?v=7';

const storageKey = 'goalmaxxing.journal.v1';
const previousLevelsKey = 'goalmaxxing.levelUpsAt20';
const byId = id => document.getElementById(id);
const dayFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
const pastFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

let today = localDate();
let progress = summarize([], today);
let undoEntry = null;
let midnightTimer;
let pastDay = null;
const picker = byId('past-day');

function selectDay(date) {
  pastDay = date;
  picker.value = date || '';
  renderHome();
}

byId('backlog').addEventListener('click', () => {
  refresh();
  selectDay(pastDay ? null : picker.max);
});
byId('return-today').addEventListener('click', () => selectDay(null));
picker.addEventListener('change', () => {
  if (picker.validity.valid && picker.value && picker.value < today) selectDay(picker.value);
  else picker.value = pastDay || '';
});
picker.addEventListener('blur', () => { picker.value = pastDay || ''; });

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS(svg.namespaceURI, 'use');
  svg.classList.add('icon');
  svg.setAttribute('aria-hidden', 'true');
  use.setAttribute('href', '#' + name);
  svg.append(use);
  return svg;
}

function formatDay(date) {
  const format = date.slice(0, 4) === today.slice(0, 4) ? dayFormat : pastFormat;
  return format.format(new Date(date + 'T12:00:00'));
}

function addRow(container, label, onChange) {
  const row = byId('check-item').content.firstElementChild.cloneNode(true);
  const input = row.querySelector('input');
  row.querySelector('.label').textContent = label;
  input.addEventListener('change', () => onChange(input));
  byId(container).append(row);
  return {
    input,
    value: row.querySelector('.value'),
    streak: row.querySelector('.streak')
  };
}

const habitRows = {};
for (const [key, label] of Object.entries(habits)) {
  habitRows[key] = addRow('habits', label, input => {
    const checked = input.checked;
    const date = pastDay || today;
    save(entries => {
      if (date > today) return;
      const matches = e => e.type === 'habit' && e.key === key && e.date === date;
      if (checked) {
        if (!entries.some(matches)) return { type: 'habit', key, date };
      } else {
        for (let i = entries.length - 1; i >= 0; i--) {
          if (matches(entries[i])) entries.splice(i, 1);
        }
      }
    });
  });
}

const liftRows = {};
for (const [key, lift] of Object.entries(lifts)) {
  liftRows[key] = addRow('lifts', lift.name, input => {
    const stage = progress.stages[key];
    if (!input.checked || stage >= lift.targets.length) return;
    save((entries, current) => {
      if (current.stages[key] === stage) return { type: 'lift', key, stage };
    });
  });
}

byId('school').addEventListener('submit', event => {
  event.preventDefault();
  const exam = byId('exam').value.trim();
  if (!exam) return;
  save(() => {
    if (byId('exam').value.trim() === exam) return { type: 'grade', exam };
  });
});

function renderHome() {
  byId('level').textContent = 'Level ' + progress.level;
  byId('xp').textContent = progress.xp + ' / ' + xpPerLevel + ' XP';
  byId('meter').value = progress.xp;
  const yesterday = new Date(today + 'T12:00:00');
  yesterday.setDate(yesterday.getDate() - 1);
  picker.max = localDate(yesterday);
  if (pastDay && pastDay >= today) pastDay = null;
  const date = pastDay || today;
  byId('day-picker').hidden = !pastDay;
  byId('backlog').setAttribute('aria-expanded', String(!!pastDay));
  byId('backlog').textContent = pastDay ? 'Done' : 'Backlog';
  byId('today').dateTime = date;
  byId('today').textContent = pastDay
    ? 'Editing ' + (date === picker.max ? 'yesterday' : formatDay(date)) + ' · Auto-saved'
    : 'Today · ' + formatDay(date);
  const daily = progress.days.find(day => day.date === date)?.events.find(e => e.type === 'daily');
  for (const [key, row] of Object.entries(habitRows)) {
    const streak = !pastDay && bonusHabits.includes(key) ? progress.streaks[key] : 0;
    row.input.checked = daily?.checked.includes(key) ?? false;
    row.streak.hidden = !streak;
    row.streak.querySelector('span').textContent = streak;
    row.streak.setAttribute('aria-label', streak + '-day streak');
    row.value.textContent = daily?.bonuses.some(b => b.key === key) ? '+4 XP' : '+1 XP';
  }
  for (const [key, row] of Object.entries(liftRows)) {
    const targets = lifts[key].targets;
    const stage = progress.stages[key];
    row.input.disabled = stage === targets.length;
    row.input.checked = row.input.disabled;
    row.value.textContent = targets[Math.min(stage, targets.length - 1)];
  }
}

function liftDescription(entry) {
  const lift = lifts[entry.key];
  return lift.name + ' · ' + lift.targets[entry.stage];
}

function describe(event) {
  switch (event.type) {
    case 'daily':
      return { icon: 'calendar', title: 'Daily check-in',
        detail: event.checked.map(key => habits[key]).join(' · ') };
    case 'level':
      return { icon: 'rise', title: 'Level ' + event.level + ' reached' };
    case 'grade':
      return { icon: 'cap', title: 'A logged', detail: event.exam };
    case 'lift':
      return { icon: 'barbell', title: lifts[event.key].name + ' goal complete',
        detail: lifts[event.key].targets[event.stage] };
  }
}

function confirmUndo(event) {
  undoEntry = event;
  byId('undo').returnValue = 'cancel';
  const description = event.type === 'grade' ? 'A · ' + event.exam : liftDescription(event);
  byId('undo-text').textContent = 'Remove “' + description + '” from the log' +
    (event.prize ? ' and take back its reward?' : '?');
  byId('undo').showModal();
}

byId('undo').addEventListener('close', () => {
  const target = undoEntry;
  undoEntry = null;
  if (byId('undo').returnValue !== 'remove') return;
  save((entries, current) => {
    const index = entries.findIndex(item => item.id === target.id);
    if (index < 0) return;
    if (target.type === 'lift' && current.stages[target.key] !== target.stage + 1) return;
    entries.splice(index, 1);
  });
});

function logEvent(event) {
  const item = element('li', 'event');
  const description = describe(event);
  const body = element('div', 'event-body');
  body.append(element('h4', '', description.title));
  if (description.detail) body.append(element('p', '', description.detail));
  item.append(icon(description.icon), body);
  if (event.type === 'daily') {
    item.append(element('strong', 'earned', '+' + event.xp + ' XP'));
    for (const bonus of event.bonuses) {
      const detail = habits[bonus.key] + ' · ' + bonus.count + '-day streak +3\u00a0XP';
      body.append(element('p', 'bonus', detail));
    }
  } else {
    let prize = event.prize === bundle ? 'Delta Reign bundle · 6\u00a0packs' : event.prize;
    if (!prize) prize = 'Included in the ' + lifts[event.key].name.toLowerCase() + ' PR bundle';
    body.append(element('p', 'reward', prize));
    if (event.type === 'grade' || (event.type === 'lift' && progress.stages[event.key] === event.stage + 1)) {
      const undo = element('button', 'undo-button', 'Undo');
      undo.setAttribute('aria-label', 'Undo ' + description.title + ' · ' + description.detail);
      undo.addEventListener('click', () => confirmUndo(event));
      item.append(undo);
    }
  }
  return item;
}

function renderStreaks() {
  const rows = byId('streak-rows');
  rows.textContent = '';
  for (const [key, label] of Object.entries(habits)) {
    const row = element('tr');
    const heading = element('th', '', label);
    heading.scope = 'row';
    row.append(heading);
    for (const count of [progress.streaks[key], progress.bestStreaks[key]]) {
      const cell = element('td', count ? '' : 'zero');
      cell.append(element('strong', '', count), count === 1 ? ' day' : ' days');
      row.append(cell);
    }
    rows.append(row);
  }
}

function renderLog() {
  const timeline = byId('timeline');
  const fragment = document.createDocumentFragment();
  if (!progress.days.length) {
    const empty = element('div', 'empty');
    empty.append(icon('book'), element('h3', '', 'Your log is empty'),
      element('p', '', 'Your check-ins, milestones and rewards will appear here.'));
    fragment.append(empty);
  }
  for (const day of progress.days) {
    const date = element('time', '', formatDay(day.date));
    date.dateTime = day.date;
    const heading = element('h3', 'date-heading');
    heading.append(icon('calendar'), date);
    const events = element('ol', 'events');
    events.append(...day.events.map(logEvent));
    fragment.append(heading, events);
  }
  timeline.textContent = '';
  timeline.append(fragment);
}

function showAward(title, detail, prize) {
  byId('award-title').textContent = title;
  byId('achievement').textContent = detail;
  byId('prize').textContent = prize || 'Bundle already earned for this lift today';
  byId('packs').hidden = prize !== bundle;
  byId('award').showModal();
}

function celebrate(entry, previousLevel) {
  if (entry.type === 'grade') {
    byId('school').reset();
    showAward('A logged', entry.exam, bundle);
  } else if (entry.type === 'lift') {
    const day = progress.days.find(group => group.date === entry.date);
    const event = day.events.find(item => item.id === entry.id);
    showAward('Goal complete', liftDescription(entry), event.prize);
  } else if (progress.level > previousLevel) {
    showAward('Level up!', 'Level ' + progress.level + ' reached', levelPrize(progress.level));
  }
}

function readJournal() {
  try {
    const data = localStorage.getItem(storageKey);
    const entries = data === null ? [] : JSON.parse(data);
    if (!Array.isArray(entries)) throw new Error('Invalid log');
    // Record the cutoff once, before any new check-ins, without rewriting the log.
    let previousLevelUps = localStorage.getItem(previousLevelsKey);
    if (previousLevelUps === null) {
      previousLevelUps = Math.floor(summarize(entries, today).total / previousLevelCost);
      localStorage.setItem(previousLevelsKey, String(previousLevelUps));
    }
    return { entries, previousLevelUps: Number(previousLevelUps) };
  } catch {
    storageError();
    return null;
  }
}

function display(summary) {
  progress = summary;
  byId('error').hidden = true;
  renderHome();
  renderActiveTab();
}

function storageError() {
  renderHome();
  const message = byId('error');
  message.textContent = 'Couldn’t access your log. Check browser storage and reload before logging again.';
  message.hidden = false;
}

function refresh() {
  if (today !== localDate()) pastDay = null;
  today = localDate();
  const journal = readJournal();
  if (journal) display(summarize(journal.entries, today, journal.previousLevelUps));
  clearTimeout(midnightTimer);
  const midnight = new Date();
  midnight.setHours(24, 0, 0, 0);
  midnightTimer = setTimeout(refresh, midnight.getTime() - Date.now() + 100);
}

// Serialize edits across tabs. Read the latest log under the lock before changing it.
function save(change) {
  function commit() {
    if (today !== localDate()) {
      refresh();
      return;
    }
    const journal = readJournal();
    if (!journal) return;
    const { entries, previousLevelUps } = journal;
    const before = summarize(entries, today, previousLevelUps);
    const added = change(entries, before);
    if (added) {
      added.id = crypto.getRandomValues(new Uint32Array(4)).join('-');
      added.date ??= today;
      entries.push(added);
    }
    const after = summarize(entries, today, previousLevelUps);
    try {
      localStorage.setItem(storageKey, JSON.stringify(entries));
    } catch {
      storageError();
      return;
    }
    display(after);
    if (added) celebrate(added, before.level);
  }
  if (navigator.locks) return navigator.locks.request(storageKey, commit);
  commit();
}

function renderActiveTab() {
  if (!byId('log-panel').hidden) renderLog();
  if (!byId('streaks-panel').hidden) renderStreaks();
}

function navigate() {
  if (pastDay) selectDay(null);
  const active = ['#log', '#streaks'].includes(location.hash) ? location.hash : '#home';
  for (const link of document.querySelectorAll('nav a')) {
    byId(link.hash.slice(1) + '-panel').hidden = link.hash !== active;
    if (link.hash === active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  renderActiveTab();
  window.scrollTo(0, 0);
}

byId('rules').addEventListener('click', () => byId('guide').showModal());
window.addEventListener('hashchange', navigate);
window.addEventListener('pageshow', refresh);
window.addEventListener('storage', event => {
  if (event.key === storageKey || event.key === null) refresh();
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refresh();
});
refresh();
navigate();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {
    byId('error').textContent = 'Offline access is unavailable. Reconnect and reload to try again.';
    byId('error').hidden = false;
  });
}
