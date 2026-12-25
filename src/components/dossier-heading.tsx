'use client';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowRight } from './icons';
import { moduleIcons } from './module-icons';
import { usePreferences } from './ui/preferences';
import type { ModuleSlug } from '@/modules/catalog';

const sections:Record<ModuleSlug,[string,string,string,string]>={
  clientes:['Clientes','Contactos, coberturas y movimientos por expediente.','Documentos','/crm/documentos'],
  prospectos:['Prospectos','De la primera consulta a la emisión.','Cotizaciones','/crm/cotizaciones'],
  productos:['Aseguradoras y productos','Explora el catálogo por aseguradora, ramo y responsable.','Pólizas','/crm/polizas'],
  polizas:['Pólizas','Consulta vigencias, primas y coberturas de la cartera.','Renovaciones','/crm/renovaciones'],
  entregas:['Entregas','Entrega de pólizas y seguimiento a 7, 30 y 90 días.','Actividades','/crm/actividades'],
  cotizaciones:['Cotizaciones','Revisa las propuestas, sus importes y su vigencia.','Prospectos','/crm/prospectos'],
  pagos:['Pagos','Localiza recibos por póliza, cliente o vencimiento.','Ver calendario','/agenda'],
  renovaciones:['Renovaciones','Sigue cada vencimiento desde el primer contacto hasta el cierre.','Ver calendario','/agenda'],
  siniestros:['Siniestros','Revisa cada caso y registra el siguiente paso.','Pólizas','/crm/polizas'],
  documentos:['Documentos','Archivos y carpetas de los expedientes.','Clientes','/crm/clientes'],
  actividades:['Actividades','Organiza las tareas y consulta a qué expediente pertenecen.','Ver calendario','/agenda'],
};

export function DossierHeading({slug,folders,children}:{slug:ModuleSlug;folders?:boolean;children:ReactNode}){
  const {preferences}=usePreferences();
  if(preferences.theme!=='dossier')return children;
  const [title,hint,label,href]=sections[slug],Icon=moduleIcons[slug];
  return <div className="aj-section-head">
    <span aria-hidden="true"><Icon size={23}/></span>
    <div><h1>{folders?'Expedientes':title}</h1><p>{hint}</p></div>
    <Link prefetch={false} href={href}>{label}<ArrowRight size={16} aria-hidden="true"/></Link>
  </div>;
}
