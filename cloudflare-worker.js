const API = "https://api.kichole.com";
const REPO = "razwanislam435-hue/cineplex-seat-agent";
const REQUEST_URL = `https://raw.githubusercontent.com/${REPO}/main/request.txt`;
const STATE_KEY = "cineplex-monitor-state-v1";

const MONTHS = {
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
  july: 7, august: 8, september: 9, october: 10, november: 11, december: 12
};

function clean(s) {
  return String(s ?? "").replace(/\s+/g, " ").replace(/[.;]+$/, "").trim();
}

function splitChoices(value) {
  return clean(value)
    .replace(/^(cinema|center|centre|branch|movie|film|date|day|show|showtime|time|format|seats?|seat preference)\s*:\s*/i, "")
    .split(/\s+or\s+|\||,/i)
    .map(clean)
    .filter(Boolean);
}

function findLine(lines, re) {
  return lines.find((line) => re.test(line));
}

function parseDate(value) {
  const m = String(value).match(/\b(\d{1,2})(?:st|nd|rd|th)?[ ,/-]+(January|February|March|April|May|June|July|August|September|October|November|December)[ ,/-]+(\d{4})\b/i);
  if (!m) return null;
  const d = String(m[1]).padStart(2, "0");
  const month = String(MONTHS[m[2].toLowerCase()]).padStart(2, "0");
  return `${m[3]}-${month}-${d}`;
}

function parseTimes(value) {
  if (!value || /\bany\b/i.test(value)) return [];
  return (String(value).match(/\b\d{1,2}(?::\d{2})?\s*(?:AM|PM)\b/gi) || []).map((raw) => {
    const m = raw.match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/i);
    let h = Number(m[1]);
    const min = Number(m[2] || 0);
    const ap = m[3].toUpperCase();
    if (ap === "PM" && h !== 12) h += 12;
    if (ap === "AM" && h === 12) h = 0;
    return String(h).padStart(2, "0") + ":" + String(min).padStart(2, "0");
  });
}

function parseExactGroups(value, count) {
  const groups = [];
  const re = /\b([A-Z])(\d{1,3})(?:\s*(?:\+|&|and)\s*([A-Z])?(\d{1,3}))(?:\s*(?:\+|&|and)\s*([A-Z])?(\d{1,3}))?\b/gi;
  for (const m of String(value).matchAll(re)) {
    const row1 = m[1].toUpperCase();
    const group = [row1 + m[2], (m[3] || row1).toUpperCase() + m[4]];
    if (m[5] && m[6]) group.push((m[5] || row1).toUpperCase() + m[6]);
    if (group.length === count) groups.push(group);
  }
  return groups;
}

function parseRanges(value) {
  const ranges = [];
  const re = /\b([A-Z])(\d{1,3})\s*(?:-|to)\s*(?:([A-Z])\s*)?(\d{1,3})\b/gi;
  for (const m of String(value).matchAll(re)) {
    const row1 = m[1].toUpperCase();
    const row2 = (m[3] || row1).toUpperCase();
    if (row1 === row2) {
      ranges.push({ row: row1, from: Number(m[2]), to: Number(m[4]) });
    }
  }
  return ranges;
}

function parseRows(value) {
  return [...new Set((String(value).match(/\b[A-Z]\b/gi) || []).map((x) => x.toUpperCase()))];
}

