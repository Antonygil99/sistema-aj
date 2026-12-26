'use client';
// Browser-side API calls: one place for JSON handling, Spanish error messages and security signals.
export type Issue = { code?: string; message?: string; path?: (string | number)[] };
export class ApiError extends Error {
  constructor(public readonly code: string, public readonly status: number, message: string, public readonly issues: Issue[] = []) { super(message); }
}
export const errorMessages: Record<string, string> = {
  WA_PAUSED: 'WhatsApp está en pausa mientras se completa su configuración.',
  AREA_FORBIDDEN:'Esta operación pertenece a otra área de seguros. Consulta tus áreas con el superadmin.',
  AREA_OWNER_INVALID:'El responsable debe tener habilitado el ramo de esta operación.',
  PROSPECT_LINE_HISTORY:'Esta oportunidad ya contiene un diagnóstico. Conserva su ramo y crea otra oportunidad para otro seguro.',
  PROSPECT_CLIENT_MISMATCH:'La oportunidad pertenece a otro expediente.',
  PROSPECT_LINE_MISMATCH:'El ramo de la póliza debe coincidir con el de la oportunidad.',

  TEMPLATE_NOT_FOUND:'La plantilla no pertenece a tu cuenta o ya fue eliminada.',TEMPLATE_LIMIT:'Puedes guardar hasta 100 plantillas personales.',EMAIL_CONTEXT_INVALID:'La póliza o el recibo no corresponde a este expediente o aviso.',EMAIL_VARIABLES_PENDING:'Completa las variables del mensaje antes de enviarlo.',
  SOURCE_IN_USE:'El archivo o referencia se conserva porque está vinculado a una preparación de renovación o a un pago confirmado. Revisa esa preparación antes de desvincularla.',
  DRIVE_FOLDER_URL:'Usa el enlace HTTPS de una carpeta en drive.google.com.',DRIVE_NOT_CONNECTED:'Guarda la carpeta y autoriza tu cuenta de Google Drive.',DRIVE_RECONNECT:'Renueva la autorización de Google Drive desde Conexiones.',DRIVE_ACCESS_DENIED:'Tu cuenta de Google no puede consultar ese archivo o carpeta. Revisa también que Google Drive API esté habilitada.',DRIVE_OUTSIDE_FOLDER:'El elemento no pertenece a la carpeta vinculada o es un acceso directo.',DRIVE_FOLDER_INVALID:'Selecciona una carpeta válida de Google Drive.',DRIVE_UNAVAILABLE:'No se pudo consultar Drive. Reintenta sin cambiar los permisos.',
  RENEWAL_STAGE_INVALID:'Guarda primero la etapa anterior o reabre la preparación para revisarla.',
  RENEWAL_REVIEW_REQUIRED:'Cambió el contenido revisado. Guarda como Por preparar y revisa de nuevo antes de comunicar.',
  DOCUMENT_DELIVERY_SCOPE:'Solo se autoriza la entrega de carátulas o recibos vinculados directamente a una póliza del expediente.',
  EMAIL_IDENTITY_REQUIRED:'Confirma identidad y autorización del destinatario antes de entregar documentos.',
  POLICY_PRODUCT_UNAVAILABLE:'El producto ya no está disponible. Elige otro del catálogo o captura los datos de la carátula.',
  PRODUCT_OWNER_INVALID:'Elige un administrador activo como responsable del producto.',
  INVALID_CHANNEL_OWNER:'El responsable debe tener una cuenta administradora activa.',
  POLICY_PDF_UNREADABLE:'No se pudo leer el PDF. Revisa que no esté dañado o protegido.',
  POLICY_PDF_PAGE_LIMIT:'Usa una carátula de hasta 10 páginas.',
  POLICY_EXTRACTION_UNAVAILABLE:'No se completó la lectura con IA. No se guardaron datos; puedes capturarlos manualmente.',
  RENEWAL_NOT_READY:'Primero guarda y revisa la renovación como lista para comunicar.',
  PROCEDURE_SCOPE: 'La póliza debe pertenecer a este expediente.',
  PROCEDURE_POLICY_UNSUPPORTED: 'El piloto requiere una póliza MetLife del catálogo de Gastos Médicos. Confirma además que sea individual.',
  PROCEDURE_STATE: 'Esta acción no corresponde a la etapa actual. Actualiza el trámite y revisa su estado.',
  PROCEDURE_REVIEW_INCOMPLETE: 'Completa los datos del contratante, el cambio y las confirmaciones antes de revisar o preparar el PDF.',
  PROCEDURE_SUBMISSION_INCOMPLETE: 'Faltan anexos, solicitud firmada, folio o fecha real de presentación. La presentación no puede tener una fecha futura.',
  PROCEDURE_ENDORSEMENT_REQUIRED: 'Vincula el endoso o respuesta aceptada e indica su fecha efectiva antes de cerrar.',
  PROCEDURE_EVIDENCE_SCOPE: 'El archivo debe estar activo y pertenecer a este expediente y esta póliza, sin vinculación a otro siniestro.',
  PROCEDURE_FUTURE_DATE: 'La fecha de elaboración no puede estar en el futuro.',
  PROCEDURE_TEMPLATE_CHANGED: 'La plantilla privada falta o no coincide con la versión revisada. Solicita revisión al superadmin.',
  PROCEDURE_POLICY_CHANGED: 'La póliza cambió después de abrir este trámite. Conserva el historial y prepara una solicitud nueva con los datos actuales.',
  PROCEDURE_PDF_OVERFLOW: 'Un dato no cabe legiblemente en el formato oficial. Revisa su extensión; no se generó un PDF recortado.',
  PROCEDURE_PDF_CHARACTERS: 'El formato no puede representar uno de los caracteres capturados. Revisa los datos antes de generar el documento.',
  INTAKE_REVIEW_PENDING: 'Hay respuestas recibidas pendientes de revisión. Ábrelas en la ficha antes de preparar otro borrador.',
  INTAKE_BODY_TOO_LARGE: 'La captura supera el tamaño permitido. Usa solo los datos administrativos solicitados.',
  POLICY_OWNER_INVALID:'Elige un administrador activo como responsable de esta póliza.',
  FINANCE_USE_SCHEDULE:'Crea los recibos desde el calendario completo del expediente para revisar fechas, importes y prima.',
  FINANCE_CURRENCY_MISMATCH:'La moneda de cada recibo debe coincidir con la de su póliza. No se realizarán conversiones.',
  FINANCE_RECEIPT_POLICY_LOCKED:'El recibo conserva su póliza de origen. Revisa el calendario completo en su expediente.',
  FINANCE_RECEIPT_SCOPE:'La propuesta contiene recibos ajenos o repetidos. Actualiza el calendario y vuelve a revisarlo.',
  FINANCE_POLICY_CLIENT_LOCKED:'Esta vigencia tiene recibos o historial y debe conservar su expediente original.',
  FINANCE_RENEWAL_POLICY_LOCKED:'El seguimiento conserva la póliza de origen. Abre el expediente para registrar otra vigencia.',
  FINANCE_USE_RENEWAL_FLOW:'Registra la nueva vigencia o el desenlace desde la preparación de renovación en el expediente.',
  FINANCE_SCHEDULE_EXISTS: 'Esta póliza ya tiene recibos, incluso archivados. Revisa el calendario existente; no se duplicará.',
  FINANCE_SCHEDULE_INVALID: 'Revisa el calendario completo en el expediente: los recibos deben sumar la prima, usar su moneda y tener fechas distintas dentro de la vigencia.',
  FINANCE_UDI_REVIEW: 'Los contratos en UDI requieren revisión separada. No se convertirán automáticamente a pesos.',
  FINANCE_FUTURE_PAYMENT: 'La fecha efectiva de pago no puede estar en el futuro.',
  FINANCE_ALREADY_PAID: 'Este recibo ya fue confirmado como pagado. Actualiza su información.',
  FINANCE_EVIDENCE_SCOPE: 'El comprobante debe ser un documento activo de esta póliza o del expediente de su cliente.',
  FINANCE_RENEWAL_EXISTS: 'Esta vigencia ya tiene una renovación vinculada. Ábrela desde el expediente.',
  FINANCE_RENEWAL_DATES: 'La nueva vigencia debe comenzar al terminar la anterior o después.',
  FINANCE_USE_CONFIRMATION: 'Abre el expediente para registrar la fecha efectiva y confirmar que se recibió el pago.',
  FINANCE_PAID_LOCKED: 'Este recibo confirmado conserva su evidencia. Solicita revisión al administrador antes de corregirlo.',
  FINANCE_POLICY_HISTORY: 'Las vigencias vinculadas conservan sus datos contractuales. No cambies su número, prima ni fechas desde el editor general.',
  WA_NOT_FOUND: 'La conversación ya no está disponible.',
  WA_TOKEN_INVALID: 'Meta indica que el token es inválido, caducó o fue revocado. Sustituye WHATSAPP_ACCESS_TOKEN en Vercel y vuelve a desplegar.',
  WA_PERMISSION_MISSING: 'Meta indica que falta un permiso para operar con esta cuenta. Revisa los permisos de WhatsApp y el acceso del token al número.',
  WA_RECIPIENT_NOT_ALLOWED: 'El destinatario no está en la lista permitida del número de prueba. Agrégalo y verifícalo en Meta → Paso 1: Pruébalo; revisa también su formato internacional.',
  WA_NUMBER_NOT_REGISTERED: 'Meta indica que el número de envío no está registrado en la API. Revisa el Phone Number ID y la cuenta seleccionada antes de registrar o migrar un número.',
  WA_ACCOUNT_RESTRICTED: 'Meta restringió esta cuenta. Revisa su estado en WhatsApp Manager.',
  WA_ACCOUNT_PAYMENT: 'Meta indica un problema de elegibilidad de pago de la cuenta. Revisa la facturación en WhatsApp Manager.',
  WA_ACCOUNT_ACCESS: 'No se pudo confirmar el acceso al número empresarial configurado. Revisa el Phone Number ID y su cuenta en Meta.',
  WA_CONNECTION_UNAVAILABLE: 'Meta no respondió a la comprobación. No se envió ningún mensaje; puedes comprobar de nuevo.',
  WA_SEND_NOT_CONFIGURED: 'Falta configurar el envío para este número empresarial.',
  CLAIM_AUTO_STAGE_ONLY: 'Esta etapa corresponde a un siniestro de Autos. Selecciona Abierto, En revisión o Cerrado para otros ramos.',
  WA_WINDOW_CLOSED: 'Pasaron 24 horas desde el último mensaje del contacto. Necesitas una plantilla aprobada.',
  WA_REQUEST_CONFLICT: 'Esta solicitud ya corresponde a otro mensaje. Actualiza la conversación.',
  WA_IN_PROGRESS: 'Este mensaje ya se está enviando. Espera su confirmación.',
  WA_DELIVERY_UNCERTAIN: 'No podemos confirmar el envío. No lo reenvíes: revisa la entrega en Meta antes de continuar.',
  WA_SEND_REJECTED: 'Meta rechazó el envío. Revisa la vigencia del token, permisos y destinatario antes de reintentar.',
  SESSION_REQUIRED: 'Entra con tu cuenta de Google para gestionar tu calendario.',
  CALENDAR_NOT_CONNECTED: 'Conecta Google Calendar para continuar.',
  CALENDAR_RECONNECT: 'Vuelve a conectar Google Calendar para renovar el permiso.',
  CALENDAR_API_DISABLED: 'La API de Google Calendar está deshabilitada en el proyecto de AJ. Pide al administrador que la active en Google Cloud.',
  CALENDAR_PERMISSION: 'Google rechazó el acceso. Comprueba que Calendar API esté habilitada y autoriza el permiso de calendario al reconectar.',
  CALENDAR_UNAVAILABLE: 'Google Calendar no respondió. Puedes reintentar sin duplicar la reunión.',
  CALENDAR_RATE_LIMIT: 'Google limitó temporalmente las solicitudes. Espera un momento y vuelve a intentar.',
  CALENDAR_EVENT_INVALID: 'Google no aceptó la reunión. Revisa los datos o desmarca Google Meet si tu cuenta no lo admite.',
  CALENDAR_EVENT_NOT_FOUND: 'La reunión ya no está disponible en tu agenda.',
  CALENDAR_EVENT_CHANGED: 'La reunión cambió o ya se está cancelando. Actualiza la agenda antes de continuar.',
  CALENDAR_ACTIVITY_NOT_FOUND: 'La actividad ya no está pendiente o no está asignada a tu cuenta.',
  INVALID_INPUT: 'Revisa los datos marcados e inténtalo de nuevo.',
  INVALID_JSON: 'La solicitud no se pudo leer. Recarga la página.',
  ALREADY_EXISTS: 'Ya existe un registro con ese identificador o nombre.',
  RELATED_RECORD_NOT_FOUND: 'El registro vinculado ya no existe. Elige otro.',
  RECORD_CHANGED: 'Otra persona modificó este registro. Conservamos tu borrador: recarga la ficha antes de guardar.',
  RECORD_NOT_FOUND: 'El registro ya no está disponible.',
  HAS_RELATIONS: 'No se puede eliminar porque tiene información vinculada. Archívalo en su lugar.',
  ALREADY_IN_STATE: 'El registro ya estaba en ese estado. Actualiza el listado.',
  INVALID_STATUS: 'Ese estado no es válido para este módulo.',
  UNAUTHORIZED: 'Tu sesión terminó. Vuelve a entrar con Google.',
  FORBIDDEN: 'Tu cuenta no tiene permiso para esta acción.',
  INVALID_ORIGIN: 'Bloqueamos una solicitud de un origen no reconocido.',
  AUTH_NOT_CONFIGURED: 'El acceso no está configurado. Contacta al administrador.',
  SERVICE_UNAVAILABLE: 'El servicio no respondió. Inténtalo en unos segundos.',
  MODULE_NOT_FOUND: 'Este módulo no existe.',
  USE_DOCUMENT_UPLOAD: 'Los documentos se registran subiendo el archivo.',
  FILE_SIZE_INVALID: 'Máximo 4 MB por archivo.',
  FILE_TYPE_INVALID: 'Formato compatible: PDF, JPG, PNG, WEBP, MP3, OGG, WAV o MP4.',
  FILE_CONTENT_INVALID: 'El contenido no coincide con el formato del archivo.',
  FILE_NAME_INVALID: 'El nombre del archivo no es válido.',
  FILE_REQUIRED: 'Elige un archivo.',
  FORM_INVALID: 'El formulario de carga no es válido.',
  MULTIPART_REQUIRED: 'El formulario de carga no es válido.',
  MULTIPART_INVALID: 'El archivo llegó incompleto. Inténtalo de nuevo.',
  FOLDER_NOT_FOUND: 'La carpeta ya no existe. Actualiza la página.',
  EMAIL_NOT_CONFIGURED: 'El envío de correos no está configurado. Avisa al administrador.',
  EMAIL_UNAVAILABLE: 'El servicio de correo no respondió. Intenta de nuevo en un momento.',
  EMAIL_RATE_LIMITED: 'Se alcanzó el límite de envíos de correo por ahora. Intenta más tarde.',
  EMAIL_REJECTED: 'El servicio de correo rechazó el mensaje. Revisa los destinatarios y los adjuntos.',
  EMAIL_IN_PROGRESS: 'Este correo ya se está enviando.',
  EMAIL_RECIPIENT_NOT_ALLOWED: 'Solo puedes escribir al correo del cliente o a sus contactos registrados.',
  EMAIL_DOCUMENT_NOT_ALLOWED: 'Uno de los archivos ya no está disponible o pertenece a otro expediente.',
  EMAIL_DOCUMENT_UNAVAILABLE: 'No se pudo leer uno de los archivos del almacenamiento.',
  EMAIL_ATTACHMENTS_TOO_LARGE: 'Los adjuntos superan 20 MB en total. Envía menos archivos.',
  AI_NOT_CONFIGURED: 'Los asistentes aún no están configurados. Avisa al administrador.',
  AI_ANTHROPIC_NOT_CONFIGURED: 'Falta la llave de Anthropic para el modelo elegido. Configúrala o elige un modelo de OpenAI en Preferencias.',
  AI_OPENAI_NOT_CONFIGURED: 'Falta la llave de OpenAI para el modelo elegido. Configúrala o elige un modelo de Claude en Preferencias.',
  AI_RATE_LIMITED: 'Los asistentes recibieron demasiadas solicitudes. Intenta en un momento.',
  AI_REJECTED: 'El asistente no pudo procesar la solicitud. Intenta reformularla.',
  AI_UNAVAILABLE: 'El asistente no respondió. Intenta de nuevo en un momento.',
  ACCION_NO_PERMITIDA: 'Esa acción no se puede ejecutar desde un asistente.',
  CLIENTE_NO_ENCONTRADO: 'El cliente ya no existe.',
  PROSPECTO_NO_ENCONTRADO: 'El prospecto ya no existe o ya es cliente.',
  AVISO_NO_ENCONTRADO: 'El aviso ya no existe.',
  NOTICE_NOT_FOUND: 'El aviso ya no existe. Actualiza la página.',
  NOTICE_ALREADY_RESOLVED: 'Alguien ya resolvió este aviso. Actualiza la página.',
  CONTACT_NOT_FOUND: 'El contacto ya no existe. Actualiza la página.',
  STORAGE_NOT_CONFIGURED: 'El almacenamiento de archivos no está disponible.',
  CLIENT_NOT_FOUND: 'El cliente ya no existe. Actualiza la página.',
  FOLDER_NOT_EMPTY: 'Solo se pueden eliminar carpetas vacías.',
  FOLDER_SCOPE_MISMATCH: 'La carpeta debe pertenecer al mismo expediente que el archivo.',
  DOCUMENT_NOT_FOUND: 'El archivo ya no está disponible.',
  FILE_NOT_FOUND: 'El archivo no se encuentra en el almacenamiento.',
  NETWORK: 'Sin conexión con el servidor. Revisa tu red.',
  USE_CONVERSION: 'Para pasar un prospecto a cliente usa «Convertir en cliente».',
  ALREADY_CONVERTED: 'Este prospecto ya se convirtió en cliente.',
};
export const securityCodes = new Set(['UNAUTHORIZED', 'FORBIDDEN', 'INVALID_ORIGIN']);
// Custom (business) issues are already written in Spanish; Zod's built-in ones are not, so name the field instead.
export function issueMessage(issues: Issue[] | undefined, labels: Record<string, string> = {}) {
  const issue = issues?.[0];
  if (!issue) return errorMessages.INVALID_INPUT;
  if (issue.code === 'custom' && issue.message) return issue.message;
  const field = issue.path?.[0];
  return typeof field === 'string' && labels[field] ? `Revisa el campo «${labels[field]}».` : errorMessages.INVALID_INPUT;
}
export function messageFor(code: string) { return errorMessages[code] ?? 'No se pudo completar la operación.'; }
export function signalSecurity(code: string) {
  if (securityCodes.has(code) && typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('aj:security', { detail: { code } }));
}
export async function apiFetch<T = unknown>(url: string, init: RequestInit & { json?: unknown; labels?: Record<string, string> } = {}): Promise<T> {
  const { json, labels, headers, ...rest } = init;
  let response: Response;
  try {
    response = await fetch(url, { cache: 'no-store', ...rest, headers: { ...(json !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: json !== undefined ? JSON.stringify(json) : rest.body });
  } catch { throw new ApiError('NETWORK', 0, errorMessages.NETWORK); }
  const body = await response.json().catch(() => ({})) as { error?: string; issues?: Issue[] } & T;
  if (!response.ok) {
    const code = body.error ?? 'SERVICE_UNAVAILABLE';
    signalSecurity(code);
    throw new ApiError(code, response.status, code === 'INVALID_INPUT' ? issueMessage(body.issues, labels) : messageFor(code), body.issues ?? []);
  }
  // Refresh the visible module's KPIs after a successful business mutation, without resetting forms.
  if (typeof window !== 'undefined' && rest.method && !['GET','HEAD'].includes(rest.method.toUpperCase()) && /^\/api\/(crm|dossiers|policies|payments|documents|folders|products)(\/|$)/.test(url)) window.dispatchEvent(new CustomEvent('aj:metrics-changed'));
  return body;
}
