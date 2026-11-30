'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { capQueue } = require('../../hooks/memory/capture-stop.js');

/**
 * Why this file exists.
 *
 * The Stop hook appended memory candidates to pending-review.jsonl with no bound,
 * so it grew to tens of thousands of lines / tens of MB. The SessionStart learning
 * pipeline reads that queue, so the unbounded growth bloated injected context on
 * every session — earlier compaction, more token burn. capQueue trims the queue to
 * the most recent N lines after each append. Real memories live in memories.jsonl
 * and are untouched.
 */

function tmpFile(lines) {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pcap-')), 'pending-review.jsonl');
  fs.writeFileSync(f, lines.map((i) => JSON.stringify({ problem: `p${i}`, approach: `a${i}` })).join('\n') + '\n');
  return f;
}

test('capQueue trims to the most recent N lines', () => {
  const f = tmpFile(Array.from({ length: 1200 }, (_, i) => i));
  capQueue(f, 500);
  const kept = fs.readFileSync(f, 'utf8').split('\n').filter(Boolean);
  assert.equal(kept.length, 500, 'should keep exactly the cap');
  // Most RECENT are kept: last line is candidate 1199, first kept is 700.
  assert.deepEqual(JSON.parse(kept[kept.length - 1]).problem, 'p1199');
  assert.deepEqual(JSON.parse(kept[0]).problem, 'p700');
  fs.rmSync(path.dirname(f), { recursive: true, force: true });
});

test('capQueue is a no-op when under the cap', () => {
  const f = tmpFile(Array.from({ length: 10 }, (_, i) => i));
  const before = fs.readFileSync(f, 'utf8');
  capQueue(f, 500);
  assert.equal(fs.readFileSync(f, 'utf8'), before, 'under cap → unchanged');
  fs.rmSync(path.dirname(f), { recursive: true, force: true });
});

test('capQueue disabled when cap <= 0', () => {
  const f = tmpFile(Array.from({ length: 1000 }, (_, i) => i));
  capQueue(f, 0);
  assert.equal(fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).length, 1000, 'cap 0 disables trimming');
  fs.rmSync(path.dirname(f), { recursive: true, force: true });
});

test('capQueue never throws on a missing file', () => {
  assert.doesNotThrow(() => capQueue('/no/such/path/pending-review.jsonl', 500));
});
