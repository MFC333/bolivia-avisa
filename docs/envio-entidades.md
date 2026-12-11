# Correo automático a entidades

El sitio puede enviar desde mfc333@bolivia-avisa.com usando Resend por HTTPS. La función permanece apagada hasta verificar el dominio, configurar la cuenta y revisar los destinatarios. No depende de que el Mac permanezca encendido.

## Activación

1. Añadir bolivia-avisa.com en Resend → Domains y copiar exactamente sus registros DNS a Cloudflare. No borrar los registros de la web. Esperar al estado Verified.
2. Crear una clave de Resend de solo envío, restringida al dominio cuando sea posible. Guardarla como secreto RESEND_API_KEY en el alojamiento; nunca pegarla en el chat ni subirla a GitHub.
3. Configurar EMAIL_FROM=mfc333@bolivia-avisa.com y EMAIL_REPLY_TO=marc_tan500@hotmail.com. La dirección de respuesta es el contacto existente del proyecto. Verificar el dominio para enviar no crea automáticamente un buzón de recepción.
4. Configurar el mapa privado FORWARD_CONTACTS_JSON con IDs del catálogo y un único correo por ID, tras revisar la competencia y el canal oficial de cada entidad. Un correo general no garantiza registro como reclamación formal.
5. Mantener FORWARDING_ENABLED=false hasta completar una prueba autorizada a una dirección propia. Después activar expresamente y publicar la nueva revisión del entorno.

El primer contacto contrastado es ABC: abc@abc.gob.bo, publicado en https://www.abc.gob.bo/formulario-de-contacto/ . Es un contacto general y ABC atiende carreteras nacionales, no todos los baches urbanos. Ejemplo de mapa para un piloto limitado a ese ámbito: {"ABC":"abc@abc.gob.bo"}. No configurar los otros destinatarios por deducción. En agua, revisar primero el prestador: AAPS describe reclamaciones de segunda instancia en https://www.aaps.gob.bo/ .

## Recorrido

- El envío requiere una casilla opcional del autor, desmarcada por defecto. Cuando la cuenta no está preparada, la casilla está desactivada.
- La autorización se liga a la prueba antispam y se registra con el aviso nuevo, en una transacción. Los avisos históricos no tienen autorización y no se despachan.
- El servidor valida origen, challenge, prueba de trabajo, límites y foto antes de guardar. La clasificación de entidad y categoría sigue respetando la selección manual.
- Antes de enviar exige descripción, lugar y destinatario en el mapa de contactos. OpenAI Decisions ejecuta un filtro adicional; solo una respuesta positiva de al menos 0,95 permite continuar. Los rechazos, errores y respuestas desconocidas impiden el correo. El umbral es inicial, no está calibrado y no garantiza ausencia de spam.
- Se bloquea contenido idéntico normalizado para el mismo destinatario durante un día UTC. Una reserva atómica impide que dos ejecuciones envíen el mismo aviso.
- El límite inicial es 90 intentos de correo al día UTC para este sitio. Las cuotas globales de una cuenta compartida de Resend pueden ser diferentes.
- Se usa Idempotency-Key estable por aviso. Resend conserva sus claves durante 24 horas. No se repiten automáticamente envíos fallidos o inciertos; así no se usa un reintento fuera de esa ventana como garantía de no duplicar.
- Se vuelve a comprobar que el aviso siga visible y no resuelto antes del intento. Una retirada posterior no recupera un correo ya aceptado.
- El mensaje no adjunta fotos ni incluye alias, cookies o IP como campos. Incluye texto, ubicación y enlace a la publicación pública, que puede mostrar alias, fotos y comentarios.
- Las respuestas van al correo de contacto. No se incorporan automáticamente a la conversación ni constituyen una confirmación oficial de atención.

## Estados

sin_solicitar: no se autorizó. sin_entidad/sin_contacto: falta destino. revision: no superó el filtro o faltan datos. duplicado: se bloqueó un repetido. sin_configurar: no está preparada la cuenta. limite_envio: tope diario. fallido: el proveedor rechazó la petición. por_confirmar: resultado incierto, sin repetición automática. enviado: el proveedor aceptó el mensaje, no confirma entrega, lectura ni trámite. cancelado: el aviso fue retirado o resuelto antes del intento.

La API antigua /api/forwarding devuelve 410 y el script SMTP anterior queda retirado. No hay un proceso que vacíe una cola antigua al activar las variables.

## Coste y pruebas

El plan gratuito publicado por Resend permite 3.000 correos al mes y 100 al día: https://resend.com/pricing . El filtro extra utiliza la API de OpenAI y tiene consumo independiente del correo. No se activa un plan de pago desde este código.

Las pruebas simulan ambos proveedores y usan una base de datos en memoria. No envían correos reales ni crean publicaciones en producción. Ejecutar node tests/photo-uploads.mjs, npx tsc --noEmit y npm run build.

Referencias: https://resend.com/docs/add-a-domain , https://resend.com/docs/api-reference/emails/send-email , https://resend.com/docs/dashboard/emails/idempotency-keys .
