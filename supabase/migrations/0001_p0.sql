create table profiles (
 id uuid primary key references auth.users on delete cascade,
 display_name text, role text not null check(role in ('owner','staff')), active boolean not null default true
);
create table import_batches (
 id uuid primary key default gen_random_uuid(),
 source_type text not null check(source_type in ('csv','xlsx','manual')), original_filename text, file_sha256 text,
 default_country text not null default 'IN', column_mapping jsonb not null,
 status text not null check(status in ('previewed','committed','abandoned')),
 row_count int, valid_count int, warning_count int, error_count int, created_by uuid default auth.uid() references profiles
);
create table contacts (
 id uuid primary key default gen_random_uuid(), display_name text, city text, notes text,
 travel_interests text[] not null default '{}', tags text[] not null default '{}',
 last_contact_on date, last_contact_year int, last_contact_month int check(last_contact_month between 1 and 12),
 last_contact_precision text not null default 'unknown' check(last_contact_precision in ('day','month','year','unknown')),
 lifecycle text not null default 'active' check(lifecycle in ('active','needs_review','archived')),
 archived_reason text, source_batch_id uuid references import_batches, created_by uuid default auth.uid() references profiles,
 check(lifecycle <> 'archived' or length(trim(coalesce(archived_reason,'')))>0)
);
create table import_rows (
 id uuid primary key default gen_random_uuid(), batch_id uuid not null references import_batches,
 row_number int, raw jsonb not null, parsed jsonb, issues jsonb not null default '[]',
 outcome text not null check(outcome in ('created','attached_to_existing','duplicate_review','skipped','error')),
 contact_id uuid references contacts
);
create table contact_phones (
 id uuid primary key default gen_random_uuid(), contact_id uuid not null references contacts,
 raw_input text not null, e164 text, country_iso2 text, line_type text,
 format_status text not null check(format_status in ('valid','possible_only','invalid','missing')),
 network_status text not null default 'not_checked' check(network_status in ('not_checked','active','inactive','unreachable','unknown')),
 network_evidence text, network_source text check(network_source in ('manual','provider')), network_provider text,
 network_checked_at timestamptz, identity_status text not null default 'unknown' check(identity_status in ('unknown','confirmed')),
 identity_confirmed_by uuid references profiles, identity_confirmed_at timestamptz, identity_evidence text,
 is_primary boolean not null default false, is_shared boolean not null default false,
 check(network_status='not_checked' or (network_source is not null and network_checked_at is not null and length(trim(coalesce(network_evidence,'')))>0)),
 check(identity_status='unknown' or (identity_confirmed_by is not null and identity_confirmed_at is not null and length(trim(coalesce(identity_evidence,'')))>0))
);
create index phone_lookup on contact_phones(e164);
create table contact_emails (
 id uuid primary key default gen_random_uuid(), contact_id uuid not null references contacts, raw_input text, normalized text,
 format_status text not null check(format_status in ('valid','invalid','missing'))
);
create table consent_events (
 id uuid primary key default gen_random_uuid(), contact_id uuid not null references contacts,
 phone_id uuid references contact_phones, email_id uuid references contact_emails,
 channel text not null check(channel in ('whatsapp','sms','email','call')), purpose text not null default 'marketing' check(purpose='marketing'),
 status text not null check(status in ('unknown','opted_in','opted_out')), source text not null check(trim(source)<>''),
 evidence text not null check(trim(evidence)<>''), recorded_by uuid not null default auth.uid() references profiles, recorded_at timestamptz not null default now()
);
create view current_consent with (security_invoker=true) as
 select distinct on(contact_id,channel) * from consent_events order by contact_id,channel,recorded_at desc,(status='opted_out') desc,id desc;
