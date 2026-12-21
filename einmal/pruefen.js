// Einmal, nur lesen: Belegung der nahen Dreifachhallen 2026 und 2027 vergleichen
const { chromium } = require('playwright');
const N = /BSA Hemelingen|Wilhelm-Olbers|Parsevalstra|BSA Blockdiek|Sebaldsbr|Gesamtschule Bremen-Ost- Dreifach|Koblenzer|Schevemoor|Julius-Brecht|Gymnasium Horn|Habenhausen/i;
const tag = (d) => d.toISOString().slice(0, 10);
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  await p.goto('https://booking.locaboo.com/de/landessportbund-bremen/kalenderbuchung', { waitUntil: 'networkidle', timeout: 90000 });
  const L = await p.evaluate(() => window.locationArray);
  const H = L.filter((l) => N.test(l.text_name));
  const teil = new Map(H.flatMap((l) => (l.children || []).map((c) => [String(c.id), String(l.id)])));
  console.log('FELDER ' + JSON.stringify(H[0]).slice(0, 3000));
  console.log('TEXT ' + (await p.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').slice(0, 1500));
  const wochen = ['2026-01-19','2026-03-09','2026-04-20','2026-05-18','2026-06-08','2026-06-22','2026-09-07','2026-09-21','2026-11-09','2026-11-23','2027-01-18','2027-03-08','2027-04-12','2027-05-24','2027-06-07','2027-06-21','2027-09-06','2027-09-20','2027-11-08','2027-11-22'];
  for (const w of wochen) {
    const e = new Date(w); e.setUTCDate(e.getUTCDate() + 4);
    const r = await p.evaluate((q) => new Promise((ok) => $.post('/calendar/load_events', { ...q, manager_id: $('#manager_id').val(), season_mode: $('#season_mode').val(), widget: $('#widget_mode').val() }).done(ok).fail((x) => ok({ fehler: x.status }))), { from: w, to: tag(e), mode: 'Week', date: w, locations: H.map((h) => h.id) });
    if (r.fehler) { console.log('FEHLER', w, r.fehler); continue; }
    if (w === '2027-05-24') console.log('ROH ' + JSON.stringify(r.events.slice(0, 2)).slice(0, 2500));
    for (const h of H) for (const x of r.events.filter((x) => (teil.get(String(x.resource)) || String(x.resource)) === String(h.id) && x.end.slice(11, 16) > '16:00').sort((x, y) => x.start.localeCompare(y.start)))
      console.log(['EV', w, h.text_name.slice(0, 32).trim(), x.start.slice(0, 16), x.end.slice(11, 16), x.status, x.recurring ? 'S' : '-', (x.customer_name || '').slice(0, 40), (x.booking_title || '').slice(0, 40)].join('|'));
  }
  await b.close();
})();
