import 'server-only';
import {prepareAreaWrite,assertRecordArea} from '@/modules/areas/server';
import {scopedWhere,type AreaActor} from '@/modules/areas/policy';
import {lockPolicy,validateReceiptUpdate,validateContractSchedule,transferAutomaticFollowUps,markScheduleForReview,activeFinancialPolicy} from '@/modules/polizas/contract-server';
import {validateRenewalWrite} from '@/modules/renovaciones/contract-server';
import {cachedSearchWhere,smartSearchWhere} from '@/modules/smart-search-server';
import {resolvePolicyCatalog} from '@/modules/polizas/catalog-server';
import {preserveCompanyImage,insurerImageMetadata,ensureInsurer} from '@/modules/aseguradoras/server';
import { getDb } from '@/lib/db';
import { getR2 } from '@/integrations/r2/server';
import { isProductImageKey } from '../documentos/file-policy';
import type { ResourceSlug } from './config';
import { applyRules, listFilter, parseUpdate, ResourceError, schemas } from './rules';
export { ResourceError };

type Stored = Record<string, unknown> & { id: string };
// Minimal shape shared by the Prisma delegates used here; keeps the generic layer typed without `any`.
type Delegate = {
  findMany(args: object): Promise<Stored[]>; count(args: object): Promise<number>; findUnique(args: object): Promise<Stored | null>;
  create(args: object): Promise<Stored>; updateMany(args: object): Promise<{ count: number }>; delete(args: object): Promise<Stored>;
};
const policyWithClient = { select: { id: true, number: true, line: true, ownerEmail: true, client: { select: { id: true, name: true } } } };
const productSummary = { select: { id: true, name: true, insurer: true, imageType: true, updatedAt: true,insurerProfile:insurerImageMetadata } };
const definitions: Record<ResourceSlug, { model: string; include?: object; omit?: object; orderBy: object[] }> = {
  prospectos: { model: 'prospect', include: { client:{select:{id:true,name:true}},referredBy: { select: { id: true, name: true } }, convertedClient: { select: { id: true, name: true } }, gmailSource:{select:{prospectId:true}} }, orderBy: [{ createdAt: 'desc' }] },
  clientes: { model: 'client', orderBy: [{ createdAt: 'desc' }] },
  polizas: { model: 'policy', include: { client: { select: { id: true, name: true } }, catalogProduct: productSummary }, orderBy: [{ endDate: 'asc' }] },
  cotizaciones: { model: 'quote', include: { client: { select: { id: true, name: true } }, prospect: { select: { id: true, name: true } } }, orderBy: [{ createdAt: 'desc' }] },
  pagos: { model: 'payment', include: { policy: policyWithClient }, orderBy: [{ dueDate: 'asc' }] },
  renovaciones: { model: 'renewal', include: { policy: policyWithClient }, orderBy: [{ dueDate: 'asc' }] },
  siniestros: { model: 'claim', include: { policy: policyWithClient }, orderBy: [{ occurredAt: 'desc' }] },
  // Bucket keys never reach the browser; imageType tells whether an image exists.
  productos: { model: 'product', include:{insurerProfile:insurerImageMetadata}, omit: { imageKey: true }, orderBy: [{ name: 'asc' }] },
  actividades: { model: 'activity', include: { client: { select: { id: true, name: true } }, prospect: { select: { id: true, name: true } }, policy: { select: { id: true, number: true } }, claim: { select: { id: true, reference: true } } }, orderBy: [{ dueDate: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }] },
};
function delegate(client: unknown, slug: ResourceSlug) { return (client as Record<string, Delegate>)[definitions[slug].model]; }
const withInclude = (slug: ResourceSlug) => ({ ...(definitions[slug].include ? { include: definitions[slug].include } : {}), ...(definitions[slug].omit ? { omit: definitions[slug].omit } : {}) });

