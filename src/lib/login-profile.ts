export type LoginProfile = { name: string; email: string; image: string | null };
const key = 'aj.login.profile.v1';
const pending = 'aj.login.remember';
const lifetime = 30 * 24 * 60 * 60 * 1000;

function safeProfile({ name, email, image }: LoginProfile): LoginProfile {
  if (typeof name !== 'string' || typeof email !== 'string' || !/^[^@\s]+@[^@\s]+$/.test(email)) throw new Error('Invalid profile');
  return { name, email, image: typeof image === 'string' && /^https:\/\/lh\d+\.googleusercontent\.com\//.test(image) ? image : null };
}

export function readLoginProfile(): LoginProfile | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (Number.isFinite(data.expires) && data.expires > Date.now()) return safeProfile(data);
    localStorage.removeItem(key);
  } catch { /* Storage can be disabled. */ }
  return null;
}

export function forgetLoginProfile() {
  localStorage.removeItem(key);
}

export function requestReminder(remember: boolean) {
  try {
    if (remember) sessionStorage.setItem(pending, String(Date.now() + 10 * 60 * 1000));
    else sessionStorage.removeItem(pending);
  } catch { /* Storage is optional for sign-in. */ }
}

// Only the authenticated workspace supplies the profile. Never persist the session.
export function rememberAfterLogin(user: LoginProfile) {
  try {
    const expires = Number(sessionStorage.getItem(pending));
    sessionStorage.removeItem(pending);
    if (expires > Date.now() || readLoginProfile()?.email === user.email) {
      localStorage.setItem(key, JSON.stringify({ ...safeProfile(user), expires: Date.now() + lifetime }));
    }
  } catch { /* Private browsing or quota limits must not block CRM access. */ }
}

export function googleAccountOptions(profile: LoginProfile | null) {
  return profile ? { loginHint: profile.email } : { additionalParams: { prompt: 'select_account' } };
}
