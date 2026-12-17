export const habits = {
  stretch: 'Stretch',
  write: 'Write',
  read: 'Read',
  abstain: 'Abstain',
  forearms: 'Forearm training',
  calves: 'Calf training',
  bedtime: 'Bed before 11 PM'
};

export const lifts = {
  squat: { name: 'Squat', targets: ['225 lb × 10', '315 lb × 1'] },
  bench: { name: 'Bench', targets: ['Beat 205 lb', '215 lb × 1'] },
  deadlift: { name: 'Deadlift', targets: ['Beat 305 lb', '315 lb × 1'] }
};

export const xpPerLevel = 30;
export const previousLevelCost = 20;
export const bonusHabits = ['stretch', 'write'];
const emptyStreaks = Object.fromEntries(Object.keys(habits).map(key => [key, 0]));
export const bundle = 'Delta Reign Booster Bundle';
export const single = 'Pokémon single';

export function levelPrize(level) {
  return level % 5 === 0 ? bundle : single;
}

export function localDate(now = new Date()) {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return [now.getFullYear(), month, day].join('-');
}

// Compare calendar dates, including days when the clocks change.
function dayNumber(date) {
  return Date.parse(date + 'T00:00:00Z') / 86400000;
}

function dailyCheckIn(entries, streaks, bestStreaks) {
  const checked = [...new Set(entries.map(entry => entry.key))];
  const bonuses = [];
  for (const key of Object.keys(streaks)) {
    streaks[key] = checked.includes(key) ? streaks[key] + 1 : 0;
    bestStreaks[key] = Math.max(bestStreaks[key], streaks[key]);
    if (bonusHabits.includes(key) && streaks[key] && streaks[key] % 7 === 0) {
      bonuses.push({ key, count: streaks[key] });
    }
  }
  return { type: 'daily', checked, bonuses, xp: checked.length + bonuses.length * 3 };
}

// The log is the only source of truth. Corrections recompute XP and prizes together.
export function summarize(entries, today, previousLevelUps = 0) {
  const byDate = new Map();
  for (const entry of entries) {
    if (!byDate.has(entry.date)) byDate.set(entry.date, []);
    byDate.get(entry.date).push(entry);
  }

  const days = [];
  const stages = { squat: 0, bench: 0, deadlift: 0 };
  let streaks = { ...emptyStreaks };
  const activeStreaks = { ...emptyStreaks };
  const bestStreaks = { ...emptyStreaks };
  let checked = [];
  let previousDay;
  let total = 0;
  let xp = 0;
  let level = 1;
  const todayNumber = dayNumber(today);
  for (const date of [...byDate.keys()].sort()) {
    const records = byDate.get(date);
    const day = dayNumber(date);
    if (day !== previousDay + 1) streaks = { ...emptyStreaks };
    const habitsToday = records.filter(entry => entry.type === 'habit');
    const daily = dailyCheckIn(habitsToday, streaks, bestStreaks);
    if (date === today) checked = daily.checked;
    // Yesterday's streak stays active until today's check-in or the next midnight.
    if (day === todayNumber - 1 || day === todayNumber) {
      for (const key of daily.checked) activeStreaks[key] = streaks[key];
    }
    previousDay = day;

    const events = [];
    const rewardedLifts = new Set();
    const lastHabit = habitsToday[habitsToday.length - 1];
    for (const entry of records) {
      if (entry.type === 'lift') {
        stages[entry.key] = entry.stage + 1;
        // A bench or deadlift PR that also clears its new max earns one bundle.
        const shared = entry.key !== 'squat' && rewardedLifts.has(entry.key);
        events.push({ ...entry, prize: shared ? null : bundle });
        rewardedLifts.add(entry.key);
      } else if (entry.type === 'grade') {
        events.push({ ...entry, prize: bundle });
      } else if (entry === lastHabit) {
        events.push(daily);
        total += daily.xp;
        xp += daily.xp;
        // Replay already earned levels at their original price.
        const cost = level <= previousLevelUps ? previousLevelCost : xpPerLevel;
        if (xp >= cost) {
          xp -= cost;
          level++;
          events.push({ type: 'level', level, prize: levelPrize(level) });
        }
      }
    }
    days.push({ date, events: events.reverse() });
  }
  return { days: days.reverse(), stages, checked, streaks: activeStreaks, bestStreaks,
    total, level, xp };
}
