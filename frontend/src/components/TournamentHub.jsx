import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Bell, CalendarDays, CheckCircle2, MapPin, Share2, ShieldCheck, Trophy } from 'lucide-react';
import { API } from '../api';
import { SPORTS } from '../sports';

const levels = ['District', 'Mandal', 'State'];
const initialForm = { name: '', sport: 'Kabaddi', level: 'District', start_date: '', end_date: '', venue: '', village: '', mandal: '', district: '', state: '', description: '' };
const tournamentFields = [
  ['name', 'Tournament name'], ['sport', 'Sport'], ['level', 'Tournament level'],
  ['start_date', 'Start date'], ['end_date', 'End date'], ['venue', 'Venue / ground'],
  ['village', 'Village'], ['mandal', 'Mandal'], ['district', 'District'], ['state', 'State'],
];
const dateLabel = value => value ? new Date(`${String(value).slice(0, 10)}T00:00:00`).toLocaleDateString() : 'Date to be announced';
const matchStatus = { scheduled: 'Starting soon', live: 'Live', paused: 'Paused', halftime: 'Half-time', finished: 'Completed' };

function Alert({ children }) {
  return <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{children}</div>;
}

function tournamentFormFields(form, setForm) {
  return <div className="grid gap-3 sm:grid-cols-2">
    {tournamentFields.map(([key, label]) => <label key={key} className="text-xs font-bold text-slate-600">{label}
      {key === 'sport' ? <select className="input mt-1" value={form[key]} onChange={event => setForm(current => ({ ...current, [key]: event.target.value }))}>{SPORTS.map(sport => <option key={sport}>{sport}</option>)}</select>
        : key === 'level' ? <select className="input mt-1" value={form[key]} onChange={event => setForm(current => ({ ...current, [key]: event.target.value }))}>{levels.map(level => <option key={level}>{level}</option>)}</select>
          : <input className="input mt-1" type={key.includes('date') ? 'date' : 'text'} maxLength={key === 'name' ? 180 : undefined} required={['name', 'start_date', 'end_date'].includes(key)} value={form[key]} onChange={event => setForm(current => ({ ...current, [key]: event.target.value }))} />}</label>)}
    <label className="text-xs font-bold text-slate-600 sm:col-span-2">Tournament details
      <textarea className="input mt-1 min-h-24" maxLength={5000} value={form.description} onChange={event => setForm(current => ({ ...current, description: event.target.value }))} />
    </label>
  </div>;
}

