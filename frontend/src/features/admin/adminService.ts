import { requireSupabase } from '../../lib/supabase'

type Row = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

/** Messages raised by the database rules (P0001) are written for the user; anything else gets a generic one. */
function fail(action: string, error: { message: string; code?: string }): never {
  console.error(action, error)
  if (error.code === 'P0001') throw new Error(error.message)
  if (error.code === '23505') throw new Error('Ya existe un registro con ese nombre o código.')
  throw new Error(`${action}. Inténtalo de nuevo.`)
}

/** The response shape comes from PostgREST at runtime (embedded rows are typed by each caller), so the data is cast to the caller's type. */
async function run<T>(action: string, request: PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>): Promise<T> {
  const { data, error } = await request
  if (error) fail(action, error)
  return data as T
}

const db = () => requireSupabase()

// ---- Proveedores
export type Provider = { id: string; name: string; is_active: boolean }
export const listProviders = () => run<Provider[]>('No se pudieron cargar los proveedores', db().from('providers').select('id, name, is_active').order('name'))
export const createProvider = (name: string) => run('No se pudo crear el proveedor', db().from('providers').insert({ name: name.trim() }).select('id'))
export const setProviderActive = (id: string, active: boolean) => run('No se pudo actualizar el proveedor', db().from('providers').update({ is_active: active }).eq('id', id).select('id'))

// ---- Aplicaciones
export type Application = { id: string; name: string; is_active: boolean; provider_id: string | null; providers: { name: string } | null; application_aliases: { alias: string }[] }
export const listApplications = () => run<Application[]>('No se pudieron cargar las aplicaciones',
  db().from('applications').select('id, name, is_active, provider_id, providers(name), application_aliases(alias)').order('name'))
export const createApplication = (name: string, providerId: string | null) => run('No se pudo crear la aplicación', db().from('applications').insert({ name: name.trim(), provider_id: providerId }).select('id'))
export const setApplicationProvider = (id: string, providerId: string | null) => run('No se pudo cambiar el proveedor', db().from('applications').update({ provider_id: providerId }).eq('id', id).select('id'))
export const setApplicationActive = (id: string, active: boolean) => run('No se pudo actualizar la aplicación', db().from('applications').update({ is_active: active }).eq('id', id).select('id'))
export const addAlias = (applicationId: string, alias: string) => run('No se pudo agregar la equivalencia', db().from('application_aliases').insert({ application_id: applicationId, alias: alias.trim() }).select('alias'))

// ---- Estados de gestión
export type StatusRow = { id: number; name: string; category: string; sort_order: number; is_closing: boolean; is_active: boolean }
export const listStatuses = () => run<StatusRow[]>('No se pudieron cargar los estados', db().from('management_statuses').select('*').order('sort_order'))
export const createStatus = (name: string, category: string, sortOrder: number) => run('No se pudo crear el estado', db().from('management_statuses').insert({ name: name.trim(), category, sort_order: sortOrder, is_closing: false }).select('id'))
export const setStatusActive = (id: number, active: boolean) => run('No se pudo actualizar el estado', db().from('management_statuses').update({ is_active: active }).eq('id', id).select('id'))

// ---- Tipos de error
export type ErrorTypeRow = { id: number; name: string; is_active: boolean }
export const listErrorTypes = () => run<ErrorTypeRow[]>('No se pudieron cargar los tipos de error', db().from('error_types').select('*').order('name'))
export const createErrorType = (name: string) => run('No se pudo crear el tipo de error', db().from('error_types').insert({ name: name.trim() }).select('id'))
export const setErrorTypeActive = (id: number, active: boolean) => run('No se pudo actualizar el tipo de error', db().from('error_types').update({ is_active: active }).eq('id', id).select('id'))

// ---- Causas raíz
export type RootCauseRow = { id: string; code: string; group_name: string; final_cause: string; is_active: boolean; applications: { name: string } | null }
export type RootCauseQuery = { application: string; search: string; active: '' | 'true' | 'false'; page: number; pageSize: number }
const safe = (value: string) => value.replace(/[,()*%\\:]/g, ' ').replace(/\s+/g, ' ').trim()
export async function listRootCauses(query: RootCauseQuery): Promise<{ rows: RootCauseRow[]; total: number }> {
  let request = db().from('root_cause_catalog').select('id, code, group_name, final_cause, is_active, applications(name)', { count: 'exact' })
  if (query.application) request = request.eq('application_id', query.application)
  if (query.active) request = request.eq('is_active', query.active === 'true')
  const term = safe(query.search)
  if (term) request = request.or(`code.ilike.*${term}*,final_cause.ilike.*${term}*`)
  const from = query.page * query.pageSize
  const { data, count, error } = await request.order('code').order('final_cause').range(from, from + query.pageSize - 1)
  if (error) fail('No se pudieron cargar las causas raíz', error)
  return { rows: data as unknown as RootCauseRow[], total: count ?? 0 }
}
export const createRootCause = (row: { application_id: string; code: string; group_name: string; final_cause: string; origin?: string; detail?: string }) =>
  run('No se pudo crear la causa raíz', db().from('root_cause_catalog').insert({ ...row, code: row.code.trim(), final_cause: row.final_cause.trim() }).select('id'))
