import { safeLink } from '../public/shared.js';

const fields = {
  id: 'id',
  название: 'title',
  событие: 'title',
  категория: 'category',
  описание: 'description',
  дата: 'date',
  даты: 'date',
  время: 'time',
  место: 'venue',
  возраст: 'age',
  цена: 'price',
  'цена со скидкой': 'price',
  'цена без скидки': 'oldPrice',
  изображение: 'image',
  ссылка: 'url',
  'ссылка размеченная': 'url',
  статус: 'status',
};

function csvRows(csv, separator) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  csv = csv.replace(/^\uFEFF/, '');
  for (let index = 0; index < csv.length; index++) {
    const char = csv[index];
    if (quoted) {
      if (char === '"' && csv[index + 1] === '"') {
        field += '"';
        index++;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"' && !field) {
      quoted = true;
    } else if (char === separator) {
      row.push(field);
      field = '';
    } else if (char === '\r' || char === '\n') {
      if (char === '\r' && csv[index + 1] === '\n') index++;
      rows.push([...row, field]);
      if (rows.length >= 1501) return rows;
      row = [];
      field = '';
    } else {
      field += char;
    }
  }
  if (quoted) throw new Error('Unclosed CSV field');
  if (field || row.length) rows.push([...row, field]);
  return rows;
}

function readCsv(csv, hasHeader) {
  for (const separator of [',', ';', '\t']) {
    const [head = [], ...rows] = csvRows(csv, separator);
    const header = head.map((name) => name.trim().toLocaleLowerCase('ru'));
    if (hasHeader(header)) return { header, rows };
  }
  throw new Error('Missing CSV headers');
}

export function readEventSheet(csv) {
  const { header, rows } = readCsv(csv, (header) => header.some((name) => fields[name] === 'title'));
  const columns = header.map((name) => fields[name]);
  return rows.map((row) => {
    const record = {};
    for (const [index, column] of columns.entries()) {
      if (column) record[column] = row[index] ?? '';
    }
    return record;
  }).filter((record) => record.title?.trim());
}

function gridLink(cell) {
  const links = [cell?.hyperlink, cell?.effectiveFormat?.textFormat?.link?.uri,
    ...(cell?.textFormatRuns ?? []).map((run) => run.format?.link?.uri)];
  const destinations = new Set(links.map(safeLink).filter(Boolean));
  return destinations.size === 1 ? [...destinations][0] : '';
}

export function readEventGrid([first, ...rows]) {
  const columns = (first?.values ?? []).map((cell) => fields[cell.formattedValue?.trim().toLocaleLowerCase('ru')]);
  if (!columns.includes('title')) throw new Error('Missing event columns');
  return rows.flatMap(({ values = [] }) => {
    const event = {};
    let titleLink = '';
    for (const [index, column] of columns.entries()) {
      const cell = values[index];
      if (!column || !cell) continue;
      const value = cell.formattedValue ?? '';
      if (column === 'title') titleLink = gridLink(cell);
      if (column === 'url' || column === 'image') {
        event[column] = safeLink(value) || gridLink(cell) || event[column] || '';
      } else if (column === 'date' && cell.effectiveFormat?.numberFormat?.type === 'DATE' &&
          Number.isFinite(cell.effectiveValue?.numberValue)) {
        const date = new Date(Date.UTC(1899, 11, 30) + cell.effectiveValue.numberValue * 86400000);
        event.date = Number.isFinite(date.valueOf()) ? date.toISOString().slice(0, 10) : value;
      } else {
        event[column] = value;
      }
    }
    if (!event.title?.trim()) return [];
    event.url ||= titleLink;
    return [event];
  });
}

export function readSettingsSheet(csv) {
  const { header, rows } = readCsv(csv, (header) => header.includes('ключ') && header.includes('значение'));
  const key = header.indexOf('ключ');
  const value = header.indexOf('значение');
  return Object.fromEntries(rows.filter((row) => row[key]?.trim()).map((row) => [row[key].trim(), row[value] ?? '']));
}

