import { test } from 'node:test';
import assert from 'node:assert/strict';
import { google } from '@better-auth/core/social-providers';
import { additionalAuthorizationParamsSchema } from '@better-auth/core/oauth2';
import { forgetLoginProfile, googleAccountOptions, readLoginProfile, rememberAfterLogin, requestReminder } from '../src/lib/login-profile';

const user = { email: 'ana@example.org', name: 'Ana López', image: 'https://lh3.googleusercontent.com/avatar', role: 'ADMIN', token:'secret' };

test('profile requires opt-in, filters fields, expires and can be forgotten', t => {
  for (const key of ['localStorage','sessionStorage']) {
    const data = new Map<string,string>();
    const original = Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{ configurable:true, value:{
      getItem:(k:string)=>data.get(k) ?? null, setItem:(k:string,v:string)=>data.set(k,v), removeItem:(k:string)=>data.delete(k)
    }});
    t.after(()=>{ if(original) Object.defineProperty(globalThis,key,original); else Reflect.deleteProperty(globalThis,key); });
  }
  rememberAfterLogin(user);
  assert.equal(readLoginProfile(),null);
  requestReminder(true);
  assert.equal(readLoginProfile(),null);
  rememberAfterLogin(user);
  assert.deepEqual(readLoginProfile(),{name:user.name,email:user.email,image:user.image});
  rememberAfterLogin({...user,email:'other@example.org'});
  assert.equal(readLoginProfile()?.email,user.email);
  forgetLoginProfile();
  assert.equal(readLoginProfile(),null);
  requestReminder(true);
  rememberAfterLogin({...user,image:'https://other.example/avatar'});
  assert.equal(readLoginProfile()?.image,null);
  const future = Date.now() + 31*86400000;
  t.mock.method(Date,'now',()=>future);
  assert.equal(readLoginProfile(),null);
});

test('Google suggests saved account and forces the chooser only for other accounts', async () => {
  const provider = google({clientId:'example',clientSecret:'example',accessType:'online'});
  for (const profile of [user,null]) {
    const options = googleAccountOptions(profile);
    additionalAuthorizationParamsSchema.parse(options.additionalParams);
    const url = await provider.createAuthorizationURL({...options,redirectURI:'https://example.org/callback',state:'state',codeVerifier:'verifier'});
    assert.equal(url.searchParams.get('login_hint'),profile?.email ?? null);
    assert.equal(url.searchParams.get('prompt'),profile ? null : 'select_account');
  }
});
