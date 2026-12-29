'use client';
import { useState, type FormEvent } from 'react';
import { FiCheck, FiPlus, FiShuffle, FiLock, FiTrash2, FiSettings } from 'react-icons/fi';
import { agents, type AgentId } from '@/agents/catalog';
import { palette, pilot, quoteIntake, type CrewState, type Profile } from '@/agents/crew';
import { CrewAvatar } from './crew-avatar';
import { Modal } from './ui/modal';
import { useConfirm } from './ui/confirm';
import { CleoPortals } from './cleo-portals';

const tabs=['Perfil','Apariencia','Habilidades','Accesos'];
const labels=['Azul','Lila','Ámbar','Menta','Coral','Rosa','Índigo','Turquesa'];
type Actions={state:CrewState;close:()=>void;configure:(input:object)=>Promise<void>};
export function CrewGallery({state,close,edit}:{state:CrewState;close:()=>void;edit:(id:AgentId)=>void}){
  return <Modal open onClose={close} title="Agregar a mi equipo" className="crew-dialog" size="lg">
    <div className="crew-catalog">{agents.map(agent=>{
      const p=state.profiles[agent.id];
      return <button type="button" key={agent.id} onClick={()=>edit(agent.id)}>
        <CrewAvatar profile={p} size={42}/><span><b>{p.name}</b><small>{agent.name}</small><small>{agent.id===pilot||agent.id===quoteIntake?'Piloto':'Próximamente'}{p.added?' · En tu equipo':''}</small></span>
        {p.added?<FiSettings/>:<FiPlus/>}
      </button>;
    })}</div>
  </Modal>;
}
export function CrewConfig({id,state,close,configure}:Actions&{id:AgentId}){
  const [tab,setTab]=useState(0),[p,set]=useState(state.profiles[id]);
  const [adding,setAdding]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [night,setNight]=useState(false);
  const confirm=useConfirm();
  const active=id===pilot;
  const isQuoteIntake=id===quoteIntake;
  const agent=agents.find(a=>a.id===id)!;
  const accounts=state.accounts.filter(a=>a.agent===id);
  const patch=(fields:Partial<Profile>)=>set(old=>({...old,...fields}));
  async function update(input:object,finish=false){
    if(busy)return;
    setBusy(true);setError('');
    try{await configure(input);if(finish)close();else setAdding(false);}
    catch(e){setError((e as Error).message);}
    finally{setBusy(false);}
  }
  function addAccount(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    void update({action:'account',agent:id,...Object.fromEntries(new FormData(e.currentTarget))});
  }
  function toggle(key:'policies'|'documents'|'followups'|'gmail'|'payments',name:string,hint:string){
    return <label className="crew-switch"><span><b>{name}</b><small>{hint}</small></span>
      <input type="checkbox" role="switch" checked={p[key]} disabled={busy} onChange={e=>patch({[key]:e.target.checked})}/></label>;
  }
  return <Modal open busy={busy} onClose={close} title={p.added?'Editar agente':'Agregar agente'} className="crew-dialog" size="lg"
    footer={<><button className="text-button" disabled={busy} onClick={close}>Cancelar</button>
      <button className="button" disabled={busy||!p.name.trim()||adding} onClick={()=>void update({action:'save',agent:id,settings:{...p,added:true}},true)}>{p.added?'Guardar cambios':'Agregar a mi equipo'}</button></>}>
    <div className="crew-tabs">{tabs.map((title,i)=><button type="button" key={title} aria-pressed={tab===i} onClick={()=>{setTab(i);setAdding(false);setError('');}} disabled={busy}>{title}</button>)}</div>
    <div className="crew-edit">
      <div className="crew-preview" data-night={night}>
        <div><button type="button" aria-pressed={night} onClick={()=>setNight(!night)}>{night?'Fondo claro':'Fondo oscuro'}</button>
          <button type="button" onClick={()=>patch({color:Math.floor(Math.random()*8),shape:Math.floor(Math.random()*5)})}><FiShuffle/> Al azar</button></div>
        <CrewAvatar profile={p} size={154}/><strong>{p.name}</strong><small>{agent.name}</small>
      </div>
      <section>
        {!active&&!isQuoteIntake&&<p className="crew-note">Disponible para configurar. La ejecución sigue deshabilitada.</p>}
        {tab===0&&<>
          <label>Nombre del agente<input maxLength={32} value={p.name} onChange={e=>patch({name:e.target.value})}/></label>
          {!isQuoteIntake&&<><h3>Tono de los borradores</h3>
          <div className="crew-tabs">{(['Cercano','Formal','Breve'] as const).map(tone=><button type="button" key={tone} aria-pressed={tone===p.tone} onClick={()=>patch({tone})}>{tone}</button>)}</div>
          </>}
          <p>{isQuoteIntake?'Revisa un correo que abras en Gmail y reúne datos iniciales para cotizar Autos o Gastos médicos mayores.':
            active?'Busca pólizas a tu cargo y prepara borradores de entrega, recibos y seguimiento. Tú decides qué enviar.':agent.purpose}</p>
          {p.added&&<button className="text-button" disabled={busy} onClick={async()=>{
            if(await confirm({title:'Quitar del equipo',message:'Se conservarán el perfil y las cuentas guardadas para cuando vuelvas a agregarlo.',confirmLabel:'Quitar'}))
              await update({action:'save',agent:id,settings:{...state.profiles[id],added:false}},true);
          }}><FiTrash2/> Quitar del equipo</button>}
        </>}
        {tab===1&&<>
          <h3>Forma</h3><div className="crew-pick">{[0,1,2,3,4].map(shape=><button type="button" aria-label={'Forma '+(shape+1)} key={shape} aria-pressed={p.shape===shape} onClick={()=>patch({shape})}><CrewAvatar size={40} profile={{...p,shape}}/></button>)}</div>
          <h3>Color</h3><div className="crew-pick">{palette.map((color,i)=><button type="button" key={color} aria-label={labels[i]} style={{background:color,color:i===2?'black':'white'}} aria-pressed={i===p.color} onClick={()=>patch({color:i})}>{i===p.color&&<FiCheck/>}</button>)}</div>
        </>}
        {tab===2&&<>
          <h3>{agent.name}</h3>
          {isQuoteIntake?<p>Identifica posibles solicitudes de cotización y señala datos faltantes en el correo abierto.</p>:
            active?<>{toggle('followups','Seguimientos','Revisar los pendientes de 7, 30 y 90 días.')}<p>El envío automático y los cambios de etapa están deshabilitados durante la prueba.</p></>:<p>{agent.purpose}</p>}
        </>}
        {tab===3&&<>
          <h3>Acceso en AJ</h3>
          {isQuoteIntake ? <>
            {toggle('gmail','Mi Gmail','Analizar un correo abierto cuando tú lo pidas.')}
            {p.added&&<CleoPortals state={state} configure={configure}/>}
          </> : <>
          {toggle('policies','Mis pólizas','Solo las asignadas a tu cuenta.')}
          {active&&toggle('payments','Calendario de pagos','Incluye vencimientos e importes pendientes solo en correos al titular.')}
          {toggle('documents','Documentos','Carátulas y recibos revisados.')}
          {toggle('gmail','Mi Gmail','Buscar hilos y revisar el correo antes de enviarlo.')}
          <h3>Cuentas de aseguradoras</h3>
          <p><FiLock/> Se guardan cifradas para este agente. La conexión a los portales sigue deshabilitada. Las cuentas se guardan y eliminan en el momento.</p>
          {accounts.map(ac=><div className="crew-switch" key={ac.id}><span><b>{ac.label}</b><small>{state.insurers.find(i=>i.id===ac.insurerId)?.name} · Sin conexión</small></span>
            <button disabled={busy} className="text-button" aria-label={'Eliminar '+ac.label} onClick={async()=>{
              if(await confirm({title:'Eliminar cuenta guardada',message:'Se borrará la credencial de este agente.',confirmLabel:'Eliminar'}))await update({action:'forget',agent:id,id:ac.id});
            }}><FiTrash2/></button></div>)}
          {!state.vault?<p>El almacenamiento seguro no está configurado.</p>:!adding?
            <button type="button" disabled={busy||!state.insurers.length} className="text-button" onClick={()=>setAdding(true)}><FiPlus/> Agregar cuenta</button>:
            <form onSubmit={addAccount} autoComplete="off">
              <label>Aseguradora<select required name="insurerId" defaultValue=""><option value="" disabled>Seleccionar</option>{state.insurers.map(i=><option key={i.id} value={i.id}>{i.name}</option>)}</select></label>
              <label>Alias de la cuenta<input name="label" required maxLength={48} placeholder="Ej. Autos · Norte"/></label>
              <label>Usuario<input required name="login" maxLength={220} autoComplete="off"/></label>
              <label>Contraseña<input type="password" required name="password" maxLength={512} autoComplete="new-password"/></label>
              <button className="button" disabled={busy}>Guardar cuenta</button> <button type="button" className="text-button" disabled={busy} onClick={()=>setAdding(false)}>Cancelar</button>
            </form>}
          </>}
        </>}
        {error&&<p role="alert">{error}</p>}
      </section>
    </div>
  </Modal>;
}