export const setRootCauseActive = (id: string, active: boolean) => run('No se pudo actualizar la causa raíz', db().from('root_cause_catalog').update({ is_active: active }).eq('id', id).select('id'))

// ---- Renombrar y listas del Excel (estados del caso, grupos de causa raíz, estados de gestión)
/** A PostgREST update that matches no row (RLS or a stale id) answers with an empty list: say so instead of pretending it was saved. */
async function updated(action: string, request: PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>): Promise<Row[]> {
  const rows = await run<Row[]>(action, request)
  if (!rows?.length) throw new Error('No tienes permiso para este cambio o el registro ya no existe.')
  return rows
}
export const renameProvider = (id: string, name: string) => updated('No se pudo renombrar el proveedor', db().from('providers').update({ name: name.trim() }).eq('id', id).select('id'))
export const renameApplication = (id: string, name: string) => updated('No se pudo renombrar la aplicación', db().from('applications').update({ name: name.trim() }).eq('id', id).select('id'))
export const renameErrorType = (id: number, name: string) => updated('No se pudo renombrar el tipo de error', db().from('error_types').update({ name: name.trim() }).eq('id', id).select('id'))
export const renameStatus = (id: number, name: string) => updated('No se pudo renombrar el estado', db().from('management_statuses').update({ name: name.trim() }).eq('id', id).select('id'))
export const setStatusCategory = (id: number, category: string) => updated('No se pudo cambiar la categoría', db().from('management_statuses').update({ category }).eq('id', id).select('id'))
export const setStatusOrder = (id: number, order: number) => updated('No se pudo cambiar el orden', db().from('management_statuses').update({ sort_order: order }).eq('id', id).select('id'))

export type CaseStatusRow = { name: string; sort_order: number; is_active: boolean }
export const listCaseStatuses = () => run<CaseStatusRow[]>('No se pudieron cargar los estados del caso', db().from('helpeople_statuses').select('name, sort_order, is_active').order('sort_order'))
export const createCaseStatus = (name: string, sortOrder: number) => run('No se pudo crear el estado del caso', db().from('helpeople_statuses').insert({ name: name.trim(), sort_order: sortOrder }).select('name'))
export const renameCaseStatus = (current: string, name: string) => updated('No se pudo renombrar el estado del caso', db().from('helpeople_statuses').update({ name: name.trim() }).eq('name', current).select('name'))
export const setCaseStatusActive = (name: string, active: boolean) => updated('No se pudo actualizar el estado del caso', db().from('helpeople_statuses').update({ is_active: active }).eq('name', name).select('name'))
export const setCaseStatusOrder = (name: string, order: number) => updated('No se pudo cambiar el orden', db().from('helpeople_statuses').update({ sort_order: order }).eq('name', name).select('name'))

export type GroupBucket = 'tecnologico' | 'no_tecnologico' | 'otro'
export type RootCauseGroupRow = { id: number; name: string; bucket: GroupBucket; sort_order: number; is_base: boolean; is_active: boolean }
export const BUCKET_LABELS: Record<GroupBucket, string> = { tecnologico: 'Cuenta como tecnológico', no_tecnologico: 'Cuenta como no tecnológico', otro: 'No cuenta en los indicadores tecnológico / no tecnológico' }
export const listRootCauseGroups = () => run<RootCauseGroupRow[]>('No se pudieron cargar los grupos de causa raíz', db().from('root_cause_groups').select('id, name, bucket, sort_order, is_base, is_active').order('sort_order'))
export const createRootCauseGroup = (name: string, bucket: GroupBucket, sortOrder: number) => run('No se pudo crear el grupo', db().from('root_cause_groups').insert({ name: name.trim(), bucket, sort_order: sortOrder }).select('id'))
export const renameRootCauseGroup = (id: number, name: string) => updated('No se pudo renombrar el grupo', db().from('root_cause_groups').update({ name: name.trim() }).eq('id', id).select('id'))
export const setRootCauseGroupBucket = (id: number, bucket: GroupBucket) => updated('No se pudo cambiar el indicador del grupo', db().from('root_cause_groups').update({ bucket }).eq('id', id).select('id'))
export const setRootCauseGroupActive = (id: number, active: boolean) => updated('No se pudo actualizar el grupo', db().from('root_cause_groups').update({ is_active: active }).eq('id', id).select('id'))

export type CatalogChange = { id: number; catalog: string; entity: string; action: string; old_value: string | null; new_value: string | null; details: Row; actor_name: string; created_at: string }
export const listCatalogChanges = (limit = 100) => run<CatalogChange[]>('No se pudo cargar el historial de cambios',
  db().from('catalog_audit_log').select('id, catalog, entity, action, old_value, new_value, details, actor_name, created_at').order('id', { ascending: false }).limit(limit))

// ---- Parámetros
export type ParameterRow = Row & { key: string; value: string; description: string | null }
export const listParameters = () => run<ParameterRow[]>('No se pudieron cargar los parámetros', db().from('app_parameters').select('key, value, description').order('key'))
export const updateParameter = async (key: string, value: string) => {
  const rows = await run<Row[]>('No se pudo guardar el parámetro', db().from('app_parameters').update({ value: value.trim() }).eq('key', key).select('key'))
  if (!rows?.length) throw new Error('No tienes permiso para cambiar este parámetro.')
}