create table travel_history (
 id uuid primary key default gen_random_uuid(), contact_id uuid not null references contacts, destination text,
 travel_year int, travel_month int check(travel_month between 1 and 12), party_size int, notes text,
 provenance text not null check(provenance in ('booklet','staff_entry','customer_stated'))
);
create table duplicate_candidates (
 id uuid primary key default gen_random_uuid(), contact_a uuid not null references contacts, contact_b uuid not null references contacts,
 reason text not null check(reason in ('same_e164','same_email','similar_name_same_city')),
 status text not null default 'open' check(status in ('open','kept_separate','shared_number','merged')),
 decided_by uuid references profiles, decided_at timestamptz, decision_note text,
 check(contact_a<contact_b), unique(contact_a,contact_b,reason)
);
create table verification_runs (
 id uuid primary key default gen_random_uuid(), provider text not null, requested_by uuid default auth.uid() references profiles,
 phone_count int check(phone_count between 1 and 500), status text not null check(status in ('completed','failed')),
 started_at timestamptz, finished_at timestamptz, error text
);
create table verification_results (
 id uuid primary key default gen_random_uuid(), run_id uuid not null references verification_runs,
 phone_id uuid not null references contact_phones, provider text,
 status text not null check(status in ('not_checked','active','inactive','unreachable','unknown')), evidence text, checked_at timestamptz
);
create table segments (
 id uuid primary key default gen_random_uuid(), name text not null, filter jsonb not null,
 archived boolean not null default false, created_by uuid default auth.uid() references profiles
);
create table export_logs (
 id uuid primary key default gen_random_uuid(), segment_id uuid references segments, filter jsonb,
 channel text check(channel in ('whatsapp','sms','email','call')), row_count int, excluded_counts jsonb,
 columns text[], purpose text not null check(trim(purpose)<>''), exported_by uuid default auth.uid() references profiles, exported_at timestamptz default now()
);
create table audit_log (
 id bigint generated always as identity primary key, actor uuid, action text, entity text, entity_id uuid,
 before jsonb, after jsonb, at timestamptz default now()
);
create function is_staff() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.profiles where id=auth.uid() and active and role in ('owner','staff'))
$$;
create function is_owner() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.profiles where id=auth.uid() and active and role='owner')
$$;
create function stamp_change() returns trigger language plpgsql set search_path='' as $$
begin
 new.updated_at=clock_timestamp();
 if tg_table_name in ('contact_phones','contact_emails','travel_history','import_rows') then
   if new.contact_id is distinct from old.contact_id and not public.is_owner() then raise exception 'Owner required'; end if;
 end if;
 return new;
end $$;
create function record_change() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.audit_log(actor,action,entity,entity_id,before,after)
 values(auth.uid(),tg_op,tg_table_name,new.id,to_jsonb(old),to_jsonb(new));
 return new;
end $$;
revoke all on function record_change() from public, anon, authenticated;
revoke all on current_consent from public, anon;
grant select on current_consent to authenticated;
do $$
declare t text; gate text;
begin
 foreach t in array array['profiles','contacts','contact_phones','contact_emails','travel_history','import_batches','import_rows',
 'consent_events','duplicate_candidates','segments','verification_runs','verification_results','export_logs','audit_log'] loop
   execute format('alter table %I enable row level security',t);
   execute format('revoke all on %I from public,anon,authenticated',t);
   execute format('grant select on %I to authenticated',t);
   gate=case when t in ('audit_log','export_logs') then 'is_owner()' else 'is_staff()' end;
   execute format('create policy read_staff on %I for select to authenticated using (%s)',t,gate);
   if t='audit_log' then continue; end if;
   execute format('alter table %I add created_at timestamptz not null default now(), add updated_at timestamptz not null default now()',t);
   execute format('create trigger stamp before update on %I for each row execute function stamp_change()',t);
   if t='profiles' then continue; end if;
   execute format('create trigger audit after insert or update on %I for each row execute function record_change()',t);
   gate=case when t='verification_runs' then 'is_owner() and requested_by=auth.uid()'
     when t='verification_results' then 'is_owner()'
     when t='export_logs' then 'is_owner() and exported_by=auth.uid()'
     when t='consent_events' then 'is_staff() and recorded_by=auth.uid()'
     when t='duplicate_candidates' then 'is_staff() and status=''open'''
     else 'is_staff()' end;
   execute format('grant insert on %I to authenticated',t);
   execute format('create policy add_row on %I for insert to authenticated with check (%s)',t,gate);
   if t in ('verification_results','verification_runs','export_logs','consent_events','import_batches') then continue; end if;
   gate=case when t='duplicate_candidates' then 'is_staff() and (status<>''merged'' or is_owner())'
      when t='import_rows' then 'is_owner()' else 'is_staff()' end;
   execute format('grant update on %I to authenticated',t);
   execute format('create policy edit on %I for update to authenticated using (%s) with check (%s)',t,gate,gate);
 end loop;
end $$;

