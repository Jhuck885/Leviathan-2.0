/**
 * Vitest reporter: print each failed test's error the moment it fails, plus one line naming the
 * machine (CPUs, Chrome, poppler). The default reporter only prints errors in the end summary,
 * so a CI run cut off by its time limit showed which tests failed but never why.
 */
import { existsSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import type { Reporter, TestCase } from 'vitest/node';

const CHROMES = [process.env.CHROME_BIN, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium'];

export default class FailuresAsTheyHappen implements Reporter {
  onInit() {
    const chrome = CHROMES.find((p) => !!p && existsSync(p)) || 'none';
    const poppler = existsSync('/usr/bin/pdftotext') ? 'yes' : 'no';
    console.log(`[test machine] cpus=${availableParallelism()} chrome=${chrome} poppler=${poppler} CI=${process.env.CI || ''}`);
  }

  onTestCaseResult(test: TestCase) {
    const result = test.result();
    if (result.state !== 'failed') return;
    const where = `${test.module.relativeModuleId} > ${test.fullName}`;
    const why = (result.errors || []).map((e) => (e.stack || e.message || String(e)).split('\n').slice(0, 8).join('\n'));
    console.log(`\n[failed now] ${where}\n${why.join('\n---\n')}\n`);
  }
}
