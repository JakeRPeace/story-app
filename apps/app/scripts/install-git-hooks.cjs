const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

function runGit(args, cwd) {
  try {
    return spawnSync('git', args, { cwd, encoding: 'utf8' });
  } catch {
    return null;
  }
}

function report(stream, message) {
  try {
    stream.write(`${message}\n`);
  } catch {
    // Keep package installation non-failing, even if output is unavailable.
  }
}

function main() {
  if (process.env.CI || process.env.EAS_BUILD) return;

  const inside = runGit(['rev-parse', '--is-inside-work-tree'], process.cwd());
  if (!inside || inside.status !== 0 || inside.stdout.trim() !== 'true') return;

  const topResult = runGit(['rev-parse', '--show-toplevel'], process.cwd());
  if (!topResult || topResult.status !== 0 || !topResult.stdout.trim()) return;

  const top = path.resolve(topResult.stdout.trim());
  if (!fs.existsSync(path.join(top, 'scripts', 'git-hooks', 'pre-push'))) return;

  const configured = runGit(['config', '--get', 'core.hooksPath'], top);
  if (!configured) return;
  if (configured.status === 0) {
    if (configured.stdout.trim() === 'scripts/git-hooks') return;
    report(
      process.stderr,
      'Left core.hooksPath unchanged; to install manually, run: git config core.hooksPath scripts/git-hooks',
    );
    return;
  }
  if (configured.status !== 1) return;

  const set = runGit(['config', 'core.hooksPath', 'scripts/git-hooks'], top);
  if (set && set.status === 0) {
    report(process.stdout, 'Set core.hooksPath to scripts/git-hooks.');
  }
}

try {
  main();
} catch {
  // Hook installation must never fail the package install.
}
process.exitCode = 0;
