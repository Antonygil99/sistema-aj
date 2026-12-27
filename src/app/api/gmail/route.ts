import { randomUUID } from 'node:crypto';
import { getDb } from '@/lib/db';
import { getAuth } from '@/lib/auth';
import { gmailScope } from '@/modules/gmail/google';
import { gmailSendScope } from '@/modules/gmail/reply';
import { noStore, owner, nonce, failure } from '@/modules/gmail/server';

export async function POST(request: Request) {
  const user = await owner(request);
  if (user.denied) return user.denied;
  try {
    const enableSending = new URL(request.url).searchParams.get('send') === '1';
    const attempt = randomUUID();
    const pending = { connectNonce:nonce(attempt), connectExpiresAt:new Date(Date.now() + 600000) };
    await getDb().gmailConnection.upsert({ where:{userId:user.id}, create:{userId:user.id,...pending}, update:pending });
    const base = process.env.BETTER_AUTH_URL!;
    const result = await getAuth()!.api.linkSocialAccount({ headers:request.headers, body:{
      provider:'google', scopes:enableSending ? [gmailScope,gmailSendScope] : [gmailScope], loginHint:user.email, disableRedirect:true,
      callbackURL:new URL('/api/gmail/connected?attempt=' + attempt + (enableSending ? '&send=1' : ''),base).href,
      errorCallbackURL:new URL('/gmail?result=denied',base).href,
      additionalParams:{access_type:'offline', prompt:'consent', include_granted_scopes:'true'},
    } });
    if (new URL(result.url).origin !== 'https://accounts.google.com') throw new Error();
    return Response.json({ url:result.url },{headers:noStore});
  } catch (error) { return failure(error); }
}

export async function DELETE(request: Request) {
  const user = await owner(request);
  if (user.denied) return user.denied;
  try {
    // Remove pending authorizations too. Google also holds Drive and Calendar grants.
    await getDb().gmailConnection.deleteMany({where:{userId:user.id}});
    return new Response(null,{status:204,headers:noStore});
  } catch (error) { return failure(error); }
}
