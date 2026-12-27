import { useId } from 'react';
import { palette, type Profile } from '@/agents/crew';

const bodies = [
  'M10 66Q10 27 21 24C33 20 41 40 49 35S64 9 76 17Q90 25 91 65C91 85 73 88 49 88Q10 89 10 66Z',
  'M11 35C9 17 19 12 35 21L50 29 71 17C85 10 92 19 89 39L86 55C94 77 91 90 72 85L53 77 30 86Q9 92 14 64Z',
  'M12 63C12 38 27 13 52 13C77 13 90 39 89 64C88 84 75 87 48 87S12 82 12 63Z',
  'M13 58C2 45 10 32 21 33C12 9 38 8 43 32L48 21C55 3 75 11 68 32C91 15 99 41 84 49C101 69 78 90 53 90C27 90 4 77 13 58Z',
  'M50 17C60 1 77 9 75 26C92 19 100 39 86 50C101 60 94 79 75 74C78 91 59 98 50 83C39 99 21 90 25 74C7 80 0 60 14 50C-1 40 8 20 25 26C21 8 40 1 50 17Z',
];
export function CrewAvatar({profile,size=32}:{profile:Pick<Profile,'shape'|'color'>;size?:number}){
  const id='av'+useId().replace(/[^a-z0-9]/gi,'');
  const color=palette[profile.color];
  return <svg className="crew-avatar" width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
    <defs><linearGradient id={id} x1="0" x2=".28" y1="0" y2="1">
      <stop stopColor={color}/><stop offset=".55" stopColor={color}/><stop offset="1" stopColor={color} stopOpacity=".86"/>
    </linearGradient></defs>
    <g transform={'rotate('+[-13,-10,9,12,10][profile.shape]+' 50 50)'}>
      <path fill={'url(#'+id+')'} d={bodies[profile.shape]}/>
      <g fill={profile.color===2?'#372110':'#fff'}>
        <rect x="34" y="41" width="11" height="21" rx="5.5"/><rect x="55" y="41" width="11" height="21" rx="5.5"/>
      </g>
    </g>
  </svg>;
}
