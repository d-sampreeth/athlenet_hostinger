const EMAIL_ADDRESS = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function publicUsername(value) {
  const username = typeof value === 'string' ? value.trim() : '';
  return username && !EMAIL_ADDRESS.test(username) ? username : '';
}

export function publicDisplayName(user) {
  const candidates = [
    `${user?.first_name || ''} ${user?.last_name || ''}`.trim(),
    user?.full_name,
    user?.name,
  ];

  return candidates.find((candidate) =>
    typeof candidate === 'string' && candidate.trim() && !EMAIL_ADDRESS.test(candidate.trim())
  )?.trim() || publicUsername(user?.username) || 'Athlenet member';
}
