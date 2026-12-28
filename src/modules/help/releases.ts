import {matchesSearch} from '../smart-search';
import type { AccessRole } from '../../lib/access-policy';

export const changeKinds = { feature: 'Nueva función', improvement: 'Mejora', fix: 'Corrección' } as const;
export type ChangeKind = keyof typeof changeKinds;
export type ReleaseChange = { id: string; title: string; body: string; area: string; kind: ChangeKind; href: string; tour?: string; minRole?: AccessRole };
export type Release = { id: string; date: string; title: string; summary: string; changes: ReleaseChange[] };
// Editorial history, backed by the repository's commits. Add new releases here when shipping a feature;
// do not derive user-facing promises from commit messages or a third-party approval state at runtime.
export const releases: Release[] = [
  {
    id:'2026-12-27-crew', date:'2026-12-27', title:'Tu equipo de agentes',
    summary:'Prueba el agente de entregas con un ejemplo o una póliza a tu cargo.',
    changes:[
      {id:'pip-personal',title:'Correos de Pip con tu firma',body:'Revisa el destinatario, la vigencia, los pagos pendientes y los archivos antes de enviar. Prueba el ejemplo para ver los seguimientos de 7, 30 y 90 días sin contactar a nadie.',area:'Agentes',kind:'improvement',href:'/asistentes',minRole:'ADMIN'},
      {id:'crew-delivery',title:'Entregas y seguimientos por Gmail',body:'Consulta tus pendientes, selecciona los documentos revisados y prepara un correo nuevo o una respuesta en Gmail. Revisa y confirma cada envío. El piloto comparte un presupuesto de US$1.',area:'Agentes',kind:'feature',href:'/asistentes',minRole:'ADMIN'},
      {id:'crew-settings',title:'Personaliza tu equipo',body:'Elige nombre, avatar, tono y accesos por agente. Puedes preparar cuentas de aseguradoras. Los portales y los demás agentes del equipo siguen desactivados.',area:'Agentes',kind:'improvement',href:'/asistentes',minRole:'ADMIN'},
    ],
  },
  {
    id: '2026-12-27-gmail-format', date: '2026-12-27', title: 'Respuestas con formato y archivos en Gmail',
    summary: 'Prepara el correo y revisa su contenido y sus adjuntos desde la misma conversación.',
    changes: [
      { id: 'gmail-rich-replies', title: 'Formato, botones e imágenes en tus respuestas', body: 'Usa negrita, cursiva, listas, enlaces y botones. Puedes añadir imágenes dentro del mensaje y adjuntar archivos PDF e imágenes desde tu equipo.', area: 'Gmail', kind: 'improvement', href: '/gmail', minRole: 'ADMIN' },
      { id: 'gmail-reviewed-drafts', title: 'Borradores asistidos con documentos del expediente', body: 'Prepara un seguimiento, una entrega o el envío de recibos. El CRM ofrece los documentos revisados de pólizas a tu cargo que correspondan al destinatario. Tú revisas, confirmas los archivos y envías.', area: 'Gmail', kind: 'feature', href: '/gmail', minRole: 'ADMIN' },
    ],
  },
  {
    id: '2026-12-26-gmail-replies', date: '2026-12-26', title: 'Responde desde tu cuenta de Gmail',
    summary: 'Autoriza el envío y continúa una conversación desde su hilo en Sistema AJ.',
    changes: [
      { id: 'gmail-manual-replies', title: 'Respuesta manual desde Recibidos', body: 'Abre un correo, revisa el remitente y el destinatario, escribe y pulsa Enviar respuesta. Gmail registra la respuesta en Enviados y el CRM usa el hilo del mensaje original. Cada broker debe autorizar el envío con su propia cuenta.', area: 'Gmail', kind: 'feature', href: '/gmail', minRole: 'ADMIN' },
    ],
  },
  {
    id: '2026-12-26-dossier-home', date: '2026-12-26', title: 'Dossier e integraciones en Inicio',
    summary: 'El espacio de trabajo tiene dos variantes y reúne tus conexiones en un solo lugar.',
    changes: [
      { id: 'dossier-default', title: 'Dossier claro y oscuro', body: 'El tema predeterminado es Dossier claro. En Apariencia puedes elegir Dossier oscuro. El interruptor de modo oscuro cambia la paleta del diseño que estás usando y se conservan los temas que ya tenías guardados.', area: 'Interfaz', kind: 'improvement', href: '/' },
      { id: 'home-integration-summary', title: 'Tus integraciones de un vistazo', body: 'Inicio muestra el estado de conexión, correos de Recibidos, próximas citas y archivos recientes en la raíz de la carpeta vinculada de Drive. Usa Ver todo para abrir cada integración.', area: 'Inicio', kind: 'feature', href: '/' },
      { id: 'integration-sidebar', title: 'Accesos agrupados al pie del menú', body: 'Gmail, Calendar, Drive, WhatsApp y Conexiones se agrupan debajo de los módulos del CRM. En móvil los encontrarás en la sección Integraciones del menú Más.', area: 'Navegación', kind: 'improvement', href: '/conexiones' },
      { id: 'release-history-refresh', title: 'Novedades más fáciles de recorrer', body: 'El historial muestra primero las entregas recientes. Busca por módulo o filtra por tipo para abrir el cambio que te interesa.', area: 'Novedades', kind: 'improvement', href: '/novedades' },
    ],
  },
  {
    id: '2026-12-26-gmail', date: '2026-12-26', title: 'Gmail dentro de Sistema AJ',
    summary: 'Consulta los correos de tu cuenta de Google en una bandeja privada de solo lectura.',
    changes: [
      { id: 'gmail-private-inbox', title: 'Conecta y busca en tus Recibidos', body: 'Autoriza tu propia cuenta de Google para leer y buscar mensajes de Recibidos. El acceso está limitado a tu bandeja y conserva el estado de lectura en Gmail. Mientras Google esté en modo de prueba, la autorización caduca a los siete días.', area: 'Gmail', kind: 'feature', href: '/gmail', minRole: 'ADMIN' },
      { id: 'gmail-clean-reader', title: 'Mensajes legibles y el icono oficial de Gmail', body: 'El lector presenta el contenido en texto, limpia los espacios excesivos y conserva la separación entre párrafos. La opción Abrir original en Gmail lleva a la versión con formato.', area: 'Gmail', kind: 'fix', href: '/gmail', minRole: 'ADMIN' },
    ],
  },
  {
    id: '2026-12-26-client-explorer', date: '2026-12-26', title: 'Expedientes organizados como carpetas',
    summary: 'El expediente reúne las secciones del cliente en un panel lateral y abre los archivos dentro de la misma pantalla.',
    changes: [
      { id: 'client-folder-tree', title: 'Busca y navega el árbol del expediente', body: 'Recorre las secciones del cliente desde el árbol de carpetas y filtra el árbol sin salir de su expediente. En pantallas pequeñas puedes abrir la navegación cuando la necesites.', area: 'Clientes', kind: 'improvement', href: '/crm/clientes?view=dossiers' },
      { id: 'client-inline-documents', title: 'Documentos y recibos en su contexto', body: 'Consulta los documentos del cliente en el expediente y vuelve a la sección de pagos desde la que estabas trabajando.', area: 'Documentos', kind: 'improvement', href: '/crm/clientes?view=dossiers' },
    ],
  },
  {
    id: '2026-12-26-crm-performance', date: '2026-12-26', title: 'Menos consultas repetidas',
    summary: 'Inicio, avisos y búsquedas reutilizan resultados cuando vuelves a consultar lo mismo.',
    changes: [
      { id: 'crm-cache-summary', title: 'Consultas más ligeras en Inicio, avisos y búsqueda', body: 'El CRM evita repetir consultas recientes y mantiene los permisos de cada cuenta. Si la memoria caché no está disponible, consulta Supabase directamente.', area: 'Rendimiento', kind: 'improvement', href: '/' },
      { id: 'dashboard-status-colors', title: 'Indicadores con color y significado', body: 'Las variaciones, los vencimientos y las tareas próximas se distinguen por color, texto e icono para identificar qué requiere atención.', area: 'Inicio', kind: 'improvement', href: '/' },
      { id: 'document-short-page-counts', title: 'Lectura de documentos más estable', body: 'Se corrigió la lectura de documentos con la conexión de producción y se redujeron los conteos adicionales en listados cortos.', area: 'Documentos', kind: 'fix', href: '/crm/documentos' },
    ],
  },
  {
    id: '2026-12-26-calendar-access', date: '2026-12-26', title: 'Acceso y sincronización de calendarios',
    summary: 'La agenda conserva las fuentes disponibles si una conexión necesita atención.',
    changes: [
      { id: 'calendar-reconnect-action', title: 'Reconecta Google Calendar desde la agenda', body: 'Si Google rechaza el calendario principal, puedes volver a autorizarlo desde la agenda. Los calendarios compartidos que siguen accesibles permanecen visibles.', area: 'Agenda', kind: 'fix', href: '/agenda' },
    ],
  },
  {
    id: '2026-12-24-dossier-calendar', date: '2026-12-24', title: 'Agenda del equipo y acceso con Google',
    summary: 'El calendario y los módulos adoptan Dossier, y puedes recuperar tu perfil habitual al entrar.',
    changes: [
      { id: 'team-calendar-board', title: 'Vistas de mes y semana en la agenda', body: 'Revisa citas, actividades y vencimientos en el calendario. El superadmin puede combinar las agendas del CRM y los calendarios de Google que el equipo ya le haya compartido.', area: 'Agenda', kind: 'improvement', href: '/agenda' },
      { id: 'remember-google-profile', title: 'Recuerda tu perfil de Google en este navegador', body: 'Si eliges recordar tu perfil, se muestra como acceso rápido al volver al inicio de sesión. Google sigue validando tu cuenta.', area: 'Acceso', kind: 'improvement', href: '/login' },
    ],
  },
  {
    id: '2026-12-04-background-traffic', date: '2026-12-04', title: 'Menos actividad en segundo plano',
    summary: 'El CRM reduce las consultas automáticas cuando una pantalla o integración no las necesita.',
    changes: [
      { id: 'background-notification-queries', title: 'Avisos con menos comprobaciones repetidas', body: 'La comprobación de avisos ha reducido las solicitudes en segundo plano, especialmente cuando la pestaña no está visible.', area: 'Notificaciones', kind: 'improvement', href: '/' },
      { id: 'whatsapp-paused', title: 'WhatsApp permanece en pausa', body: 'La bandeja muestra su estado y suspende las consultas y los envíos mientras la integración está deshabilitada.', area: 'WhatsApp', kind: 'improvement', href: '/whatsapp' },
    ],
  },
  {
    id: '2026-11-25-optional-payment-evidence', date: '2026-11-25', title: 'Confirma pagos aunque falte el comprobante',
    summary: 'El expediente conserva la confirmación y la fecha efectiva del pago.',
    changes: [
      { id: 'optional-payment-evidence', title: 'Adjuntar comprobante es opcional', body: 'Si ya verificaste que el pago se recibió, marca la confirmación y registra la fecha efectiva. Añade una referencia o un comprobante cuando los tengas.', area: 'Pagos', kind: 'improvement', href: '/crm/pagos', minRole: 'ADMIN', tour: 'funcion:finanzas' },
    ],
  },
 {id:'2026-11-12-workflow-boards',date:'2026-11-12',title:'Etapas claras para cada caso',summary:'Seguimiento visual de siniestros y nuevas etapas comerciales.',changes:[
 {id:'claim-board',title:'Siniestros en un tablero con colores',body:'Sigue los casos de Autos por reparación y entrega o por pago de daños. Cambia entre tablero y lista. Los casos terminados dejan de generar avisos de seguimiento.',area:'Siniestros',kind:'feature',href:'/crm/siniestros'},
 {id:'prospect-issuance',title:'De la documentación a la emisión',body:'Documentación recibida permite solicitar emisión o pasar a Emitida. Da seguimiento a información adicional, reenvío y firma. Los datos y etapas anteriores se conservan.',area:'Prospectos',kind:'improvement',href:'/crm/prospectos'}]},
  {id:'2026-11-10-shared-referrals',date:'2026-11-10',title:'Más oportunidades entre asesores',summary:'Todos los ramos habilitados para Ale y Joel, con responsables por oportunidad.',changes:[
    {id:'shared-broker-referrals',title:'Refiere a tu cliente al otro asesor',body:'Desde Prospectos, elige un cliente existente, selecciona el seguro de interés y asigna al otro broker como responsable. La oportunidad conserva el expediente y aparece en el seguimiento compartido. Ambos pueden trabajar todos los ramos; sus bandejas de WhatsApp siguen siendo individuales.',area:'Prospectos',kind:'improvement',href:'/crm/prospectos',minRole:'ADMIN'},
    {id:'preferred-broker-line',title:'Tu seguro habitual sigue seleccionado',body:'Joel abre las nuevas oportunidades en Autos y Ale en Gastos Médicos, aunque ambos tengan todos los ramos habilitados. El superadmin puede cambiar ese valor en Áreas de trabajo.',area:'Usuarios',kind:'improvement',href:'/usuarios',minRole:'SUPERADMIN'},
  ]},
  {id:'2026-11-10-broker-areas',date:'2026-11-10',title:'Prospectos de Autos y operación por ramo',summary:'Cada asesor trabaja con los datos y operaciones de su especialidad.',changes:[
    {id:'auto-prospect',title:'Una ficha propia para Autos',body:'Captura nombre, sexo, edad, código postal, vehículo, periodicidad y medio de pago por separado, además de notas. Las preguntas médicas se reservan para Gastos Médicos. El seguimiento incorpora Información recibida, Propuesta enviada y Documentación; Comparativo se conserva como etapa histórica.',area:'Prospectos',kind:'feature',href:'/crm/prospectos',minRole:'ADMIN'},
    {id:'existing-client-opportunity',title:'Otra oportunidad, el mismo expediente',body:'Selecciona un cliente existente para iniciar otra contratación. Al registrar su póliza se conserva su expediente, sus documentos y sus datos de contacto; no se duplica al cliente.',area:'Clientes',kind:'improvement',href:'/crm/prospectos',minRole:'ADMIN'},
    {id:'broker-operation-areas',title:'Operaciones según el área del asesor',body:'El superadmin configura los ramos de cada cuenta. Clientes y catálogo se comparten; pólizas, prospectos, pagos, renovaciones y trámites respetan sus áreas, también en búsquedas y conexiones MCP.',area:'Usuarios',kind:'feature',href:'/usuarios',minRole:'SUPERADMIN'},
  ]},
  {id:'2026-11-09-operation',date:'2026-11-09',title:'Expedientes y calendarios listos para operar',summary:'Pendientes visibles y cambios que mantienen sus relaciones.',changes:[
    {id:'review-queue',title:'Todo lo que falta, en Por revisar',body:'Administradores y superadmin tienen una cola con pólizas sin producto o responsable, productos por asignar, calendarios por conciliar y renovaciones marcadas sin nueva vigencia. Busca, filtra desde los contadores y abre el registro correspondiente.',area:'Expedientes',kind:'feature',href:'/revision',minRole:'ADMIN',tour:'funcion:revision'},
    {id:'reviewed-schedule',title:'Ajusta todos los recibos juntos',body:'Edita el calendario completo desde el expediente. Los pagos confirmados conservan fechas, importes, referencias y comprobantes. Los pendientes retirados se archivan; los nuevos quedan pendientes. Se comprueban moneda, prima, vigencia y cambios simultáneos.',area:'Pagos',kind:'improvement',href:'/crm/pagos',minRole:'ADMIN',tour:'funcion:calendario-revisado'},
    {id:'coherent-followups',title:'Seguimientos y renovaciones conectados',body:'Cambiar el responsable de la póliza reasigna sus tareas automáticas pendientes y conserva las manuales y terminadas. La renovación se cierra desde su preparación o al vincular la nueva vigencia; el listado lleva al expediente para completar ese flujo.',area:'Renovaciones',kind:'fix',href:'/crm/renovaciones',minRole:'ADMIN'},
  ]},
  { id: '2026-11-09-smart-search', date: '2026-11-09', title: 'Encuentra los registros aunque cambie el formato', summary: 'Búsqueda compartida por nombre, póliza y datos del expediente.', changes: [{ id: 'smart-search', title: 'Busca sin preocuparte por comas, acentos o guiones', body: 'Los buscadores del CRM comparan las palabras en cualquier orden y toleran mayúsculas, acentos y separadores. Busca un expediente por su póliza o combina nombre y número. El buscador global incorpora aseguradoras, trámites, avisos, tus eventos y tus conversaciones, y accesos a las secciones. Conserva permisos, filtros y ceros iniciales; no adivina números ni modifica datos.', area: 'Búsqueda', kind: 'improvement', href: '/crm/polizas' }] },
  { id: '2026-11-09-policy-catalog', date: '2026-11-09', title: 'Pólizas conectadas al catálogo', summary: 'Aseguradora y producto con búsqueda y selección relacionada.', changes: [{ id: 'policy-dependent-catalog', title: 'Elige la aseguradora y encuentra su producto', body: 'La edición y el alta de pólizas comparten selectores con búsqueda. Elegir una aseguradora filtra sus productos; elegir un producto completa aseguradora y responsable. Los datos históricos se conservan y pueden vincularse al catálogo o capturarse según la carátula. Trámites explica las pólizas compatibles sin mostrar un selector vacío.', area: 'Pólizas', kind: 'improvement', href: '/crm/polizas', minRole: 'ADMIN' }] },
  { id: '2026-11-05-drive-search', date: '2026-11-05', title: 'Encuentra tus comprobantes en Drive', summary: 'Busca carpetas y archivos sin recorrer página por página.', changes: [{ id: 'drive-name-search', title: 'Buscador de carpetas y archivos', body: 'Busca por nombre en todas las páginas de la carpeta abierta. Escribe el nombre del cliente para encontrar su carpeta y busca dentro de ella el comprobante. Cargar más conserva los resultados anteriores. Disponible en Documentos y al elegir un comprobante de pago.', area: 'Documentos', kind: 'improvement', href: '/crm/documentos', minRole: 'ADMIN' }] },
  { id: '2026-11-04-calendar-payments', date: '2026-11-04', title: 'Calendario de pagos por cliente', summary: 'Los recibos pendientes también aparecen en el Google Calendar de su broker.', changes: [{ id: 'calendar-payment-events', title: 'Un evento por recibo pendiente', body: 'Sincroniza pagos y renovaciones desde Mi agenda. Cada recibo muestra vencimiento, importe, moneda y un enlace directo al expediente. Los recibos vencidos conservan su fecha original; al confirmar el pago, archivar el recibo o reasignar la póliza, el evento se retira del calendario anterior en la próxima sincronización. Se actualiza al abrir la agenda y diariamente.', area: 'Agenda', kind: 'feature', href: '/agenda', minRole: 'ADMIN' }] },
  { id: '2026-11-04-mcp-consent-upgrade', date: '2026-11-04', title: 'Mantener la conexión desde AJ', summary: 'Activa la renovación del acceso directamente al conectar tu chat.', changes: [{ id: 'mcp-direct-persistence', title: 'Resolver una conexión temporal', body: 'Si tu chat solicita acceso temporal, pulsa Mantener la conexión en AJ y autoriza el permiso en el siguiente paso. Se conservan la cuenta y los permisos solicitados. Puedes elegir acceso temporal o retirar la conexión desde el CRM.', area: 'Conexiones', kind: 'fix', href: '/conexiones' }] },
  { id: '2026-11-03-calendar-renewals', date: '2026-11-03', title: 'Renovaciones en tu Google Calendar', summary: 'Las pólizas asignadas a cada broker aparecen en su calendario conectado.', changes: [{ id: 'calendar-renewals', title: 'Un evento por renovación', body: 'Al conectar Google y abrir Mi agenda se crean eventos de día completo para los próximos vencimientos. Cada evento abre el expediente. La sincronización diaria actualiza fechas y retira eventos de pólizas renovadas, canceladas o reasignadas, sin duplicar citas. Los correos conservan su configuración.', area: 'Agenda', kind: 'feature', href: '/agenda', minRole: 'ADMIN' }] },
  {id:'2026-11-03-drive-documents',date:'2026-11-03',title:'Drive en tus documentos y pagos',summary:'Explora la carpeta conectada y vincula comprobantes sin volver a subirlos.',changes:[{id:'drive-payment-evidence',title:'Documentos y comprobantes desde Drive',body:'Documentos incorpora Google Drive con carpetas y miniaturas disponibles. Al confirmar un pago puedes elegir un PDF o imagen de la carpeta conectada y vincularlo al expediente. Se comprueba tu acceso y se conserva la referencia del pago.',area:'Documentos',kind:'improvement',href:'/crm/documentos',minRole:'ADMIN',tour:'funcion:drive'}]},
  {id:'2026-11-03-payment-navigation',date:'2026-11-03',title:'Del recibo a la confirmación del pago',summary:'Un siguiente paso claro para continuar en el expediente correcto.',changes:[{id:'payment-dossier-shortcut',title:'Ir a confirmar pago',body:'Al elegir Pagado, el editor explica cómo continuar y abre la sección de pagos de la póliza guardada, con el recibo resaltado. Si editaste datos, te avisa antes de salir. La fecha efectiva y la confirmación quedan en el expediente. Puedes añadir referencia y comprobante si los tienes.',area:'Pagos',kind:'improvement',href:'/crm/pagos',minRole:'ADMIN',tour:'funcion:finanzas'}]},
  {id:'2026-11-02-mcp-persistence',date:'2026-11-02',title:'Mantener la conexión con tu chat',summary:'Autorización de renovación y estado claro de tus conexiones.',changes:[{id:'mcp-refresh-access',title:'Una autorización para renovar el acceso',body:'Solicita Mantener la conexión entre sesiones desde el chat y conserva tus permisos anteriores. Conexiones distingue acceso temporal, renovación autorizada y credencial vigente. Cada persona debe autorizar el permiso adicional; las consultas, propuestas y revocación conservan sus controles.',area:'Conexiones',kind:'fix',href:'/conexiones',tour:'funcion:conexiones'}]},
  {id:'2026-10-31-whatsapp-assistance',date:'2026-10-31',title:'Preparar la atención de WhatsApp',summary:'Motivos sugeridos y pruebas con casos ficticios antes de conectar los números reales.',changes:[{id:'whatsapp-routing',title:'Orientación y borradores en tu bandeja',body:'Identifica posibles ventas, renovaciones, pagos, siniestros y solicitudes administrativas mediante reglas. Revisa urgencias y multimedia con una persona; lleva un borrador al redactor sin sustituir lo que ya escribiste. La simulación no guarda datos ni envía mensajes. Todavía no ejecuta agentes de IA.',area:'WhatsApp',kind:'feature',href:'/whatsapp',tour:'funcion:atencion-whatsapp',minRole:'ADMIN'}]},
  {id:'2026-10-29-insurers',date:'2026-10-29',title:'Catálogo por aseguradora',summary:'Compañías con perfil propio y productos con su administrador responsable.',changes:[{id:'product-default-image',title:'Los productos heredan la imagen de la aseguradora',body:'Los productos sin imagen propia usan la de su compañía. Puedes personalizar uno y volver a la imagen por defecto desde su editor, sin afectar a los demás productos.',area:'Productos',kind:'improvement',href:'/crm/productos'},
    {id:'insurer-existing-images',title:'Tus imágenes existentes también aparecen en las aseguradoras',body:'Si no hay imagen propia, la tarjeta reutiliza la de un producto activo de esa compañía. Los originales permanecen en sus productos; puedes reemplazar la imagen o quitarla desde el perfil.',area:'Productos',kind:'improvement',href:'/crm/productos'},
    {id:'insurer-profiles',title:'Una tarjeta por aseguradora',body:'Abre la compañía para consultar sus productos. Desde los tres puntos o con clic derecho puedes editar la imagen y descripción. Crear un producto con una compañía nueva prepara también su perfil; el ramo y responsable corresponden a cada producto.',area:'Productos',kind:'feature',href:'/crm/productos',tour:'funcion:aseguradoras'}]},
  {id:'2026-10-29-ui',date:'2026-10-29',title:'Acciones claras y diálogos del CRM',summary:'Iconos congruentes y una presentación compartida para formularios y confirmaciones.',changes:[
    {id:'action-icons',title:'Cada acción con su icono',body:'Editar utiliza el lápiz, consultar el ojo, crear el signo más y el editor de correo muestra viñetas reales para las listas. Se alinearon acciones de guardado, navegación, cuenta y buscador.',area:'Interfaz',kind:'improvement',href:'/crm/prospectos'},
    {id:'styled-selects',title:'Desplegables con diseño propio',body:'Los selectores de módulos, filtros y formularios comparten opciones estilizadas, selección visible y estados deshabilitados. Funcionan con teclado y dentro de ventanas en móvil, sin el menú nativo del navegador.',area:'Interfaz',kind:'improvement',href:'/avisos?tab=plantillas'},
    {id:'shared-dialogs',title:'Ventanas más claras',body:'Cabeceras con contexto, campos y botones uniformes, fondo separado y confirmaciones destructivas diferenciadas. En móvil se adaptan a la pantalla; los formularios largos se desplazan conservando sus acciones.',area:'Interfaz',kind:'improvement',href:'/crm/prospectos'},
  ]},
  {id:'2026-10-29-email',date:'2026-10-29',title:'Correos con formato y plantillas personales',summary:'Variables visuales, tiempos por asesor y envío individual revisado.',changes:[
    {id:'email-catalog',title:'Mis plantillas, con variables en chips',body:'Crea plantillas propias o parte de los textos sugeridos. Elige una predeterminada por tipo y utiliza formato, listas y enlaces HTTPS. Las ediciones simultáneas se comprueban antes de guardar.',area:'Correos',kind:'feature',href:'/avisos?tab=plantillas',tour:'funcion:correos',minRole:'ADMIN'},
    {id:'email-editor-clean',title:'Un editor más limpio',body:'Los datos se insertan desde un menú, con etiquetas discretas dentro del texto. La barra inferior reúne el formato con iconos y las opciones secundarias quedan en los tres puntos.',area:'Correos',kind:'improvement',href:'/avisos?tab=plantillas',tour:'funcion:correos',minRole:'ADMIN'},
    {id:'email-schedule',title:'Mis tiempos de aviso',body:'Configura anticipación de renovaciones y recibos, y frecuencia de siniestros, para las pólizas a tu cargo. Se reevaluarán pendientes sin reenviar los ya atendidos; el envío al cliente sigue siendo manual.',area:'Avisos',kind:'improvement',href:'/avisos?tab=plantillas',minRole:'ADMIN'},
    {id:'manual-mail',title:'Escribir a un cliente desde su expediente',body:'Elige una plantilla y los datos de póliza o recibo, revisa la vista previa y envía. Las variables sin resolver bloquean el envío y los adjuntos conservan su revisión documental.',area:'Clientes',kind:'improvement',href:'/crm/clientes'},
  ]},

  {id:'2026-10-29-drive',date:'2026-10-29',title:'El expediente se conecta con Drive',summary:'Referencias privadas y anticipación personal de renovaciones.',changes:[
    {id:'drive-references',title:'Originales en Drive, referencias en AJ',body:'Cada asesor autoriza su cuenta y explora la carpeta elegida. Vincula archivos al expediente, sin copias a R2 ni cambios de permisos. La primera versión consulta metadatos y abre el original en Google.',area:'Documentos',kind:'feature',href:'/drive',tour:'funcion:drive',minRole:'ADMIN'},
    {id:'renewal-lead-days',title:'Anticipación del resumen interno',body:'Configura hasta cinco anticipaciones entre 1 y 180 días en Preferencias → Notificaciones. Se reutiliza el resumen diario del equipo y no cambia los avisos al cliente.',area:'Renovaciones',kind:'improvement',href:'/crm/polizas',minRole:'ADMIN'},
  ]},

  {id:'2026-10-29-delivery',date:'2026-10-29',title:'Entregas revisadas y comparación técnica',summary:'Clasificación de adjuntos y datos técnicos de renovación bajo revisión humana.',changes:[
    {id:'reviewed-delivery',title:'Revisar antes de entregar',body:'Clasifica carátulas y recibos de cada póliza antes de adjuntarlos. El envío exige verificar identidad y autorización de los destinatarios; los demás archivos quedan internos.',area:'Documentos',kind:'improvement',href:'/crm/documentos',minRole:'ADMIN'},
    {id:'renewal-follow-up',title:'Renovación con próxima tarea',body:'Registra solicitud, propuesta recibida, revisión, comunicación y seguimiento. Reprograma una sola actividad del responsable y consulta el historial. Registrar la nueva vigencia cierra el seguimiento sin alterar recibos históricos.',area:'Renovaciones',kind:'improvement',href:'/crm/polizas',tour:'funcion:renovacion-preparada',minRole:'ADMIN'},
    {id:'technical-renewal',title:'Comparativo con condiciones técnicas',body:'Añade deducible, coaseguro, suma asegurada y cambios relevantes, con referencia a los documentos. Los datos pendientes no se deducen del precio.',area:'Renovaciones',kind:'improvement',href:'/crm/polizas',tour:'funcion:renovacion-preparada',minRole:'ADMIN'},
  ]},
  {id:'2026-10-29-brokers',date:'2026-10-29',title:'Atención propia y preparación de renovaciones',summary:'Canales privados, captura revisada y recursos para el equipo.',changes:[
    {id:'broker-private-inbox',title:'Una bandeja por broker',body:'Los canales asignados determinan las conversaciones que puedes consultar y responder. Configurar responsables no concede acceso global al contenido.',area:'WhatsApp',kind:'feature',href:'/whatsapp',tour:'funcion:brokers'},
    {id:'renewal-preparation',title:'Comparar antes de comunicar',body:'Prepara dos carátulas, primas comparables y un resumen editable. Los avisos son internos; la comunicación al cliente sigue bajo revisión humana.',area:'Renovaciones',kind:'feature',href:'/crm/polizas',tour:'funcion:renovacion-preparada',minRole:'ADMIN'},
    {id:'policy-extraction',title:'Captura desde carátulas',body:'Con tu proveedor de IA configurado, lee PDF o imágenes y revisa datos y evidencia antes de llenar el formulario. El documento se adjunta al guardar.',area:'Pólizas',kind:'feature',href:'/crm/clientes/nuevo',tour:'funcion:caratula',minRole:'ADMIN'},
    {id:'complete-policy-number',title:'Número completo y moneda original',body:'La lectura conserva prefijos, ceros y separadores. Los datos inciertos quedan pendientes y UDI requiere revisión especializada.',area:'Pólizas',kind:'improvement',href:'/crm/polizas'},
    {id:'resource-library',title:'Recursos del equipo y para clientes',body:'Organiza enlaces por categoría y aseguradora. Solo los recursos públicos y revisados aparecen en el catálogo compartible.',area:'Recursos',kind:'feature',href:'/recursos',tour:'funcion:recursos'},
    {id:'proposal-lifecycle',title:'Propuesto no significa guardado',body:'Las tarjetas distinguen revisión pendiente, aplicación y verificación del registro. El chat consulta el estado sin volver a preparar el cambio.',area:'Conexiones',kind:'improvement',href:'/conexiones',tour:'funcion:conexiones'},
  ]},
  {id:'2026-10-28-mcp-permissions',date:'2026-10-28',title:'Permisos de cambios desde tu chat',summary:'La conexión puede solicitar autorización adicional al preparar una acción.',changes:[
    {id:'mcp-incremental-access',title:'Ampliar una conexión de consulta',body:'Actualiza las herramientas del complemento y pide al chat solicitar permiso para preparar cambios. El CRM muestra los permisos adicionales para autorizarlos. Las cuentas administradoras conservan su rol y cada propuesta sigue confirmándose en el CRM.',area:'Conexiones',kind:'fix',href:'/conexiones',tour:'funcion:conexiones',minRole:'ADMIN'},
  ]},
  {id:'2026-10-28-oauth-query',date:'2026-10-28',title:'Conexión del chat sin interrupciones',summary:'Corregida la lectura del enlace de autorización.',changes:[
    {id:'mcp-consent-query-fix',title:'Pantalla de permisos del MCP corregida',body:'La autorización conserva los parámetros repetidos de la firma del proveedor. Las solicitudes inválidas muestran cómo reiniciar la conexión; la firma, vigencia, sesión y permisos siguen verificándose.',area:'Conexiones',kind:'fix',href:'/conexiones',tour:'funcion:conexiones'},
  ]},
  {id:'2026-10-28-pago-unico',date:'2026-10-28',title:'Un recibo para el pago único',summary:'El calendario del alta se reemplaza solo después de confirmarlo.',changes:[
    {id:'single-receipt-confirmation',title:'Cambiar a pago único con aviso',body:'Al elegir Pago único, confirma si quieres reemplazar los recibos del borrador por uno con la prima total. Cancelar conserva la periodicidad, fechas e importes anteriores. También se avisa antes de regenerar un calendario editado.',area:'Pagos',kind:'fix',href:'/crm/clientes/nuevo',minRole:'ADMIN',tour:'modulo:nuevo-expediente'},
  ]},
  {id:'2026-10-28-importaciones',date:'2026-10-28',title:'De una lista al expediente',summary:'Importaciones revisadas y fichas preparadas desde tu chat.',changes:[
    {id:'contact-import-review',title:'Importar prospectos y clientes por lotes',body:'Excel, CSV o filas preparadas por el chat, hasta 500 contactos por revisión. Relaciona columnas, detecta coincidencias, corrige filas y guarda solo los nuevos seleccionados, con reporte privado. No se crean pólizas ni cobros.',area:'Clientes',kind:'feature',href:'/importaciones',tour:'funcion:importaciones',minRole:'ADMIN'},
    {id:'mcp-client-intake',title:'Preparar formularios desde el MCP',body:'Consulta el estado de una ficha y prepara un borrador o enlace por cliente. Confirmas en el CRM; el enlace y código se muestran allí para compartirlos. El asistente respeta al responsable y no obtiene consentimiento en nombre del cliente.',area:'Conexiones',kind:'feature',href:'/conexiones',tour:'funcion:ficha-mcp',minRole:'ADMIN'},
  ]},
  {id:'2026-10-28-navegacion',date:'2026-10-28',title:'Un menú más ligero',summary:'Los accesos de cada día a la vista; el resto, en Más.',changes:[
    {id:'navigation-overflow',title:'Lo esencial y un botón Más',body:'Resumen, WhatsApp, agenda, prospectos, clientes, pólizas, pagos y documentos quedan visibles. Los demás módulos y accesos se reúnen en un menú de tres puntos con navegación por teclado y permisos por rol.',area:'Interfaz',kind:'improvement',href:'/',tour:'componente:navegacion'},
  ]},
  {id:'2026-10-28-conexiones',date:'2026-10-28',title:'Sistema AJ desde tu asistente',summary:'Conexiones personales, resultados compactos y propuestas revisadas.',changes:[
    {id:'mcp-personal',title:'Conexión MCP personal',body:'Prepara la conexión de ChatGPT o Claude con tu cuenta Google del CRM. Elige los permisos y revoca el acceso desde Conexiones. Su uso depende de las funciones de tu aplicación y plan.',area:'Conexiones',kind:'feature',href:'/conexiones',tour:'funcion:conexiones'},
    {id:'mcp-proposals',title:'Datos y archivos con revisión',body:'Consulta registros administrativos, propone altas, ediciones y organización de documentos. Las propuestas vencen a los quince minutos y se confirman en el CRM; eliminar exige Superadmin. Los datos médicos y bancarios quedan fuera de la consulta general.',area:'Conexiones',kind:'feature',href:'/conexiones',tour:'funcion:conexiones'},
    {id:'mcp-cards',title:'Tarjetas dentro del chat',body:'Vistas compactas de expedientes, resultados y propuestas en aplicaciones compatibles con MCP Apps, con alternativa de texto breve.',area:'Conexiones',kind:'feature',href:'/conexiones',tour:'funcion:conexiones'},
  ]},
  {id:'2026-10-27-tramites',date:'2026-10-27',title:'Un trámite, del expediente al endoso',summary:'Primer piloto de cambios administrativos GMM individual MetLife, con revisión y seguimiento.',changes:[
    {id:'procedures-pilot',title:'Trámites por cliente y póliza',body:'Prepara cambios de domicilio o RFC en GMM individual MetLife, reutiliza datos de la ficha aprobada y confirma quién es el contratante. Las pólizas conservan sus datos actuales.',area:'Trámites',kind:'feature',href:'/tramites',tour:'funcion:tramites',minRole:'ADMIN'},
    {id:'procedures-pdf',title:'Borrador PDF y documentos faltantes',body:'Después de revisar los datos, prepara la solicitud sobre el formato IG-2-020 VER. 11 con sus dos páginas originales y una portada de pendientes. Firmas y autorizaciones quedan sin completar.',area:'Trámites',kind:'feature',href:'/tramites',tour:'funcion:tramites',minRole:'ADMIN'},
    {id:'procedures-followup',title:'Firma, presentación y endoso con evidencia',body:'Vincula documentos del expediente, registra la presentación real y su folio, y conserva revisiones hasta el endoso recibido. Programa el seguimiento en Actividades. Ninguna etapa envía documentos a la aseguradora.',area:'Trámites',kind:'feature',href:'/tramites',tour:'funcion:tramites',minRole:'ADMIN'},
  ]},
  { id: '2026-10-27-novedades', date: '2026-10-27', title: 'Un espacio para descubrir lo nuevo', summary: 'El historial de Sistema AJ y recorridos para aprender dentro de tu trabajo.', changes: [
    { id: 'changelog', title: 'Novedades de Sistema AJ', body: 'Consulta las funciones publicadas por fecha, busca un cambio y filtra novedades, mejoras o correcciones. Cada función tiene un acceso a su pantalla.', area: 'Ayuda', kind: 'feature', href: '/novedades', tour: 'modulo:novedades' },
    { id: 'feature-guides', title: 'Aprende las funciones nuevas paso a paso', body: 'Tarjetas de descubrimiento y recorridos sobre los controles reales. Puedes cerrarlos y repetirlos desde Novedades o el Centro de ayuda; un recorrido no crea ni envía datos.', area: 'Ayuda', kind: 'improvement', href: '/novedades', tour: 'funcion:ficha-cliente', minRole: 'ADMIN' },
  ] },
  { id: '2026-10-27-fichas', date: '2026-10-27', title: 'La ficha del cliente, lista para compartir', summary: 'Recoge la información una vez y revísala dentro del expediente.', changes: [
    { id: 'intake-external', title: 'Formulario externo por cliente', body: 'Comparte por WhatsApp un enlace con código, válido durante siete días. El cliente puede completar su ficha desde el celular sin crear una cuenta.', area: 'Clientes', kind: 'feature', href: '/crm/clientes?view=dossiers', tour: 'funcion:ficha-cliente', minRole: 'ADMIN' },
    { id: 'intake-manual', title: 'Captura manual y una misma ficha', body: 'El asesor también puede capturar los datos en el expediente. Las nuevas respuestas conservan un historial sin duplicar al cliente.', area: 'Clientes', kind: 'feature', href: '/crm/clientes?view=dossiers', tour: 'funcion:ficha-cliente', minRole: 'ADMIN' },
    { id: 'intake-review', title: 'Revisión antes de incorporar cambios', body: 'Las fichas recibidas aparecen como pendientes. Revisa la información y elige qué nombre, correo, teléfono o RFC incorporar; las respuestas no cambian las pólizas.', area: 'Clientes', kind: 'feature', href: '/crm/clientes?view=dossiers', tour: 'funcion:ficha-cliente', minRole: 'ADMIN' },
    { id: 'intake-draft', title: 'Borradores administrativos con el asistente', body: 'Primer contacto y Siniestros pueden proponer nombre y contacto confirmados. Una persona confirma el borrador; la herramienta no obtiene consentimiento ni activa respuestas automáticas por WhatsApp.', area: 'Asistentes', kind: 'improvement', href: '/asistentes', minRole: 'SUPERADMIN' },
  ] },
  { id: '2026-10-26-finanzas', date: '2026-10-26', title: 'Vigencias, pagos y renovaciones en orden', summary: 'Más control desde el expediente, conservando los registros existentes.', changes: [
    { id: 'payment-calendar', title: 'Calendarios de recibos revisados', body: 'Prepara y revisa las fechas y montos de cada póliza antes de guardar su calendario de pagos. Los datos existentes se comprueban antes de aplicar cambios.', area: 'Pagos', kind: 'feature', href: '/crm/clientes?view=dossiers', tour: 'funcion:finanzas', minRole: 'ADMIN' },
    { id: 'linked-renewal', title: 'Renovaciones vinculadas a la póliza', body: 'Prepara la nueva vigencia y su calendario desde el expediente, manteniendo la relación con la póliza que se renueva.', area: 'Renovaciones', kind: 'feature', href: '/crm/clientes?view=dossiers', tour: 'funcion:finanzas', minRole: 'ADMIN' },
  ] },
  { id: '2026-10-22-whatsapp', date: '2026-10-22', title: 'WhatsApp dentro del CRM', summary: 'Conversaciones privadas y respuestas bajo control del equipo.', changes: [
    { id: 'whatsapp-inbox', title: 'Bandeja de WhatsApp y respuesta manual', body: 'Consulta los mensajes recibidos, busca contactos, responde desde la cuenta configurada y marca las conversaciones resueltas. El envío requiere una conexión vigente y las condiciones de Meta.', area: 'WhatsApp', kind: 'feature', href: '/whatsapp', tour: 'modulo:whatsapp' },
    { id: 'whatsapp-diagnostics', title: 'Errores de envío más claros', body: 'La bandeja distingue problemas de token, permisos, destinatarios de prueba y ventana de atención para saber qué revisar antes de reintentar.', area: 'WhatsApp', kind: 'improvement', href: '/whatsapp', tour: 'modulo:whatsapp' },
    { id: 'brand-icons', title: 'Íconos de WhatsApp y Google Calendar', body: 'Los accesos a estos servicios usan sus íconos de marca para reconocerlos más fácilmente.', area: 'Interfaz', kind: 'improvement', href: '/agenda', tour: 'modulo:agenda' },
    { id: 'mexico-phone', title: 'Formato de teléfonos de México', body: 'Los contactos mexicanos se muestran en formato internacional actual, conservando el identificador recibido de Meta cuando se necesita para responder.', area: 'WhatsApp', kind: 'fix', href: '/whatsapp' },
    { id: 'legal-pages', title: 'Privacidad, condiciones y eliminación de datos', body: 'Páginas públicas con el contacto de AJ, el uso de la información y las instrucciones para solicitar su eliminación.', area: 'Acceso', kind: 'feature', href: '/privacidad' },
  ] },
  { id: '2026-10-14-acompanamiento', date: '2026-10-14', title: 'Acompañamiento y comunicación', summary: 'Correos, avisos y herramientas para apoyar la Ruta AJ.', changes: [
    { id: 'resend', title: 'Correos desde el expediente', body: 'Prepara bienvenida y documentos con adjuntos, revisa el mensaje antes de enviarlo y consulta su historial. El envío usa la configuración de correo del proyecto.', area: 'Correos', kind: 'feature', href: '/crm/clientes?view=dossiers', tour: 'modulo:expediente', minRole: 'ADMIN' },
    { id: 'notice-center', title: 'Avisos a clientes', body: 'Organiza avisos de pagos, renovaciones y seguimiento de siniestros. Puedes preparar un correo, registrar una llamada o WhatsApp, descartar y deshacer.', area: 'Correos', kind: 'feature', href: '/avisos', tour: 'modulo:avisos-clientes' },
    { id: 'email-templates', title: 'Plantillas de correo editables', body: 'Ajusta los textos de bienvenida, documentos, pagos, renovaciones y siniestros con los datos del expediente.', area: 'Correos', kind: 'feature', href: '/avisos', tour: 'modulo:avisos-clientes' },
    { id: 'email-preferences', title: 'Resumen y avisos por correo', body: 'Preferencias para el resumen del equipo y avisos de prospectos, siniestros y agenda. Su entrega depende del correo y las tareas programadas configuradas.', area: 'Correos', kind: 'feature', href: '/avisos' },
    { id: 'assistants', title: 'Ocho asistentes de la Ruta AJ', body: 'Primer contacto, cotización, entrega, renovaciones y pagos, siniestros, contenidos, análisis y aprendizaje interno. Consultan datos con permisos y proponen acciones que una persona confirma; requieren un proveedor de IA configurado.', area: 'Asistentes', kind: 'feature', href: '/asistentes', tour: 'modulo:asistentes', minRole: 'SUPERADMIN' },
    { id: 'models', title: 'Elección del modelo del asistente', body: 'Preferencias para elegir entre los modelos compatibles de Anthropic y OpenAI, cuando el proveedor correspondiente esté habilitado.', area: 'Asistentes', kind: 'improvement', href: '/asistentes', minRole: 'SUPERADMIN' },
    { id: 'mobile-search', title: 'Búsqueda y avisos al alcance en el celular', body: 'La campana y la búsqueda aparecen junto a la marca, sin abrir el menú completo.', area: 'Interfaz', kind: 'improvement', href: '/', tour: 'componente:busqueda' },
    { id: 'log-retention', title: 'Retención del registro de plataforma', body: 'Los registros de plataforma tienen limpieza programada después de tres días. El historial operativo del CRM conserva su función de seguimiento.', area: 'Administración', kind: 'improvement', href: '/logs', minRole: 'SUPERADMIN' },
  ] },
  { id: '2026-10-13-operacion', date: '2026-10-13', title: 'La operación diaria de AJ', summary: 'Cartera, seguimiento, indicadores y agenda conectados.', changes: [
    { id: 'ruta-aj', title: 'Embudo de prospectos y diagnóstico', body: 'Sigue las etapas de la Ruta AJ, registra las cinco preguntas del diagnóstico y convierte un prospecto en cliente sin volver a capturar sus datos.', area: 'Prospectos', kind: 'feature', href: '/crm/prospectos', tour: 'modulo:prospectos' },
    { id: 'delivery', title: 'Tablero de entrega activa', body: 'Sigue la entrega de cada póliza con sus cinco señales y los seguimientos a siete, treinta y noventa días.', area: 'Pólizas', kind: 'feature', href: '/crm/entregas', tour: 'modulo:entregas' },
    { id: 'products', title: 'Catálogo de productos y responsables', body: 'Productos con aseguradora, imagen y responsable. Al elegir uno para una póliza, se completan sus datos básicos.', area: 'Productos', kind: 'feature', href: '/crm/productos', tour: 'modulo:productos' },
    { id: 'real-metrics', title: 'Resumen e indicadores con datos del CRM', body: 'El dashboard dejó de usar cifras ilustrativas. Los módulos muestran indicadores y los pagos y renovaciones tienen sus radares operativos.', area: 'Indicadores', kind: 'feature', href: '/', tour: 'modulo:resumen' },
    { id: 'imports', title: 'Importación revisada de cartera', body: 'Herramientas para importar clientes, catálogo y pólizas sin repetir registros y conservando detalles de origen. Una prima importada no se convierte por sí sola en un pago cobrado.', area: 'Clientes', kind: 'improvement', href: '/crm/clientes' },
    { id: 'help', title: 'Centro de ayuda y recorridos guiados', body: 'Repite la explicación de cada pantalla y activa recorridos automáticos en Preferencias. El CRM recuerda las vistas que eliges.', area: 'Ayuda', kind: 'feature', href: '/novedades', tour: 'componente:cuenta' },
    { id: 'themes', title: 'Temas claro, oscuro y Gradient', body: 'Personaliza el espacio de trabajo y las notificaciones. Gradient utiliza una barra lateral de íconos con sus etiquetas al pasar el cursor.', area: 'Interfaz', kind: 'feature', href: '/', tour: 'componente:cuenta' },
    { id: 'calendar', title: 'Google Calendar personal', body: 'Conecta tu cuenta, consulta reuniones y crea citas con recordatorios, invitados y opción de Google Meet. Puedes preparar una cita a partir de una actividad a tu cargo.', area: 'Agenda', kind: 'feature', href: '/agenda', tour: 'modulo:agenda' },
    { id: 'audit', title: 'Historial de actividad del equipo', body: 'El superadmin puede revisar acciones con actor, rol y filtros desde el registro de actividad.', area: 'Administración', kind: 'feature', href: '/logs', minRole: 'SUPERADMIN' },
    { id: 'folder-fix', title: 'Carpetas y menú contextual restaurados', body: 'La biblioteca permite volver a organizar archivos en carpetas y usar las acciones con clic derecho.', area: 'Documentos', kind: 'fix', href: '/crm/documentos', tour: 'modulo:documentos' },
    { id: 'accessibility', title: 'Lectura, contraste y controles táctiles', body: 'Mejoras de formularios, tamaños de interacción, fotos de cuenta, estados de carga y navegación del CRM.', area: 'Interfaz', kind: 'improvement', href: '/' },
  ] },
  { id: '2026-10-12-base', date: '2026-10-12', title: 'El primer espacio de Sistema AJ', summary: 'La base del CRM, acceso privado y expedientes.', changes: [
    { id: 'google-login', title: 'Acceso con Google y roles', body: 'Solo las cuentas autorizadas pueden entrar. Usuario consulta; Administrador captura y edita; Superadmin administra también los accesos.', area: 'Acceso', kind: 'feature', href: '/usuarios', minRole: 'SUPERADMIN', tour: 'modulo:usuarios' },
    { id: 'crm-base', title: 'Los módulos del CRM', body: 'Prospectos, clientes, pólizas, cotizaciones, pagos, renovaciones, siniestros, documentos y actividades, con formularios de alta, búsqueda y edición.', area: 'CRM', kind: 'feature', href: '/', tour: 'componente:navegacion' },
    { id: 'dossiers', title: 'Cada cliente, un expediente', body: 'Pólizas, vigencias, periodicidad de pagos, recibos y documentos en un mismo lugar. Un asistente permite registrar cliente y póliza con su calendario.', area: 'Clientes', kind: 'feature', href: '/crm/clientes?view=dossiers', tour: 'modulo:clientes' },
    { id: 'private-files', title: 'Biblioteca privada de documentos', body: 'Archivos en R2 con acceso desde el CRM, carpetas, vistas de tarjetas o lista, menú contextual y carga por arrastre.', area: 'Documentos', kind: 'feature', href: '/crm/documentos', tour: 'modulo:documentos' },
    { id: 'safe-records', title: 'Registros con edición y archivo', body: 'Validación al capturar, avisos de cambios simultáneos y opción de archivar o restaurar registros, con permisos según el rol.', area: 'CRM', kind: 'improvement', href: '/crm/clientes?view=list', tour: 'modulo:clientes' },
    { id: 'global-search', title: 'Búsqueda global', body: 'Encuentra registros y archivos desde cualquier pantalla con Ctrl + K o ⌘ K; también ofrece accesos rápidos.', area: 'Interfaz', kind: 'feature', href: '/', tour: 'componente:busqueda' },
    { id: 'icons-mobile', title: 'Interfaz con Iconsax y navegación móvil', body: 'Paneles claros, acentos pastel, íconos Iconsax, diálogos, avisos y controles adaptados al celular.', area: 'Interfaz', kind: 'improvement', href: '/', tour: 'componente:navegacion' },
    { id: 'r2-endpoints', title: 'Conexión de almacenamiento más tolerante', body: 'Se normalizan espacios y direcciones de R2 copiadas con el bucket, y se explica qué configuración falta sin mostrar credenciales.', area: 'Documentos', kind: 'fix', href: '/crm/documentos' },
  ] },
];
const rank: Record<AccessRole, number> = { USER: 0, ADMIN: 1, SUPERADMIN: 2 };
export function visibleReleases(role: AccessRole): Release[] {
  return releases.map(release => ({ ...release, changes: release.changes.filter(change => !change.minRole || rank[role] >= rank[change.minRole]) })).filter(release => release.changes.length);
}
export function filterReleases(items: Release[], query: string, kind: 'all' | ChangeKind): Release[] {
  const q = query.trim();
  return items.map(release => ({ ...release, changes: release.changes.filter(change => (kind === 'all' || change.kind === kind) && (!q || matchesSearch(`${release.title} ${change.title} ${change.body} ${change.area}`,q))) })).filter(release => release.changes.length);
}
