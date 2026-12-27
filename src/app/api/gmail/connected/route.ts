import { z } from 'zod';
import { getDb } from '@/lib/db';
import { GmailError } from '@/modules/gmail/google';
import { noStore, owner, grant, nonce } from '@/modules/gmail/server';

export async function GET(request: Request) {
  const user = await owner(request);
  if (user.denied) return user.denied;
  let result = 'reconnect';
  try {
    const params = new URL(request.url).searchParams;
    const attempt = z.uuid().parse(params.get('attempt'));
    const where = {userId:user.id, connectNonce:nonce(attempt)};
    const db = getDb();
    const pending = await db.gmailConnection.findFirst({where:{...where,connectExpiresAt:{gt:new Date()}}});
    if (pending) {
      const {accountId,gmail,canSend} = await grant(request,user.id);
      await gmail.verify(user.email);
      const saved = await db.gmailConnection.updateMany({
        where:{...where,connectExpiresAt:{gt:new Date()}},
        data:{accountId,connectedAt:new Date(),connectNonce:null,connectExpiresAt:null},
      });
      if (saved.count === 1) result = params.get('send') === '1' ? (canSend ? 'send_connected' : 'GMAIL_SEND_PERMISSION') : 'connected';
    }
  } catch (error) {
    if (error instanceof GmailError) result = error.code;
  }
  return new Response(null,{status:303,headers:{...noStore,Location:new URL('/gmail?result=' + result,process.env.BETTER_AUTH_URL!).href}});
}
