/**
 * Google Drive → CRM de Inversiones
 *
 * Copia al almacenamiento del CRM las fichas de inversión, los PDF de los notices, las cartas de
 * alto impacto y los archivos de la carpeta de cada interés, para que el equipo los abra desde el CRM
 * sin depender de permisos en Drive. Corre por tandas (cada 10 minutos) hasta terminar y luego se apaga.
 *
 * Debe instalarse en la cuenta de Google que tiene acceso a esos archivos (la dueña del Excel/Drive).
 *
 * Instalación (una sola vez):
 *  1. script.google.com → Nuevo proyecto → pega este código.
 *  2. Configuración del proyecto (engrane) → Propiedades de la secuencia de comandos →
 *     agrega TOKEN con el valor de CORREO_ENTRANTE_TOKEN de Render.
 *  3. Elige la función "instalar" y presiona Ejecutar. Acepta los permisos.
 *  4. Para ver el avance: Ejecuciones (ícono de lista) o el registro de cada ejecución.
 */

const URL_IMPORTAR = 'https://crm-inversiones.onrender.com/api/importar-drive';
const MAX_BYTES = 20 * 1024 * 1024; // archivos más grandes se omiten
const TIEMPO_MAX = 5 * 60 * 1000; // Apps Script corta a los 6 minutos

function token_() {
  const t = PropertiesService.getScriptProperties().getProperty('TOKEN');
  if (!t) throw new Error('Falta la propiedad TOKEN en la configuración del proyecto.');
  return encodeURIComponent(t);
}

function enviar_(params, cuerpo) {
  return UrlFetchApp.fetch(URL_IMPORTAR + '?token=' + token_() + (params || ''), {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(cuerpo),
    muteHttpExceptions: true,
  });
}

function subirArchivo_(archivo, interestId) {
  const id = archivo.getId();
  if (archivo.getSize() > MAX_BYTES) {
    enviar_('&error=1', { drive_id: id, error: 'Archivo de más de 20 MB' });
    return;
  }
  let blob;
  try {
    blob = archivo.getBlob(); // los documentos de Google se convierten a PDF
  } catch (e) {
    enviar_('&error=1', { drive_id: id, error: String(e).slice(0, 200) });
    return;
  }
  let nombre = archivo.getName();
  if (blob.getContentType() === 'application/pdf' && !/\.pdf$/i.test(nombre)) nombre += '.pdf';
  const r = enviar_('', {
    drive_id: id,
    nombre: nombre,
    mime: blob.getContentType(),
    contenido: Utilities.base64Encode(blob.getBytes()),
    interest_id: interestId || null,
  });
  if (r.getResponseCode() !== 200) console.warn('No se pudo subir ' + nombre + ': ' + r.getContentText().slice(0, 200));
}

function importar() {
  const inicio = Date.now();
  while (Date.now() - inicio < TIEMPO_MAX) {
    const r = UrlFetchApp.fetch(URL_IMPORTAR + '?token=' + token_() + '&limite=15', { muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) throw new Error('El CRM respondió ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 200));
    const p = JSON.parse(r.getContentText());
    console.log('Pendientes: ' + p.pendientes.archivos + ' archivos, ' + p.pendientes.carpetas + ' carpetas');
    if (!p.archivos.length && !p.carpetas.length) {
      terminar_();
      console.log('Importación terminada.');
      return;
    }
    for (const a of p.archivos) {
      if (Date.now() - inicio > TIEMPO_MAX) return;
      try {
        subirArchivo_(DriveApp.getFileById(a.drive_id), null);
      } catch (e) {
        enviar_('&error=1', { drive_id: a.drive_id, error: 'Sin acceso: ' + String(e).slice(0, 180) });
      }
    }
    for (const c of p.carpetas) {
      if (Date.now() - inicio > TIEMPO_MAX) return;
      try {
        const archivos = DriveApp.getFolderById(c.folder_id).getFiles();
        while (archivos.hasNext()) {
          const f = archivos.next();
          if (f.getMimeType() === MimeType.FOLDER) continue;
          subirArchivo_(f, c.interest_id);
        }
      } catch (e) {
        console.warn('Carpeta sin acceso: ' + c.folder_id);
      }
      enviar_('&carpeta=1', { interest_id: c.interest_id });
    }
  }
}

/** Ejecutar una sola vez: programa tandas cada 10 minutos hasta terminar. */
function instalar() {
  terminar_();
  ScriptApp.newTrigger('importar').timeBased().everyMinutes(10).create();
  importar();
}

function terminar_() {
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'importar')
    .forEach((t) => ScriptApp.deleteTrigger(t));
}