function parseRequest(text) {
  const lines = String(text)
    .split(/\r?\n/)
    .map((s) => s.replace(/^[\-*•]\s*/, "").trim())
    .filter(Boolean);

  const centerLine = findLine(lines, /^(cinema|center|centre|branch)\s*:/i);
  const movieLine = findLine(lines, /^(movie|film)\s*:/i);
  const dateLine = findLine(lines, /^(date|day)\s*:/i);
  const showLine = findLine(lines, /^(show|showtime|time)\s*:/i);
  const formatLine = findLine(lines, /^format\s*:/i);
  const seatLine = findLine(lines, /^seats?\s*:/i) || lines.find((x) => /\bseats?\b/i.test(x));

  let centers = centerLine ? splitChoices(centerLine) : [];
  let movies = movieLine ? splitChoices(movieLine) : [];
  let dates = dateLine ? [parseDate(dateLine)].filter(Boolean) : [];
  let showtimes = showLine ? parseTimes(showLine) : [];
  let formats = formatLine ? splitChoices(formatLine).filter((x) => /^(2D|3D)$/i.test(x)).map((x) => x.toUpperCase()) : [];

  if (!centers && lines[0]) centers = splitChoices(lines[0]);
  if (!movies && lines[1]) movies = splitChoices(lines[1]);

  if (!dates.length) {
    const line = lines.find((x) => /\b\d{1,2}(?:st|nd|rd|th)?[ ,/-]+(?:January|February|March|April|May|June|July|August|September|October|November|December)[ ,/-]+\d{4}\b/i.test(x));
    const d = line ? parseDate(line) : null;
    if (d) dates = [d];
  }

  if (!showtimes.length) {
    const line = lines.find((x) => /\b\d{1,2}(?::\d{2})?\s*(?:AM|PM)\b/i.test(x) || /\bany(?: time)?\b/i.test(x));
    if (line) showtimes = parseTimes(line);
  }

  if (!formats.length) {
    const line = lines.find((x) => /\b(?:2D|3D)\b/i.test(x));
    if (line) formats = [...line.matchAll(/\b(?:2D|3D)\b/gi)].map((m) => m[0].toUpperCase());
  }

  const seatText = seatLine || lines.slice(4).join(" ");
  const count = Number(seatText.match(/\b(\d+)\s+seats?\b/i)?.[1] || 2);
  const exactGroups = parseExactGroups(seatText, count);
  const ranges = parseRanges(seatText);

  const rowPhrase = seatText.match(/\brows?\s+[A-Z](?:\s*(?:,|or|and)\s*[A-Z])*/i)?.[0]
    || seatText.match(/\b[A-Z]\s+row\b(?:\s*(?:,|or|and)\s*[A-Z]\s+row\b)*/i)?.[0]
    || "";
  const preferredRows = parseRows(rowPhrase);

  const lower = seatText.toLowerCase();
  const anyAdjacent = /\bany\s+\d+\s+adjacent\b/i.test(seatText) || /\bany adjacent\b/i.test(seatText);
  const middleRequested = /middle row|middle rows|middle seating|middle block/i.test(lower);
  const avoidExtreme = /avoid extreme|avoid side|avoid end/i.test(lower);

  let position = "middle_block_edge";
  if (preferredRows.length && anyAdjacent) position = "preferred_rows_adjacent";
  else if (anyAdjacent) position = "any_adjacent";
  else if (!middleRequested && !preferredRows.length && !exactGroups.length && !ranges.length) position = "middle_block_edge";

  return {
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
      excludeExtremeSideBlocks: avoidExtreme || middleRequested,
      allowAnyAdjacent: anyAdjacent
    },
    notifications: { showReleased: true, seatMatch: true }
  };
}

function norm(v) {
  return String(v ?? "").trim().toLowerCase();
}

function unrestricted(list) {
  return !Array.isArray(list) || list.length === 0;
}

function matches(value, preferences) {
  if (unrestricted(preferences)) return true;
  const actual = norm(value);
  return preferences.some((p) => {
    const t = norm(p);
    return actual === t || (t.length >= 3 && actual.includes(t));
  });
}

function priorityIndex(value, preferences) {
  if (unrestricted(preferences)) return 0;
  const actual = norm(value);
  const i = preferences.findIndex((p) => {
    const t = norm(p);
    return actual === t || (t.length >= 3 && actual.includes(t));
  });
  return i < 0 ? 9999 : i;
}

function parseMinutes(value) {
  const m = String(value ?? "0:0").split(":").map(Number);
  return (m[0] || 0) * 60 + (m[1] || 0);
}

function getSeatRow(seat) {
  return String(seat.row ?? seat.rowName ?? seat.rowLabel ?? "");
}

function getSeatLabel(seat) {
  return String(seat.label ?? seat.code ?? seat.name ?? "").trim();
}

function getSeatColumn(seat) {
  const direct = Number(seat.column ?? seat.col ?? seat.seatNumber ?? "");
  if (Number.isFinite(direct) && direct > 0) return direct;
  const m = getSeatLabel(seat).match(/(\d+)$/);
  return m ? Number(m[1]) : null;
}

