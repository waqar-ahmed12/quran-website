// Every check in one command (docs/architecture/10-roadmap.md, phase A). The same command runs on GitHub on every push.
//
//   node tools/check-all.js
//
// Runs each tools/*-check.js (the lessons, and the links between the notes), tools/scroll-sim/checks.js and the
// server's tests, several at once, and prints one line each as they finish. A failed one also prints the end of its
// output. The exit code is the number that failed.

const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.join(__dirname, '..');
const jobs = [
  ...fs.readdirSync(__dirname).filter((f) => f.endsWith('-check.js')).sort().map((f) => [f, [path.join('tools', f)]]),
  ['scroll-sim/checks.js', [path.join('tools', 'scroll-sim', 'checks.js')]],
  ['server tests', ['--test', 'server/test/*.test.js']],
];

const run = ([name, args]) => new Promise((resolve) => {
  const started = Date.now();
  execFile(process.execPath, args, { cwd: root, maxBuffer: 64 * 1024 * 1024 }, (err, stdout, stderr) => {
    resolve({ name, ok: !err, seconds: (Date.now() - started) / 1000, out: `${stdout}${stderr}` });
  });
});

(async () => {
  const started = Date.now();
  const queue = [...jobs];
  let failed = 0;
  const worker = async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const r = await run(job);
      console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}  (${r.seconds.toFixed(1)} s)`);
      if (!r.ok) {
        failed += 1;
        console.log(r.out.trimEnd().split('\n').slice(-30).map((line) => `      ${line}`).join('\n'));
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(2, os.availableParallelism() - 1) }, worker));
  const total = ((Date.now() - started) / 1000).toFixed(0);
  console.log(failed ? `\n${failed} of ${jobs.length} FAILED (${total} s).` : `\nAll ${jobs.length} passed (${total} s).`);
  process.exitCode = failed;
})();
