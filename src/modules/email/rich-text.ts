import {placeholderLabels,placeholderShortLabels,type Placeholder} from './template-text';

export const escapeRich=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export function safeEmailLink(raw:string){
 try {
  const u=new URL(raw);
  if(u.protocol!=='https:' || u.username || u.password || raw.length>2048)return null;
  return u.toString().replace(/[()]/g,c=>c==='('?'%28':'%29');
 } catch {return null;}
}

type RichOptions = { buttons?:boolean; images?:Readonly<Record<string,string>> };
const inlinePattern = /!\[([^\]\n]{1,180})\]\(cid:([a-f0-9-]{36})\)/gi;
export const inlineImageIds = (source:string) => new Set(Array.from(source.matchAll(inlinePattern),match=>match[2]));
export const inlineImageToken = (id:string,alt:string) => '!['+(alt.replace(/[\[\]\r\n]/g,' ').slice(0,180).trim()||'Imagen')+'](cid:'+id+')';
export function removeInlineImage(source:string,id:string) {
 return source.replace(inlinePattern,(token,_alt:string,imageId:string)=>imageId===id?'':token);
}

export function renderRichText(source:string,chips=false,options:RichOptions={}){
 function inline(s:string,depth=0):string {
  if(depth>4)return escapeRich(s);
  let result='',at=0;
  const tokens=/(!?)\[([^\]\n]+)\]\(([^)\s]{1,2048})\)|\{([a-z]+)\}|\*\*([^*\n]+)\*\*|_([^_\n]+)_/g;
  for(const m of s.matchAll(tokens)){
   result+=escapeRich(s.slice(at,m.index));
   const [,image,label,url,variable,bold,italic]=m;
   if(variable&&chips&&Object.hasOwn(placeholderLabels,variable)){
    result+='<span class="email-variable-chip" data-variable="'+variable+'" contenteditable="false" title="'+escapeRich(placeholderLabels[variable as Placeholder])+'">'+escapeRich(placeholderShortLabels[variable as Placeholder])+'</span>';
   } else if(bold) result+='<strong>'+inline(bold,depth+1)+'</strong>';
   else if(italic) result+='<em>'+inline(italic,depth+1)+'</em>';
   else if(image) {
    const id=url.startsWith('cid:') ? url.slice(4) : '';
    const src=options.images&&Object.hasOwn(options.images,id)?options.images[id]:undefined;
    if(src && (src.startsWith('blob:') || src==='cid:'+id+'@sistema-aj')){
     result+='<img data-email-image="'+escapeRich(id)+'" src="'+escapeRich(src)+'" alt="'+escapeRich(label)+'" contenteditable="false" style="display:block;max-width:100%;height:auto;max-height:480px;margin:12px 0">';
    }else result+=escapeRich(m[0]);
   } else if(label){
    const link=safeEmailLink(url),button=options.buttons&&label.startsWith('!');
    const attributes=button?' data-email-button="true" style="display:inline-block;background:#244b3c;color:#ffffff;padding:10px 17px;border-radius:7px;font-weight:600;text-decoration:none"':'';
    result+=link?'<a href="'+escapeRich(link)+'" target="_blank" rel="noopener noreferrer"'+attributes+'>'+escapeRich(button?label.slice(1):label)+'</a>':escapeRich(m[0]);
   }else result+=escapeRich(m[0]);
   at=m.index!+m[0].length;
  }
  return result+escapeRich(s.slice(at));
 }
 let result='',list=false;
 for(const line of source.split('\n')){
  if(line.startsWith('- ')){
   if(!list){result+='<ul>';list=true;}
   result+='<li>'+inline(line.slice(2))+'</li>';
  }else{
   if(list){result+='</ul>';list=false;}
   result+=inline(line)+'<br>';
  }
 }
 return result+(list?'</ul>':'');
}

export function plainRichText(source:string,buttons=false){
 return source.replace(inlinePattern,'[Imagen: $1]')
  .replace(/\*\*([^*\n]+)\*\*/g,'$1').replace(/_([^_\n]+)_/g,'$1')
  .replace(/\[([^\]\n]+)\]\((https:\/\/[^)\s]+)\)/g,(_token,label:string,url:string)=>(buttons?label.replace(/^!/,''):label)+' ('+url+')');
}
