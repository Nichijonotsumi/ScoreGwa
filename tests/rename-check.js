/**
 * Upgrade check: saves made as AcadCalc must reach ScoreGwa, and never replace newer work.
 *
 *   npm run test:rename                 # tests the repo's index.html
 *   node tests/rename-check.js <file>   # test any other copy
 *
 * exit 0 = every check passed.
 */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const APP = process.argv[2] || path.join(__dirname, '..', 'index.html');
const html = fs.readFileSync(APP, 'utf8');
const OLD = 'acadcalc_state_v3';
const NEW = 'scoregwa_state_v3';

let passed = 0;
const failures = [];
function check(name, cond, extra) {
  if (cond) { passed++; console.log('PASS  ' + name); }
  else failures.push('FAIL  ' + name + (extra !== undefined && extra !== '' ? `  [${extra}]` : ''));
}

// Open the app on top of the given localStorage contents
async function open(storage, page = html) {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => { if (!/Not implemented/.test(String(e.message))) errors.push(String(e.message)); });
  const { window: w } = new JSDOM(page, {
    url: 'http://localhost/', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.tailwind = { config: null };
      Object.entries(storage).forEach(([k, v]) => win.localStorage.setItem(k, v));
    }
  });
  await new Promise(r => setTimeout(r, 200));
  return {
    w, errors,
    grades: () => w.eval('appState.gwa.subjects.map(s => s.grade)').join(),
    toast: () => w.document.getElementById('toast-message').textContent,
    dump: () => Object.fromEntries(Object.keys(w.localStorage).map(k => [k, w.localStorage.getItem(k)]))
  };
}

(async () => {
  // A realistic old save: work entered in the app, stored under the old names
  const maker = await open({});
  const blank = maker.dump();
  maker.w.eval(`
    appState.gwa.subjects[0].grade = 1.25;
    createFolder('Sem 1 2025');
    saveSubjectInto(appState.semesters[0].subjects[0].id, appState.folders[0].id);
    delete appState.schedule;
  `);
  maker.w.saveState();
  const oldSave = maker.dump()[NEW];
  const restored = a => a.grades() === '1.25,,' && a.w.eval('appState.folders.length') === 1;

  const a = await open({ [OLD]: oldSave, acadcalc_theme: 'light' });
  check('old save is restored when ScoreGwa was never opened', restored(a), a.grades());
  check('the user is told', /AcadCalc data was restored/.test(a.toast()), a.toast());
  check('the theme comes along', !a.w.document.documentElement.classList.contains('dark'));
  check('the old save is left untouched', a.dump()[OLD] === oldSave);
  check('no JS errors', a.errors.length === 0, a.errors.join(' | '));

  const b2 = await open(a.dump());
  check('it stays restored on the next visit, without repeating the message', restored(b2) && !/restored/.test(b2.toast()));
  b2.w.eval('resetAllData(); appState.folders = []; saveState()');
  const b3 = await open(b2.dump());
  check('Reset Defaults is not undone by the old save', b3.grades() === ',,', b3.grades());

  // The renamed app was already opened, which stored a blank save. `checked` belongs to this fix, so drop it.
  const opened = { ...blank };
  delete opened.scoregwa_old_data_checked;
  const c = await open({ ...opened, [OLD]: oldSave });
  check('old save replaces a blank ScoreGwa save', restored(c), c.grades());

  const twice = (await open(opened)).dump();
  delete twice.scoregwa_old_data_checked;
  check('a blank save still counts as blank after several visits', restored(await open({ ...twice, [OLD]: oldSave })));

  const withClass = JSON.parse(opened[NEW]);
  withClass.schedule = { classes: [{ id: 'c1', name: 'CS 101', units: 3, days: [0], start: '09:00', end: '10:00', room: 'A', instructor: '' }] };
  const d = await open({ [NEW]: JSON.stringify(withClass), [OLD]: oldSave });
  check('classes added since the rename are kept', restored(d) && d.w.eval('appState.schedule.classes.length') === 1);

  // Newer work always wins
  for (const [label, edit] of [
    ['a GWA grade', s => { s.gwa.subjects[1].grade = 2; }],
    ['a renamed subject', s => { s.semesters[0].subjects[0].name = 'Calculus'; }],
    ['an assessment score', s => { s.semesters[0].subjects[0].quizzes[0].score = 5; }],
    ['a Score Calculator entry', s => { s.passing.total = 50; }]
  ]) {
    const s = JSON.parse(opened[NEW]);
    edit(s);
    const e = await open({ [NEW]: JSON.stringify(s), [OLD]: oldSave });
    check(`newer work is not overwritten: ${label}`, !restored(e) && e.dump()[OLD] === oldSave);
  }

  const f = await open({ [OLD]: '{"broken":' });
  check('an unreadable old save is set aside with a warning, not claimed as restored',
    !!f.dump().scoregwa_state_v3_unreadable && !/restored/.test(f.toast()) && f.errors.length === 0);

  const g = await open({});
  check('a brand-new user sees no message', !/restored/.test(g.toast()));

  failures.forEach(x => console.log(x));
  console.log(`\n${passed} passed, ${failures.length} failed`);
  process.exit(failures.length ? 1 : 0);
})();
