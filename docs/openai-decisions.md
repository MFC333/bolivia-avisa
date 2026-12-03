# Clasificar avisos con OpenAI Decisions

La integración de `lib/classify.ts` propone una categoría y una entidad del catálogo de `lib/entities.ts`. Se ejecuta en el servidor mediante `POST https://api.openai.com/v1/decisions`, con el modelo `gpt-6-luna`. No necesita un SDK de Anthropic ni una clave de Claude.

La función está desactivada por defecto. Añadir el código o publicar una versión no activa llamadas de pago.

## Configuración

| Variable del servidor | Valor inicial | Uso |
| --- | --- | --- |
| `AI_CLASSIFICATION_ENABLED` | `false` | Solo el valor exacto `true` permite clasificar con IA. |
| `OPENAI_API_KEY` | Vacío | Clave propia de un proyecto de OpenAI con acceso al modelo. |

Se necesitan ambas condiciones: activación explícita y una clave válida. Sin ellas no se consulta la API. Una suscripción a ChatGPT y la facturación de la API son servicios separados; el acceso y los límites del modelo dependen del proyecto de OpenAI.

### Desarrollo local

Desde la carpeta del proyecto:

```sh
cp .dev.vars.example .dev.vars
```

Mantén `AI_CLASSIFICATION_ENABLED=false` para desarrollar y ejecutar las comprobaciones sin consumir API. `.dev.vars.example` contiene únicamente nombres de variables y valores vacíos o desactivados. `.dev.vars` queda fuera de Git.

Para realizar una prueba real de forma deliberada, configura tu clave en `.dev.vars`, cambia la activación a `true` y reinicia el servidor local. Esa prueba envía datos a OpenAI y puede generar consumo facturable. No uses credenciales ajenas ni avisos con datos personales para probar.

### Sitio publicado con Sites

Configura las variables de producción mediante las herramientas de secretos de Sites. Un archivo `.dev.vars` local no configura el sitio publicado. Tampoco se deben guardar claves en `.openai/hosting.json`, el código del navegador o el repositorio.

Para crear o conectar `OPENAI_API_KEY` desde Codex, utiliza el complemento **OpenAI Developers** y su procedimiento de claves de API; después configura el secreto del sitio. No pegues la clave en el chat ni en un archivo versionado. Activa `AI_CLASSIFICATION_ENABLED=true` solamente cuando la clave, la facturación y las condiciones de uso del sitio estén preparadas.

## Cómo decide

La petición contiene dos preguntas independientes de tipo `choice`, llamadas `category` y `entity`. Cada una decide a partir de los datos del aviso y de opciones cerradas. No se utiliza la respuesta de una pregunta como entrada oculta de la otra.

- La categoría pertenece a `CATEGORIES`.
- La entidad pertenece al catálogo local o es `NINGUNA`.
- El lugar se conserva tal como lo indicó la persona. Decisions no extrae un lugar como texto libre en esta integración.
- La categoría elegida manualmente tiene prioridad. Si la respuesta del modelo la contradice, se conserva la categoría manual y se descarta la sugerencia de entidad.
- Una entidad debe atender el problema y la zona. Si no hay información suficiente, se omite la sugerencia en vez de inventar una entidad o ubicación.
- La regla existente para objetos perdidos y encontrados mantiene la entidad `POLICIA`.

En el formulario, **Sin especificar** permite proponer la categoría cuando la IA esté activa. Sin IA, o si no se obtiene una clasificación válida, se respeta la categoría manual; en su ausencia se usa el botón de objetos perdidos o encontrados, o `Otros`.

## Datos enviados

El servidor envía solo el título, la descripción, el lugar indicado, la pista del botón y la categoría manual, si existe. Las instrucciones y las opciones de categorías y entidades acompañan la consulta.

No se envían como campos separados el alias, la foto, la cookie de edición ni la dirección de red. El texto escrito por la persona puede contener datos personales: el formulario y las normas piden evitarlos. La clave de OpenAI se utiliza únicamente en la cabecera de autenticación del servidor.

## Respuestas, límites y fallos

Las respuestas se identifican por `name`; no se presupone el orden de `answers`. Se validan los tipos, los valores del catálogo y la confianza. Las respuestas ausentes, duplicadas, desconocidas o rechazadas no se tratan como una clasificación válida.

El umbral inicial de confianza es `0.70`. No está calibrado con una muestra representativa de Bolivia Avisa y no es una garantía de acierto. Antes de usar las sugerencias para decisiones automáticas, revisa ejemplos etiquetados y ajusta el umbral según los errores observados.

Una categoría con confianza insuficiente hace que se use la alternativa sin IA. Una entidad con confianza insuficiente se descarta. La llamada tiene un límite de ocho segundos y no se repite automáticamente. Los fallos de red, autenticación, cuota, formato o API permiten continuar la publicación mediante las alternativas anteriores. Los registros de error no deben incluir claves ni el contenido de la queja.

La consulta solicita caché explícita sin puntos de caché, de modo que no se reutilicen prefijos de avisos de forma implícita.

## Coste y reenvío de correos

Las consultas reales usan la API de OpenAI y pueden generar costes. Revisa las tarifas y el consumo de tu proyecto antes de activarlas; las comprobaciones automatizadas de este repositorio simulan las respuestas de la API y no hacen llamadas facturables.

Esta migración no activa `FORWARDING_ENABLED`. Clasificar o sugerir una entidad no significa que se haya enviado un correo ni formalizado una denuncia. El envío continúa siendo una función separada, desactivada salvo configuración explícita.

## Comprobaciones

```sh
node tests/photo-uploads.mjs
npm run build
```

Las pruebas incluyen respuestas válidas, categorías y entidades inválidas, baja confianza, rechazo del modelo, errores de API y ausencia de clave. También verifican que la activación explícita controle las llamadas y que la categoría manual siga teniendo prioridad.

## Referencias oficiales

- [Guía de Decisions](https://developers.openai.com/api/docs/guides/decisions).
- [Referencia de creación de decisiones](https://developers.openai.com/api/reference/resources/decisions/methods/create).
- [Autenticación de la API](https://developers.openai.com/api/reference/overview#authentication).
- [Facturación de ChatGPT y de la API](https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform).
