import { requireUser } from '@/lib/session';
import { getDb } from '@/lib/db';
import { hasGmailSend } from '@/modules/gmail/server';
import { GmailInbox } from '@/components/gmail-inbox';
import { pilotAllowed } from '@/agents/crew-server';
import { profileFor, quoteIntake } from '@/agents/crew';
import { quoteOrigin } from '@/modules/gmail/quote-prospect-server';
import './gmail.css';

export default async function GmailPage({ searchParams }: { searchParams:Promise<{result?:string;prospectId?:string}> }) {
  const user = await requireUser('ADMIN');
  const db = getDb();
  const query=await searchParams;
  const prospectId=typeof query.prospectId==='string'&&/^[a-z0-9_-]{1,100}$/i.test(query.prospectId)?query.prospectId:undefined;
  const [link, savedCleo, sourceId] = await Promise.all([
    db.gmailConnection.findUnique({where:{userId:user.id},select:{accountId:true}}),
    pilotAllowed(user) ? db.crewProfile.findUnique({
      where:{userId_agent:{userId:user.id,agent:quoteIntake}},select:{settings:true},
    }) : null,
    prospectId ? quoteOrigin(user,prospectId) : undefined,
  ]);
  const account = link?.accountId ? await db.authAccount.findFirst({
    where:{id:link.accountId,userId:user.id,providerId:'google'},select:{scope:true},
  }) : null;
  const cleo = profileFor(quoteIntake, savedCleo?.settings);
  return <GmailInbox key={user.id+':'+(prospectId??'')} userId={user.id} email={user.email} connected={Boolean(link?.accountId)}
    canSend={hasGmailSend(account?.scope)} quoteAgent={cleo.added&&cleo.gmail ? cleo : undefined}
    sourceId={sourceId?prospectId:undefined} sourceUnavailable={Boolean(prospectId&&!sourceId)} result={query.result}/>;
}
