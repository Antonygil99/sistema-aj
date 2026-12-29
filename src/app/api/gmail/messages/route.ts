import { getDb } from '@/lib/db';
import { inboxRequest, GmailError } from '@/modules/gmail/google';
import { noStore, owner, grant, failure } from '@/modules/gmail/server';
import { quoteOrigin } from '@/modules/gmail/quote-prospect-server';

// POST keeps the search terms and message IDs out of CRM URLs.
export async function POST(request: Request) {
  const user = await owner(request);
  if (user.denied) return user.denied;
  try {
    const input = inboxRequest.safeParse(await request.json().catch(() => null));
    if (!input.success) throw new GmailError('GMAIL_QUERY',400);
    const data = input.data;
    const origin = 'prospectOrigin' in data ? await quoteOrigin(user,data.prospectOrigin) : undefined;
    if ('prospectOrigin' in data && !origin) throw new GmailError('GMAIL_ORIGIN_UNAVAILABLE',404);
    const link = await getDb().gmailConnection.findUnique({where:{userId:user.id},select:{accountId:true}});
    if (!link?.accountId) throw new GmailError('GMAIL_DISCONNECTED');
    const {gmail} = await grant(request,user.id,link.accountId);
    const result = 'prospectOrigin' in data ? await gmail.open(origin!,false)
      : 'id' in data ? await gmail.open(data.id) : await gmail.list(data.q,data.pageToken);
    return Response.json(result,{headers:noStore});
  } catch (error) { return failure(error); }
}
