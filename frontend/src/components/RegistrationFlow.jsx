import { useState } from 'react';
import { ArrowLeft, ArrowRight, Check, UserRound, Users, Volleyball } from 'lucide-react';
import { Link } from 'react-router-dom';

const accountTypes = [
  { value: 'player', label: 'Player', description: 'Build your player profile and find opportunities.', icon: Volleyball },
  { value: 'coach', label: 'Coach', description: 'Connect with athletes and grow your coaching network.', icon: UserRound },
  { value: 'user', label: 'General User', description: 'Join the community and follow sports stories.', icon: Users },
];

function isValidMobile(value) {
  return /^[6-9]\d{9}$/.test(value) && [...value].every(digit => [...value].filter(item => item === digit).length <= 6);
}

function RegistrationFlow({ register, completeRegistration }) {
  const [step, setStep] = useState('type');
  const [role, setRole] = useState('');
  const [details, setDetails] = useState({ username: '', email: '', phone: '', password: '', confirmPassword: '' });
  const [tokens, setTokens] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const update = (field, value) => setDetails(current => ({ ...current, [field]: value }));
  const selectedType = accountTypes.find(type => type.value === role);

  const submit = async event => {
    event.preventDefault();
    setError('');
    if (!isValidMobile(details.phone)) {
      setError('Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.');
      return;
    }
    if (details.password !== details.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setBusy(true);
    try {
      const result = await register({
        username: details.username.trim().toLowerCase(),
        email: details.email.trim().toLowerCase(),
        phone: details.phone,
        password: details.password,
        role,
      });
      setTokens(result);
      setStep('success');
    } catch (requestError) {
      setError(requestError.response?.data?.detail || 'Unable to create your account. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const enterCommunity = async () => {
    setBusy(true);
    setError('');
    try {
      await completeRegistration(tokens);
      window.location.assign('/');
    } catch (requestError) {
      setError(requestError.response?.data?.detail || 'Your account was created, but we could not sign you in. Please log in.');
      setBusy(false);
    }
  };

  return <main className="flex min-h-screen items-center justify-center bg-slate-100 p-4 sm:p-8">
    <section className="w-full max-w-2xl rounded-3xl bg-white p-6 shadow-xl sm:p-10">
      <div className="mb-8 flex items-center justify-center gap-3">
        <img src="/athlenet-nav-mark.png" alt="Athlenet mark" className="h-12 w-12 object-contain"/>
        <img src="/athlenet-nav-wordmark.png" alt="Athlenet" className="h-9 w-36 object-contain"/>
      </div>

      {step === 'type' && <>
        <p className="text-center text-xs font-black uppercase tracking-[0.2em] text-orange-600">Step 2 of 3 · Account type</p>
        <h1 className="mt-2 text-center text-3xl font-black text-slate-900">How will you join Athlenet?</h1>
        <p className="mt-2 text-center text-sm text-slate-500">Choose the account type that best describes you.</p>
        <div className="mt-7 grid gap-3 sm:grid-cols-3">
          {accountTypes.map(({ value, label, description, icon: Icon }) => <button
            type="button"
            key={value}
            onClick={() => setRole(value)}
            aria-pressed={role === value}
            className={`rounded-2xl border p-5 text-left transition ${role === value ? 'border-orange-400 bg-orange-50 ring-2 ring-orange-100' : 'border-slate-200 hover:border-orange-200 hover:bg-slate-50'}`}
          >
            <Icon className={role === value ? 'text-orange-600' : 'text-slate-500'} size={24}/>
            <span className="mt-3 block font-black text-slate-900">{label}</span>
            <span className="mt-1 block text-xs leading-5 text-slate-500">{description}</span>
          </button>)}
        </div>
        <button type="button" disabled={!role} onClick={() => setStep('details')} className="btn-primary mt-7 w-full">
          Continue <ArrowRight size={18}/>
        </button>
      </>}

      {step === 'details' && <>
        <button type="button" onClick={() => setStep('type')} className="mb-5 inline-flex items-center gap-2 text-sm font-bold text-slate-500 hover:text-slate-900">
          <ArrowLeft size={16}/> Change account type
        </button>
        <p className="text-xs font-black uppercase tracking-[0.2em] text-orange-600">Step 3 of 3 · {selectedType?.label}</p>
        <h1 className="mt-2 text-3xl font-black text-slate-900">Create your account</h1>
        <p className="mt-2 text-sm text-slate-500">You can add your profile details after joining.</p>
        <form onSubmit={submit} className="mt-6 space-y-4">
          <div>
            <label className="label" htmlFor="signup-username">Username</label>
            <input id="signup-username" name="username" value={details.username} onChange={event => update('username', event.target.value)} autoComplete="username" required maxLength={150} className="input"/>
          </div>
          <div>
            <label className="label" htmlFor="signup-email">Email address</label>
            <input id="signup-email" name="email" type="email" value={details.email} onChange={event => update('email', event.target.value)} autoComplete="email" required maxLength={254} className="input"/>
          </div>
          <div>
            <label className="label" htmlFor="signup-phone">Mobile number</label>
            <input id="signup-phone" name="phone" type="tel" inputMode="numeric" value={details.phone} onChange={event => update('phone', event.target.value.replace(/\D/g, '').slice(0, 10))} autoComplete="tel-national" required pattern="[6-9][0-9]{9}" maxLength={10} title="Enter a valid 10-digit Indian mobile number." className="input"/>
            <p className="mt-1 text-xs text-slate-500">Enter a 10-digit Indian mobile number.</p>
          </div>
          <div>
            <label className="label" htmlFor="signup-password">Password</label>
            <input id="signup-password" name="password" type="password" value={details.password} onChange={event => update('password', event.target.value)} autoComplete="new-password" required minLength={8} pattern="(?=.*[a-z])(?=.*[A-Z])(?=.*[^A-Za-z0-9]).{8,}" title="Use at least 8 characters, including an uppercase letter, a lowercase letter, and a special character." className="input"/>
            <p className="mt-1 text-xs text-slate-500">At least 8 characters, with uppercase, lowercase, and a special character.</p>
          </div>
          <div>
            <label className="label" htmlFor="signup-confirm-password">Confirm password</label>
            <input id="signup-confirm-password" name="confirm_password" type="password" value={details.confirmPassword} onChange={event => update('confirmPassword', event.target.value)} autoComplete="new-password" required className="input"/>
          </div>
          {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          <button disabled={busy} className="btn-primary w-full">{busy ? 'Creating account...' : 'Create account'}</button>
        </form>
      </>}

      {step === 'success' && <div className="py-3 text-center">
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50 text-emerald-600"><Check size={32}/></div>
        <h1 className="text-3xl font-black text-slate-900">Account created successfully.</h1>
        <p className="mt-3 text-slate-600">Your account type is <span className="font-black text-orange-600">{selectedType?.label}</span>.</p>
        <button type="button" disabled={busy} onClick={enterCommunity} className="btn-primary mt-8 w-full">
          {busy ? 'Entering...' : 'Enter sports community'} <ArrowRight size={18}/>
        </button>
        {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
      </div>}
      <p className="mt-7 text-center text-sm text-slate-500">Already have an account? <Link to="/login" className="font-bold text-orange-600 hover:underline">Sign in</Link></p>
    </section>
  </main>;
}

export default RegistrationFlow;
