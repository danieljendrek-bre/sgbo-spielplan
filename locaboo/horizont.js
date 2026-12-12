// Probe: Wie weit reichen Buchungen in Locaboo? Zählt Buchungen je Monat bis 2034 für 4 Hallen (nur lesen).
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto('https://booking.locaboo.com/de/landessportbund-bremen/kalenderbuchung', { waitUntil: 'networkidle', timeout: 90000 });
  const info = await page.evaluate(() => ({ season_mode: $('#season_mode').val(), hallen: window.locationArray.filter((l) => /BSA Hemelingen|Wilhelm-Olbers|Parsevalstra|BSA Blockdiek/.test(l.text_name)).map((l) => String(l.id)),
    inputs: [...document.querySelectorAll('input[type=hidden]')].map((i) => `${i.id || i.name}=${String(i.value).slice(0, 60)}`).filter((x) => /season|max|limit|advance|future|days|period/i.test(x)) }));
  console.log(JSON.stringify(info));
  for (let y = 2026; y <= 2034; y++) for (const m of [1, 4, 7, 10]) {
    const von = `${y}-${String(m).padStart(2, '0')}-01`, bis = `${y}-${String(m).padStart(2, '0')}-28`;
    const r = await page.evaluate((p) => new Promise((ok) => $.post('/calendar/load_events', { ...p, manager_id: $('#manager_id').val(), season_mode: $('#season_mode').val(), widget: $('#widget_mode').val() }).done(ok).fail((x) => ok({ fehler: x.status }))),
      { from: von, to: bis, mode: 'Week', date: von, locations: info.hallen });
    const ev = r.events || [];
    const ser = new Set(ev.map((e) => e.seasonid));
    console.log(von, 'Buchungen', ev.length, 'SGBO', ev.filter((e) => e.customer_name === 'SGBO').length, 'Saisons', [...ser].join(','), r.fehler || '');
  }
  await browser.close();
})();
