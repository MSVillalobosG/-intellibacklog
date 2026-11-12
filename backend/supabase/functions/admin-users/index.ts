// Edge Function `admin-users`: operaciones privilegiadas sobre usuarios.
// Corre en el servidor de Supabase; SUPABASE_SERVICE_ROLE_KEY lo inyecta la plataforma y nunca llega al navegador.
// Cada petición verifica el JWT del llamador y que sea un ADMIN activo en la base de datos (no confía en el cliente).
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const ROLE_CODES = ['ANALYST_N2', 'LEADER_N2', 'ADMIN']
const USERNAME = /^[a-z0-9._-]{3,40}$/
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

class HttpError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  try {
    if (req.method !== 'POST') throw new HttpError(405, 'Método no permitido.')
    const url = Deno.env.get('SUPABASE_URL')!
    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })

    // 1. Identidad del llamador a partir de su JWT.
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
    const { data: caller, error: callerError } = await admin.auth.getUser(token)
    if (callerError || !caller.user) throw new HttpError(401, 'Sesión no válida.')
    const callerId = caller.user.id

    // 2. Autorización real: administrador activo.
    const { data: callerRoles, error: rolesError } = await admin
      .from('user_roles').select('roles!inner(code), profiles!inner(is_active)').eq('user_id', callerId)
    if (rolesError) throw new HttpError(500, 'No se pudo verificar el rol.')
    const isAdmin = (callerRoles ?? []).some((row: any) => row.roles?.code === 'ADMIN' && row.profiles?.is_active)
    if (!isAdmin) throw new HttpError(403, 'No tienes permiso para administrar usuarios.')

    const body = await req.json().catch(() => ({}))
    switch (body.action) {
      case 'list': return json({ users: await listUsers(admin) })
      case 'create': return json({ user: await createUser(admin, body) }, 201)
      case 'update': return json(await updateProfile(admin, body))
      case 'set_active': return json(await setActive(admin, callerId, body))
      case 'set_role': return json(await setRole(admin, callerId, body))
      default: throw new HttpError(400, 'Acción desconocida.')
    }
  } catch (error) {
    if (error instanceof HttpError) return json({ error: error.message }, error.status)
    console.error(error)
    return json({ error: 'Error interno.' }, 500)
  }
})

// Cliente con la clave de servicio (sin tipos generados de la base: las filas se validan en cada función).
type Admin = SupabaseClient

function requireText(value: unknown, label: string, max = 120): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw new HttpError(400, `${label} no es válido.`)
  return value.trim()
}
function requireUsername(value: unknown): string {
  const username = requireText(value, 'El nombre de usuario', 40).toLowerCase()
  if (!USERNAME.test(username)) throw new HttpError(400, 'El nombre de usuario debe tener 3 a 40 caracteres: letras minúsculas, números, punto, guion o guion bajo.')
  return username
}
function requireRole(value: unknown): string {
  if (typeof value !== 'string' || !ROLE_CODES.includes(value)) throw new HttpError(400, 'El rol no es válido.')
  return value
}
function requireId(value: unknown): string {
  if (typeof value !== 'string' || !/^[0-9a-f-]{36}$/i.test(value)) throw new HttpError(400, 'El usuario no es válido.')
  return value
}

async function setRoleFor(admin: Admin, userId: string, roleCode: string) {
  const { data: role, error } = await admin.from('roles').select('id').eq('code', roleCode).single()
  if (error || !role) throw new HttpError(400, 'El rol no existe.')
  // Un usuario tiene un único rol en esta fase: se reemplaza el anterior.
  const { error: deleteError } = await admin.from('user_roles').delete().eq('user_id', userId)
  if (deleteError) throw new HttpError(500, 'No se pudo actualizar el rol.')
  const { error: insertError } = await admin.from('user_roles').insert({ user_id: userId, role_id: role.id })
  if (insertError) throw new HttpError(500, 'No se pudo asignar el rol.')
}

