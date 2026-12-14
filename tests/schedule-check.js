/**
 * Class Scheduler acceptance check.
 *
 *   npm run test:schedule                 # tests the repo's index.html
 *   node tests/schedule-check.js <file>   # test any other copy
 *
 * exit 0 = every check passed.
 */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const APP = process.argv[2] || path.join(__dirname, '..', 'index.html');
const html = fs.readFileSync(APP, 'utf8');
const STORAGE_KEY = 'scoregwa_state_v3';

let passed = 0;
const failures = [];
function check(name, cond, extra) {
  if (cond) { passed++; console.log('PASS  ' + name); }
  else failures.push('FAIL  ' + name + (extra !== undefined && extra !== '' ? `  [${extra}]` : ''));
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const text = el => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
const shown = el => !!el && !el.classList.contains('hidden');

async function makeApp(seed, midVisit) {
  const vc = new VirtualConsole();
  const errors = [];
  vc.on('jsdomError', e => {
    const m = String((e && e.message) || e);
    if (!/Not implemented/.test(m)) errors.push(m);
  });
  const { window: w } = new JSDOM(html, {
    url: 'http://localhost/', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.tailwind = { config: null };
      if (seed) win.localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
      if (midVisit) win.sessionStorage.setItem('scoregwa_visit', '1');
    }
  });
  await sleep(200);
  const d = w.document;
  const $ = id => d.getElementById(id);
  const type = (id, v) => { $(id).value = v; $(id).dispatchEvent(new w.Event('input', { bubbles: true })); };
  return {
    w, d, $, type, errors,
    classes: () => JSON.parse(w.localStorage.getItem(STORAGE_KEY)).schedule.classes,
    fill(c) {
      ['name', 'units', 'start', 'end', 'room', 'instructor'].forEach(f => { if (f in c) type('class-' + f, c[f]); });
      (c.days || []).forEach(i => d.querySelector(`.day-btn[data-day="${i}"]`).click());
    },
    submit: () => $('class-save-btn').click()
  };
}

const CS = { name: 'CS 101', units: '3', days: [0, 2], start: '09:00', end: '10:30', room: 'Room 204' };

