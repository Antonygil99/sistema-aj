import { requireUser } from '@/lib/session';
import { getDb } from '@/lib/db';
import { GmailInbox } from '@/components/gmail-inbox';
import './gmail.css';

export default async function GmailPage({ searchParams }: { searchParams:Promise<{result?:string}> }) {
  const user = await requireUser('ADMIN');
  const link = await getDb().gmailConnection.findUnique({where:{userId:user.id},select:{accountId:true}});
  return <GmailInbox key={user.id} userId={user.id} email={user.email} connected={Boolean(link?.accountId)} result={(await searchParams).result}/>;
}
