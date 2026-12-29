import { z } from 'zod';
import { agents, type AgentId } from './catalog';
import type { ReplyDocument, DraftIntent } from '@/modules/gmail/reply-options';
import type { BusinessLine } from '@/modules/areas/policy';

export const pilot = 'entrega-poliza';
export const quoteIntake = 'captura-cotizacion';
export const crewIds = agents.map(a => a.id) as [AgentId, ...AgentId[]];
export const palette = ['#487fff','#ac8af6','#ffbc33','#34be91','#ff664d','#ed669f','#6772db','#05a3af'];
export const names:Record<AgentId,string> = {
  'entrega-poliza':'Pip', 'captura-cotizacion':'Cleo','primer-contacto':'Finn',
  'renovaciones-pagos':'Milo','siniestros-orientacion':'Rue','analisis-casos':'Nico',
  'contenidos-guiones':'Sol','aprendizaje-interno':'Teo',
};
export const profileSchema = z.strictObject({
  name:z.string().trim().min(1).max(32).regex(/^[^\u0000-\u001f<>]+$/),
  shape:z.int().min(0).max(4), color:z.int().min(0).max(palette.length-1),
  tone:z.enum(['Cercano','Formal','Breve']), added:z.boolean(),
  policies:z.boolean(), documents:z.boolean(), gmail:z.boolean(), followups:z.boolean(), payments:z.boolean().default(true),
});
export type Profile = z.infer<typeof profileSchema>;
export function profileFor(id:AgentId,value?:unknown):Profile {
  const parsed=profileSchema.safeParse(value);
  if (parsed.success) return parsed.data;
  const i=Object.keys(names).indexOf(id);
  return {name:names[id],shape:[0,4,2,3,1][i%5],color:[0,4,2,3,1,5,6,7][i],tone:'Cercano',
    added:id===pilot,policies:id===pilot,documents:id===pilot,gmail:id===pilot||id===quoteIntake,followups:id===pilot,payments:id===pilot};
}
export type AccountInfo={id:string;agent:string;label:string;insurerId:string;portalUrl?:string;portalLine?:BusinessLine;hasCredentials?:boolean};
export type CrewState={
  profiles:Record<AgentId,Profile>; accounts:AccountInfo[]; insurers:{id:string;name:string}[];
  budget:number; ready:boolean; vault:boolean; gmail:'connected'|'authorize'|'disconnected';
};
export type CaseRow = {
  id:string; number:string; client:string; clientId:string; insurer:string; delivered:boolean;
  next?:{days:number; date:string; overdue:boolean};
};
export type CaseDetails = CaseRow & {documents:ReplyDocument[]; recipients:string[]};
export type DemoResult = {
  budget:number; usage?:{input:number;output:number;cost:number};
  versions:{broker:string;subject:string;text:string}[];
  schedule:{days:number;date:string;task:string}[];
  files:string[];
};
export type ThreadOption={id:string;subject:string;date:number};
export type PilotMail = {
  caseId:string; recipient:string; intent:DraftIntent; subject:string; text:string;
  thread?:ThreadOption; documents:ReplyDocument[]; selected:string[];
};
export const limitMicro = 1_000_000;
export const reserveMicro = 1000;
export const costLabel=(used:number)=>'US$'+(used/limitMicro).toFixed(6).replace(/0{1,4}$/,'').replace(/\.$/,'.00');
export const queueKinds=['pending','followup','overdue','search'] as const;
export type QueueKind=typeof queueKinds[number];
export const queueNames:Record<QueueKind,string>={pending:'Entregas pendientes',followup:'Seguimientos',overdue:'Seguimientos vencidos',search:'Buscar póliza'};
export type QueuePage={kind:QueueKind;query:string;rows:CaseRow[];more:boolean;offset:number};

// Recognize common requests locally. Searches, customer names and policy numbers stay inside AJ.
export function planQuery(raw:string):{kind:QueueKind;query:string}{
  const words=raw.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim().split(' ');
  if(words[0]==='buscar'&&words.length>1&&!['poliza','cliente','la','el'].includes(words[1]))return {kind:'search',query:words.slice(1).join(' ')};
  const has=(re:RegExp)=>words.some(w=>re.test(w));
  const kind=has(/^(atrasad|vencid|demorad)/)?'overdue':has(/^seguimiento/)&&!has(/^(entregar|entregas|entrega)$/)?'followup':
    has(/^(pendiente|entregar|entregas|entrega|entregada|entregadas)/)?'pending':'search';
  const stop=new Set([
    'a acerca al atendidos atrasadas atrasados aun borrador busca buscar cliente clientes como con',
    'confirmar correo cuales dame dar de debe debo del el en ensename entrega entregada entregadas',
    'entregar entregas enviados enviar envio envios equipo esta estan este falta faltan favor ha han hay',
    'hola hoy identifica identificar indica la las lista los me mi mis mostrar muestrame nada necesita',
    'necesitan necesito numero para pendiente pendientes poliza polizas por porfavor prepara preparar',
    'primer primera propuesta proxima proximas proximos que quedan quiero recibo recibos recuerda redacta',
    'redactar revisa revisar se seguimiento seguimientos sin sobre solicita solicito tengo todas todos',
    'tus un una vencida vencidas vencido vencidos ver y ya',
  ].join(' ').split(' '));
  const query=words.filter(w=>!stop.has(w)).join(' ');
  return {kind,query};
}
