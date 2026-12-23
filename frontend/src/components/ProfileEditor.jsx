import { useState } from 'react';
import { X } from 'lucide-react';
import { API } from '../api';
import { SPORTS } from '../sports';
import { getDistrictsForState, INDIAN_STATES_AND_UTS } from '../indiaLocations';

function TextField({ label, name, value = '', type = 'text', ...props }) {
  return <div><label className="label" htmlFor={`profile-${name}`}>{label}</label><input id={`profile-${name}`} name={name} type={type} defaultValue={value ?? ''} className="input" {...props}/></div>;
}

function SportField({ value = '', sports = SPORTS }) {
  return <div><label className="label" htmlFor="profile-sport">Sport</label><select id="profile-sport" name="sport" defaultValue={value} className="input"><option value="">Choose a sport</option>{sports.map(sport=><option key={sport} value={sport}>{sport}</option>)}</select></div>;
}

function StateDistrictFields({ state: initialState = '', district: initialDistrict = '' }) {
  const [state, setState] = useState(initialState);
  const [district, setDistrict] = useState(initialDistrict);
  const districts = getDistrictsForState(state);

  return <>
    <div><label className="label" htmlFor="profile-state">State / UT</label><select id="profile-state" name="state" value={state} onChange={event => { setState(event.target.value); setDistrict(''); }} className="input"><option value="">Select State / UT</option>{state&&!INDIAN_STATES_AND_UTS.includes(state)&&<option value={state}>{state}</option>}{INDIAN_STATES_AND_UTS.map(item=><option key={item} value={item}>{item}</option>)}</select></div>
    <div><label className="label" htmlFor="profile-district">District</label><select id="profile-district" name="district" value={district} onChange={event => setDistrict(event.target.value)} disabled={!state||!districts.length} className="input"><option value="">{state?'Select District':'Select a state first'}</option>{district&& !districts.includes(district)&&<option value={district}>{district}</option>}{districts.map(item=><option key={item} value={item}>{item}</option>)}</select></div>
  </>;
}

function SportsInterestsField({ value = '', sports = SPORTS }) {
  const [interests, setInterests] = useState(() => value.split(',').map(interest => interest.trim()).filter(Boolean));
  const [selection, setSelection] = useState('');
  const add = () => {
    if (selection && !interests.some(interest => interest.toLowerCase() === selection.toLowerCase())) {
      setInterests(current => [...current, selection]);
    }
    setSelection('');
  };
  const remove = interest => setInterests(current => current.filter(item => item !== interest));

  return <div className="md:col-span-2">
    <label className="label" htmlFor="profile-sports-interests">Sports interests</label>
    <div className="flex flex-wrap gap-2">
      {interests.map(interest => <span key={interest} className="inline-flex items-center gap-1 rounded-full bg-orange-50 py-1 pl-3 pr-1 text-xs font-semibold text-orange-700">
        {interest}
        <button type="button" onClick={() => remove(interest)} aria-label={`Remove ${interest}`} className="rounded-full p-1 hover:bg-orange-100"><X size={12}/></button>
      </span>)}
      {!interests.length && <span className="text-sm text-slate-500">Choose sports to personalize your community updates.</span>}
    </div>
    <div className="mt-3 flex gap-2">
      <select id="profile-sports-interests" value={selection} onChange={event => setSelection(event.target.value)} aria-label="Choose a sports interest" className="input min-w-0 flex-1">
        <option value="">Select a sport</option>
        {sports.map(sport => <option key={sport} value={sport}>{sport}</option>)}
      </select>
      <button type="button" onClick={add} disabled={!selection} className="btn-primary px-3"><span className="sr-only">Add </span>{selection ? 'Add sport' : 'Add'}</button>
    </div>
    <input type="hidden" name="interests" value={interests.join(', ')}/>
  </div>;
}

