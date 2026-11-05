-- INTELLIBACKLOG · Fase 1: modelo de datos N2, permisos, historial y reglas de negocio en la base.
-- Se aplica sobre 20261028000000_init_intellibacklog.sql sin perder datos (no edita la migración anterior).
-- Equivalencias con los nombres de la especificación: ver docs/AVANCE.md.

-- ---------------------------------------------------------------------------
-- Utilidades
-- ---------------------------------------------------------------------------
-- Normaliza para comparar: sin tildes, sin mayúsculas, sin espacios ni signos ("Error De Usuario" = "error de usuario").
create function public.normalize_text(p text) returns text
language sql immutable set search_path = ''
as $$
  select nullif(regexp_replace(lower(translate(coalesce(p, ''), 'áéíóúüñÁÉÍÓÚÜÑ' || chr(160), 'aeiouunaeiouun ')), '[^a-z0-9]+', '', 'g'), '')
$$;

-- ---------------------------------------------------------------------------
-- Áreas (para replicar a otras áreas; todo lo operativo lleva area_id)
-- ---------------------------------------------------------------------------
create table public.areas (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
insert into public.areas (code, name) values ('SN2', 'Soporte de Aplicaciones Nivel 2');

create function public.default_area_id() returns uuid
language sql stable set search_path = ''
as $$ select id from public.areas where code = 'SN2' $$;

alter table public.profiles add column area_id uuid not null default public.default_area_id() references public.areas (id);

create function public.current_user_area_id() returns uuid
language sql stable security definer set search_path = ''
as $$ select area_id from public.profiles where id = (select auth.uid()) and is_active $$;
revoke all on function public.current_user_area_id() from public, anon;
grant execute on function public.current_user_area_id() to authenticated;

-- ---------------------------------------------------------------------------
-- Permisos nuevos (el administrador NO recibe permisos sobre casos)
-- ---------------------------------------------------------------------------
insert into public.role_permissions (role_id, permission)
select r.id, p.permission
from public.roles r
join (values
  ('ANALYST_N2', 'cases.export.own'),
  ('LEADER_N2', 'cases.manage.team'),
  ('LEADER_N2', 'cases.reopen'),
  ('LEADER_N2', 'cases.void'),
  ('LEADER_N2', 'cases.import'),
  ('LEADER_N2', 'cases.export.all'),
  ('ADMIN', 'catalogs.manage'),
  ('ADMIN', 'parameters.manage')
) as p (code, permission) on p.code = r.code
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Catálogos
-- ---------------------------------------------------------------------------
create table public.providers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index providers_name_norm on public.providers (public.normalize_text(name));

create table public.applications (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  provider_id uuid references public.providers (id) on delete restrict,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index applications_name_norm on public.applications (public.normalize_text(name));

-- Equivalencias de nombres (ORION/Orion, E-TRADING/Etrading…) para importar sin duplicar aplicaciones.
create table public.application_aliases (
  alias text not null,
  alias_norm text primary key generated always as (public.normalize_text(alias)) stored,
  application_id uuid not null references public.applications (id) on delete cascade
);

create function public.resolve_application(p text) returns uuid
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select id from public.applications where public.normalize_text(name) = public.normalize_text(p)),
    (select application_id from public.application_aliases where alias_norm = public.normalize_text(p))
  )
$$;
revoke all on function public.resolve_application(text) from public, anon;
grant execute on function public.resolve_application(text) to authenticated;

create table public.management_statuses (
  id smallint generated always as identity primary key,
  name text not null,
  category text not null check (category in ('en_gestion', 'pendiente_tercero', 'escalado', 'cerrado')),
  sort_order int not null default 0,
  is_closing boolean not null default false,
  is_active boolean not null default true,
  check (is_closing = (category = 'cerrado'))
);
create unique index management_statuses_name_norm on public.management_statuses (public.normalize_text(name));

create table public.error_types (
  id smallint generated always as identity primary key,
  name text not null,
  is_active boolean not null default true
);
create unique index error_types_name_norm on public.error_types (public.normalize_text(name));

create table public.helpeople_statuses (
  name text primary key,
  sort_order int not null default 0
);