-- Only the owner can move events, with their contents and chronology intact.
create function move_consent(loser uuid,winner uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_owner() or not exists(select from public.contacts where id=loser and lifecycle='archived' and archived_reason='merged into '||winner::text)
 or not exists(select from public.duplicate_candidates where contact_a=winner and contact_b=loser and status='merged')
 then raise exception 'Merge required'; end if;
 update public.consent_events set contact_id=winner where contact_id=loser;
end $$;
revoke all on function move_consent(uuid,uuid) from public,anon;
grant execute on function move_consent(uuid,uuid) to authenticated;

-- Small local workspace. Return one consistent snapshot without PostgREST's row cap.
create function revision() returns bigint language sql security definer set search_path='' as $$
 select coalesce(max(id),0) from public.audit_log where public.is_staff()
$$;
create function workspace() returns jsonb language plpgsql stable security invoker set search_path=public,pg_temp as $$
declare t text; result jsonb='{}'; items jsonb;
begin
 if not is_staff() then raise exception 'Inactive profile'; end if;
 foreach t in array array['import_batches','contacts','contact_phones','contact_emails','consent_events','travel_history','import_rows','duplicate_candidates','segments','verification_runs','verification_results','export_logs'] loop
   execute format('select coalesce(jsonb_agg(r order by created_at,id),''[]'') from public.%I r',t) into items;
   result=result||jsonb_build_object(t,items);
 end loop;
 return jsonb_build_object('state',result,'version',revision());
end $$;

-- Table order respects foreign keys. Column names come only from the catalogue.
create function apply_changes(expected bigint, additions jsonb, edits jsonb, merge_pair uuid[])
returns void language plpgsql security invoker set search_path=public,pg_temp as $$
declare t text; cols text; assignments text; changed int;
begin
 if not is_staff() then raise exception 'Inactive profile'; end if;
 perform pg_advisory_xact_lock(781290);
 if expected is distinct from revision() then raise exception 'Workspace changed. Reload and retry.'; end if;
 foreach t in array array['import_batches','contacts','contact_phones','contact_emails','consent_events','travel_history','import_rows','duplicate_candidates','segments','verification_runs','verification_results','export_logs'] loop
   if jsonb_array_length(additions->t)>0 then
     select string_agg(quote_ident(attname),',') into cols from pg_attribute
       where attrelid=format('public.%I',t)::regclass and attnum>0 and not attisdropped and (additions->t->0) ? attname::text;
     execute format('insert into public.%1$I (%2$s) select %2$s from jsonb_populate_recordset(null::public.%1$I,$1)',t,cols) using additions->t;
   end if;
   if jsonb_array_length(edits->t)>0 then
     select string_agg(format('%1$I=v.%1$I',attname),',') into assignments from pg_attribute
       where attrelid=format('public.%I',t)::regclass and attnum>0 and not attisdropped and attname not in ('id','created_at','updated_at');
     execute format('update public.%1$I r set %2$s from jsonb_populate_recordset(null::public.%1$I,$1) v where r.id=v.id',t,assignments) using edits->t;
     get diagnostics changed=row_count;
     if changed<>jsonb_array_length(edits->t) then raise exception 'Update denied'; end if;
   end if;
 end loop;
 if cardinality(merge_pair)=2 then perform move_consent(merge_pair[2],merge_pair[1]); end if;
end $$;
revoke execute on function workspace(),revision(),apply_changes(bigint,jsonb,jsonb,uuid[]),is_staff(),is_owner() from public,anon;
grant execute on function workspace(),revision(),apply_changes(bigint,jsonb,jsonb,uuid[]),is_staff(),is_owner() to authenticated;

-- A staff session cannot claim a provider run, fabricate a merge archive
-- or move a closed decision onto another pair.
create function protect_decision() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_table_name='contacts' then
   if not public.is_owner() and (new.archived_reason like 'merged into %' or old.archived_reason like 'merged into %') then
     raise exception 'Owner required' using errcode='42501';
   end if;
 elsif tg_table_name='duplicate_candidates' then
   if (new.contact_a,new.contact_b,new.reason) is distinct from (old.contact_a,old.contact_b,old.reason)
     or old.status <> 'open' or new.decided_by is distinct from auth.uid() or new.decided_at is null then
     raise exception 'Invalid decision' using errcode='42501';
   end if;
 elsif tg_table_name='contact_phones' then
   if new.network_source='provider' and not public.is_owner() and
      (new.network_status,new.network_evidence,new.network_source,new.network_provider,new.network_checked_at)
      is distinct from (old.network_status,old.network_evidence,old.network_source,old.network_provider,old.network_checked_at) then
     raise exception 'Owner required' using errcode='42501';
   end if;
 end if;
 return new;
end $$;
create trigger protect before insert or update on contacts for each row execute function protect_decision();
create trigger protect before update on duplicate_candidates for each row execute function protect_decision();
create trigger protect before insert or update on contact_phones for each row execute function protect_decision();