async function listUsers(admin: Admin) {
  const { data: profiles, error } = await admin
    .from('profiles').select('id, username, full_name, email, is_active, created_at, user_roles(roles(code))').order('full_name')
  if (error) throw new HttpError(500, 'No se pudo consultar los usuarios.')
  const { data: authUsers, error: authError } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 })
  if (authError) throw new HttpError(500, 'No se pudo consultar los accesos.')
  const lastSignIn = new Map(authUsers.users.map((u) => [u.id, u.last_sign_in_at ?? null]))
  return (profiles ?? []).map((p: any) => ({
    id: p.id, username: p.username, fullName: p.full_name, email: p.email, isActive: p.is_active,
    createdAt: p.created_at, role: p.user_roles?.[0]?.roles?.code ?? null, lastSignInAt: lastSignIn.get(p.id) ?? null,
  }))
}

async function createUser(admin: Admin, body: any) {
  const email = requireText(body.email, 'El correo', 254).toLowerCase()
  if (!EMAIL.test(email)) throw new HttpError(400, 'El correo no es válido.')
  const fullName = requireText(body.fullName, 'El nombre completo')
  const username = requireUsername(body.username)
  const role = requireRole(body.role)
  if (typeof body.password !== 'string' || body.password.length < 10) throw new HttpError(400, 'La contraseña temporal debe tener al menos 10 caracteres.')

  const { data: taken } = await admin.from('profiles').select('id').eq('username', username).maybeSingle()
  if (taken) throw new HttpError(409, 'Ese nombre de usuario ya existe.')

  const { data, error } = await admin.auth.admin.createUser({ email, password: body.password, email_confirm: true })
  if (error || !data.user) throw new HttpError(409, error?.message.includes('already') ? 'Ese correo ya está registrado.' : 'No se pudo crear el usuario.')
  const id = data.user.id
  try {
    const { error: profileError } = await admin.from('profiles').insert({ id, username, full_name: fullName, email })
    if (profileError) throw profileError
    await setRoleFor(admin, id, role)
  } catch (cause) {
    await admin.auth.admin.deleteUser(id) // no dejar cuentas sin perfil
    if (cause instanceof HttpError) throw cause
    throw new HttpError(500, 'No se pudo crear el perfil del usuario.')
  }
  return { id, username, fullName, email, isActive: true, role, lastSignInAt: null }
}

async function updateProfile(admin: Admin, body: any) {
  const id = requireId(body.id)
  const { error } = await admin.from('profiles').update({ full_name: requireText(body.fullName, 'El nombre completo'), username: requireUsername(body.username) }).eq('id', id)
  if (error) throw new HttpError(error.code === '23505' ? 409 : 500, error.code === '23505' ? 'Ese nombre de usuario ya existe.' : 'No se pudo actualizar el perfil.')
  return { ok: true }
}

async function setActive(admin: Admin, callerId: string, body: any) {
  const id = requireId(body.id)
  if (typeof body.isActive !== 'boolean') throw new HttpError(400, 'El estado no es válido.')
  if (id === callerId) throw new HttpError(400, 'No puedes desactivar tu propia cuenta.')
  const { error } = await admin.from('profiles').update({ is_active: body.isActive }).eq('id', id)
  if (error) throw new HttpError(500, 'No se pudo actualizar el estado.')
  // También se bloquea el acceso en Supabase Auth.
  const { error: banError } = await admin.auth.admin.updateUserById(id, { ban_duration: body.isActive ? 'none' : '876000h' })
  if (banError) throw new HttpError(500, 'No se pudo actualizar el acceso de la cuenta.')
  return { ok: true }
}

async function setRole(admin: Admin, callerId: string, body: any) {
  const id = requireId(body.id)
  const role = requireRole(body.role)
  if (id === callerId) throw new HttpError(400, 'No puedes cambiar tu propio rol.')
  await setRoleFor(admin, id, role)
  return { ok: true }
}
