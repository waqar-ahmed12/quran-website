// Checks that every [[link]] in the notes (.md) and the boards (.canvas) opens something, so the Obsidian graph never
// has a dead link (docs/architecture/09-testing.md, phase A).
//
//   node tools/links-check.js
//
// A link resolves the way Obsidian resolves it: the path from the vault's root, or the end of a path, with or without
// ".md", in any case. Only files git would keep are counted (git-ignored folders don't exist on GitHub), and links
// inside `code` are examples, not links. Prints PASS or FAIL per check; the exit code is the number that failed.

const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
let failed = 0;
const check = (ok, what) => {
  if (!ok) failed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`);
};

const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root })
  .toString('utf8').split('\0').filter((f) => f && fs.existsSync(path.join(root, f)));
const known = files.map((f) => f.toLowerCase());
const opens = (target) => {
  const t = target.trim().toLowerCase();
  return !t || known.some((f) => f === t || f === `${t}.md` || f.endsWith(`/${t}`) || f.endsWith(`/${t}.md`));
};

let links = 0;
let dead = 0;
for (const file of files.filter((f) => /\.(md|canvas)$/.test(f))) {
  const text = fs.readFileSync(path.join(root, file), 'utf8').replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
  for (const [, inner] of text.matchAll(/\[\[([^\]]+?)\]\]/g)) {
    links += 1;
    // [[path#heading|shown text]]; inside a table the bar is written \| , which leaves a backslash on the path.
    const target = inner.split('|')[0].replace(/\\$/, '').split('#')[0];
    if (!opens(target)) {
      dead += 1;
      check(false, `${file}: [[${inner}]] opens nothing`);
    }
  }
}
check(links > 0, `the notes have links to check (${links} found)`);
if (!dead) check(true, `every link opens a note or file (${links} links)`);

console.log(failed === 0 ? '\nAll checks passed.' : `\n${failed} check(s) FAILED.`);
process.exitCode = failed;
