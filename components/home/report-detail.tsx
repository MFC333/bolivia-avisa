"use client";
import { AuthorField, ConsentNote, HoneypotField } from "./form-fields";
import { entityById } from "@/lib/entities";
import {
  formatDate,
  readKey,
  statuses,
  type Comment,
  type ModerateAction,
  type Report,
  type SubmitAction,
} from "./shared";

/** Contenido del modal al abrir un aviso: detalle, conversación y acciones. */
export default function ReportDetail({
  report,
  comments,
  signedIn,
  moderator,
  disabled,
  onSubmit,
  onModerate,
}: {
  report: Report;
  comments: Comment[];
  signedIn: boolean;
  moderator: boolean;
  disabled: boolean;
  onSubmit: (e: React.FormEvent<HTMLFormElement>, action: SubmitAction) => void;
  onModerate: (action: ModerateAction, id: string, kind: "report" | "comment") => void;
}) {
  const statusClass = "badge s" + statuses.indexOf(report.status);
  const entity = entityById(report.entity);
  // A dónde va la queja: solo se muestra si hay entidad y el aviso es posterior al reenvío.
  const forwarding =
    entity ?
    (report.forwardStatus === "enviado"
      ? `Correo aceptado para envío a ${entity.nombre}${report.forwardedAt ? " el " + formatDate(report.forwardedAt) : ""}. Su recepción y lectura no están confirmadas.`
      : ["revision","duplicado","por_confirmar","sin_contacto","sin_configurar","fallido","cancelado","limite_envio"].includes(report.forwardStatus || "")
        ? `Entidad sugerida: ${entity.nombre}. ${({revision:"No enviado: no se pudo superar el filtro automático.",duplicado:"No enviado: ya se detectó un aviso igual hoy.",por_confirmar:"Resultado del envío pendiente de comprobar; no se repetirá automáticamente.",sin_contacto:"No enviado: falta un destinatario verificado.",sin_configurar:"No enviado: la cuenta de correo todavía no está preparada.",fallido:"El proveedor no aceptó el envío.",cancelado:"El envío fue cancelado.",limite_envio:"No enviado: se alcanzó el límite diario de correos."} as Record<string,string>)[report.forwardStatus || ""]}`
      : report.forwardStatus === "pendiente"
        ? `Entidad sugerida: ${entity.nombre}. El envío aún no está confirmado.`
        : `Entidad sugerida: ${entity.nombre}. No se ha solicitado un envío por correo.`)
    : report.forwardStatus === "sin_contacto" ? "No enviado: no se pudo determinar una entidad con destinatario verificado." : report.forwardStatus === "sin_configurar" ? "No enviado: la cuenta de correo todavía no está preparada." : null;
  return (
    <>
      <span className={statusClass}>{report.status}</span>
      <h2>{report.title}</h2>
      <p className="meta">
        {[report.location, report.category, report.author, formatDate(report.created)].filter(Boolean).join(" · ")}
      </p>
      {forwarding && <p className="forwarding">↗ {forwarding}</p>}
      {report.body && report.body !== report.title && <p className="report-body">{report.body}</p>}
      {report.imageUrl && (
        <a href={report.imageUrl} target="_blank" rel="noreferrer" aria-label="Abrir foto en tamaño completo">
          <img className="object-photo detail-photo" src={report.imageUrl} alt={"Foto: " + report.title} />
        </a>
      )}

      <h3>Conversación</h3>
      <div className="conversation">
        {comments.map((c) => (
          <article key={c.id}>
            <b>{c.author}</b>
            <small>{formatDate(c.created)}</small>
            <p>{c.body}</p>
            <button className="text-button" disabled={!signedIn} onClick={() => onModerate("flag", c.id, "comment")}>
              Denunciar comentario
            </button>
            {(moderator || c.canManage || !!readKey(c.id)) && (
              <button className="text-button" onClick={() => onModerate("hide", c.id, "comment")}>
                Retirar comentario
              </button>
            )}
          </article>
        ))}
        {!comments.length && <p>Aún no hay comentarios. ¿Tienes alguna novedad?</p>}
      </div>

      <form onSubmit={(e) => onSubmit(e, "comment")}>
        <HoneypotField />
        <AuthorField />
        <label>
          Añadir un comentario
          <textarea name="body" required maxLength={2500} placeholder="Comparte lo que sabes…" />
        </label>
        <ConsentNote />
        <button disabled={disabled}>Enviar comentario</button>
      </form>

      {report.canManage && (
        <details>
          <summary>Actualizar el estado</summary>
          <form onSubmit={(e) => onSubmit(e, "status")}>
            <HoneypotField />
            <AuthorField />
            <label>
              Nuevo estado
              <select name="status" defaultValue={report.status}>
                {statuses.map((s) => (
                  <option key={s} value={s}>
                    {s === "Resuelto" && report.category.startsWith("Objetos ") ? "Resuelto · devuelto o recuperado" : s}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Explica qué ha cambiado
              <textarea name="body" required maxLength={2500} />
            </label>
            <ConsentNote />
            <button disabled={disabled}>Guardar actualización</button>
          </form>
        </details>
      )}

      <div className="moderation-actions">
        <button onClick={() => onModerate("flag", report.id, "report")} disabled={!signedIn}>
          Denunciar aviso
        </button>
        {report.canManage && <button onClick={() => onModerate("hide", report.id, "report")}>Retirar aviso</button>}
      </div>
    </>
  );
}
