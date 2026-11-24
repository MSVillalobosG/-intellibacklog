-- INTELLIBACKLOG · Cargar Base SN1: cruce de la Base SN1 con los casos de los analistas.
--
--  1. case_list agrega al final el ESTADO de Base SN1 (helpeople_requests.order_status) como sn1_status, para que las bandejas lo muestren
--     junto al estado del caso. Solo se agrega una columna al final: las existentes no cambian. No toca ESTADO CASO ni ningún dato.
--  2. sn1_cruce: una fila por caso con lo que dice Base SN1 de él (o que no aparece en la base) y si el estado de N2 contradice al de SN1.
--     Es de solo lectura y respeta la RLS (security_invoker): el analista solo ve sus casos; el líder, los de su área.
-- La carga en sí sigue siendo import_helpeople_batch (sin cambios).

create or replace view public.case_list with (security_invoker = true) as
select
  s.*,
  case
    when s.status in ('Cerrado', 'Anulado') or s.due_eff is null then 'sin_fecha'
    when s.due_eff < now() then 'vencido'
    when (s.due_eff at time zone 'America/Bogota')::date = (now() at time zone 'America/Bogota')::date then 'hoy'
    when (s.due_eff at time zone 'America/Bogota')::date <= (now() at time zone 'America/Bogota')::date + 2 then 'dos_dias'
    else 'al_dia'
  end as due_status,
  h.order_status as sn1_status
from (
  select
    c.id, c.area_id, c.request_id, c.subject, c.application, c.application_id, c.status, c.owner_id,
    p.full_name as owner_name, c.affected_user, c.provider_service_number, c.origin, c.received_at, c.voided_at,
    coalesce(c.due_at, ((c.due_date + 1)::timestamp at time zone 'America/Bogota') - interval '1 second') as due_eff,
    cm.priority,
    case cm.priority when 'Alta' then 3 when 'Media' then 2 when 'Baja' then 1 else 0 end as priority_rank,
    cm.current_management_status as management_status,
    cm.case_status as helpeople_status,
    cm.last_managed_at, cm.closed_at, cm.escalated_to_n3, cm.provider_name
  from public.cases c
  left join public.case_management cm on cm.case_id = c.id
  left join public.profiles p on p.id = c.owner_id
) s
left join public.helpeople_requests h on h.area_id = s.area_id and h.request_id = s.request_id;

create view public.sn1_cruce with (security_invoker = true) as
select
  c.id, c.area_id, c.request_id, c.application, c.status, c.owner_id, o.full_name as owner_name,
  cm.current_management_status as management_status, cm.case_status,
  (h.request_id is not null) as in_sn1,
  h.order_status as sn1_status, h.helpeople_status as sn1_request_status, h.closed_at as sn1_closed_at, h.updated_at as sn1_loaded_at,
  case
    when h.request_id is null then null
    when c.status = 'Cerrado' and h.order_status in ('Abierta', 'Aceptada', 'Suspendida', 'Pendiente por Aceptación') then 'cerrado_en_n2_abierto_en_sn1'
    when c.status in ('Asignado', 'En gestión', 'Pendiente de tercero', 'Escalado') and h.order_status in ('Cerrada', 'Anulada') then 'abierto_en_n2_cerrado_en_sn1'
  end as mismatch
from public.cases c
left join public.case_management cm on cm.case_id = c.id
left join public.profiles o on o.id = c.owner_id
left join public.helpeople_requests h on h.area_id = c.area_id and h.request_id = c.request_id
where c.voided_at is null;

revoke all on public.sn1_cruce from anon, authenticated;
grant select on public.sn1_cruce to authenticated;
revoke all on public.case_list from anon;
grant select on public.case_list to authenticated;
