create table public.memory_releases(id uuid primary key, owner_hash bytea not null, game jsonb);
alter table public.memory_releases enable row level security;
revoke all on public.memory_releases from public, anon, authenticated;
create function public.memory_read(k uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select game from public.memory_releases where id=k
$$;
create function public.memory_write(k uuid, secret uuid, payload jsonb) returns boolean language plpgsql security definer set search_path='' as $$
declare h bytea := sha256(uuid_send(secret));
begin
 if payload is null then
 update public.memory_releases set game=null where id=k and owner_hash=h;
 else
 if octet_length(payload::text)>24000000 or jsonb_typeof(payload->'items') is distinct from 'array' then raise exception 'invalid game'; end if;
 insert into public.memory_releases values(k,h,payload) on conflict(id) do update set game=payload where memory_releases.owner_hash=h;
 end if;
 return found;
end $$;
revoke execute on function public.memory_write(uuid,uuid,jsonb), public.memory_read(uuid) from public,authenticated;
grant execute on function public.memory_write(uuid,uuid,jsonb), public.memory_read(uuid) to anon;