(async () => {
  // ---- Homepage ----
  {
    const a = await makeApp();
    check('home: a first visit opens the scheduler', shown(a.$('section-schedule')) && !shown(a.$('section-passing')));
    check('home: the empty state is shown', /No classes yet/.test(text(a.$('sched-view'))));
    check('home: sidebar and phone bar both reach it',
      !!a.$('nav-schedule') && !!a.d.querySelector('.mnav-btn[data-tab="schedule"][aria-current="page"]'));

    const b = await makeApp({ activeTab: 'gwa' });
    check('home: a new visit starts on the scheduler even if another tab was open last', shown(b.$('section-schedule')));
    check('home: a save from before the scheduler existed loads cleanly',
      b.classes().length === 0 && b.errors.length === 0, b.errors.join(' | '));

    const c = await makeApp({ activeTab: 'gwa' }, true);
    check('home: refreshing mid-visit stays on the open tab', shown(c.$('section-gwa')));
  }

  // ---- Add, validate, edit, delete ----
  {
    const a = await makeApp();
    a.w.openClassModal();
    const error = () => (shown(a.$('class-error')) ? text(a.$('class-error')) : '');
    const expectError = (label, re) => { a.submit(); check('form: ' + label, re.test(error()) && a.classes().length === 0, error()); };

    expectError('name is required', /course name/);
    a.fill({ name: 'CS 101' });
    expectError('units are required', /units/);
    a.fill({ units: '9' });
    check('form: units are capped at 4', a.$('class-units').value === '4', a.$('class-units').value);
    a.fill({ units: '3' });
    expectError('a day is required', /at least one day/);
    a.fill({ days: [0, 2] });
    expectError('start time is required', /start time/);
    a.fill({ start: '09:00' });
    expectError('end time is required', /end time/);
    a.fill({ end: '08:00' });
    expectError('end must be after start', /later than/);
    a.fill({ end: '09:00' });
    expectError('zero-length class is refused', /later than/);
    a.fill({ end: '10:30' });
    expectError('room is required', /room/);
    a.fill({ room: 'Room 204' });
    check('form: the error clears once the field is edited', error() === '');
    a.submit();
    const saved = a.classes()[0];
    check('form: saves without an instructor', !!saved && saved.instructor === '');
    check('form: every field is stored',
      saved.name === 'CS 101' && saved.units === 3 && saved.days.join() === '0,2' &&
      saved.start === '09:00' && saved.end === '10:30' && saved.room === 'Room 204', JSON.stringify(saved));
    check('form: modal closes after saving', !shown(a.$('class-modal')));
    check('view: one timetable block per day', a.d.querySelectorAll('#sched-timetable .sched-class').length === 2);
    check('view: summary counts classes and units', text(a.$('sched-summary')) === '1 class · 3 units', text(a.$('sched-summary')));
    check('view: times use the 12-hour clock', /9:00 AM – 10:30 AM/.test(text(a.$('sched-agenda'))));
    check('list: columns run course, start, end, room, units',
      [...a.$('sched-list-head').children].map(text).join('|') === 'Course name|Start time|End time|Room|Units|');
    check('list: values follow the same order', /CS 101.*9:00 AM.*10:30 AM.*Room 204.*Units ?3/.test(text(a.$('sched-list'))), text(a.$('sched-list')));

    a.w.openClassModal(saved.id);
    check('edit: form is prefilled', a.$('class-name').value === 'CS 101' &&
      a.d.querySelectorAll('.day-btn[aria-pressed="true"]').length === 2);
    check('edit: a class does not conflict with itself', !shown(a.$('class-conflict')));
    a.fill({ instructor: 'Prof. Cruz', days: [2] }); // clicking Wednesday again unselects it
    a.submit();
    check('edit: updates in place', a.classes().length === 1 && a.classes()[0].id === saved.id &&
      a.classes()[0].instructor === 'Prof. Cruz' && a.classes()[0].days.join() === '0', JSON.stringify(a.classes()));

    a.w.openClassModal();
    check('add: form is blank after an edit', a.$('class-name').value === '' && !a.d.querySelector('.day-btn[aria-pressed="true"]'));
    a.d.dispatchEvent(new a.w.KeyboardEvent('keydown', { key: 'Escape' }));
    check('add: Escape closes the form', !shown(a.$('class-modal')));

    const del = a.d.querySelector('#sched-list button[aria-label^="Delete"]');
    del.click();
    check('delete: the first press only asks', a.classes().length === 1 && text(del) === 'Delete?');
    del.click();
    check('delete: the second press deletes', a.classes().length === 0);
    check('no JS errors', a.errors.length === 0, a.errors.join(' | '));
  }

  // ---- Accent color ----
  {
    const a = await makeApp();
    ['CS 101', 'Math', 'cs 101 '].forEach((name, i) => { a.w.openClassModal(); a.fill({ ...CS, name, days: [i] }); a.submit(); });
    const shifts = [...a.d.querySelectorAll('#sched-list .sched-dot')].map(e => e.style.getPropertyValue('--shift').trim());
    check('color: the first course uses the accent color itself', shifts[0] === '0', shifts.join());
    check('color: another course gets another shade, the same course shares one', shifts[1] !== '0' && shifts[2] === '0', shifts.join());
    const accents = [...a.d.querySelectorAll('[data-accent-btn]')].map(b => b.dataset.accentBtn).filter(x => x !== 'midnight');
    check('color: every accent in Settings has a class color', accents.length > 0 &&
      accents.every(x => html.includes(`[data-accent="${x}"] { --accent-hue:`)), accents.join());
  }

  // ---- Time pickers ----
  {
    const a = await makeApp();
    a.w.openClassModal();
    const pick = (f, part, v) => a.d.querySelector(`#class-${f}-cs [data-part="${part}"][data-v="${v}"]`).click();
    const panel = f => a.d.querySelector(`#class-${f}-cs .cs-panel`);
    check('time: starts empty', text(a.$('class-start-btn')) === 'Select time');
    a.$('class-start-btn').click();
    pick('start', 'hour', 9);
    check('time: picking 9 gives 9:00 AM', a.$('class-start').value === '09:00' && text(a.$('class-start-btn')) === '9:00 AM');
    check('time: the menu stays open to pick minutes', shown(panel('start')));
    pick('start', 'minute', '30');
    check('time: minutes are applied', a.$('class-start').value === '09:30');
    a.$('class-end-btn').click();
    check('time: opening one menu closes the other', shown(panel('end')) && !shown(panel('start')));
    pick('end', 'hour', 1);
    check('time: the end time lands after the start', a.$('class-end').value === '13:00', a.$('class-end').value);
    pick('end', 'hour', 12);
    check('time: 12 PM is noon', a.$('class-end').value === '12:00', a.$('class-end').value);
    pick('end', 'period', 'AM');
    check('time: 12 AM is midnight', a.$('class-end').value === '00:00', a.$('class-end').value);
    const esc = () => a.d.dispatchEvent(new a.w.KeyboardEvent('keydown', { key: 'Escape' }));
    esc();
    check('time: Escape closes the menu but not the form', !shown(panel('end')) && shown(a.$('class-modal')));
    a.$('class-end-btn').click();
    a.$('class-modal-title').click();
    check('time: clicking elsewhere closes the menu', !shown(panel('end')));
    a.w.closeClassModal();
    a.w.openClassModal();
    check('time: a new class starts blank again', a.$('class-start').value === '' && text(a.$('class-start-btn')) === 'Select time');
    check('time: no JS errors', a.errors.length === 0, a.errors.join(' | '));
  }

  // ---- Conflicts ----
  {
    const a = await makeApp();
    const add = c => { a.w.openClassModal(); a.fill(c); const note = shown(a.$('class-conflict')) ? text(a.$('class-conflict')) : ''; a.submit(); return note; };
    add(CS);
    check('conflict: back-to-back classes are fine', add({ ...CS, name: 'Math', days: [0], start: '10:30', end: '12:00' }) === '');
    check('conflict: same time on another day is fine', add({ ...CS, name: 'PE', days: [1] }) === '');
    const note = add({ ...CS, name: 'Physics', days: [2, 3], start: '10:00', end: '11:00' });
    check('conflict: an overlap is named before saving', /CS 101 \(Wed/.test(note), note);
    check('conflict: it can still be saved', a.classes().length === 4);
    check('conflict: only the two clashing blocks are marked',
      a.d.querySelectorAll('#sched-timetable .is-conflict').length === 2, a.d.querySelectorAll('#sched-timetable .is-conflict').length);
    check('weekend: hidden until used', !/Saturday/.test(text(a.$('sched-timetable'))));
    add({ ...CS, name: 'NSTP', days: [5], start: '06:30', end: '07:30' });
    check('weekend: Saturday appears once it has a class', /Saturday/.test(text(a.$('sched-timetable'))) && !/Sunday/.test(text(a.$('sched-timetable'))));
    check('timetable stretches to early classes', /6 AM/.test(text(a.$('sched-timetable'))));
  }

  // ---- Day-before reminder ----
  {
    // CS 101 meets Monday and Wednesday. 2026-12-13 is a Sunday.
    const open = async (permission, remind) => {
      const a = await makeApp({ activeTab: 'schedule', schedule: { remind, classes: [{ id: 'c1', ...CS, units: 3 }] } });
      a.sent = [];
      a.w.Notification = function (title, o) { a.sent.push(`${title} | ${o.body}`); };
      a.w.Notification.permission = permission;
      a.w.Notification.requestPermission = async () => (a.w.Notification.permission = 'granted');
      a.w.localStorage.removeItem('scoregwa_reminded_on');
      a.at = (day, hour) => a.w.checkReminder(new a.w.Date(2026, 11, day, hour));
      return a;
    };
    const a = await open('granted', true);
    a.at(13, 17);
    check('remind: nothing before 6 PM', a.sent.length === 0);
    a.at(13, 18);
    check('remind: Sunday evening announces Monday', a.sent.join() === 'You have a class tomorrow | Monday: CS 101 at 9:00 AM', a.sent.join());
    a.at(13, 19);
    check('remind: only once a day', a.sent.length === 1);
    a.at(14, 20);
    check('remind: silent when tomorrow is free', a.sent.length === 1);
    check('remind: says so in the page', /No classes tomorrow/.test(text(a.$('sched-remind-status'))));
    a.at(15, 18);
    check('remind: reminds again before the next class day', a.sent.length === 2 && /Wednesday/.test(a.sent[1]), a.sent.join());

    const b = await open('granted', false);
    b.at(13, 18);
    check('remind: off by default and silent while off', b.sent.length === 0 && !b.$('sched-remind').checked);

    const c = await open('denied', true);
    c.at(13, 18);
    check('remind: falls back to the page when notifications are blocked',
      c.sent.length === 0 && /class tomorrow/.test(text(c.$('toast-message'))) && /blocked/.test(text(c.$('sched-remind-status'))));

    const e = await open('default', false);
    e.$('sched-remind').click();
    await sleep(20);
    check('remind: turning it on asks permission and is saved', e.w.Notification.permission === 'granted' &&
      JSON.parse(e.w.localStorage.getItem(STORAGE_KEY)).schedule.remind === true);
    check('remind: no JS errors', [a, b, c, e].every(x => x.errors.length === 0));

    const f = await makeApp();
    check('remind: hidden until there is a class', !shown(f.$('sched-reminder')));
  }

  // ---- Reminder inside a WebToApp APK ----
  {
    const a = await makeApp({ activeTab: 'schedule', schedule: { remind: true, classes: [{ id: 'c1', ...CS, units: 3 }] } });
    // Stands in for Android: an alarm is identified by the Java hash of "tag|time"; setting it again replaces it
    const javaHash = s => [...s].reduce((h, ch) => (Math.imul(h, 31) + ch.charCodeAt(0)) | 0, 0);
    const alarms = new Map();
    const shownNow = [];
    let permission = 'granted';
    let calls = 0;
    a.w.NativeBridge = {
      getNotificationPermissionState: () => permission,
      requestNotificationPermission: () => permission,
      openNotificationSettings: () => true,
      showWebNotification: (title, body) => { shownNow.push(`${title} | ${body}`); return true; },
      scheduleNotification: json => { const n = JSON.parse(json); calls++; alarms.set(javaHash(`${n.tag}|${n.triggerAt}`), n); return true; }
    };
    const now = new a.w.Date(2026, 11, 13, 12); // Sunday noon
    const soon = () => [...alarms.values()].filter(n => n.triggerAt < now.getTime() + 60 * 86400000).sort((x, y) => x.triggerAt - y.triggerAt);
    const days = () => [...new Set(soon().map(n => new Date(n.triggerAt).getDay()))].sort().join();
    a.w.checkReminder(now);
    check('apk: alarms are set only for the evenings before a class', days() === '0,2' && soon().length === 9, `${days()} x${soon().length}`);
    check('apk: the first one is tonight at 6 PM and names the class',
      soon()[0].triggerAt === new Date(2026, 11, 13, 18).getTime() && /Monday: CS 101/.test(soon()[0].body), JSON.stringify(soon()[0]));
    check('apk: the page says it works when closed', /even when ScoreGwa is closed/.test(text(a.$('sched-remind-status'))));
    calls = 0;
    a.w.checkReminder(now);
    check('apk: nothing is set twice', calls === 0, calls);
    a.w.checkReminder(new a.w.Date(2026, 11, 13, 19));
    check('apk: opening the app after the alarm does not remind again', shownNow.length === 0);

    a.w.eval("appState.schedule.classes[0].days = [2]");
    a.w.checkReminder(now);
    check('apk: dropping a class day removes its alarms', days() === '2', days());
    a.w.eval("appState.schedule.classes[0].days = [0, 2]");
    a.w.checkReminder(now);
    check('apk: adding it back sets them again', days() === '0,2' && soon().length === 9, `${days()} x${soon().length}`);
    a.w.eval("appState.schedule.remind = false");
    a.w.checkReminder(now);
    check('apk: turning reminders off removes every alarm', soon().length === 0, soon().length);
    permission = 'denied';
    a.w.eval("appState.schedule.remind = true");
    a.w.checkReminder(now);
    check('apk: nothing is set while notifications are off', soon().length === 0 && /phone settings/.test(text(a.$('sched-remind-status'))));
    check('apk: no JS errors', a.errors.length === 0, a.errors.join(' | '));
  }

  // ---- Unsafe or damaged data ----
  {
    const a = await makeApp({ activeTab: 'schedule', schedule: { classes: [
      { id: 'c1', name: '<img src=x onerror=boom()>', units: 3, days: [0], start: '09:00', end: '10:00', room: '"><b>x</b>' },
      { id: 'c2', name: 'Broken', days: 'Monday', start: '09:00', end: '10:00' },
      { id: 'c3', name: 'Backwards', units: 3, days: [1], start: '11:00', end: '10:00', room: 'A' },
      null
    ] } });
    check('data: markup in names is shown as text', !a.d.querySelector('#sched-view img, #sched-view b'));
    check('data: unusable entries are skipped', a.w.eval('appState.schedule.classes.length') === 1 && a.errors.length === 0, a.errors.join(' | '));
  }

  failures.forEach(f => console.log(f));
  console.log(`\n${passed} passed, ${failures.length} failed`);
  process.exit(failures.length ? 1 : 0);
})();
