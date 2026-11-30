import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

import { economy, leagues, nextPriceCheck, refreshInterval, rewardProfiles } from './market.mjs';

const assets = {
  '/': ['index.html', 'text/html'],
  '/style.css': ['style.css', 'text/css'],
  '/app.mjs': ['app.mjs', 'text/javascript'],
  '/model.mjs': ['model.mjs', 'text/javascript'],
};

export async function handleRequest(request, response) {
  const send = (status, type, body) => response.writeHead(status, {
    'Content-Type': type + '; charset=utf-8', 'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'self'; img-src 'self' https://web.poecdn.com; base-uri 'none'; frame-ancestors 'none'",
  }).end(body);
  try {
    const url = new URL(request.url, 'http://localhost');
    const manual = request.method === 'POST' && url.pathname === '/api/maps';
    if (request.method !== 'GET' && !manual) return send(405, 'text/plain', 'Method not supported');
    if (url.pathname === '/api/leagues' || url.pathname === '/api/maps') {
      const availableLeagues = await leagues();
      if (url.pathname === '/api/leagues') return send(200, 'application/json', JSON.stringify(availableLeagues));
      const league = url.searchParams.get('league');
      if (!availableLeagues.some(entry => entry.id === league)) return send(400, 'application/json', '{"error":"Unknown league"}');
      const market = await economy(league, { manual });
      return send(200, 'application/json', JSON.stringify({
        ...market, nextRefreshAt: nextPriceCheck(league, market), rewards: rewardProfiles(league, market.maps),
      }));
    }
    const asset = assets[url.pathname];
    if (!asset) return send(404, 'text/plain', 'Page not found');
    return send(200, asset[1], await readFile(new URL('./public/' + asset[0], import.meta.url)));
  } catch (error) {
    console.error(error.message);
    return send(502, 'application/json', '{"error":"Data source unavailable. Try again in a few minutes."}');
  }
}

async function refreshMarket() {
  try {
    const [currentLeague] = await leagues();
    if (currentLeague) await economy(currentLeague.id);
  } catch (error) {
    console.warn('Market refresh deferred:', error.message);
  }
}

const host = process.env.VALDO_HOST || '127.0.0.1';
const port = Number(process.env.PORT || 3000);
createServer(handleRequest).listen(port, host, () => {
  console.log(`PoE Map Price Checker listening on ${host}:${port}`);
  void refreshMarket();
  setInterval(refreshMarket, refreshInterval).unref();
});
