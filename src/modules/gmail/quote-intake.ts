export const quoteLines = { AUTO: 'Autos', MEDICAL: 'Gastos médicos mayores' } as const;
export const quoteReviewChars = 16_000;
type QuoteLine = keyof typeof quoteLines;

const fields = {
  AUTO: ['Vehículo', 'Año modelo', 'Código postal', 'Uso del vehículo'],
  MEDICAL: ['Edades de las personas a asegurar', 'Código postal', 'Personas a asegurar'],
} as const;

const quoteWords = /\b(?:cotiz\w*|presupuesto|precio del seguro|cuanto (?:cuesta|costaria)|propuesta de seguro)\b/;
const requested = /\b(?:solicito|solicitud (?:de|para)|necesito|quiero|quisiera|busco|me interesa|me (?:puedes|podrias|puede|ayudas|gustaria|cotizan?s?)|podria[ns]?|favor de)\b/;
const received = /^(?:re|rv|fw|fwd)\s*:/i;
const outbound = /\b(?:adjunt[oa] (?:la |una |tu |su )?cotizacion|(?:te|le) (?:comparto|envi[oa]mos|envio) (?:la |una |tu |su )?cotizacion|tu cotizacion esta (?:lista|disponible)|hemos recibido tu solicitud|no (?:necesito|quiero|deseo) (?:una |la )?cotiza)\w*/;
const competing = /\b(?:siniestro|reclamacion|reembolso|renovacion|comprobante|recibo|endoso|cancelacion|dar de baja|segundo aviso|taller|reparacion)\b/;
const vehicleMedicalCoverage = /\bgastos medicos (?:a|para|de) (?:los |el )?(?:ocupantes|conductor|pasajeros)\b/g;
const lines: Record<QuoteLine, RegExp> = {
  AUTO: /\b(?:autos?|automovil(?:es)?|coches?|vehiculos?|camionetas?|motocicletas?|motos?|seguro vehicular)\b/,
  MEDICAL: /\b(?:gmm|gastos medicos(?: mayores)?|seguro (?:de salud|medico))\b/,
};

const normalize = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

function currentMessage(body: string) {
  return body.slice(0, quoteReviewChars).split(
    /^[ \t]*(?:>|--[ \t]*$|-{2,}\s*(?:mensaje original|mensaje reenviado|forwarded message|original message)|(?:el |on )[^\n]+(?:escribi[oó]|wrote):|(?:de|from):\s+[^\n]+\n\s*(?:enviado|sent|fecha|date):)/im,
    1,
  )[0].trim();
}

type AcceptedField = (typeof fields)[QuoteLine][number];
type Candidate = { label: AcceptedField; value: string };
export type QuoteIntake =
  | { kind: 'review' | 'other' }
  | { kind: 'quote'; line: QuoteLine; found: Candidate[]; missing: AcceptedField[] };

export function inspectQuoteEmail(message: { subject: string; text: string; from: string }): QuoteIntake {
  const body = currentMessage(message.text);
  const subject = normalize(message.subject.slice(0, 250));
  const normalizedBody = normalize(body);
  const text = subject + '\n' + normalizedBody;
  if (!quoteWords.test(text)) return { kind: 'other' };
  const sender = normalize(message.from);
  const automated = /(?:^|[<\s])(?:no[-_.]?reply|do[-_.]?not[-_.]?reply|no[-_.]?responda\w*|mailer[-_.]?daemon)@/.test(sender);
  if (automated || outbound.test(text)) return { kind: 'other' };
  const explicit = text.split(/[\n.!?]+/).some(part => quoteWords.test(part) && requested.test(part));
  if (!explicit && (received.test(subject) || !quoteWords.test(subject) || /^tu cotizacion\b/.test(subject) ||
    competing.test(normalizedBody))) return { kind: 'review' };
  const medicalText = text.replace(vehicleMedicalCoverage, '');
  const matches: QuoteLine[] = [];
  if (lines.AUTO.test(text) || medicalText!==text) matches.push('AUTO');
  if (lines.MEDICAL.test(medicalText)) matches.push('MEDICAL');
  if (matches.length !== 1 || competing.test(subject)) return { kind: 'review' };

  const [line] = matches;
  const postalCode = /\b(?:c\.?\s*p\.?|codigo postal)\s*[:=]?\s*(\d{5})(?![\d-])\b/.exec(normalizedBody)?.[1];
  const ages = [...normalizedBody.matchAll(/\b(\d{1,3})\s+anos\b/g)]
    .map(match => Number(match[1])).filter(age => age <= 115);
  const people = /\b([1-9]\d?)\s+(?:personas?\s+a\s+asegurar|asegurados?)\b/.exec(normalizedBody)?.[1];
  const model = /\b(?:ano(?:\s+modelo)?|modelo)\s*[:=]?\s*((?:19|20)\d{2})\b/.exec(normalizedBody)?.[1];
  const vehicle = /^\s*(?:veh[ií]culo|autom[oó]vil|marca y modelo)\s*:\s*([\p{L}\p{N}][\p{L}\p{N} .-]{2,55})\s*$/imu.exec(body)?.[1]?.trim();
  const usage = /\buso(?: del vehiculo)?\s*[:=]?\s*(particular|comercial|plataforma)\b/.exec(normalizedBody)?.[1];
  const values: Partial<Record<AcceptedField, string>> = line === 'AUTO' ? {
    'Código postal': postalCode, 'Vehículo': vehicle, 'Año modelo': model, 'Uso del vehículo': usage,
  } : {
    'Código postal': postalCode, 'Personas a asegurar': people,
    'Edades de las personas a asegurar': ages.length ? ages.join(', ') : undefined,
  };
  const found = fields[line].flatMap(label => values[label] ? [{ label, value: values[label]! }] : []);
  const missing = fields[line].filter(label => !values[label] ||
    (label==='Edades de las personas a asegurar' && people && ages.length!==Number(people)));
  return { kind: 'quote', line, found, missing };
}
