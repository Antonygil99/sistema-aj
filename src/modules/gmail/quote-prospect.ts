import { z } from 'zod';
import { gmailId } from './reply';

export const quoteProspectLines = ['AUTO', 'MEDICAL'] as const;
export type QuoteProspectLine = typeof quoteProspectLines[number];
export type QuoteAssignee = { email: string; name: string; lines: QuoteProspectLine[]; preferred: string|null };
export type QuoteProspectResult = { id: string; created: boolean };

export const quoteProspectInput = z.strictObject({
  messageId: gmailId,
  line: z.enum(quoteProspectLines),
  ownerEmail: z.email().max(254).transform(value=>value.toLowerCase()),
  name: z.string().trim().min(1).max(250),
  email: z.email().max(254).optional(),
  phone: z.string().regex(/^\+?[1-9]\d{7,14}$/).optional(),
  postalCode: z.string().regex(/^\d{5}$/).optional(),
  age: z.number().int().min(0).max(120).optional(),
  vehicle: z.string().trim().min(1).max(250).optional(),
});
export const cleoSource = 'Gmail · Cleo';

export function assigneeFor(line:QuoteProspectLine, people:QuoteAssignee[]) {
  const eligible=people.filter(person=>person.lines.includes(line));
  return eligible.find(person=>person.preferred===line)?.email ?? eligible[0]?.email ?? '';
}
