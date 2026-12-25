import { z } from 'zod';
import { apiError } from '@/lib/api';
import { calendarUser, calendarNoStore } from '@/modules/calendar/server';
import { googleSchedule, workSchedule } from '@/modules/calendar/board-server';

export async function GET(request:Request) {
  const auth=await calendarUser(request);
  if(auth.denied)return auth.denied;
  try {
    const params=new URL(request.url).searchParams;
    const month=z.string().regex(/^(19|20|21)\d{2}-(0[1-9]|1[0-2])$/).parse(params.get('month'));
    const data=params.get('source')==='google'
      ? await googleSchedule(auth.actor,month,request.headers)
      : await workSchedule(auth.actor,month);
    return Response.json({data},{headers:calendarNoStore});
  }catch(error){return apiError(error);}
}
