-- Run in an isolated local PostgreSQL transaction with the migration installed.
-- The caller rolls back this file and its fixtures after verification.
insert into auth.users (id, aud, role)
values ('f1100000-0000-0000-0000-000000000001', 'authenticated', 'authenticated'),
       ('f1100000-0000-0000-0000-000000000002', 'authenticated', 'authenticated');
insert into public.favorite_stops (id, user_id, odsay_stop_id, stop_name, stop_type, alias)
values ('f1200000-0000-0000-0000-000000000001', 'f1100000-0000-0000-0000-000000000001', 'local-test', 'Test stop', 'bus', 'Original');
insert into public.favorite_stop_routes (favorite_stop_id, odsay_route_id, route_name)
values ('f1200000-0000-0000-0000-000000000001', 'old', 'Old route');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'f1100000-0000-0000-0000-000000000001', true);

do $$
declare
  favorite_id uuid := 'f1200000-0000-0000-0000-000000000001';
  result jsonb;
begin
  -- An insert failure must restore the old alias and original child rows.
  begin
    perform public.update_favorite_stop_atomic(favorite_id,
      '{"alias":"Changed","routes":[{"odsay_route_id":"broken"}]}'::jsonb);
    raise exception 'Expected insert failure';
  exception when not_null_violation then
    null;
  end;
  if (select alias from public.favorite_stops where id = favorite_id) <> 'Original'
     or (select count(*) from public.favorite_stop_routes where favorite_stop_id = favorite_id and odsay_route_id = 'old') <> 1 then
    raise exception 'Failed route edit was not rolled back';
  end if;

  -- Whole selection and its ordering are returned from the transaction.
  result := public.update_favorite_stop_atomic(favorite_id,
    '{"alias":"New","routes":[{"odsay_route_id":"a","route_name":"A","provider":"seoul"},{"odsay_route_id":"b","route_name":"B","provider":"seoul","subway_code":"1002"}]}'::jsonb);
  if result->>'alias' <> 'New'
     or jsonb_array_length(result->'favorite_stop_routes') <> 2
     or result#>>'{favorite_stop_routes,0,odsay_route_id}' <> 'a'
     or result#>>'{favorite_stop_routes,1,display_order}' <> '1'
     or result#>>'{favorite_stop_routes,1,subway_code}' <> '1002' then
    raise exception 'Atomic edit result or ordering is invalid';
  end if;

  -- Invalid empty selection must preserve the previous complete selection.
  begin
    perform public.update_favorite_stop_atomic(favorite_id, '{"routes":[]}'::jsonb);
    raise exception 'Expected empty route rejection';
  exception when invalid_parameter_value then
    null;
  end;
  if (select count(*) from public.favorite_stop_routes where favorite_stop_id = favorite_id) <> 2 then
    raise exception 'Empty route request changed stored selection';
  end if;
end;
$$;

select set_config('request.jwt.claim.sub', 'f1100000-0000-0000-0000-000000000002', true);
do $$
begin
  begin
    perform public.update_favorite_stop_atomic('f1200000-0000-0000-0000-000000000001', '{"routes":[{"odsay_route_id":"attack","route_name":"Attack"}]}'::jsonb);
    raise exception 'Cross-user update succeeded';
  exception when no_data_found then
    null;
  end;
  if exists (select 1 from public.favorite_stops where id = 'f1200000-0000-0000-0000-000000000001') then
    raise exception 'RLS exposed another user favorite';
  end if;
  if has_function_privilege('anon', 'public.update_favorite_stop_atomic(uuid,jsonb)', 'EXECUTE') then
    raise exception 'Unauthenticated caller can execute edit RPC';
  end if;
end;
$$;
