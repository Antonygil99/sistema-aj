import { createHash } from 'node:crypto';
import { lstat, open, readdir, realpath, writeFile } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { getDb } from '../src/lib/db';
import { createR2 } from '../src/integrations/r2/client';
import { clientMatcher, proposeDocument } from '../src/modules/documentos/drive-import';
import { documentFiles } from '../src/modules/documentos/file-operations';
import { FileError, MAX_FILE_BYTES } from '../src/modules/documentos/file-policy';

type ProposedDocument = Extract<ReturnType<typeof proposeDocument>, { attachment: unknown }>;

async function* localFiles(root: string, folder = root): AsyncGenerator<string> {
  const entries = await readdir(folder, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name, 'es'));
  for (const entry of entries) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) yield* localFiles(root, path);
    else if (entry.isFile()) yield path;
  }
}

async function readBounded(root: string, path: string) {
  const canonical = await realpath(path);
  if (!canonical.startsWith(root + sep)) throw new Error('SOURCE_OUTSIDE_ROOT');
  const file = await open(canonical, 'r');
  try {
    const bytes = Buffer.alloc(MAX_FILE_BYTES + 1);
    let size = 0;
    while (size < bytes.length) {
      const part = await file.read(bytes, size, bytes.length - size, size);
      if (!part.bytesRead) break;
      size += part.bytesRead;
    }
    return bytes.subarray(0, size);
  } finally {
    await file.close();
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      source: { type: 'string', multiple: true },
      report: { type: 'string' },
      apply: { type: 'boolean' },
      limit: { type: 'string' },
    },
  });
  if (!values.source?.length || !values.report) {
    throw new Error('Se requiere --source <carpeta de expedientes> y --report <archivo nuevo.json>.');
  }
  const roots = [...new Set(await Promise.all(values.source.map(path => realpath(resolve(path)))))];
  const limit = values.limit === undefined ? 10 : Number(values.limit);
  if (!Number.isSafeInteger(limit) || limit < 1) throw new Error('Límite de lote inválido.');
  const db = getDb();
  const storage = values.apply ? createR2(process.env) : null;
  try {
    const clients = await db.client.findMany({
      where: { archivedAt: null },
      select: {
        id: true, name: true,
        policies: {
          // Historical files belong to their original policies even when those are archived.
          where: { line: { not: null } },
          select: {
            id: true, number: true,
            claims: { select: { id: true, reference: true } },
          },
        },
      },
    });
    const matchClient = clientMatcher(clients);
    const entries = [];
    for (const [source, root] of roots.entries()) {
      for await (const path of localFiles(root)) {
        const sourcePath = relative(root, path).split(sep).join('/');
        const file = await lstat(path);
        if (!file.isFile()) continue;
        entries.push({ source, sourcePath, bytes: file.size, ...proposeDocument(matchClient, sourcePath, file.size) });
      }
    }

    // Reserve the report before any upload so an existing report is never overwritten.
    const reportPath = resolve(values.report);
    const report = await open(reportPath, 'wx', 0o600);
    const summary: Record<string, number> = {};
    const count = (key: string) => { summary[key] = (summary[key] ?? 0) + 1; };
    const outcomes: { source: number; sourcePath: string; status: string }[] = [];
    let attempted = 0;
    try {
      for (const entry of entries) {
        if (entry.reason !== undefined) {
          count(entry.reason);
        } else {
          count('Listo para copiar');
          if (!storage || attempted >= limit) continue;
          const root = roots[entry.source];
          let status: string;
          try {
            const bytes = await readBounded(root, join(root, entry.sourcePath));
            status = await copyDocument(entry, entry.sourcePath, bytes);
            if (status === 'Copiado') attempted++;
          } catch (error) {
            status = error instanceof FileError ? error.code : 'Error al copiar';
            attempted++;
          }
          count(status);
          outcomes.push({ source: entry.source, sourcePath: entry.sourcePath, status });
        }
      }
    } finally {
      await report.close();
      await writeFile(reportPath, JSON.stringify({ summary, entries, outcomes }, null, 2) + '\n', 'utf8');
    }
    console.log(JSON.stringify({ total: entries.length, summary }));

    async function copyDocument(entry: ProposedDocument, sourcePath: string, bytes: Buffer) {
      if (!storage) throw new Error('R2_NOT_CONFIGURED');
      const id = 'drive-' + createHash('sha256').update(entry.clientId).update('\0').update(bytes).digest('hex');
      const existing = await db.document.findUnique({ where: { id } });
      const policyId = 'policyId' in entry.attachment ? entry.attachment.policyId : null;
      const claimId = 'claimId' in entry.attachment ? entry.attachment.claimId : null;
      const restricted = entry.restrictedToSuperadmin === true;
      if (existing) {
        if (existing.policyId !== policyId || existing.claimId !== claimId || existing.archivedAt || existing.restrictedToSuperadmin !== restricted) {
          return 'Copia existente pendiente de revisión';
        }
        return await storage.exists(existing.storageKey) ? 'Ya copiado' : 'Falta el archivo en R2';
      }
      const fileName = sourcePath.split('/').at(-1)!;
      const operations = documentFiles({
        async relatedExists(field, id) {
          if (field === 'policyId') {
            return !!await db.policy.findFirst({
              where: { id, clientId: entry.clientId, line: { not: null }, client: { archivedAt: null } },
              select: { id: true },
            });
          }
          if (field === 'claimId') {
            return !!await db.claim.findFirst({
              where: { id, policy: { clientId: entry.clientId, line: { not: null }, client: { archivedAt: null } } },
              select: { id: true },
            });
          }
          return !!await db.client.findFirst({ where: { id, archivedAt: null }, select: { id: true } });
        },
        async create(data) {
          return db.$transaction(async tx => {
            await tx.documentFolder.createMany({
              data: { clientId: entry.clientId, name: entry.folder }, skipDuplicates: true,
            });
            const folder = await tx.documentFolder.findFirst({
              where: { clientId: entry.clientId, name: { equals: entry.folder, mode: 'insensitive' }, parentId: null, archivedAt: null },
              select: { id: true },
            });
            if (!folder) throw new Error('FOLDER_UNAVAILABLE');
            const document = await tx.document.create({
              data: { ...data, id, folderId: folder.id, restrictedToSuperadmin: restricted },
              select: { id: true, name: true, mimeType: true, storageKey: true },
            });
            await tx.crmEvent.create({
              data: {
                module: 'documentos', recordId: id, action: 'imported', label: data.name, actorName: 'Importación de Drive', auditOnly: true,
                details: { source: 'Google Drive', sourcePath },
              },
            });
            return { ...document, ...entry.attachment };
          });
        },
        async find() { return null; },
      }, storage);
      await operations.upload({ name: fileName, mimeType: entry.mimeType, body: bytes, attachment: entry.attachment });
      return 'Copiado';
    }
  } finally {
    storage?.client.destroy();
    await db.$disconnect();
  }
}

main().catch(error => {
  console.error(error instanceof Error ? error.message.split('\n')[0] : 'Error de importación');
  process.exitCode = 1;
});
