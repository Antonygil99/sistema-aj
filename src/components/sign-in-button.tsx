'use client';
import { useEffect, useState } from 'react';
import { FcGoogle } from 'react-icons/fc';
import { authClient } from '@/lib/auth-client';
import { forgetLoginProfile, googleAccountOptions, readLoginProfile, requestReminder, type LoginProfile } from '@/lib/login-profile';

export function SignInButton({ available, callbackURL = '/' }: { available: boolean; callbackURL?: string }) {
  const [profile, setProfile] = useState<LoginProfile | null>(null);
  const [remember, setRemember] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const crm = callbackURL === '/';
  useEffect(() => {
    if (!crm) return;
    requestReminder(false);
    const refresh = () => setProfile(readLoginProfile());
    refresh();
    window.addEventListener('storage', refresh);
    return () => window.removeEventListener('storage', refresh);
  }, [crm]);

  async function signIn(account: LoginProfile | null) {
    setPending(true); setError('');
    requestReminder(crm && !profile && remember);
    try {
      const result = await authClient.signIn.social({ provider: 'google', callbackURL, errorCallbackURL: '/login?error=acceso', ...googleAccountOptions(account) });
      if (!result.error) return;
      setError('No fue posible iniciar sesión. Comprueba que tu cuenta esté autorizada.');
    } catch { setError('No fue posible conectar. Inténtalo de nuevo.'); }
    requestReminder(false);
    setPending(false);
  }

  function forget() {
    try { forgetLoginProfile(); setProfile(null); setError(''); }
    catch { setError('Borra los datos de este sitio en tu navegador para quitar el perfil.'); }
  }

  return <>
    <button type="button" className={profile ? 'google-button aj-known' : 'google-button'} disabled={!available || pending} onClick={() => signIn(profile)}>
      {profile && <span className="aj-login-photo" aria-hidden="true">
        {profile.image && !photoFailed ?
          // eslint-disable-next-line @next/next/no-img-element
          <img src={profile.image} alt="" referrerPolicy="no-referrer" onError={() => setPhotoFailed(true)}/> :
          (profile.name || profile.email).slice(0,1).toUpperCase()}
      </span>}
      <FcGoogle aria-hidden="true" size={22}/>
      {profile ? <span className="aj-login-name"><strong>{pending ? 'Conectando…' : 'Continuar como ' + profile.name.split(' ')[0]}</strong><span>{profile.email}</span></span> :
        pending ? 'Conectando…' : 'Continuar con Google'}
    </button>
    {crm && (profile ? <div className="aj-login-actions">
      <button type="button" disabled={!available || pending} onClick={() => signIn(null)}>Usar otra cuenta</button>
      <button type="button" disabled={pending} onClick={forget}>Olvidar perfil</button>
    </div> : <label className="aj-remember"><input type="checkbox" checked={remember} disabled={!available || pending} onChange={event => setRemember(event.target.checked)}/>Recordar mi perfil en este navegador</label>)}
    {error && <p role="alert">{error}</p>}
  </>;
}
