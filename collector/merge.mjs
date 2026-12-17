// Pure data logic: turn an NCM "aws/observations/24h" payload into our data.json.
// No network, no browser — so it can be tested on its own.

export const FIELDS = ['t', 'temp', 'rh', 'ws', 'wd', 'p', 'rad', 'vis', 'rain'];
const KEEP_DAYS = 35;           // raw 15‑min rows kept (~3,400 rows ≈ 150 KB)
const UAE_OFFSET_S = 4 * 3600;  // UAE has no DST: local = UTC+4 all year

const num = v => (v === null || v === undefined || v === '' || Number.isNaN(+v) ? null : +v);
const toEpoch = iso => Math.floor(Date.parse(iso) / 1000);
const localDate = epoch => new Date((epoch + UAE_OFFSET_S) * 1000).toISOString().slice(0, 10);

/** Find our station in an NCM payload: by id first, then by name. */
export function findStation(payload, id, name) {
  const list = payload?.result;
  if (!Array.isArray(list)) throw new Error('Payload has no result[] array');
  return list.find(s => +s.id === +id) ||
         list.find(s => String(s.name_en).toLowerCase() === String(name).toLowerCase()) ||
         null;
}

export function obsToRow(o) {
  return [toEpoch(o.time), num(o.dry_temperature), num(o.humidity), num(o.wind_speed),
          num(o.wind_dir), num(o.pressure), num(o.radiation), num(o.visibility), num(o.precipitation)];
}

/** Latest reading of every station (for the neighbours list and UAE map). */
export function networkSnapshot(payload) {
  return payload.result.map(s => {
    const o = (s.observations || []).filter(x => num(x.dry_temperature) !== null).at(-1);
    if (!o) return null;
    return [s.id, s.name_en, +s.lat, +s.lng, toEpoch(o.time), num(o.dry_temperature), num(o.humidity), num(o.wind_speed)];
  }).filter(Boolean);
}

function dailyFromRows(rows) {
  const by = new Map();
  for (const r of rows) {
    if (r[1] === null) continue;
    const d = localDate(r[0]);
    let a = by.get(d);
    if (!a) by.set(d, a = { min: Infinity, minT: 0, max: -Infinity, maxT: 0, sum: 0, n: 0, rain: 0, gust: 0 });
    if (r[1] < a.min) { a.min = r[1]; a.minT = r[0]; }
    if (r[1] > a.max) { a.max = r[1]; a.maxT = r[0]; }
    a.sum += r[1]; a.n++;
    a.rain += r[8] || 0;
    a.gust = Math.max(a.gust, r[3] || 0);
  }
  // [date, min, max, mean, rain_mm, max_wind_kmh, readings, minEpoch, maxEpoch]
  return [...by].map(([d, a]) => [d, a.min, a.max, +(a.sum / a.n).toFixed(1), +a.rain.toFixed(1), a.gust, a.n, a.minT, a.maxT]);
}

/**
 * Merge a fresh payload into the previous data.json (or null).
 * Rows are keyed by timestamp, so re-running on the same payload changes nothing.
 */
export function merge(prev, payload, { id, name, now = Date.now() }) {
  const st = findStation(payload, id, name);
  if (!st) throw new Error(`Station ${name} (#${id}) not in payload of ${payload.result.length} stations`);

  const byT = new Map((prev?.rows || []).map(r => [r[0], r]));
  let added = 0;
  for (const o of st.observations || []) {
    const row = obsToRow(o);
    if (!Number.isFinite(row[0])) continue;
    if (!byT.has(row[0])) added++;
    byT.set(row[0], row);
  }
  const cutoff = Math.floor(now / 1000) - KEEP_DAYS * 86400;
  const rows = [...byT.values()].filter(r => r[0] >= cutoff).sort((a, b) => a[0] - b[0]);

  // Daily summary is kept forever. Days still covered by raw rows are recomputed;
  // older days keep their stored summary.
  const fresh = dailyFromRows(rows);
  const freshDays = new Set(fresh.map(d => d[0]));
  const daily = [...(prev?.daily || []).filter(d => !freshDays.has(d[0])), ...fresh]
    .sort((a, b) => a[0].localeCompare(b[0]));

  const last = rows.at(-1);
  return {
    station: { id: st.id, name_en: st.name_en, name_ar: st.name_ar, lat: +st.lat, lng: +st.lng, elevation: num(st.elevation) },
    source: 'National Center of Meteorology (NCM), UAE — ncm.gov.ae',
    units: { temp: '°C', rh: '%', ws: 'km/h', wd: 'deg (from)', p: 'hPa', rad: 'W/m²', vis: 'm', rain: 'mm' },
    fields: FIELDS,
    updated: new Date(now).toISOString(),
    lastObs: last ? new Date(last[0] * 1000).toISOString() : null,
    status: { ok: true, lastSuccess: new Date(now).toISOString(), added, lastError: prev?.status?.lastError || null, lastErrorAt: prev?.status?.lastErrorAt || null },
    rows,
    daily,
    network: networkSnapshot(payload),
  };
}

/** Record a failed run without losing any data. */
export function markFailure(prev, err, now = Date.now()) {
  const base = prev || { fields: FIELDS, rows: [], daily: [], network: [] };
  return { ...base, status: { ...(base.status || {}), ok: false, lastError: String(err?.message || err).slice(0, 300), lastErrorAt: new Date(now).toISOString() } };
}
