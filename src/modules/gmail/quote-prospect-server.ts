import 'server-only';
import { getDb } from '@/lib/db';
import { eventData } from '@/modules/events';
import { canOperateLine, type AreaActor } from '@/modules/areas/policy';
import { createSchema } from '@/modules/prospectos/schema';
import { applyProspectRules } from '@/modules/prospectos/pipeline';
import { pilotAllowed, type CrewActor } from '@/agents/crew-server';
import { profileFor, quoteIntake } from '@/agents/crew';
import { GmailError, type Letter } from './google';
import { cleoSource, quoteProspectLines, type QuoteAssignee, type QuoteProspectResult, type quoteProspectInput } from './quote-prospect';
import type { z } from 'zod';
import type { Prisma } from '@/generated/prisma/client';

export async function requireQuoteIntake(userId:string) {
  const saved=await getDb().crewProfile.findUnique({where:{userId_agent:{userId,agent:quoteIntake}},select:{settings:true}});
  const profile=profileFor(quoteIntake,saved?.settings);
  if (!profile.added||!profile.gmail) throw new GmailError('CREW_FORBIDDEN',403);
}

async function assignees(db:Prisma.TransactionClient) {
  const grants=(await db.accessGrant.findMany({
    where:{enabled:true,role:'ADMIN'},select:{email:true,role:true,productLines:true},orderBy:{email:'asc'},
  })).filter(pilotAllowed);
  const users=await db.authUser.findMany({
    where:{email:{in:grants.map(grant=>grant.email)},emailVerified:true},select:{email:true,name:true},
  });
  return grants.flatMap<QuoteAssignee>(grant=>{
    const person=users.find(user=>user.email===grant.email);
    const lines=quoteProspectLines.filter(line=>canOperateLine(grant,line));
    return person&&lines.length ? [{email:grant.email,name:person.name,lines,preferred:grant.productLines[0]??null}] : [];
  });
}

export async function quoteAssignees(actor:CrewActor) {
  return (await assignees(getDb())).map(person=>({
    ...person, lines:person.lines.filter(line=>canOperateLine(actor,line)),
  })).filter(person=>person.lines.length);
}

export async function quoteOrigin(actor:AreaActor & {id:string},prospectId:string) {
  const source=await getDb().prospectGmailSource.findUnique({
    where:{prospectId,userId:actor.id},select:{messageId:true,prospect:{select:{line:true}}},
  });
  return source&&canOperateLine(actor,source.prospect.line) ? source.messageId : undefined;
}

export async function linkQuoteProspect(actor:CrewActor, accountId:string, mail:Pick<Letter,'id'|'threadId'>,
  input:z.infer<typeof quoteProspectInput>):Promise<QuoteProspectResult> {
  const {line,ownerEmail,messageId,...fields}=input;
  if (mail.id!==messageId) throw new GmailError('NOT_IN_INBOX',404);
  if (!canOperateLine(actor,line)) throw new GmailError('CREW_QUOTE_AREA',403);
  const db=getDb();
  const lookup={userId_conversationId_line:{userId:actor.id,conversationId:mail.threadId??mail.id,line}};
  const getExisting=(client:Prisma.TransactionClient)=>client.prospectGmailSource.findUnique({
    where:lookup,select:{prospectId:true,prospect:{select:{line:true}}},
  });
  const existingResult=(source:NonNullable<Awaited<ReturnType<typeof getExisting>>>)=>{
    if (!canOperateLine(actor,source.prospect.line)) throw new GmailError('CREW_QUOTE_AREA',403);
    return {id:source.prospectId,created:false};
  };
  try {
    return await db.$transaction(async tx=>{
      const connection=await tx.gmailConnection.findUnique({where:{userId:actor.id},select:{accountId:true}});
      if (connection?.accountId!==accountId) throw new GmailError('GMAIL_RECONNECT');
      const existing=await getExisting(tx);
      if (existing) return existingResult(existing);
      if (!(await assignees(tx)).some(person=>person.email===ownerEmail&&person.lines.includes(line)))
        throw new GmailError('CREW_QUOTE_ASSIGNEE',422);

      const data=applyProspectRules(createSchema.parse({
        ...fields,vehicle:line==='AUTO'?fields.vehicle:undefined,line,ownerEmail,source:cleoSource,status:'INFORMACION_RECIBIDA',
      }));
      const prospect=await tx.prospect.create({
        data:{...data,gmailSource:{create:{...lookup.userId_conversationId_line,messageId}}},
        select:{id:true},
      });
      await tx.crmEvent.create({
        data:eventData(actor,'created','prospectos',prospect.id,'Prospecto desde Gmail',{channel:'gmail',ownerEmail,line}),
      });
      return {id:prospect.id,created:true};
    });
  } catch (error) {
    // Nested creation rolls back the prospect if another request linked this thread first.
    if ((error as {code?:string}).code==='P2002') {
      const existing=await getExisting(db);
      if (existing) return existingResult(existing);
    }
    throw error;
  }
}
