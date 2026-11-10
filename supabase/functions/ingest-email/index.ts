// Edge Function `ingest-email`: recibe los datos ya extraídos de los correos de asignación (los lee el conector local de Outlook)
// y crea los casos llamando a public.ingest_assignment_email con el rol del servidor.
// No usa el JWT de un usuario: se autentica con un token compartido (secreto INGEST_TOKEN, guardado solo en el servidor y en el equipo
// que ejecuta el conector). La clave de servicio la inyecta Supabase y nunca sale de aquí.
import { createClient } from 'npm:@supabase/supabase-js@2'

const MAX_MESSAGES = 200
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const text = (value: unknown, max: number): string | null => {
  if (typeof value !== 'string') return null
  const clean = value.trim()
  return clean === '' ? null : clean.slice(0, max)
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

  let body: { messages?: unknown }
  try { body = await req.json() } catch { return json({ error: 'El cuerpo debe ser JSON.' }, 400) }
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
    })
    results.push(error ? { message_id: messageId, status: 'rechazado', reason: error.message } : { message_id: messageId, ...data })
  }
  return json({ results })
})
