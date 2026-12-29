'use client';

import { useId, useState } from 'react';
import { FiChevronDown, FiChevronUp } from 'react-icons/fi';
import Link from 'next/link';
import type { Profile } from '@/agents/crew';
import type { Letter } from '@/modules/gmail/google';
import { inspectQuoteEmail, quoteLines, quoteReviewChars, type QuoteIntake } from '@/modules/gmail/quote-intake';
import { CrewAvatar } from './crew-avatar';
import { QuoteProspectForm } from './quote-prospect-form';
import type { QuoteAssignee, QuoteProspectResult } from '@/modules/gmail/quote-prospect';

export function QuoteIntakePanel({letter,profile,userId}:{letter:Letter;profile:Profile;userId:string}) {
  const id=useId();
  const [result,setResult]=useState<QuoteIntake>();
  const [people,setPeople]=useState<QuoteAssignee[]>();
  const [editing,setEditing]=useState(false);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const [prospect,setProspect]=useState<QuoteProspectResult>();
  async function prepareProspect() {
    setError('');
    if (people) { setEditing(true);return; }
    setLoading(true);
    try {
      const response=await fetch('/api/gmail/prospects',{cache:'no-store'});
      const value=await response.json();
      if (!response.ok) throw new Error();
      if (!value.people.length) { setError('No hay brokers habilitados para estos ramos.');return; }
      setPeople(value.people);
      setEditing(true);
    } catch {
      setError('No se pudieron consultar los responsables. Intenta de nuevo.');
    } finally { setLoading(false); }
  }
  return <section className="gm-quote">
    <button className="gm-action" type="button" aria-expanded={Boolean(result)} aria-controls={id}
      onClick={()=>setResult(result ? undefined : inspectQuoteEmail(letter))}>
      <CrewAvatar profile={profile} size={22}/>
      {result?'Cerrar análisis':`Analizar con ${profile.name}`}
      {result?<FiChevronUp aria-hidden="true"/>:<FiChevronDown aria-hidden="true"/>}
    </button>
    <div id={id} hidden={!result} className="gm-quote-result" aria-live="polite">
      {result?.kind==='quote' ? <>
        <h3>Posible solicitud · {quoteLines[result.line]}</h3>
        {result.found.length>0 && <dl>{result.found.map(({label,value})=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
        {result.missing.length>0 && <><p>Datos por confirmar</p><ul>{result.missing.map(label=><li key={label}>{label}</li>)}</ul></>}
        <p>Revisa los datos con el cliente antes de cotizar.</p>
      </> : result && <>
        <h3>{result.kind==='review'?'Revisión manual':'Sin solicitud de cotización detectada'}</h3>
        {result.kind==='review' && <p>Confirma si es una solicitud nueva y si corresponde a Autos o Gastos médicos mayores.</p>}
      </>}
      {result && (letter.truncated||letter.text.length>quoteReviewChars) && <p>El análisis se hizo sobre una parte del correo.</p>}
      {result && (prospect ? <p role="status">{prospect.created?'Prospecto registrado.':'Ya existe un prospecto de este ramo para el hilo.'}{' '}
        <Link href={'/crm/prospectos?open='+encodeURIComponent(prospect.id)} prefetch={false}>Abrir prospecto</Link>
      </p> : <button type="button" className="gm-action gm-quote-create" disabled={loading} onClick={()=>void prepareProspect()}>
        {loading?'Consultando responsables…':'Revisar y crear prospecto'}
      </button>)}
      {error&&<p role="alert">{error}</p>}
    </div>
    {editing&&result&&people&&<QuoteProspectForm letter={letter} review={result} people={people} userId={userId}
      close={()=>setEditing(false)} saved={value=>{setProspect(value);setEditing(false);}}/>}
  </section>;
}
