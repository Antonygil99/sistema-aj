import { z } from 'zod';

export const portalAddress = z.string().trim().max(1000).transform((value,ctx)=>{
  let url:URL;
  try { url=new URL(value); }
  catch {
    ctx.addIssue({code:'custom',message:'Escribe la liga HTTPS oficial del cotizador.'});
    return z.NEVER;
  }
  const host=url.hostname;
  const regularHost=/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]+$/i.test(host);
  if (url.protocol!=='https:'||url.username||url.password||url.port||!regularHost||
      /\.(?:localhost|local|internal|test|invalid|example|onion)$/i.test(host)) {
    ctx.addIssue({code:'custom',message:'Escribe la liga HTTPS oficial del cotizador.'});
    return z.NEVER;
  }
  return url.href;
});

export const portalStart = z.strictObject({accountId:z.uuid(),requestId:z.uuid()});
export const quoteFileLimit = 10;
export const hdiGmmPortal = 'https://gmm.hdi.com.mx/Paginas/Login/Login.aspx';
export const portalLines = ['AUTO','MEDICAL'] as const;
export type PortalLine=typeof portalLines[number];
export const quotePortalAccount = z.strictObject({
  action:z.literal('quotePortal'), agent:z.literal('captura-cotizacion'), id:z.uuid().optional(),
  label:z.string().trim().min(1).max(48), insurerId:z.string().min(1).max(100),
  portalUrl:portalAddress, portalLine:z.enum(portalLines), mode:z.enum(['public','credentials']),
  login:z.string().trim().min(1).max(220).optional(), password:z.string().min(1).max(512).optional(),
}).refine(value=>Boolean(value.login)===Boolean(value.password)&&
  (value.mode==='credentials' ? Boolean(value.id||value.login) : !value.login));
