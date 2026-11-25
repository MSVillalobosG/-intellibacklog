export type RoleCode = 'ANALYST_N2' | 'LEADER_N2' | 'ADMIN'

export const roleLabels: Record<RoleCode, string> = {
  ANALYST_N2: 'Analista N2',
  LEADER_N2: 'Líder N2',
  ADMIN: 'Administrador',
}

/** Permission codes defined in the database (role_permissions). The UI only uses them to show or hide options; RLS enforces them. */
export type Permission =
  | 'cases.read.own' | 'cases.manage.own' | 'cases.read.team' | 'cases.create' | 'cases.assign'
  | 'audit.read.own' | 'audit.read.team' | 'reports.read' | 'users.manage' | 'roles.manage'
  | 'cases.manage.team' | 'cases.reopen' | 'cases.void' | 'cases.import' | 'cases.export.own' | 'cases.export.all'
  | 'catalogs.manage' | 'parameters.manage' | 'root_causes.create'

export function isRoleCode(value: unknown): value is RoleCode {
  return value === 'ANALYST_N2' || value === 'LEADER_N2' || value === 'ADMIN'
}
