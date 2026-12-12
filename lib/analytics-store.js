// Counts anonymous browser IDs once. IP addresses and page URLs are not stored.
const fs = require('node:fs');
const path = require('node:path');

const LOCAL_PATH = path.join(__dirname, '..', 'data', 'analytics.json');
const PREFIX = 'islamdini:visitors:';
const TOTAL_KEY = PREFIX + 'total';

function redisConfig() {
  const url = process.env.STORAGE_KV_REST_API_URL || process.env.KV_REST_API_URL;
  const token = process.env.STORAGE_KV_REST_API_TOKEN || process.env.KV_REST_API_TOKEN;
  return url && token ? { url: url.replace(/\/+$/, ''), token } : null;
}

function isConfigured() {
  return Boolean(redisConfig());
}

function localData() {
  try {
    const parsed = JSON.parse(fs.readFileSync(LOCAL_PATH, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : { totalVisitors: 0, visitorIds: {} };
  } catch (error) {
    if (error.code === 'ENOENT') return { totalVisitors: 0, visitorIds: {} };
    throw error;
  }
}

async function redisCommand(config, command) {
  const response = await fetch(config.url, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + config.token,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(command),
  });
  if (!response.ok) throw new Error('Visitor counter storage request failed.');
  const result = await response.json();
  if (result?.error) throw new Error('Visitor counter storage rejected a command.');
  return result?.result;
}

function dailyRows(raw) {
  const rows = [];
  if (Array.isArray(raw)) {
    if (raw.length && Array.isArray(raw[0])) {
      for (const [date, visitors] of raw) rows.push({ date, visitors: Math.max(0, Number(visitors) || 0) });
    } else {
      for (let index = 0; index < raw.length; index += 2) rows.push({ date: raw[index], visitors: Math.max(0, Number(raw[index + 1]) || 0) });
    }
  } else if (raw && typeof raw === 'object') {
    for (const [date, visitors] of Object.entries(raw)) rows.push({ date, visitors: Math.max(0, Number(visitors) || 0) });
  }
  return rows.sort((a, b) => b.date.localeCompare(a.date));
}

async function record(visitorId, date) {
  const config = redisConfig();
  if (config) {
    const script = [
      "if redis.call('SET', KEYS[1], '1', 'NX', 'EX', 172800) then redis.call('HINCRBY', KEYS[3], ARGV[1], 1) end",
      "if redis.call('SET', KEYS[2], '1', 'NX') then redis.call('INCR', KEYS[4]) end",
      "return tonumber(redis.call('GET', KEYS[4]) or '0')",
    ].join('\n');
    const totalVisitors = await redisCommand(config, ['EVAL', script, 4,
      PREFIX + 'day-visitor:' + date + ':' + visitorId,
      PREFIX + 'visitor:' + visitorId,
      PREFIX + 'daily',
      TOTAL_KEY,
      date,
    ]);
    const history = await redisCommand(config, ['HGETALL', PREFIX + 'daily']);
    return {
      totalVisitors: Math.max(0, Number(totalVisitors) || 0),
      days: dailyRows(history),
    };
  }
  if (process.env.VERCEL) throw new Error('Visitor counter storage is not configured.');

  const data = localData();
  data.visitorIds ||= {};
  data.totalVisitors = Math.max(0, Number(data.totalVisitors) || 0);
  data.days ||= {};

  const daily = data.days[date] || (data.days[date] = { visitors: 0, visitorIds: {} });
  daily.visitorIds ||= {};
  if (!daily.visitorIds[visitorId]) {
    daily.visitorIds[visitorId] = true;
    daily.visitors = (daily.visitors || 0) + 1;
  }
  if (!data.visitorIds[visitorId]) {
    data.visitorIds[visitorId] = true;
    data.totalVisitors += 1;
  }
  fs.mkdirSync(path.dirname(LOCAL_PATH), { recursive: true });
  fs.writeFileSync(LOCAL_PATH, JSON.stringify(data));
  return {
    totalVisitors: data.totalVisitors,
    days: dailyRows(Object.fromEntries(Object.entries(data.days).map(([day, value]) => [day, value.visitors || 0]))),
  };
}

module.exports = { record, isConfigured };