function ProfileEditor({ profile, onClose, onSaved, sports }) {
  const [saving, setSaving] = useState(false);
  const player = profile.player_details;
  const coach = profile.coach_details;

  const submit = async event => {
    event.preventDefault();
    const phone = new FormData(event.currentTarget).get('phone');
    const digits = String(phone || '').replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
    if (phone && (!/^[6-9]\d{9}$/.test(digits) || [...digits].some(digit => [...digits].filter(item => item === digit).length > 6))) {
      alert('Enter a 10-digit mobile number starting with 6, 7, 8, or 9; no digit may appear more than 6 times.');
      return;
    }
    setSaving(true);
    const data = new FormData(event.currentTarget);
    for (const name of ['photo', 'cover_image']) {
      const file = data.get(name);
      if (!(file instanceof File) || !file.name) data.delete(name);
    }
    try {
      await API.patch('/me/', data);
      onClose();
      await onSaved();
      alert('Profile updated.');
    } catch (error) {
      alert(error.response?.data?.detail || JSON.stringify(error.response?.data) || 'Unable to update profile.');
    } finally {
      setSaving(false);
    }
  };

  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/50 p-4">
    <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl bg-white p-6 shadow-2xl sm:p-8">
      <div className="mb-6 flex shrink-0 items-center justify-between"><h2 className="text-xl font-black">Edit profile</h2><button type="button" onClick={onClose} aria-label="Close profile editor" className="rounded-xl p-2 hover:bg-slate-100"><X/></button></div>
      <form onSubmit={submit} className="min-h-0 space-y-4 overflow-y-auto overscroll-contain pr-1">
        <div className="grid gap-4 md:grid-cols-2">
          <TextField label="Username (cannot be changed)" name="username" value={profile.user.username} disabled/>
          <TextField label="Email" name="email" type="email" value={profile.email} required/>
          <TextField label="First name" name="first_name" value={profile.user.first_name}/>
          <TextField label="Last name" name="last_name" value={profile.user.last_name}/>
          <TextField label="Mobile" name="phone" value={profile.phone} inputMode="tel" pattern="(?:\+91)?[6-9][0-9]{9}" maxLength={13}/>
          <TextField label="Date of birth" name="date_of_birth" type="date" value={profile.date_of_birth}/>
          <div><label className="label" htmlFor="profile-marital-status">Marital status</label><select id="profile-marital-status" name="marital_status" defaultValue={profile.marital_status || ''} className="input"><option value="">Select marital status</option><option value="Single">Single</option><option value="Married">Married</option><option value="Divorced">Divorced</option><option value="Prefer not to share">Prefer not to share</option></select></div>
          <TextField label="Location" name="location" value={profile.location}/>
          <TextField label="PIN code (India)" name="pincode" value={profile.pincode} inputMode="numeric" pattern="[1-9][0-9]{5}" maxLength={6}/>
          {profile.role === 'user' ? <SportsInterestsField value={profile.interests || ''} sports={sports}/> : <TextField label="Interests (comma-separated sports)" name="interests" value={profile.interests}/>}
        </div>
        <div><label className="label" htmlFor="profile-bio">Bio</label><textarea id="profile-bio" name="bio" defaultValue={profile.bio || ''} className="input min-h-28"/></div>
        <div className="grid gap-4 md:grid-cols-2">
          <div><label className="label" htmlFor="profile-photo">Profile photo</label><input id="profile-photo" name="photo" type="file" accept=".jpg,.jpeg,.png,.gif,.webp" onChange={event=>{const file=event.target.files?.[0];if(file&&file.size>1024*1024){alert('Profile photos must not exceed 1 MB.');event.target.value='';}}} className="block w-full rounded-xl border p-3 text-sm"/><p className="mt-1 text-xs text-slate-500">Maximum file size: 1 MB.</p></div>
          <div><label className="label" htmlFor="profile-cover-image">Profile cover image</label><input id="profile-cover-image" name="cover_image" type="file" accept=".jpg,.jpeg,.png,.gif,.webp" onChange={event=>{const file=event.target.files?.[0];if(file&&file.size>5*1024*1024){alert('Cover images must not exceed 5 MB.');event.target.value='';}}} className="block w-full rounded-xl border p-3 text-sm"/><p className="mt-1 text-xs text-slate-500">Optional; maximum file size: 5 MB.</p></div>
        </div>
        {player&&<section className="space-y-4 border-t pt-4"><h3 className="font-black">Player details</h3><div className="grid gap-4 md:grid-cols-2">
          <TextField label="Age" name="age" type="number" min="0" value={player.age}/>
          <div><label className="label" htmlFor="profile-gender">Gender</label><select id="profile-gender" name="gender" defaultValue={player.gender || ''} className="input"><option value="">Select gender</option><option value="Male">Male</option><option value="Female">Female</option><option value="Other">Other</option><option value="Prefer not to say">Prefer not to say</option></select></div>
          <SportField value={player.sport} sports={sports}/>
          <TextField label="Experience (years)" name="experience" type="number" min="0" step="1" value={player.experience || ''}/>
          <TextField label="Level" name="level" value={player.level}/>
          <StateDistrictFields state={player.state || ''} district={player.district || ''}/>
          <TextField label="Ranking" name="ranking" value={player.ranking}/>
        </div></section>}
        {coach&&<section className="space-y-4 border-t pt-4"><h3 className="font-black">Coach details</h3><div className="grid gap-4 md:grid-cols-2">
          <TextField label="Age" name="age" type="number" min="0" value={coach.age}/>
          <SportField value={coach.sport} sports={sports}/>
          <TextField label="Experience (years)" name="experience" type="number" min="0" step="1" value={coach.experience || ''}/>
          <TextField label="Gender" name="gender" value={coach.gender}/>
          <TextField label="Coaching academy" name="academy" value={coach.academy}/>
          <TextField label="Government recognition" name="government_recognition" value={coach.government_recognition}/>
        </div></section>}
        <button disabled={saving} className="btn-primary w-full">{saving?'Saving...':'Save changes'}</button>
      </form>
    </div>
  </div>;
}

