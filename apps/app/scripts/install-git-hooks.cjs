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

function statIfPresent(file) {
  try {
    return fs.lstatSync(file);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

function copyWrappers(sourceDir, commonDir) {
  const destination = path.join(commonDir, 'family-story-hooks');
  const initialStat = statIfPresent(destination);
  if (initialStat && (initialStat.isSymbolicLink() || !initialStat.isDirectory())) return false;

  let temporary = fs.mkdtempSync(path.join(commonDir, '.family-story-hooks.tmp-'));
  let backup = null;
  try {
    fs.chmodSync(temporary, 0o755);
    for (const entry of fs.readdirSync(sourceDir, { withFileTypes: true })) {
      if (entry.name === 'README.md' || !entry.isFile()) continue;
      const source = path.join(sourceDir, entry.name);
      const target = path.join(temporary, entry.name);
      const flags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0);
      const sourceFd = fs.openSync(source, flags);
      try {
        if (!fs.fstatSync(sourceFd).isFile()) throw new Error('hook source is not a file');
        fs.writeFileSync(target, fs.readFileSync(sourceFd), { flag: 'wx', mode: 0o755 });
      } finally {
        fs.closeSync(sourceFd);
      }
      fs.chmodSync(target, 0o755);
    }

    const currentStat = statIfPresent(destination);
    if (currentStat && (currentStat.isSymbolicLink() || !currentStat.isDirectory())) return false;
    if (currentStat) {
      do {
        backup = path.join(
          commonDir,
          `.family-story-hooks.old-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`,
        );
      } while (statIfPresent(backup));
      fs.renameSync(destination, backup);
    }
    try {
      fs.renameSync(temporary, destination);
      temporary = null;
    } catch (error) {
      if (backup) {
        try {
          fs.renameSync(backup, destination);
          backup = null;
        } catch {
          // Preserve the original install error; cleanup below removes only temp data.
        }
      }
      throw error;
    }
    if (backup) {
      fs.rmSync(backup, { recursive: true, force: true });
      backup = null;
    }
    return true;
  } finally {
    if (temporary) fs.rmSync(temporary, { recursive: true, force: true });
    if (backup) fs.rmSync(backup, { recursive: true, force: true });
  }
}

function main() {
  if (process.env.CI || process.env.EAS_BUILD) return;

  const inside = runGit(['rev-parse', '--is-inside-work-tree'], process.cwd());
  if (!inside || inside.status !== 0 || inside.stdout.trim() !== 'true') return;

  const topResult = runGit(['rev-parse', '--show-toplevel'], process.cwd());
  if (!topResult || topResult.status !== 0 || !topResult.stdout.trim()) return;
  const top = path.resolve(topResult.stdout.trim());
  const sourceDir = path.join(top, 'scripts', 'git-hooks');
  const sourceStat = statIfPresent(sourceDir);
  if (!sourceStat || sourceStat.isSymbolicLink() || !sourceStat.isDirectory()) return;
  const prePushStat = statIfPresent(path.join(sourceDir, 'pre-push'));
  if (!prePushStat || prePushStat.isSymbolicLink() || !prePushStat.isFile()) return;

  const commonResult = runGit(
    ['rev-parse', '--path-format=absolute', '--git-common-dir'],
    top,
  );
  if (!commonResult || commonResult.status !== 0 || !commonResult.stdout.trim()) return;
  const commonDir = path.resolve(commonResult.stdout.trim());
  const hooksDir = path.join(commonDir, 'family-story-hooks');

  const configured = runGit(['config', '--get', 'core.hooksPath'], top);
  if (!configured || (configured.status !== 0 && configured.status !== 1)) return;

  if (!copyWrappers(sourceDir, commonDir)) {
    report(process.stderr, `Could not safely install Git hook wrappers at ${hooksDir}.`);
    return;
  }

  if (configured.status === 0) {
    const current = configured.stdout.trim();
    if (current === hooksDir) return;
    if (current === 'scripts/git-hooks') {
      const repaired = runGit(['config', 'core.hooksPath', hooksDir], top);
      if (repaired && repaired.status === 0) {
        report(process.stdout, `Repaired core.hooksPath to ${hooksDir}.`);
      }
      return;
    }
    report(
      process.stderr,
      `Left core.hooksPath unchanged; wrappers are at ${hooksDir}. To use them, run: git config core.hooksPath "${hooksDir}"`,
    );
    return;
  }

  const set = runGit(['config', 'core.hooksPath', hooksDir], top);
  if (set && set.status === 0) {
    report(process.stdout, `Set core.hooksPath to ${hooksDir}.`);
  }
}

try {
  main();
} catch {
  // Hook installation must never fail the package install.
}
process.exitCode = 0;
