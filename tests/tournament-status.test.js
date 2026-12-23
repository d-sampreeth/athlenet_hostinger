import assert from 'node:assert/strict';
import test from 'node:test';
import pg from 'pg';
import { formatDate } from '../src/utils.js';
import { getTournamentStatus } from '../frontend/src/tournamentStatus.js';

test('preserves PostgreSQL date values as calendar dates for the UI', () => {
  const parsedDate = pg.types.getTypeParser(1082)('2026-12-23');
  assert.equal(formatDate(parsedDate), '2026-12-23');
});

test('classifies tournaments before, during, and after their date range', () => {
  assert.equal(getTournamentStatus('2026-12-24', '2026-12-26', '2026-12-23'), 'upcoming');
  assert.equal(getTournamentStatus('2026-12-23', '2026-12-26', '2026-12-23'), 'live');
  assert.equal(getTournamentStatus('2026-12-20', '2026-12-23', '2026-12-23'), 'live');
  assert.equal(getTournamentStatus('2026-12-20', '2026-12-22', '2026-12-23'), 'expired');
});

test('treats a tournament without an end date as a single-day event', () => {
  assert.equal(getTournamentStatus('2026-12-23', undefined, '2026-12-23'), 'live');
  assert.equal(getTournamentStatus('2026-12-23', undefined, '2026-12-24'), 'expired');
});
