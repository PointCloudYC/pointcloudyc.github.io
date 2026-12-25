import { DurableObject } from 'cloudflare:workers';

const SITE = 'https://pointcloudyc.github.io';
const DAY = 86400000;
const MIN_PUBLIC = 3;
const HKT = 8 * 3600000;

function nextMonth(now) {
  const date = new Date(now + HKT);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1) - HKT;
}

// Keep VISITOR_KEY in Worker secrets, separate from the counter database.
async function identifier(ip, secret) {
  const encode = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw', encode.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  return crypto.subtle.sign('HMAC', key, encode.encode(ip));
}

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== '/visitors') return new Response(null, { status: 404 });
    if (request.headers.get('Origin') !== SITE) return new Response(null, { status: 403 });
    const headers = { 'Access-Control-Allow-Origin': SITE, 'Cache-Control': 'no-store' };
    if (!['GET', 'POST'].includes(request.method)) return new Response(null, { status: 405, headers });

    // A simple, credential-free POST counts a visit. GET only reads public totals.
    const ip = request.headers.get('CF-Connecting-IP');
    const count = request.method === 'POST' && ip &&
      request.headers.get('DNT') !== '1' && request.headers.get('Sec-GPC') !== '1' &&
      !/bot|spider|crawler|headless|preview/i.test(request.headers.get('User-Agent') || '');
    const code = request.cf?.country;
    const region = /^[A-Z]{2}$/.test(code) && code !== 'XX' ? code : '';
    try {
      if (!env.VISITOR_KEY) throw new Error('Missing secret');
      const id = count ? await identifier(ip, env.VISITOR_KEY) : null;
      const counter = env.VISITORS.getByName('homepage');
      return Response.json(await counter.summary(id, region), { headers });
    } catch {
      return new Response(null, { status: 503, headers });
    }
  }
};

export class Visitors extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS visitors (
      id BLOB PRIMARY KEY, region TEXT NOT NULL, seen INTEGER NOT NULL
    ) WITHOUT ROWID`);
    this.sql.exec('CREATE INDEX IF NOT EXISTS expiry ON visitors(seen)');
    // Inspect this table privately in Data Studio for the "homepage" object.
    this.sql.exec(`CREATE TABLE IF NOT EXISTS monthly_reports (
      month_hkt TEXT, region TEXT, visitors_7d INTEGER, visitors_30d INTEGER,
      PRIMARY KEY (month_hkt, region)
    ) WITHOUT ROWID`);
  }

  breakdown(at) {
    return this.sql.exec(`SELECT region, SUM(seen > ?) AS week, COUNT(*) AS month
      FROM visitors WHERE seen > ? AND seen <= ? GROUP BY region`, at - 7 * DAY, at - 30 * DAY, at);
  }

  // A late alarm must still see the previous month's state before any update or deletion.
  closeMonths(now) {
    const { kv } = this.ctx.storage;
    let end = kv.get('monthEnd');
    while (end && end <= now) {
      const monthKey = new Date(end - 1 + HKT).toISOString().slice(0, 7);
      const rows = this.breakdown(end - 1).toArray();
      this.ctx.storage.transactionSync(() => {
        const record = (code, week, month) => this.sql.exec(
          'INSERT INTO monthly_reports VALUES (?, ?, ?, ?)', monthKey, code, week, month
        );
        let totalWeek = 0, totalMonth = 0;
        for (const { region, week, month } of rows) {
          record(region || 'Unknown', week, month);
          totalWeek += week;
          totalMonth += month;
        }
        record('Total', totalWeek, totalMonth);
        end = nextMonth(end);
        kv.put('monthEnd', end);
      });
    }
  }

  // One row per address, even across returns. Expire it after 30 days of inactivity.
  async summary(id, region) {
    const now = Date.now();
    if (id) {
      if (!this.ctx.storage.kv.get('monthEnd')) this.ctx.storage.kv.put('monthEnd', nextMonth(now));
      this.closeMonths(now);
      this.sql.exec(`INSERT INTO visitors VALUES (?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET region = excluded.region, seen = excluded.seen`,
        id, region, now);
      // After an empty month, the first expiry can precede an existing month-end alarm.
      const alarm = await this.ctx.storage.getAlarm();
      if (alarm === null || alarm <= now || alarm > now + 30 * DAY) await this.scheduleNext();
    }

    const result = { 7: { total: 0, regions: [] }, 30: { total: 0, regions: [] } };
    for (const { region, week, month } of this.breakdown(now)) {
      for (const [days, count] of [[7, week], [30, month]]) {
        result[days].total += count;
        if (region && count >= MIN_PUBLIC) result[days].regions.push(region);
      }
    }
    return result;
  }

  async scheduleNext() {
    const { oldest } = this.sql.exec('SELECT MIN(seen) AS oldest FROM visitors').one();
    const end = this.ctx.storage.kv.get('monthEnd');
    if (end) await this.ctx.storage.setAlarm(oldest === null ? end : Math.min(end, oldest + 30 * DAY));
  }

  async alarm() {
    const now = Date.now();
    this.closeMonths(now);
    this.sql.exec('DELETE FROM visitors WHERE seen <= ?', now - 30 * DAY);
    await this.scheduleNext();
  }
}
