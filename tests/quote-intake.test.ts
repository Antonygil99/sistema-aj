import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectQuoteEmail } from '../src/modules/gmail/quote-intake';

const from = 'Cliente de prueba <demo@example.invalid>';

test('collects explicitly provided Auto details and preserves missing fields', () => {
  assert.deepEqual(inspectQuoteEmail({
    from,
    subject: '¿Podrías cotizar el seguro de mi auto?',
    text: 'Vehículo: Nissan Versa\nAño modelo: 2022\nC. P. 97305',
  }), {
    kind: 'quote', line: 'AUTO',
    found: [
      { label: 'Vehículo', value: 'Nissan Versa' },
      { label: 'Año modelo', value: '2022' },
      { label: 'Código postal', value: '97305' },
    ],
    missing: ['Uso del vehículo'],
  });
});

test('does not repeat medical information or treat partial ages as complete', () => {
  const result = inspectQuoteEmail({
    from,
    subject: 'Cotización de Gastos Médicos Mayores',
    text: 'Quisiera cotizar para 2 personas a asegurar. Tengo 36 años. Diagnóstico de ejemplo. Código postal 01030.',
  });
  assert.deepEqual(result, {
    kind: 'quote', line: 'MEDICAL',
    found: [
      { label: 'Edades de las personas a asegurar', value: '36' },
      { label: 'Código postal', value: '01030' },
      { label: 'Personas a asegurar', value: '2' },
    ],
    missing: ['Edades de las personas a asegurar'],
  });
});

test('flags multiple lines, a renewal, and a quoted old request for review', () => {
  for (const message of [
    { subject: 'Solicitud de cotización', text: 'Quiero cotizar auto y GMM.' },
    { subject: 'Cotización para renovación de auto', text: 'Me interesa cotizar mi renovación.' },
    { subject: 'Cotización del taller', text: 'La reparación del coche ya está autorizada.' },
    { subject: 'Re: Cotización de auto', text: 'Gracias.\nEl martes, Alex escribió:\nQuiero cotizar mi auto.' },
  ]) assert.deepEqual(inspectQuoteEmail({ from, ...message }), { kind: 'review' });
});

test('treats medical coverage for vehicle occupants as Auto', () => {
  const result = inspectQuoteEmail({from,subject:'Cotización',text:'Quiero cotizar un seguro con gastos médicos para los ocupantes.'});
  assert.equal(result.kind,'quote');
  if(result.kind==='quote') assert.equal(result.line,'AUTO');
});

test('keeps automatic quotations, negated requests, and unrelated mail out of intake', () => {
  for (const message of [
    { from:'No Reply <no-reply@example.invalid>', subject:'Tu cotización de auto', text:'Me interesa cotizar.' },
    { from, subject:'Cotización de GMM', text:'No necesito cotizar.' },
    { from, subject:'Seguimiento del siniestro', text:'Confirmo que recibí el mensaje.' },
  ]) assert.deepEqual(inspectQuoteEmail(message), { kind: 'other' });
});
