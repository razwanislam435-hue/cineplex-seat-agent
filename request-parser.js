const fs = require('fs');

const text = fs.readFileSync('request.txt', 'utf8');

const lines = text
  .split(/\r?\n/)
  .map(s => s.replace(/^[\-\*\u2022]\s*/, '').trim())
  .filter(Boolean)
  .filter(s => !/^write your cineplex request/i.test(s))
  .filter(s => !/^example:?$/i.test(s));

const monthNames = '(January|February|March|April|May|June|July|August|September|October|November|December)';
const dateRe = new RegExp(
  '\\\\b\\\\d{1,2}(?:st|nd|rd|th)?[ ,/-]+' + monthNames + '[ ,/-]+\\\\d{4}\\\\b',
  'i'
);

function splitChoices(value) {
  return value
    .replace(/^(cinema|center|centre|branch|movie|film|date|show|showtime|time|format|seats?|seat preference)\s*:\s*/i, '')
    .split(/\s+or\s+|,|\s*\|\s*/i)
    .map(s => s.trim())
    .filter(Boolean);
}

function clean(value) {
  return value
    .replace(/\s+/g, ' ')
    .replace(/[.;]+$/, '')
    .trim();
}

function findLineByLabel(pattern) {
  return lines.find(line => pattern.test(line));
}

function parseDate(value) {
  const m = value.match(dateRe);
  if (!m) return null;

  const normalized = value
    .replace(/(\d{1,2})(st|nd|rd|th)/i, '$1')
    .replace(/,/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const d = new Date(normalized);

  if (Number.isNaN(d.getTime())) return null;

  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0')
  ].join('-');
}

function parseTimes(value) {
  if (!value || /\bany\b/i.test(value)) return [];

  const matches = value.match(/\b\d{1,2}(?::\d{2})?\s*(?:AM|PM)\b/gi) || [];

  return matches.map(raw => {
    const m = raw.match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/i);
    let h = Number(m[1]);
    const min = Number(m[2] || 0);
    const ap = m[3].toUpperCase();

    if (ap === 'PM' && h !== 12) h += 12;
    if (ap === 'AM' && h === 12) h = 0;

    return String(h).padStart(2, '0') + ':' + String(min).padStart(2, '0');
  });
}

function parseRows(value) {
  const matches = value.match(/\b[A-Z]\b/gi) || [];
  return [...new Set(matches.map(x => x.toUpperCase()))];
}

function parseExactGroups(value, count) {
  const groups = [];
  const re = /\b([A-Z])(\d{1,3})(?:\s*(?:\+|&|and)\s*([A-Z])?(\d{1,3}))(?:\s*(?:\+|&|and)\s*([A-Z])?(\d{1,3}))?\b/gi;

  for (const match of value.matchAll(re)) {
    const first = match[1].toUpperCase() + match[2];
    const secondRow = (match[3] || match[1]).toUpperCase();
    const second = secondRow + match[4];

    const group = [first, second];

    if (match[5] && match[6]) {
      group.push((match[5] || match[1]).toUpperCase() + match[6]);
    }

    if (group.length === count) groups.push(group);
  }

  return groups;
}

function parseRanges(value) {
  const ranges = [];
  const re = /\b([A-Z])(\d{1,3})\s*(?:-|to)\s*(?:([A-Z])\s*)?(\d{1,3})\b/gi;

  for (const match of value.matchAll(re)) {
    const row = match[1].toUpperCase();
    const row2 = (match[3] || row).toUpperCase();

    if (row !== row2) continue;

    ranges.push({
      row,
      from: Number(match[2]),
      to: Number(match[4])
    });
  }

  return ranges;
}

let centers = [];
let movies = [];
let dates = [];
let showtimes = [];
let formats = [];

const centerLine = findLineByLabel(/^(cinema|center|centre|branch)\s*:/i);
const movieLine = findLineByLabel(/^(movie|film)\s*:/i);
const dateLine = findLineByLabel(/^(date|day)\s*:/i);
const showLine = findLineByLabel(/^(show|showtime|time)\s*:/i);
const formatLine = findLineByLabel(/^format\s*:/i);

if (centerLine) {
  centers = splitChoices(centerLine).map(clean);
}

if (movieLine) {
  movies = splitChoices(movieLine).map(clean);
}

if (dateLine) {
  const d = parseDate(dateLine);
  if (d) dates = [d];
}

if (showLine) {
  showtimes = parseTimes(showLine);
}

if (formatLine) {
  formats = splitChoices(formatLine).map(clean);
}

if (!centerLine && lines.length) centers = splitChoices(lines[0]).map(clean);
if (!movieLine && lines.length > 1) movies = splitChoices(lines[1]).map(clean);

if (!dateLine) {
  const dLine = lines.find(line => dateRe.test(line));
  const d = dLine ? parseDate(dLine) : null;
  if (d) dates = [d];
}

if (!showLine) {
  const tLine = lines.find(line =>
    /\b\d{1,2}(?::\d{2})?\s*(?:AM|PM)\b/i.test(line) ||
    /\b(any|any time)\b/i.test(line)
  );
  if (tLine) showtimes = parseTimes(tLine);
}

if (!formatLine) {
  const fLine = lines.find(line => /\b(?:2D|3D)\b/i.test(line));
  if (fLine) {
    formats = [...fLine.matchAll(/\b(?:2D|3D)\b/gi)]
      .map(m => m[0].toUpperCase());
  }
}

const seatText = lines.find(line =>
  /\bseat(s)?\b/i.test(line)
) || lines.filter(Boolean).slice(4).join(' ');

const countMatch = seatText.match(/\b(\d+)\s+seats?\b/i);
const count = Number(countMatch?.[1] || 2);

const exactGroups = parseExactGroups(seatText, count);
const ranges = parseRanges(seatText);

let preferredRows = parseRows(
  seatText.match(/\brows?\s+[A-Z](?:\s*(?:,|or|and)\s*[A-Z])*/i)?.[0] || ''
);

if (!preferredRows.length) {
  preferredRows = parseRows(
    seatText.match(/\b[A-Z]\s+row\b(?:\s*(?:,|or|and)\s*[A-Z]\s+row\b)*/i)?.[0] || ''
  );
}

const lowerSeatText = seatText.toLowerCase();

const mentionsMiddle =
  lowerSeatText.includes('middle row') ||
  lowerSeatText.includes('middle rows') ||
  lowerSeatText.includes('middle seating') ||
  lowerSeatText.includes('middle block');

const avoidExtreme =
  lowerSeatText.includes('avoid extreme') ||
  lowerSeatText.includes('avoid side') ||
  lowerSeatText.includes('avoid end');

const anyAdjacent =
  /\bany\s+\d+\s+adjacent\b/i.test(seatText) ||
  /\bany adjacent\b/i.test(seatText);

const position =
  preferredRows.length && anyAdjacent
    ? 'preferred_rows_adjacent'
    : mentionsMiddle
      ? 'middle_block_edge'
      : anyAdjacent
        ? 'any_adjacent'
        : 'middle_block_edge';

const config = {
  enabled: true,
  centers,
  movies,
  dates,
  showtimes,
  formats,
  seatRules: {
    count,
    exactGroups,
    ranges,
    preferredRows,
    position,
    excludeExtremeSideBlocks: avoidExtreme || mentionsMiddle,
    allowAnyAdjacent: anyAdjacent
  },
  notifications: {
    showReleased: true,
    seatMatch: true
  }
};

fs.writeFileSync(
  'generated-config.json',
  JSON.stringify(config, null, 2)
);

console.log(JSON.stringify(config, null, 2));
