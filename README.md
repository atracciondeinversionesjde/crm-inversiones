# CRM de Intereses de Inversión

Herramienta de seguimiento de intereses de inversión extranjera de la Dirección de Atracción de Inversiones, Jefatura de Unidad de Diplomacia Económica (SRE).

## Qué hace

| Pantalla | Para qué sirve |
|---|---|
| **Mi semana** | La lista de "qué hay que hacer", ordenada por prioridad: fechas próximas, intereses nuevos sin acuse, comunicaciones por responder, gestiones sin respuesta, tareas, intereses por tocar base, por registrar en el PIPE y candidatos a Dormido o Descartado. El botón **Plan de la semana con IA** redacta un plan priorizado. |
| **Tablero** | Monto en seguimiento frente a materializado, embudo por etapa (número o monto), sectores, RMEs, intereses nuevos por mes y montos grandes que se enfrían. Clic en una barra para ver la lista filtrada. |
| **Intereses** | Lista con filtros (etapa, estatus, prioridad, sector, RME, turno, ritmo), orden por prioridad calculada y exportación a CSV. |
| **Ficha del interés** | Línea de tiempo de todos los notices de ida y vuelta (con enlace al PDF), etapas con historial y motivo de cada cambio, gestiones de vinculación con días de espera, tareas, datos editables, **análisis con IA** (etapa sugerida y siguientes pasos) y **redacción de borradores ECO** con el estilo del equipo. |
| **Capturar** | Pegar un correo o describir una llamada, subir el PDF del notice con anexos o capturas de WhatsApp. Claude extrae la información, identifica si es un interés nuevo o existente (por la línea "Ref.:", los números de notice y el nombre de la empresa) y propone etapa, tareas y gestiones. **Nada se guarda sin la confirmación de una persona.** |
| **Notices** | Bitácora completa de comunicaciones con búsqueda y filtros. |
| **Administración** | Correos autorizados (varios por persona: institucional y personal), roles, directorio de actores (RMEs, dependencias, SEDECOs, cámaras) y reglas de copias por región. |

### Etapas

0 Recibido · 1 Detección · 2 Diagnóstico · 3 Vinculación · 4 Facilitación · 5 Decisión · 6 Concretado · 7 Postinversión. El **estatus** es independiente de la etapa: Activo, Dormido o Descartado (con motivo). Los criterios de cada etapa están en `src/lib/tipos.ts`.

### Prioridad calculada y reglas

Están en `src/lib/reglas.ts` y son explicables: al pasar el cursor por el puntaje en la ficha se ve de dónde sale cada punto (monto, prioridad manual, etapa, Plan México, turno, fechas próximas, tareas vencidas, ritmo de novedades). Los umbrales (`UMBRALES`) se ajustan en ese archivo.

## Arquitectura

- **Next.js 16** (App Router), alojado en **Render** (plan gratuito; `render.yaml`). También funciona en Vercel.
- **Supabase**: base de datos Postgres, inicio de sesión por código enviado al correo y almacenamiento de archivos. La seguridad por fila (`RLS`) impide leer o escribir datos a quien no esté en la lista de correos autorizados, aunque llegue a crear una sesión.
- **API de Claude** (`claude-sonnet-5-5`, configurable con `CLAUDE_MODEL`): extracción de capturas, borradores ECO, análisis y plan semanal.
- **Correo reenviado**: el script `scripts/gmail-a-crm.gs` (Google Apps Script en el Gmail del CRM) revisa cada 5 minutos los correos no leídos y los envía a `POST /api/correo-entrante?token=…`. El CRM guarda todos los anexos y el correo original, abre los correos adjuntos (.eml), lee el material con Claude y, si no hay dudas, **actualiza solo** el interés (o crea uno nuevo): notices sin duplicar, anexos ligados al notice, datos vacíos, etapa (solo hacia adelante), reactivación de intereses dormidos, tareas y gestiones. Si hay dudas, lo deja en "Capturar → Bandeja por revisar". Solo se procesan correos de remitentes autorizados.

```
src/
  app/(crm)/          pantallas (semana, tablero, intereses, captura, notices, admin)
  app/api/ia/         extracción, borradores, análisis y plan semanal
  app/api/correo-entrante/   recepción de correos reenviados
  lib/reglas.ts       prioridad, turno, salud y acciones sugeridas
  lib/ia.ts           instrucciones y esquemas para Claude
  lib/expediente.ts   contexto de un interés, línea "Ref.:" y copias sugeridas
supabase/migrations/  esquema de la base de datos
scripts/importar_hoja.py   importación desde el Google Sheet original
```

## Datos

Los datos institucionales **no** están en este repositorio. La carpeta `data-privada/` (excluida por `.gitignore`) guarda la exportación de la hoja original y el SQL de carga inicial. Para regenerarla:

```bash
python3 -I scripts/importar_hoja.py data-privada
```

Entradas esperadas en `data-privada/`: `main.json` y `notices.json` (exportación de las pestañas "Intereses de inversión" y "Notices" con la API de Google Sheets), `links.json` (enlaces de ficha y carpeta), `eco_examples.json` (ECO reales usados como ejemplo de estilo) y `equipo.json` (equipo y correos autorizados).

## Desarrollo local

Requiere Node 20+, Docker y Python 3.

```bash
npm install
npx supabase start
npx supabase db reset
psql postgresql://postgres:postgres@127.0.0.1:54322/postgres -f data-privada/carga_inicial.sql
cp .env.example .env.local   # y completa las llaves que imprime `supabase start`
npm run dev
```

Los correos de acceso locales se ven en http://127.0.0.1:54324.

## Puesta en producción

1. **Supabase**: crear una organización y un proyecto. Aplicar `supabase/migrations/*.sql` y luego `data-privada/carga_inicial.sql`.
   - En *Authentication → URL Configuration*: `Site URL` con el dominio de Vercel.
   - En *Authentication → Emails*: usar la plantilla `supabase/templates/acceso.html` para "Magic Link" y "Confirm signup".
   - En *Authentication → SMTP*: configurar un SMTP propio (Gmail con contraseña de aplicación, Resend, etc.). El SMTP de prueba de Supabase solo envía a miembros del equipo de la organización.
2. **Render**: *New → Blueprint* con este repositorio (usa `render.yaml`) y definir las variables de `.env.example`: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ANTHROPIC_API_KEY` y, para la Fase 2, `CORREO_ENTRANTE_TOKEN`.
3. **Correo entrante**: en el Gmail del CRM, crear un proyecto en script.google.com con `scripts/gmail-a-crm.gs`, guardar la propiedad `TOKEN` (= `CORREO_ENTRANTE_TOKEN`) y ejecutar `instalar()` una vez. (Alternativa: cualquier servicio de correo entrante con formato JSON de Postmark.)

## Transferencia a otra persona

Todo vive en cuentas que se pueden transferir sin migrar datos:

- **GitHub**: transferir el repositorio o agregar a la persona como administradora.
- **Supabase**: invitar a la persona a la organización como *Owner* (*Organization → Team*). Si hace falta, transferir el proyecto a otra organización (*Project Settings → General → Transfer project*).
- **Render**: invitar a la persona al *workspace* como administradora, o transferir el servicio.
- **Anthropic**: la nueva persona crea su propia llave en console.anthropic.com y la reemplaza en Render.
- **Acceso al CRM**: en *Administración*, darle rol de Administrador.
