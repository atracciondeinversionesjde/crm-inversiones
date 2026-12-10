/**
 * Gmail → CRM de Inversiones
 *
 * Revisa cada 5 minutos la bandeja de entrada de atracciondeinversiones.jde@gmail.com.
 * Cada correo NO LEÍDO se envía al CRM con todos sus anexos y una copia del correo original.
 * El CRM lo lee con IA y, si no hay dudas, actualiza solo el interés correspondiente (o crea
 * uno nuevo). Si tiene dudas, lo deja en "Capturar → Bandeja por revisar".
 *
 * El CRM solo procesa correos cuyo remitente esté en su lista de correos autorizados
 * (por ejemplo, cuando reenvías un notice desde adaniels@sre.gob.mx). Los demás se ignoran.
 *
 * Instalación (una sola vez, con la sesión del Gmail del CRM):
 *  1. script.google.com → Nuevo proyecto → pega este código.
 *  2. Configuración del proyecto (engrane) → Propiedades de la secuencia de comandos →
 *     agrega la propiedad TOKEN con el valor de CORREO_ENTRANTE_TOKEN de Render.
 *  3. Elige la función "instalar" y presiona Ejecutar. Acepta los permisos.
 */

const URL_CRM = 'https://crm-inversiones.onrender.com/api/correo-entrante';
const ETIQUETA = 'CRM/enviado';
const MAX_ADJUNTO = 15 * 1024 * 1024; // 15 MB

function procesarCorreos() {
  const token = PropertiesService.getScriptProperties().getProperty('TOKEN');
  if (!token) throw new Error('Falta la propiedad TOKEN en la configuración del proyecto.');
  const etiqueta = GmailApp.getUserLabelByName(ETIQUETA) || GmailApp.createLabel(ETIQUETA);

  const hilos = GmailApp.search('in:inbox is:unread', 0, 20);
  for (const hilo of hilos) {
    let todosOk = true;
    for (const m of hilo.getMessages()) {
      if (!m.isUnread()) continue;
      const adjuntos = m
        .getAttachments({ includeInlineImages: false })
        .filter((a) => a.getSize() <= MAX_ADJUNTO)
        .map((a) => ({
          Name: a.getName(),
          ContentType: a.getContentType(),
          Content: Utilities.base64Encode(a.getBytes()),
        }));
      // Respaldo: el correo original completo (.eml), tal como llegó
      const crudo = m.getRawContent();
      if (crudo.length < 20 * 1024 * 1024) {
        adjuntos.push({
          Name: 'correo-original.eml',
          ContentType: 'message/rfc822',
          Content: Utilities.base64Encode(crudo, Utilities.Charset.UTF_8),
        });
      }
      const de = m.getFrom();
      const correo = (de.match(/<([^>]+)>/) || [null, de])[1].trim().toLowerCase();
      const cuerpo = {
        FromFull: { Email: correo },
        From: de,
        Subject: m.getSubject(),
        Date: m.getDate().toISOString(),
        TextBody: m.getPlainBody(),
        HtmlBody: m.getBody(),
        Attachments: adjuntos,
      };
      const r = UrlFetchApp.fetch(URL_CRM + '?token=' + encodeURIComponent(token), {
        method: 'post',
        contentType: 'application/json',
        payload: JSON.stringify(cuerpo),
        muteHttpExceptions: true,
      });
      if (r.getResponseCode() === 200) {
        m.markRead();
      } else {
        todosOk = false;
        console.warn('El CRM respondió ' + r.getResponseCode() + ' para «' + m.getSubject() + '»: ' + r.getContentText().slice(0, 300));
      }
    }
    if (todosOk) hilo.addLabel(etiqueta);
  }
}

/** Ejecutar una sola vez: crea la revisión automática cada 5 minutos. */
function instalar() {
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'procesarCorreos')
    .forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('procesarCorreos').timeBased().everyMinutes(5).create();
  procesarCorreos();
}
