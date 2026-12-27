import {test} from 'node:test';import assert from 'node:assert/strict';import {folderFromUrl,driveLink} from '../src/modules/drive/rules';import {driveGoogle} from '../src/modules/drive/google';
test('Drive search runs at the provider across pages while retaining the parent restriction and escaping query text',async()=>{
 const api=driveGoogle('fixture',{folderId:'root-123',resourceKey:null},async(input)=>{
  const u=new URL(String(input));if(u.pathname.endsWith('/root-123'))return Response.json({id:'root-123',name:'Root',mimeType:'application/vnd.google-apps.folder'});
  const q=u.searchParams.get('q')!;assert.ok(q.startsWith("'root-123' in parents and trashed = false"));
  assert.ok(q.includes("fullText contains 'Carlos'"));assert.ok(q.includes("name contains 'O\\'Neil'"));assert.equal(u.searchParams.get('pageToken'),'next-page');
  return Response.json({files:[{id:'receipt-123',name:"Carlos O'Neil",mimeType:'application/pdf',parents:['root-123']},{id:'foreign-123',name:"Carlos O'Neil",mimeType:'application/pdf',parents:['outside-123']}]});
 });
 assert.deepEqual((await api.list(undefined,'next-page',"Carlos O'Neil")).files.map(f=>f.id),['receipt-123']);
});
test('Drive URLs restrict host, folders, keys and generated destinations',()=>{
 assert.deepEqual(folderFromUrl('https://drive.google.com/drive/folders/fixture-root?resourcekey=fixture-key'),{folderId:'fixture-root',resourceKey:'fixture-key'});
 for(const u of ['https://evil.invalid/drive/folders/fixture-root','http://drive.google.com/drive/folders/fixture-root','https://user:pass@drive.google.com/drive/folders/fixture-root','https://drive.google.com/file/d/fixture-root/view'])assert.throws(()=>folderFromUrl(u));
 assert.equal(new URL(driveLink('fixture-file','fixture-key')).host,'drive.google.com');
});
test('Drive only reads metadata, checks ancestors and rejects shortcuts, trash and foreign trees',async()=>{
 const records:Record<string,unknown>={'root-123':{id:'root-123',name:'Root',mimeType:'application/vnd.google-apps.folder'},'inside-123':{id:'inside-123',name:'Carátula',mimeType:'application/pdf',parents:['root-123']},'outside-123':{id:'outside-123',name:'Other',mimeType:'application/pdf',parents:['foreign-123']},'foreign-123':{id:'foreign-123',name:'Other root',mimeType:'application/vnd.google-apps.folder'},'shortcut-123':{id:'shortcut-123',name:'Shortcut',mimeType:'application/vnd.google-apps.shortcut',parents:['root-123']},'trash-123':{id:'trash-123',name:'Trash',mimeType:'application/pdf',parents:['root-123'],trashed:true}};
 const fetcher:typeof fetch=async(input,init)=>{const u=new URL(String(input));assert.equal(u.origin,'https://www.googleapis.com');assert.equal(init?.method,undefined);assert.equal(u.searchParams.has('alt'),false);assert.equal(new Headers(init?.headers).get('X-Goog-Drive-Resource-Keys'),'root-123/root-key');const id=u.pathname.split('/').at(-1)!;return Response.json(records[id]);};
 const api=driveGoogle('fixture-token',{folderId:'root-123',resourceKey:'root-key'},fetcher);
 assert.equal((await api.withinRoot('inside-123')).id,'inside-123');
 for(const id of ['outside-123','shortcut-123','trash-123'])await assert.rejects(api.withinRoot(id),{code:'DRIVE_OUTSIDE_FOLDER'});
});

test('Drive thumbnails validate trusted image origin before sending credentials',async()=>{
 for(const target of ['https://lh3.googleusercontent.com/thumbnail','https://evil.invalid/steal','https://googleusercontent.com.evil.invalid/steal']){
  const calls:string[]=[];
  const fetcher:typeof fetch=async(input,init)=>{const u=new URL(String(input));calls.push(u.hostname);if(u.hostname==='www.googleapis.com'){const id=u.pathname.split('/').at(-1);return Response.json(id==='root-123'?{id,name:'Root',mimeType:'application/vnd.google-apps.folder'}:{id,name:'Proof',mimeType:'image/png',parents:['root-123'],thumbnailLink:target});}assert.equal(init?.redirect,'error');return new Response(new Uint8Array([1,2]),{headers:{'Content-Type':'image/png'}});};
  const api=driveGoogle('fixture-token',{folderId:'root-123',resourceKey:null},fetcher);
  if(target.includes('lh3.googleusercontent.com'))assert.equal((await api.thumbnail('proof-123')).type,'image/png');else{await assert.rejects(api.thumbnail('proof-123'),{code:'DRIVE_UNAVAILABLE'});assert.deepEqual(calls,['www.googleapis.com','www.googleapis.com']);}
 }
});


test('Drive home summary queries recent files only in the verified connected folder',async()=>{
  const folderId = 'root-123';
  const api = driveGoogle('fixture',{folderId,resourceKey:null},async(input)=>{
    const url = new URL(String(input));
    if (url.pathname.endsWith('/'+folderId)) return Response.json({id:folderId,name:'Equipo',mimeType:'application/vnd.google-apps.folder'});
    assert.equal(url.searchParams.get('orderBy'),'createdTime desc');
    assert.equal(url.searchParams.get('pageSize'),'3');
    assert.match(url.searchParams.get('q')!,/^'root-123' in parents and trashed = false/);
    return Response.json({files:[
      {id:'mine-123',name:'Póliza',mimeType:'application/pdf',parents:[folderId],createdTime:'2026-12-27T13:00:00Z'},
      {id:'other-123',name:'Otro',mimeType:'application/pdf',parents:['elsewhere-123']},
    ]});
  });
  assert.deepEqual((await api.recentFiles()).map(file=>file.id),['mine-123']);
});
