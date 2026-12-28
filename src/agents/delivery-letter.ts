import 'server-only';
import { formatDay, formatMoney, storedDay } from '@/modules/email/notices';
import { BRAND } from '@/modules/email/templates';
import { attachmentSummary, type DraftIntent, type ReplyDocument } from '@/modules/gmail/reply-options';
import type { Profile } from './crew';

// Public contact cards on segurosaleyjoel.com/#equipo. Only a verified, signed-in
// owner selects a real signature. No broker identifier is accepted from the form.
export const advisors = [
  {email:'alenvr@gmail.com',name:'Ale Valencia',short:'Ale',phone:'529992399551'},
  {email:'joeldrodriguezd@gmail.com',name:'Joel David Rodriguez Dzib',short:'Joel',phone:'529999690538'},
] as const;

type Contact={email:string|null;name:string};
type ScheduleItem={amount:string;currency:string;dueDate:Date};
export type LetterDetails={
  client:Contact & {contacts:Contact[]}; insurer:string; number:string;
  startDate:Date; endDate:Date; payments:ScheduleItem[];
};
const normalized=(email:string|null)=>email?.trim().toLowerCase();
const field=(value:string)=>value.replace(/[\[\]{}*<>\p{Cc}\u202a-\u202e\u2066-\u2069]/gu,' ')
  .replace(/\s+/g,' ').trim();
const shortDate=new Intl.DateTimeFormat('es-MX',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
export const paymentLimit=12;
// Keep the advisor's chosen register even if the provider switches between tú
// and usted. Use local copy rather than charging for another generation.
function opening(text:string,intent:DraftIntent,formal:boolean,ale:boolean){
  const mismatch=formal?/\b(te|tu|tus|puedes|revisa|contigo|tienes)\b|tú/iu:
    /\b(usted|le|su|sus|puede|revise|tiene)\b/iu;
  if(!mismatch.test(text)&&!/[;¿?\d@]/.test(text))return field(text);
  if(intent==='followup')return formal?'Le escribo para dar seguimiento a su póliza.':'Te escribo para saber cómo te ha ido con tu seguro.';
  if(intent==='receipt')return formal?'Le comparto la información de pago para que revise los importes y vencimientos.':'Te comparto la información de pago para que revises los importes y vencimientos.';
  if(formal)return 'Le comparto la carátula de su póliza. Por favor, revise que sus datos y la vigencia sean correctos.';
  return ale?'Te comparto la carátula de tu póliza. Te recomiendo revisar tu nombre y las fechas de vigencia.':
    'Te envío la carátula de tu póliza. Por favor, verifica que tus datos y la vigencia sean correctos.';
}
export function taskFor(days?:number){
  if(days===7)return 'Confirmar recepción y resolver dudas';
  if(days===30)return 'Revisar cómo usar el seguro';
  if(days===90)return 'Revisar cambios y pendientes';
  return 'Resolver dudas sobre la póliza';
}
function closing(intent:DraftIntent,days:number|undefined,formal:boolean,ale:boolean){
  if(intent==='followup'){
    if(days===7)return formal?'¿Pudo abrir los documentos? ¿Le quedó alguna duda?':'¿Pudiste abrir los documentos? ¿Te quedó alguna duda?';
    if(days===30)return formal?'¿Le gustaría revisar a quién llamar y qué hacer si necesita usar su seguro?':'¿Revisamos a quién llamar y qué hacer si necesitas usar tu seguro?';
    if(days===90)return formal?'¿Ha cambiado algún dato que debamos revisar en su póliza?':'¿Hay algún cambio o pendiente que quieras revisar conmigo?';
    return formal?'¿En qué puedo ayudarle con su póliza?':'¿Qué duda puedo ayudarte a resolver sobre tu póliza?';
  }
  if(intent==='receipt')return formal?'Si detecta una diferencia, responda a este correo para revisarla conmigo.':'Si algo no coincide, responde a este correo y lo revisamos juntos.';
  if(ale)return formal?'¿Me confirma que pudo abrir la carátula? Con gusto le explico cómo usar su seguro.':'¿Me confirmas que pudiste abrir la carátula? Si quieres, la revisamos juntos con calma.';
  return formal?'¿Me confirma de recibido? Si algún dato requiere corrección, puedo ayudarle.':'¿Me confirmas de recibido? Si algún dato necesita corrección, escríbeme y lo revisamos.';
}

export function deliveryLetter(actor:{email:string;name:string},info:LetterDetails,recipient:string,
  intent:DraftIntent,docs:ReplyDocument[],intro:string,profile:Profile,days?:number){
  const broker=advisors.find(item=>item.email===normalized(actor.email));
  const formal=profile.tone==='Formal';
  const primary=normalized(info.client.email)===normalized(recipient);
  const matches=info.client.contacts.filter(c=>normalized(c.email)===normalized(recipient));
  const name=field(primary?info.client.name:matches.length===1?matches[0].name:'');
  const holder=field(info.client.name);
  const sections=[
    name?'Hola, '+name+'.':'Hola,',
    opening(intro,intent,formal,broker?.short==='Ale'),
    ['**Póliza '+field(info.number)+' · '+field(info.insurer)+'**',
      !primary&&holder?'Cliente · '+holder:'',
      'Vigencia del '+formatDay(storedDay(info.startDate))+' al '+formatDay(storedDay(info.endDate)),
    ].filter(Boolean).join('\n'),
  ];
  if(primary&&profile.payments&&info.payments.length){
    const title=info.payments.length>paymentLimit?'Primeros 12 vencimientos pendientes':'Calendario de pagos pendientes';
    const rows=info.payments.slice(0,paymentLimit).map(item=>
      '- '+shortDate.format(item.dueDate)+' · '+formatMoney(item.amount,field(item.currency)));
    sections.push(['**'+title+'**',...rows].join('\n'));
  }
  if(docs.length)sections.push(attachmentSummary(docs));
  sections.push(closing(intent,days,formal,broker?.short==='Ale'));
  if(broker)sections.push('[!Escribir a '+broker.short+' por WhatsApp](https://wa.me/'+broker.phone+')');
  const signer=broker?.name||field(actor.name)||'Equipo AJ';
  const farewell=formal?'Saludos cordiales,':broker?.short==='Ale'?'Un abrazo,':'Saludos,';
  sections.push(farewell+'\n**'+signer+'**\n['+BRAND+'](https://segurosaleyjoel.com/#equipo)');
  return sections.join('\n\n');
}
