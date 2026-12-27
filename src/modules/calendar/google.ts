import { z } from 'zod';
import { CalendarError, calendarTimeZone, type MeetingInput } from './schema';
import type { RenewalEventBody } from './renewal-event';
export const googleEventSchema = z.object({
  id: z.string(), status: z.string().optional(), htmlLink: z.string().optional(), hangoutLink: z.string().optional(),
  summary: z.string().optional(), description: z.string().optional(), location: z.string().optional(),
  attendees: z.array(z.object({ email: z.string().optional() })).optional(),
  reminders: z.object({ useDefault: z.boolean().optional(), overrides: z.array(z.object({ method: z.enum(['email', 'popup']), minutes: z.number().int() })).optional() }).optional(),
  start: z.object({ dateTime: z.string().optional(), date: z.string().optional() }).optional(),
  end: z.object({ dateTime: z.string().optional(), date: z.string().optional() }).optional(),
  extendedProperties: z.object({ private: z.record(z.string(), z.string()).optional() }).optional(),
  conferenceData: z.object({ createRequest: z.object({ status: z.object({ statusCode: z.string() }).optional() }).optional() }).optional(),
});
export type GoogleEvent = z.infer<typeof googleEventSchema>;
export function safeGoogleLink(value: string | undefined, meet = false) {
  try {
    const url = new URL(value ?? '');
    const valid = meet ? url.hostname === 'meet.google.com' : url.hostname === 'calendar.google.com' || (url.hostname === 'www.google.com' && url.pathname.startsWith('/calendar/'));
    return url.protocol === 'https:' && !url.username && !url.password && valid ? url.toString() : null;
  } catch { return null; }
}
export function eventBody(input: Omit<MeetingInput, 'requestId'>, googleId: string) {
  return {
    id: googleId, summary: input.title, description: input.description, location: input.location,
    start: { dateTime: input.startAt, timeZone: calendarTimeZone }, end: { dateTime: input.endAt, timeZone: calendarTimeZone },
    attendees: input.attendees.map(email => ({ email })),
    reminders: { useDefault: input.useDefaultReminders, ...(input.useDefaultReminders ? {} : { overrides: input.reminderMinutes === null ? [] : [{ method: input.reminderMethod, minutes: input.reminderMinutes }] }) },
    extendedProperties: { private: { sistemaAjId: googleId } },
    ...(input.googleMeet ? { conferenceData: { createRequest: { requestId: googleId, conferenceSolutionKey: { type: 'hangoutsMeet' } } } } : {}),
  };
}
export function calendarGoogle(token: string, transport: typeof fetch = fetch) {
  const base = 'https://www.googleapis.com/calendar/v3/calendars/';
  async function call(path: string, method = 'GET', body?: unknown, timeout = 15000, calendar = 'primary') {
    let response: Response;
    try { response = await transport(base + encodeURIComponent(calendar) + '/events' + path, { method, headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(timeout), cache: 'no-store' }); }
    catch { throw new CalendarError('CALENDAR_UNAVAILABLE', 503); }
    const data = response.status === 204 ? null : await response.json().catch(() => null);
    if (!response.ok) {
      if (response.status === 409) throw new CalendarError('CALENDAR_DUPLICATE', 409);
      if ([404, 410].includes(response.status)) throw new CalendarError('CALENDAR_EVENT_NOT_FOUND', 404);
      if (response.status === 401) throw new CalendarError('CALENDAR_RECONNECT', 409);
      if (response.status === 429) throw new CalendarError('CALENDAR_RATE_LIMIT', 429);
      if (response.status === 403) {
        if(data?.error?.details?.some((d:{reason?:string})=>d.reason==='SERVICE_DISABLED')||data?.error?.errors?.some((e:{reason?:string})=>e.reason==='accessNotConfigured'))throw new CalendarError('CALENDAR_API_DISABLED',403);
        const reasons = data?.error?.errors?.map((error: { reason?: string }) => error.reason) ?? [];
        if (reasons.some((reason: string) => ['rateLimitExceeded', 'userRateLimitExceeded', 'quotaExceeded'].includes(reason))) throw new CalendarError('CALENDAR_RATE_LIMIT', 429);
        throw new CalendarError('CALENDAR_PERMISSION', 403);
      }
      if (response.status === 400) throw new CalendarError('CALENDAR_EVENT_INVALID', 422);
      throw new CalendarError('CALENDAR_UNAVAILABLE', 503);
    }
    return data;
  }
  return {
    // Only invoked with primary or the server's verified team roster. Never use a broker's token here.
    async upcoming(from: Date) {
      const params = new URLSearchParams({
        timeMin: from.toISOString(), singleEvents:'true', orderBy:'startTime', maxResults:'4',
        fields:'items(id,summary,status,start,end,htmlLink)',
      });
      return z.object({items:z.array(googleEventSchema).default([])})
        .parse(await call('?' + params, 'GET', undefined, 6000)).items;
    },
    async listWindow(calendar: string, from: Date, to: Date) {
      const params = new URLSearchParams({ timeMin: from.toISOString(), timeMax: to.toISOString(),
        singleEvents: 'true', orderBy: 'startTime', maxResults: '1000', timeZone: calendarTimeZone,
        fields: 'nextPageToken,items(id,summary,status,start,end,htmlLink,visibility,extendedProperties/private)' });
      const schema = z.object({ nextPageToken: z.string().optional(),
        items: z.array(googleEventSchema.extend({visibility:z.string().optional()})).default([]) });
      const events: z.infer<typeof schema>['items'] = [];
      for (let page=0;page<3;page++) {
        const result = schema.parse(await call('?' + params.toString(), 'GET', undefined, 6000, calendar));
        events.push(...result.items);
        if (!result.nextPageToken) return { events, partial:false };
        params.set('pageToken',result.nextPageToken);
      }
      return { events, partial:true };
    },
    async syncPayment(id: string, input: RenewalEventBody): Promise<GoogleEvent> { return this.syncRenewal(id, input, 'payment'); },
    async cancelPayment(id: string) { return this.cancelRenewal(id, 'payment'); },
    async syncRenewal(id: string, input: RenewalEventBody, kind: 'renewal' | 'payment' = 'renewal'): Promise<GoogleEvent> {
      const marker = kind === 'payment' ? 'sistemaAjPayment' : 'sistemaAjRenewal';
      const body = { ...input, extendedProperties: { private: { [marker]: id } } };
      let existing: GoogleEvent | null = null;
      try { existing = googleEventSchema.parse(await call(`/${encodeURIComponent(id)}`, 'GET', undefined, 5000)); }
      catch (error) { if (!(error instanceof CalendarError) || error.code !== 'CALENDAR_EVENT_NOT_FOUND') throw error; }
      if (!existing) {
        try { return googleEventSchema.parse(await call('?sendUpdates=none', 'POST', { ...body, id, reminders: { useDefault: true } }, 5000)); }
        catch (error) {
          if (!(error instanceof CalendarError) || error.code !== 'CALENDAR_DUPLICATE') throw error;
          existing = googleEventSchema.parse(await call(`/${encodeURIComponent(id)}`, 'GET', undefined, 5000));
        }
      }
      if (existing.status === 'cancelled') throw new CalendarError('CALENDAR_EVENT_NOT_FOUND', 404);
      if (existing.extendedProperties?.private?.[marker] !== id) throw new CalendarError('CALENDAR_EVENT_CHANGED', 409);
      // Preserve the broker's Google notification settings; only CRM-owned fields are updated.
      return googleEventSchema.parse(await call(`/${encodeURIComponent(id)}?sendUpdates=none`, 'PATCH', body, 5000));
    },
    async cancelRenewal(id: string, kind: 'renewal' | 'payment' = 'renewal') {
      const marker = kind === 'payment' ? 'sistemaAjPayment' : 'sistemaAjRenewal';
      try {
        const event = googleEventSchema.parse(await call(`/${encodeURIComponent(id)}`, 'GET', undefined, 5000));
        if (event.status === 'cancelled') return;
        if (event.extendedProperties?.private?.[marker] !== id) throw new CalendarError('CALENDAR_EVENT_CHANGED', 409);
        await call(`/${encodeURIComponent(id)}?sendUpdates=none`, 'DELETE', undefined, 5000);
      } catch (error) { if (!(error instanceof CalendarError) || error.code !== 'CALENDAR_EVENT_NOT_FOUND') throw error; }
    },
    async verify() { await call('?maxResults=1&fields=kind'); },
    async insert(input: Omit<MeetingInput, 'requestId'>, id: string): Promise<GoogleEvent> {
      try { return googleEventSchema.parse(await call(`?conferenceDataVersion=1&sendUpdates=${input.notifyGuests ? 'all' : 'none'}`, 'POST', eventBody(input, id))); }
      catch (error) {
        if (!(error instanceof CalendarError) || error.code !== 'CALENDAR_DUPLICATE') throw error;
        const event = await this.get(id);
        if (event.extendedProperties?.private?.sistemaAjId !== id || event.status === 'cancelled') throw new CalendarError('CALENDAR_EVENT_CHANGED', 409);
        return event;
      }
    },
    async get(id: string) { return googleEventSchema.parse(await call(`/${encodeURIComponent(id)}`)); },
    async cancel(id: string, notify: boolean) {
      try { await call(`/${encodeURIComponent(id)}?sendUpdates=${notify ? 'all' : 'none'}`, 'DELETE'); }
      catch (error) { if (!(error instanceof CalendarError) || error.code !== 'CALENDAR_EVENT_NOT_FOUND') throw error; }
    },
  };
}
