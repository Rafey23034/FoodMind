import { useState } from 'react';
import { useDispatch } from 'react-redux';
import usePartner from '@foodmind/ui/src/components/partner/usePartner';
import useRider from '@foodmind/ui/src/components/rider/useRider';
import { validateRestaurant } from '@foodmind/core';
import { addPartnerPhotos, removePartnerPhoto, savePartnerDocument, savePartnerProfile } from '@foodmind/core';
import { riderApplicationProblem, saveRiderDocument, saveRiderProfile } from '@foodmind/core';
import { savePartnerStoreProfile, submitPartnerApplication, submitRiderApplication, uploadImage } from '@foodmind/core';
import { Link, useBrowser } from './browser';

function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => resolve({ name: file.name, uri: reader.result, size: file.size, mimeType: file.type });
    reader.readAsDataURL(file);
  });
}

export function FileDropzone({ label, file, imageOnly, multiple, onFiles, disabled }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function receive(list) {
    if (!list?.length || busy || disabled) return;
    setError(''); setBusy(true);
    try {
      const files = Array.from(list).slice(0, multiple ? undefined : 1);
      if (files.some(value => !value.type.startsWith('image/') && (imageOnly || value.type !== 'application/pdf'))) throw new Error('Choose a supported image or PDF.');
      onFiles(await Promise.all(files.map(readFile)));
    } catch (problem) { setError(problem.message || 'Could not keep that file. Please choose it again.'); }
    finally { setBusy(false); }
  }
  return <div className="fw-drop" onDragOver={event => { if (!disabled) event.preventDefault(); }} onDrop={event => { event.preventDefault(); receive(event.dataTransfer.files); }}>
    <label>{label}<input type="file" accept={imageOnly ? 'image/*' : 'image/*,application/pdf'} multiple={multiple} disabled={disabled || busy} onChange={event => { receive(event.target.files); event.target.value = ''; }} /></label>
    <small>{busy ? 'Opening…' : file?.name || 'Choose a file or drop it here'}</small>{error && <p className="fw-error" role="alert">{error}</p>}
  </div>;
}

const partnerFields = [['name', 'Restaurant name'], ['ownerName', 'Owner full name'], ['phone', 'Phone number', 'tel'], ['email', 'Email address', 'email'], ['address', 'Restaurant address']];
const riderFields = [['fullName', 'Full name'], ['phone', 'Phone number', 'tel'], ['email', 'Email address', 'email'], ['city', 'Current city'], ['vehicleRegistration', 'Vehicle registration']];
const partnerDocs = [['license', 'Business license'], ['cnic', 'Owner CNIC'], ['logo', 'Restaurant logo', true]];
const riderDocs = [['nationalId', 'National ID / CNIC'], ['drivingLicense', 'Driving licence'], ['vehicleRegistration', 'Vehicle registration'], ['profilePhoto', 'Profile photo', true]];

