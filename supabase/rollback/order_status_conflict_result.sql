-- Manual rollback for 202612300002_order_status_conflict_result.sql.
-- This file is deliberately outside supabase/migrations so it is not applied
-- automatically by a future migration push.
begin;

drop function public.change_order_status(uuid,integer,text,text);

create function public.change_order_status(target_id uuid,expected_version integer,next_status text,change_reason text default '')
returns void language plpgsql security definer set search_path='' as $$
declare previous public.orders%rowtype;
begin
 if not(private.has_permission('orders.read') and private.has_permission('orders.write')) then
  raise exception 'forbidden' using errcode='42501';
 end if;
 if next_status is null or next_status not in ('preparing','producing','completed','cancelled')
 or change_reason is null or char_length(change_reason)>1000 then
  raise exception 'invalid status' using errcode='22023';
 end if;
 select * into previous from public.orders where id=target_id for update;
 if not found then raise exception 'not found' using errcode='P0002'; end if;
 if previous.version is distinct from expected_version then raise exception 'stale version' using errcode='40001'; end if;
 if previous.status=next_status then return; end if;
 if previous.status='cancelled' then raise exception 'cancelled order is immutable' using errcode='23514'; end if;
 if next_status='cancelled' and char_length(trim(change_reason))<3 then raise exception 'cancellation reason required' using errcode='22023'; end if;
 update public.orders set status=next_status,version=version+1,updated_at=now() where id=target_id;
 insert into public.order_status_history(order_id,old_status,new_status,actor_id,actor_name,reason)
 select target_id,previous.status,next_status,auth.uid(),full_name,trim(change_reason) from public.profiles where id=auth.uid();
end;
$$;

revoke all on function public.change_order_status(uuid,integer,text,text) from public,anon;
grant execute on function public.change_order_status(uuid,integer,text,text) to authenticated;
notify pgrst,'reload schema';

commit;
