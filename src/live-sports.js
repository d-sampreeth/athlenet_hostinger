export const LIVE_SPORTS = ['Kabaddi', 'Cricket', 'Football', 'Volleyball', 'Badminton', 'Kho-Kho'];

export const LIVE_SPORT_CONFIG = {
  Kabaddi: { defaultPeriodMinutes: 20 },
  Cricket: { defaultPeriodMinutes: null },
  Football: { defaultPeriodMinutes: 45 },
  Volleyball: { defaultPeriodMinutes: null },
  Badminton: { defaultPeriodMinutes: null },
  'Kho-Kho': { defaultPeriodMinutes: 9 },
};

export function getPeriodSettings(sport, value) {
  const defaultMinutes = LIVE_SPORT_CONFIG[sport]?.defaultPeriodMinutes;
  if (defaultMinutes === undefined) return null;
  if (defaultMinutes === null) return { periodMinutes: 0, clockSeconds: 0 };
  const periodMinutes = value === undefined || value === null || value === '' ? defaultMinutes : Number(value);
  if (!Number.isInteger(periodMinutes) || periodMinutes < 1 || periodMinutes > 240) return null;
  return { periodMinutes, clockSeconds: periodMinutes * 60 };
}

const SCORING_PLAYS = {
  Kabaddi: {
    raid: { points: 1 },
    super_raid: { points: 2 },
    tackle: { points: 1 },
    bonus: { points: 1 },
    all_out: { points: 2 },
  },
  Cricket: {
    dot_ball: { runs: 0, legal: true, points: 1 },
    run_1: { runs: 1, legal: true, points: 1 },
    run_2: { runs: 2, legal: true, points: 2 },
    run_3: { runs: 3, legal: true, points: 3 },
    four: { runs: 4, legal: true, points: 4 },
    six: { runs: 6, legal: true, points: 6 },
    wide: { runs: 1, legal: false, points: 1 },
    no_ball: { runs: 1, legal: false, points: 1 },
    wide_2: { runs: 2, legal: false, points: 2 },
    wide_3: { runs: 3, legal: false, points: 3 },
    wide_4: { runs: 4, legal: false, points: 4 },
    wide_5: { runs: 5, legal: false, points: 5 },
    no_ball_2: { runs: 2, legal: false, points: 2 },
    no_ball_3: { runs: 3, legal: false, points: 3 },
    no_ball_4: { runs: 4, legal: false, points: 4 },
    no_ball_5: { runs: 5, legal: false, points: 5 },
    no_ball_7: { runs: 7, legal: false, points: 7 },
    wicket: { runs: 0, legal: true, wicket: true, points: 1 },
  },
  Football: { goal: { points: 1 } },
  Volleyball: { point: { points: 1 } },
  Badminton: { point: { points: 1 } },
  'Kho-Kho': {
    defender_out: { points: 1 },
    penalty: { points: 1 },
  },
};

const numeric = value => Number(value) || 0;

export function getScoringPlay(match, team, eventType) {
  const sport = LIVE_SPORTS.includes(match.sport) ? match.sport : 'Kabaddi';
  if (!['a', 'b'].includes(team) || !SCORING_PLAYS[sport]?.[eventType]) return null;
  if (['Cricket', 'Kho-Kho'].includes(sport) && team !== (match.active_team || 'a')) return null;

  const play = SCORING_PLAYS[sport][eventType];
  const next = {
    score_a: numeric(match.score_a),
    score_b: numeric(match.score_b),
    wickets_a: numeric(match.wickets_a),
    wickets_b: numeric(match.wickets_b),
    balls_a: numeric(match.balls_a),
    balls_b: numeric(match.balls_b),
    sets_a: numeric(match.sets_a),
    sets_b: numeric(match.sets_b),
    period: numeric(match.period) || 1,
    status: match.status,
    active_team: match.active_team || 'a',
  };
  const scoreColumn = `score_${team}`;
  const otherTeam = team === 'a' ? 'b' : 'a';

  if (sport === 'Cricket') {
    const wicketsColumn = `wickets_${team}`;
    const ballsColumn = `balls_${team}`;
    next[scoreColumn] += play.runs;
    next[ballsColumn] += play.legal ? 1 : 0;
    next[wicketsColumn] += play.wicket ? 1 : 0;
    const inningsComplete = next[wicketsColumn] >= 10 || next[ballsColumn] >= numeric(match.overs_limit || 20) * 6;
    const chaseComplete = team === 'b' && next.score_b > next.score_a;
    if (inningsComplete || chaseComplete) {
      if (team === 'a') {
        next.active_team = 'b';
        next.period = 2;
      } else {
        next.status = 'finished';
      }
    }
  } else {
    next[scoreColumn] += play.points;
    if (sport === 'Volleyball' || sport === 'Badminton') {
      const score = next[scoreColumn];
      const otherScore = next[`score_${otherTeam}`];
      const threshold = sport === 'Badminton' ? 21 : next.period === 5 ? 15 : 25;
      const cappedGame = sport === 'Badminton' && score === 30;
      if ((score >= threshold && score - otherScore >= 2) || cappedGame) {
        const setsColumn = `sets_${team}`;
        next[setsColumn] += 1;
        const setsToWin = sport === 'Badminton' ? 2 : 3;
        if (next[setsColumn] >= setsToWin) {
          next.status = 'finished';
        } else {
          next.score_a = 0;
          next.score_b = 0;
          next.period += 1;
        }
      }
    }
  }

  return { ...next, points: play.points };
}

export function getCricketInningsTransition(match, action) {
  if (match.sport !== 'Cricket' || match.status === 'finished' || action !== 'end_innings') return null;
  if (match.period === 1) return { period: 2, active_team: 'b', status: 'live' };
  if (match.period === 2) return { period: 2, active_team: 'b', status: 'finished' };
  return null;
}

export function getKhoKhoTurnTransition(match) {
  if (match.sport !== 'Kho-Kho' || match.status === 'finished' || match.period > 4) return null;
  if (match.period === 4) return { period: 4, active_team: match.active_team, status: 'finished' };
  return {
    period: match.period + 1,
    active_team: match.active_team === 'a' ? 'b' : 'a',
    status: 'live',
  };
}
