-- As in P0, each agency and each demo has its own Supabase project.
create table public.console_events(
 id uuid not null, rev integer not null check (rev>0),
 kind text not null check(kind in ('lead','payment','crm','interaction','campaign','group','creative','video','brand','job')),
 body jsonb not null check(jsonb_typeof(body)='object' and octet_length(body::text)<=60000),
 actor uuid not null default auth.uid() references public.profiles(id),
 at timestamptz not null default now(),
 primary key(kind,id,rev)
);
create index console_events_at on public.console_events(at desc,id,rev);
alter table public.console_events enable row level security;
revoke all on public.console_events from public,anon,authenticated;
grant select,insert(id,kind,rev,body) on public.console_events to authenticated;
create policy console_read on public.console_events for select to authenticated using (public.is_owner());
create policy console_append on public.console_events for insert to authenticated
 with check(public.is_owner() and actor=auth.uid());
-- Atomic balance guard even when two owner tabs record payments concurrently.
create function hygiene.console_check() returns trigger language plpgsql security definer set search_path='' as $$
declare deal uuid; amount numeric; paid numeric; stage text;
begin
 if exists(select 1 from jsonb_each(new.body) x where jsonb_typeof(x.value)<>'string') then raise exception 'Invalid entry'; end if;
 if new.kind in ('lead','payment') then
  deal=case when new.kind='payment' then (new.body->>'lead')::uuid else new.id end;
  perform pg_advisory_xact_lock(hashtextextended(deal::text,0));
  select coalesce(sum((body->>'amount')::numeric),0) into paid from public.console_events where kind='payment' and body->>'lead'=deal::text;
  if new.kind='payment' then
   if new.rev<>1 or coalesce((new.body->>'amount')::numeric,0)<=0 then raise exception 'Invalid amount'; end if;
   paid=paid+(new.body->>'amount')::numeric;
   select (body->>'value')::numeric,body->>'stage' into amount,stage from public.console_events where kind='lead' and id=deal order by rev desc limit 1;
  else
   amount=(new.body->>'value')::numeric;stage=new.body->>'stage';
  end if;
  if paid>0 and (amount is null or paid>amount or stage is null or stage not in ('Confirmed','Completed')) then raise exception 'Check balance'; end if;
 end if;
 return new;
end $$;
create trigger console_check before insert on public.console_events for each row execute function hygiene.console_check();
-- Supabase Storage is optional in the local Postgres test stack.
do $$ begin
 if to_regclass('storage.buckets') is not null then
 insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('jmd-private','jmd-private',false,41943040,array['video/mp4','video/webm','audio/mpeg','audio/wav','image/png','image/jpeg']);
 execute 'create policy jmd_media_read on storage.objects for select to authenticated using (bucket_id=''jmd-private'' and public.is_owner())';
 execute 'create policy jmd_media_new on storage.objects for insert to authenticated with check(bucket_id=''jmd-private'' and public.is_owner())';
 end if;
end $$;
