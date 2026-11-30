'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { isCapturableCorrection } = require('../../scripts/memory/instincts.js');

/**
 * Why this file exists.
 *
 * capture-correction fed arbitrary transcript text into captureFromCorrection,
 * so a <pasted_content> block (a Daisy security report) became a "learned
 * instinct" and was re-injected into every SessionStart — polluting recall and
 * bloating context. isCapturableCorrection rejects anything that is not a crisp,
 * short rule.
 */

test('rejects pasted-content / reminders / notifications', () => {
  for (const noise of [
    '<pasted_content id="97d7"> Shofiqul — Installed 2.31.8 from npm ...',
    'pasted_content id=97d7 big report body here',
    '<system-reminder> Contents of CLAUDE.md ... </system-reminder>',
    '[SYSTEM NOTIFICATION - NOT USER INPUT] background task event',
    '{"hook_event_name":"PreCompact"}',
  ]) {
    assert.equal(isCapturableCorrection(noise), false, `should reject: ${noise.slice(0, 40)}`);
  }
});

test('rejects over-long and multi-line dumps', () => {
  assert.equal(isCapturableCorrection('x'.repeat(601)), false, 'too long');
  assert.equal(isCapturableCorrection('a\nb\nc\nd\ne\nf\ng\nh'), false, 'too many lines');
  assert.equal(isCapturableCorrection(''), false, 'empty');
  assert.equal(isCapturableCorrection(null), false, 'non-string');
});

test('accepts a crisp real correction', () => {
  for (const ok of [
    'Always use pnpm, never npm.',
    'Never add console.log to production code.',
    'Run the full test suite before every release.',
  ]) {
    assert.equal(isCapturableCorrection(ok), true, `should accept: ${ok}`);
  }
});
