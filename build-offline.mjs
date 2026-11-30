import { readFile, writeFile } from 'node:fs/promises';
import { economy, leagues, rewardProfiles } from './market.mjs';

const read = async file => (await readFile(new URL('./public/' + file, import.meta.url), 'utf8')).replace(/^\uFEFF/, '');
const [html, style, model, app] = await Promise.all(['index.html', 'style.css', 'model.mjs', 'app.mjs'].map(read));
const available = await leagues();
const league = process.argv[2] ? available.find(entry => entry.id === process.argv[2]) : available[0];
if (!league) throw new Error('Unknown league');
const snapshot = { league, ...await economy(league.id) };
if (snapshot.categoriesFailed.length) throw new Error('Unavailable categories: ' + snapshot.categoriesFailed.join(', '));
snapshot.rewards = rewardProfiles(league.id, snapshot.maps);
const data = JSON.stringify(snapshot).replaceAll('<', '\\u003c');
const offline = html
  .replace('<link rel="stylesheet" href="/style.css">', () => '<style>' + style + '</style>')
  .replace(/  <script type="module" src="\/app.mjs"><\/script>\r?\n/, '')
  .replace('</body>', () => '<script id="market-snapshot" type="application/json">' + data + '</script>\n<script>\n' +
    model.replace(/^export /gm, '') + '\n' + app.replace(/^import .*\r?\n/, '') + '</script>\n</body>');
await writeFile(new URL('./Valdo-Observatoire.html', import.meta.url), offline);
console.log(league.name + ': ' + snapshot.maps.length + ' maps, ' +
  snapshot.maps.filter(map => map.value != null).length + ' reward price estimates.');
