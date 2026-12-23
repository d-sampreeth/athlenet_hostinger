import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, Pause, Play, Plus, RefreshCw, Shield, Timer, Trophy } from 'lucide-react';
import { API } from '../api';

const SCORING_PLAYS = [
  { type: 'raid', label: 'Raid point', points: 1 },
  { type: 'super_raid', label: 'Super raid', points: 2 },
  { type: 'tackle', label: 'Tackle', points: 1 },
  { type: 'bonus', label: 'Bonus', points: 1 },
  { type: 'all_out', label: 'All-out', points: 2 },
];

const statusLabels = { live: 'Live', paused: 'Paused', halftime: 'Half time', finished: 'Full time' };

function formatClock(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function eventLabel(event) {
  return SCORING_PLAYS.find(play => play.type === event.event_type)?.label || 'Score update';
}

export default function KabaddiScoreboard({ user }) {
  const [matches, setMatches] = useState([]);
  const [activeId, setActiveId] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());
  const [teams, setTeams] = useState({ team_a: '', team_b: '', venue: '' });

  const load = useCallback(async (showLoader = false) => {
    if (showLoader) setLoading(true);
    try {
      const response = await API.get('/kabaddi/matches/');
      setMatches(response.data);
      setActiveId(current => current || (response.data[0] ? String(response.data[0].id) : ''));
      setError('');
      return response.data;
    } catch (requestError) {
      setError(requestError.response?.data?.detail || 'Could not load live Kabaddi matches. Try again.');
      return null;
    } finally {
      if (showLoader) setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(true);
    const refreshTimer = window.setInterval(() => load(), 3000);
    const clockTimer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      window.clearInterval(refreshTimer);
      window.clearInterval(clockTimer);
    };
  }, [load]);

  const activeMatch = matches.find(match => String(match.id) === activeId);
  const isManager = activeMatch && String(activeMatch.created_by) === String(user?.user?.id);
  const remaining = useMemo(() => {
    if (!activeMatch) return 1200;
    const elapsed = activeMatch.status === 'live'
      ? Math.max(0, Math.floor((now - new Date(activeMatch.clock_as_of).getTime()) / 1000))
      : 0;
    return Math.max(0, Number(activeMatch.seconds_remaining) - elapsed);
  }, [activeMatch, now]);

  const createMatch = async event => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await API.post('/kabaddi/matches/', teams);
      const updatedMatches = await load();
      if (updatedMatches) setActiveId(String(response.data.id));
      setTeams({ team_a: '', team_b: '', venue: '' });
    } catch (requestError) {
      setError(requestError.response?.data?.detail || 'Could not start the match. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const recordPlay = async (team, eventType) => {
    setBusy(true);
    setError('');
    try {
      await API.post(`/kabaddi/matches/${activeMatch.id}/events/`, { team, event_type: eventType });
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.detail || 'Could not update the score. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const changeMatchState = async action => {
    setBusy(true);
    setError('');
    try {
      await API.post(`/kabaddi/matches/${activeMatch.id}/action/`, { action });
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.detail || 'Could not update the match. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page-wide">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-black uppercase tracking-[.16em] text-orange-600">
            <Activity size={16} /> Live sports
          </div>
          <h1 className="text-3xl font-black tracking-tight text-slate-900">Kabaddi scoreboard</h1>
          <p className="mt-1 text-sm text-slate-500">Follow live matches and keep every raid on the board.</p>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700">
          <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" /> Scores refresh automatically
        </span>
      </div>

      {error && <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        <span>{error}</span>
        <button type="button" onClick={() => load(true)} className="inline-flex items-center gap-2 font-bold hover:underline"><RefreshCw size={15} /> Try again</button>
      </div>}

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(290px,.8fr)]">
        <section className="space-y-4">
          {loading ? <div className="card p-10 text-center text-sm text-slate-500">Loading Kabaddi matches…</div> : activeMatch ? (
            <article className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-950 text-white shadow-lg">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-4 sm:px-7">
                <div className="flex items-center gap-2">
                  <span className={`h-2.5 w-2.5 rounded-full ${activeMatch.status === 'live' ? 'animate-pulse bg-emerald-400' : 'bg-slate-500'}`} />
                  <span className={`text-xs font-black uppercase tracking-[.14em] ${activeMatch.status === 'live' ? 'text-emerald-300' : 'text-slate-300'}`}>{statusLabels[activeMatch.status]}</span>
                  <span className="text-xs text-slate-500">·</span>
                  <span className="text-xs text-slate-300">{activeMatch.period === 1 ? '1st half' : '2nd half'}</span>
                </div>
                <div className="flex items-center gap-2 rounded-lg bg-white/10 px-3 py-2 font-mono text-lg font-black tabular-nums">
                  <Timer size={16} className="text-orange-300" /> {formatClock(remaining)}
                </div>
              </div>

              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-4 py-9 sm:gap-6 sm:px-8 sm:py-12">
                {[['a', activeMatch.team_a, activeMatch.score_a], ['b', activeMatch.team_b, activeMatch.score_b]].map(([team, name, score]) => (
                  <div key={team} className={`min-w-0 text-center ${team === 'a' ? 'order-1' : 'order-3'}`}>
                    <div className={`mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl text-lg font-black sm:h-14 sm:w-14 ${team === 'a' ? 'bg-orange-400/15 text-orange-300' : 'bg-sky-400/15 text-sky-300'}`}>
                      {name.charAt(0).toUpperCase()}
                    </div>
                    <h2 className="truncate text-sm font-bold text-slate-200 sm:text-lg">{name}</h2>
                    <p className="mt-1 font-mono text-5xl font-black tracking-tight tabular-nums sm:text-7xl">{score}</p>
                  </div>
                ))}
                <span className="order-2 text-xs font-black uppercase tracking-[.2em] text-slate-500">vs</span>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2 border-t border-white/10 bg-white/[.03] px-4 py-3 text-xs text-slate-400">
                <span className="inline-flex items-center gap-1"><Trophy size={14} /> 2 × 20-minute halves</span>
                {activeMatch.venue && <><span>·</span><span>{activeMatch.venue}</span></>}
                <span>·</span><span>Scoring by @{activeMatch.creator}</span>
              </div>

              {isManager && activeMatch.status !== 'finished' && (
                <div className="border-t border-white/10 px-4 py-5 sm:px-7">
                  <div className="mb-3 flex items-center gap-2 text-xs font-black uppercase tracking-wide text-slate-300"><Shield size={15} className="text-orange-300" /> Record a scoring play</div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {[['a', activeMatch.team_a], ['b', activeMatch.team_b]].map(([team, name]) => (
                      <div key={team} className="rounded-xl border border-white/10 bg-white/[.04] p-3">
                        <p className="mb-2 truncate text-xs font-bold text-slate-200">{name}</p>
                        <div className="flex flex-wrap gap-2">
                          {SCORING_PLAYS.map(play => (
                            <button key={play.type} type="button" onClick={() => recordPlay(team, play.type)} disabled={busy} className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-2 text-[11px] font-bold text-slate-200 transition hover:border-orange-300/50 hover:bg-orange-400/10 disabled:opacity-50">
                              {play.label} <span className="text-orange-300">+{play.points}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {activeMatch.status === 'live' && <button type="button" onClick={() => changeMatchState('pause')} disabled={busy} className="btn-ghost border-white/15 bg-white/5 text-white hover:bg-white/10"><Pause size={15} /> Pause clock</button>}
                    {activeMatch.status === 'live' && activeMatch.period === 1 && <button type="button" onClick={() => changeMatchState('halftime')} disabled={busy} className="btn-ghost border-white/15 bg-white/5 text-white hover:bg-white/10">End first half</button>}
                    {['paused', 'halftime'].includes(activeMatch.status) && <button type="button" onClick={() => changeMatchState('resume')} disabled={busy} className="btn-ghost border-white/15 bg-white/5 text-white hover:bg-white/10"><Play size={15} /> {activeMatch.status === 'halftime' ? 'Start second half' : 'Resume clock'}</button>}
                    <button type="button" onClick={() => changeMatchState('finish')} disabled={busy} className="btn-ghost border-white/15 bg-white/5 text-slate-300 hover:bg-white/10">Finish match</button>
                  </div>
                </div>
              )}
            </article>
          ) : (
            <div className="card flex min-h-56 flex-col items-center justify-center p-8 text-center">
              <div className="rounded-2xl bg-orange-50 p-3 text-orange-600"><Activity size={24} /></div>
              <h2 className="mt-3 text-lg font-black text-slate-900">No Kabaddi matches yet</h2>
              <p className="mt-1 max-w-md text-sm text-slate-500">Start a match to put the first live score on Athlenet. Other signed-in members can follow it as it updates.</p>
            </div>
          )}

          {activeMatch?.events?.length > 0 && <section className="card p-5">
            <h2 className="mb-3 text-sm font-black text-slate-900">Recent scoring plays</h2>
            <div className="divide-y divide-slate-100">
              {activeMatch.events.map(event => (
                <div key={event.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                  <div className="min-w-0"><span className="font-bold text-slate-800">{event.team === 'a' ? activeMatch.team_a : activeMatch.team_b}</span><span className="text-slate-500"> · {eventLabel(event)}</span></div>
                  <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-black text-emerald-700">+{event.points}</span>
                </div>
              ))}
            </div>
          </section>}
        </section>

        <aside className="space-y-4">
          <form onSubmit={createMatch} className="card p-5">
            <div className="mb-4 flex items-center gap-2"><Plus size={18} className="text-orange-500" /><h2 className="font-black text-slate-900">Start a Kabaddi match</h2></div>
            <div className="space-y-3">
              <div><label className="label" htmlFor="kabaddi-team-a">Home team</label><input id="kabaddi-team-a" className="input py-2.5" value={teams.team_a} onChange={event => setTeams(current => ({ ...current, team_a: event.target.value }))} maxLength={80} required placeholder="e.g. Bengaluru Bulls" /></div>
              <div><label className="label" htmlFor="kabaddi-team-b">Away team</label><input id="kabaddi-team-b" className="input py-2.5" value={teams.team_b} onChange={event => setTeams(current => ({ ...current, team_b: event.target.value }))} maxLength={80} required placeholder="e.g. Jaipur Pink Panthers" /></div>
              <div><label className="label" htmlFor="kabaddi-venue">Venue <span className="font-normal text-slate-400">(optional)</span></label><input id="kabaddi-venue" className="input py-2.5" value={teams.venue} onChange={event => setTeams(current => ({ ...current, venue: event.target.value }))} maxLength={120} placeholder="Stadium or city" /></div>
            </div>
            <button type="submit" disabled={busy} className="btn-primary mt-4 w-full"><Play size={16} />{busy ? 'Starting…' : 'Start live match'}</button>
            <p className="mt-3 text-xs leading-5 text-slate-500">The match clock starts at 20:00. You can pause, manage scoring, and start the second half.</p>
          </form>

          {matches.length > 0 && <section className="card p-5">
            <h2 className="mb-3 text-sm font-black text-slate-900">Kabaddi matches <span className="font-semibold text-slate-400">({matches.length})</span></h2>
            <div className="space-y-2">
              {matches.map(match => (
                <button key={match.id} type="button" onClick={() => setActiveId(String(match.id))} aria-pressed={String(match.id) === activeId} className={`w-full rounded-xl border p-3 text-left transition ${String(match.id) === activeId ? 'border-orange-300 bg-orange-50' : 'border-slate-100 hover:border-slate-300 hover:bg-slate-50'}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-xs font-bold text-slate-800">{match.team_a} <span className="font-normal text-slate-400">vs</span> {match.team_b}</span>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-black ${match.status === 'live' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{statusLabels[match.status]}</span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-xs text-slate-500"><span>{match.score_a} – {match.score_b}</span><span>Half {match.period}</span></div>
                </button>
              ))}
            </div>
          </section>}
        </aside>
      </div>
    </div>
  );
}
