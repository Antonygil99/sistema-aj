import '../scripts/server-test-loader.mjs';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { hdiGmmPortal, portalAddress, quotePortalAccount } from '../src/agents/quote-portals';
import { profileFor, quoteIntake } from '../src/agents/crew';
import type { PrismaClient } from '../src/generated/prisma/client';

test('quote portal links accept HTTPS provider pages and forbid credentials inside links',()=>{
  assert.equal(portalAddress.parse(hdiGmmPortal),hdiGmmPortal);
  for(const input of ['https://user:secret@hdi.com.mx','http://hdi.com.mx','javascript:alert(1)',
    'https://localhost:8080','https://127.0.0.1','https://portal.local']){
    assert.equal(portalAddress.safeParse(input).success,false);
  }
  const base={action:'quotePortal',agent:quoteIntake,label:'HDI · GMM',insurerId:'hdi',portalUrl:hdiGmmPortal,portalLine:'MEDICAL'};
  assert.equal(quotePortalAccount.safeParse({...base,mode:'public',login:'demo',password:'demo'}).success,false);
  assert.equal(quotePortalAccount.safeParse({...base,mode:'credentials',login:'demo'}).success,false);
});

test('Cleo stores scoped portal credentials and never includes them in agent state',async t=>{
  const state=globalThis as typeof globalThis&{ajDb?:PrismaClient};
  const oldDb=state.ajDb, oldKey=process.env.AJ_CREW_VAULT_KEY, oldUrl=process.env.DATABASE_URL;
  t.after(()=>{
    state.ajDb=oldDb;
    if(oldKey===undefined)delete process.env.AJ_CREW_VAULT_KEY;else process.env.AJ_CREW_VAULT_KEY=oldKey;
    if(oldUrl===undefined)delete process.env.DATABASE_URL;else process.env.DATABASE_URL=oldUrl;
  });
  process.env.DATABASE_URL='postgresql://example.invalid/test';
  process.env.AJ_CREW_VAULT_KEY=randomBytes(32).toString('hex');
  type Account={id:string;userId:string;agent:string;label:string;insurerId:string;portalUrl:string;portalLine:'MEDICAL';sealed:string|null};
  const accounts:Account[]=[];
  const mock={
    insurer:{findUnique:async()=>({id:'hdi'}),findMany:async()=>[{id:'hdi',name:'HDI'}]},
    crewProfile:{findUnique:async()=>({settings:{...profileFor(quoteIntake),added:true}}),findMany:async()=>[]},
    crewAccount:{
      findFirst:async({where}:{where:Partial<Account>})=>accounts.find(account=>account.userId===where.userId&&account.id===where.id),
      findMany:async({where}:{where:{userId:string}})=>accounts.filter(account=>account.userId===where.userId)
        .map(({userId:_,...account})=>{void _;return account;}),
      create:async({data}:{data:Account})=>{accounts.push(data);return data;},
    },
    crewBudget:{findUnique:async()=>null},gmailConnection:{findUnique:async()=>null},
  };
  state.ajDb=mock as unknown as PrismaClient;
  const {configureCrew,crewState,configSchema}=await import('../src/agents/crew-server');
  const input={action:'quotePortal',agent:quoteIntake,label:'HDI · GMM',insurerId:'hdi',portalUrl:hdiGmmPortal,
    portalLine:'MEDICAL',mode:'credentials',login:'test-user',password:'test-password'};
  await configureCrew('ale',configSchema.parse(input));
  const [saved]=accounts;
  assert.ok(saved.sealed?.startsWith('v1.'));
  assert.ok(!saved.sealed?.includes(input.password));
  assert.deepEqual((await crewState('ale')).accounts,[{id:saved.id,agent:quoteIntake,label:input.label,insurerId:'hdi',
    portalUrl:hdiGmmPortal,portalLine:'MEDICAL',hasCredentials:true}]);
  assert.equal((await crewState('joel')).accounts.length,0);
  await assert.rejects(configureCrew('joel',configSchema.parse({...input,id:saved.id})),{code:'CREW_INVALID'});
  await assert.rejects(configureCrew('ale',configSchema.parse({...input,id:saved.id,portalUrl:'https://cotizador.hdi.com.mx',
    login:undefined,password:undefined})),{code:'CREW_PORTAL_CREDENTIALS'});
});
