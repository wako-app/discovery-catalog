// Régénère series-links.json : id TMDB d'une série -> ids TMDB de ses suites et séries dérivées.
// Source : Wikidata (CC0). P156 « suivi par », P155 « suit » lu à l'envers, P2512 « série dérivée », P4983 id TMDB.
// Usage : TMDB_API_KEY=… node tools/series-links.mjs (TMDB ne sert qu'à dater les liens donnés dans les deux sens).
import fs from 'node:fs';
const out = new URL('../series-links.json', import.meta.url);
const ask = async (p) => {
  const r = await fetch('https://query.wikidata.org/sparql?format=json', {
    method: 'POST', signal: AbortSignal.timeout(55000),
    headers: { 'User-Agent': 'series-links/1.0', 'Content-Type': 'application/sparql-query' },
    body: `SELECT ?a ?b WHERE { ?x wdt:${p} ?y . ?x wdt:P4983 ?a . ?y wdt:P4983 ?b . }`,
  });
  if (!r.ok) throw new Error(`Wikidata ${p} : ${r.status}`);
  return (await r.json()).results.bindings.map((o) => [o.a.value, o.b.value]);
};
const [next, prev, spin] = await Promise.all(['P156', 'P155', 'P2512'].map(ask));
if (next.length < 1500 || prev.length < 1500 || spin.length < 200) throw new Error('réponse Wikidata trop courte, fichier gardé');
const links = new Map();
for (const [a, b] of [...next, ...prev.map(([x, y]) => [y, x]), ...spin])
  if (a !== b && /^\d+$/.test(a) && /^\d+$/.test(b)) links.set(a, (links.get(a) ?? new Set()).add(b));
const date = async (id) => {
  const r = await fetch(`https://api.themoviedb.org/3/tv/${id}?api_key=${process.env.TMDB_API_KEY}`);
  return r.ok ? ((await r.json()).first_air_date || '') : '';
};
let both = 0;
for (const [a, set] of links) for (const b of [...set]) if (+a < +b && links.get(b)?.has(a)) {
  both++;
  const [da, db] = await Promise.all([date(a), date(b)]);
  if (!da || !db || da === db) { set.delete(b); links.get(b).delete(a); } else if (da < db) links.get(b).delete(a); else set.delete(b);
}
const rows = [...links].filter(([, s]) => s.size).sort((x, y) => x[0] - y[0]);
fs.writeFileSync(out, `${JSON.stringify({ version: 1, links: Object.fromEntries(rows.map(([a, s]) => [a, [...s].map(Number).sort((x, y) => x - y)])) })}\n`);
console.log(`${rows.length} séries, ${both} paires dans les deux sens, plus long : ${Math.max(...rows.map(([, s]) => s.size))}`);
