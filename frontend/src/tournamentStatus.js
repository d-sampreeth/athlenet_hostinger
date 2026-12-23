export const TOURNAMENT_STATUS_FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'live', label: 'Live' },
  { value: 'expired', label: 'Expired' },
];

export const TOURNAMENT_STATUS_META = {
  upcoming: { label: 'Upcoming', className: 'bg-sky-50 text-sky-700' },
  live: { label: 'Live tournament', className: 'bg-emerald-50 text-emerald-700' },
  expired: { label: 'Expired', className: 'bg-slate-100 text-slate-500' },
};

function localDateString(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getTournamentStatus(startDate, endDate, today = localDateString(new Date())) {
  const end = endDate || startDate;
  if (startDate > today) return 'upcoming';
  if (end < today) return 'expired';
  return 'live';
}
