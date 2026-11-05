-- Intellibacklog: perfiles, roles, casos, gestión, asignaciones y auditoría.
-- Seguridad: RLS en todas las tablas; el cliente (rol `authenticated`) solo recibe los privilegios mínimos.
-- La identidad se toma SIEMPRE de auth.uid() (JWT verificado), nunca de datos enviados por React.

-- ---------------------------------------------------------------------------
-- Tablas de identidad y permisos
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9._-]{3,40}$'),
  full_name text not null check (length(trim(full_name)) > 0),
  email text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.roles (
  id smallint generated always as identity primary key,
  code text not null unique check (code in ('ANALYST_N2', 'LEADER_N2', 'ADMIN')),
  name text not null,
  description text
);

create table public.user_roles (
  user_id uuid not null references public.profiles (id) on delete cascade,
  role_id smallint not null references public.roles (id) on delete restrict,
  assigned_at timestamptz not null default now(),
  primary key (user_id, role_id)
);

create table public.role_permissions (
  role_id smallint not null references public.roles (id) on delete cascade,
  permission text not null,
  primary key (role_id, permission)
);

insert into public.roles (code, name, description) values
  ('ANALYST_N2', 'Analista N2', 'Gestiona los casos que tiene asignados.'),
  ('LEADER_N2', 'Líder N2', 'Consulta y asigna los casos del equipo N2 y su trazabilidad.'),
  ('ADMIN', 'Administrador', 'Administra usuarios y roles. No accede a los casos por defecto.');

insert into public.role_permissions (role_id, permission)
select r.id, p.permission
from public.roles r
join (values
  ('ANALYST_N2', 'cases.read.own'),
  ('ANALYST_N2', 'cases.manage.own'),
  ('ANALYST_N2', 'audit.read.own'),
  ('LEADER_N2', 'cases.read.team'),
  ('LEADER_N2', 'cases.create'),
  ('LEADER_N2', 'cases.assign'),
  ('LEADER_N2', 'audit.read.team'),
  ('LEADER_N2', 'reports.read'),
  ('ADMIN', 'users.manage'),
  ('ADMIN', 'roles.manage')
) as p (code, permission) on p.code = r.code;

-- ---------------------------------------------------------------------------
-- Funciones de autorización (SECURITY DEFINER para evitar recursión de RLS)
-- No reciben el id del usuario: solo evalúan a quien hace la petición.
-- ---------------------------------------------------------------------------
create function public.current_user_has_permission(p_permission text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    join public.user_roles ur on ur.user_id = p.id
    join public.role_permissions rp on rp.role_id = ur.role_id
    where p.id = (select auth.uid())
      and p.is_active
      and rp.permission = p_permission
  );
$$;

create function public.current_user_has_role(p_code text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    join public.user_roles ur on ur.user_id = p.id
    join public.roles r on r.id = ur.role_id
    where p.id = (select auth.uid()) and p.is_active and r.code = p_code
  );
$$;

