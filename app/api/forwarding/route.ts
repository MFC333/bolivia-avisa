/** Retirado el puente SMTP: el envío automático exige autorización y filtro. */
export const dynamic="force-dynamic";
export const GET=()=>Response.json({error:"Este puente SMTP ha sido retirado. El envío se gestiona al crear un aviso autorizado."},{status:410,headers:{"Cache-Control":"no-store"}});
export const POST=GET;
