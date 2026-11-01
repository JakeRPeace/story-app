import { readFileSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(scriptDir, '../..');
const repoRoot = path.resolve(appRoot, '../..');
const specPath = process.argv[2] || path.resolve(repoRoot, '../../story-app-docs/behavior-test-spec.md');
const mappingPath = path.resolve(appRoot, 'e2e/ROW-MAPPING.md');
const spec = readFileSync(specPath, 'utf8');
const mapping = readFileSync(mappingPath, 'utf8');
const statuses = new Set(['automated', 'clock', 'web-limited', 'not built', 'doc-conflict', 'fixme', 'partial', 'dropped']);
const failures = [];

function firstCellRowIds(text) {
  return [...text.matchAll(/^\|\s*((?:DB|LIB|REC|PLY|TTL|EXP|INV|ORI|TRM|A11Y)-\d+[a-z]?)\s*\|/gm)]
    .map((match) => match[1]);
}

function parseMappingRows(text) {
  const lines = text.split(/\r?\n/);
  const headerIndex = lines.findIndex((line) => line.startsWith('| Row |'));
  if (headerIndex < 0) throw new Error('ROW-MAPPING table header is missing.');
  const rows = [];
  for (const line of lines.slice(headerIndex + 1)) {
    if (!line.startsWith('|')) break;
    if (/^\|\s*-/.test(line)) continue;
    const cells = line.split('|').slice(1, -1).map((cell) => cell.trim());
    if (cells.length !== 6) throw new Error(`Expected 6 mapping columns, found ${cells.length}: ${line}`);
    rows.push({ id: cells[0], files: cells[2], titles: cells[3], status: cells[4] });
  }
  return rows;
}

function readTestCases(source, file) {
  const declarations = [...source.matchAll(/\btest\s*\(\s*(['"])((?:\\.|[\s\S])*?)\1\s*,/g)];
  return declarations.map((match, index) => {
    const start = match.index;
    const end = declarations[index + 1]?.index ?? source.length;
    const block = source.slice(start, end);
    const optionText = block.slice(0, Math.min(block.indexOf('async') < 0 ? 800 : block.indexOf('async'), 800));
    const tagMatch = optionText.match(/\btag\s*:\s*\[([^\]]*)\]/);
    const tags = tagMatch
      ? [...tagMatch[1].matchAll(/['"]@((?:DB|LIB|REC|PLY|TTL|EXP|INV|ORI|TRM|A11Y)-\d+[a-z]?)['"]/g)].map((item) => item[1])
      : [];
    return {
      file,
      title: match[2].replace(/\\(['"\\])/g, '$1'),
      block,
      tags,
    };
  });
}

function directiveCount(cases, pattern) {
  return cases.reduce((total, item) => total + [...item.block.matchAll(pattern)].length, 0);
}

const sourceIds = firstCellRowIds(spec);
const rows = parseMappingRows(mapping);
const sourceSet = new Set(sourceIds);
const mappedIds = rows.map((row) => row.id);
const mappedSet = new Set(mappedIds);
if (sourceIds.length !== 131) failures.push(`Expected 131 source rows; found ${sourceIds.length}.`);
for (const id of sourceSet) {
  const count = sourceIds.filter((candidate) => candidate === id).length;
  if (count !== 1) failures.push(`${id} appears ${count} times in the spec tables.`);
  if (!mappedSet.has(id)) failures.push(`${id} is missing from ROW-MAPPING.`);
}
for (const id of mappedSet) {
  const count = mappedIds.filter((candidate) => candidate === id).length;
  if (count !== 1) failures.push(`${id} appears ${count} times in ROW-MAPPING.`);
  if (!sourceSet.has(id)) failures.push(`${id} is not a source spec row.`);
}
if (rows.length !== 131) failures.push(`Expected 131 mapping rows; found ${rows.length}.`);
if (/\(planned\)/i.test(mapping)) failures.push('ROW-MAPPING still contains a (planned) entry.');

const specFiles = (await readdir(path.resolve(appRoot, 'e2e'))).filter((file) => file.endsWith('.spec.ts')).sort();
const cases = [];
const casesByFile = new Map();
for (const file of specFiles) {
  const fileCases = readTestCases(readFileSync(path.resolve(appRoot, 'e2e', file), 'utf8'), `e2e/${file}`);
  cases.push(...fileCases);
  casesByFile.set(`e2e/${file}`, fileCases);
}
const casesByTitle = new Map(cases.map((item) => [`${item.file}\n${item.title}`, item]));

for (const row of rows) {
  if (!statuses.has(row.status)) failures.push(`${row.id} has invalid status "${row.status}".`);
  if (row.status === 'dropped') {
    if (row.files !== '—' || row.titles !== '—') failures.push(`${row.id} is dropped but still maps a test file or title.`);
    if (cases.some((item) => item.tags.includes(row.id))) failures.push(`${row.id} is dropped but a Playwright test is still tagged for it.`);
    continue;
  }
  const files = row.files.split(';').map((file) => file.trim()).filter(Boolean);
  const titles = row.titles.split(/<br\s*\/?>/i).map((title) => title.trim()).filter(Boolean);
  if (!files.length || files.some((file) => file === '—')) failures.push(`${row.id} has no test file.`);
  if (!titles.length || titles.some((title) => title === '—')) failures.push(`${row.id} has no exact test title.`);
  const mappedCases = [];
  for (const title of titles) {
    const matches = files.map((file) => casesByTitle.get(`${file}\n${title}`)).filter(Boolean);
    if (!matches.length) {
      failures.push(`${row.id} maps to a title not found in its listed test file(s): ${title}`);
      continue;
    }
    const tagged = matches.find((item) => item.tags.includes(row.id));
    if (!tagged) failures.push(`${row.id} title lacks the matching Playwright tag: ${title}`);
    else mappedCases.push(tagged);
    if (!/^(?:DB|LIB|REC|PLY|TTL|EXP|INV|ORI|TRM|A11Y)-\d+[a-z]?(?::| )/.test(title)) {
      failures.push(`${row.id} title must start with a spec row ID: ${title}`);
    }
  }
  const blocks = mappedCases.map((item) => item.block).join('\n');
  if (row.status === 'fixme' && !/\btest\.fixme\(true\s*,/.test(blocks)) failures.push(`${row.id} is fixme in the map but has no test.fixme reason.`);
  if (row.status === 'not built' && !/\btest\.skip\(true\s*,/.test(blocks)) failures.push(`${row.id} is not built but has no test.skip reason.`);
  if (row.status === 'web-limited' && !/\btest\.skip\(true\s*,/.test(blocks) && !/type:\s*['"]web-limited['"]/.test(blocks)) {
    failures.push(`${row.id} is web-limited but has neither test.skip nor a web-limited annotation.`);
  }
  if (row.status === 'clock' && !/page\.clock\./.test(blocks)) failures.push(`${row.id} is clock status but has no page.clock call.`);
  if (row.status === 'doc-conflict' && !/type:\s*['"]doc-conflict['"]|annotations\.push\(\{\s*type:\s*['"]doc-conflict['"]/.test(blocks)) {
    failures.push(`${row.id} is doc-conflict but has no matching annotation.`);
  }
  if (row.status === 'partial' && !/\btest\.fail\(|\btest\.fixme\(true\s*,/.test(blocks)) {
    failures.push(`${row.id} is partial but has no test.fail or test.fixme annotation.`);
  }
  if (row.status === 'automated' && /\btest\.fixme\(true\s*,/.test(blocks)) failures.push(`${row.id} has an open fixme but is marked automated.`);
}

for (const item of cases) {
  for (const id of item.tags) {
    if (!mappedSet.has(id)) failures.push(`${item.title} is tagged ${id}, which is absent from ROW-MAPPING.`);
    else if (!rows.find((row) => row.id === id)?.titles.split(/<br\s*\/?>/i).map((title) => title.trim()).includes(item.title)) {
      failures.push(`${item.title} is tagged ${id} but is missing from that mapping row.`);
    }
  }
}

const counts = new Map([...statuses].map((status) => [status, rows.filter((row) => row.status === status).length]));
const summarySection = mapping.split('## Counts summary')[1]?.split('## Rows needing Garnet')[0] ?? '';
for (const [status, count] of counts) {
  if (!new RegExp(`\\|\\s*${status.replace(' ', '\\s+')}\\s*\\|\\s*${count}\\s*\\|`).test(summarySection)) {
    failures.push(`Counts summary does not report ${status}=${count}.`);
  }
}

const skipCount = directiveCount(cases, /\btest\.skip\(true\s*,/g);
const fixmeCount = directiveCount(cases, /\btest\.fixme\(true\s*,/g);
const failCount = directiveCount(cases, /\btest\.fail\(/g);
const expectedSkipped = skipCount + fixmeCount;
if (!summarySection.includes(`test.skip\` = ${skipCount}`)) failures.push(`Counts summary does not report test.skip=${skipCount}.`);
if (!summarySection.includes(`test.fixme\` = ${fixmeCount}`)) failures.push(`Counts summary does not report test.fixme=${fixmeCount}.`);
if (!summarySection.includes(`test.fail\` = ${failCount}`)) failures.push(`Counts summary does not report test.fail=${failCount}.`);
if (!summarySection.includes(`expected skipped outcomes (\`test.skip\` + \`test.fixme\`) = ${expectedSkipped}`)) {
  failures.push(`Counts summary does not report ${expectedSkipped} expected skipped outcomes.`);
}

const requiredReasons = [
  'Awaiting Jake: restore is offered only immediately after removal despite the 30-day copy, and restore errors in local mode.',
  "Awaiting Jake: a Parent's drafts expire on day 14 with no warning.",
  'Awaiting Jake: the owner Parent gets Remove but not Delete.',
  'Pending PR #79: new draft expiry copy ("This draft will be deleted in {n} days. Finish your Story to keep it.", Finish Story button, "Deleted in {n} days" row label) is not on master yet.',
  'Needs server change: final self-invite copy is not returned by the server yet.',
  "Vivi's PR: malformed Story ID on Supabase should show not-found.",
  "Vivi's PR: no-clip card needs body copy and one action; assert presence only, no copy.",
  'Vivi\'s PR: failed sign-out shows “We couldn’t sign you out. Try again.” and still clears the pending invitation.',
  "Vivi's PR: unknown Bookshelf while signed in should show not-found.",
];
const allTestsText = specFiles.map((file) => readFileSync(path.resolve(appRoot, 'e2e', file), 'utf8')).join('\n');
for (const reason of requiredReasons) if (!allTestsText.includes(reason)) failures.push(`Required fixme text is missing: ${reason}`);
if (!/annotation:\s*\{\s*type:\s*['"]app-bug['"]/.test(allTestsText) || !/\btest\.fail\(/.test(allTestsText)) {
  failures.push('The known app-bug test.fail and app-bug annotation are missing.');
}

if (failures.length) {
  console.error('ROW-MAPPING check failed:');
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log(`ROW-MAPPING check passed: ${rows.length} source rows, exact tagged test titles, and status annotations match.`);
  console.log(`Statuses: ${[...counts].map(([status, count]) => `${status}=${count}`).join(', ')}.`);
  console.log(`Directives: test.skip=${skipCount}, test.fixme=${fixmeCount}, test.fail=${failCount}; expected skipped outcomes=${expectedSkipped}.`);
}
