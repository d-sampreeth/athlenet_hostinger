import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Activity, Clock3, MapPin, Pause, Play, Plus, RefreshCw, Search, Share2, Shield, Timer, Trophy, Upload } from 'lucide-react';
import { API, API_ORIGIN } from '../api';

const LIVE_SPORTS = ['Kabaddi', 'Cricket', 'Football', 'Volleyball', 'Badminton', 'Kho-Kho'];
const timedPeriodDefaults = { Kabaddi: '20', Football: '45', 'Kho-Kho': '9' };
const statusLabels = { scheduled: 'Starting soon', live: 'Live', paused: 'Paused', halftime: 'Half time', finished: 'Completed' };
const statusFilters = [
  { value: 'all', label: 'All matches' },
  { value: 'live', label: 'Live' },
  { value: 'completed', label: 'Completed' },
];
const scoringPlays = {
  Kabaddi: [
    { type: 'raid', label: 'Raid point', points: 1 },
    { type: 'super_raid', label: 'Super raid', points: 2 },
    { type: 'tackle', label: 'Tackle', points: 1 },
    { type: 'bonus', label: 'Bonus', points: 1 },
    { type: 'all_out', label: 'All-out', points: 2 },
  ],
  Cricket: [
    { type: 'dot_ball', label: 'Dot ball', points: 0 },
    { type: 'run_1', label: '1 run', points: 1 },
    { type: 'run_2', label: '2 runs', points: 2 },
    { type: 'run_3', label: '3 runs', points: 3 },
    { type: 'four', label: 'Four', points: 4 },
    { type: 'six', label: 'Six', points: 6 },
    { type: 'wide', label: 'Wide', points: 1 },
    { type: 'wide_2', label: 'Wide + 1', points: 2 },
    { type: 'wide_3', label: 'Wide + 2', points: 3 },
    { type: 'wide_4', label: 'Wide + 3', points: 4 },
    { type: 'wide_5', label: 'Wide + 4', points: 5 },
    { type: 'no_ball', label: 'No-ball', points: 1 },
    { type: 'no_ball_2', label: 'No-ball + 1', points: 2 },
    { type: 'no_ball_3', label: 'No-ball + 2', points: 3 },
    { type: 'no_ball_4', label: 'No-ball + 3', points: 4 },
    { type: 'no_ball_5', label: 'No-ball + 4', points: 5 },
    { type: 'no_ball_7', label: 'No-ball + 6', points: 7 },
    { type: 'wicket', label: 'Wicket', points: 0 },
  ],
  Football: [{ type: 'goal', label: 'Goal', points: 1 }],
  Volleyball: [{ type: 'point', label: 'Point', points: 1 }],
  Badminton: [{ type: 'point', label: 'Point', points: 1 }],
  'Kho-Kho': [
    { type: 'defender_out', label: 'Defender out', points: 1 },
    { type: 'penalty', label: 'Penalty point', points: 1 },
  ],
};