revoke all on function public.current_user_has_permission(text) from public, anon;
revoke all on function public.current_user_has_role(text) from public, anon;
grant execute on function public.current_user_has_permission(text) to authenticated;
grant execute on function public.current_user_has_role(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Casos
-- ---------------------------------------------------------------------------
create table public.cases (
  id uuid primary key default gen_random_uuid(),
  request_id text not null unique,
  provider_service_number text,
  application text,
  subject text,
  status text not null default 'Asignado' check (status in ('Asignado', 'En gestión', 'Pendiente de tercero')),
  affected_user text,
  email_subject text,
  assigned_recipient text,
  location text,
  phone text,
  description text,
  related_request_ids text[] not null default '{}',
  due_date date,
  owner_id uuid references public.profiles (id) on delete restrict,
  is_demo boolean not null default false,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index cases_owner_idx on public.cases (owner_id);

create table public.case_management (
  case_id uuid primary key references public.cases (id) on delete restrict,
  current_management_status text,
  case_status text,
  priority text check (priority in ('Alta', 'Media', 'Baja')),
  error_type text,
  observations text check (observations is null or length(observations) <= 1000),
  provider_name text,
  customer_affected boolean,
  escalated_to_n3 boolean,
  escalated_to_n3_at timestamptz,
  last_provider_response_at timestamptz,
  received_by_n2_at timestamptz,
  first_response_by_n2_at timestamptz,
  last_managed_at timestamptz,
  closed_at timestamptz,
  solution_minutes numeric check (solution_minutes is null or solution_minutes >= 0),
  outage_minutes numeric check (outage_minutes is null or outage_minutes >= 0),
  resolved_on_first_delivery boolean,
  caused_outage boolean,
  correction_applied boolean,
  root_cause_group text,
  root_cause text check (root_cause is null or length(root_cause) <= 500),
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.case_assignments (
  id bigint generated always as identity primary key,
  case_id uuid not null references public.cases (id) on delete restrict,
  assigned_to uuid not null references public.profiles (id) on delete restrict,
  assigned_by uuid references public.profiles (id) on delete set null,
  assigned_at timestamptz not null default now(),
  unassigned_at timestamptz
);
create unique index case_assignments_one_open on public.case_assignments (case_id) where unassigned_at is null;

create table public.case_audit_log (
  id bigint generated always as identity primary key,
  case_id uuid not null references public.cases (id) on delete restrict,
  actor_id uuid,
  actor_name text not null,
  event_type text not null check (event_type in (
    'CASE_CREATED', 'ASSIGNED', 'REASSIGNED', 'STATUS_CHANGED', 'PRIORITY_CHANGED', 'MANAGEMENT_UPDATED',
    'NOVELTY', 'ESCALATED', 'DATES_UPDATED', 'RESULT_UPDATED', 'ROOT_CAUSE_UPDATED', 'CASE_CLOSED', 'CASE_REOPENED'
  )),
  field text,
  field_label text,
  old_value text,
  new_value text,
  description text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index case_audit_log_case_idx on public.case_audit_log (case_id, created_at);

-- ---------------------------------------------------------------------------
-- Triggers genéricos
-- ---------------------------------------------------------------------------
create function public.set_updated_at() returns trigger
language plpgsql set search_path = ''
as $$ begin new.updated_at := now(); return new; end $$;

create trigger profiles_updated_at before update on public.profiles for each row execute function public.set_updated_at();
create trigger cases_updated_at before update on public.cases for each row execute function public.set_updated_at();

-- Registro de auditoría: solo lo invocan los triggers (no es ejecutable por el cliente).
create function public.write_audit(
  p_case_id uuid, p_event_type text, p_field text, p_label text, p_old text, p_new text, p_description text
) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.case_audit_log (case_id, actor_id, actor_name, event_type, field, field_label, old_value, new_value, description)
  values (
    p_case_id,
    (select auth.uid()),
    coalesce((select full_name from public.profiles where id = (select auth.uid())), 'Sistema'),
    p_event_type, p_field, p_label, p_old, p_new, p_description
  );
end $$;
revoke all on function public.write_audit(uuid, text, text, text, text, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Trazabilidad de casos: creación y asignación
-- ---------------------------------------------------------------------------
create function public.trg_cases_after_insert() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare v_owner text;
begin
  perform public.write_audit(new.id, 'CASE_CREATED', null, null, null, null, 'Caso creado: ' || new.request_id);
  insert into public.case_management (case_id) values (new.id);
  if new.owner_id is not null then
    select full_name into v_owner from public.profiles where id = new.owner_id;
    insert into public.case_assignments (case_id, assigned_to, assigned_by) values (new.id, new.owner_id, (select auth.uid()));
    perform public.write_audit(new.id, 'ASSIGNED', 'owner', 'Responsable', null, v_owner, 'Caso asignado a ' || v_owner);
  end if;
  return new;
end $$;

create function public.trg_cases_after_update_owner() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare v_old text; v_new text;
begin
  select full_name into v_old from public.profiles where id = old.owner_id;
  select full_name into v_new from public.profiles where id = new.owner_id;
  update public.case_assignments set unassigned_at = now() where case_id = new.id and unassigned_at is null;
  if new.owner_id is not null then
    insert into public.case_assignments (case_id, assigned_to, assigned_by) values (new.id, new.owner_id, (select auth.uid()));
  end if;
  perform public.write_audit(
    new.id, case when old.owner_id is null then 'ASSIGNED' else 'REASSIGNED' end, 'owner', 'Responsable',
    v_old, v_new, case when old.owner_id is null then 'Caso asignado a ' else 'Caso reasignado a ' end || coalesce(v_new, 'sin responsable')
  );
  return new;
end $$;

create trigger cases_after_insert after insert on public.cases for each row execute function public.trg_cases_after_insert();
create trigger cases_after_update_owner after update of owner_id on public.cases
  for each row when (old.owner_id is distinct from new.owner_id) execute function public.trg_cases_after_update_owner();

-- ---------------------------------------------------------------------------
-- Trazabilidad de la gestión
-- ---------------------------------------------------------------------------
-- Campos que cuentan como cambio del usuario. last_managed_at/closed_at son automáticos.
create function public.trg_case_management_before_update() returns trigger
language plpgsql set search_path = ''
as $$
declare
  v_old jsonb := to_jsonb(old) - array['last_managed_at', 'closed_at', 'updated_by', 'created_at', 'updated_at'];
  v_new jsonb := to_jsonb(new) - array['last_managed_at', 'closed_at', 'updated_by', 'created_at', 'updated_at'];
begin
  if v_old is not distinct from v_new then
    -- Nada cambió realmente: se ignoran también intentos de tocar columnas automáticas.
    new.last_managed_at := old.last_managed_at;
    new.closed_at := old.closed_at;
    new.updated_by := old.updated_by;
    new.updated_at := old.updated_at;
    return new;
  end if;
  new.last_managed_at := now();
  new.updated_by := (select auth.uid());
  new.updated_at := now();
  if new.case_status = 'Cerrada' and old.case_status is distinct from 'Cerrada' then
    new.closed_at := now();
  elsif old.case_status = 'Cerrada' and new.case_status is distinct from 'Cerrada' then
    new.closed_at := null;
  else
    new.closed_at := old.closed_at;
  end if;
  return new;
end $$;

create function public.trg_case_management_after_update() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_old jsonb := to_jsonb(old);
  v_new jsonb := to_jsonb(new);
  r record;
  v_event text;
  v_desc text;
begin
  for r in select * from (values
    ('current_management_status', 'Estado de gestión', 'STATUS_CHANGED'),
    ('case_status', 'Estado del caso', 'STATUS_CHANGED'),
    ('priority', 'Prioridad', 'PRIORITY_CHANGED'),
    ('error_type', 'Tipo de error', 'MANAGEMENT_UPDATED'),
    ('observations', 'Novedad de gestión', 'NOVELTY'),
    ('provider_name', 'Nombre del proveedor', 'MANAGEMENT_UPDATED'),
    ('customer_affected', 'Afectación al cliente', 'MANAGEMENT_UPDATED'),
    ('escalated_to_n3', 'Escalamiento a N3', 'ESCALATED'),
    ('escalated_to_n3_at', 'Fecha de escalamiento a N3', 'ESCALATED'),
    ('last_provider_response_at', 'Fecha de última respuesta del proveedor', 'DATES_UPDATED'),
    ('received_by_n2_at', 'Fecha de recepción por SN2', 'DATES_UPDATED'),
    ('first_response_by_n2_at', 'Fecha de primera respuesta por SN2', 'DATES_UPDATED'),
    ('solution_minutes', 'Tiempo de solución', 'RESULT_UPDATED'),
    ('outage_minutes', 'Tiempo de indisponibilidad', 'RESULT_UPDATED'),
    ('resolved_on_first_delivery', 'Resultado en primera entrega', 'RESULT_UPDATED'),
    ('caused_outage', 'Indisponibilidad causada', 'RESULT_UPDATED'),
    ('correction_applied', 'Corrección realizada', 'RESULT_UPDATED'),
    ('root_cause_group', 'Grupo de causa raíz', 'ROOT_CAUSE_UPDATED'),
    ('root_cause', 'Causa raíz', 'ROOT_CAUSE_UPDATED')
  ) as t (col, label, etype)
  loop
    if (v_old -> r.col) is distinct from (v_new -> r.col) then
      v_event := r.etype;
      v_desc := r.label || ' actualizado';
      if r.col = 'case_status' and new.case_status = 'Cerrada' then
        v_event := 'CASE_CLOSED'; v_desc := 'Caso cerrado';
      elsif r.col = 'case_status' and old.case_status = 'Cerrada' then
        v_event := 'CASE_REOPENED'; v_desc := 'Caso reabierto';
      elsif r.col = 'observations' then
        v_desc := 'Novedad de gestión registrada';
      end if;
      perform public.write_audit(new.case_id, v_event, r.col, r.label, v_old ->> r.col, v_new ->> r.col, v_desc);
    end if;
  end loop;
  return new;
end $$;

create trigger case_management_before_update before update on public.case_management
  for each row execute function public.trg_case_management_before_update();
create trigger case_management_after_update after update on public.case_management
  for each row execute function public.trg_case_management_after_update();

-- El historial es inmutable para todos los roles que no sean superusuario de la base.
create function public.block_audit_changes() returns trigger
language plpgsql set search_path = ''
as $$ begin raise exception 'El historial de auditoría no se puede modificar ni eliminar.'; end $$;
create trigger case_audit_log_immutable before update or delete on public.case_audit_log
  for each row execute function public.block_audit_changes();
create trigger case_audit_log_no_truncate before truncate on public.case_audit_log
  for each statement execute function public.block_audit_changes();

-- ---------------------------------------------------------------------------
-- Privilegios mínimos (RLS decide además qué filas)
-- ---------------------------------------------------------------------------
revoke all on public.profiles, public.roles, public.user_roles, public.role_permissions,
  public.cases, public.case_management, public.case_assignments, public.case_audit_log from anon, authenticated;

grant select on public.profiles, public.roles, public.user_roles, public.role_permissions,
  public.cases, public.case_management, public.case_assignments, public.case_audit_log to authenticated;
grant insert on public.cases to authenticated;
-- Solo la reasignación y el estado de lista pueden cambiar desde el cliente; el resto de columnas de `cases` no.
grant update (owner_id, status) on public.cases to authenticated;
-- La gestión solo puede escribir estas columnas; las automáticas (fechas de gestión/cierre) las fija el trigger.
grant update (
  current_management_status, case_status, priority, error_type, observations, provider_name,
  customer_affected, escalated_to_n3, escalated_to_n3_at, last_provider_response_at, received_by_n2_at,
  first_response_by_n2_at, solution_minutes, outage_minutes, resolved_on_first_delivery, caused_outage,
  correction_applied, root_cause_group, root_cause
) on public.case_management to authenticated;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.roles enable row level security;
alter table public.user_roles enable row level security;
alter table public.role_permissions enable row level security;
alter table public.cases enable row level security;
alter table public.case_management enable row level security;
alter table public.case_assignments enable row level security;
alter table public.case_audit_log enable row level security;

-- Perfiles: el propio, o quien administra usuarios / consulta el equipo. Sin escritura desde el cliente.
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid())
    or (select public.current_user_has_permission('users.manage'))
    or (select public.current_user_has_permission('cases.read.team')));

create policy roles_select on public.roles for select to authenticated using (true);
create policy role_permissions_select on public.role_permissions for select to authenticated using (true);

-- Roles de usuario: solo los propios o todos para administradores. Los cambios pasan por la Edge Function.
create policy user_roles_select on public.user_roles for select to authenticated
  using (user_id = (select auth.uid()) or (select public.current_user_has_permission('users.manage')));

-- Casos
create policy cases_select on public.cases for select to authenticated
  using ((owner_id = (select auth.uid()) and (select public.current_user_has_permission('cases.read.own')))
    or (select public.current_user_has_permission('cases.read.team')));
create policy cases_insert on public.cases for insert to authenticated
  with check ((select public.current_user_has_permission('cases.create')));
create policy cases_update on public.cases for update to authenticated
  using ((select public.current_user_has_permission('cases.assign')))
  with check ((select public.current_user_has_permission('cases.assign')));

-- Gestión: lectura según visibilidad del caso; escritura solo del analista dueño del caso.
create policy case_management_select on public.case_management for select to authenticated
  using (exists (select 1 from public.cases c where c.id = case_id));
create policy case_management_update on public.case_management for update to authenticated
  using ((select public.current_user_has_permission('cases.manage.own'))
    and exists (select 1 from public.cases c where c.id = case_id and c.owner_id = (select auth.uid())))
  with check ((select public.current_user_has_permission('cases.manage.own'))
    and exists (select 1 from public.cases c where c.id = case_id and c.owner_id = (select auth.uid())));

-- Asignaciones y auditoría: solo lectura, con la visibilidad del caso.
create policy case_assignments_select on public.case_assignments for select to authenticated
  using (exists (select 1 from public.cases c where c.id = case_id));
create policy case_audit_log_select on public.case_audit_log for select to authenticated
  using (((select public.current_user_has_permission('audit.read.team'))
      or (select public.current_user_has_permission('audit.read.own')))
    and exists (select 1 from public.cases c where c.id = case_id));
