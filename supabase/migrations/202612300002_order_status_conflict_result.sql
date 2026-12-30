begin;

drop function public.change_order_status(uuid,integer,text,text);

create function public.change_order_status(
 target_id uuid,
 expected_version integer,
 next_status text,
 change_reason text default ''
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
 current_order public.orders%rowtype;
begin
 if not(private.has_permission('orders.read') and private.has_permission('orders.write')) then
  raise exception 'forbidden' using errcode='42501';
 end if;
 if next_status is null or next_status not in ('preparing','producing','completed','cancelled')
 or change_reason is null or char_length(change_reason)>1000 then
  raise exception 'invalid status' using errcode='22023';
 end if;

 select * into current_order
 from public.orders
 where id=target_id
 for update;

 if not found then raise exception 'not found' using errcode='P0002'; end if;

 -- A repeated request for the already-current status is a safe no-op,
 -- including when it carries a version made stale by the first request.
 if current_order.status=next_status then
  return jsonb_build_object(
   'changed',false,
   'conflict',false,
   'version',current_order.version,
   'status',current_order.status
  );
 end if;

 -- Report stale writes as a domain result. The row lock makes this version
 -- and status the latest committed state observed by this transaction.
 if current_order.version is distinct from expected_version then
  return jsonb_build_object(
   'changed',false,
   'conflict',true,
   'version',current_order.version,
   'status',current_order.status
  );
 end if;

 if current_order.status='cancelled' then
  raise exception 'cancelled order is immutable' using errcode='23514';
 end if;
 if next_status='cancelled' and char_length(trim(change_reason))<3 then
  raise exception 'cancellation reason required' using errcode='22023';
 end if;

 update public.orders
 set status=next_status,version=version+1,updated_at=now()
 where id=target_id;

 insert into public.order_status_history(order_id,old_status,new_status,actor_id,actor_name,reason)
 select target_id,current_order.status,next_status,auth.uid(),full_name,trim(change_reason)
 from public.profiles where id=auth.uid();

 return jsonb_build_object(
  'changed',true,
  'conflict',false,
  'version',current_order.version+1,
  'status',next_status
 );
end;
$$;

revoke all on function public.change_order_status(uuid,integer,text,text) from public,anon;
grant execute on function public.change_order_status(uuid,integer,text,text) to authenticated;
notify pgrst,'reload schema';

commit;