function TournamentCard({ tournament }) {
  return <Link to={`/tournaments/${tournament.id}`} className="card block p-5 transition hover:-translate-y-0.5 hover:shadow-lg">
    <div className="flex items-start justify-between gap-3"><div><p className="text-xs font-black uppercase tracking-wide text-orange-600">{tournament.sport} · {tournament.level}</p><h2 className="mt-1 text-lg font-black text-slate-900">{tournament.name}</h2></div>
      {tournament.verified && <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-black text-emerald-700"><ShieldCheck size={14}/>Verified</span>}</div>
    <p className="mt-3 flex items-center gap-2 text-sm text-slate-600"><CalendarDays size={15}/>{dateLabel(tournament.start_date)} – {dateLabel(tournament.end_date)}</p>
    <p className="mt-1 flex items-center gap-2 text-sm text-slate-600"><MapPin size={15}/>{[tournament.venue, tournament.village, tournament.mandal, tournament.district, tournament.state].filter(Boolean).join(', ') || 'Location to be announced'}</p>
    <p className="mt-3 text-xs font-semibold text-slate-500">{tournament.team_count ?? 0} teams · {tournament.match_count ?? 0} matches · Organizer @{tournament.organizer}</p>
  </Link>;
}

function MatchCard({ match }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (match.status !== 'live' || !match.clock_started_at) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [match.status, match.clock_started_at]);
  const score = match.sport === 'Cricket'
    ? `${match.score_a}/${match.wickets_a || 0} – ${match.score_b}/${match.wickets_b || 0}`
    : ['Volleyball','Badminton'].includes(match.sport)
      ? `${match.sets_a || 0} (${match.score_a}) – ${match.sets_b || 0} (${match.score_b})`
      : `${match.score_a} – ${match.score_b}`;
  const resultA = ['Volleyball','Badminton'].includes(match.sport) ? Number(match.sets_a) : Number(match.score_a);
  const resultB = ['Volleyball','Badminton'].includes(match.sport) ? Number(match.sets_b) : Number(match.score_b);
  const outcome = match.status !== 'finished' ? '' : resultA === resultB
    ? 'Tie'
    : `${resultA > resultB ? match.team_a : match.team_b} won`;
  const seconds = Number(match.seconds_remaining ?? match.clock_seconds ?? 0);
  const elapsed = match.status === 'live' && match.clock_as_of ? Math.max(0, Math.floor((now - new Date(match.clock_as_of).getTime()) / 1000)) : 0;
  const remaining = Math.max(0, seconds - elapsed);
  const shareUrl = `${window.location.origin}/tournaments/${match.tournament_id}`;
  return <article className="rounded-xl border border-slate-200 bg-white p-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><span className={`rounded-full px-2.5 py-1 text-[10px] font-black ${match.status === 'live' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{matchStatus[match.status] || match.status}</span>
      <span className="text-xs text-slate-500">{match.scheduled_at ? new Date(match.scheduled_at).toLocaleString() : dateLabel(match.created_at)}{match.status === 'live' && match.clock_seconds > 0 ? ` · ${String(Math.floor(remaining / 60)).padStart(2,'0')}:${String(remaining % 60).padStart(2,'0')} remaining` : ''}</span></div>
    <div className="my-3 flex items-center justify-between gap-2"><span className="min-w-0 flex-1 truncate font-bold text-slate-800">{match.team_a}<small className="block text-xs font-normal text-slate-500">{match.captain_a || 'Captain not listed'}</small></span><strong className="shrink-0 font-mono text-lg">{score}</strong><span className="min-w-0 flex-1 truncate text-right font-bold text-slate-800">{match.team_b}<small className="block text-xs font-normal text-slate-500">{match.captain_b || 'Captain not listed'}</small></span></div>
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500"><span>{match.venue || 'Venue not set'}{match.period ? ` · Period ${match.period}` : ''}{outcome ? ` · ${outcome}` : ''}</span><a className="font-bold text-emerald-700 hover:underline" href={`https://wa.me/?text=${encodeURIComponent(`${match.team_a} ${score} ${match.team_b} · ${shareUrl}`)}`} target="_blank" rel="noreferrer">Share score</a></div>
  </article>;
}

