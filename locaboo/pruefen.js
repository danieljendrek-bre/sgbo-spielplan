// Einmalige Prüfung (wird wieder entfernt): Roh-Events aus Locaboo für Stichproben ausgeben.
const { chromium } = require('playwright');
const URL = 'https://booking.locaboo.com/de/landessportbund-bremen/kalenderbuchung';
const IDS = ['27261', '27284', '27281', '27149', '27236', '27251', '27227'];
const WOCHEN = [['2027-01-11', '2027-01-15'], ['2027-03-08', '2027-03-12'], ['2027-09-13', '2027-09-17']];
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto(URL, { waitUntil: 'networkidle', timeout: 90000 });
  const locs = await page.evaluate((ids) => window.locationArray.filter((l) => ids.includes(String(l.id))), IDS);
  console.log('LOCATIONS', JSON.stringify(locs).slice(0, 4000));
  for (const [von, bis] of WOCHEN) {
    const r = await page.evaluate((p) => new Promise((ok) => $.post('/calendar/load_events', {
      ...p, manager_id: $('#manager_id').val(), season_mode: $('#season_mode').val(), widget: $('#widget_mode').val(),
    }).done(ok).fail((x) => ok({ fehler: x.status }))), { from: von, to: bis, mode: 'Week', date: von, locations: IDS });
    console.log('WOCHE', von, 'keys', Object.keys(r), 'events', (r.events || []).length);
    if (von === WOCHEN[0][0]) console.log('BEISPIEL', JSON.stringify((r.events || []).slice(0, 3)));
    const res = new Set((r.events || []).map((e) => String(e.resource)));
    console.log('RESOURCES', [...res].join(','));
    for (const e of (r.events || []).sort((a, b) => String(a.resource).localeCompare(String(b.resource)) || a.start.localeCompare(b.start)))
      console.log('EV', e.resource, e.start, e.end, e.status, '|', e.customer_name, '|', e.booking_title, '|', e.allDay, e.recurring);
    console.log('HOLIDAYS', JSON.stringify(r.holidays || {}).slice(0, 3000));
  }
  await browser.close();
})();
