import fs from 'node:fs';import path from 'node:path';import {fileURLToPath,pathToFileURL} from 'node:url';import assert from 'node:assert/strict';import ts from 'typescript';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');const runtime=path.join(root,'work/photo-tests');fs.mkdirSync(runtime,{recursive:true});
const compile=(file,output,replace=s=>s)=>fs.writeFileSync(path.join(runtime,output),ts.transpileModule(replace(fs.readFileSync(path.join(root,file),'utf8')),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText);
compile('db/schema.ts','schema.mjs');compile('lib/public-guard.ts','guard.mjs');compile('lib/report-photo.ts','photo.mjs');compile('lib/owner-cookie.ts','owner-cookie.mjs');compile('lib/pow.ts','pow.mjs');compile('lib/proxy.ts','proxy.mjs');compile('lib/entities.ts','entities.mjs');compile('lib/classify.ts','classify.mjs',s=>s.replace('"./entities"','"./entities.mjs"'));
compile('lib/forward-screen.ts','forward-screen.mjs');compile('lib/deliver-report.ts','deliver-report.mjs',s=>s.replace('"./entities"','"./entities.mjs"').replace('"./forward-screen"','"./forward-screen.mjs"'));
const aliases=s=>s.replace('"@/lib/deliver-report"','"./deliver-report.mjs"').replace('"@/db"','"./support.mjs"').replace('"@/db/schema"','"./schema.mjs"').replace('"cloudflare:workers"','"./support.mjs"').replace('"@/app/chatgpt-auth"','"./support.mjs"').replace('"@/lib/public-guard"','"./guard.mjs"').replace('"@/lib/report-photo"','"./photo.mjs"').replace('"@/lib/owner-cookie"','"./owner-cookie.mjs"').replace('"@/lib/pow"','"./pow.mjs"').replace('"@/lib/proxy"','"./proxy.mjs"').replace('"@/lib/classify"','"./classify.mjs"').replace('"@/lib/entities"','"./entities.mjs"');
compile('app/api/reports/route.ts','reports.mjs',aliases);compile('app/api/photos/[id]/route.ts','serve-photo.mjs',aliases);compile('app/api/forwarding/route.ts','forwarding.mjs',aliases);
fs.writeFileSync(path.join(runtime,'support.mjs'),`import {DatabaseSync} from 'node:sqlite';import {drizzle} from 'drizzle-orm/d1';import fs from 'node:fs';
export const sqlite=new DatabaseSync(':memory:');for(const f of fs.readdirSync(new URL('../../drizzle/',import.meta.url)).filter(x=>x.endsWith('.sql')).sort())sqlite.exec(fs.readFileSync(new URL('../../drizzle/'+f,import.meta.url),'utf8'));
class Statement {constructor(sql,args=[]){this.sql=sql;this.args=args}bind(...args){return new Statement(this.sql,args)}async first(){return sqlite.prepare(this.sql).get(...this.args)??null}async raw(){const q=sqlite.prepare(this.sql);q.setReturnArrays(true);return q.all(...this.args)}async all(){return {results:sqlite.prepare(this.sql).all(...this.args),success:true,meta:{}}}async run(){sqlite.prepare(this.sql).run(...this.args);return {success:true,meta:{},results:[]}}}
export const files=new Map();export const bucket={async put(key,bytes){files.set(key,bytes)},async get(key){const bytes=files.get(key);return bytes?{body:bytes}:null},async delete(key){files.delete(key)}};
export const env={PUBLIC_GUARD_SECRET:'test-secret-not-production',POW_BITS:'8',MODERATOR_EMAIL:'moderator@example.test',BUCKET:bucket,DB:{prepare(sql){return new Statement(sql)},async batch(statements){sqlite.exec('BEGIN');try{const result=[];for(const s of statements)result.push(await s.all());sqlite.exec('COMMIT');return result}catch(e){sqlite.exec('ROLLBACK');throw e}}}};export let user=null;export const setUser=x=>{user=x};export async function getChatGPTUser(){return user}export function getDb(){return drizzle(env.DB)}
`);
const {GET,POST}=await import(pathToFileURL(path.join(runtime,'reports.mjs')));const {GET:photoGET}=await import(pathToFileURL(path.join(runtime,'serve-photo.mjs')));const {env,files,sqlite,setUser,bucket}=await import(pathToFileURL(path.join(runtime,'support.mjs')));const {challenge}=await import(pathToFileURL(path.join(runtime,'guard.mjs')));const {solvePow,powPayload}=await import(pathToFileURL(path.join(runtime,'pow.mjs')));const {decodePhoto}=await import(pathToFileURL(path.join(runtime,'photo.mjs')));
const key='a'.repeat(64),other='b'.repeat(64),token=await challenge(env.PUBLIC_GUARD_SECRET,Date.now()-3000);const jpg=fs.readFileSync(path.join(root,'tests/fixtures/objeto.jpg'));const photo='data:image/jpeg;base64,'+jpg.toString('base64');let ip=1,checks=0;
async function sign(values){const data={challenge:await challenge(env.PUBLIC_GUARD_SECRET,Date.now()-3000),author:'Vecino',body:'Prueba del objeto',ownerToken:key,...values};if(data.pow===undefined)data.pow=await solvePow(data.challenge,powPayload(data),8);return data}
function postRaw(data,network=String(ip++),origin='https://example.test',cookie){return POST(new Request('https://example.test/api/reports',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','cf-connecting-ip':network,...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(data)}))}
async function send(values,network,origin,cookie){return postRaw(await sign(values),network,origin,cookie)}
const payload={action:'create',title:'Llaves perdidas',location:'La Paz',category:'Objetos perdidos',photo};
let r=await send(payload);assert.equal(r.status,200);const id=(await r.json()).id;const setCookie=r.headers.get('set-cookie')||'';assert.match(setCookie,/^bolivia_owner=[a-f0-9]{64}; Path=\/; Max-Age=31536000; HttpOnly; SameSite=Lax; Secure$/);const owner=setCookie.split(';')[0];checks++;assert.equal(files.size,1);assert.equal(sqlite.prepare('SELECT category FROM reports WHERE id=?').get(id).category,'Objetos perdidos');checks+=3;
r=await GET(new Request('https://example.test/api/reports'));let data=await r.json();assert.equal(data.reports[0].imageUrl,'/api/photos/'+id);assert.ok(!JSON.stringify(data).includes('lost-found/'));assert.ok(!JSON.stringify(data).includes('guest:'));assert.deepEqual(data.flags,[]);checks+=4;
r=await photoGET(new Request('https://example.test/api/photos/'+id),{params:Promise.resolve({id})});assert.equal(r.status,200);assert.equal(r.headers.get('Content-Type'),'image/jpeg');assert.equal(r.headers.get('Cache-Control'),'no-store');assert.deepEqual(Buffer.from(await r.arrayBuffer()),jpg);checks+=4;
r=await send({action:'status',id,status:'Resuelto',ownerToken:other});assert.equal(r.status,403);r=await send({action:'hide',id,kind:'report',ownerToken:other});assert.equal(r.status,403);r=await send({action:'comment',id,ownerToken:other});assert.equal(r.status,200);r=await send({action:'status',id,status:'Resuelto'});assert.equal(r.status,403);r=await send({action:'status',id,status:'Resuelto'},undefined,undefined,owner);assert.equal(r.status,200);assert.equal(r.headers.get('set-cookie'),null);checks+=6;
{const mine=await (await GET(new Request('https://example.test/api/reports',{headers:{Cookie:owner}}))).json();assert.equal(mine.reports.find(x=>x.id===id).mine,true);const anon=await (await GET(new Request('https://example.test/api/reports'))).json();assert.equal(anon.reports.find(x=>x.id===id).mine,false);checks+=2;}
{const {guestOwner}=await import(pathToFileURL(path.join(runtime,'guard.mjs')));const legacy=crypto.randomUUID();sqlite.prepare("INSERT INTO reports(id,title,body,location,category,author,status,owner_id,hidden,created) VALUES (?,?,?,?,?,?,?,?,0,?)").run(legacy,'Antiguo','x','La Paz','Otros','Vecino','Pendiente',await guestOwner(key),Date.now());r=await send({action:'status',id:legacy,status:'Resuelto',ownerToken:key});assert.equal(r.status,200);checks++;}
{const good=await sign({action:'comment',id});r=await postRaw({...good,pow:'0'});assert.equal(r.status,400);r=await postRaw({...good,body:'Otro texto distinto'});assert.equal(r.status,400);const {pow:_,...noPow}=good;r=await postRaw(noPow);assert.equal(r.status,400);r=await postRaw(good);assert.equal(r.status,200);r=await postRaw(good);assert.equal(r.status,409);checks+=5;}
r=await send({...payload,category:'Objetos encontrados',title:'Mochila encontrada'});assert.equal(r.status,200);checks++;
r=await send({...payload,category:'Transporte',title:'Bache con foto'});assert.equal(r.status,200);{const rid=(await r.json()).id;assert.ok(sqlite.prepare('SELECT image_key FROM reports WHERE id=?').get(rid).image_key);}r=await send({...payload,photo:'data:image/svg+xml;base64,PHN2Zz4='});assert.equal(r.status,400);r=await send({...payload,photo:'data:image/jpeg;base64,aGVsbG8='});assert.equal(r.status,400);checks+=3;
assert.throws(()=>decodePhoto('data:image/jpeg;base64,'+'A'.repeat(1400001)));checks++;
r=await POST(new Request('https://example.test/api/reports',{method:'POST',headers:{Origin:'https://example.test'},body:'x'.repeat(1500001)}));assert.equal(r.status,413);checks++;
env.BUCKET=undefined;r=await send(payload);assert.equal(r.status,503);env.BUCKET=bucket;checks++;
const before=files.size;const original=env.DB.prepare;env.DB.prepare=function(sql){if(sql.startsWith('insert into "reports"'))throw Error('DB failure');return original(sql)};r=await send(payload);assert.equal(r.status,500);assert.equal(files.size,before);env.DB.prepare=original;checks+=2;
r=await send({action:'hide',id,kind:'report'},undefined,undefined,owner);assert.equal(r.status,200);r=await photoGET(new Request('https://example.test/api/photos/'+id),{params:Promise.resolve({id})});assert.equal(r.status,404);r=await GET(new Request('https://example.test/api/reports'));data=await r.json();assert.ok(!data.reports.some(x=>x.id===id));checks+=3;
r=await photoGET(new Request('https://example.test/api/photos/no'),{params:Promise.resolve({id:'../lost-found'})});assert.equal(r.status,404);checks++;
r=await send({...payload,website:'bot'});assert.equal(r.status,400);r=await send(payload,'csrf','https://evil.test');assert.equal(r.status,403);checks+=2;
for(let n=0;n<10;n++){r=await send({action:'flag',id:data.reports[0].id,reason:'Prueba'},'same-network');assert.equal(r.status,200)}r=await send({action:'flag',id:data.reports[0].id,reason:'Prueba'},'same-network');assert.equal(r.status,429);checks+=11;
setUser({userId:'moderator-id',email:'moderator@example.test'});r=await GET(new Request('https://example.test/api/reports'));data=await r.json();assert.equal(data.moderator,true);assert.ok(data.flags.length);r=await send({action:'hide',id:data.reports[0].id,kind:'report',ownerToken:''});assert.equal(r.status,200);checks+=3;
{const {clientNetwork}=await import(pathToFileURL(path.join(runtime,'proxy.mjs')));const secret='s'.repeat(40);const req=h=>new Request('https://example.test/',{headers:h});assert.equal(await clientNetwork(req({'cf-connecting-ip':'1.1.1.1','x-avisa-client-ip':'9.9.9.9','x-avisa-proxy-secret':secret}),secret),'9.9.9.9');assert.equal(await clientNetwork(req({'cf-connecting-ip':'1.1.1.1','x-avisa-client-ip':'9.9.9.9','x-avisa-proxy-secret':'wrong'}),secret),'1.1.1.1');assert.equal(await clientNetwork(req({'cf-connecting-ip':'1.1.1.1','x-avisa-client-ip':'9.9.9.9','x-avisa-proxy-secret':secret}),undefined),'1.1.1.1');assert.equal(await clientNetwork(req({'cf-connecting-ip':'1.1.1.1','x-avisa-client-ip':'9.9.9.9','x-avisa-proxy-secret':'short'}),'short'),'1.1.1.1');checks+=4;}
{for(const author of ['','   ',undefined]){r=await send({action:'create',title:'Sin nombre',location:'La Paz',category:'Otros',author});assert.equal(r.status,200);const rid=(await r.json()).id;assert.equal(sqlite.prepare('SELECT author FROM reports WHERE id=?').get(rid).author,'anónimo');}r=await send({action:'create',title:'Nombre largo',location:'La Paz',category:'Otros',author:'x'.repeat(51)});assert.equal(r.status,400);checks+=7;}
{r=await send({action:'create',title:'Sin categoría',location:'La Paz',category:undefined});assert.equal(r.status,200);const rid=(await r.json()).id;assert.equal(sqlite.prepare('SELECT category FROM reports WHERE id=?').get(rid).category,'Otros');r=await send({action:'create',title:'Mochila',location:'La Paz',category:undefined,hint:'He perdido algo'});assert.equal(sqlite.prepare('SELECT category FROM reports WHERE id=?').get((await r.json()).id).category,'Objetos perdidos');r=await send({action:'create',title:'Llaves',location:'La Paz',category:undefined,hint:'He encontrado algo'});assert.equal(sqlite.prepare('SELECT category FROM reports WHERE id=?').get((await r.json()).id).category,'Objetos encontrados');checks+=4;}
{
  // Decisions is mocked at the network boundary: no test makes a paid request.
  const {classifyReport}=await import(pathToFileURL(path.join(runtime,'classify.mjs')));
  const realFetch=globalThis.fetch, quiet=console.error;
  const apiKey='test-openai-key-not-a-real-secret';
  const privateMarker='private-author-do-not-send';
  const report={title:'No hay agua',location:'La Paz',body:'El agua no llega desde ayer.',author:privateMarker,ownerToken:privateMarker,photo:privateMarker};
  let sent, calls=0;
  const logs=[];
  const reply=(status,body)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});
  const answers=(category='Servicios',entity='AAPS',categoryConfidence=.95,entityConfidence=.95)=>({answers:[
    {type:'choice',name:'category',choice:category,confidence:categoryConfidence},
    {type:'choice',name:'entity',choice:entity,confidence:entityConfidence},
  ]});
  const mock=(body=answers(),status=200)=>{
    calls=0;
    globalThis.fetch=async(url,init)=>{
      calls++;
      sent={url:String(url),method:init.method,headers:new Headers(init.headers),body:JSON.parse(init.body),signal:init.signal};
      return reply(status,body);
    };
  };
  console.error=(...args)=>logs.push(args);
  try{
    mock();
    assert.deepEqual(await classifyReport(report,apiKey),{category:'Servicios',location:'La Paz',entity:'AAPS'});
    assert.equal(calls,1);
    assert.equal(sent.url,'https://api.openai.com/v1/decisions');
    assert.equal(sent.method,'POST');
    assert.equal(sent.headers.get('authorization'),'Bearer '+apiKey);
    assert.equal(sent.headers.get('content-type'),'application/json');
    assert.equal(sent.body.model,'gpt-6-luna');
    assert.ok(sent.signal instanceof AbortSignal);
    assert.deepEqual(sent.body.prompt_cache_options,{mode:'explicit'});
    assert.ok(!JSON.stringify(sent.body).includes('prompt_cache_breakpoint'));
    const categoryQuestion=sent.body.questions.find(q=>q.name==='category');
    const entityQuestion=sent.body.questions.find(q=>q.name==='entity');
    assert.equal(categoryQuestion.type,'choice');
    assert.equal(entityQuestion.type,'choice');
    assert.ok(categoryQuestion.choices.some(c=>c.value==='Objetos perdidos'));
    assert.ok(entityQuestion.choices.some(c=>c.value==='AAPS'));
    assert.ok(entityQuestion.choices.some(c=>c.value==='NINGUNA'));
    assert.ok(JSON.stringify(sent.body).includes('La Paz'));
    assert.ok(!JSON.stringify(sent.body).includes(privateMarker));
    assert.ok(!JSON.stringify(sent.body).includes(apiKey));
    checks+=18;

    const reordered=answers();
    reordered.answers.reverse();
    mock(reordered);
    assert.deepEqual(await classifyReport(report,apiKey),{category:'Servicios',location:'La Paz',entity:'AAPS'});
    checks++;

    mock(answers('Objetos perdidos','ENDE'));
    assert.deepEqual(await classifyReport({title:'Billetera perdida',location:'Plaza Murillo',body:'Billetera negra',hint:'He perdido algo'},apiKey),{category:'Objetos perdidos',location:'Plaza Murillo',entity:'POLICIA'});
    mock(answers('Calles y espacios','NINGUNA'));
    assert.deepEqual(await classifyReport({title:'Bache',location:'',body:'Hay un bache en la Av. 6 de Agosto'},apiKey),{category:'Calles y espacios',location:'',entity:null});
    mock(answers('Transporte','AAPS'));
    assert.deepEqual(await classifyReport({...report,category:'Servicios'},apiKey),{category:'Servicios',location:'La Paz',entity:null});
    checks+=3;

    // A regional recipient requires a matching explicit location, not merely a
    // mention in the untrusted description. Accents and case are normalized.
    for(const [location,body,entity] of [
      ['', 'Problema con la CNS de Santa Cruz', null],
      ['La Paz', 'Problema con la CNS de Santa Cruz', null],
      ['Santa Crúz', 'Problema con la CNS', 'CNS-SC'],
    ]){
      mock(answers('Servicios','CNS-SC'));
      assert.deepEqual(await classifyReport({title:'Problema de atención',location,body},apiKey),{category:'Servicios',location,entity});
      checks++;
    }
    mock(answers('Transporte','MT'));
    assert.deepEqual(await classifyReport({title:'Teleférico detenido',location:'El Alto',body:'La cabina no funciona.'},apiKey),{category:'Transporte',location:'El Alto',entity:'MT'});
    checks++;

    for(const body of [
      answers('Inventada','AAPS'),
      answers('Servicios','INVENTADA'),
      {answers:[]},
      {answers:[{type:'refusal',name:'category'},answers().answers[1]]},
      {answers:[answers().answers[0],{type:'refusal',name:'entity'}]},
      {answers:[answers().answers[0],answers().answers[0],answers().answers[1]]},
    ]){
      mock(body);
      assert.equal(await classifyReport(report,apiKey),null);
      checks++;
    }
    mock(answers('Servicios','AAPS',.4,.95));
    assert.equal(await classifyReport(report,apiKey),null);
    mock(answers('Servicios','AAPS',.95,.4));
    assert.deepEqual(await classifyReport(report,apiKey),{category:'Servicios',location:'La Paz',entity:null});
    checks+=2;

    for(const status of [401,429,500]){
      mock({error:{message:apiKey+' '+privateMarker}},status);
      assert.equal(await classifyReport(report,apiKey),null);
      assert.equal(calls,1); // No retries while the author is waiting.
      checks+=2;
    }
    globalThis.fetch=async()=>new Response('{not json',{status:200});
    assert.equal(await classifyReport(report,apiKey),null);
    globalThis.fetch=async()=>{throw new DOMException('Aborted','AbortError')};
    assert.equal(await classifyReport(report,apiKey),null);
    globalThis.fetch=async()=>{throw Error(apiKey+' '+privateMarker)};
    assert.equal(await classifyReport(report,apiKey),null);
    assert.ok(!JSON.stringify(logs).includes(apiKey));
    assert.ok(!JSON.stringify(logs).includes(privateMarker));
    calls=0;
    globalThis.fetch=async()=>{calls++;throw Error('must not fetch without a key')};
    assert.equal(await classifyReport(report,undefined),null);
    assert.equal(await classifyReport(report,''),null);
    assert.equal(await classifyReport(report,'   \n'),null);
    assert.equal(calls,0);
    checks+=9;

    // An enabled classifier must still suggest an entity when category and place
    // were entered manually; the old short circuit prevented that request.
    const previousKey=env.OPENAI_API_KEY, previousFlag=env.AI_CLASSIFICATION_ENABLED, previousLegacyKey=env.ANTHROPIC_API_KEY;
    try{
      env.OPENAI_API_KEY=apiKey;
      env.AI_CLASSIFICATION_ENABLED='false';
      calls=0;
      globalThis.fetch=async()=>{calls++;throw Error('classification is disabled')};
      r=await send({action:'create',title:'Agua sin IA',location:'La Paz',category:'Servicios'});
      assert.equal(r.status,200);
      const disabledId=(await r.json()).id;
      assert.equal(calls,0);
      assert.equal(sqlite.prepare('SELECT entity FROM reports WHERE id=?').get(disabledId).entity,null);
      checks+=3;
      env.AI_CLASSIFICATION_ENABLED='true';
      delete env.OPENAI_API_KEY;
      env.ANTHROPIC_API_KEY='test-legacy-key-never-used';
      calls=0;
      globalThis.fetch=async()=>{calls++;throw Error('the legacy Claude key must be inert')};
      r=await send({action:'create',title:'Agua con clave antigua',location:'La Paz',category:'Servicios'});
      assert.equal(r.status,200);
      const legacyKeyId=(await r.json()).id;
      assert.equal(calls,0);
      assert.equal(sqlite.prepare('SELECT entity FROM reports WHERE id=?').get(legacyKeyId).entity,null);
      checks+=3;
      env.OPENAI_API_KEY=apiKey;
      mock();
      r=await send({action:'create',title:'Agua con Decisions',location:'La Paz',category:'Servicios'});
      assert.equal(r.status,200);
      const classifiedId=(await r.json()).id;
      assert.equal(calls,1);
      const classified=sqlite.prepare('SELECT category,location,entity,forward_status FROM reports WHERE id=?').get(classifiedId);
      assert.deepEqual({...classified},{category:'Servicios',location:'La Paz',entity:'AAPS',forward_status:'sin_solicitar'});
      assert.ok(!JSON.stringify(sent.body).includes('Vecino'));
      checks+=4;
    }finally{
      if(previousKey===undefined)delete env.OPENAI_API_KEY;else env.OPENAI_API_KEY=previousKey;
      if(previousFlag===undefined)delete env.AI_CLASSIFICATION_ENABLED;else env.AI_CLASSIFICATION_ENABLED=previousFlag;
      if(previousLegacyKey===undefined)delete env.ANTHROPIC_API_KEY;else env.ANTHROPIC_API_KEY=previousLegacyKey;
    }
  }finally{
    globalThis.fetch=realFetch;
    console.error=quiet;
  }
}
{const row=async v=>{r=await send({action:'create',location:'La Paz',category:'Otros',...v});const j=await r.json();return [r.status,j.id?sqlite.prepare('SELECT title,body FROM reports WHERE id=?').get(j.id):j]};
let [st,rw]=await row({title:'Solo resumen',body:''});assert.equal(st,200);assert.equal(rw.title,'Solo resumen');assert.equal(rw.body,'');
[st,rw]=await row({title:'',body:'Solo descripción corta'});assert.equal(st,200);assert.equal(rw.title,'Solo descripción corta');
[st,rw]=await row({title:'',body:'Una descripción bastante larga que sigue y sigue para comprobar que el resumen se corta bien en una palabra\nsegunda línea'});assert.equal(st,200);assert.ok(rw.title.endsWith('…'));assert.ok(rw.title.length<=81);assert.ok(!rw.title.includes('segunda'));
[st,rw]=await row({title:'',body:''});assert.equal(st,400);[st,rw]=await row({title:'  ',body:'  '});assert.equal(st,400);
[st,rw]=await row({title:'x'.repeat(121),body:'ok'});assert.equal(st,400);
r=await send({action:'comment',id:sqlite.prepare('SELECT id FROM reports LIMIT 1').get().id,body:''});assert.equal(r.status,400);checks+=12;}
{r=await send({action:'create',title:'Sin lugar',location:'',category:'Otros'});assert.equal(r.status,200);assert.equal(sqlite.prepare('SELECT location FROM reports WHERE id=?').get((await r.json()).id).location,'');r=await send({action:'create',title:'Lugar largo',location:'x'.repeat(101),category:'Otros'});assert.equal(r.status,400);checks+=3;}

{
  // Todos los proveedores están simulados. Solo se usa SQLite en memoria.
  const {GET:oldGET,POST:oldPOST}=await import(pathToFileURL(path.join(runtime,'forwarding.mjs')));
  assert.equal((await oldGET()).status,410);assert.equal((await oldPOST()).status,410);checks+=2;
  const {deliverReport,forwardingAvailable}=await import(pathToFileURL(path.join(runtime,'deliver-report.mjs')));
  const realFetch=globalThis.fetch, savedEnv={...env};
  const eq=(actual,expected)=>{assert.equal(actual,expected);checks++};
  const cfg={FORWARDING_ENABLED:'true',RESEND_API_KEY:'test-resend-not-real',EMAIL_FROM:'mfc333@bolivia-avisa.com',EMAIL_REPLY_TO:'owner@example.test',FORWARD_CONTACTS_JSON:JSON.stringify({ABC:'roads@example.test'}),OPENAI_API_KEY:'test-openai-not-real',AI_CLASSIFICATION_ENABLED:'true'};
  let mails=[],screens=0,mode='ok';
  const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});
  const values={action:'create',title:'Bache profundo en carretera nacional',body:'La calzada tiene un bache profundo que dificulta el paso en el kilómetro indicado.',location:'Ruta nacional 2, km 15, La Paz',category:'Transporte',photo:undefined,forwardConsent:'yes'};
  const row=rid=>sqlite.prepare('SELECT * FROM reports WHERE id=?').get(rid);
  const reset=()=>{mails=[];screens=0;mode='ok'};
  try{
    Object.assign(env,cfg);sqlite.exec('DELETE FROM write_limits');
    globalThis.fetch=async(url,init)=>{
      const body=JSON.parse(init.body);
      if(String(url)==='https://api.openai.com/v1/decisions'){
        if(body.questions[0].name==='forwardable'){
          screens++;
          if(mode==='screen-error')throw Error('provider private text must not be logged');
          if(mode==='screen-refusal')return json({answers:[{type:'refusal',name:'forwardable'}]});
          return json({answers:[{type:'predicate',name:'forwardable',probability:mode==='spam'?.1:.99}]});
        }
        return json({answers:[{type:'choice',name:'category',choice:'Transporte',confidence:.99},{type:'choice',name:'entity',choice:mode==='no-entity'?'NINGUNA':'ABC',confidence:.99}]});
      }
      if(String(url)==='https://api.resend.com/emails'){
        mails.push({body,headers:new Headers(init.headers)});
        if(mode==='timeout')throw new DOMException('Aborted','AbortError');
        if(mode==='rejected')return json({error:'not allowed'},403);
        return json({id:'mail-'+mails.length});
      }
      throw Error('Unexpected network request');
    };
    eq(forwardingAvailable(env),true);
    eq(forwardingAvailable({...env,EMAIL_FROM:'x@unowned.example'}),false);
    eq(forwardingAvailable({...env,EMAIL_FROM:'x\r\nBcc: other@bolivia-avisa.com'}),false);
    eq(forwardingAvailable({...env,FORWARD_CONTACTS_JSON:'not json'}),false);
    eq(forwardingAvailable({...env,FORWARD_CONTACTS_JSON:JSON.stringify({UNKNOWN:'x@example.test'})}),false);
    let res=await send({...values,forwardConsent:undefined});eq(res.status,200);let rid=(await res.json()).id;
    eq(row(rid).forward_status,'sin_solicitar');eq(mails.length,0);eq(screens,0);
    eq(sqlite.prepare('SELECT COUNT(*) AS n FROM forward_deliveries').get().n,0);
    res=await send(values);eq(res.status,200);rid=(await res.json()).id;
    eq(row(rid).forward_status,'enviado');eq(mails.length,1);eq(screens,1);
    eq(mails[0].body.to[0],'roads@example.test');eq(mails[0].body.from,'Bolivia Avisa <mfc333@bolivia-avisa.com>');
    eq(mails[0].body.reply_to,'owner@example.test');eq(mails[0].headers.get('idempotency-key'),'bolivia-avisa/'+rid);
    eq(mails[0].body.text.includes('Publicado por:'),false);eq(mails[0].body.attachments,undefined);
    eq(mails[0].body.text.includes('https://bolivia-avisa.com/?aviso='+rid),true);
    const delivery=sqlite.prepare('SELECT * FROM forward_deliveries WHERE report_id=?').get(rid);
    eq(delivery.provider_id,'mail-1');eq(delivery.consented_at>0,true);
    res=await send({...values,author:'Otro alias'});eq(res.status,200);rid=(await res.json()).id;
    eq(row(rid).forward_status,'duplicado');eq(mails.length,1);
    reset();mode='spam';res=await send({...values,title:'Promoción repetitiva'});rid=(await res.json()).id;
    eq(row(rid).forward_status,'revision');eq(mails.length,0);
    for(const which of ['screen-error','screen-refusal']){reset();mode=which;res=await send({...values,title:'Filtro sin resultado '+which});rid=(await res.json()).id;eq(row(rid).forward_status,'revision');eq(mails.length,0);}
    reset();mode='no-entity';res=await send({...values,title:'Caso sin destinatario'});rid=(await res.json()).id;
    eq(row(rid).forward_status,'sin_contacto');eq(mails.length,0);eq(screens,0);
    reset();env.FORWARDING_ENABLED='false';res=await send({...values,title:'Configuración todavía apagada'});rid=(await res.json()).id;
    eq(row(rid).forward_status,'sin_configurar');eq(mails.length,0);eq(screens,0);env.FORWARDING_ENABLED='true';
    reset();mode='rejected';res=await send({...values,title:'Proveedor rechaza el mensaje'});rid=(await res.json()).id;
    eq(row(rid).forward_status,'fallido');eq(row(rid).forward_error,'proveedor_403');eq(mails.length,1);
    reset();mode='timeout';res=await send({...values,title:'Resultado incierto del proveedor'});rid=(await res.json()).id;
    eq(row(rid).forward_status,'por_confirmar');eq(mails.length,1);
    reset();
    const originalRow={id:crypto.randomUUID(),title:'Reserva atómica de prueba',body:values.body,location:values.location,entity:'ABC',hidden:0,status:'Pendiente',forwardStatus:'sin_solicitar'};
    sqlite.prepare('INSERT INTO reports(id,title,body,location,category,author,status,created,entity,forward_status) VALUES (?,?,?,?,?,?,?,?,?,?)').run(originalRow.id,originalRow.title,originalRow.body,originalRow.location,'Transporte','anónimo','Pendiente',Date.now(),'ABC','sin_solicitar');
    await deliverReport(env.DB,originalRow,env,'https://bolivia-avisa.com');eq(mails.length,0);eq(screens,0);
    sqlite.prepare("INSERT INTO forward_deliveries(report_id,consented_at,state) VALUES (?,?,'solicitado')").run(originalRow.id,Date.now());
    await Promise.all([deliverReport(env.DB,originalRow,env,'https://bolivia-avisa.com'),deliverReport(env.DB,originalRow,env,'https://bolivia-avisa.com')]);eq(mails.length,1);eq(row(originalRow.id).forward_status,'enviado');
    await deliverReport(env.DB,originalRow,env,'https://bolivia-avisa.com');eq(mails.length,1);
    reset();const day=new Date().toISOString().slice(0,10);
    sqlite.prepare("UPDATE write_limits SET count=90 WHERE user_id=?").run('email:'+day);
    res=await send({...values,title:'Tope diario alcanzado'});rid=(await res.json()).id;
    eq(row(rid).forward_status,'limite_envio');eq(mails.length,0);
    const forged=await sign({...values,title:'Autorización no firmada',forwardConsent:undefined});
    eq((await postRaw({...forged,forwardConsent:'yes'})).status,400);
    eq((await GET(new Request('https://example.test/api/reports')).then(x=>x.json())).emailForwardingAvailable,true);
  }finally{
    globalThis.fetch=realFetch;
    for(const k of Object.keys(env))if(!(k in savedEnv))delete env[k];
    Object.assign(env,savedEnv);
  }
}

console.log('PASS: '+checks+' checks for photos, lost/found posts, size/type validation, cleanup, visibility, owner cookie, proof of work, single-use challenges, proxy IP, anonymous authors, OpenAI Decisions classification and entity routing, automatic email delivery, author consent, spam screening, duplicate prevention, provider failures and retired SMTP API, optional summary/description/place, moderation and spam limits.');