export default ProfileEditor;

export function VerificationForm({ profile, onClose, onSaved }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const player = profile.role === 'player';
  const details = player ? profile.player_details : profile.coach_details;
  const achievement = details?.achievements?.[0];
  const submittedDocument = player
    ? details?.achievements?.find(item => item.proof)?.proof
    : details?.certificate;

  const submit = async event => {
    event.preventDefault();
    setSaving(true);
    setError('');
    const data = new FormData(event.currentTarget);
    try {
      await API.patch('/me/', data);
      await onSaved();
      onClose();
    } catch (requestError) {
      setError(requestError.response?.data?.detail || 'Unable to submit your verification documents.');
    } finally {
      setSaving(false);
    }
  };

  return <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/50 p-4">
    <section className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl sm:p-8">
      <div className="mb-6 flex items-center justify-between gap-4">
        <div><h2 className="text-xl font-black">Get verified</h2><p className="mt-1 text-sm text-slate-500">Documents are reviewed before verification is granted.</p></div>
        <button type="button" onClick={onClose} aria-label="Close verification form" className="rounded-xl p-2 hover:bg-slate-100"><X/></button>
      </div>
      <form onSubmit={submit} className="space-y-4">
        {player ? <>
          <TextField label="Achievement title" name="achievement_title" value={achievement?.title || ''} required maxLength={160}/>
          <TextField label="Achievement year" name="achievement_year" type="number" min="1900" max={new Date().getFullYear()} value={achievement?.year || ''}/>
          <div><label className="label" htmlFor="verification-achievement-description">Achievement description</label><textarea id="verification-achievement-description" name="achievement_description" defaultValue={achievement?.description || ''} className="input min-h-24"/></div>
          <div><label className="label" htmlFor="verification-achievement-proof">Achievement proof document</label><input id="verification-achievement-proof" name="achievement_proof" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" required onChange={event=>{const file=event.target.files?.[0];if(file&&file.size>5*1024*1024){setError('Verification documents must not exceed 5 MB.');event.target.value='';}}} className="block w-full rounded-xl border p-3 text-sm"/><p className="mt-1 text-xs text-slate-500">PDF or image, maximum 5 MB.</p></div>
        </> : <div><label className="label" htmlFor="verification-certificate">Coaching certificate</label><input id="verification-certificate" name="certificate" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" required onChange={event=>{const file=event.target.files?.[0];if(file&&file.size>5*1024*1024){setError('Verification documents must not exceed 5 MB.');event.target.value='';}}} className="block w-full rounded-xl border p-3 text-sm"/><p className="mt-1 text-xs text-slate-500">PDF or image, maximum 5 MB.</p></div>}
        {submittedDocument&&<p className="text-sm text-slate-600">A document was previously submitted. Upload a new file to resubmit for review.</p>}
        {error&&<p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="btn-ghost">Cancel</button><button type="submit" disabled={saving} className="btn-primary">{saving?'Submitting...':'Submit for review'}</button></div>
      </form>
    </section>
  </div>;
}
