export type Branch = { id: string; name: string; parentId: string | null };

export function folderTrail(folders: Branch[], id: string | null) {
  const byId = new Map(folders.map(item => [item.id, item]));
  const result: Branch[] = [];
  const seen = new Set<string>();
  while (id && !seen.has(id)) {
    const item = byId.get(id);
    if (!item) break;
    result.unshift(item);
    seen.add(id);
    id = item.parentId;
  }
  return result;
}

export function dossierLocation(hash: string, policies: {id: string}[], folders: Branch[], canEdit: boolean) {
  const route = hash.replace(/^#/, '');
  const policy = policies.find(p => route === 'pagos-' + encodeURIComponent(p.id) || route === 'poliza-' + encodeURIComponent(p.id));
  if (policy) return { page: route.startsWith('pagos-') ? 'pagos' : 'polizas', policyId: policy.id };
  const folder = folders.find(f => route === 'carpeta-' + encodeURIComponent(f.id));
  if (folder) return { page: 'documentos', folderId: folder.id };
  const pages = ['polizas', 'pagos', 'documentos', 'contactos', 'correos', 'seguimiento'];
  if (canEdit) pages.push('ficha-cliente', 'tramites-cliente', 'drive', 'nueva-poliza');
  return { page: pages.includes(route) ? route : 'resumen' };
}