function normalizeSeats(raw) {
  return (Array.isArray(raw) ? raw : []).map((s) => ({
    ...s,
    row: getSeatRow(s),
    label: getSeatLabel(s),
    column: getSeatColumn(s),
    status: norm(s.status)
  })).filter((s) => s.row && s.label && Number.isFinite(s.column));
}

function uniqueSortedRows(seats) {
  return [...new Set(seats.map((s) => s.row))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

function contiguousGroups(rowSeats, count) {
  const sorted = [...rowSeats].sort((a, b) => a.column - b.column);
  const result = [];
  for (let i = 0; i <= sorted.length - count; i++) {
    const group = sorted.slice(i, i + count);
    if (group.every((s, idx) => idx === 0 || s.column === group[idx - 1].column + 1)) result.push(group);
  }
  return result;
}

function splitBlocks(rowSeats) {
  const sorted = [...rowSeats].sort((a, b) => a.column - b.column);
  const blocks = [];
  for (const seat of sorted) {
    const last = blocks[blocks.length - 1];
    if (!last || seat.column > last[last.length - 1].column + 1) blocks.push([seat]);
    else last.push(seat);
  }
  return blocks;
}

function median(nums) {
  const a = [...nums].sort((x, y) => x - y);
  if (!a.length) return 0;
  const mid = Math.floor(a.length / 2);
  return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
}

function middleRows(seats) {
  const rows = uniqueSortedRows(seats);
  if (!rows.length) return [];
  const center = (rows.length - 1) / 2;
  return rows
    .map((row, i) => ({ row, d: Math.abs(i - center) }))
    .sort((a, b) => a.d - b.d || a.row.localeCompare(b.row, undefined, { numeric: true }))
    .slice(0, Math.min(4, rows.length))
    .map((x) => x.row);
}

function groupIsAvailable(available, labels) {
  const set = new Set(available.map((s) => s.label));
  return labels.every((x) => set.has(x));
}

function chooseFromRow(seats, row, count, excludeExtreme) {
  const rowSeats = seats.filter((s) => s.row === row).sort((a, b) => a.column - b.column);
  if (rowSeats.length < count) return [];
  const blocks = splitBlocks(rowSeats);
  const rowMid = median(rowSeats.map((s) => s.column));

  const centralBlocks = blocks
    .filter((b) => b.length >= count)
    .sort((a, b) => Math.abs(median(a.map((s) => s.column)) - rowMid) - Math.abs(median(b.map((s) => s.column)) - rowMid));

  if (centralBlocks.length) {
    const block = centralBlocks[0];
    const pairs = [];
    if (!excludeExtreme || block.length >= count + 2) {
      pairs.push(block.slice(0, count).map((s) => s.label));
      const right = block.slice(-count).map((s) => s.label);
      if (right.join("+") !== pairs[0].join("+")) pairs.push(right);
    } else if (block.length === count) {
      pairs.push(block.map((s) => s.label));
    }
    if (pairs.length) return pairs;
  }

  const safeRow = excludeExtreme && rowSeats.length >= count + 4 ? rowSeats.slice(2, -2) : rowSeats;
  const options = contiguousGroups(safeRow, count);
  if (!options.length) return [];
  const left = options[Math.floor((options.length - 1) * 0.25)].map((s) => s.label);
  const right = options[Math.ceil((options.length - 1) * 0.75)].map((s) => s.label);
  return left.join("+") === right.join("+") ? [left] : [left, right];
}

function chooseSeats(rawSeats, rules) {
  const all = normalizeSeats(rawSeats);
  const available = all.filter((s) => s.status === "available");
  const count = Number(rules.count || 2);

  for (const group of rules.exactGroups || []) {
    if (group?.length === count && groupIsAvailable(available, group)) {
      return { type: "exact", seats: group };
    }
  }

  for (const range of rules.ranges || []) {
    const rows = range.row ? [String(range.row)] : uniqueSortedRows(available);
    for (const row of rows) {
      const inRange = available.filter((s) => {
        if (s.row !== row) return false;
        const n = Number(s.label.match(/(\d+)$/)?.[1] || NaN);
        return Number.isFinite(n) && n >= Math.min(range.from, range.to) && n <= Math.max(range.from, range.to);
      });
      for (const labels of chooseFromRow(inRange, row, count, rules.excludeExtremeSideBlocks !== false)) {
        if (groupIsAvailable(available, labels)) return { type: "range-position", seats: labels };
      }
    }
  }

  if (rules.position === "preferred_rows_adjacent" && rules.preferredRows?.length) {
    for (const row of rules.preferredRows) {
      const pairs = contiguousGroups(available.filter((s) => s.row === row), count);
      if (pairs.length) {
        const mid = (pairs.length - 1) / 2;
        const index = Math.round(mid);
        return { type: "preferred-row-adjacent", seats: pairs[index].map((s) => s.label) };
      }
    }
  }

  const rows = rules.preferredRows?.length ? rules.preferredRows : middleRows(all);

  if (rules.position === "middle_block_edge") {
    for (const row of rows) {
      const pairs = chooseFromRow(all, row, count, rules.excludeExtremeSideBlocks !== false);
      for (const labels of pairs) {
        if (groupIsAvailable(available, labels)) return { type: "middle-block-edge", seats: labels };
      }
    }
  }

  if (rules.allowAnyAdjacent === true) {
    for (const row of rows.length ? rows : uniqueSortedRows(available)) {
      const pairs = contiguousGroups(available.filter((s) => s.row === row), count);
      if (pairs.length) return { type: "adjacent-fallback", seats: pairs[0].map((s) => s.label) };
    }
  }

  return null;
}

async function json(url) {
  const res = await fetch(url, { headers: { "accept": "application/json" } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

function unwrap(value, keys) {
  if (Array.isArray(value)) return value;
  for (const k of keys) if (Array.isArray(value?.[k])) return value[k];
  return [];
}

async function sha256(text) {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function notify(env, title, message, clickUrl) {
  if (!env.NTFY_TOPIC) throw new Error("Missing NTFY_TOPIC Worker secret.");
  const res = await fetch(`https://ntfy.sh/${encodeURIComponent(env.NTFY_TOPIC)}`, {
    method: "POST",
    headers: {
      Title: title,
      Priority: "urgent",
      Tags: "cinema,ticket",
      "Click": clickUrl,
      "Markdown": "yes",
      "Content-Type": "text/plain; charset=utf-8"
    },
    body: message
  });
  if (!res.ok) throw new Error(`ntfy HTTP ${res.status}: ${await res.text()}`);
}

async function loadState(env, hash) {
  const raw = await env.STATE_KV.get(STATE_KEY);
  if (!raw) return { configHash: hash, released: {}, seatMatches: {} };
  try {
    const state = JSON.parse(raw);
    return state.configHash === hash ? state : { configHash: hash, released: {}, seatMatches: {} };
  } catch {
    return { configHash: hash, released: {}, seatMatches: {} };
  }
}

async function saveState(env, state) {
  await env.STATE_KV.put(STATE_KEY, JSON.stringify(state));
}

async function monitor(env) {
  console.log("Monitor execution started:", new Date().toISOString());
  const requestText = await (await fetch(REQUEST_URL, { cache: "no-store" })).text();
  const config = parseRequest(requestText);
  if (config.enabled !== true) return { ok: true, message: "disabled" };

  const hash = await sha256(JSON.stringify(config));
  const state = await loadState(env, hash);

  const [venuesRaw, moviesRaw, showsRaw] = await Promise.all([
    json(API + "/catalog/api/venues"),
    json(API + "/catalog/api/movies"),
    json(API + "/inventory/api/shows")
  ]);

  const venues = unwrap(venuesRaw, ["data", "venues"]);
  const movies = unwrap(moviesRaw, ["data", "movies"]);
  const shows = unwrap(showsRaw, ["data", "shows"]);

  const selectedVenues = venues.filter((v) => matches(v?.name?.en || v?.name?.bn || v?.name, config.centers));
  const selectedMovies = movies.filter((m) => matches(m?.title?.en || m?.title?.bn || m?.title, config.movies));

  const venueIds = new Set(selectedVenues.map((v) => v.id));
  const movieIds = new Set(selectedMovies.map((m) => m.id));

  const targets = shows
    .filter((show) => {
      const timeAllowed = unrestricted(config.showtimes) || config.showtimes.some((t) => parseMinutes(t) === parseMinutes(show.time));
      return venueIds.has(show.venueId)
        && movieIds.has(show.movieId)
        && matches(show.date, config.dates)
        && timeAllowed
        && matches(show.format, config.formats)
        && norm(show.status) === "selling";
    })
    .sort((a, b) => {
      const va = venues.find((v) => v.id === a.venueId);
      const vb = venues.find((v) => v.id === b.venueId);
      const ma = movies.find((m) => m.id === a.movieId);
      const mb = movies.find((m) => m.id === b.movieId);
      return (
        priorityIndex(va?.name?.en || va?.name?.bn || "", config.centers) - priorityIndex(vb?.name?.en || vb?.name?.bn || "", config.centers)
        || priorityIndex(ma?.title?.en || ma?.title?.bn || "", config.movies) - priorityIndex(mb?.title?.en || mb?.title?.bn || "", config.movies)
        || priorityIndex(a.time, config.showtimes) - priorityIndex(b.time, config.showtimes)
        || parseMinutes(a.time) - parseMinutes(b.time)
      );
    });

  for (const show of targets) {
    const venue = venues.find((v) => v.id === show.venueId);
    const movie = movies.find((m) => m.id === show.movieId);
    const title = movie?.title?.en || movie?.title?.bn || "Movie";
    const center = venue?.name?.en || venue?.name?.bn || venue?.name || "Cinema";
    const seatUrl = `https://starcineplex.com/shows/${show.id}/seats`;

    if (config.notifications.showReleased !== false && !state.released[show.id]) {
      await notify(env, "STAR Cineplex show released", [
        `Movie: ${title}`,
        `Cinema: ${center}`,
        `Date: ${show.date}`,
        `Show: ${show.time} (${show.format || "N/A"})`,
        "",
        `[Open show / seats](${seatUrl})`
      ].join("\n"), seatUrl);
      state.released[show.id] = new Date().toISOString();
      await saveState(env, state);
    }

    const availabilityRaw = await json(`${API}/inventory/api/shows/${show.id}/availability`);
    const selected = chooseSeats(availabilityRaw?.seats || availabilityRaw?.data?.seats || [], config.seatRules);
    if (!selected) continue;

    const matchKey = `${show.id}|${selected.seats.join("+")}`;
    if (config.notifications.seatMatch !== false && !state.seatMatches[matchKey]) {
      await notify(env, "STAR Cineplex preferred seat found", [
        `Movie: ${title}`,
        `Cinema: ${center}`,
        `Date: ${show.date}`,
        `Show: ${show.time} (${show.format || "N/A"})`,
        `Seats: ${selected.seats.join(" + ")}`,
        `Rule: ${selected.type}`,
        "",
        `[OPEN PREFERRED SEATS](${seatUrl})`
      ].join("\n"), seatUrl);
      state.seatMatches[matchKey] = new Date().toISOString();
      const keys = Object.keys(state.seatMatches).sort((a, b) => new Date(state.seatMatches[b]) - new Date(state.seatMatches[a]));
      if (keys.length > 100) {
        const keep = {};
        for (const k of keys.slice(0, 100)) keep[k] = state.seatMatches[k];
        state.seatMatches = keep;
      }
      await saveState(env, state);
    }
  }

  const result = { ok: true, targets: targets.length, checkedAt: new Date().toISOString() };
  console.log("Monitor execution completed:", JSON.stringify(result));
  return result;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/health") return Response.json({ ok: true, service: "cineplex-seat-agent" });
    if (url.pathname === "/run") {
      try {
        const result = await monitor(env);
        return Response.json(result);
      } catch (error) {
        console.error(error);
        return Response.json({ ok: false, error: String(error?.message || error) }, { status: 500 });
      }
    }
    return new Response("Cineplex monitor is running.", { status: 200 });
  },

  async scheduled(controller, env, ctx) {
    console.log("CRON FIRED:", new Date().toISOString());
    ctx.waitUntil(monitor(env).catch((error) => console.error("Scheduled monitor error:", error)));
  }
};
