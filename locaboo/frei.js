// Freie Zeiten in großen Bremer Hallen aus dem öffentlichen Locaboo-Kalender (LSB Bremen), 12 Monate voraus. Nur lesen.
const { chromium } = require('playwright');
const fs = require('fs');

const URL = 'https://booking.locaboo.com/de/landessportbund-bremen/kalenderbuchung';
const HAUPT = /BSA Hemelingen|Wilhelm-Olbers|Parsevalstra|BSA Blockdiek/i;
const NAEHE = /Sebaldsbr|Gesamtschule Bremen-Ost- Dreifach|Koblenzer|Schevemoor|Julius-Brecht|Kurt-Schumacher|Gymnasium Horn|Gesamtschule Mitte|Habenhausen/i;
const GROSS = /dreifach|doppel|zweifach|mehrzweck|BSA |Halle 1/i;
const FENSTER = { werktag: ['16:00', '22:00'], wochenende: ['09:00', '20:00'] }; // Mo–Fr / Sa–So
const MIN_MINUTEN = 60;
const MONATE = 12;

const tag = (d) => d.toISOString().slice(0, 10);
const min = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto(URL, { waitUntil: 'networkidle', timeout: 90000 });
  const hallen = (await page.evaluate(() => window.locationArray.map((l) => ({ id: String(l.id), name: l.text_name }))))
    .filter((h) => HAUPT.test(h.name) || GROSS.test(h.name))
    .map((h) => ({ ...h, gruppe: HAUPT.test(h.name) ? 'haupt' : NAEHE.test(h.name) ? 'naehe' : 'bremen' }));

  const heute = new Date(); heute.setUTCHours(0, 0, 0, 0);
  const events = [], sperren = {};
  for (let i = 0; i < MONATE; i++) {
    const von = new Date(heute); von.setUTCMonth(von.getUTCMonth() + i);
    const bis = new Date(von); bis.setUTCMonth(bis.getUTCMonth() + 1); bis.setUTCDate(bis.getUTCDate() - 1);
    const r = await page.evaluate((p) => new Promise((ok) => $.post('/calendar/load_events', {
      ...p, manager_id: $('#manager_id').val(), season_mode: $('#season_mode').val(), widget: $('#widget_mode').val(),
    }).done(ok).fail((x) => ok({ fehler: x.status }))), { from: tag(von), to: tag(bis), mode: 'Week', date: tag(von), locations: hallen.map((h) => h.id) });
    if (r.fehler || !Array.isArray(r.events)) throw new Error(`Locaboo antwortet nicht (${tag(von)}): ${r.fehler}`);
    for (const e of r.events) events.push({ r: String(e.resource), s: e.start, e: e.end, k: e.customer_name || '' });
    for (const [id, list] of Object.entries(r.holidays || {})) for (const h of list) if (h.is_closing_time || h.is_holiday) (sperren[id] ||= []).push([h.from, h.to]);
  }
  await browser.close();

  // Belegung je Halle und Tag
  const belegt = new Map();
  for (const e of events) {
    const d = e.s.slice(0, 10);
    if (e.e.slice(0, 10) !== d) continue; // mehrtägige Sperren laufen über holidays
    const k = `${e.r}|${d}`;
    (belegt.get(k) || belegt.set(k, []).get(k)).push([min(e.s.slice(11, 16)), min(e.e.slice(11, 16)) || 1440]);
  }
  const frei = [];
  for (let i = 0; i <= MONATE * 31; i++) {
    const d = new Date(heute); d.setUTCDate(d.getUTCDate() + i);
    const day = tag(d), wd = (d.getUTCDay() + 6) % 7; // 0 = Mo
    const [a, b] = (wd < 5 ? FENSTER.werktag : FENSTER.wochenende).map(min);
    for (const h of hallen) {
      if ((sperren[h.id] || []).some(([f, t]) => f.slice(0, 10) <= day && day <= t.slice(0, 10))) continue;
      const busy = (belegt.get(`${h.id}|${day}`) || []).sort((x, y) => x[0] - y[0]);
      let t = a;
      for (const [s, e] of busy) { if (s - t >= MIN_MINUTEN && s > t) frei.push([h.id, day, hhmm(t), hhmm(Math.min(s, b))].filter(Boolean)); t = Math.max(t, e); if (t >= b) break; }
      if (b - t >= MIN_MINUTEN) frei.push([h.id, day, hhmm(t), hhmm(b)]);
    }
  }
  const out = { stand: new Date().toISOString(), fenster: FENSTER, minMinuten: MIN_MINUTEN, hallen, frei: frei.filter(([, , s, e]) => min(e) - min(s) >= MIN_MINUTEN) };
  fs.writeFileSync('docs/hallen-frei.json', JSON.stringify(out));
  console.log('Hallen:', hallen.length, 'Events:', events.length, 'Freie Zeiten:', out.frei.length, 'Bytes:', JSON.stringify(out).length);
  for (const g of ['haupt', 'naehe']) for (const h of hallen.filter((x) => x.gruppe === g)) console.log(g, h.name, out.frei.filter((f) => f[0] === h.id).length);
})();
