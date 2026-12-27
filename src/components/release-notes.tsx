'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { ArrowRight2, DocumentText, SearchNormal1, CloseCircle } from '@/components/icons';
import { changeKinds, filterReleases, type ChangeKind, type Release } from '@/modules/help/releases';
import { TourButton } from './feature-discovery';
import type { AccessRole } from '@/lib/access-policy';

const dateFormat = new Intl.DateTimeFormat('es-MX', {dateStyle:'long', timeZone:'UTC'});
const dateLabel = (date: string) => dateFormat.format(new Date(date + 'T00:00:00Z'));
const filters = [
  {value:'all', label:'Todos'},
  {value:'feature', label:'Funciones'},
  {value:'improvement', label:'Mejoras'},
  {value:'fix', label:'Correcciones'},
] as const;

function ReleaseEntry({release, latest}: {release:Release; latest:boolean}) {
  return <article className="release-entry" id={release.id} data-latest={latest || undefined} aria-labelledby={release.id + '-title'}>
    <header className="release-entry-heading">
      <div className="release-entry-title">
        <h3 id={release.id + '-title'}>{release.title}</h3>
        <p>{release.summary}</p>
      </div>
      <time className="release-date" dateTime={release.date}>{dateLabel(release.date)}</time>
    </header>
    <ul className="release-changes">{release.changes.map(change =>
      <li className="release-change" key={change.id}>
        <div className="release-change-copy">
          <div className="release-change-meta">
            <span>{change.area}</span>
            <span className="release-kind" data-kind={change.kind}>{changeKinds[change.kind]}</span>
          </div>
          <h4>{change.title}</h4>
          <p>{change.body}</p>
        </div>
        <div className="release-change-actions">
          <Link className="release-open" href={change.href} prefetch={false}>
            Abrir<ArrowRight2 aria-hidden="true"/><span className="sr-only"> {change.title}</span>
          </Link>
          {change.tour && <TourButton id={change.tour}/>}
        </div>
      </li>
    )}</ul>
  </article>;
}

export function ReleaseNotes({ items, role }: { items:Release[]; role:AccessRole }) {
  const search = useRef<HTMLInputElement>(null);
  const [query,setQuery] = useState('');
  const [kind,setKind] = useState<'all' | ChangeKind>('all');
  const filtered = filterReleases(items,query,kind);
  const count = filtered.reduce((sum,release)=>sum + release.changes.length,0);
  const latest = items[0];
  function clearSearch() {
    setQuery('');
    search.current?.focus();
  }
  function reset() {
    setKind('all');
    clearSearch();
  }

  return <div className="release-page">
    <div className="release-heading">
      <div>
        <h1>Novedades</h1>
        <p>Consulta los cambios publicados y abre la sección correspondiente.</p>
      </div>
      {latest && <div className="release-updated">Última actualización <time dateTime={latest.date}>{dateLabel(latest.date)}</time></div>}
    </div>

    <details className="release-learning">
      <summary>Recorridos guiados</summary>
      <div className="release-learning-actions">
        {role !== 'USER' && <TourButton id="funcion:ficha-cliente">Ficha del cliente</TourButton>}
        {role !== 'USER' && <TourButton id="funcion:finanzas">Pagos y renovaciones</TourButton>}
        <TourButton id="modulo:documentos">Organizar documentos</TourButton>
      </div>
    </details>

    <section aria-labelledby="release-history-title">
      <div className="release-history-heading">
        <h2 id="release-history-title">Historial de cambios</h2>
        <p className="release-count" role="status">{count} cambio{count === 1 ? '' : 's'} · {filtered.length} entrega{filtered.length === 1 ? '' : 's'}</p>
      </div>
      <div className="release-filters">
        <div className="release-search">
          <label htmlFor="release-search"><SearchNormal1 aria-hidden="true"/><span className="sr-only">Buscar en novedades</span></label>
          <input ref={search} id="release-search" type="search" value={query} maxLength={100} onChange={event=>setQuery(event.target.value)} placeholder="Buscar un cambio o módulo…"/>
          {query && <button type="button" aria-label="Limpiar búsqueda" onClick={clearSearch}><CloseCircle aria-hidden="true"/></button>}
        </div>
        <div className="release-segmented" role="group" aria-label="Tipo de cambio">
          {filters.map(filter =>
            <button type="button" key={filter.value} aria-pressed={kind === filter.value} onClick={()=>setKind(filter.value)}>{filter.label}</button>
          )}
        </div>
      </div>
      {filtered.length ? <div className="release-history">
        {filtered.map(release=><ReleaseEntry key={release.id} release={release} latest={release.id === latest?.id}/>)}
      </div> : <div className="release-empty">
        <DocumentText aria-hidden="true"/>
        <h3>No encontramos cambios</h3>
        <p>Prueba con otro término o vuelve a mostrar todo el historial.</p>
        <button type="button" className="button button-soft" onClick={reset}>Limpiar filtros</button>
      </div>}
    </section>
  </div>;
}
