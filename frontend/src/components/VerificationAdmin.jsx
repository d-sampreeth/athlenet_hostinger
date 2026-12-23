import { useEffect, useState } from 'react';
import { Check, ExternalLink, ShieldCheck, X } from 'lucide-react';
import { API } from '../api';

function VerificationAdmin() {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [working, setWorking] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await API.get('/admin/verifications/');
      setRequests(response.data);
    } catch (requestError) {
      setError(requestError.response?.data?.detail || 'Unable to load verification requests.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const review = async (request, decision) => {
    const note = decision === 'rejected' ? window.prompt('Reason for rejecting this verification request:') : '';
    if (decision === 'rejected' && note === null) return;

    const key = `${request.role}-${request.verification_id}`;
    setWorking(key);
    setError('');
    try {
      await API.patch(`/admin/verifications/${request.role}/${request.verification_id}/`, { decision, note });
      setRequests(current => current.filter(item => `${item.role}-${item.verification_id}` !== key));
    } catch (requestError) {
      setError(requestError.response?.data?.detail || 'Unable to update this verification request.');
    } finally {
      setWorking('');
    }
  };

  return <div className="page-wide">
    <div className="mb-6 flex items-center gap-3">
      <div className="rounded-xl bg-orange-100 p-2.5 text-orange-600"><ShieldCheck size={22}/></div>
      <div><h1 className="text-3xl font-black text-slate-900">Admin dashboard</h1><p className="text-sm text-slate-500">Review the submitted player and coach documents.</p></div>
    </div>
    {error && <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
    <h2 className="mb-3 text-lg font-black">Verification reviews</h2>
    {loading ? <div className="card p-8 text-center text-sm text-slate-500">Loading verification requests...</div>
      : requests.length ? <div className="space-y-4">{requests.map(request => {
        const key = `${request.role}-${request.verification_id}`;
        const name = `${request.first_name || ''} ${request.last_name || ''}`.trim() || request.username;
        return <article key={key} className="card p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <span className="pill capitalize">{request.role}</span>
              <h2 className="mt-2 text-lg font-black">{name}</h2>
              <p className="text-sm text-slate-500">@{request.username}</p>
              {request.sport && <p className="mt-2 text-sm text-slate-600">Sport: {request.sport}</p>}
              {request.academy && <p className="text-sm text-slate-600">Academy: {request.academy}</p>}
              {request.document_title && <p className="mt-2 text-sm font-semibold text-slate-700">Achievement: {request.document_title}</p>}
              <a href={request.document_url} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-2 text-sm font-bold text-orange-600 hover:underline">
                Review {request.document_label} <ExternalLink size={15}/>
              </a>
            </div>
            <div className="flex shrink-0 gap-2">
              <button type="button" disabled={Boolean(working)} onClick={() => review(request, 'verified')} className="btn-primary"><Check size={16}/>{working === key ? 'Saving...' : 'Approve'}</button>
              <button type="button" disabled={Boolean(working)} onClick={() => review(request, 'rejected')} className="btn-ghost text-red-700"><X size={16}/>Reject</button>
            </div>
          </div>
        </article>;
      })}</div>
        : <div className="card p-8 text-center text-sm text-slate-500">No verification requests are awaiting review.</div>}
    <button type="button" onClick={load} disabled={loading} className="btn-ghost mt-5">Refresh requests</button>
  </div>;
}

export default VerificationAdmin;
