// Checks that the full feature checklist is kept up to date with every build. Fails (exit 1) when:
//   - the checklist's version is not the app's version (apps/mobile/app.json)
//   - there is no release note docs/releases/<version>.md with its three parts filled in
//   - CHANGELOG.md has no section for this version
//   - a test file is missing from the checklist, or the checklist names a file that does not exist
//   - a server or browser test is not run by tests/regression/run.js
//   - (pull requests) the app or server changed but no test and not the checklist did
// Run:  node tests/regression/guard.js            (on a pull request: BASE_REF=main node ...)
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT = path.resolve(__dirname, '../..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const exists = (f) => fs.existsSync(path.join(ROOT, f));
const problems = [];
const fail = (msg) => { problems.push(msg); console.log(`FAIL  ${msg}`); };
const ok = (msg) => console.log(`PASS  ${msg}`);

const version = JSON.parse(read('apps/mobile/app.json')).expo.version;
const checklist = read('docs/REGRESSION_CHECKLIST.md');

// 1. The checklist is for this version.
const listed = /Checklist updated for version:\s*([\d.]+)/.exec(checklist)?.[1];
if (listed === version) ok(`checklist is for version ${version}`);
else fail(`docs/REGRESSION_CHECKLIST.md says "Checklist updated for version: ${listed ?? '?'}" but the app is ${version}. Review every row for what changed, then update that line.`);

// 2. A release note for this version, with its three parts filled in.
const notePath = `docs/releases/${version}.md`;
if (!exists(notePath)) fail(`no release note for ${version}: copy docs/RELEASE_NOTE_TEMPLATE.md to ${notePath} and fill it in`);
else {
  const note = read(notePath);
  for (const part of ['What changed', 'What was retested', 'What could be affected']) {
    const m = new RegExp(`^## ${part}\\s*\\n([\\s\\S]*?)(?=^## |$(?![\\s\\S]))`, 'm').exec(note);
    const body = (m?.[1] ?? '').replace(/<!--[\s\S]*?-->/g, '').trim();
    if (!m) fail(`${notePath} has no "## ${part}" part`);
    else if (!body || /\bTODO\b/.test(body)) fail(`${notePath}: "## ${part}" is still empty or says TODO`);
    else ok(`release note: "${part}" is filled in`);
  }
}

// 3. CHANGELOG has this version.
if (new RegExp(`^## ${version.replace(/\./g, '\\.')}\\b`, 'm').test(read('CHANGELOG.md'))) ok(`CHANGELOG.md has ${version}`);
else fail(`CHANGELOG.md has no "## ${version}" section`);

// 4. Every test file is on the checklist, and every file the checklist names exists.
const ls = (dir, re) => (exists(dir) ? fs.readdirSync(path.join(ROOT, dir)).filter((f) => re.test(f)).map((f) => `${dir}/${f}`) : []);
const testFiles = [
  ...ls('tests/api', /\.js$/), ...ls('tests/e2e', /\.js$/), ...ls('tests/android', /\.(js|ya?ml)$/),
  ...ls('tests/mobile', /\.js$/), ...ls('packages/core/test', /\.test\.ts$/), '.github/scripts/launch-test.sh',
];
for (const f of testFiles) {
  if (checklist.includes(`\`${f}\``)) ok(`on the checklist: ${f}`);
  else fail(`${f} is a test but is not on docs/REGRESSION_CHECKLIST.md: add a row saying which feature it checks`);
}
for (const f of new Set([...checklist.matchAll(/`((?:tests|packages|\.github)\/[^`\s]+\.(?:js|ts|ya?ml|sh))`/g)].map((m) => m[1]))) {
  if (!exists(f)) fail(`docs/REGRESSION_CHECKLIST.md names ${f}, which does not exist`);
}

// 5. Every server and browser test is run by the checklist runner.
const runner = read('tests/regression/run.js');
for (const f of [...ls('tests/api', /\.js$/), ...ls('tests/e2e', /\.js$/)]) {
  if (runner.includes(`'${f}'`)) ok(`run in CI: ${f}`);
  else fail(`${f} is not in tests/regression/run.js, so CI never runs it`);
}

// 6. On a pull request: a change to the app or server must come with a test or checklist change.
if (process.env.BASE_REF) {
  let changed = [];
  try { changed = execSync(`git diff --name-only origin/${process.env.BASE_REF}...HEAD`, { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean); }
  catch (e) { fail(`could not compare with ${process.env.BASE_REF}: ${e.message.split('\n')[0]}`); }
  const code = changed.filter((f) => /^(apps\/(mobile|web)\/(src|modules|plugins|app)\/|apps\/mobile\/app\.json|packages\/core\/src\/|server\/(api|db|powersync)\/)/.test(f));
  const tests = changed.filter((f) => /^(tests\/|packages\/core\/test\/|\.github\/scripts\/|docs\/REGRESSION_CHECKLIST\.md)/.test(f));
  if (!code.length) ok('this pull request does not change the app or server');
  else if (tests.length) ok(`app or server changed (${code.length} files) and so did the checks (${tests.join(', ')})`);
  else fail(`this pull request changes the app or server (${code.slice(0, 5).join(', ')}${code.length > 5 ? ', ...' : ''}) but no test and not docs/REGRESSION_CHECKLIST.md. Add checks for what changed, or, if no new check is needed, say why in the checklist row of that feature.`);
}

console.log(problems.length ? `\n${problems.length} problem(s): the checklist is not up to date.` : '\nThe checklist is up to date.');
if (process.env.GITHUB_STEP_SUMMARY) {
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Checklist is up to date?\n\n${problems.length ? problems.map((p) => `- **${p}**`).join('\n') : `Yes, for version ${version}.`}\n\n`);
}
process.exit(problems.length ? 1 : 0);
