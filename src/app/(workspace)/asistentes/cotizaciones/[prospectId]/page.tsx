import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/session';
import { pilotAllowed, requireCleo } from '@/agents/crew-server';
import { quoteWorkspace } from '@/agents/quote-portals-server';
import { normalizeEmail } from '@/lib/access-policy';
import { GmailError } from '@/modules/gmail/google';
import { CleoQuoteWorkspace } from '@/components/cleo-quote-workspace';
import './quote-workspace.css';

export default async function QuotePortalPage({params}:{params:Promise<{prospectId:string}>}) {
  const user=await requireUser('ADMIN');
  if(!pilotAllowed(user))notFound();
  const {prospectId}=await params;
  let data:Awaited<ReturnType<typeof quoteWorkspace>>;
  try{
    await requireCleo(user.id);
    data=await quoteWorkspace({...user,email:normalizeEmail(user.email)},prospectId);
  }catch(error){
    if(error instanceof GmailError&&[403,404].includes(error.status))notFound();
    throw error;
  }
  return <CleoQuoteWorkspace data={data} userId={user.id}/>;
}
