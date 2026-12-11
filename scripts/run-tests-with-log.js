const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const logsDir = path.resolve(__dirname, '..', 'logs');
fs.mkdirSync(logsDir, { recursive: true });
const logFile = path.join(logsDir, 'test-unit.log');

const startedAt = new Date().toISOString();
const jestBin = path.resolve(__dirname, '..', 'node_modules', 'jest', 'bin', 'jest.js');

const result = spawnSync(process.execPath, [jestBin, '--config', 'jest.config.js'], {
  cwd: path.resolve(__dirname, '..'),
  encoding: 'utf8',
  env: { ...process.env, FORCE_COLOR: '0' },
});

const stdout = result.stdout || '';
const stderr = result.stderr || '';
if (stdout) process.stdout.write(stdout);
if (stderr) process.stderr.write(stderr);

const finishedAt = new Date().toISOString();
const header = [
  `=== Mercora API Unit Test Run ===`,
  `Started:  ${startedAt}`,
  `Finished: ${finishedAt}`,
  `ExitCode: ${result.status ?? 1}`,
  `==================================`,
  '',
].join('\n');

fs.writeFileSync(logFile, `${header}${stdout}\n${stderr}`, 'utf8');
console.log(`\n[TestLog] Saved test log to ${logFile}`);

process.exit(result.status ?? 1);
