import {ENTITY_IDS,entityById} from "./entities";
import {screenForwarding} from "./forward-screen";

export type MailEnvironment={FORWARDING_ENABLED?:string;RESEND_API_KEY?:string;EMAIL_FROM?:string;EMAIL_REPLY_TO?:string;FORWARD_CONTACTS_JSON?:string;OPENAI_API_KEY?:string};
type DeliveryReport={id:string;title:string;body:string;location:string;entity:string|null;hidden:number;status:string;forwardStatus:string};
const email=(value:string)=>/^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(value)&&value.length<=254;
function contacts(env:MailEnvironment):Record<string,string>{
  try{const parsed=JSON.parse(env.FORWARD_CONTACTS_JSON||"{}");if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))return{};
    return Object.fromEntries(Object.entries(parsed).filter(([id,value])=>(ENTITY_IDS as readonly string[]).includes(id)&&typeof value==="string"&&email(value))) as Record<string,string>;
  }catch{return{}};
}
export function forwardingAvailable(env:MailEnvironment):boolean{
  return env.FORWARDING_ENABLED==="true"&&!!env.RESEND_API_KEY?.trim()&&!!env.OPENAI_API_KEY?.trim()
    &&!!env.EMAIL_FROM&&email(env.EMAIL_FROM)&&env.EMAIL_FROM.toLowerCase().endsWith("@bolivia-avisa.com")
    &&!!env.EMAIL_REPLY_TO&&email(env.EMAIL_REPLY_TO)&&Object.keys(contacts(env)).length>0;
}
export function composeForwardedReport(r:DeliveryReport,origin:string){
  const entity=entityById(r.entity);
  return {
    subject:`Aviso ciudadano ${r.id.slice(0,8)}: ${r.title.replace(/[\r\n]/g," ").slice(0,120)}`,
    text:[`A la atención de ${entity?.nombre??"la entidad"}:`,"",
      "Una persona ha autorizado a Bolivia Avisa, una plataforma comunitaria, a trasladar este aviso. El contenido es una aportación ciudadana y no ha sido verificado por la plataforma.","",
      `Resumen: ${r.title}`,`Descripción: ${r.body||"No indicada"}`,`Lugar: ${r.location}`,"",
      `Aviso y seguimiento: ${origin}/?aviso=${encodeURIComponent(r.id)}`,"",
      "Este traslado informativo no sustituye los canales ni los requisitos de una reclamación formal. Si no es de su competencia, agradecemos que lo indiquen en su respuesta.","",
      "Bolivia Avisa"].join("\n"),
  };
}
const normalize=(value:string)=>value.normalize("NFKC").toLowerCase().replace(/\s+/g," ").trim();
async function digest(value:string){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value)))).map(x=>x.toString(16).padStart(2,"0")).join("");}

/** Solo se llama para un aviso recién creado cuyo autor marcó la autorización. */
export async function deliverReport(db:D1Database,r:DeliveryReport,env:MailEnvironment,origin:string):Promise<string>{
  // La autorización persistida y una reserva atómica impiden reenvíos y avisos antiguos.
  const consent=await db.prepare("UPDATE forward_deliveries SET state='comprobando' WHERE report_id=? AND state='solicitado' AND consented_at>0 RETURNING report_id").bind(r.id).first();
  if(!consent)return r.forwardStatus;
  const finish=async(state:string,code:string|null=null,providerId:string|null=null)=>{
    await db.batch([
      db.prepare("UPDATE forward_deliveries SET state=?,error_code=?,provider_id=? WHERE report_id=?").bind(state,code,providerId,r.id),
      db.prepare("UPDATE reports SET forward_status=?,forward_error=?,forwarded_at=? WHERE id=?").bind(state,code,state==="enviado"?Date.now():null,r.id),
    ]);return state;
  };
  if(r.hidden||r.status==="Resuelto")return finish("cancelado");
  if(!forwardingAvailable(env))return finish("sin_configurar");
  const recipient=r.entity?contacts(env)[r.entity]:undefined;
  if(!recipient)return finish("sin_contacto");
  if(!r.location.trim()||!r.body.trim())return finish("revision","datos_insuficientes");
  if(!await screenForwarding(r,env.OPENAI_API_KEY!))return finish("revision","filtro_no_superado");
  const key=await digest(JSON.stringify([new Date().toISOString().slice(0,10),recipient,normalize(r.title),normalize(r.body),normalize(r.location)]));
  try{
    await db.prepare("UPDATE forward_deliveries SET dedupe_key=?,recipient=?,state='enviando' WHERE report_id=?").bind(key,recipient,r.id).run();
  }catch{
    const duplicate=await db.prepare("SELECT report_id FROM forward_deliveries WHERE dedupe_key=? AND report_id<>?").bind(key,r.id).first();
    return finish(duplicate?"duplicado":"fallido",duplicate?"contenido_repetido":"reserva_fallida");
  }
  // No enviar un aviso que haya sido retirado o resuelto mientras se filtraba.
  const current=await db.prepare("SELECT hidden,status FROM reports WHERE id=?").bind(r.id).first<{hidden:number;status:string}>();
  if(!current||current.hidden||current.status==="Resuelto")return finish("cancelado");
  const day=new Date().toISOString().slice(0,10);
  const budget=await db.prepare("INSERT INTO write_limits(user_id,window,count) VALUES (?,?,1) ON CONFLICT(user_id) DO UPDATE SET count=count+1 WHERE count<90 RETURNING count").bind("email:"+day,Date.parse(day+"T00:00:00Z")).first();
  if(!budget)return finish("limite_envio","limite_diario");
  try{
    const message=composeForwardedReport(r,origin);
    const response=await fetch("https://api.resend.com/emails",{method:"POST",signal:AbortSignal.timeout(8_000),
      headers:{Authorization:`Bearer ${env.RESEND_API_KEY}`,"Content-Type":"application/json","Idempotency-Key":`bolivia-avisa/${r.id}`},
      body:JSON.stringify({from:`Bolivia Avisa <${env.EMAIL_FROM}>`,to:[recipient],reply_to:env.EMAIL_REPLY_TO,...message}),
    });
    if(!response.ok)return finish("fallido",`proveedor_${response.status}`);
    const result=await response.json() as {id?:unknown};
    if(typeof result.id!=="string"||!result.id)return finish("por_confirmar","respuesta_incompleta");
    return finish("enviado",null,result.id);
  }catch{
    // Un timeout puede ocurrir después de aceptar el correo: no repetir a ciegas.
    return finish("por_confirmar","resultado_desconocido");
  }
}
