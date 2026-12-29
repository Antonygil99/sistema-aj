'use client';

import { useState, type FormEvent } from 'react';
import { FiEdit2, FiLock, FiPlus, FiTrash2 } from 'react-icons/fi';
import { quoteIntake, type AccountInfo, type CrewState } from '@/agents/crew';
import { hdiGmmPortal, portalLines, quotePortalAccount } from '@/agents/quote-portals';
import { businessLineLabels } from '@/modules/areas/policy';
import { useConfirm } from './ui/confirm';

export function CleoPortals({state,configure}:{state:CrewState;configure:(input:object)=>Promise<void>}) {
  const [draft,setDraft]=useState<Partial<AccountInfo>>();
  const [mode,setMode]=useState<'public'|'credentials'>('public');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const confirm=useConfirm();
  const portals=state.accounts.filter(account=>account.agent===quoteIntake);
  const hdi=state.insurers.find(insurer=>insurer.name.trim().toUpperCase()==='HDI');
  function edit(value:Partial<AccountInfo>, access=value.hasCredentials?'credentials' as const:'public' as const){
    setDraft(value);setMode(access);setError('');
  }
  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const fields=Object.fromEntries(new FormData(event.currentTarget));
    const parsed=quotePortalAccount.safeParse({
      ...fields, action:'quotePortal',agent:quoteIntake,id:draft?.id,mode,
      login:fields.login||undefined,password:fields.password||undefined,
    });
    if(!parsed.success){setError('Revisa la liga HTTPS, la aseguradora y los campos de usuario y contraseña.');return;}
    setBusy(true);setError('');
    try { await configure(parsed.data);setDraft(undefined); }
    catch(e){setError(e instanceof Error?e.message:'No se pudo guardar el portal.');}
    finally {setBusy(false);}
  }
  async function remove(account:AccountInfo){
    if(!await confirm({title:'Quitar portal',message:'Se eliminará la conexión guardada. Las cotizaciones vinculadas a prospectos se conservarán.',confirmLabel:'Quitar portal'}))return;
    setBusy(true);setError('');
    try{await configure({action:'forget',agent:quoteIntake,id:account.id});}
    catch(e){setError(e instanceof Error?e.message:'No se pudo quitar el portal.');}
    finally{setBusy(false);}
  }
  return <>
    <h3>Portales de cotización</h3>
    <p className="crew-note">Puedes registrar un portal público o uno con acceso. Los portales se abren para cotización asistida desde el prospecto.</p>
    {portals.map(account=><div className="crew-switch" key={account.id}>
      <span><b>{account.label}</b><small>{account.hasCredentials?'Credenciales guardadas':account.portalUrl?'Liga pública':'Falta configurar la liga'}</small></span>
      <span><button type="button" className="text-button" aria-label={'Editar '+account.label} disabled={busy} onClick={()=>edit(account)}><FiEdit2/></button>
        <button type="button" className="text-button" aria-label={'Quitar '+account.label} disabled={busy} onClick={()=>void remove(account)}><FiTrash2/></button></span>
    </div>)}
    {draft ? <form key={draft.id??draft.portalUrl??'new'} onSubmit={save} autoComplete="off">
      <label>Aseguradora<select name="insurerId" defaultValue={draft.insurerId??''} required disabled={busy}>
        <option value="">Seleccionar</option>{state.insurers.map(insurer=><option key={insurer.id} value={insurer.id}>{insurer.name}</option>)}
      </select></label>
      <label>Nombre del portal<input name="label" required maxLength={48} defaultValue={draft.label} disabled={busy}/></label>
      <label>Liga del cotizador<input name="portalUrl" type="url" required maxLength={1000} defaultValue={draft.portalUrl} disabled={busy}/></label>
      <label>Ramo<select name="portalLine" defaultValue={draft.portalLine??''} required disabled={busy}>
        <option value="">Seleccionar</option>{portalLines.map(line=><option key={line} value={line}>{businessLineLabels[line]}</option>)}
      </select></label>
      <label>Tipo de acceso<select value={mode} onChange={event=>setMode(event.target.value==='credentials'?'credentials':'public')} disabled={busy}>
        <option value="public">Liga pública</option><option value="credentials" disabled={!state.vault && !draft.hasCredentials}>Usuario y contraseña</option>
      </select></label>
      {mode==='credentials'&&<>
        {draft.hasCredentials&&<p>Deja estos campos vacíos para conservar las credenciales del mismo portal.</p>}
        <label>Usuario<input name="login" maxLength={220} required={!draft.hasCredentials} autoComplete="off" disabled={busy||!state.vault}/></label>
        <label>Contraseña<input name="password" type="password" maxLength={512} required={!draft.hasCredentials} autoComplete="new-password" disabled={busy||!state.vault}/></label>
        <small><FiLock aria-hidden="true"/> Las credenciales se guardan cifradas. El acceso en esta versión se realiza en la página de la aseguradora.</small>
      </>}
      <div><button className="button" disabled={busy||(!state.vault&&mode==='credentials'&&!draft.hasCredentials)}>Guardar portal</button>{' '}
        <button type="button" className="text-button" disabled={busy} onClick={()=>setDraft(undefined)}>Cancelar</button></div>
    </form> : <>
      <button type="button" className="text-button" onClick={()=>edit({})} disabled={busy||!state.insurers.length}><FiPlus/> Agregar portal</button>
      {hdi&&state.vault&&!portals.some(account=>account.portalUrl===hdiGmmPortal) &&
        <button type="button" className="text-button" onClick={()=>edit({insurerId:hdi.id,label:'HDI · Gastos Médicos Mayores',portalUrl:hdiGmmPortal,portalLine:'MEDICAL'},'credentials')} disabled={busy}><FiPlus/> Configurar HDI GMM</button>}
    </>}
    {error&&<p role="alert">{error}</p>}
  </>;
}
