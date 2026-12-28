import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clientMatcher, proposeDocument, type ImportClient } from '../src/modules/documentos/drive-import';
import { deliverableWhere } from '../src/modules/documentos/delivery';
import { areaWhere } from '../src/modules/areas/policy';

const client: ImportClient = {
  id: 'client-a',
  name: 'Ana María Ejemplo Pérez',
  policies: [{ id: 'policy-a', number: '1234-5678', claims: [{ id: 'claim-a', reference: 'SIN-55118' }] }],
};
const another: ImportClient = {
  id: 'client-b', name: 'José García Prueba',
  policies: [{ id: 'policy-b', number: '555-9876', claims: [] }],
};
const match = clientMatcher([client, another]);
const root = 'EJEMPLO PÉREZ, ANA MARIA - AUTOS VENCIDA';

test('matches different name orders and recognizes labeled client folders without matching a second person', () => {
  assert.deepEqual(match(root).map(row => row.id), ['client-a']);
  assert.deepEqual(match(root + ' ESPOSA MARCELA'), []);
  assert.deepEqual(clientMatcher([client, { ...client, id: 'homonym' }])(root).map(row => row.id), ['client-a', 'homonym']);
});

test('routes insurance receipts to payments even when the file is under the policy folder', () => {
  assert.deepEqual(proposeDocument(match, root + '/Pólizas/Recibo póliza 12345678.pdf', 100), {
    clientId: 'client-a', folder: 'Pagos', kind: 'payment',
    mimeType: 'application/pdf', attachment: { policyId: 'policy-a' },
  });
});

test('routes identification separately and never proposes it as a customer attachment', () => {
  assert.deepEqual(proposeDocument(match, root + '/Comprobante de domicilio.jpeg', 100), {
    clientId: 'client-a', folder: 'Identificación', kind: 'identity', mimeType: 'image/jpeg',
    attachment: { clientId: 'client-a' }, restrictedToSuperadmin: true,
  });
  assert.equal(areaWhere('documentos', { role: 'ADMIN', email: 'asesor@example.invalid' }).restrictedToSuperadmin, false);
  assert.deepEqual(areaWhere('documentos', { role: 'SUPERADMIN', email: 'admin@example.invalid' }), {});
  assert.equal(deliverableWhere('client-a').restrictedToSuperadmin, false);
});

test('refuses to guess a policy from another file number or when a different client owns it', () => {
  for (const number of ['0123456789', '5559876', '']) {
    assert.deepEqual(proposeDocument(match, root + '/Póliza ' + number + '.pdf', 100), {
      clientId: 'client-a', folder: 'Pólizas', reason: 'Póliza sin número inequívoco',
    });
  }
});

test('uses a claim reference for files under siniestros and rejects unsupported files', () => {
  assert.deepEqual(proposeDocument(match, root + '/Siniestros/SIN-55118/Recibo.pdf', 100), {
    clientId: 'client-a', folder: 'Siniestros', kind: 'claim',
    mimeType: 'application/pdf', attachment: { claimId: 'claim-a' },
  });
  assert.deepEqual(proposeDocument(match, root + '/Recibos/Pago de póliza 12345678.zip', 100), {
    clientId: 'client-a', folder: 'Pagos', reason: 'Formato fuera de la biblioteca',
  });
});
