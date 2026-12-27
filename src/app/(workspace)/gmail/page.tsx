import { requireUser } from '@/lib/session';
import { getDb } from '@/lib/db';
import { hasGmailSend } from '@/modules/gmail/server';
import { GmailInbox } from '@/components/gmail-inbox';
import './gmail.css';

export default async function GmailPage({ searchParams }: { searchParams:Promise<{result?:string}> }) {
  const user = await requireUser('ADMIN');
  const link = await getDb().gmailConnection.findUnique({where:{userId:user.id},select:{accountId:true}});
  const account = link?.accountId ? await getDb().authAccount.findFirst({
    where:{id:link.accountId,userId:user.id,providerId:'google'},select:{scope:true},
  }) : null;
  return <GmailInbox key={user.id} userId={user.id} email={user.email} connected={Boolean(link?.accountId)} canSend={hasGmailSend(account?.scope)} result={(await searchParams).result}/>;
}