create table public.root_cause_catalog (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications (id) on delete restrict,
  code text not null,
  group_name text not null check (group_name in ('Tecnológico', 'No tecnológico')),
  origin text,
  origin_detail text,
  detail text,
  detail2 text,
  final_cause text not null check (length(trim(final_cause)) > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (application_id, code, final_cause)
);
create index root_cause_catalog_app_idx on public.root_cause_catalog (application_id) where is_active;

insert into public.management_statuses (name, category, sort_order, is_closing) values
  ('Diagnostico SN2', 'en_gestion', 1, false),
  ('Pendiente Respuesta Usuario', 'pendiente_tercero', 2, false),
  ('Pendiente Respuesta Infraestructura', 'pendiente_tercero', 3, false),
  ('Pendiente Ejecución SBD', 'pendiente_tercero', 4, false),
  ('Pendiente Ejecución Operadores', 'pendiente_tercero', 5, false),
  ('Escalado Al Proveedor', 'escalado', 6, false),
  ('Escalado Al Administrador', 'escalado', 7, false),
  ('Cerrada', 'cerrado', 8, true);

insert into public.error_types (name) values
  ('Error de Aplicación'), ('Error de Infraestructura'), ('Error de Usuario'),
  ('Solicitud Información'), ('Cambio de Datos'), ('Requerimiento');

insert into public.helpeople_statuses (name, sort_order) values
  ('Abierta', 1), ('Aceptada', 2), ('Pendiente por Aceptación', 3), ('Suspendida', 4), ('Cerrada', 5), ('Anulada', 6);

-- Parámetros por área. Los valores por defecto son decisiones pendientes de confirmar con el líder (ver docs/AVANCE.md).
create table public.app_parameters (
  area_id uuid not null default public.default_area_id() references public.areas (id),
  key text not null,
  value text not null,
  description text,
  updated_at timestamptz not null default now(),
  primary key (area_id, key)
);
insert into public.app_parameters (key, value, description) values
  ('days_without_management', '5', 'Días sin gestión para marcar un caso abierto como inconsistente.'),
  ('days_without_provider_response', '5', 'Días sin respuesta del proveedor para marcar un caso escalado.'),
  ('hours_due_soon', '48', 'Horas para considerar que un caso está por vencer.'),
  ('solution_time_mode', 'calendario', 'Cómo se calcula el tiempo de solución: calendario (minutos corridos) o habil.'),
  ('first_response_rule', 'primer_evento', 'Primera respuesta SN2: primer evento (novedad o cambio) hecho por un usuario.'),
  ('priority_source', 'analista', 'Quién define la prioridad: analista o helpeople.'),
  ('helpeople_owner_column', 'USUARIO RADICA', 'Columna de Base SN1 que define el dueño de casos nuevos.'),
  ('helpeople_unregistered_mode', 'sin_registrar', 'Qué hacer con solicitudes de Helpeople que no existen: sin_registrar o crear.');

-- ---------------------------------------------------------------------------
-- Casos: columnas nuevas
-- ---------------------------------------------------------------------------
alter table public.cases
  add column area_id uuid not null default public.default_area_id() references public.areas (id),
  add column application_id uuid references public.applications (id) on delete restrict,
  add column received_at timestamptz,
  add column due_at timestamptz,
  add column sla_met boolean,
  add column origin text not null default 'manual' check (origin in ('correo', 'importacion_helpeople', 'migracion', 'manual', 'demo')),
  add column migration_flags text[] not null default '{}',
  add column import_bypass boolean not null default false,
  add column voided_at timestamptz,
  add column voided_by uuid references public.profiles (id) on delete set null,
  add column void_reason text;

update public.cases set origin = 'demo' where is_demo;

-- La unicidad pasa a ser por área.
alter table public.cases drop constraint cases_request_id_key;
alter table public.cases add constraint cases_area_request_unique unique (area_id, request_id);

-- El estado de la lista se deriva del estado de gestión (lo mantiene un trigger).
alter table public.cases drop constraint cases_status_check;
alter table public.cases add constraint cases_status_check
  check (status in ('Asignado', 'En gestión', 'Pendiente de tercero', 'Escalado', 'Cerrado', 'Anulado'));

create index cases_application_idx on public.cases (application_id);
create index cases_received_idx on public.cases (received_at);
create index cases_area_status_idx on public.cases (area_id, status);

-- ---------------------------------------------------------------------------
-- Gestión: columnas nuevas y relajación de límites para datos migrados
-- ---------------------------------------------------------------------------
alter table public.case_management
  add column management_status_id smallint references public.management_statuses (id) on delete restrict,
  add column error_type_id smallint references public.error_types (id) on delete restrict,
  add column root_cause_id uuid references public.root_cause_catalog (id) on delete restrict,
  add column root_cause_original text,
  add column root_cause_unmapped boolean not null default false;

-- Las observaciones migradas pueden pasar de 1.000 caracteres; el límite aplica solo a novedades nuevas (en add_case_note).
alter table public.case_management drop constraint case_management_observations_check;
alter table public.case_management drop constraint case_management_root_cause_check;
alter table public.case_management add constraint case_management_case_status_fk
  foreign key (case_status) references public.helpeople_statuses (name) not valid;

create index case_management_status_idx on public.case_management (management_status_id);
create index case_management_error_idx on public.case_management (error_type_id);
create index case_management_root_cause_idx on public.case_management (root_cause_id);

-- Relleno de ids para filas existentes (sin disparar la auditoría).
alter table public.case_management disable trigger user;
update public.case_management cm set management_status_id = s.id, current_management_status = s.name
  from public.management_statuses s where public.normalize_text(cm.current_management_status) = public.normalize_text(s.name);
update public.case_management cm set error_type_id = t.id, error_type = t.name
  from public.error_types t where public.normalize_text(cm.error_type) = public.normalize_text(t.name);
alter table public.case_management enable trigger user;

-- ---------------------------------------------------------------------------
-- Importaciones, solicitudes de Helpeople y correos (diseño: el lector de Outlook queda fuera de alcance)
-- ---------------------------------------------------------------------------
create table public.imports (
  id uuid primary key default gen_random_uuid(),
  area_id uuid not null default public.default_area_id() references public.areas (id),
  type text not null check (type in ('historico', 'catalogo_causa_raiz', 'helpeople')),
  file_name text,
  user_id uuid default auth.uid() references public.profiles (id) on delete set null,
  rows_read int not null default 0,
  rows_created int not null default 0,
  rows_updated int not null default 0,
  rows_rejected int not null default 0,
  details jsonb not null default '[]'::jsonb,
  status text not null default 'en_proceso' check (status in ('en_proceso', 'terminada', 'fallida')),
  created_at timestamptz not null default now(),
  finished_at timestamptz
);

create table public.helpeople_requests (
  area_id uuid not null default public.default_area_id() references public.areas (id),
  request_id text not null,
  helpeople_status text,
  order_number text,
  order_status text,
  started_at timestamptz,
  due_at timestamptz,
  nature text,
  service text,
  activity text,
  application text,
  filed_by text,
  received_by text,
  responsible_user text,
  responsible_name text,
  description text,
  sla_compliance text,
  closed_at timestamptz,
  import_id uuid references public.imports (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (area_id, request_id)
);

create table public.processed_emails (
  id uuid primary key default gen_random_uuid(),
  area_id uuid not null default public.default_area_id() references public.areas (id),
  message_id text not null,
  received_at timestamptz,
  subject text,
  request_id text,
  case_id uuid references public.cases (id) on delete set null,
  status text not null default 'pendiente' check (status in ('pendiente', 'creado', 'duplicado', 'rechazado')),
  error text,
  created_at timestamptz not null default now(),
  unique (area_id, message_id)
);

-- ---------------------------------------------------------------------------
-- Historial: tipos de evento nuevos y escritura con metadatos
-- ---------------------------------------------------------------------------
-- Equivalencias (especificación → código): creacion=CASE_CREATED, cambio_estado=STATUS_CHANGED, cambio_campo=FIELD_CHANGED,
-- novedad=NOVELTY, escalado_proveedor=PROVIDER_ESCALATED, respuesta_proveedor=PROVIDER_RESPONSE, escalado_n3=ESCALATED,
-- reasignacion=ASSIGNED/REASSIGNED, cierre=CASE_CLOSED, reapertura=CASE_REOPENED, anulacion=CASE_VOIDED, importacion=IMPORTED.
alter table public.case_audit_log drop constraint case_audit_log_event_type_check;
alter table public.case_audit_log add constraint case_audit_log_event_type_check check (event_type in (
  'CASE_CREATED', 'ASSIGNED', 'REASSIGNED', 'STATUS_CHANGED', 'PRIORITY_CHANGED', 'MANAGEMENT_UPDATED',
  'NOVELTY', 'ESCALATED', 'DATES_UPDATED', 'RESULT_UPDATED', 'ROOT_CAUSE_UPDATED', 'CASE_CLOSED', 'CASE_REOPENED',
  'PROVIDER_ESCALATED', 'PROVIDER_RESPONSE', 'CASE_VOIDED', 'IMPORTED', 'FIELD_CHANGED'
));
create index case_audit_log_event_idx on public.case_audit_log (event_type, created_at);

create function public.write_audit_ex(
  p_case_id uuid, p_event_type text, p_field text, p_label text, p_old text, p_new text, p_description text, p_metadata jsonb
) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.case_audit_log (case_id, actor_id, actor_name, event_type, field, field_label, old_value, new_value, description, metadata)
  values (
    p_case_id, (select auth.uid()),
    coalesce((select full_name from public.profiles where id = (select auth.uid())), 'Sistema'),
    p_event_type, p_field, p_label, p_old, p_new, p_description, coalesce(p_metadata, '{}'::jsonb)
  );
end $$;
revoke all on function public.write_audit_ex(uuid, text, text, text, text, text, text, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Nadie borra casos
-- ---------------------------------------------------------------------------
create function public.block_case_delete() returns trigger
language plpgsql set search_path = ''
as $$ begin raise exception 'Los casos no se pueden eliminar. Usa la anulación con motivo.'; end $$;
create trigger cases_no_delete before delete on public.cases for each row execute function public.block_case_delete();
create trigger cases_no_truncate before truncate on public.cases for each statement execute function public.block_case_delete();
create trigger case_management_no_delete before delete on public.case_management for each row execute function public.block_case_delete();
create trigger case_management_no_truncate before truncate on public.case_management for each statement execute function public.block_case_delete();

-- ---------------------------------------------------------------------------
-- Triggers de casos
-- ---------------------------------------------------------------------------
create function public.trg_cases_before_write() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_app uuid;
begin
  new.request_id := trim(new.request_id);
  if new.request_id = '' then raise exception 'El número de solicitud es obligatorio.'; end if;

  if tg_op = 'INSERT' then
    new.received_at := coalesce(new.received_at, now());
  elsif new.owner_id is distinct from old.owner_id and v_uid is not null
    and not public.current_user_has_permission('cases.assign') then
    raise exception 'Solo el líder puede reasignar casos.';
  end if;

  -- La aplicación sale del catálogo: se guarda el id y el nombre oficial.
  if new.application_id is not null and (tg_op = 'INSERT' or new.application_id is distinct from old.application_id) then
    new.application := (select name from public.applications where id = new.application_id);
  elsif new.application is not null and (tg_op = 'INSERT' or new.application is distinct from old.application) then
    v_app := public.resolve_application(new.application);
    if v_app is not null then
      new.application_id := v_app;
      new.application := (select name from public.applications where id = v_app);
    elsif v_uid is not null and new.origin not in ('demo', 'migracion') then
      raise exception 'La aplicación "%" no está en el catálogo. Elígela de la lista.', new.application;
    end if;
  end if;
  return new;
end $$;
create trigger cases_before_write before insert or update on public.cases
  for each row execute function public.trg_cases_before_write();

-- Un caso nuevo crea su gestión con la fecha de recepción (calculada por la base, no por el cliente).
create or replace function public.trg_cases_after_insert() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare v_owner text;
begin
  perform public.write_audit(new.id, 'CASE_CREATED', null, null, null, null, 'Caso creado: ' || new.request_id);
  insert into public.case_management (case_id, received_by_n2_at) values (new.id, new.received_at);
  if new.owner_id is not null then
    select full_name into v_owner from public.profiles where id = new.owner_id;
    insert into public.case_assignments (case_id, assigned_to, assigned_by) values (new.id, new.owner_id, (select auth.uid()));
    perform public.write_audit(new.id, 'ASSIGNED', 'owner', 'Responsable', null, v_owner, 'Caso asignado a ' || v_owner);
  end if;
  return new;
end $$;

-- Cambios de datos del caso hechos por el analista o el líder.
create function public.trg_cases_after_update_fields() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare r record; v_old jsonb := to_jsonb(old); v_new jsonb := to_jsonb(new);
begin
  for r in select * from (values
    ('provider_service_number', 'Ticket del proveedor'),
    ('subject', 'Asunto del caso'),
    ('application', 'Aplicación')
  ) as t (col, label)
  loop
    if (v_old -> r.col) is distinct from (v_new -> r.col) then
      perform public.write_audit(new.id, 'FIELD_CHANGED', r.col, r.label, v_old ->> r.col, v_new ->> r.col, r.label || ' actualizado');
    end if;
  end loop;
  return new;
end $$;
create trigger cases_after_update_fields after update on public.cases
  for each row execute function public.trg_cases_after_update_fields();

-- ---------------------------------------------------------------------------
-- Gestión: validaciones, campos calculados y cierre
-- ---------------------------------------------------------------------------
create or replace function public.trg_case_management_before_update() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_action text := coalesce(current_setting('app.action', true), '');
  v_case public.cases%rowtype;
  v_status public.management_statuses%rowtype;
  v_old_status public.management_statuses%rowtype;
  v_type public.error_types%rowtype;
  v_cause public.root_cause_catalog%rowtype;
  v_bypass boolean;
  v_closing boolean := false;
  v_was_closing boolean := false;
  v_missing text[] := '{}';
  v_old jsonb;
  v_new jsonb;
  v_derived text[] := array['last_managed_at', 'closed_at', 'updated_by', 'created_at', 'updated_at',
    'first_response_by_n2_at', 'solution_minutes', 'provider_name', 'root_cause', 'root_cause_group'];
begin
  select * into v_case from public.cases where id = new.case_id;
  -- Importaciones del servidor (sin sesión de usuario) pueden cargar histórico con validaciones relajadas.
  v_bypass := v_uid is null and v_case.import_bypass;

  -- 1. Catálogos: lo que se escribe debe existir (se acepta el nombre o el id).
  if new.current_management_status is distinct from old.current_management_status then
    if new.current_management_status is null then
      new.management_status_id := null;
    else
      select * into v_status from public.management_statuses
        where public.normalize_text(name) = public.normalize_text(new.current_management_status) and (is_active or v_bypass);
      if not found then raise exception 'Estado de gestión no válido: "%".', new.current_management_status; end if;
      new.management_status_id := v_status.id;
      new.current_management_status := v_status.name;
    end if;
  elsif new.management_status_id is distinct from old.management_status_id then
    select * into v_status from public.management_statuses where id = new.management_status_id;
    new.current_management_status := v_status.name;
  end if;

  if new.error_type is distinct from old.error_type then
    if new.error_type is null then
      new.error_type_id := null;
    else
      select * into v_type from public.error_types where public.normalize_text(name) = public.normalize_text(new.error_type) and (is_active or v_bypass);
      if not found then raise exception 'Tipo de error no válido: "%".', new.error_type; end if;
      new.error_type_id := v_type.id;
      new.error_type := v_type.name;
    end if;
  elsif new.error_type_id is distinct from old.error_type_id then
    select * into v_type from public.error_types where id = new.error_type_id;
    new.error_type := v_type.name;
  end if;

  -- 2. Causa raíz: del catálogo y de la aplicación del caso (el grupo y el texto los pone la base).
  if new.root_cause_id is distinct from old.root_cause_id then
    if new.root_cause_id is null then
      new.root_cause := null; new.root_cause_group := null;
    else
      select * into v_cause from public.root_cause_catalog where id = new.root_cause_id;
      if not v_bypass and (not v_cause.is_active or v_cause.application_id is distinct from v_case.application_id) then
        raise exception 'La causa raíz no corresponde a la aplicación del caso. Elige una del catálogo de esa aplicación.';
      end if;
      new.root_cause := v_cause.final_cause;
      new.root_cause_group := v_cause.group_name;
      new.root_cause_unmapped := false;
    end if;
  end if;

  -- 3. ¿Cambió algo realmente? Si no, se ignoran también los intentos de tocar columnas automáticas.
  v_old := to_jsonb(old) - v_derived;
  v_new := to_jsonb(new) - v_derived;
  if v_old is not distinct from v_new then
    new.last_managed_at := old.last_managed_at; new.closed_at := old.closed_at; new.updated_by := old.updated_by;
    new.updated_at := old.updated_at; new.first_response_by_n2_at := old.first_response_by_n2_at;
    new.solution_minutes := old.solution_minutes; new.provider_name := old.provider_name;
    new.root_cause := old.root_cause; new.root_cause_group := old.root_cause_group;
    return new;
  end if;

  select coalesce(is_closing, false) into v_closing from public.management_statuses where id = new.management_status_id;
  select coalesce(is_closing, false) into v_was_closing from public.management_statuses where id = old.management_status_id;
  v_closing := coalesce(v_closing, false);
  v_was_closing := coalesce(v_was_closing, false);

  -- 4. Reabrir solo con el procedimiento del líder (con motivo).
  if v_was_closing and not v_closing and v_uid is not null and v_action <> 'reopen' then
    raise exception 'Un caso cerrado solo lo reabre el líder, indicando el motivo.';
  end if;

  -- 5. Escalar al proveedor exige el ticket del proveedor.
  if public.normalize_text(new.current_management_status) = 'escaladoalproveedor'
    and new.management_status_id is distinct from old.management_status_id
    and not v_bypass and nullif(trim(coalesce(v_case.provider_service_number, '')), '') is null then
    raise exception 'Para escalar al proveedor registra primero el ticket del proveedor (Helpdesk proveedor).';
  end if;

  -- 6. Cierre: campos obligatorios, ni desde la interfaz ni desde la API.
  if v_closing and not v_was_closing and not v_bypass then
    if new.error_type_id is null then v_missing := array_append(v_missing, 'tipo de error'); end if;
    if new.root_cause_id is null then v_missing := array_append(v_missing, 'causa raíz'); end if;
    if new.customer_affected is null then v_missing := array_append(v_missing, 'si afectó al cliente'); end if;
    if new.caused_outage is null then v_missing := array_append(v_missing, 'si causó indisponibilidad'); end if;
    if new.caused_outage and new.outage_minutes is null then v_missing := array_append(v_missing, 'minutos de indisponibilidad'); end if;
    if new.correction_applied is null then v_missing := array_append(v_missing, 'si requirió corrección'); end if;
    if new.resolved_on_first_delivery is null then v_missing := array_append(v_missing, 'si resultó en primera entrega'); end if;
    if array_length(v_missing, 1) > 0 then
      raise exception 'No se puede cerrar el caso. Falta: %.', array_to_string(v_missing, ', ');
    end if;
  end if;

  -- 7. Campos calculados (nunca los escribe el cliente).
  if not (v_bypass and new.last_managed_at is distinct from old.last_managed_at) then
    new.last_managed_at := now();
  end if;
  if v_uid is not null then new.updated_by := v_uid; end if;
  new.updated_at := now();

  if old.first_response_by_n2_at is null and v_uid is not null then
    new.first_response_by_n2_at := now();
  elsif not v_bypass then
    new.first_response_by_n2_at := old.first_response_by_n2_at;
  end if;

  new.provider_name := case
    when public.normalize_text(new.current_management_status) = 'escaladoalproveedor'
      then (select p.name from public.applications a join public.providers p on p.id = a.provider_id where a.id = v_case.application_id)
    else null end;

  if v_closing and not v_was_closing then
    if not (v_bypass and new.closed_at is not null) then new.closed_at := now(); end if;
    if not (v_bypass and new.solution_minutes is not null) then
      new.solution_minutes := case when coalesce(new.received_by_n2_at, v_case.received_at) is null then null
        else greatest(0, round(extract(epoch from (new.closed_at - coalesce(new.received_by_n2_at, v_case.received_at))) / 60)) end;
    end if;
  elsif v_was_closing and not v_closing then
    new.closed_at := null; new.solution_minutes := null;
  else
    new.closed_at := old.closed_at; new.solution_minutes := old.solution_minutes;
  end if;
  return new;
end $$;

-- El estado de la lista del caso sigue al estado de gestión.
create function public.trg_case_management_sync_status() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare v_category text; v_list_status text;
begin
  select category into v_category from public.management_statuses where id = new.management_status_id;
  v_list_status := case v_category
    when 'en_gestion' then 'En gestión' when 'pendiente_tercero' then 'Pendiente de tercero'
    when 'escalado' then 'Escalado' when 'cerrado' then 'Cerrado' else 'Asignado' end;
  update public.cases set status = v_list_status
    where id = new.case_id and voided_at is null and status is distinct from v_list_status;
  return new;
end $$;
create trigger case_management_sync_status after update on public.case_management
  for each row when (old.management_status_id is distinct from new.management_status_id)
  execute function public.trg_case_management_sync_status();

create or replace function public.trg_case_management_after_update() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_old jsonb := to_jsonb(old);
  v_new jsonb := to_jsonb(new);
  v_action text := coalesce(current_setting('app.action', true), '');
  r record;
  v_event text;
  v_desc text;
  v_closing boolean;
  v_was_closing boolean;
begin
  -- Una carga de histórico escribe su propio evento de importación.
  if (select auth.uid()) is null and (select import_bypass from public.cases where id = new.case_id) then
    return new;
  end if;
  select coalesce(is_closing, false) into v_closing from public.management_statuses where id = new.management_status_id;
  select coalesce(is_closing, false) into v_was_closing from public.management_statuses where id = old.management_status_id;
  v_closing := coalesce(v_closing, false);
  v_was_closing := coalesce(v_was_closing, false);

  for r in select * from (values
    ('current_management_status', 'Estado de gestión', 'STATUS_CHANGED'),
    ('case_status', 'Estado en Helpeople', 'IMPORTED'),
    ('priority', 'Prioridad', 'PRIORITY_CHANGED'),
    ('error_type', 'Tipo de error', 'MANAGEMENT_UPDATED'),
    ('customer_affected', 'Afectación al cliente', 'MANAGEMENT_UPDATED'),
    ('escalated_to_n3', 'Escalamiento a N3', 'ESCALATED'),
    ('last_provider_response_at', 'Respuesta del proveedor', 'PROVIDER_RESPONSE'),
    ('received_by_n2_at', 'Fecha de recepción por SN2', 'DATES_UPDATED'),
    ('outage_minutes', 'Tiempo de indisponibilidad', 'RESULT_UPDATED'),
    ('resolved_on_first_delivery', 'Resultado en primera entrega', 'RESULT_UPDATED'),
    ('caused_outage', 'Indisponibilidad causada', 'RESULT_UPDATED'),
    ('correction_applied', 'Corrección realizada', 'RESULT_UPDATED'),
    ('root_cause', 'Causa raíz', 'ROOT_CAUSE_UPDATED')
  ) as t (col, label, etype)
  loop
    if (v_old -> r.col) is distinct from (v_new -> r.col) then
      v_event := r.etype;
      v_desc := r.label || ' actualizado';
      if r.col = 'current_management_status' then
        if v_closing and not v_was_closing then v_event := 'CASE_CLOSED'; v_desc := 'Caso cerrado';
        elsif v_was_closing and not v_closing then
          -- Con el procedimiento de reapertura el evento (con motivo) lo escribe la función.
          if v_action = 'reopen' then continue; end if;
          v_event := 'CASE_REOPENED'; v_desc := 'Caso reabierto';
        elsif public.normalize_text(new.current_management_status) = 'escaladoalproveedor' then
          v_event := 'PROVIDER_ESCALATED'; v_desc := 'Caso escalado al proveedor';
        end if;
      elsif r.col = 'escalated_to_n3' then v_desc := 'Caso escalado a N3';
      elsif r.col = 'last_provider_response_at' then v_desc := 'Respuesta del proveedor registrada';
      end if;
      perform public.write_audit(new.case_id, v_event, r.col, r.label, v_old ->> r.col, v_new ->> r.col, v_desc);
    end if;
  end loop;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Procedimientos (acciones del caso). Validan el permiso dentro de la función.
-- ---------------------------------------------------------------------------
create function public.current_user_can_manage_case(p_case_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.cases c
    left join public.case_management cm on cm.case_id = c.id
    left join public.management_statuses s on s.id = cm.management_status_id
    where c.id = p_case_id and c.voided_at is null
      and ((public.current_user_has_permission('cases.manage.team') and c.area_id = public.current_user_area_id())
        or (public.current_user_has_permission('cases.manage.own') and c.owner_id = (select auth.uid()) and not coalesce(s.is_closing, false)))
  )
$$;
revoke all on function public.current_user_can_manage_case(uuid) from public, anon;
grant execute on function public.current_user_can_manage_case(uuid) to authenticated;

-- Novedad: cada una es un evento con autor y fecha automáticos; nadie la edita ni la borra.
create function public.add_case_note(p_case_id uuid, p_text text) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_text text := trim(coalesce(p_text, '')); v_old text;
begin
  if not public.current_user_can_manage_case(p_case_id) then raise exception 'No tienes permiso para registrar novedades en este caso.'; end if;
  if v_text = '' then raise exception 'Escribe la novedad antes de guardarla.'; end if;
  if length(v_text) > 1000 then raise exception 'La novedad no puede superar 1.000 caracteres.'; end if;
  select observations into v_old from public.case_management where case_id = p_case_id;
  update public.case_management set observations = v_text where case_id = p_case_id;
  perform public.write_audit(p_case_id, 'NOVELTY', 'observations', 'Novedad de gestión', v_old, v_text, 'Novedad de gestión registrada');
end $$;

create function public.register_provider_response(p_case_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.current_user_can_manage_case(p_case_id) then raise exception 'No tienes permiso para gestionar este caso.'; end if;
  if (select provider_name from public.case_management where case_id = p_case_id) is null then
    raise exception 'El caso no está escalado al proveedor.';
  end if;
  update public.case_management set last_provider_response_at = now() where case_id = p_case_id;
end $$;

create function public.escalate_to_n3(p_case_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.current_user_can_manage_case(p_case_id) then raise exception 'No tienes permiso para gestionar este caso.'; end if;
  if coalesce((select escalated_to_n3 from public.case_management where case_id = p_case_id), false) then
    raise exception 'El caso ya fue escalado a N3.';
  end if;
  update public.case_management set escalated_to_n3 = true, escalated_to_n3_at = now() where case_id = p_case_id;
end $$;

create function public.reopen_case(p_case_id uuid, p_reason text, p_status text default 'Diagnostico SN2') returns void
language plpgsql security definer set search_path = ''
as $$
declare v_reason text := trim(coalesce(p_reason, '')); v_cm public.case_management%rowtype;
begin
  if not public.current_user_has_permission('cases.reopen') then raise exception 'Solo el líder puede reabrir casos.'; end if;
  if length(v_reason) < 5 then raise exception 'Indica el motivo de la reapertura (mínimo 5 caracteres).'; end if;
  select cm.* into v_cm from public.case_management cm
    join public.cases c on c.id = cm.case_id
    where cm.case_id = p_case_id and c.voided_at is null and c.area_id = public.current_user_area_id();
  if not found then raise exception 'No existe el caso o no puedes gestionarlo.'; end if;
  if not exists (select 1 from public.management_statuses where id = v_cm.management_status_id and is_closing) then
    raise exception 'El caso no está cerrado.';
  end if;
  perform set_config('app.action', 'reopen', true);
  update public.case_management set current_management_status = p_status where case_id = p_case_id;
  perform set_config('app.action', '', true);
  perform public.write_audit_ex(p_case_id, 'CASE_REOPENED', 'current_management_status', 'Estado de gestión', 'Cerrada', p_status,
    'Caso reabierto: ' || v_reason,
    jsonb_build_object('reason', v_reason, 'previous_closure', jsonb_build_object(
      'closed_at', v_cm.closed_at, 'solution_minutes', v_cm.solution_minutes, 'error_type', v_cm.error_type,
      'root_cause', v_cm.root_cause, 'root_cause_group', v_cm.root_cause_group)));
end $$;

create function public.void_case(p_case_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_reason text := trim(coalesce(p_reason, ''));
begin
  if not public.current_user_has_permission('cases.void') then raise exception 'Solo el líder puede anular casos.'; end if;
  if length(v_reason) < 5 then raise exception 'Indica el motivo de la anulación (mínimo 5 caracteres).'; end if;
  update public.cases set voided_at = now(), voided_by = (select auth.uid()), void_reason = v_reason, status = 'Anulado'
    where id = p_case_id and voided_at is null and area_id = public.current_user_area_id();
  if not found then raise exception 'No existe el caso, ya está anulado o no puedes gestionarlo.'; end if;
  perform public.write_audit_ex(p_case_id, 'CASE_VOIDED', null, null, null, null, 'Caso anulado: ' || v_reason, jsonb_build_object('reason', v_reason));
end $$;

revoke all on function public.add_case_note(uuid, text), public.register_provider_response(uuid), public.escalate_to_n3(uuid),
  public.reopen_case(uuid, text, text), public.void_case(uuid, text) from public, anon;
grant execute on function public.add_case_note(uuid, text), public.register_provider_response(uuid), public.escalate_to_n3(uuid),
  public.reopen_case(uuid, text, text), public.void_case(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Privilegios
-- ---------------------------------------------------------------------------
revoke all on public.areas, public.providers, public.applications, public.application_aliases, public.management_statuses,
  public.error_types, public.helpeople_statuses, public.root_cause_catalog, public.app_parameters, public.imports,
  public.helpeople_requests, public.processed_emails from anon, authenticated;

grant select on public.areas, public.providers, public.applications, public.application_aliases, public.management_statuses,
  public.error_types, public.helpeople_statuses, public.root_cause_catalog, public.app_parameters,
  public.imports, public.helpeople_requests to authenticated;
-- Catálogos: el administrador crea y edita; nadie borra (se desactivan).
grant insert, update on public.providers, public.applications, public.application_aliases, public.management_statuses,
  public.error_types, public.root_cause_catalog to authenticated;
grant update (value) on public.app_parameters to authenticated;

-- Casos: inserción y edición solo en columnas permitidas.
revoke insert, update on public.cases from authenticated;
grant insert (request_id, provider_service_number, application_id, application, subject, affected_user, email_subject,
  assigned_recipient, location, phone, description, related_request_ids, due_date, due_at, owner_id, received_at)
  on public.cases to authenticated;
grant update (owner_id, provider_service_number, application_id, application, subject) on public.cases to authenticated;

-- Gestión: lo calculado (fechas, tiempos, proveedor, N3, observaciones, estado Helpeople) no es editable por el cliente.
revoke update on public.case_management from authenticated;
grant update (
  current_management_status, management_status_id, error_type, error_type_id, priority, customer_affected,
  caused_outage, outage_minutes, correction_applied, resolved_on_first_delivery, root_cause_id
) on public.case_management to authenticated;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.areas enable row level security;
alter table public.providers enable row level security;
alter table public.applications enable row level security;
alter table public.application_aliases enable row level security;
alter table public.management_statuses enable row level security;
alter table public.error_types enable row level security;
alter table public.helpeople_statuses enable row level security;
alter table public.root_cause_catalog enable row level security;
alter table public.app_parameters enable row level security;
alter table public.imports enable row level security;
alter table public.helpeople_requests enable row level security;
alter table public.processed_emails enable row level security;

create policy areas_select on public.areas for select to authenticated using (true);
create policy helpeople_statuses_select on public.helpeople_statuses for select to authenticated using (true);

create policy providers_select on public.providers for select to authenticated using (true);
create policy providers_insert on public.providers for insert to authenticated with check ((select public.current_user_has_permission('catalogs.manage')));
create policy providers_update on public.providers for update to authenticated
  using ((select public.current_user_has_permission('catalogs.manage'))) with check ((select public.current_user_has_permission('catalogs.manage')));

create policy applications_select on public.applications for select to authenticated using (true);
create policy applications_insert on public.applications for insert to authenticated with check ((select public.current_user_has_permission('catalogs.manage')));
create policy applications_update on public.applications for update to authenticated
  using ((select public.current_user_has_permission('catalogs.manage'))) with check ((select public.current_user_has_permission('catalogs.manage')));

create policy application_aliases_select on public.application_aliases for select to authenticated using (true);
create policy application_aliases_insert on public.application_aliases for insert to authenticated with check ((select public.current_user_has_permission('catalogs.manage')));
create policy application_aliases_update on public.application_aliases for update to authenticated
  using ((select public.current_user_has_permission('catalogs.manage'))) with check ((select public.current_user_has_permission('catalogs.manage')));

create policy management_statuses_select on public.management_statuses for select to authenticated using (true);
create policy management_statuses_insert on public.management_statuses for insert to authenticated with check ((select public.current_user_has_permission('catalogs.manage')));
create policy management_statuses_update on public.management_statuses for update to authenticated
  using ((select public.current_user_has_permission('catalogs.manage'))) with check ((select public.current_user_has_permission('catalogs.manage')));

create policy error_types_select on public.error_types for select to authenticated using (true);
create policy error_types_insert on public.error_types for insert to authenticated with check ((select public.current_user_has_permission('catalogs.manage')));
create policy error_types_update on public.error_types for update to authenticated
  using ((select public.current_user_has_permission('catalogs.manage'))) with check ((select public.current_user_has_permission('catalogs.manage')));

create policy root_cause_catalog_select on public.root_cause_catalog for select to authenticated using (true);
create policy root_cause_catalog_insert on public.root_cause_catalog for insert to authenticated with check ((select public.current_user_has_permission('catalogs.manage')));
create policy root_cause_catalog_update on public.root_cause_catalog for update to authenticated
  using ((select public.current_user_has_permission('catalogs.manage'))) with check ((select public.current_user_has_permission('catalogs.manage')));

create policy app_parameters_select on public.app_parameters for select to authenticated
  using (area_id = (select public.current_user_area_id()));
create policy app_parameters_update on public.app_parameters for update to authenticated
  using ((select public.current_user_has_permission('parameters.manage')) and area_id = (select public.current_user_area_id()))
  with check ((select public.current_user_has_permission('parameters.manage')) and area_id = (select public.current_user_area_id()));

create policy imports_select on public.imports for select to authenticated
  using ((select public.current_user_has_permission('cases.import')) and area_id = (select public.current_user_area_id()));
create policy helpeople_requests_select on public.helpeople_requests for select to authenticated
  using ((select public.current_user_has_permission('cases.import')) and area_id = (select public.current_user_area_id()));
-- processed_emails: sin acceso desde el cliente (lo usará un servicio autorizado).

-- Helper sin recursión de políticas: ¿el caso está cerrado?
create function public.case_is_closed(p_case_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((select s.is_closing from public.case_management cm
    join public.management_statuses s on s.id = cm.management_status_id where cm.case_id = p_case_id), false)
$$;
revoke all on function public.case_is_closed(uuid) from public, anon;
grant execute on function public.case_is_closed(uuid) to authenticated;

-- Casos: el líder ve los de su área; el analista los suyos.
drop policy cases_select on public.cases;
create policy cases_select on public.cases for select to authenticated
  using ((owner_id = (select auth.uid()) and (select public.current_user_has_permission('cases.read.own')))
    or ((select public.current_user_has_permission('cases.read.team')) and area_id = (select public.current_user_area_id())));

-- Edición del caso: líder (todos) o analista dueño mientras el caso esté abierto. Los anulados no se editan.
drop policy cases_update on public.cases;
create policy cases_update on public.cases for update to authenticated
  using (voided_at is null and (
      ((select public.current_user_has_permission('cases.assign')) and area_id = (select public.current_user_area_id()))
      or (owner_id = (select auth.uid()) and (select public.current_user_has_permission('cases.manage.own'))
        and not (select public.case_is_closed(cases.id)))))
  with check (voided_at is null);

drop policy case_management_update on public.case_management;
create policy case_management_update on public.case_management for update to authenticated
  using (
    exists (select 1 from public.cases c where c.id = case_id and c.voided_at is null and (
      ((select public.current_user_has_permission('cases.manage.team')) and c.area_id = (select public.current_user_area_id()))
      or (c.owner_id = (select auth.uid()) and (select public.current_user_has_permission('cases.manage.own'))
        and not exists (select 1 from public.management_statuses s where s.id = case_management.management_status_id and s.is_closing)))))
  with check (
    exists (select 1 from public.cases c where c.id = case_id and c.voided_at is null and (
      ((select public.current_user_has_permission('cases.manage.team')) and c.area_id = (select public.current_user_area_id()))
      or (c.owner_id = (select auth.uid()) and (select public.current_user_has_permission('cases.manage.own'))))));
