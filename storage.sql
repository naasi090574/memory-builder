-- Only the memory-builder namespace. Legacy public.memory_read and memory_write remain valid.
create schema memory_private;
revoke all on schema memory_private from public, anon, authenticated;
create table memory_private.blocks(
 hash text primary key check(hash ~ '^[0-9a-f]{64}$'),
 body text not null check(octet_length(body) between 1 and 524288),
 created_at timestamptz not null default now()
);
alter table memory_private.blocks alter column body set storage external;
create table memory_private.owners(owner_id bytea primary key);
create table memory_private.drafts(
 owner_id bytea references memory_private.owners not null,
 id uuid not null, version uuid not null, contents text not null,
 parts text[] not null, modified timestamptz not null default now(),
 primary key(owner_id,id)
);
revoke all on all tables in schema memory_private from public,anon,authenticated;
alter table memory_private.blocks enable row level security;
alter table memory_private.owners enable row level security;
alter table memory_private.drafts enable row level security;

create function public.memory_missing(keys_ text[]) returns text[]
language sql stable security definer set search_path='' as $$
 select array(select distinct k from unnest(keys_) k where not exists(select 1 from memory_private.blocks b where b.hash=k))
$$;
create function public.memory_store(h text, body_ text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if length(body_)>524288 or encode(sha256(convert_to(body_,'UTF8')),'hex') is distinct from h then raise exception 'invalid block'; end if;
 insert into memory_private.blocks(hash,body) values(h,body_) on conflict do nothing;
 return true;
end $$;

create function public.memory_publish(k uuid, secret uuid, payload jsonb) returns boolean
language plpgsql security definer set search_path='' as $$
declare h bytea:=sha256(uuid_send(secret));
begin
 if payload is null then
  update public.memory_releases set game=null where id=k and owner_hash=h;
 else
  if payload->>'format' is distinct from 'mb2' or jsonb_typeof(payload->'blocks') is distinct from 'array'
    or jsonb_typeof(payload->'game'->'items') is distinct from 'array' or octet_length(payload::text)>2000000
    then raise exception 'invalid manifest'; end if;
  if cardinality(public.memory_missing(array(select jsonb_array_elements_text(payload->'blocks'))))>0 then raise exception 'missing blocks'; end if;
  insert into public.memory_releases(id,owner_hash,game) values(k,h,payload)
  on conflict(id) do update set game=payload where memory_releases.owner_hash=h;
 end if;
 return found;
end $$;

create function public.memory_library(token text, register_ boolean default false) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u bytea:=sha256(convert_to(token,'UTF8'));
begin
 if token is null or token !~ '^[0-9a-f]{64}$' then raise exception 'access denied'; end if;
 if register_ then insert into memory_private.owners values(u) on conflict do nothing; end if;
 if not exists(select 1 from memory_private.owners where owner_id=u) then raise exception 'access denied'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',id,'version',version,'modified',modified) order by modified desc) from memory_private.drafts where owner_id=u),'[]');
end $$;
create function public.memory_draft(token text,k uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('version',version,'contents',contents) from memory_private.drafts
 where owner_id=sha256(convert_to(token,'UTF8')) and id=k
$$;

create function public.memory_sync(token text,k uuid,expected uuid,revision uuid,contents_ text,parts_ text[]) returns boolean
language plpgsql security definer set search_path='' as $$
declare u bytea:=sha256(convert_to(token,'UTF8'));
begin
 if not exists(select 1 from memory_private.owners where owner_id=u) then raise exception 'access denied'; end if;
 if contents_ is null then
  delete from memory_private.drafts where owner_id=u and id=k and version=expected;
  return found;
 end if;
 if octet_length(contents_)>3000000 or parts_ is null or cardinality(public.memory_missing(parts_))>0 then raise exception 'invalid draft'; end if;
 if expected is null then
  insert into memory_private.drafts(owner_id,id,version,contents,parts) values(u,k,revision,contents_,parts_) on conflict do nothing;
 else
  update memory_private.drafts set version=revision,contents=contents_,parts=parts_,modified=now()
    where owner_id=u and id=k and version=expected;
 end if;
 return found or exists(select 1 from memory_private.drafts where owner_id=u and id=k and version=revision);
end $$;

create function public.memory_fetch(k uuid,keys_ text[],token text default null) returns json
language plpgsql stable security definer set search_path='' as $$
declare permitted text[];
begin
 if cardinality(keys_)>32 then raise exception 'too many parts'; end if;
 if token is null then
  select array(select jsonb_array_elements_text(game->'blocks')) into permitted from public.memory_releases where id=k and game->>'format'='mb2';
 else
  select parts into permitted from memory_private.drafts where id=k and owner_id=sha256(convert_to(token,'UTF8'));
 end if;
 if permitted is null or not (keys_ <@ permitted) then raise exception 'access denied'; end if;
 if (select sum(octet_length(body)) from memory_private.blocks where hash=any(keys_))>1100000 then raise exception 'response too large'; end if;
 return (select json_object_agg(hash,body) from memory_private.blocks where hash=any(keys_));
end $$;
revoke execute on function public.memory_missing(text[]),public.memory_store(text,text),public.memory_publish(uuid,uuid,jsonb),public.memory_library(text,boolean),public.memory_draft(text,uuid),public.memory_sync(text,uuid,uuid,uuid,text,text[]),public.memory_fetch(uuid,text[],text) from public,authenticated;
grant execute on function public.memory_missing(text[]),public.memory_store(text,text),public.memory_publish(uuid,uuid,jsonb),public.memory_library(text,boolean),public.memory_draft(text,uuid),public.memory_sync(text,uuid,uuid,uuid,text,text[]),public.memory_fetch(uuid,text[],text) to anon;
create function public.memory_store_batch(batch jsonb) returns boolean language plpgsql security definer set search_path='' as $$
declare record_ record;
begin
 if jsonb_typeof(batch) is distinct from 'object' or octet_length(batch::text)>560000 then raise exception 'invalid batch'; end if;
 for record_ in select key,value from jsonb_each_text(batch) order by key loop
  perform public.memory_store(record_.key,record_.value);
 end loop;
 return true;
end $$;
revoke execute on function public.memory_store_batch(jsonb) from public,authenticated;
grant execute on function public.memory_store_batch(jsonb) to anon;
