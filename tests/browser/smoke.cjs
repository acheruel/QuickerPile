// Smoke test of the portable page in a real browser: it starts, every tab and
// menu works, an edit and undo reach the engine, both languages, no error.
//
//   python build_portable.py
//   npm install --no-save playwright && npx playwright install chromium
//   node tests/browser/smoke.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');

const ROOT = path.resolve(__dirname, '../..');
const PAGE = fs.readdirSync(ROOT).find(name => /^QuickerPile-v.*\.html$/.test(name));

async function main() {
  assert.ok(PAGE, 'build the portable page first');
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'quickerpile-'));
  const browser = await chromium.launch();
  const context = await browser.newContext({viewport: {width: 1500, height: 1000}, locale: 'fr-CA'});
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => ['error', 'warning'].includes(m.type()) && errors.push(m.text()));
  page.on('request', r => r.url().startsWith('http') && errors.push(`network request: ${r.url()}`));
  const step = async (name, run) => {
    await run();
    assert.deepEqual(errors, [], name);
    console.log('ok', name);
  };
  const settled = async () => {
    await page.waitForTimeout(300); // the wait before an analysis starts
    await page.waitForFunction(() => !running && (!check().ok || casesReady()) && (mesh || !result), null, {timeout: 15000});
  };
  const head = () => page.textContent('.metric:first-child .metric-value');
  const menu = async (index, id) => {
    await page.click(`.project-actions .qb-menu:nth-child(${index}) .menu-button`);
    await page.click(id);
  };
  const save = async id => {
    const [file] = await Promise.all([page.waitForEvent('download'), menu(1, id)]);
    const target = path.join(folder, file.suggestedFilename());
    await file.saveAs(target);
    return target;
  };

  await step('start in French with results', async () => {
    await page.goto(pathToFileURL(path.join(ROOT, PAGE)).href);
    await settled();
    assert.match(await head(), /^4,71 mm/);
    assert.equal(await page.locator('#profiles .plot').count(), 6);
  });

  await step('edit, calculation in a field, undo and redo', async () => {
    await page.fill('[data-path="D"]', '0,5*2');
    await page.keyboard.press('Enter');
    await settled();
    assert.equal(await page.inputValue('[data-path="D"]'), '1');
    const edited = await head();
    assert.notEqual(edited, '4,71 mm');
    assert.match(await page.textContent('#dirty-state'), /non enregistré/);
    await page.keyboard.press('Control+z');
    await settled();
    assert.match(await head(), /^4,71 mm/);
    await page.keyboard.press('Control+y');
    await settled();
    assert.equal(await head(), edited);
    await page.click('#undo');
    await settled();
  });

  await step('invalid number: message, no result, then recovery', async () => {
    await page.fill('[data-path="L"]', '');
    await settled();
    assert.ok(await page.isVisible('#error'));
    assert.match(await head(), /^–/);
    await page.fill('[data-path="L"]', '20');
    await settled();
    assert.ok(!(await page.isVisible('#error')));
    assert.equal(await page.evaluate(() => project.layers.at(-1).bottom), 20);
    // A pile that ends above the last layer keeps the whole borehole.
    await page.fill('[data-path="L"]', '5');
    await settled();
    assert.ok(await page.evaluate(() => result && project.layers.length === 2));
    await page.click('#undo');
    await settled();
    await page.click('#undo');
    await settled();
  });

  await step('soil: every law, added and deleted layers', async () => {
    await page.click('[data-panel="soil"]');
    for (const law of ['stiff_clay', 'weak_rock', 'linear', 'user', 'clay']) {
      await page.selectOption('[data-path="layers.0.type"]', law);
      await settled();
      assert.notEqual(await head(), '– mm', law);
    }
    // The average α cannot be computed for a clay over a sand: the page asks for it.
    await page.selectOption('[data-path="layers.0.type"]', 'iso_clay');
    await settled();
    assert.match(await page.textContent('#error'), /α moyen à saisir/);
    await page.fill('[data-path="layers.0.alphaAvg"]', '0,6');
    await settled();
    assert.ok(await page.evaluate(() => result));
    await page.selectOption('[data-path="layers.0.type"]', 'clay');
    await page.click('[data-action="add-layer"]');
    await settled();
    assert.equal(await page.locator('[data-action="delete-layer"]').count(), 3);
    await page.click('[data-action="delete-layer"] >> nth=2');
    await settled();
    assert.match(await head(), /^4,71 mm/);
  });

  await step('loads: cases, imposed head, soil movement, distributed load', async () => {
    await page.click('[data-panel="cases"]');
    await page.click('[data-case="1"]');
    await settled();
    assert.match(await page.textContent('#checks'), /Réaction M en tête/);
    await page.click('[data-action="add-case"]');
    await settled();
    assert.equal(await page.locator('[data-case]').count(), 4);
    await page.selectOption('[data-path="cases.3.head"]', 'clamped');
    await settled();
    assert.match(await head(), /^5,00 mm/);
    await page.click('[data-action="add-load"][data-index="3"]');
    await page.click('[data-action="add-motion"][data-index="3"]');
    await settled();
    await page.fill('[data-pairs="cases.3.soilMovement"]', '0\t20\n6 10,5\n16;0');
    await settled();
    assert.deepEqual(await page.evaluate(() => project.cases[3].soilMovement), [[0, 0.02], [6, 0.0105], [16, 0]]);
    await page.click('[data-action="delete-case"][data-index="3"]');
    await settled();
  });

  await step('sections: reinforced concrete, HP and notices', async () => {
    await page.click('[data-panel="pile"]');
    assert.match(await page.textContent('.section-summary'), /Mr = 632/);
    await page.fill('[data-path="bars"]', '8');
    await settled();
    assert.doesNotMatch(await page.textContent('.section-summary'), /Mr = 632/);
    await page.selectOption('[data-path="section"]', 'hp');
    await settled();
    assert.equal(await page.evaluate(() => project.D), 0.31);
    assert.match(await page.textContent('#notices'), /10 % de D/);
    await page.selectOption('[data-path="section"]', 'solid');
    await settled();
    assert.ok(await page.evaluate(() => result && !result.section?.limit));
  });

  await step('group multipliers', async () => {
    await page.click('[data-group="group"] > summary');
    await page.selectOption('[data-path="group.row"]', '2');
    await settled();
    assert.match(await page.textContent('#checks'), /Multiplicateur de groupe/);
    await page.fill('[data-path="group.spacing"]', '0,1');
    await settled();
    assert.ok(await page.isVisible('#error'));
    await page.click('#undo');
    await page.selectOption('[data-path="group.row"]', 'none');
    await settled();
    assert.equal(await page.evaluate(() => project.group), undefined);
  });

  await step('all cases: table, envelope, back to one case', async () => {
    await page.click('[data-view="cases"]');
    assert.equal(await page.locator('.case-table tbody tr').count(), 3);
    assert.equal(await page.locator('.envelope').count(), 5);
    await page.click('.case-table [data-case="2"]');
    assert.ok(await page.isVisible('#diagrams-view'));
    assert.equal(await page.evaluate(() => caseIndex), 2);
  });

  await step('stiffness: moment-curvature law and segments', async () => {
    await page.click('[data-panel="pile"]');
    await page.click('[data-group="stiffness"] > summary');
    await page.click('[data-action="enable-bending"]');
    await settled();
    assert.ok(await page.evaluate(() => result));
    await page.click('[data-action="clear-bending"]');
    await page.click('[data-action="enable-sections"]');
    await settled();
    await page.click('[data-action="clear-sections"]');
    await settled();
  });

  await step('result views and method', async () => {
    await page.click('[data-view="curves"]');
    await page.fill('#inspect-depth', '4,5');
    assert.ok(await page.isVisible('.py-plot'));
    await page.click('[data-view="table"]');
    await page.click('tr[data-station="5"]');
    assert.notEqual(await page.inputValue('#station'), '0');
    const box = await page.locator('[data-plot="M"]').boundingBox();
    await page.mouse.move(box.x + 40, box.y + box.height / 2);
    await page.waitForTimeout(100);
    assert.match(await page.inputValue('#station'), /^7,/);
    await page.click('#method-open');
    assert.ok(await page.isVisible('#method-view'));
    await page.keyboard.press('Escape');
    await page.click('#panel-toggle');
    await page.click('#panel-toggle');
  });

  await step('save, exports, and open again', async () => {
    const report = fs.readFileSync(await save('#report'), 'utf8');
    assert.match(report, /Valeurs préliminaires/);
    assert.match(report, /Synthèse des cas/);
    assert.equal(report.match(/<h2>Stations/g).length, 3);
    assert.match(fs.readFileSync(await save('#export-csv'), 'utf8'), /^\ufeffcas;z_m/);
    assert.match(fs.readFileSync(await save('#export-springs'), 'utf8'), /mobilisé/);
    const file = await save('#save-project');
    assert.equal(await page.textContent('#dirty-state'), '');
    await page.setInputFiles('#project-file', file);
    await settled();
    assert.ok(await page.evaluate(() => result && !opened));
    await page.setInputFiles('#project-file', path.join(ROOT, 'LICENSE'));
    await page.waitForSelector('#error:not(.hidden)');
  });

  await step('every example, in English, with the unsaved changes dialog', async () => {
    await page.click('[data-lang="en"]');
    const ids = await page.evaluate(() => EXAMPLES.map(e => e.id));
    for (const id of ids) {
      await menu(2, `[data-example="${id}"]`);
      await settled();
      assert.ok(await page.evaluate(() => result && mesh.max < 1), id);
    }
    await page.fill('#project-name', 'Changed');
    await settled();
    await menu(2, '[data-example="default"]');
    await page.click('#replace-dialog button[value="cancel"]');
    assert.equal(await page.inputValue('#project-name'), 'Changed');
    await page.click('#reset');
    await page.click('#replace-dialog button[value="discard"]');
    await settled();
    assert.equal(await page.inputValue('#project-name'), 'Pile in clay and sand');
  });

  await step('no French left in the English page', async () => {
    for (const panel of ['pile', 'soil', 'cases', 'options']) {
      await page.click(`[data-panel="${panel}"]`);
      const text = await page.evaluate(() => document.body.innerText);
      assert.doesNotMatch(text, /[éèàçêî](?!ruel)|Couche|Longueur|Profondeur/, panel);
    }
  });

  await step('unsaved work is offered again after a reload', async () => {
    await page.fill('#project-name', 'Kept');
    await settled();
    page.once('dialog', dialog => dialog.accept());
    await page.reload();
    await settled();
    assert.ok(await page.isVisible('#restore-bar'));
    await page.click('#restore-do');
    await settled();
    assert.equal(await page.inputValue('#project-name'), 'Kept');
    assert.ok(!(await page.isVisible('#restore-bar')));
  });

  await step('phone: no horizontal scroll', async () => {
    await page.setViewportSize({width: 390, height: 844});
    await page.waitForTimeout(300);
    assert.ok((await page.evaluate(() => document.documentElement.scrollWidth)) <= 390);
  });

  await browser.close();
  fs.rmSync(folder, {recursive: true, force: true});
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
