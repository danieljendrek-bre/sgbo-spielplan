// Liest den öffentlichen Locaboo-Hallenkalender des LSB Bremen (nur lesen) und speichert die Belegung als JSON.
const { chromium } = require('playwright');
const fs = require('fs');

const URL = 'https://booking.locaboo.com/de/landessportbund-bremen/kalenderbuchung';
const WOCHEN = (process.env.WOCHEN || '2026-12-14,2027-01-11').split(',');

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const mitschnitt = [];
  page.on('request', (r) => { if (r.url().includes('/calendar/')) mitschnitt.push({ url: r.url(), post: r.postData() }); });
  await page.goto(URL, { waitUntil: 'networkidle', timeout: 90000 });
  await page.waitForTimeout(3000);

  const ergebnis = await page.evaluate(async (wochen) => {
    const hallen = (window.locationArray || []).map((l) => ({ id: l.id, name: l.title || l.name || l.text || '' }));
    const out = { hallen, wochen: {} };
    for (const montag of wochen) {
      const d = new Date(montag); d.setDate(d.getDate() + 6);
      const sonntag = d.toISOString().slice(0, 10);
      const params = {
        from: montag, to: sonntag, mode: 'Week', date: montag,
        manager_id: $('#manager_id').val(), season_mode: $('#season_mode').val(), widget: $('#widget_mode').val(),
        locations: hallen.map((h) => h.id),
      };
      out.wochen[montag] = await new Promise((ok) => $.post('/calendar/load_events', params).done((r) => ok(r)).fail((x) => ok({ fehler: x.status, text: String(x.responseText).slice(0, 500) })));
    }
    out.beispielHalle = window.locationArray && window.locationArray[0];
    return out;
  }, WOCHEN);

  ergebnis.mitschnitt = mitschnitt.slice(0, 5);
  fs.writeFileSync('locaboo/belegung.json', JSON.stringify(ergebnis, null, 1));
  const text = JSON.stringify(ergebnis.wochen);
  console.log('Hallen:', ergebnis.hallen.length, 'Bytes:', text.length, 'SGBO-Treffer:', (text.match(/Bremen.?Ost|SGBO/gi) || []).length);
  await browser.close();
})();
