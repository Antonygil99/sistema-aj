'use client';

import { useId, useState, type FormEvent } from 'react';
import type { Letter } from '@/modules/gmail/google';
import { quoteLines, type QuoteIntake } from '@/modules/gmail/quote-intake';
import { assigneeFor, quoteProspectLines, type QuoteAssignee, type QuoteProspectLine, type QuoteProspectResult } from '@/modules/gmail/quote-prospect';
import { Modal } from './ui/modal';
import { Select } from './ui/select';

const errors:Record<string,string>={
  CREW_QUOTE_INPUT:'Verifica el nombre y el formato de los datos de contacto.',
  CREW_QUOTE_ASSIGNEE:'El responsable ya no está habilitado para este ramo. Cierra el formulario y ábrelo de nuevo.',
  CREW_QUOTE_AREA:'Tu cuenta no tiene acceso a este ramo.',
  CREW_FORBIDDEN:'Agrega a Cleo y activa el acceso a Gmail en sus ajustes.',
  GMAIL_RECONNECT:'Vuelve a vincular Gmail para confirmar el correo original.',
  GMAIL_DISCONNECTED:'Vincula Gmail para confirmar el correo original.',
  NOT_IN_INBOX:'Este correo ya no está en Recibidos. Actualiza la bandeja.',
};

function suggestedFields(letter:Letter, review:QuoteIntake) {
  const fields=review.kind==='quote' ? new Map(review.found.map(item=>[item.label,item.value])) : new Map<string,string>();
  const name=letter.from.match(/^\s*(?:"([^"]+)"|([^<"]+))\s*<[^<>]+>\s*$/);
  return {
    name:(name?.[1]??name?.[2]??'').trim().slice(0,250),
    email:letter.replyTo??'',
    postalCode:fields.get('Código postal')??'',
    vehicle:fields.get('Vehículo')??'',
    age:fields.get('Personas a asegurar')==='1'&&/^\d+$/.test(fields.get('Edades de las personas a asegurar')??'')
      ? fields.get('Edades de las personas a asegurar') : undefined,
  };
}

export function QuoteProspectForm({letter,review,people,userId,close,saved}:{
  letter:Letter;review:QuoteIntake;people:QuoteAssignee[];userId:string;close:()=>void;saved:(result:QuoteProspectResult)=>void;
}) {
  const formId=useId();
  const [line,setLine]=useState<QuoteProspectLine|''>(review.kind==='quote'?review.line:'');
  const [ownerEmail,setOwner]=useState(line?assigneeFor(line,people):'');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const fields=suggestedFields(letter,review);
  const eligible=people.filter(person=>line&&person.lines.includes(line));

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!line||!ownerEmail||busy) return;
    const form=new FormData(event.currentTarget);
    const get=(key:string)=>String(form.get(key)??'').trim()||undefined;
    const age=get('age');
    setBusy(true);
    setError('');
    try {
      const response=await fetch('/api/gmail/prospects',{
        method:'POST',cache:'no-store',
        headers:{'Content-Type':'application/json','X-AJ-User':userId},
        body:JSON.stringify({
          messageId:letter.id,line,ownerEmail,name:get('name'),email:get('email'),phone:get('phone'),
          postalCode:get('postalCode'),age:age===undefined?undefined:Number(age),vehicle:line==='AUTO'?get('vehicle'):undefined,
        }),
      });
      const data=await response.json();
      if (!response.ok) {
        setError(errors[data.error]??'No se pudo crear el prospecto. Puedes reintentar desde este correo.');
        return;
      }
      saved(data);
    } catch {
      setError('No se pudo confirmar el guardado. Puedes reintentar desde este correo.');
    } finally { setBusy(false); }
  }

  return <Modal open onClose={close} busy={busy} title="Crear prospecto desde Gmail" size="md"
    description="Confirma los datos que pasarán al CRM y el broker responsable. El correo original queda en tu bandeja."
    footer={<>
      <button type="button" className="text-button" onClick={close} disabled={busy}>Cancelar</button>
      <button type="submit" form={formId} className="button" disabled={busy||!ownerEmail}>{busy?'Guardando…':'Crear prospecto'}</button>
    </>}>
    <form id={formId} className="resource-form" onSubmit={submit}>
      <label className="form-field"><span className="form-label">Ramo</span>
        <Select value={line} onChange={event=>{
          const value=event.target.value as QuoteProspectLine|'';
          setLine(value);setOwner(value?assigneeFor(value,people):'');
        }} disabled={busy}>
          <option value="">Selecciona un ramo</option>
          {quoteProspectLines.map(value=><option key={value} value={value} disabled={!people.some(person=>person.lines.includes(value))}>{quoteLines[value]}</option>)}
        </Select>
      </label>
      <label className="form-field"><span className="form-label">Broker responsable</span>
        <Select value={ownerEmail} onChange={event=>setOwner(event.target.value)} disabled={busy||!eligible.length}>
          <option value="">{eligible.length?'Selecciona un broker':'Sin brokers para este ramo'}</option>
          {eligible.map(person=><option key={person.email} value={person.email}>{person.name}</option>)}
        </Select>
      </label>
      <label className="form-field is-wide"><span className="form-label">Nombre del prospecto *</span>
        <input name="name" defaultValue={fields.name} required maxLength={250} disabled={busy}/>
      </label>
      <label className="form-field"><span className="form-label">Correo del prospecto</span>
        <input name="email" type="email" defaultValue={fields.email} maxLength={254} disabled={busy}/>
      </label>
      <label className="form-field"><span className="form-label">Teléfono</span>
        <input name="phone" type="tel" pattern={'\\+?[1-9][0-9]{7,14}'} maxLength={16} disabled={busy}/>
      </label>
      <label className="form-field"><span className="form-label">Código postal</span>
        <input name="postalCode" inputMode="numeric" pattern="[0-9]{5}" maxLength={5} defaultValue={fields.postalCode} disabled={busy}/>
      </label>
      <label className="form-field"><span className="form-label">Edad</span>
        <input name="age" type="number" min={0} max={120} defaultValue={fields.age} disabled={busy}/>
      </label>
      {line==='AUTO'&&<label className="form-field is-wide"><span className="form-label">Vehículo</span>
        <input name="vehicle" maxLength={250} defaultValue={fields.vehicle} disabled={busy}/>
      </label>}
      {error&&<p className="form-error" role="alert">{error}</p>}
    </form>
  </Modal>;
}