export default function Onboarding({ partnerMode = false }) {
  const partner = usePartner(); const rider = useRider();
  const account = partnerMode ? partner : rider;
  const dispatch = useDispatch(); const { go } = useBrowser();
  const [form, setForm] = useState(account.profile);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // The server needs the restaurant's coordinates; with no Mapbox token it answers LOCATION_REQUIRED and the form offers a labelled fictional point.
  const [needsLocation, setNeedsLocation] = useState(false);
  const set = (key, value) => setForm(previous => ({ ...previous, [key]: value }));
  const steps = partnerMode ? ['Restaurant Details', 'Documents & Photos', 'Review & Submit', 'Approval'] : ['Personal Details', 'Upload Documents', 'Review & Submit', 'Verification'];
  const detailsDone = partnerMode ? Boolean(form.name && form.ownerName && form.address) : Boolean(form.fullName && form.city);
  const docsDone = (partnerMode ? partnerDocs : riderDocs).every(([key]) => account.documents[key]);
  const activeStep = !detailsDone ? 0 : !docsDone ? 1 : 2;
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const profile = Object.fromEntries(Object.entries(form).map(([key, value]) => [key, typeof value === 'string' && !key.endsWith('Uri') ? value.trim() : value]));
    if (partnerMode && account.documents.logo?.uri) profile.logoUri = account.documents.logo.uri;
    const problem = partnerMode ? validateRestaurant(profile) || (partnerDocs.some(([key]) => !account.documents[key]) ? 'Choose a business license, owner CNIC, and restaurant logo before submitting.' : '') : riderApplicationProblem({ profile, documents: account.documents });
    if (problem) { setError(problem); return; }
    const data = { userKey: account.userKey };
    const approved = account.application.status === 'Approved';
    dispatch(partnerMode ? savePartnerProfile({ ...data, profile }) : saveRiderProfile({ ...data, profile }));
    setBusy(true); setError('');
    try {
      // The logo is a real image upload for an approved partner; identity and business documents stay demo references.
      if (partnerMode && approved && account.documents.logo?.uri) {
        const uploaded = await dispatch(uploadImage('store', account.documents.logo));
        if (!uploaded.ok) { setError(uploaded.error); return; }
        profile.logoUrl = uploaded.image.url;
      }
      const result = await dispatch(approved ? (partnerMode ? savePartnerStoreProfile(profile) : async () => ({ ok: true })) : partnerMode ? submitPartnerApplication() : submitRiderApplication());
      if (!result.ok) { setError(result.error); setNeedsLocation(['LOCATION_REQUIRED', 'GEOCODING_UNAVAILABLE'].includes(result.code)); return; }
    } finally { setBusy(false); }
    go(partnerMode ? (approved ? '/partner/store' : '/partner/onboarding/status') : (approved ? '/rider/profile' : '/rider/onboarding/status'), true);
  }
  const useSampleLocation = () => { set('location', { lat: 31.4697, lng: 74.2728 }); dispatch(savePartnerProfile({ userKey: account.userKey, profile: { location: { lat: 31.4697, lng: 74.2728 } } })); setNeedsLocation(false); setError(''); };  return <form onSubmit={submit} className="fw-onboarding">
    <header className="fw-page-head"><div><span className="fw-kicker">{partnerMode ? 'PARTNER ONBOARDING' : 'RIDER ONBOARDING'}</span><h1 className="fw-page-title">{partnerMode ? 'Become a Partner' : 'Become a Rider'}</h1><p className="fw-muted">Complete each step to submit your application for review.</p></div></header>
    <ol className="fw-onboarding-steps" aria-label="Application progress">{steps.map((label, index) => <li key={label} className={index < activeStep ? 'is-done' : index === activeStep ? 'is-current' : ''}><span className="fw-step-dot">{index < activeStep ? '✓' : index + 1}</span><span>{label}</span></li>)}</ol>
    <div className="fw-split fw-equal">
      <section className="fw-panel fw-form"><h2>{partnerMode ? 'Restaurant details' : 'Personal details'}</h2>
        {(partnerMode ? partnerFields : riderFields).map(([key, label, type]) => <label key={key}>{label}<input required type={type || 'text'} value={form[key] || ''} readOnly={!partnerMode && key === 'email'} onChange={event => set(key, event.target.value)} /></label>)}
        {partnerMode ? <fieldset className="fw-row"><legend>Cuisine type</legend>{['Other', 'Burgers', 'Pizza', 'Desi', 'Pasta', 'Fast Food'].map(cuisine => <label className="fw-toggle" key={cuisine}><input type="checkbox" checked={form.cuisines.includes(cuisine)} onChange={event => set('cuisines', event.target.checked ? [...form.cuisines, cuisine] : form.cuisines.filter(value => value !== cuisine))} />{cuisine}</label>)}</fieldset>
          : <label>Delivery vehicle<select required value={form.vehicle || ''} onChange={event => set('vehicle', event.target.value)}><option value="">Choose your delivery vehicle</option>{['Motorbike','Bicycle','Scooter'].map(value => <option key={value}>{value}</option>)}</select></label>}
      </section>
      <section className="fw-panel"><h2>{partnerMode ? 'Documents & Photos' : 'Upload Documents'}</h2>
        {(partnerMode ? partnerDocs : riderDocs).map(([kind, label, imageOnly]) => <FileDropzone key={kind} label={label} file={account.documents[kind]} imageOnly={imageOnly} onFiles={([document]) => dispatch(
          partnerMode ? savePartnerDocument({ userKey: account.userKey, kind, document }) : saveRiderDocument({ userKey: account.userKey, kind, document })
        )} />)}
        {partnerMode && <><FileDropzone label="Restaurant & food photos" imageOnly multiple onFiles={photos => dispatch(addPartnerPhotos({ userKey: account.userKey, photos }))} />
          {account.photos.map((photo, index) => <div key={index} className="fw-row fw-record"><img src={photo.uri} width="48" height="48" alt={photo.name} /><span>{photo.name}</span><button type="button" onClick={() => dispatch(removePartnerPhoto({ userKey: account.userKey, uri: photo.uri }))}>Remove</button></div>)}</>}
        <p>Documents stay in this browser as demo references; only the restaurant logo is uploaded to FoodMind image storage. There is no real identity or document verification.</p>
      </section>
    </div>
    {error && <p role="alert" className="fw-error">{error}</p>}
    {partnerMode && (needsLocation || form.location) && <p><button type="button" className="fw-secondary" onClick={useSampleLocation} disabled={Boolean(form.location)}>{form.location ? 'Sample location selected (fictional point in Lahore)' : 'Use a sample location (fictional point in Lahore)'}</button></p>}
    <div className="fw-form-footer"><Link to={partnerMode ? '/partner/store' : '/rider/profile'}>Cancel</Link><button className="fw-primary" disabled={busy}>{busy ? 'Submitting…' : account.application.status === 'Approved' ? 'Save changes' : partnerMode ? 'Submit for approval' : 'Submit for Verification'}</button></div>
  </form>;
}
