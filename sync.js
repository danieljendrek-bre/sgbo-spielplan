// SGBO Handball – Spielplan-Sync
// Liest die öffentlichen nuLiga-Gruppenseiten (komplette Saison inkl. Ergebnisse) und schreibt docs/spiele.json.
// Läuft ohne Abhängigkeiten mit Node 18+ (lokal: `node sync.js`, automatisch: GitHub Actions).
const fs = require('fs'), path = require('path');
const BASE = 'https://hvnb-handball.liga.nu/cgi-bin/WebObjects/nuLigaHBDE.woa/wa/';
const UA = 'SGBO-Spielplan-Sync/1.0 (Vereinswebseite sgbo.de; Kontakt: handball-leitung@sgbo.de)';
const OUT = path.join(__dirname, 'docs', 'spiele.json');
const OUT_TABLES = path.join(__dirname, 'docs', 'tabellen.json');
const DAY = 24 * 3600 * 1000;

// Mannschaft -> nuLiga-Gruppe (Saison 2026/27). Neue Saison: hier Gruppen-IDs und Meisterschaft ergänzen.
const TEAMS = [
  { team: '1. Herren', champ: 'HVNB 26/27', group: 489136, league: 'Oberliga Männer Nord' },
  { team: '2. Herren', champ: 'HRBN 26/27', group: 489647, league: 'Regionsoberliga Männer Süd' },
  { team: '3. Herren', champ: 'HRBN 26/27', group: 489939, league: 'Regionsliga Männer Süd' },
  { team: '1. Damen', champ: 'HRBN 26/27', group: 489358, league: 'Regionsoberliga Frauen Süd' },
  { team: '2. Damen', champ: 'HRBN 26/27', group: 489628, league: 'Regionsliga Frauen Süd' },
  { team: 'Weibliche C-Jugend', champ: 'HRBN 26/27', group: 489796, league: 'Regionsoberliga wJC' },
  // D- und E-Jugend: Hauptrunde (ab Oktober) und abgeschlossene Vorrunde. Tabelle nur aus der D-Hauptrunde (E-Jugend spielt ohne Wertung).
  // punkte: nuLiga zeigt im Spielplan nur Punkte (2:0, 1:1, 0:2); das echte Ergebnis steht im Spielbericht.
  { team: 'Weibliche D-Jugend', champ: 'HRBN 26/27', group: 526425, league: 'Regionsklasse wJD Hauptrunde' },
  { team: 'Weibliche D-Jugend', champ: 'HRBN 26/27', group: 489570, league: 'Regionsliga wJD', table: false },
  { team: 'Weibliche E-Jugend', champ: 'HRBN 26/27', group: 526432, league: 'Regionsklasse wJE Hauptrunde', table: false, punkte: true },
  { team: 'Weibliche E-Jugend', champ: 'HRBN 26/27', group: 506401, league: 'Regionsklasse wJE', table: false, punkte: true },
  { team: 'Männliche D-Jugend', champ: 'HRBN 26/27', group: 525802, league: 'Regionsklasse mJD Hauptrunde' },
  { team: 'Männliche D-Jugend', champ: 'HRBN 26/27', group: 489353, league: 'Regionsklasse mJD', table: false },
  { team: 'Männliche E-Jugend', champ: 'HRBN 26/27', group: 525826, league: 'Regionsklasse gJE Hauptrunde', table: false, punkte: true },
  { team: 'Männliche E-Jugend', champ: 'HRBN 26/27', group: 506381, league: 'Regionsklasse mJE', table: false, punkte: true },
];

const dec = s => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&auml;/g, 'ä').replace(/&ouml;/g, 'ö').replace(/&uuml;/g, 'ü').replace(/&Auml;/g, 'Ä').replace(/&Ouml;/g, 'Ö').replace(/&Uuml;/g, 'Ü').replace(/&szlig;/g, 'ß').replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n)).replace(/\s+/g, ' ').trim();
const txt = h => dec(h.replace(/<[^>]+>/g, ' '));
const CANCELLED = /Spielverzicht|nicht angetreten|zurückgezogen|abgesetzt|abgesagt|ausgefallen|fällt aus/i;
const sleep = ms => new Promise(r => setTimeout(r, ms));

