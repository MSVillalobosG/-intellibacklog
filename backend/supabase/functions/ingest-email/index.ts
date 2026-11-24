// Edge Function `ingest-email`: recibe los datos ya extraídos de los correos de asignación (los lee el conector local de Outlook)
// y crea los casos llamando a public.ingest_assignment_email con el rol del servidor.
// No usa el JWT de un usuario: se autentica con un token compartido (secreto INGEST_TOKEN, guardado solo en el servidor y en el equipo
// que ejecuta el conector). La clave de servicio la inyecta Supabase y nunca sale de aquí.
import { createClient } from 'npm:@supabase/supabase-js@2'

const MAX_MESSAGES = 200
// Metadatos del mensaje original que se guardan (protegidos) en processed_emails.payload. Solo estas claves; el resto se descarta.
const META_TEXT: Record<string, number> = {
  mailbox: 200, folder: 300, entry_id: 400, store_id: 600, internet_message_id: 300, sender: 200, sender_name: 200,
  assignment_number: 40, phone_extension: 40, body_source: 10, description_review: 300,
  // Cuerpo completo normalizado (la descripción del caso se recorta a 4.000): se conserva íntegro y protegido.
  body_text: 50000,
}
const META_LIST: Record<string, number> = { business_refs: 60 }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const text = (value: unknown, max: number): string | null => {
  if (typeof value !== 'string') return null
  const clean = value.trim()
  return clean === '' ? null : clean.slice(0, max)
}

/** Metadatos permitidos, recortados; nunca lanza (un metadato raro no impide crear el caso). */
function metadata(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const raw = value as Record<string, unknown>
  const out: Record<string, unknown> = {}
  for (const [key, max] of Object.entries(META_TEXT)) {
    const clean = text(raw[key], max)
    if (clean) out[key] = clean
  }
  for (const [key, max] of Object.entries(META_LIST)) {
    if (Array.isArray(raw[key])) out[key] = (raw[key] as unknown[]).map((v) => text(v, max)).filter(Boolean).slice(0, 20)
  }
  return out
}

const MSG_BUCKET = 'correos'

/** Huella del id del mensaje: nombre de archivo estable que no expone el id original. */
async function huella(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 40)
}

/**
 * Correo original (.msg) de un caso, en dos pasos y siempre ligado a un correo YA procesado:
 *  - msg_upload { message_id }: busca el caso que creó (o que ya existía para) ese correo y devuelve un permiso de subida de un solo uso
 *    para «<caso>/<huella>.msg» en el almacenamiento privado. El conector sube el archivo con ese permiso.
 *  - msg_confirm { message_id }: comprueba que el archivo existe y recién entonces lo enlaza al caso (cases.email_msg_path).
 */
async function correoOriginal(body: { msg_upload?: unknown; msg_confirm?: unknown }): Promise<Response> {
  const pedido = (body.msg_upload ?? body.msg_confirm) as Record<string, unknown>
  const messageId = text(pedido?.message_id, 300)
  if (!messageId) return json({ error: 'Falta message_id.' }, 400)
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const { data: correo, error } = await admin.from('processed_emails').select('case_id').eq('message_id', messageId).not('case_id', 'is', null)
    .order('created_at', { ascending: false }).limit(1).maybeSingle()
  if (error) return json({ error: 'No se pudo consultar el correo procesado.' }, 500)
  if (!correo?.case_id) return json({ status: 'sin_caso', reason: 'Ese correo no creó ni enlazó un caso.' })
  const carpeta = String(correo.case_id)
  const archivo = `${await huella(messageId)}.msg`
  const ruta = `${carpeta}/${archivo}`
  const storage = admin.storage.from(MSG_BUCKET)
  if (body.msg_upload) {
    const { data, error: errorSubida } = await storage.createSignedUploadUrl(ruta, { upsert: true })
    if (errorSubida || !data) return json({ error: 'No se pudo preparar la subida del correo.' }, 500)
    return json({ status: 'ok', path: ruta, signed_url: data.signedUrl })
  }
  const { data: lista, error: errorLista } = await storage.list(carpeta, { search: archivo })
  if (errorLista) return json({ error: 'No se pudo comprobar el archivo subido.' }, 500)
  if (!(lista ?? []).some((o) => o.name === archivo)) return json({ status: 'no_subido', reason: 'El archivo aún no está en el almacenamiento.' })
  const { error: errorCaso } = await admin.from('cases').update({ email_msg_path: ruta }).eq('id', correo.case_id)
  if (errorCaso) return json({ error: 'No se pudo enlazar el correo al caso.' }, 500)
  return json({ status: 'ok', path: ruta })
}