export default function TournamentHub({ mode = 'public', user }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [detail, setDetail] = useState(null);
  const [selected, setSelected] = useState(null);
  const [form, setForm] = useState(initialForm);
  const [filters, setFilters] = useState({ q: '', sport: '', level: '', state: '', district: '', mandal: '', village: '', match_status: '', sort: 'latest' });
  const [teamForm, setTeamForm] = useState({ name: '', captain_name: '', logo: '', photo: '' });
  const [schedule, setSchedule] = useState({ team_a_id: '', team_b_id: '', scheduled_at: '', venue: '', duration_minutes: '', overs_limit: '20' });
  const [staffForm, setStaffForm] = useState({ username: '', role: 'scorer' });
  const [history, setHistory] = useState([]);
  const [matchSort, setMatchSort] = useState('latest');
  const [followingTeams, setFollowingTeams] = useState({});
  const [alertPreferences, setAlertPreferences] = useState({ enabled: false, sport: '', state: '', district: '', mandal: '', village: '' });
  const [following, setFollowing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const loadList = useCallback(async (params = {}) => {
    setLoading(true);
    setError('');
    try {
      const path = mode === 'organizer' ? '/organizer/tournaments/' : mode === 'admin' ? '/admin/tournaments/' : '/tournaments/';
      const response = await API.get(path, { params: mode === 'public' ? params : undefined });
      setItems(response.data);
    } catch (requestError) {
      setError(requestError.response?.data?.detail || 'Could not load tournaments.');
    } finally { setLoading(false); }
  }, [mode]);

  const loadDetail = useCallback(async (tournamentId, showLoader = true) => {
    if (showLoader) setLoading(true);
    setError('');
    try {
      const path = mode === 'organizer' ? `/organizer/tournaments/${tournamentId}/` : `/tournaments/${tournamentId}/`;
      const response = await API.get(path);
      setDetail(response.data);
      if (mode === 'organizer') setSelected(response.data);
      if (mode === 'public' && showLoader) {
        const historyResponse = await API.get(`/tournaments/${tournamentId}/history/`);
        setHistory(historyResponse.data);
      }
    } catch (requestError) {
      setError(requestError.response?.data?.detail || 'Could not load this tournament.');
    } finally { if (showLoader) setLoading(false); }
  }, [mode]);

  useEffect(() => {
    if (id) {
      loadDetail(id);
      if (mode === 'public') {
        const timer = window.setInterval(() => loadDetail(id, false), 3000);
        return () => window.clearInterval(timer);
      }
    } else loadList();
  }, [id, loadDetail, loadList]);

  useEffect(() => {
    if (mode !== 'public' || !user?.user?.id) return;
    API.get('/me/tournament-alerts/').then(response => setAlertPreferences(response.data)).catch(() => setError('Could not load tournament alert preferences.'));
  }, [mode, user?.user?.id]);

  useEffect(() => {
    if (!id || mode !== 'public' || !user?.user?.id) return;
    API.get(`/tournaments/${id}/follow/`).then(response => setFollowing(response.data.following))
      .catch(requestError => setError(requestError.response?.data?.detail || 'Could not load tournament follow settings.'));
  }, [id, mode, user?.user?.id]);
  const teamIds = detail?.teams?.map(team => team.id).join(',') || '';
  useEffect(() => {
    if (!teamIds || mode !== 'public' || !user?.user?.id) return;
    Promise.all(teamIds.split(',').map(teamId => API.get(`/teams/${teamId}/follow/`).then(response => [teamId,response.data.following])))
      .then(entries => setFollowingTeams(Object.fromEntries(entries)))
      .catch(() => setError('Could not load team follow settings.'));
  }, [teamIds, mode, user?.user?.id]);

  const filtered = mode === 'public' ? items.filter(item => {
    const text = filters.q.trim().toLowerCase();
    return (!filters.sport || item.sport.toLowerCase() === filters.sport.toLowerCase())
      && (!filters.level || item.level === filters.level)
      && (!filters.state || item.state?.toLowerCase().includes(filters.state.toLowerCase()))
      && (!filters.district || item.district?.toLowerCase().includes(filters.district.toLowerCase()))
      && (!filters.mandal || item.mandal?.toLowerCase().includes(filters.mandal.toLowerCase()))
      && (!filters.village || item.village?.toLowerCase().includes(filters.village.toLowerCase()))
      && (!text || [item.name, item.sport, item.venue, item.village, item.mandal, item.district, item.state].some(value => value?.toLowerCase().includes(text)));
  }) : items;
  const sortedTournamentMatches = (detail?.matches || []).slice().sort((a,b) => {
    if (matchSort === 'starting_soon') return new Date(a.scheduled_at || '9999-12-31') - new Date(b.scheduled_at || '9999-12-31');
    if (matchSort === 'recently_updated') return new Date(b.updated_at) - new Date(a.updated_at);
    return new Date(b.created_at) - new Date(a.created_at);
  });
  const scheduledMatches = sortedTournamentMatches.filter(match => match.status === 'scheduled');
  const liveMatches = sortedTournamentMatches.filter(match => ['live','paused','halftime'].includes(match.status));
  const completedMatches = sortedTournamentMatches.filter(match => match.status === 'finished');

  const submitTournament = async event => {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      const response = selected
        ? await API.patch(`/organizer/tournaments/${selected.id}/`, form)
        : await API.post('/organizer/tournaments/', form);
      setForm(initialForm); setSelected(null); await loadList();
      if (!id) navigate(`/organizer?tournament=${response.data.id}`);
    } catch (requestError) {
      setError(requestError.response?.data?.detail || 'Could not submit the tournament.');
    } finally { setBusy(false); }
  };

  const loadOrganizerDetail = async tournament => {
    setSelected(tournament);
    setForm({ name: tournament.name, sport: tournament.sport, level: tournament.level, start_date: String(tournament.start_date).slice(0, 10), end_date: String(tournament.end_date).slice(0, 10), venue: tournament.venue || '', village: tournament.village || '', mandal: tournament.mandal || '', district: tournament.district || '', state: tournament.state || '', description: tournament.description || '' });
    await loadDetail(tournament.id);
  };

  const addTeam = async event => {
    event.preventDefault();
    if (!selected) return;
    setBusy(true); setError('');
    try {
      await API.post(`/tournaments/${selected.id}/teams/`, teamForm);
      setTeamForm({ name: '', captain_name: '', logo: '', photo: '' });
      await loadDetail(selected.id);
    } catch (requestError) { setError(requestError.response?.data?.detail || 'Could not add the team.'); }
    finally { setBusy(false); }
  };

  const scheduleMatch = async event => {
    event.preventDefault();
    if (!selected) return;
    setBusy(true); setError('');
    try {
      const defaults = { Kabaddi: '20', Football: '45', 'Kho-Kho': '9' };
      await API.post(`/tournaments/${selected.id}/matches/`, { ...schedule, duration_minutes: schedule.duration_minutes || defaults[detail?.sport] || '', scheduled_at: new Date(schedule.scheduled_at).toISOString() });
      setSchedule({ team_a_id: '', team_b_id: '', scheduled_at: '', venue: selected.venue || '', duration_minutes: '', overs_limit: '20' });
      await loadDetail(selected.id);
    } catch (requestError) { setError(requestError.response?.data?.detail || 'Could not schedule the match.'); }
    finally { setBusy(false); }
  };

  const assignStaff = async (event, match) => {
    event.preventDefault();
    if (!selected) return;
    setBusy(true); setError('');
    try {
      await API.post(`/tournaments/${selected.id}/matches/${match.id}/staff/`, staffForm);
      setStaffForm({ username: '', role: 'scorer' });
    } catch (requestError) { setError(requestError.response?.data?.detail || 'Could not assign match staff.'); }
    finally { setBusy(false); }
  };

  const review = async (tournament, decision) => {
    const reason = ['rejected', 'suspended'].includes(decision) ? window.prompt(`Reason for ${decision}:`) : '';
    if (['rejected', 'suspended'].includes(decision) && reason === null) return;
    setBusy(true); setError('');
    try {
      await API.patch(`/admin/tournaments/${tournament.id}/`, { decision, reason });
      await loadList();
    } catch (requestError) { setError(requestError.response?.data?.detail || 'Could not update the tournament status.'); }
    finally { setBusy(false); }
  };

  const follow = async () => {
    try {
      const response = await API.post(`/tournaments/${id}/follow/`);
      setFollowing(response.data.following);
    } catch (requestError) { setError(requestError.response?.data?.detail || 'Could not follow this tournament.'); }
  };

  const followTeam = async teamId => {
    try {
      const response = await API.post(`/teams/${teamId}/follow/`);
      setFollowingTeams(current => ({...current,[teamId]:response.data.following}));
    } catch (requestError) { setError(requestError.response?.data?.detail || 'Could not follow this team.'); }
  };

  const saveAlertPreferences = async event => {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const response = await API.put('/me/tournament-alerts/', alertPreferences);
      setAlertPreferences(response.data);
    } catch (requestError) { setError(requestError.response?.data?.detail || 'Could not save your alert settings.'); }
    finally { setBusy(false); }
  };

  const shareTournament = async () => {
    try {
      const url = window.location.href;
      if (navigator.share) await navigator.share({ title: detail.name, url });
      else if (navigator.clipboard) await navigator.clipboard.writeText(url);
      else setError('Sharing is not available in this browser.');
    } catch (shareError) {
      if (shareError.name !== 'AbortError') setError('Could not share this tournament.');
    }
  };

  if (mode === 'public' && id) return <div className="page-wide py-6">
    {error && <Alert>{error}</Alert>}
    {loading ? <div className="card p-10 text-center text-slate-500">Loading tournament…</div> : detail && <>
      <Link to="/tournaments" className="text-sm font-bold text-orange-600 hover:underline">← All tournaments</Link>
      <section className="card mt-4 p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs font-black uppercase tracking-wide text-orange-600">{detail.sport} · {detail.level}</p><h1 className="mt-2 text-3xl font-black text-slate-900">{detail.name}</h1></div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-2 text-xs font-black text-emerald-700"><ShieldCheck size={16}/>Verified tournament</span></div>
        <p className="mt-4 text-slate-600">{detail.description || 'Tournament details will be updated by the organizer.'}</p>
        <div className="mt-5 grid gap-3 text-sm text-slate-600 sm:grid-cols-2"><p className="flex items-center gap-2"><CalendarDays size={16}/>{dateLabel(detail.start_date)} – {dateLabel(detail.end_date)}</p><p className="flex items-center gap-2"><MapPin size={16}/>{[detail.venue, detail.village, detail.mandal, detail.district, detail.state].filter(Boolean).join(', ') || 'Location not set'}</p><p>Organized by @{detail.organizer}</p></div>
        <div className="mt-5 flex flex-wrap gap-2"><button className="btn-ghost" onClick={shareTournament}><Share2 size={16}/>Share</button>{user?.user?.id && <button className="btn-primary" onClick={follow}><Bell size={16}/>{following ? 'Following' : 'Follow updates'}</button>}</div>
      </section>
      <section className="mt-6"><h2 className="mb-3 flex items-center gap-2 text-xl font-black"><Trophy size={20} className="text-orange-500"/>Participating teams</h2>
        {detail.teams?.length ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{detail.teams.map(team => <article key={team.id} className="card flex items-center gap-3 p-4">{team.logo || team.photo ? <img src={team.logo || team.photo} alt="" className="h-12 w-12 rounded-xl object-cover"/> : <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-orange-50 text-orange-600"><Trophy size={20}/></span>}<div className="min-w-0 flex-1"><h3 className="font-black">{team.name}</h3><p className="text-xs text-slate-500">Captain: {team.captain_name || 'Not listed'}</p>{user?.user?.id && <button className="mt-1 text-xs font-bold text-orange-600" onClick={() => followTeam(team.id)}>{followingTeams[team.id] ? 'Following team' : 'Follow team'}</button>}</div></article>)}</div> : <div className="card p-5 text-sm text-slate-500">Teams have not been added yet.</div>}
      </section>
      {history.length > 0 && <section className="card mt-5 p-4"><h2 className="font-black">Verification history</h2><div className="mt-2 space-y-2">{history.map((item,index)=><p key={`${item.created_at}-${index}`} className="text-sm text-slate-600"><strong className="capitalize">{item.decision}</strong> · {new Date(item.created_at).toLocaleString()}{item.reason ? ` · ${item.reason}` : ''}</p>)}</div></section>}
      <section className="mt-6"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="text-xl font-black">Match schedule and results</h2><label className="text-xs font-bold text-slate-500">Sort <select className="input ml-2 inline-block w-auto py-2" value={matchSort} onChange={event => setMatchSort(event.target.value)}><option value="latest">Latest</option><option value="starting_soon">Starting soon</option><option value="recently_updated">Recently updated</option></select></label></div>{detail.matches?.length ? <div className="space-y-5">
        {[[liveMatches,'Live matches'],[scheduledMatches,'Upcoming matches'],[completedMatches,'Completed matches']].map(([group,label])=>group.length>0&&<div key={label}><h3 className="mb-2 text-sm font-black uppercase tracking-wide text-slate-500">{label}</h3><div className="space-y-3">{group.map(match => <MatchCard key={match.id} match={{ ...match, tournament_id: detail.id }}/>)}</div></div>)}
      </div> : <div className="card p-5 text-sm text-slate-500">Matches have not been scheduled yet.</div>}</section>
    </>}</div>;

  if (mode === 'organizer') return <div className="page-wide py-6">
    <div className="mb-5"><h1 className="text-3xl font-black">Organizer dashboard</h1><p className="mt-1 text-sm text-slate-500">Submit tournaments for verification, manage teams, schedule matches, and assign match staff.</p></div>
    {error && <Alert>{error}</Alert>}
    <section className="card mb-5 p-5"><h2 className="mb-4 font-black">{selected ? `Edit ${selected.name}` : 'Submit a tournament'}</h2>
      <form onSubmit={submitTournament} className="space-y-4">{tournamentFormFields(form, setForm)}<div className="flex gap-2"><button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : selected ? 'Save and resubmit for review' : 'Submit for verification'}</button>{selected && <button type="button" className="btn-ghost" onClick={() => { setSelected(null); setForm(initialForm); }}>Cancel</button>}</div></form>
    </section>
    {selected && <section className="card mb-5 p-5">
      <h2 className="mb-2 font-black">Teams · {selected.name}</h2><p className="mb-4 text-xs text-slate-500">Tournament status: <strong className="capitalize">{detail?.status || selected.status}</strong>. Logos/photos accept image URLs.</p>
      <form onSubmit={addTeam} className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">{[['name','Team name'],['captain_name','Captain'],['logo','Logo URL'],['photo','Team photo URL']].map(([key,label])=><input key={key} className="input" placeholder={label} required={key==='name'} value={teamForm[key]} onChange={event => setTeamForm(current => ({...current,[key]:event.target.value}))}/>)}<button className="btn-primary" disabled={busy}>Add team</button></form>
      <div className="space-y-2">{(detail?.teams || []).map(team => <div key={team.id} className="rounded-lg bg-slate-50 p-3 text-sm"><strong>{team.name}</strong> · Captain {team.captain_name || 'not listed'}</div>)}</div>
      <h3 className="mb-2 mt-6 font-black">Schedule a match</h3>
      {detail?.teams?.length >= 2 ? <form onSubmit={scheduleMatch} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        <select className="input" required value={schedule.team_a_id} onChange={event => setSchedule(current => ({...current,team_a_id:event.target.value}))}><option value="">Team A</option>{detail.teams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}</select>
        <select className="input" required value={schedule.team_b_id} onChange={event => setSchedule(current => ({...current,team_b_id:event.target.value}))}><option value="">Team B</option>{detail.teams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}</select>
        <input className="input" type="datetime-local" required value={schedule.scheduled_at} onChange={event => setSchedule(current => ({...current,scheduled_at:event.target.value}))}/>
        <input className="input" placeholder="Venue" value={schedule.venue} onChange={event => setSchedule(current => ({...current,venue:event.target.value}))}/>
        {['Kabaddi','Football','Kho-Kho'].includes(detail.sport) && <input className="input" type="number" min="1" max="240" placeholder="Period minutes" value={schedule.duration_minutes} onChange={event => setSchedule(current => ({...current,duration_minutes:event.target.value}))}/>}
        {detail.sport === 'Cricket' && <input className="input" type="number" min="1" max="50" placeholder="Overs" value={schedule.overs_limit} onChange={event => setSchedule(current => ({...current,overs_limit:event.target.value}))}/>}
        <button className="btn-primary" disabled={busy}>Schedule match</button>
      </form> : <p className="text-sm text-slate-500">Add at least two teams before scheduling a match.</p>}
      <div className="mt-4 space-y-2">{(detail?.matches || []).map(match => <div key={match.id} className="rounded-lg border p-3 text-sm"><div>{match.team_a} vs {match.team_b} · {matchStatus[match.status]} · {match.scheduled_at ? new Date(match.scheduled_at).toLocaleString() : 'Unscheduled'}</div><form onSubmit={event => assignStaff(event,match)} className="mt-2 flex flex-wrap gap-2"><input className="input max-w-56" placeholder="Scorer/referee username" required value={staffForm.username} onChange={event => setStaffForm(current => ({...current,username:event.target.value}))}/><select className="input max-w-36" value={staffForm.role} onChange={event => setStaffForm(current => ({...current,role:event.target.value}))}><option value="scorer">Scorer</option><option value="referee">Referee</option></select><button className="btn-ghost" disabled={busy}>Assign staff</button><Link to="/live-scores" className="btn-ghost">Open live scores</Link></form></div>)}</div>
    </section>}
    <h2 className="mb-3 text-xl font-black">Your tournament applications</h2>
    {loading ? <p className="card p-6 text-center text-sm text-slate-500">Loading applications…</p> : items.length ? <div className="grid gap-3 lg:grid-cols-2">{items.map(tournament => <article key={tournament.id} className="card p-4"><div className="flex flex-wrap justify-between gap-2"><div><h3 className="font-black">{tournament.name}</h3><p className="text-xs text-slate-500">{tournament.sport} · {tournament.level} · {dateLabel(tournament.start_date)}</p></div><span className="h-fit rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold capitalize">{tournament.status}</span></div>{tournament.rejection_reason && <p className="mt-2 text-sm text-red-700">Review note: {tournament.rejection_reason}</p>}<div className="mt-3 flex gap-2"><button className="btn-ghost" onClick={() => loadOrganizerDetail(tournament)}>Manage</button><button className="btn-ghost" onClick={() => { setSelected(tournament); setForm({ name:tournament.name,sport:tournament.sport,level:tournament.level,start_date:String(tournament.start_date).slice(0,10),end_date:String(tournament.end_date).slice(0,10),venue:tournament.venue||'',village:tournament.village||'',mandal:tournament.mandal||'',district:tournament.district||'',state:tournament.state||'',description:tournament.description||'' }); }}>Edit</button></div></article>)}</div> : <p className="card p-6 text-center text-sm text-slate-500">No tournaments yet. Submit your first application above.</p>}
  </div>;

  if (mode === 'admin') return <div className="page-wide py-6">
    <div className="mb-5 flex items-center gap-3"><ShieldCheck className="text-orange-500"/><div><h1 className="text-3xl font-black">Tournament verification</h1><p className="text-sm text-slate-500">Review applications, approve verified public events, or suspend approved events.</p></div></div>
    {error && <Alert>{error}</Alert>}
    {loading ? <p className="card p-6 text-center text-sm text-slate-500">Loading applications…</p> : items.length ? <div className="space-y-3">{items.map(tournament => <article key={tournament.id} className="card p-5"><div className="flex flex-wrap justify-between gap-3"><div><p className="text-xs font-bold uppercase text-orange-600">{tournament.sport} · {tournament.level} · {tournament.status}</p><h2 className="mt-1 text-xl font-black">{tournament.name}</h2><p className="mt-1 text-sm text-slate-600">Organizer {`${tournament.organizer_first_name || ''} ${tournament.organizer_last_name || ''}`.trim()} (@{tournament.organizer}) · {dateLabel(tournament.start_date)} – {dateLabel(tournament.end_date)}</p><p className="text-sm text-slate-600">Contact: {tournament.organizer_phone || 'Not provided'} · {tournament.organizer_location || 'Location not provided'} {tournament.organizer_pincode ? `(${tournament.organizer_pincode})` : ''}</p><p className="text-sm text-slate-600">{[tournament.venue,tournament.village,tournament.mandal,tournament.district,tournament.state].filter(Boolean).join(', ')}</p><p className="mt-2 text-sm">{tournament.description}</p>{tournament.rejection_reason && <p className="mt-2 text-sm text-red-700">Review note: {tournament.rejection_reason}</p>}{tournament.verification_history?.length > 0 && <div className="mt-3 border-t pt-2 text-xs text-slate-500"><strong>Review history:</strong>{tournament.verification_history.map((item,index)=><p key={`${item.created_at}-${index}`} className="mt-1 capitalize">{item.decision} by @{item.reviewer} · {new Date(item.created_at).toLocaleString()}{item.reason ? ` · ${item.reason}` : ''}</p>)}</div>}</div><div className="flex h-fit flex-wrap gap-2">{tournament.status !== 'approved' && <button className="btn-primary" disabled={busy} onClick={() => review(tournament,'approved')}><CheckCircle2 size={15}/>Approve</button>}{tournament.status === 'pending' && <button className="btn-ghost text-red-700" disabled={busy} onClick={() => review(tournament,'rejected')}>Reject</button>}{tournament.status === 'approved' && <button className="btn-ghost text-red-700" disabled={busy} onClick={() => review(tournament,'suspended')}>Suspend</button>}</div></div></article>)}</div> : <p className="card p-6 text-center text-sm text-slate-500">No tournament applications to review.</p>}
  </div>;

  return <div className="page-wide py-6">
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-black uppercase tracking-wide text-orange-600">Athlenet events</p><h1 className="mt-1 text-3xl font-black">Discover tournaments</h1><p className="mt-1 text-sm text-slate-500">Explore verified tournaments, match schedules, live scores, and results.</p></div>{user?.user?.id && <Link to="/organizer" className="btn-primary">Organizer dashboard</Link>}</div>
    {error && <Alert>{error}</Alert>}
    <form className="card mb-5 grid gap-2 p-4 sm:grid-cols-2 lg:grid-cols-4" onSubmit={event => {event.preventDefault(); loadList(filters);}}>
      <input className="input" placeholder="Search tournaments, teams, locations" value={filters.q} onChange={event => setFilters(current => ({...current,q:event.target.value}))}/>
      <select className="input" value={filters.sport} onChange={event => setFilters(current => ({...current,sport:event.target.value}))}><option value="">All sports</option>{SPORTS.map(sport => <option key={sport}>{sport}</option>)}</select>
      <select className="input" value={filters.level} onChange={event => setFilters(current => ({...current,level:event.target.value}))}><option value="">All levels</option>{levels.map(level => <option key={level}>{level}</option>)}</select>
      <input className="input" placeholder="State" value={filters.state} onChange={event => setFilters(current => ({...current,state:event.target.value}))}/>
      <input className="input" placeholder="District" value={filters.district} onChange={event => setFilters(current => ({...current,district:event.target.value}))}/>
      <input className="input" placeholder="Mandal" value={filters.mandal} onChange={event => setFilters(current => ({...current,mandal:event.target.value}))}/>
      <input className="input" placeholder="Village" value={filters.village} onChange={event => setFilters(current => ({...current,village:event.target.value}))}/>
      <select className="input" value={filters.match_status} onChange={event => setFilters(current => ({...current,match_status:event.target.value}))}><option value="">Any match status</option><option value="live">Live matches</option><option value="completed">Completed matches</option></select>
      <select className="input" value={filters.sort} onChange={event => setFilters(current => ({...current,sort:event.target.value}))}><option value="latest">Latest</option><option value="starting_soon">Starting soon</option><option value="recently_updated">Recently updated</option></select>
      {user?.user?.id && <button type="button" className="btn-ghost" onClick={() => {const nearby={...filters,village:user.location||'',district:user.player_details?.district||'',state:user.player_details?.state||''};setFilters(nearby);loadList(nearby);}}>Use my location</button>}
      <button className="btn-primary sm:col-span-2 lg:col-span-4">Search and filter</button>
    </form>
    {user?.user?.id && <form onSubmit={saveAlertPreferences} className="card mb-5 grid gap-2 p-4 sm:grid-cols-2 lg:grid-cols-4"><div className="flex items-center gap-2 font-black"><Bell size={17} className="text-orange-500"/>Location alerts</div><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={alertPreferences.enabled} onChange={event => setAlertPreferences(current => ({...current,enabled:event.target.checked}))}/>New tournament notifications</label>{[['sport','Sport'],['state','State'],['district','District'],['mandal','Mandal'],['village','Village']].map(([key,label])=><input key={key} className="input" placeholder={`${label} (optional)`} value={alertPreferences[key]} onChange={event => setAlertPreferences(current => ({...current,[key]:event.target.value}))}/>)}<button className="btn-ghost" disabled={busy}>Save alert preferences</button></form>}
    {loading ? <div className="card p-10 text-center text-slate-500">Loading tournaments…</div> : filtered.length ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{filtered.map(tournament => <TournamentCard key={tournament.id} tournament={tournament}/>)}</div> : <div className="card p-10 text-center"><h2 className="font-black">No tournaments found</h2><p className="mt-1 text-sm text-slate-500">Try changing your sport or location filters.</p></div>}
  </div>;
}
