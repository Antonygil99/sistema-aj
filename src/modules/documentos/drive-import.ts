import { extname, posix } from 'node:path';
import { FILE_TYPES, MAX_FILE_BYTES, type FileMime } from './file-types';

type Reference = { id: string; number: string };
export type ImportClient = {
  id: string;
  name: string;
  policies: (Reference & { claims: { id: string; reference: string }[] })[];
};

export const importFolders = {
  identity: 'Identificación',
  policy: 'Pólizas',
  payment: 'Pagos',
  claim: 'Siniestros',
  other: 'Otros documentos',
} as const;

export type ImportKind = keyof typeof importFolders;

// Token equality handles comma placement, accents and both common name orders.
function words(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

function nameKey(tokens: string[]) {
  return [...tokens].sort().join(' ');
}

// Remove only known business labels. A second person's name stays in the match.
const labels = new Set([
  'GMM', 'GASTOS', 'MEDICOS', 'MAYORES', 'AUTO', 'AUTOS', 'AUTOMOVIL',
  'MOTOTAXI', 'MOTO', 'FLEXI', 'FLEXILIFE', 'VIDA', 'RETIRO', 'INVERSION',
  'VENCIDA', 'VENCIDO', 'VENCIDAS', 'VENCIDOS', 'CANCELADA', 'CANCELADO',
  'CANCELADAS', 'CANCELADOS', 'BX', 'SEGUROS', 'Y',
]);

export function clientMatcher(clients: ImportClient[]) {
  const index = new Map<string, ImportClient[]>();
  for (const client of clients) {
    const key = nameKey(words(client.name));
    index.set(key, [...(index.get(key) ?? []), client]);
  }
  return (folderName: string) => {
    const tokens = words(folderName);
    const exact = index.get(nameKey(tokens));
    if (exact) return exact;
    const suggestions = new Map<string, ImportClient>();
    for (let i = tokens.length - 1; i >= 2; i--) {
      if (!tokens.slice(i).every(token => labels.has(token) || /^\d{6,}$/.test(token))) continue;
      for (const client of index.get(nameKey(tokens.slice(0, i))) ?? []) {
        suggestions.set(client.id, client);
      }
    }
    return [...suggestions.values()];
  };
}

function classify(relativePath: string): ImportKind | null {
  const parts = relativePath.split('/');
  const filename = words(posix.basename(parts.pop() ?? '', extname(relativePath))).join(' ');
  const classifyText = (text: string): ImportKind | null => {
    if (/\b(?:SINIESTROS?|ACCIDENTE|AJUSTADOR|VALUACION|PASE A TALLER|RECLAMACION)\b/.test(text)) return 'claim';
    if (/\b(?:INE|IFE|IDENTIFICACION|PASAPORTE|CREDENCIAL|CURP|CONSTANCIA DE SITUACION FISCAL|CSF|COMPROBANTE DE DOMICILIO|DOMICILIO)\b/.test(text)) return 'identity';
    if (/\b(?:PAGOS?|RECIBOS?|COMPROBANTE DE PAGO|TRANSFERENCIA|DEPOSITO|FICHA DE PAGO|SPEI)\b/.test(text)) return 'payment';
    if (/\b(?:POLIZAS?|CARATULA|ENDOSOS?|CONDICIONES GENERALES)\b/.test(text)) return 'policy';
    if (/\b(?:SOLICITUD|FACTURA|COTIZACION|TARJETA DE CIRCULACION|TARJ CIRC|ACTUALIZACION MOTOR|REPUVE)\b/.test(text)) return 'other';
    return null;
  };
  const parents = parts.map(part => classifyText(words(part).join(' '))).filter(Boolean);
  if (parents.includes('claim')) return 'claim';
  return classifyText(filename) ?? parents.at(-1) ?? null;
}

function matchingReferences<T extends Reference>(refs: T[], text: string) {
  const tokens = words(text);
  return refs.filter(({ number }) => {
    const key = words(number).join('');
    if (key.length < 5) return false;
    for (let start = 0; start < tokens.length; start++) {
      let candidate = '';
      for (let end = start; end < tokens.length && candidate.length < key.length; end++) {
        candidate += tokens[end];
        if (!key.startsWith(candidate)) break;
        if (candidate === key) return true;
      }
    }
    return false;
  });
}

export function proposeDocument(
  matchClient: ReturnType<typeof clientMatcher>,
  sourcePath: string,
  size: number,
) {
  const [clientFolder, ...childPath] = sourcePath.split('/');
  if (!childPath.length) return { reason: 'Fuera de un expediente' } as const;
  const clients = matchClient(clientFolder);
  if (!clients.length) return { reason: 'Cliente sin coincidencia' } as const;
  if (clients.length > 1) return { reason: 'Más de un cliente posible' } as const;
  const [client] = clients;
  const kind = classify(childPath.join('/'));
  const context = { clientId: client.id, folder: kind ? importFolders[kind] : null };
  if (!kind) return { ...context, reason: 'Tipo de documento por revisar' } as const;

  const extension = extname(sourcePath).slice(1).toLowerCase();
  const mimeType = (Object.entries(FILE_TYPES) as [FileMime, readonly string[]][])
    .find(([, extensions]) => extensions.includes(extension))?.[0];
  if (!mimeType) return { ...context, reason: 'Formato fuera de la biblioteca' } as const;
  if (size < 1 || size > MAX_FILE_BYTES) return { ...context, reason: 'Tamaño fuera del límite de carga' } as const;

  const evidence = [clientFolder, ...childPath].join(' ');
  if (kind === 'claim') {
    const claims = matchingReferences(
      client.policies.flatMap(policy => policy.claims.map(({ id, reference }) => ({ id, number: reference }))),
      evidence,
    );
    if (claims.length !== 1) return { ...context, reason: 'Siniestro sin referencia única' } as const;
    return { clientId: client.id, folder: importFolders.claim, kind, mimeType, attachment: { claimId: claims[0].id } };
  }
  if (kind === 'policy' || kind === 'payment') {
    const policies = matchingReferences(client.policies, evidence);
    if (policies.length !== 1) return { ...context, reason: 'Póliza sin número inequívoco' } as const;
    return { clientId: client.id, folder: importFolders[kind], kind, mimeType, attachment: { policyId: policies[0].id } };
  }
  return {
    clientId: client.id, folder: importFolders[kind], kind, mimeType,
    attachment: { clientId: client.id }, restrictedToSuperadmin: true,
  } as const;
}