/**
 * ASUNTO DEL CASO desde el aviso de Helpdesk «El ticket N ha sido asignado a …»: es el asunto del hilo original de la solicitud.
 * subjects: [{ request_id, subject }]. Solo cambia casos existentes y no anulados; si el caso aún no existe responde «sin_caso» y el
 * conector lo reintenta. El cambio queda en el historial del caso como hecho por el sistema.
 */
async function asuntosDelCaso(raw: unknown): Promise<Response> {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_MESSAGES) return json({ error: `Envía entre 1 y ${MAX_MESSAGES} asuntos.` }, 400)
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const results = []
  for (const item of raw as Record<string, unknown>[]) {
    const requestId = text(item?.request_id, 80)
    const subject = text(item?.subject, 300)
    if (!requestId || !subject) { results.push({ request_id: requestId, status: 'rechazado', reason: 'Falta el número o el asunto.' }); continue }
    const { data: caso, error } = await admin.from('cases').select('id, subject').eq('request_id', requestId).is('voided_at', null).maybeSingle()
    if (error) { results.push({ request_id: requestId, status: 'rechazado', reason: 'No se pudo consultar el caso.' }); continue }
    if (!caso) { results.push({ request_id: requestId, status: 'sin_caso' }); continue }
    if (caso.subject === subject) { results.push({ request_id: requestId, status: 'sin_cambio' }); continue }
    const { error: errorCambio } = await admin.from('cases').update({ subject }).eq('id', caso.id)
    results.push(errorCambio ? { request_id: requestId, status: 'rechazado', reason: 'No se pudo actualizar el asunto.' } : { request_id: requestId, status: 'actualizado' })
  }
  return json({ results })
}

// Comparación en tiempo constante para no filtrar el token por diferencias de tiempo.
function sameToken(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Método no permitido.' }, 405)
  const expected = Deno.env.get('INGEST_TOKEN') ?? ''
  const given = req.headers.get('x-ingest-token') ?? ''
  if (expected.length < 24) return json({ error: 'El servidor no tiene configurado INGEST_TOKEN (mínimo 24 caracteres).' }, 500)
  if (!sameToken(given, expected)) return json({ error: 'Token no válido.' }, 401)

  let body: { messages?: unknown; msg_upload?: unknown; msg_confirm?: unknown; subjects?: unknown }
  try { body = await req.json() } catch { return json({ error: 'El cuerpo debe ser JSON.' }, 400) }
  if (body.msg_upload || body.msg_confirm) return correoOriginal(body)
  if (body.subjects) return asuntosDelCaso(body.subjects)
  if (!Array.isArray(body.messages) || body.messages.length === 0 || body.messages.length > MAX_MESSAGES) {
    return json({ error: `Envía entre 1 y ${MAX_MESSAGES} mensajes en "messages".` }, 400)
  }

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const results = []
  for (const raw of body.messages as Record<string, unknown>[]) {
    const messageId = text(raw?.message_id, 300)
    if (!messageId) { results.push({ message_id: null, status: 'rechazado', reason: 'Falta message_id.' }); continue }
    const received = text(raw.received_at, 40)
    const { data, error } = await admin.rpc('ingest_assignment_email', {
      p_message_id: messageId,
      p_received_at: received && !Number.isNaN(Date.parse(received)) ? received : null,
      p_subject: text(raw.subject, 500),
      p_request_id: text(raw.request_id, 80),
      p_order_number: text(raw.order_number, 80),
      p_owner_username: text(raw.owner_username, 60),
      p_owner_name: text(raw.owner_name, 200),
      p_recipient: text(raw.recipient, 200),
      p_affected_user: text(raw.affected_user, 200),
      p_phone: text(raw.phone, 80),
      p_location: text(raw.location, 200),
      p_description: text(raw.description, 4000),
      p_case_subject: text(raw.case_subject, 300),
      p_metadata: metadata(raw.metadata),
    })
    results.push(error ? { message_id: messageId, status: 'rechazado', reason: error.message } : { message_id: messageId, ...data })
  }
  return json({ results })
})
