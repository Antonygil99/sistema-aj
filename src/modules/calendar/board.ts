import { localCalendarInput } from './types';

export const kinds = { meeting:'Reuniones', payment:'Pagos', renewal:'Renovaciones', activity:'Actividades', google:'Google Calendar' };
export type ScheduleItem = {
  owner: string; kind: keyof typeof kinds; title: string; day: string;
  lastDay?: string; clock?: string; endClock?: string; href?: string;
};
export type Schedule = {
  people: {id:string; name:string; own:boolean}[];
  items: ScheduleItem[];
  partial: boolean;
};
export type GoogleOverlay = {
  items: ScheduleItem[]; ownError?:string; missing: string[]; partial: boolean; needsScope: boolean;
};
export const dayKey = (date: Date) => date.toISOString().slice(0,10);
export const dateAt = (day:string) => new Date(day+'T00:00:00Z');
export function shift(day:string, count:number) {
  const date = dateAt(day);
  date.setUTCDate(date.getUTCDate()+count);
  return dayKey(date);
}
export function shiftMonth(day:string, delta:number) {
  const start = dateAt(day.slice(0,7)+'-01');
  start.setUTCMonth(start.getUTCMonth()+delta+1,0);
  start.setUTCDate(Math.min(start.getUTCDate(),Number(day.slice(-2))));
  return dayKey(start);
}
export function monday(day:string) {
  return shift(day,-((dateAt(day).getUTCDay()+6)%7));
}
export function boardRange(month:string) {
  if(!/^(19|20|21)\d{2}-(0[1-9]|1[0-2])$/.test(month)) throw new Error('Invalid month');
  const first=monday(month+'-01');
  const until=shift(monday(shift(shiftMonth(month+'-01',1),-1)),7);
  return {first,until,from:new Date(first+'T00:00:00-06:00'),to:new Date(until+'T00:00:00-06:00')};
}
export function timed(start:string,end:string) {
  const local=localCalendarInput(start);
  return {day:local.slice(0,10),clock:local.slice(11),endClock:localCalendarInput(end).slice(11),
    lastDay:localCalendarInput(new Date(Date.parse(end)-1).toISOString()).slice(0,10)};
}
export function byDay(items:ScheduleItem[],first:string,until:string){
  const buckets=new Map<string,ScheduleItem[]>();
  for(let d=first;d<until;d=shift(d,1))buckets.set(d,[]);
  for(const item of items){
    for(let d=item.day<first?first:item.day;d<until&&d<=(item.lastDay??item.day);d=shift(d,1))buckets.get(d)?.push(item);
  }
  for(const rows of buckets.values())rows.sort((a,b)=>(a.clock??'').localeCompare(b.clock??'')||a.title.localeCompare(b.title,'es'));
  return buckets;
}