export function googleCsvUrl(value) {
  const address = safeLink(value);
  if (!address) return '';
  const url = new URL(address);
  if (url.hostname !== 'docs.google.com') return '';
  const published = url.pathname.match(/^\/spreadsheets\/d\/e\/([\w-]+)\/pub(?:html)?\/?$/);
  const shared = url.pathname.match(/^\/spreadsheets\/d\/([\w-]+)(?:\/(?:edit|view|export))?\/?$/);
  const gid = url.searchParams.get('gid') || new URLSearchParams(url.hash.slice(1)).get('gid');
  if (gid && !/^\d+$/.test(gid)) return '';
  if (published) {
    const source = new URL('https://docs.google.com/spreadsheets/d/e/' + published[1] + '/pub?output=csv');
    if (gid) source.searchParams.set('gid', gid);
    return source.href;
  }
  if (!shared) return '';
  const source = new URL('https://docs.google.com/spreadsheets/d/' + shared[1] + '/gviz/tq?tqx=out:csv&headers=1');
  if (gid) source.searchParams.set('gid', gid);
  return source.href;
}

export function googleSheetHtmlUrl(csvAddress) {
  const csv = new URL(csvAddress);
  const match = csv.pathname.match(/^\/spreadsheets\/d\/([\w-]+)\/gviz\/tq$/);
  if (!match) return '';
  const html = new URL('https://docs.google.com/spreadsheets/d/' + match[1] + '/htmlview/sheet?headers=false');
  const gid = csv.searchParams.get('gid');
  if (gid) html.searchParams.set('gid', gid);
  return html.href;
}

function decodeHtml(text) {
  const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  return text.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (whole, code) => {
    if (code[0] !== '#') return entities[code.toLowerCase()] ?? whole;
    const hex = code[1].toLowerCase() === 'x';
    const value = Number.parseInt(code.slice(hex ? 2 : 1), hex ? 16 : 10);
    return value <= 0x10ffff ? String.fromCodePoint(value) : whole;
  });
}

function cellText(html) {
  return decodeHtml(html.replace(/<br\b[^>]*>/gi, ' ').replace(/<[^>]*>/g, ''));
}

function sheetLink(html) {
  const match = html.match(/<a\b[^>]*\shref=(?:"([^"]*)"|'([^']*)')/i);
  if (!match) return '';
  const link = safeLink(decodeHtml(match[1] ?? match[2]));
  if (!link) return '';
  const url = new URL(link);
  return url.hostname === 'www.google.com' && url.pathname === '/url'
    ? safeLink(url.searchParams.get('q') || url.searchParams.get('url'))
    : link;
}

const normalizeCell = (text) => text.replace(/\s+/gu, ' ').trim();

export function mergeEventLinks(rows, html) {
  const grid = html.match(/<table\b[^>]*class=["'][^"']*\bwaffle\b[^"']*["'][^>]*>([\s\S]*?)<\/table\s*>/i)?.[1];
  if (!grid) return rows;
  const [header = [], ...cells] = Array.from(grid.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr\s*>/gi), (row) =>
    Array.from(row[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td\s*>/gi), (cell) => cell[1])).filter((row) => row.length);
  const columns = header.map((cell) => fields[normalizeCell(cellText(cell)).toLocaleLowerCase('ru')]);
  const titleIndex = columns.indexOf('title');
  const dateIndex = columns.indexOf('date');
  const linkIndex = columns.indexOf('url');
  if (titleIndex < 0) return rows;
  const keyFor = (title, date) => normalizeCell(title) + '\n' + normalizeCell(date);
  const byEvent = new Map();
  for (const row of cells) {
    const title = row[titleIndex] ?? '';
    const date = row[dateIndex] ?? '';
    const key = keyFor(cellText(title), cellText(date));
    if (byEvent.has(key)) {
      byEvent.set(key, '');
    } else {
      byEvent.set(key, sheetLink(row[linkIndex] ?? '') || sheetLink(title));
    }
  }
  return rows.map((row) => {
    if (safeLink(row.url)) return row;
    const url = byEvent.get(keyFor(row.title, row.date ?? ''));
    return url ? { ...row, url } : row;
  });
}