export async function listResource(slug: ResourceSlug, input: unknown,actor?:AreaActor) {
  const { query } = listFilter(slug, input);
  const {where:base}=listFilter(slug,{...query,q:''});
  const where=scopedWhere(slug,{...base,...await cachedSearchWhere(slug,query.q,actor,{includePrivateNotes:true})},actor);
  const db = getDb(), model = delegate(db, slug);
  const [data, total] = await Promise.all([
    model.findMany({ where, take: query.take, skip: query.skip, orderBy: [...definitions[slug].orderBy, { id: 'desc' }], ...withInclude(slug) }),
    model.count({ where }),
  ]);
  return { data, total, take: query.take, skip: query.skip };
}
// Global search: a few active matches per table, without counting.
export async function searchResource(slug: ResourceSlug, q: string, take = 5,actor?:AreaActor) {
  const { where:base } = listFilter(slug, { take });
  const where=scopedWhere(slug,{...base,...await smartSearchWhere(slug,q,getDb(),{includePrivateNotes:true})},actor);
  return delegate(getDb(), slug).findMany({ where, take, orderBy: [...definitions[slug].orderBy, { id: 'desc' }], ...withInclude(slug) });
}
export async function findResource(slug: ResourceSlug, id: string,actor?:AreaActor) {
  if(actor)await assertRecordArea(getDb(),slug,id,actor);
  return delegate(getDb(), slug).findUnique({ where: { id }, ...withInclude(slug) });
}
export async function createResource(slug: ResourceSlug, input: unknown, db = getDb(),actor?:AreaActor) {
  const normalized=await prepareAreaWrite(db,slug,input as Record<string,unknown>,actor);
  let data = applyRules(slug, schemas[slug].parse(normalized) as Record<string, unknown>);
  if(slug==='polizas'){data=await resolvePolicyCatalog(db,data,undefined,actor);if(data.ownerEmail&&!await db.accessGrant.findFirst({where:{email:String(data.ownerEmail),enabled:true,role:{in:['ADMIN','SUPERADMIN']}}}))throw new ResourceError('POLICY_OWNER_INVALID',422);}
  if(slug==='productos')return db.$transaction(async tx=>{if(!data.ownerEmail||!await tx.accessGrant.findFirst({where:{email:String(data.ownerEmail),enabled:true,role:{in:['ADMIN','SUPERADMIN']}}}))throw new ResourceError('PRODUCT_OWNER_INVALID',422);const insurer=await ensureInsurer(tx,String(data.insurer));return delegate(tx,slug).create({data:{...data,insurerId:insurer.id},...withInclude(slug)});});
  if (slug === 'pagos') throw new ResourceError('FINANCE_USE_SCHEDULE',422);
  if(slug==='renovaciones')return db.$transaction(async tx=>{await lockPolicy(tx,String(data.policyId));await validateRenewalWrite(tx,data);return delegate(tx,slug).create({data,...withInclude(slug)});});
  return delegate(db, slug).create({ data, ...withInclude(slug) });
}
// Optimistic concurrency: the update only applies to the version the user edited.
export async function updateResource(slug: ResourceSlug, id: string, input: unknown, db = getDb(),actor?:AreaActor) {
  const previous=actor?await assertRecordArea(db,slug,id,actor,true):undefined;
  const normalized=await prepareAreaWrite(db,slug,input as Record<string,unknown>,actor,previous??undefined);
  const { expectedUpdatedAt, data } = parseUpdate(slug, normalized);
  if(slug==='productos'){const product=await db.product.findUnique({where:{id},select:{imageKey:true,insurerId:true,updatedAt:true}});if(product?.imageKey&&product.updatedAt.getTime()===expectedUpdatedAt.getTime())await preserveCompanyImage(db,product.insurerId);}
  return db.$transaction(async tx => {
    let assignment: {oldOwner:string|null;newOwner:string|null}|undefined;
    if(slug==='polizas')await lockPolicy(tx,id);
    if(slug==='pagos')await validateReceiptUpdate(tx,id,data);
    if(slug==='renovaciones'){const old=await tx.renewal.findUnique({where:{id}});if(!old)throw new ResourceError('RECORD_NOT_FOUND',404);await lockPolicy(tx,old.policyId);await validateRenewalWrite(tx,data,old);}
    if(slug==='productos'){if(!data.ownerEmail||!await tx.accessGrant.findFirst({where:{email:String(data.ownerEmail),enabled:true,role:{in:['ADMIN','SUPERADMIN']}}}))throw new ResourceError('PRODUCT_OWNER_INVALID',422);data.insurerId=(await ensureInsurer(tx,String(data.insurer))).id;}
    if (slug === 'polizas') {
      const existing = await tx.policy.findUnique({ where: { id }, include: { nextPolicy: { select: { id: true } } } });
      Object.assign(data,await resolvePolicyCatalog(tx,data,existing??undefined,actor));
      if(existing){
        assignment={oldOwner:existing.ownerEmail,newOwner:typeof data.ownerEmail==='string'?data.ownerEmail:null};
        const changed=['currency','paymentFrequency'].some(key=>(data[key]??null)!==(existing[key as 'currency'|'paymentFrequency']??null))||Number(data.premium)!==Number(existing.premium)||new Date(data.startDate as Date).getTime()!==existing.startDate.getTime()||new Date(data.endDate as Date).getTime()!==existing.endDate.getTime();
        if(assignment.newOwner&&assignment.oldOwner!==assignment.newOwner&&!await tx.accessGrant.findFirst({where:{email:assignment.newOwner,enabled:true,role:{in:['ADMIN','SUPERADMIN']}}}))throw new ResourceError('POLICY_OWNER_INVALID',422);
        const history=await tx.payment.findMany({where:{policyId:id}});
        const receipts=history.filter(row=>!row.archivedAt);
        if((history.length||existing.previousPolicyId||existing.nextPolicy)&&data.clientId!==existing.clientId)throw new ResourceError('FINANCE_POLICY_CLIENT_LOCKED',422);
        if(changed&&receipts.length)validateContractSchedule({...existing,...data} as typeof existing,receipts);
      }
      if (existing && (existing.nextPolicy || existing.previousPolicyId)) {
        const changed = ['number','insurer','currency'].some(key => data[key] !== existing[key as 'number'|'insurer'|'currency']) || Number(data.premium) !== Number(existing.premium) || new Date(data.startDate as Date).getTime() !== existing.startDate.getTime() || new Date(data.endDate as Date).getTime() !== existing.endDate.getTime();
        if (changed) throw new ResourceError('FINANCE_POLICY_HISTORY',409);
      }
    }
    if (slug === 'pagos') {
      const existing = await tx.payment.findUnique({ where: { id }, select: { status: true } });
      if (existing?.status === 'PAID') throw new ResourceError('FINANCE_PAID_LOCKED',409);
      if (data.status === 'PAID') throw new ResourceError('FINANCE_USE_CONFIRMATION',422);
    }
    // "Cliente" is only valid for a prospect that went through the conversion flow.
    if(slug==='prospectos'&&previous&&data.line!==previous.line&&['diagProtect','diagDependents','diagCare','diagCoverage','diagMedicalHistory','diagPain'].some(key=>previous[key]))throw new ResourceError('PROSPECT_LINE_HISTORY',409);
    if (slug === 'prospectos' && data.status === 'CLIENTE' && !(await tx.prospect.findUnique({ where: { id }, select: { convertedClientId: true } }))?.convertedClientId) throw new ResourceError('USE_CONVERSION', 422);
    const result = await delegate(tx, slug).updateMany({ where: { id, updatedAt: expectedUpdatedAt }, data });
    if (!result.count) {
      const exists = await delegate(tx, slug).findUnique({ where: { id }, select: { id: true } });
      throw new ResourceError(exists ? 'RECORD_CHANGED' : 'RECORD_NOT_FOUND', exists ? 409 : 404);
    }
    if(assignment)await transferAutomaticFollowUps(tx,id,assignment.oldOwner,assignment.newOwner);
    return delegate(tx, slug).findUnique({ where: { id }, ...withInclude(slug) });
  });
}
export async function archiveResource(slug: ResourceSlug, id: string, archived: boolean, db = getDb()) {
  if(slug==='productos'&&archived){const product=await db.product.findUnique({where:{id},select:{imageKey:true,insurerId:true}});if(product?.imageKey)await preserveCompanyImage(db,product.insurerId);}
  if(slug==='pagos')return db.$transaction(async tx=>{
    const row=await tx.payment.findUnique({where:{id}});if(!row)throw new ResourceError('RECORD_NOT_FOUND',404);
    await lockPolicy(tx,row.policyId);
    const current=await tx.payment.findUniqueOrThrow({where:{id}});
    if(current.status==='PAID')throw new ResourceError('FINANCE_PAID_LOCKED',409);
    if(!archived){const policy=await activeFinancialPolicy(tx,current.policyId);const receipts=await tx.payment.findMany({where:{policyId:current.policyId,archivedAt:null}});validateContractSchedule(policy,[...receipts.filter(r=>r.id!==id),current]);}
    const result=await tx.payment.updateMany({where:{id,archivedAt:archived?null:{not:null},status:{not:'PAID'}},data:{archivedAt:archived?new Date():null}});
    if(!result.count)throw new ResourceError('ALREADY_IN_STATE',409);
    await markScheduleForReview(tx,current.policyId);
    return delegate(tx,slug).findUnique({where:{id},...withInclude(slug)});
  });
  const result = await delegate(db, slug).updateMany({ where: { id, archivedAt: archived ? null : { not: null } }, data: { archivedAt: archived ? new Date() : null } });
  if (!result.count) {
    const exists = await delegate(db, slug).findUnique({ where: { id }, select: { id: true } });
    throw new ResourceError(exists ? 'ALREADY_IN_STATE' : 'RECORD_NOT_FOUND', exists ? 409 : 404);
  }
  return delegate(db, slug).findUnique({ where: { id }, ...withInclude(slug) });
}
// Permanent removal for records without dependents; restricted relations make the database refuse otherwise.
export async function deleteResource(slug: ResourceSlug, id: string, db = getDb()) {
  if (slug === 'pagos' && (await db.payment.findUnique({ where: { id }, select: { status:true } }))?.status === 'PAID') throw new ResourceError('FINANCE_PAID_LOCKED',409);
  // A deleted catalog product takes its stored image with it (after the row is gone).
  const image = slug === 'productos' ? (await db.product.findUnique({ where: { id }, select: { imageKey: true } }))?.imageKey : null;
  if(slug==='productos'&&image){const product=await db.product.findUnique({where:{id},select:{insurerId:true}});if(product)await preserveCompanyImage(db,product.insurerId);}
  try {
    const record = await db.$transaction(async tx => {
      if (slug === 'pagos') {
        const payment=await tx.payment.findUnique({where:{id},select:{policyId:true}});
        if(payment)await lockPolicy(tx,payment.policyId);
        await tx.$queryRaw`SELECT id FROM "Payment" WHERE id = ${id} FOR UPDATE`;
        if ((await tx.payment.findUnique({ where: { id }, select: { status:true } }))?.status === 'PAID') throw new ResourceError('FINANCE_PAID_LOCKED',409);
      }
      const record = await delegate(tx, slug).findUnique({ where: { id }, ...withInclude(slug) });
      if (!record) throw new ResourceError('RECORD_NOT_FOUND', 404);
      if (slug === 'clientes') {
        // Default dossier folders are not content: remove them only when no file lives inside.
        if (await tx.document.count({ where: { folder: { clientId: id } } })) throw new ResourceError('HAS_RELATIONS', 409);
        const folders = await tx.documentFolder.findMany({ where: { clientId: id }, select: { id: true, parentId: true } });
        for (const folder of orderLeavesFirst(folders)) await tx.documentFolder.delete({ where: { id: folder.id } });
      }
      await delegate(tx, slug).delete({ where: { id } });
      if(slug==='pagos'&&!record.archivedAt)await markScheduleForReview(tx,String(record.policyId));
      return record;
    });
    if (image && isProductImageKey(image)) await getR2().remove(image).catch(() => console.error('R2_ORPHAN_CLEANUP_REQUIRED'));
    return record;
  } catch (error) {
    if (isForeignKeyError(error)) throw new ResourceError('HAS_RELATIONS', 409);
    throw error;
  }
}
export function orderLeavesFirst<T extends { id: string; parentId: string | null }>(folders: T[]) {
  const depth = (folder: T) => { let level = 0, parent = folder.parentId; const seen = new Set<string>(); while (parent && !seen.has(parent)) { seen.add(parent); level++; parent = folders.find(item => item.id === parent)?.parentId ?? null; } return level; };
  return [...folders].sort((a, b) => depth(b) - depth(a));
}
export function isForeignKeyError(error: unknown) {
  const value = error as { code?: unknown; cause?: { code?: unknown; originalCode?: unknown }; message?: unknown };
  return value?.code === 'P2003' || value?.cause?.originalCode === '23503' || value?.cause?.code === '23503' || (typeof value?.message === 'string' && /foreign key/i.test(value.message));
}
