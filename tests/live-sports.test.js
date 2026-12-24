import assert from 'node:assert/strict';
import test from 'node:test';
import { getCricketInningsTransition, getKhoKhoTurnTransition, getPeriodSettings, getScoringPlay, LIVE_SPORTS } from '../src/live-sports.js';

const baseMatch = {
  sport: 'Kabaddi',
  score_a: 0,
  score_b: 0,
  wickets_a: 0,
  wickets_b: 0,
  balls_a: 0,
  balls_b: 0,
  sets_a: 0,
  sets_b: 0,
  period: 1,
  status: 'live',
  active_team: 'a',
  overs_limit: 20,
};

test('exposes only the selected sport-specific live score formats', () => {
  assert.deepEqual(LIVE_SPORTS, ['Kabaddi', 'Cricket', 'Football', 'Volleyball', 'Badminton', 'Kho-Kho']);
});

test('allows configurable timed periods and leaves untimed sports without a clock', () => {
  assert.deepEqual(getPeriodSettings('Kabaddi', 37), { periodMinutes: 37, clockSeconds: 2220 });
  assert.deepEqual(getPeriodSettings('Football'), { periodMinutes: 45, clockSeconds: 2700 });
  assert.deepEqual(getPeriodSettings('Kho-Kho', 6), { periodMinutes: 6, clockSeconds: 360 });
  assert.deepEqual(getPeriodSettings('Cricket'), { periodMinutes: 0, clockSeconds: 0 });
  assert.equal(getPeriodSettings('Kabaddi', 0), null);
  assert.equal(getPeriodSettings('Kabaddi', 241), null);
});

test('validates sport-specific plays and tracks cricket runs, legal balls and wickets', () => {
  const afterFour = getScoringPlay({ ...baseMatch, sport: 'Cricket' }, 'a', 'four');
  assert.equal(afterFour.score_a, 4);
  assert.equal(afterFour.balls_a, 1);
  assert.equal(afterFour.points, 4);

  const afterWide = getScoringPlay({ ...baseMatch, sport: 'Cricket' }, 'a', 'wide');
  assert.equal(afterWide.score_a, 1);
  assert.equal(afterWide.balls_a, 0);

  const afterNoBall = getScoringPlay({ ...baseMatch, sport: 'Cricket' }, 'a', 'no_ball_4');
  assert.equal(afterNoBall.score_a, 4);
  assert.equal(afterNoBall.balls_a, 0);

  const afterWicket = getScoringPlay({ ...baseMatch, sport: 'Cricket' }, 'a', 'wicket');
  assert.equal(afterWicket.wickets_a, 1);
  assert.equal(afterWicket.score_a, 0);
  assert.equal(getScoringPlay({ ...baseMatch, sport: 'Cricket' }, 'b', 'six'), null);
});

test('advances cricket innings at the over limit and ends the match after a successful chase', () => {
  const innings = getScoringPlay({ ...baseMatch, sport: 'Cricket', balls_a: 5, overs_limit: 1 }, 'a', 'dot_ball');
  assert.equal(innings.active_team, 'b');
  assert.equal(innings.period, 2);

  const chase = getScoringPlay({ ...baseMatch, sport: 'Cricket', period: 2, active_team: 'b', score_a: 5, score_b: 5 }, 'b', 'run_1');
  assert.equal(chase.status, 'finished');
});

test('tracks volleyball and badminton games and their match-winning thresholds', () => {
  const volleyball = getScoringPlay({ ...baseMatch, sport: 'Volleyball', score_a: 24, score_b: 22 }, 'a', 'point');
  assert.equal(volleyball.sets_a, 1);
  assert.equal(volleyball.score_a, 0);
  assert.equal(volleyball.period, 2);

  const badminton = getScoringPlay({ ...baseMatch, sport: 'Badminton', period: 3, sets_a: 1, score_a: 20, score_b: 18 }, 'a', 'point');
  assert.equal(badminton.sets_a, 2);
  assert.equal(badminton.status, 'finished');
});

test('supports football goals, Kabaddi plays, and bounded Kho-Kho turns', () => {
  assert.equal(getScoringPlay({ ...baseMatch, sport: 'Football' }, 'b', 'goal').score_b, 1);
  assert.equal(getScoringPlay(baseMatch, 'a', 'super_raid').score_a, 2);
  assert.deepEqual(getKhoKhoTurnTransition({ ...baseMatch, sport: 'Kho-Kho' }), { period: 2, active_team: 'b', status: 'live' });
  assert.deepEqual(getKhoKhoTurnTransition({ ...baseMatch, sport: 'Kho-Kho', period: 4 }), { period: 4, active_team: 'a', status: 'finished' });
});

test('validates innings actions for cricket', () => {
  assert.deepEqual(getCricketInningsTransition({ ...baseMatch, sport: 'Cricket' }, 'end_innings'), { period: 2, active_team: 'b', status: 'live' });
  assert.equal(getCricketInningsTransition({ ...baseMatch, sport: 'Cricket', period: 2 }, 'end_innings').status, 'finished');
  assert.equal(getCricketInningsTransition(baseMatch, 'end_innings'), null);
});
