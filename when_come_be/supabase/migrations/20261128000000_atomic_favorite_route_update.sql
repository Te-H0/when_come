-- Keep favorite metadata and route replacement in one transaction.
-- The invoking user's JWT and existing owner RLS remain authoritative.
create or replace function public.update_favorite_stop_atomic(p_id uuid, p_patch jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  existing public.favorite_stops%rowtype;
  result jsonb;
begin
  select * into existing
  from public.favorite_stops
  where id = p_id and user_id = auth.uid()
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Favorite not found';
  end if;
  if jsonb_typeof(p_patch) is distinct from 'object'
     or jsonb_typeof(p_patch->'routes') is distinct from 'array' then
    raise exception using errcode = '22023', message = 'Routes must be an array';
  end if;
  if jsonb_array_length(p_patch->'routes') = 0 then
    raise exception using errcode = '22023', message = 'At least one route is required';
  end if;
  if p_patch ? 'alias' and length(p_patch->>'alias') > 20 then
    raise exception using errcode = '22023', message = 'Alias is too long';
  end if;
  if p_patch ? 'display_order' and (p_patch->>'display_order')::int < 0 then
    raise exception using errcode = '22023', message = 'Display order must not be negative';
  end if;

  update public.favorite_stops
  set alias = case when p_patch ? 'alias' then p_patch->>'alias' else alias end,
      display_order = case when p_patch ? 'display_order' then (p_patch->>'display_order')::int else display_order end
  where id = p_id;

  delete from public.favorite_stop_routes where favorite_stop_id = p_id;
  insert into public.favorite_stop_routes (
    favorite_stop_id, odsay_route_id, route_name, bus_type, st_id,
    bus_route_id, station_ord, station_name, gbis_route_id, gbis_sta_order,
    provider, subway_code, display_order
  )
  select p_id, route.odsay_route_id, route.route_name, route.bus_type, route.st_id,
         route.bus_route_id, route.station_ord, route.station_name,
         route.gbis_route_id, route.gbis_sta_order, route.provider, route.subway_code,
         (item.ordinality - 1)::int
  from jsonb_array_elements(p_patch->'routes') with ordinality as item(value, ordinality)
  cross join lateral jsonb_to_record(item.value) as route (
    odsay_route_id text, route_name text, bus_type int, st_id text,
    bus_route_id text, station_ord int, station_name text,
    gbis_route_id text, gbis_sta_order int, provider text, subway_code text
  );

  select to_jsonb(favorite) || jsonb_build_object(
    'favorite_stop_routes', coalesce((
      select jsonb_agg(to_jsonb(route) order by route.display_order)
      from public.favorite_stop_routes route where route.favorite_stop_id = p_id
    ), '[]'::jsonb)
  ) into result
  from public.favorite_stops favorite where favorite.id = p_id;
  return result;
end;
$$;

revoke all on function public.update_favorite_stop_atomic(uuid, jsonb) from public, anon;
grant execute on function public.update_favorite_stop_atomic(uuid, jsonb) to authenticated;