function formatClock(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function remainingSeconds(match, now) {
  const seconds = Number(match.seconds_remaining ?? match.clock_seconds ?? 0);
  if (match.status !== 'live' || !match.clock_started_at || !match.clock_as_of) return Math.max(0, seconds);
  const elapsed = Math.max(0, Math.floor((now - new Date(match.clock_as_of).getTime()) / 1000));
  return Math.max(0, seconds - elapsed);
}

function periodLabel(match) {
  switch (match.sport) {
    case 'Cricket': return `Innings ${match.period} · ${match.active_team === 'b' ? match.team_b : match.team_a} batting`;
    case 'Football': return `${match.period === 1 ? '1st' : '2nd'} half`;
    case 'Volleyball': return `Set ${match.period}`;
    case 'Badminton': return `Game ${match.period}`;
    case 'Kho-Kho': return `Turn ${match.period} of 4`;
    default: return `${match.period === 1 ? '1st' : '2nd'} half`;
  }
}

function scoreValue(match, side) {
  if (match.sport === 'Cricket') return `${match[`score_${side}`]}/${match[`wickets_${side}`] || 0}`;
  if (match.sport === 'Badminton' || match.sport === 'Volleyball') return `${match[`sets_${side}`] || 0} (${match[`score_${side}`]})`;
  return match[`score_${side}`];
}

function progressDetail(match) {
  if (match.sport === 'Cricket') {
    const balls = Number(match[`balls_${match.active_team || 'a'}`]) || 0;
    return `${Math.floor(balls / 6)}.${balls % 6} / ${match.overs_limit} overs`;
  }
  if (match.sport === 'Football') return 'Two halves';
  if (match.sport === 'Volleyball') return 'Best of 5 sets · 25 points (15 in final set)';
  if (match.sport === 'Badminton') return 'Best of 3 games · first to 21';
  if (match.sport === 'Kho-Kho') return 'Four turns';
  return 'Two halves';
}

function eventLabel(event, sport) {
  return scoringPlays[sport || 'Kabaddi']?.find(play => play.type === event.event_type)?.label || 'Score update';
}

function eventValue(event, sport) {
  if (sport === 'Cricket' && ['dot_ball', 'wicket'].includes(event.event_type)) return 'Recorded';
  return sport === 'Cricket' ? `+${event.points} runs` : event.points ? `+${event.points}` : 'Recorded';
}

function CaptainPhoto({ src, name, size = 'h-16 w-16' }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  return src && !failed
    ? <img src={new URL(src, API_ORIGIN).href} alt={`${name} captain or player`} onError={() => setFailed(true)} className={`${size} shrink-0 rounded-full border-2 border-white object-cover shadow-md`} />
    : <div role="img" aria-label={`${name} photo not uploaded`} className={`${size} flex shrink-0 items-center justify-center rounded-full border-2 border-white bg-orange-100 text-xl font-black text-orange-600 shadow-md`}>{name?.charAt(0)?.toUpperCase() || '?'}</div>;
}

function PhotoPicker({ id, label, file, onChange }) {
  const preview = useMemo(() => file ? URL.createObjectURL(file) : '', [file]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  return <div>
    <label htmlFor={id} className="mb-1.5 block text-xs font-bold text-slate-600">{label} <span className="font-normal text-slate-400">(optional)</span></label>
    <label htmlFor={id} className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-2.5 transition hover:border-orange-400 hover:bg-orange-50/50">
      {preview
        ? <img src={preview} alt="" className="h-12 w-12 rounded-full object-cover" />
        : <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white text-slate-400"><Upload size={18} /></span>}
      <span className="min-w-0"><span className="block truncate text-xs font-bold text-slate-700">{file?.name || 'Upload captain/player photo'}</span><span className="mt-0.5 block text-[10px] text-slate-400">JPEG, PNG, GIF or WebP · up to 5 MB</span></span>
      <input id={id} className="sr-only" type="file" accept="image/jpeg,image/png,image/gif,image/webp" onChange={event => onChange(event.target.files?.[0] || null)} />
    </label>
  </div>;
}

export default function LiveScores({ user, assignedOnly = false }) {
  const [matches, setMatches] = useState([]);
  const [activeId, setActiveId] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sportFilter, setSportFilter] = useState('all');
  const [sortOrder, setSortOrder] = useState('latest');
  const [staffCanManage, setStaffCanManage] = useState(false);
  const [assignedMatchIds, setAssignedMatchIds] = useState([]);
  const [correction, setCorrection] = useState({ score_a: '', score_b: '', reason: '' });
  const [teams, setTeams] = useState({ sport: 'Kabaddi', team_a: '', team_b: '', venue: '', overs_limit: '20', period_minutes: '20', team_photo_a: null, team_photo_b: null });
  const detailsRef = useRef(null);

  const load = useCallback(async (showLoader = false) => {
    if (showLoader) setLoading(true);
    try {
      const response = await API.get('/live-matches/');
      setMatches(response.data);
      setError('');
      return response.data;
    } catch (requestError) {
      setError(requestError.response?.data?.detail || 'Could not load live sports matches. Try again.');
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

  useEffect(() => {
    if (!assignedOnly || !user?.user?.id) return;
    API.get('/me/assigned-matches/').then(response => setAssignedMatchIds(response.data.map(match => String(match.id))))
      .catch(requestError => setError(requestError.response?.data?.detail || 'Could not load assigned matches.'));
  }, [assignedOnly, user?.user?.id]);

  const visibleMatches = useMemo(() => {
    const term = query.trim().toLowerCase();
    const filtered = matches.filter(match => {
      if (assignedOnly && !assignedMatchIds.includes(String(match.id))) return false;
      const matchesStatus = statusFilter === 'all'
        || (statusFilter === 'live' ? !['finished', 'scheduled'].includes(match.status) : match.status === 'finished');
      const matchesSport = sportFilter === 'all' || (match.sport || 'Kabaddi') === sportFilter;
      const matchesSearch = !term || [match.team_a, match.team_b, match.venue, match.sport].some(value => value?.toLowerCase().includes(term));
      return matchesStatus && matchesSport && matchesSearch;
    });
    return filtered.sort((a, b) => {
      if (sortOrder === 'starting_soon') {
        const timeA = a.scheduled_at ? new Date(a.scheduled_at).getTime() : Number.MAX_SAFE_INTEGER;
        const timeB = b.scheduled_at ? new Date(b.scheduled_at).getTime() : Number.MAX_SAFE_INTEGER;
        return timeA - timeB;
      }
      if (sortOrder === 'recently_updated') return new Date(b.updated_at) - new Date(a.updated_at);
      return new Date(b.created_at) - new Date(a.created_at);
    });
  }, [assignedMatchIds, assignedOnly, matches, query, sortOrder, sportFilter, statusFilter]);
  const activeMatch = visibleMatches.find(match => String(match.id) === activeId);
  const isManager = activeMatch && (String(activeMatch.created_by) === String(user?.user?.id) || Boolean(user?.is_verification_admin) || staffCanManage);

  useEffect(() => {
    if (!activeMatch || !user?.user?.id) {
      setStaffCanManage(false);
      return;
    }
    let active = true;
    API.get(`/live-matches/${activeMatch.id}/permission/`)
      .then(response => { if (active) setStaffCanManage(response.data.can_manage); })
      .catch(requestError => {
        if (active) {
          setStaffCanManage(false);
          setError(requestError.response?.data?.detail || 'Could not check match assignment permissions.');
        }
      });
    return () => { active = false; };
  }, [activeMatch?.id, user?.user?.id]);

  useEffect(() => {
    if (activeMatch) setCorrection({ score_a: String(activeMatch.score_a), score_b: String(activeMatch.score_b), reason: '' });
  }, [activeMatch?.id]);

  const showMatchDetails = matchId => {
    setActiveId(String(matchId));
    window.requestAnimationFrame(() => detailsRef.current?.scrollIntoView({ behavior: 'auto', block: 'start' }));
  };

  const createMatch = async event => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const formData = new FormData();
      formData.append('sport', teams.sport);
      formData.append('team_a', teams.team_a);
      formData.append('team_b', teams.team_b);
      formData.append('venue', teams.venue);
      if (teams.sport === 'Cricket') formData.append('overs_limit', teams.overs_limit);
      if (timedPeriodDefaults[teams.sport]) formData.append('period_minutes', teams.period_minutes);
      if (teams.team_photo_a) formData.append('team_photo_a', teams.team_photo_a);
      if (teams.team_photo_b) formData.append('team_photo_b', teams.team_photo_b);
      const response = await API.post('/live-matches/', formData);
      const updatedMatches = await load();
      if (updatedMatches) setActiveId(String(response.data.id));
      setTeams({ sport: 'Kabaddi', team_a: '', team_b: '', venue: '', overs_limit: '20', period_minutes: '20', team_photo_a: null, team_photo_b: null });
      event.target.reset();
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
      await API.post(`/live-matches/${activeMatch.id}/events/`, { team, event_type: eventType });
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
      await API.post(`/live-matches/${activeMatch.id}/action/`, { action });
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.detail || 'Could not update the match. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const correctScore = async event => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await API.patch(`/live-matches/${activeMatch.id}/score/`, correction);
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.detail || 'Could not correct the match score.');
    } finally {
      setBusy(false);
    }
  };

  const noClock = activeMatch && !Number(activeMatch.clock_seconds);

  return (
    <div className="page-wide live-scores-page">
      <section className="live-scores-hero">
        <div className="relative z-10 max-w-2xl">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-orange-500/15 px-3 py-1.5 text-xs font-black uppercase tracking-[.14em] text-orange-300">
            <Activity size={15} /> Athlenet · Live Sports
          </div>
          <h1 className="text-4xl font-black uppercase italic tracking-tight text-white sm:text-5xl">{assignedOnly ? <>Scorer <span className="text-orange-500">Dashboard</span></> : <>Live <span className="text-orange-500">Scores</span></>}</h1>
          <p className="mt-2 text-sm text-slate-300 sm:text-base">{assignedOnly ? 'Matches assigned to you as scorer or referee.' : 'Live scores for Kabaddi, Cricket, Football, Volleyball, Badminton, and Kho-Kho.'}</p>
        </div>
        <div className="live-score-hero-mark" aria-hidden="true"><Activity size={112} strokeWidth={1.2} /></div>
      </section>

      {error && <div role="alert" className="my-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        <span>{error}</span>
        <button type="button" onClick={() => load(true)} className="inline-flex items-center gap-2 font-bold hover:underline"><RefreshCw size={15} /> Try again</button>
      </div>}

      <div className="live-scores-toolbar">
        <label className="relative block min-w-0 flex-1">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={19} />
          <input className="input pl-11" aria-label="Search matches" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search teams or locations..." />
        </label>
        <span className="inline-flex shrink-0 items-center gap-2 rounded-full bg-orange-500 px-4 py-2.5 text-sm font-bold text-white"><Activity size={16} /> Live sports</span>
      </div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <label className="text-xs font-bold text-slate-500">Sort matches
          <select className="input ml-2 inline-block w-auto py-2" value={sortOrder} onChange={event => setSortOrder(event.target.value)}><option value="latest">Latest</option><option value="starting_soon">Starting soon</option><option value="recently_updated">Recently updated</option></select>
        </label>
      </div>

      <div className="mb-4 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filter by sport">
        {['all', ...LIVE_SPORTS].map(sport => <button key={sport} type="button" onClick={() => setSportFilter(sport)} aria-pressed={sportFilter === sport} className={`shrink-0 rounded-full border px-4 py-2 text-xs font-bold transition ${sportFilter === sport ? 'border-orange-500 bg-orange-500 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-orange-300'}`}>{sport === 'all' ? 'All sports' : sport}</button>)}
      </div>

      <div className="live-scores-layout">
        <aside className="live-scores-filters card p-4">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-black text-slate-800"><Activity size={17} className="text-orange-500" /> Match status</h2>
          <div className="space-y-1.5">
            {statusFilters.map(filter => (
              <button key={filter.value} type="button" onClick={() => setStatusFilter(filter.value)} aria-pressed={statusFilter === filter.value} className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm font-semibold transition ${statusFilter === filter.value ? 'bg-orange-50 text-orange-700' : 'text-slate-600 hover:bg-slate-50'}`}>
                <span className="flex items-center gap-2"><span className={`h-2 w-2 rounded-full ${filter.value === 'live' ? 'bg-emerald-500' : filter.value === 'completed' ? 'bg-slate-300' : 'bg-orange-400'}`} />{filter.label}</span>
                <span className="text-xs text-slate-400">{filter.value === 'all' ? matches.length : matches.filter(match => filter.value === 'live' ? !['finished', 'scheduled'].includes(match.status) : match.status === 'finished').length}</span>
              </button>
            ))}
          </div>
          <div className="mt-4 border-t border-slate-100 pt-4 text-xs leading-5 text-slate-500">Scores refresh automatically while matches are in progress.</div>
        </aside>

        <section className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-lg font-black text-slate-900"><span className="h-2.5 w-2.5 rounded-full bg-orange-500" />Live matches</h2>
            <span className="text-xs font-medium text-slate-500">Showing {visibleMatches.length} of {matches.length}</span>
          </div>
          {loading ? <div className="card p-10 text-center text-sm text-slate-500">Loading live matches…</div> : visibleMatches.length ? (
            <div className="space-y-3 is-visible">
              {visibleMatches.map(match => (
                <article key={match.id} className={`live-match-card overflow-hidden rounded-2xl border shadow-sm transition ${match.status === 'finished' ? 'is-finished' : 'bg-slate-950'} ${String(match.id) === activeId ? 'border-orange-300 ring-1 ring-orange-200' : match.status === 'finished' ? 'border-slate-500' : 'border-slate-800'}`}>
                  <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-white sm:px-5 ${match.status === 'finished' ? 'bg-slate-700' : 'bg-slate-950'}`}>
                    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-wide ${match.status === 'live' ? 'bg-emerald-500 text-white' : 'bg-slate-800 text-slate-200'}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${match.status === 'live' ? 'animate-pulse bg-white' : 'bg-slate-400'}`} />{statusLabels[match.status]}
                    </span>
                    <span className="text-white/40">|</span>
                    <span className="min-w-0 flex-1 truncate text-xs font-bold text-slate-100">{match.sport || 'Kabaddi'} · {match.venue || 'Venue not set'}</span>
                    <span className="text-xs text-slate-400">{periodLabel(match)}</span>
                  </div>
                  <div className={`grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 px-3 py-5 text-white sm:gap-5 sm:px-6 sm:py-6 ${match.status === 'finished' ? 'bg-gradient-to-br from-slate-600 via-slate-700 to-slate-800' : 'bg-gradient-to-br from-slate-950 via-slate-900 to-slate-800'}`}>
                    <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                      <CaptainPhoto src={match.team_photo_a} name={match.team_a} size="h-12 w-12 sm:h-16 sm:w-16" />
                      <div className="min-w-0"><h3 className="truncate text-sm font-black sm:text-lg">{match.team_a}</h3><span className="text-[10px] font-semibold text-slate-400">{match.sport === 'Badminton' ? 'Player' : 'Home'}</span></div>
                    </div>
                    <div className="flex items-center gap-2 sm:gap-4">
                      <strong className="font-mono text-2xl font-black tabular-nums sm:text-4xl">{scoreValue(match, 'a')}</strong>
                      <span className="text-[10px] font-black uppercase text-orange-500 sm:text-sm">vs</span>
                      <strong className="font-mono text-2xl font-black tabular-nums sm:text-4xl">{scoreValue(match, 'b')}</strong>
                    </div>
                    <div className="flex min-w-0 items-center justify-end gap-2 text-right sm:gap-3">
                      <div className="min-w-0"><h3 className="truncate text-sm font-black sm:text-lg">{match.team_b}</h3><span className="text-[10px] font-semibold text-slate-400">{match.sport === 'Badminton' ? 'Player' : 'Away'}</span></div>
                      <CaptainPhoto src={match.team_photo_b} name={match.team_b} size="h-12 w-12 sm:h-16 sm:w-16" />
                    </div>
                  </div>
                  <div className={`flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5 sm:px-5 ${match.status === 'finished' ? 'border-slate-500 bg-slate-700 text-slate-200' : 'border-white/10 bg-slate-950 text-slate-300'}`}>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-medium">
                      <span className="inline-flex items-center gap-1.5"><Clock3 size={13} />{periodLabel(match)} · {progressDetail(match)}</span>
                      {match.venue && <span className="inline-flex items-center gap-1.5"><MapPin size={13} />{match.venue}</span>}
                    </div>
                    <button type="button" onClick={() => showMatchDetails(match.id)} className="rounded-lg border border-orange-500 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-orange-500" aria-expanded={String(match.id) === activeId}>View details <span aria-hidden="true">→</span></button>
                  </div>
                </article>
              ))}
            </div>
          ) : <div className="card p-8 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-50 text-orange-600"><Activity size={23} /></div>
            <h3 className="mt-3 font-black text-slate-900">{matches.length ? 'No matches found' : 'No live matches yet'}</h3>
            <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">{matches.length ? 'Try another sport, team name or match status.' : 'Start a match to put the first live score on Athlenet.'}</p>
          </div>}

          {activeMatch && <section id="live-match-details" ref={detailsRef} className="card mt-4 scroll-mt-24 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4 sm:px-5">
              <div><h2 className="font-black text-slate-900">{activeMatch.team_a} <span className="font-normal text-slate-400">vs</span> {activeMatch.team_b}</h2><p className="mt-1 text-xs text-slate-500">{activeMatch.sport || 'Kabaddi'} · {activeMatch.venue || 'Venue not set'} · Scoring by @{activeMatch.creator}</p></div>
              {!noClock && activeMatch.status !== 'scheduled' && <div className="inline-flex items-center gap-2 rounded-lg bg-slate-100 px-3 py-2 font-mono text-sm font-black tabular-nums text-slate-800"><Timer size={15} className="text-orange-500" />{formatClock(remainingSeconds(activeMatch, now))} remaining</div>}
            </div>

            {isManager && activeMatch.status !== 'finished' && <div className="p-4 sm:p-5">
              {activeMatch.status === 'scheduled' ? <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-slate-600">This match is scheduled{activeMatch.scheduled_at ? ` for ${new Date(activeMatch.scheduled_at).toLocaleString()}` : ''}.</p><button type="button" onClick={() => changeMatchState('start')} disabled={busy} className="btn-primary"><Play size={15}/>Start match</button></div> : <>
              <div className="mb-3 flex items-center gap-2 text-xs font-black uppercase tracking-wide text-slate-600"><Shield size={15} className="text-orange-500" /> {activeMatch.sport === 'Cricket' ? 'Record a ball' : activeMatch.sport === 'Football' ? 'Record a goal' : activeMatch.sport === 'Kho-Kho' ? 'Record a play' : 'Record a scoring play'}</div>
              {activeMatch.status === 'live' && <div className="grid gap-3 sm:grid-cols-2">
                {['a', 'b'].filter(team => !['Cricket', 'Kho-Kho'].includes(activeMatch.sport) || team === (activeMatch.active_team || 'a')).map(team => {
                  const name = team === 'a' ? activeMatch.team_a : activeMatch.team_b;
                  return <div key={team} className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                    <p className="mb-2 truncate text-xs font-bold text-slate-800">{name}{activeMatch.sport === 'Cricket' ? ' · batting' : activeMatch.sport === 'Kho-Kho' ? ' · active turn' : ''}</p>
                    <div className="flex flex-wrap gap-2">
                      {scoringPlays[activeMatch.sport || 'Kabaddi'].map(play => <button key={play.type} type="button" onClick={() => recordPlay(team, play.type)} disabled={busy} className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[11px] font-bold text-slate-700 transition hover:border-orange-300 hover:bg-orange-50 disabled:opacity-50">{play.label}{play.points > 0 && <span className="text-orange-600"> +{play.points}</span>}</button>)}
                    </div>
                  </div>;
                })}
              </div>}
              <div className="mt-4 flex flex-wrap gap-2">
                {activeMatch.clock_seconds > 0 && activeMatch.status === 'live' && <button type="button" onClick={() => changeMatchState('pause')} disabled={busy} className="btn-ghost"><Pause size={15} /> Pause clock</button>}
                {['Kabaddi', 'Football'].includes(activeMatch.sport) && activeMatch.status === 'live' && activeMatch.period === 1 && <button type="button" onClick={() => changeMatchState('halftime')} disabled={busy} className="btn-ghost">End first half</button>}
                {activeMatch.sport === 'Cricket' && <button type="button" onClick={() => changeMatchState('end_innings')} disabled={busy} className="btn-ghost">{activeMatch.period === 1 ? 'End first innings' : 'End innings'}</button>}
                {activeMatch.sport === 'Kho-Kho' && <button type="button" onClick={() => changeMatchState('next_turn')} disabled={busy} className="btn-ghost">End turn {activeMatch.period}</button>}
                {activeMatch.clock_seconds > 0 && ['paused', 'halftime'].includes(activeMatch.status) && <button type="button" onClick={() => changeMatchState('resume')} disabled={busy} className="btn-ghost"><Play size={15} />{activeMatch.status === 'halftime' ? 'Start second half' : 'Resume clock'}</button>}
                <button type="button" onClick={() => changeMatchState('finish')} disabled={busy} className="btn-ghost">Finish match</button>
              </div>
              </>}
            </div>}

            {isManager && <form onSubmit={correctScore} className="grid gap-2 border-t border-slate-100 p-4 sm:grid-cols-[1fr_1fr_2fr_auto] sm:px-5">
              <label className="text-xs font-bold text-slate-600">{activeMatch.team_a} score<input className="input mt-1" type="number" min="0" max="100000" required value={correction.score_a} onChange={event => setCorrection(current => ({...current,score_a:event.target.value}))}/></label>
              <label className="text-xs font-bold text-slate-600">{activeMatch.team_b} score<input className="input mt-1" type="number" min="0" max="100000" required value={correction.score_b} onChange={event => setCorrection(current => ({...current,score_b:event.target.value}))}/></label>
              <label className="text-xs font-bold text-slate-600">Correction reason<input className="input mt-1" maxLength="500" required value={correction.reason} onChange={event => setCorrection(current => ({...current,reason:event.target.value}))}/></label>
              <button className="btn-ghost self-end" disabled={busy}>Correct score</button>
            </form>}

            <div className="flex flex-wrap justify-end gap-3 border-t border-slate-100 p-4 text-sm">
              <a className="inline-flex items-center gap-1 font-bold text-emerald-700 hover:underline" href={`https://wa.me/?text=${encodeURIComponent(`${activeMatch.team_a} ${scoreValue(activeMatch,'a')} - ${scoreValue(activeMatch,'b')} ${activeMatch.team_b} · ${window.location.origin}/live-scores`)}`} target="_blank" rel="noreferrer"><Share2 size={15}/>Share score on WhatsApp</a>
              {activeMatch.tournament_id && <a className="font-bold text-orange-600 hover:underline" href={`/tournaments/${activeMatch.tournament_id}`}>Tournament details</a>}
            </div>
            {activeMatch.events?.length > 0 && <div className="border-t border-slate-100 p-4 sm:px-5">
              <h3 className="mb-2 text-xs font-black uppercase tracking-wide text-slate-500">Recent scoring plays</h3>
              <div className="divide-y divide-slate-100">
                {activeMatch.events.map(event => <div key={event.id} className="flex items-center justify-between gap-3 py-2 text-sm first:pt-0 last:pb-0"><span className="min-w-0 truncate"><strong className="text-slate-800">{event.team === 'a' ? activeMatch.team_a : activeMatch.team_b}</strong><span className="text-slate-500"> · {eventLabel(event, activeMatch.sport)}</span></span><span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-black text-emerald-700">{eventValue(event, activeMatch.sport)}</span></div>)}
              </div>
            </div>}
          </section>}
        </section>

        {user?.user?.id && !assignedOnly && <aside className="live-scores-create card p-4 sm:p-5">
          <div className="mb-4 flex items-center gap-2"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-orange-100 text-orange-600"><Plus size={18} /></span><div><h2 className="font-black text-slate-900">Start a match</h2><p className="text-[11px] text-slate-500">Choose a sport to load its scoring rules</p></div></div>
          <form onSubmit={createMatch} className="space-y-3">
            <div><label className="label" htmlFor="live-sport">Sport</label><select id="live-sport" className="input py-2.5" value={teams.sport} onChange={event => setTeams(current => ({ ...current, sport: event.target.value, period_minutes: timedPeriodDefaults[event.target.value] || '' }))}>{LIVE_SPORTS.map(sport => <option key={sport} value={sport}>{sport}</option>)}</select></div>
            <div><label className="label" htmlFor="live-team-a">{teams.sport === 'Badminton' ? 'Player A' : 'Home team'}</label><input id="live-team-a" className="input py-2.5" value={teams.team_a} onChange={event => setTeams(current => ({ ...current, team_a: event.target.value }))} maxLength={80} required placeholder={teams.sport === 'Badminton' ? 'Enter player name' : 'Enter team name'} /></div>
            <PhotoPicker id="live-team-a-photo" label={teams.sport === 'Badminton' ? 'Player A photo' : 'Home captain photo'} file={teams.team_photo_a} onChange={file => setTeams(current => ({ ...current, team_photo_a: file }))} />
            <div><label className="label" htmlFor="live-team-b">{teams.sport === 'Badminton' ? 'Player B' : 'Away team'}</label><input id="live-team-b" className="input py-2.5" value={teams.team_b} onChange={event => setTeams(current => ({ ...current, team_b: event.target.value }))} maxLength={80} required placeholder={teams.sport === 'Badminton' ? 'Enter player name' : 'Enter team name'} /></div>
            <PhotoPicker id="live-team-b-photo" label={teams.sport === 'Badminton' ? 'Player B photo' : 'Away captain photo'} file={teams.team_photo_b} onChange={file => setTeams(current => ({ ...current, team_photo_b: file }))} />
            {teams.sport === 'Cricket' && <div><label className="label" htmlFor="live-overs">Overs per innings</label><input id="live-overs" className="input py-2.5" type="number" min="1" max="50" value={teams.overs_limit} onChange={event => setTeams(current => ({ ...current, overs_limit: event.target.value }))} required /></div>}
            {timedPeriodDefaults[teams.sport] && <div><label className="label" htmlFor="live-period-minutes">Minutes per {teams.sport === 'Kho-Kho' ? 'turn' : 'half'}</label><input id="live-period-minutes" className="input py-2.5" type="number" min="1" max="240" step="1" value={teams.period_minutes} onChange={event => setTeams(current => ({ ...current, period_minutes: event.target.value }))} required /><p className="mt-1 text-[11px] text-slate-500">Set the duration for each {teams.sport === 'Kho-Kho' ? 'turn' : 'half'} (1–240 minutes).</p></div>}
            <div><label className="label" htmlFor="live-venue">Venue <span className="font-normal text-slate-400">(optional)</span></label><input id="live-venue" className="input py-2.5" value={teams.venue} onChange={event => setTeams(current => ({ ...current, venue: event.target.value }))} maxLength={120} placeholder="Stadium or city" /></div>
            <button type="submit" disabled={busy} className="btn-primary w-full"><Play size={16} />{busy ? 'Starting…' : `Start ${teams.sport} match`}</button>
            <p className="text-[11px] leading-5 text-slate-500">{progressDetail({ sport: teams.sport, period: 1, active_team: 'a', team_a: teams.team_a, balls_a: 0, overs_limit: teams.overs_limit })}. {timedPeriodDefaults[teams.sport] ? 'The live clock uses your chosen period duration.' : 'Captain/player photos are optional.'}</p>
          </form>
        </aside>}
      </div>
    </div>
  );
}
