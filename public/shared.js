function isoDate(year, month, day) {
  const iso = [year.padStart(4, '0'), month.padStart(2, '0'), day.padStart(2, '0')].join('-');
  const date = new Date(iso + 'T12:00:00Z');
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === iso ? iso : null;
}

const russianMonths = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const calendarDate = /(?<!\d)(?:(\d{4})-(\d{1,2})-(\d{1,2})|(\d{1,2})[./](\d{1,2})[./](\d{4})|(\d{1,2})[\p{Zs}\t]+(января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)(?:[\p{Zs}\t]+(\d{4}))?)(?![\p{L}\d])/giu;

function scheduleDate(match, seasonStartYear) {
  if (match[1]) return isoDate(match[1], match[2], match[3]);
  if (match[6]) return isoDate(match[6], match[5], match[4]);
  const month = russianMonths.indexOf(match[8].toLowerCase()) + 1;
  const year = match[9] ?? (seasonStartYear ? String(seasonStartYear + (month <= 2 ? 1 : 0)) : '');
  return year ? isoDate(year, String(month), match[7]) : null;
}

export function eventPeriods(value, seasonStartYear) {
  return String(value ?? '').split(/[\r\n;]+/u).flatMap((line) => {
    const matches = [...line.matchAll(calendarDate)];
    const dates = matches.map((match) => scheduleDate(match, seasonStartYear));
    if (dates.length === 2 && dates.every(Boolean)) {
      const between = line.slice(matches[0].index + matches[0][0].length, matches[1].index);
      if (/^\s*(?:г\.?\s*)?(?:[–—-]|по|до)\s*$/iu.test(between)) {
        const [start, end] = [...dates].sort();
        return [{ start, end, label: line.trim() }];
      }
    }
    return dates.flatMap((date, index) => date ? [{
      start: date,
      end: date,
      label: matches.length === 1 ? line.trim() : matches[index][0],
    }] : []);
  });
}

function nextEventDate(periods, today) {
  let next = null;
  for (const { start, end } of periods ?? []) {
    if (end < today) continue;
    if (start <= today) return today;
    if (next === null || start < next) next = start;
  }
  return next;
}

export function orderEventsByDate(items, today) {
  return items
    .map((item) => ({ item, date: nextEventDate(item.periods, today) }))
    .sort((a, b) => {
      if (a.date === b.date) return 0;
      if (a.date === null) return 1;
      if (b.date === null) return -1;
      return a.date < b.date ? -1 : 1;
    })
    .map(({ item }) => item);
}

export function safeLink(value) {
  if (typeof value !== 'string' || !value) return '';
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}