function parse(html) {
  const out = []; let date = '';
  for (const t of html.split(/<table/i).slice(1)) {
    if (!/Heimmannschaft/.test(t)) continue;
    const trs = t.split(/<tr/i).slice(1);
    const rows = trs.map(tr => [...tr.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(m => txt(m[1])));
    const hi = rows.findIndex(r => r.some(c => /Heimmannschaft/.test(c))); if (hi < 0) continue;
    const H = rows[hi]; const idx = n => H.findIndex(c => new RegExp(n, 'i').test(c));
    const col = { t: idx('^Zeit'), home: idx('Heimmannschaft'), away: idx('Gastmannschaft'), nr: idx('^Nr'), ort: idx('^(Ort|Halle)') };
    for (const [i, c] of rows.entries()) {
      if (i <= hi) continue;
      if (c.length < 6) continue; const off = H.length - c.length; const g = i => (i >= 0 && i - off >= 0) ? c[i - off] : '';
      const di = c.findIndex(x => /^\d{2}\.\d{2}\.\d{4}$/.test(x)); if (di >= 0) date = c[di];
      const time = (/^(\d{1,2}:\d{2})/.exec(g(col.t)) || [])[1] || '', home = g(col.home)  // „17:00 t“ = verlegt: Kennzeichen ignorieren
      , away = g(col.away), res = g(col.away + 1);
      if (!/^\d{1,2}:\d{2}$/.test(time) || !home || !away || /spielfrei/i.test(home + away) || !date) continue;
      const [dd, mm, yy] = date.split('.');
      // Spielverzicht, nicht angetreten, zurückgezogen, abgesetzt: steht nur als Hinweis (title) in der Zeile – Spiel fällt aus
      const gone = CANCELLED.test([...trs[i].matchAll(/title="([^"]*)"/gi)].map(m => dec(m[1])).join(' | '));
      const meeting = (/groupMeetingReport\?meeting=(\d+)/.exec(trs[i]) || [])[1] || '';
      out.push({ d: `${yy}-${mm}-${dd}`, t: time.padStart(5, '0'), h: home, a: away, v: g(col.ort), nr: g(col.nr), res: gone ? 'abgesagt' : /^\d+:\d+$/.test(res) ? res : '', meeting });
    }
  }
  return out;
}

// Echtes Endergebnis aus dem Schiedsrichterbericht des Spielberichts („Ergebnis 12:24 (6:10)“)
function parseScore(html) {
  const part = (html.split(/<h2[^>]*>\s*Schiedsrichterbericht\s*<\/h2>/i)[1] || '').split(/<\/table>/i)[0];
  for (const tr of part.split(/<tr/i).slice(1)) {
    const c = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(m => txt(m[1]));
    if (c[0] === 'Ergebnis') return (/^\d{1,3}:\d{1,3}/.exec(c[1] || '') || [])[0] || '';
  }
  return '';
}
const PUNKTE = /^(2:0|0:2|1:1)$/;
const RECHECK = 3 * DAY; // Berichte der letzten Tage erneut lesen (nachträgliche Korrekturen)

// Tabellenstand einer Gruppe: Rang, Mannschaft, Begegnungen, S, U, N, Tore, +/-, Punkte
function parseTable(html) {
  for (const t of html.split(/<table/i).slice(1)) {
    if (!/Rang/.test(t) || !/Punkte/.test(t)) continue;
    const rows = t.split(/<tr/i).slice(1).map(tr => [...tr.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(m => txt(m[1])));
    const H = rows.find(r => r.includes('Rang')); if (!H) continue;
    const c = n => H.indexOf(n);
    return rows.filter(r => /^\d+$/.test(r[c('Rang')] || '')).map(r => ({
      rank: +r[c('Rang')], team: r[c('Mannschaft')], games: +r[c('Begegnungen')] || 0, won: +r[c('S')] || 0, draw: +r[c('U')] || 0,
      lost: +r[c('N')] || 0, goals: r[c('Tore')] || '', diff: r[c('+/-')] || '', points: r[c('Punkte')] || '',
    }));
  }
  return [];
}

/** Schreibt die Datei, wenn sich der Inhalt geändert hat oder das letzte Lebenszeichen älter als einen Tag ist. */
function write(file, body) {
  let prev = null; try { prev = JSON.parse(fs.readFileSync(file, 'utf8')) } catch (e) { }
  const same = prev && JSON.stringify({ ...prev, updated: '' }) === JSON.stringify({ ...body, updated: '' });
  if (same && Date.now() - Date.parse(prev.updated) < DAY) return false;
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(body));
  return true;
}

async function main() {
  const games = []; const errors = []; const tables = []; const tableErrors = []; const failedKeys = new Set();
  let old = []; try { old = JSON.parse(fs.readFileSync(OUT, 'utf8')).games || [] } catch (e) { }
  for (const T of TEAMS) {
    const url = BASE + 'groupPage?championship=' + encodeURIComponent(T.champ).replace(/%20/g, '+') + '&displayDetail=meetings&displayTyp=gesamt&group=' + T.group;
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA } }); if (!r.ok) throw new Error('HTTP ' + r.status);
      const mine = parse(await r.text()).filter(x => /^SG Bremen-Ost/.test(x.h) || /^SG Bremen-Ost/.test(x.a));
      if (!mine.length) throw new Error('keine Spiele gefunden (Seitenaufbau geändert oder Saison noch leer?)');
      for (const x of mine) {
        const { meeting, ...g } = x;
        // ohne Wertung: Punkte als „pkt“ behalten, als Ergebnis das echte aus dem Spielbericht (sonst bleiben die Punkte stehen)
        if (T.punkte && PUNKTE.test(g.res) && meeting) {
          g.pkt = g.res;
          const same = old.find(o => o.team === T.team && o.league === T.league && o.nr === g.nr && o.pkt === g.pkt);
          const prev = same && same.res && !PUNKTE.test(same.res) ? same : null;
          const alt = Date.now() - Date.parse(g.d) > RECHECK;
          if (prev && alt) g.res = prev.res;
          // schon versucht, Bericht ohne echtes Ergebnis: nach 14 Tagen nicht mehr stündlich nachfragen
          else if (same && !prev && Date.now() - Date.parse(g.d) > 14 * DAY) { }
          else try {
            const r = await fetch(BASE + 'groupMeetingReport?meeting=' + meeting + '&championship=' + encodeURIComponent(T.champ).replace(/%20/g, '+') + '&group=' + T.group, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
            if (!r.ok) throw new Error('HTTP ' + r.status);
            const score = parseScore(await r.text());
            if (score && !PUNKTE.test(score)) g.res = score; else if (prev) g.res = prev.res;
            await sleep(700);
          } catch (e) { if (prev) g.res = prev.res; console.error('FEHLER Spielbericht', T.team, g.nr, e.message); await sleep(700) }
        }
        games.push(Object.assign(g, { team: T.team, league: T.league }));
      }
      console.log(T.team.padEnd(20), mine.length, 'Spiele,', mine.filter(x => x.res).length, 'mit Ergebnis');
    } catch (e) { errors.push(T.team + ': ' + e.message); failedKeys.add(T.team + '|' + T.league); console.error('FEHLER', T.team, e.message) }
    await sleep(700); // schonend gegenüber nuLiga
    if (T.table === false) continue; // Tabelle kommt aus der aktuellen Runde
    try {
      const r = await fetch(BASE + 'groupPage?championship=' + encodeURIComponent(T.champ).replace(/%20/g, '+') + '&group=' + T.group, { headers: { 'User-Agent': UA } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const rows = parseTable(await r.text());
      if (rows.length) tables.push({ team: T.team, league: T.league, rows });
      else { tableErrors.push(T.team); console.log(T.team.padEnd(20), 'ohne Tabelle (Spielklasse ohne Wertung oder Seitenaufbau geändert)') }
    } catch (e) { tableErrors.push(T.team); console.error('FEHLER Tabelle', T.team, e.message) }
    await sleep(700);
  }
  // Schutz: bei Teilausfall alte Daten dieser Mannschaften behalten
  // je Staffel (Mannschaft + Liga): eine Mannschaft kann Vor- und Hauptrunde haben
  old.filter(g => failedKeys.has(g.team + '|' + g.league)).forEach(g => games.push(g));
  // Tabellen: bei Ausfall (oder plötzlich fehlender Tabelle) alten Stand dieser Mannschaften behalten
  let oldTables = []; try { oldTables = JSON.parse(fs.readFileSync(OUT_TABLES, 'utf8')).tables || [] } catch (e) { }
  oldTables.filter(t => tableErrors.includes(t.team)).forEach(t => tables.push(t));
  tables.sort((a, b) => TEAMS.findIndex(T => T.team === a.team) - TEAMS.findIndex(T => T.team === b.team));
  const now = new Date().toISOString();
  if (tables.length && write(OUT_TABLES, { updated: now, source: 'nuLiga / HVNB', tables })) console.log('Geschrieben:', tables.length, 'Tabellen ->', OUT_TABLES);
  if (games.length < 20) { console.error('Zu wenige Spiele (' + games.length + ') – spiele.json bleibt unverändert.'); process.exit(1) }
  games.sort((a, b) => (a.d + a.t + a.team).localeCompare(b.d + b.t + b.team));
  if (write(OUT, { updated: now, source: 'nuLiga / HVNB', games })) console.log('Geschrieben:', games.length, 'Spiele ->', OUT);
  else console.log('Spiele: keine Änderungen.');
  // Teilfehler: Daten der übrigen Mannschaften werden trotzdem gespeichert; der Lauf endet danach rot (sonst merkt niemand, dass eine Mannschaft nicht mehr kommt)
  if (errors.length) fs.writeFileSync('fehler.txt', errors.join('\n') + '\n');
  if (errors.length) console.log('Teilfehler:', errors.join(' | '));
}
main().catch(e => { console.error(e); process.exit(1) });
