-- Replace snapshot RPCs. Authenticated users retain RLS reads, writes go
-- through bounded commands with explicit role checks and fixed search paths.
drop function apply_changes(bigint,jsonb,jsonb,uuid[]);
drop function workspace();
drop function revision();
drop function move_consent(uuid,uuid);
revoke insert,update,delete on profiles,contacts,contact_phones,contact_emails,import_batches,import_rows,travel_history,consent_events,verification_runs,verification_results,duplicate_candidates,segments,audit_log,export_logs from authenticated,anon,public;
drop trigger protect on duplicate_candidates;
alter table duplicate_candidates drop constraint duplicate_candidates_status_check,
 add check(status in ('open','merged','kept_separate','shared_number','superseded')),
 add members uuid[] not null default '{}', add match_key text;
alter table export_logs drop constraint export_logs_channel_check,
 add check(channel in ('all','whatsapp','sms','call','email'));
alter table contact_phones add placeholder boolean not null default false,
 add merged_into uuid references contact_phones;
alter table contact_emails add merged_into uuid references contact_emails;
alter table consent_events add needs_review boolean not null default false;
alter table import_batches add expected_rows integer check(expected_rows between 1 and 20000);
create index phone_contact on contact_phones(contact_id);
create index email_contact on contact_emails(contact_id);
create index email_match on contact_emails(normalized);
create index contacts_filter on contacts(lifecycle,city);
create index contacts_sort on contacts(display_name,id);
create index consent_latest on consent_events(contact_id,phone_id,channel,recorded_at desc);
create index duplicate_status on duplicate_candidates(status,created_at,id);
create index duplicate_other on duplicate_candidates(contact_b);
create index duplicate_key on duplicate_candidates(match_key);
create index audit_newest on audit_log(at desc,id desc);
create index audit_entity on audit_log(entity_id,id desc);
create index audit_contact on audit_log((after->>'contact_id'),id desc);
create index batch_hash on import_batches(file_sha256);
create unique index batch_position on import_rows(batch_id,row_number);
create index row_contact on import_rows(contact_id);
create index verification_phone on verification_results(phone_id);
create index trips_contact on travel_history(contact_id);

-- Preserve original records. A legacy grant without an unambiguous number
-- cannot activate outreach. Replicate old suppressions to all existing phones.
drop view current_consent;
update consent_events e set needs_review=true where status='opted_in'
 and (channel<>'email' and phone_id is null or exists(select 1 from import_rows r where r.contact_id=e.contact_id and r.parsed->>'Consent'=e.evidence));
insert into consent_events(contact_id,phone_id,channel,status,source,evidence,recorded_by,recorded_at,needs_review)
select e.contact_id,p.id,e.channel,e.status,e.source,e.evidence,e.recorded_by,e.recorded_at,e.needs_review
from consent_events e join contact_phones p on e.contact_id=p.contact_id
where e.channel<>'email' and e.phone_id is null and (e.status='opted_out' or
 (select count(*) from contact_phones q where q.contact_id=e.contact_id)=1);
create view current_consent with(security_invoker=true) as
 select distinct on(contact_id,phone_id,channel) * from consent_events
 where channel='email' or phone_id is not null
 order by contact_id,phone_id,channel,needs_review,recorded_at desc,(status='opted_out') desc,id desc;
revoke all on current_consent from public,anon;
grant select on current_consent to authenticated;

create schema if not exists hygiene;
revoke all on schema hygiene from public,anon,authenticated;
create function hygiene.staff(owner_only boolean default false) returns void language plpgsql stable as $$
begin
 if not public.is_staff() or (owner_only and not public.is_owner()) then
 raise exception 'Permission denied' using errcode='42501'; end if;
end $$;
create function hygiene.name_key(v text) returns text language sql immutable as $$
 select regexp_replace(regexp_replace(lower(trim(coalesce(v,''))),'\s+',' ','g'),'^(?:(?:mr|mrs|ms|dr|shri|smt|kumari)\.?\s+)+','')
$$;
create index name_city on contacts(hygiene.name_key(display_name),lower(trim(city)));
create function hygiene.match_group(kind text,k text) returns void language plpgsql set search_path=public,pg_temp as $$
declare ids uuid[]; n int; token text=kind||':'||k;
begin
 if k is null or k='' then return; end if;
 if kind='same_e164' then
 select array_agg(distinct p.contact_id order by p.contact_id) into ids from contact_phones p join contacts c on c.id=p.contact_id where p.e164=k and p.merged_into is null and c.lifecycle<>'archived';
 elsif kind='same_email' then
 select array_agg(distinct p.contact_id order by p.contact_id) into ids from contact_emails p join contacts c on c.id=p.contact_id where p.normalized=k and p.merged_into is null and c.lifecycle<>'archived';
 else
 select array_agg(id order by id) into ids from contacts where hygiene.name_key(display_name)=split_part(k,'|',1) and lower(trim(city))=split_part(k,'|',2) and lifecycle<>'archived';
 end if;
 n=coalesce(cardinality(ids),0);
 if n>5 and kind='same_e164' then update contact_phones set placeholder=true where e164=k and not placeholder; end if;
 if n<2 then return; end if;
 if n>5 then
 update duplicate_candidates set status='superseded' where status='open' and match_key=token and (contact_a,contact_b)<>(ids[1],ids[2]);
 insert into duplicate_candidates(contact_a,contact_b,reason,members,match_key) values(ids[1],ids[2],kind,ids,token)
 on conflict(contact_a,contact_b,reason) do update set members=excluded.members,match_key=token,status='open'
 where duplicate_candidates.members is distinct from excluded.members;
 else
 insert into duplicate_candidates(contact_a,contact_b,reason,match_key)
 select a,b,kind,token from unnest(ids) a cross join unnest(ids) b where a<b
 on conflict(contact_a,contact_b,reason) do nothing;
 end if;
end $$;
create function hygiene.rematch(affected uuid[]) returns void language plpgsql set search_path=public,pg_temp as $$
declare r record;
begin
 for r in
 select distinct 'same_e164' kind,e164 k from contact_phones where contact_id=any(affected)
 union select 'same_email',normalized from contact_emails where contact_id=any(affected)
 union select 'similar_name_same_city',hygiene.name_key(display_name)||'|'||lower(trim(city)) from contacts where id=any(affected) and hygiene.name_key(display_name)<>'' and trim(city)<>''
 loop perform hygiene.match_group(r.kind,r.k); end loop;
end $$;

create function commit_import_batch(chunk jsonb) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare bid uuid=(chunk->>'id')::uuid; b import_batches; offn int=(chunk->>'offset')::int;
 total int=(chunk->>'total')::int; amount int=jsonb_array_length(chunk->'items'); item jsonb; p jsonb; e jsonb; v contacts;
 cid uuid; pid uuid; mapped uuid[]; affected uuid[]='{}'; attached boolean; warn int=0; failed int=0; hit uuid[]; src text;
begin
 perform hygiene.staff();
 if amount not between 1 and 500 or offn<0 or offn+amount>total then raise exception 'Invalid chunk'; end if;
 src=case when chunk->>'hash'='' then 'manual' when lower(chunk->>'name') like '%.xlsx' then 'xlsx' else 'csv' end;
 if offn=0 then
 if src<>'manual' and not coalesce((chunk->>'confirmed')::boolean,false) and exists(select from import_batches where file_sha256=chunk->>'hash' and id<>bid) then raise exception 'Repeated file'; end if;
 insert into import_batches(id,source_type,original_filename,file_sha256,default_country,column_mapping,status,row_count,valid_count,warning_count,error_count,expected_rows,created_by)
 values(bid,src,chunk->>'name',chunk->>'hash',chunk->>'country',chunk->'mapping','previewed',0,0,0,0,total,auth.uid()) on conflict(id) do nothing;
 end if;
 select * into strict b from import_batches where id=bid and created_by=auth.uid() and file_sha256=chunk->>'hash' and expected_rows=total and column_mapping=chunk->'mapping' and default_country=chunk->>'country' for update;
 if b.row_count>offn then return bid; end if;
 if b.row_count<>offn then raise exception 'Invalid chunk order'; end if;
 for item in select value from jsonb_array_elements(chunk->'items') loop
 cid=null; attached=false; mapped='{}';
 if (item->>'failed')::boolean then failed=failed+1;
 else
 if jsonb_array_length(item->'issues')>0 then warn=warn+1; end if;
 v=jsonb_populate_record(null::contacts,item->'values');
 if src<>'manual' and hygiene.name_key(v.display_name)<>'' then
 -- Probe exact address indexes before normalizing any candidate names.
 select array_agg(distinct c.id) into hit from (
   select t.contact_id from contact_phones t
    where t.e164=any(array(select j->>'e164' from jsonb_array_elements(item->'phones') j))
      and t.merged_into is null
   union all
   select m.contact_id from contact_emails m
    where m.normalized=item#>>'{mail,normalized}' and m.merged_into is null
 ) x join contacts c on c.id=x.contact_id
 where c.lifecycle='active' and hygiene.name_key(c.display_name)=hygiene.name_key(v.display_name);
 if cardinality(hit)=1 then cid=hit[1];attached=true; end if;
 end if;
 if attached then
 perform 1 from contacts where id=cid and lifecycle='active' for update;
 if not found then raise exception 'Contact changed'; end if;
 update contacts set updated_at=now() where id=cid;
 else
 insert into contacts(display_name,city,notes,tags,travel_interests,last_contact_on,last_contact_year,last_contact_month,last_contact_precision,lifecycle,source_batch_id,created_by)
 values(v.display_name,v.city,v.notes,v.tags,v.travel_interests,v.last_contact_on,v.last_contact_year,v.last_contact_month,v.last_contact_precision,item->>'lifecycle',bid,auth.uid()) returning id into cid;
 end if;
 affected=array_append(affected,cid);
 for p in select value from jsonb_array_elements(item->'phones') loop
 select id into pid from contact_phones where contact_id=cid and e164=p->>'e164' and merged_into is null limit 1;
 if pid is null and not (attached and p->>'format_status'='missing') then
 insert into contact_phones(contact_id,raw_input,e164,country_iso2,line_type,format_status,is_primary)
 values(cid,p->>'raw_input',p->>'e164',p->>'country_iso2',p->>'line_type',p->>'format_status',not exists(select from contact_phones where contact_id=cid)) returning id into pid;
 end if;
 if pid is not null and not pid=any(mapped) then mapped=array_append(mapped,pid); end if;
 end loop;
 p=item->'mail';
 if p->>'raw_input'<>'' and not exists(select from contact_emails where contact_id=cid and normalized=p->>'normalized') then
 insert into contact_emails(contact_id,raw_input,normalized,format_status) values(cid,p->>'raw_input',p->>'normalized',p->>'format_status'); end if;
 for e in select value from jsonb_array_elements(item->'events') loop
 insert into consent_events(contact_id,phone_id,channel,status,source,evidence,recorded_by,needs_review)
 select cid,x,e->>'channel',e->>'status',case when e->>'status'='opted_in' then 'legacy_import' else e->>'source' end,e->>'evidence',auth.uid(),e->>'status'='opted_in'
 from unnest(case when e->>'channel'='email' then array[null::uuid] else mapped end) x;
 end loop;
 end if;
 insert into import_rows(batch_id,row_number,raw,parsed,issues,outcome,contact_id)
 values(bid,offn+(item->>'row_number')::int,item->'raw',item->'parsed',item->'issues',case when cid is null then 'error' when attached then 'attached_to_existing' else 'created' end,cid);
 end loop;
 perform hygiene.rematch(affected);
 update import_rows r set outcome='duplicate_review' where batch_id=bid and outcome='created' and contact_id in
 (select contact_a from duplicate_candidates where status='open' union select contact_b from duplicate_candidates where status='open' union select unnest(members) from duplicate_candidates where status='open');
 update import_batches set row_count=offn+amount,valid_count=valid_count+amount-warn-failed,warning_count=warning_count+warn,error_count=error_count+failed,status=case when offn+amount=total then 'committed' else 'previewed' end where id=bid;
 return bid;
end $$;
create function edit_contact_fields(cid uuid, expected timestamptz, op text, fields jsonb) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare v contacts; pid uuid=(fields->>'phone')::uuid; last_event consent_events; ch text=fields->>'channel'; note text=trim(fields->>'evidence');
begin
 perform hygiene.staff(op='confirm');
 perform 1 from contacts where id=cid and updated_at=expected and coalesce(archived_reason,'') not like 'merged into %' for update;
 if not found then raise exception 'Contact changed. Reload.'; end if;
 case op
 when 'edit' then
 v=jsonb_populate_record(null::contacts,fields);
 update contacts set display_name=v.display_name,city=v.city,notes=v.notes,tags=v.tags,travel_interests=v.travel_interests,last_contact_on=v.last_contact_on,last_contact_precision=v.last_contact_precision,last_contact_year=v.last_contact_year,last_contact_month=v.last_contact_month where id=cid;
 when 'archive' then update contacts set lifecycle='archived',archived_reason=fields->>'reason' where id=cid;
 when 'restore' then update contacts set lifecycle='active',archived_reason=null where id=cid;
 when 'phone' then insert into contact_phones(contact_id,raw_input,e164,country_iso2,line_type,format_status,is_primary)
 values(cid,fields->>'raw_input',fields->>'e164',fields->>'country_iso2',fields->>'line_type',fields->>'format_status',not exists(select from contact_phones where contact_id=cid));
 when 'email' then insert into contact_emails(contact_id,raw_input,normalized,format_status) values(cid,fields->>'raw_input',fields->>'normalized',fields->>'format_status');
 when 'network','identity' then
 if coalesce(note,'')='' then raise exception 'Missing evidence'; end if;
 if op='network' then update contact_phones set network_status=fields->>'status',network_evidence=note,network_checked_at=now(),network_source='manual',network_provider=null where contact_id=cid and id=pid;
 else update contact_phones set identity_status='confirmed',identity_evidence=note,identity_confirmed_at=now(),identity_confirmed_by=auth.uid() where contact_id=cid and id=pid;end if;
 if not found then raise exception 'Choose a phone'; end if;
 when 'consent','confirm' then
 if ch='email' then pid=null; elsif not exists(select from contact_phones where contact_id=cid and id=pid and merged_into is null) then raise exception 'Choose a phone'; end if;
 select * into last_event from current_consent where contact_id=cid and channel=ch and phone_id is not distinct from pid;
 if op='confirm' and (last_event.needs_review is not true or last_event.id is distinct from (fields->>'event')::uuid) then raise exception 'Review already closed'; end if;
 if op='consent' and last_event.needs_review and fields->>'status'='opted_in' then raise exception 'Owner required'; end if;
 insert into consent_events(contact_id,phone_id,channel,status,source,evidence,recorded_by)
 values(cid,pid,ch,case when op='confirm' then 'opted_in' else fields->>'status' end,case when op='confirm' then 'owner_review' else fields->>'source' end,note,auth.uid());
 else raise exception 'Unknown action';
 end case;
 if op not in ('edit','archive','restore') then update contacts set updated_at=now() where id=cid; end if;
 if op in ('edit','phone','email','restore') then perform hygiene.rematch(array[cid]); end if;
end $$;

create function decide_duplicate(pair uuid,expected timestamptz,decision text,choices jsonb) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare d duplicate_candidates; a uuid; b uuid; v contacts; ids uuid[]; r record; stops text[];
begin
 perform hygiene.staff(decision='merged');
 select * into strict d from duplicate_candidates where id=pair and updated_at=expected and status='open' for update;
 a=d.contact_a; b=d.contact_b;ids=case when cardinality(d.members)>0 then d.members else array[a,b] end;
 if decision='shared_number' then
 if d.reason<>'same_e164' then raise exception 'No common phone'; end if;
 update contact_phones p set is_shared=true where p.contact_id=any(ids) and p.e164 in (select e164 from contact_phones where contact_id=any(ids) group by e164 having count(distinct contact_id)>1);
 elsif decision='merged' then
 if cardinality(ids)<>2 then raise exception 'Group merge forbidden'; end if;
 perform 1 from contacts where id=a and updated_at=(choices->>'leftVersion')::timestamptz and lifecycle<>'archived' for update;
 if not found then raise exception 'Contact changed'; end if;
 select * into strict v from contacts where id=b and updated_at=(choices->>'rightVersion')::timestamptz and lifecycle<>'archived' for update;
 update contacts set display_name=case when choices->>'display_name'='right' then v.display_name else display_name end,
 city=case when choices->>'city'='right' then v.city else city end, notes=case when choices->>'notes'='right' then v.notes else notes end,
 tags=case when choices->>'tags'='right' then v.tags else tags end,travel_interests=case when choices->>'travel_interests'='right' then v.travel_interests else travel_interests end,
 last_contact_on=case when choices->>'last_contact_on'='right' then v.last_contact_on else last_contact_on end,
 last_contact_precision=case when choices->>'last_contact_on'='right' then v.last_contact_precision else last_contact_precision end,
 last_contact_year=case when choices->>'last_contact_on'='right' then v.last_contact_year else last_contact_year end,
 last_contact_month=case when choices->>'last_contact_on'='right' then v.last_contact_month else last_contact_month end where id=a;
 update contacts set lifecycle='archived', archived_reason='merged into '||a::text where id=b;
 -- Keep the oldest row, preserve redundant originals on the archive.
 for r in select e164,array_agg(id order by created_at,id) phones from contact_phones where contact_id=any(ids) and merged_into is null group by e164,case when e164 is null then id end loop
 select array_agg(distinct channel) into stops from current_consent where phone_id=any(r.phones) and status='opted_out';
 update contact_phones set contact_id=case when id=r.phones[1] then a else b end,merged_into=case when id<>r.phones[1] then r.phones[1] end,is_primary=false where id=any(r.phones);
 update consent_events set contact_id=a,phone_id=r.phones[1] where phone_id=any(r.phones);
 update verification_results set phone_id=r.phones[1] where phone_id=any(r.phones) and phone_id<>r.phones[1];
 insert into consent_events(contact_id,phone_id,channel,status,source,evidence,recorded_by)
 select a,r.phones[1],ch,'opted_out','merge','Existing opt-out preserved',auth.uid() from unnest(stops) ch
 where not exists(select from current_consent where phone_id=r.phones[1] and channel=ch and status='opted_out');
 end loop;
 update contact_phones set is_primary=true where id=(select id from contact_phones where contact_id=a order by created_at,id limit 1);
 for r in select array_agg(id order by created_at,id) emails from contact_emails where contact_id=any(ids) and merged_into is null group by normalized,case when normalized is null then id end loop
 update contact_emails set contact_id=case when id=r.emails[1] then a else b end,merged_into=case when id<>r.emails[1] then r.emails[1] end where id=any(r.emails);
 update consent_events set email_id=r.emails[1] where email_id=any(r.emails);
 end loop;
 update consent_events set contact_id=a where contact_id=b;
 update travel_history set contact_id=a where contact_id=b;
 update import_rows set contact_id=a where contact_id=b;
 update duplicate_candidates set status='superseded', decided_by=auth.uid(),decided_at=now() where status='open' and (contact_a=b or contact_b=b or b=any(members)) and id<>pair;
 perform hygiene.rematch(array[a]);
 elsif decision<>'kept_separate' then raise exception 'Invalid decision';end if;
 update duplicate_candidates set status=decision,decided_by=auth.uid(),decided_at=now() where id=pair or (status='open' and contact_a=a and contact_b=b and cardinality(members)=0 and cardinality(ids)=2);
end $$;
create function save_segment(sid uuid,expected timestamptz,title text,criteria jsonb,retire boolean) returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
 perform hygiene.staff();
 if sid is null then insert into segments(name,filter,created_by) values(title,criteria,auth.uid());
 else update segments set name=coalesce(title,name),archived=retire where id=sid and updated_at=expected;
 if not found then raise exception 'Segment changed'; end if; end if;
end $$;
create function log_export(entry jsonb) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare v export_logs;
begin
 perform hygiene.staff(true);
 v=jsonb_populate_record(null::export_logs,entry);
 insert into export_logs(segment_id,filter,channel,row_count,excluded_counts,columns,purpose,exported_by)
 values(v.segment_id,v.filter,v.channel,v.row_count,v.excluded_counts,v.columns,v.purpose,auth.uid());
end $$;
create function record_verification(results jsonb) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare run uuid; r jsonb;
begin
 perform hygiene.staff(true);
 insert into verification_runs(provider,requested_by,phone_count,status,started_at,finished_at) values('mock',auth.uid(),jsonb_array_length(results),'completed',now(),now()) returning id into run;
 for r in select value from jsonb_array_elements(results) loop
 update contact_phones set network_status=r->>'status',network_evidence='SIMULATED – mock provider, not a real check',network_source='provider',network_provider='mock',network_checked_at=now()
 where id=(r->>'phone_id')::uuid and format_status='valid' and updated_at=(r->>'expected')::timestamptz;
 if not found then raise exception 'Phone changed'; end if;
 insert into verification_results(run_id,phone_id,provider,status,evidence,checked_at)
 values(run,(r->>'phone_id')::uuid,'mock',r->>'status','SIMULATED – mock provider, not a real check',now());
 end loop;
end $$;
-- Compute filter flags in sets. Only hydrate selected contacts after LIMIT.
create function hygiene.matches(f jsonb) returns table(id uuid,display_name text,missing boolean,invalid boolean,unknown_consent boolean,no_city boolean,no_interests boolean,has_pair boolean)
language sql stable set search_path=public,pg_temp as $$
with decisions as materialized (
 select phone_id,contact_id,jsonb_object_agg(channel,case when needs_review then 'pending review' else status end) states
 from current_consent group by phone_id,contact_id
), open_ids as (
 select contact_a id from duplicate_candidates where status='open' union select contact_b from duplicate_candidates where status='open' union select unnest(members) from duplicate_candidates where status='open'
), numbers as (
 select p.contact_id,bool_and(format_status='missing') missing,bool_or(format_status='invalid') invalid,
 bool_or(p.is_shared or p.placeholder or (f ? 'shared' and exists(select from contact_phones other where other.e164=p.e164 and other.contact_id<>p.contact_id and other.merged_into is null))) shared,
 bool_or(coalesce(d.states->>'whatsapp','unknown')='unknown' or coalesce(d.states->>'sms','unknown')='unknown' or coalesce(d.states->>'call','unknown')='unknown') gap,
 bool_or((not f?'format' or p.format_status=f->>'format') and (not f?'network' or network_status=f->>'network') and (not f?'identity' or identity_status=f->>'identity')
 and (not f?'whatsapp' or coalesce(d.states->>'whatsapp','unknown')=f->>'whatsapp') and (not f?'sms' or coalesce(d.states->>'sms','unknown')=f->>'sms') and (not f?'call' or coalesce(d.states->>'call','unknown')=f->>'call')) matched,
 bool_or(f?'q' and nullif(regexp_replace(f->>'q','\D','','g'),'') is not null and position(regexp_replace(f->>'q','\D','','g') in regexp_replace(raw_input||coalesce(e164,''),'\D','','g'))>0) searched
 from contact_phones p left join decisions d on d.phone_id=p.id where p.merged_into is null group by p.contact_id
)
select c.id,c.display_name,coalesce(n.missing,true),coalesce(n.invalid,false),coalesce(n.gap,true) or coalesce(e.states->>'email','unknown')='unknown',
 coalesce(c.city,'')='',cardinality(c.travel_interests)=0,o.id is not null
from contacts c left join numbers n on n.contact_id=c.id left join open_ids o on c.id=o.id
left join decisions e on e.contact_id=c.id and e.phone_id is null
where (not f?'lifecycle' or c.lifecycle=f->>'lifecycle')
 and (not f?'city' or strpos(lower(coalesce(city,'')),lower(f->>'city'))>0)
 and (not f?'interest' or strpos(lower(array_to_string(travel_interests,' ')),lower(f->>'interest'))>0)
 and (not f?'tag' or strpos(lower(array_to_string(tags,' ')),lower(f->>'tag'))>0)
 and (not f?'q' or n.searched or strpos(lower(concat_ws(' ',c.display_name,c.city,array_to_string(c.tags,' '))),lower(f->>'q'))>0)
 and (not f?'from' or last_contact_year>=(f->>'from')::int) and (not f?'to' or last_contact_year<=(f->>'to')::int)
 and (not f?'email' or coalesce(e.states->>'email','unknown')=f->>'email')
 and (not f?'emailPresent' or (f->>'emailPresent'='yes')=exists(select from contact_emails m where m.contact_id=c.id and m.normalized is not null and merged_into is null))
 and (not f?'missing' or (f->>'missing'='yes')=coalesce(n.missing,true))
 and (not f?'duplicate' or (f->>'duplicate'='yes')=(o.id is not null))
 and (not f?'shared' or (f->>'shared'='yes')=coalesce(n.shared,false))
 and (n.matched or not f ?| array['format','network','identity','whatsapp','sms','call'])
$$;

create function contact_page(f jsonb, page_no int, for_export boolean default false) returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare size int=case when for_export then 1000 else 50 end; result jsonb;
begin
 perform hygiene.staff(for_export);
 with hits as materialized (select * from hygiene.matches(f)), chosen as (
 select * from hits order by display_name,id limit size offset (page_no-1)*size
 ), data as (
 select c.id,c.display_name,c.city,c.tags,c.travel_interests,c.lifecycle,h.has_pair as open,
 case when for_export then c.notes end notes,
 coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'e164',p.e164,'raw_input',case when for_export then p.raw_input else left(p.raw_input,80) end,'format_status',p.format_status,'network_status',p.network_status,'identity_status',p.identity_status,'network_provider',p.network_provider,'placeholder',p.placeholder,'is_shared',p.is_shared,
 'shared_contacts',case when for_export and p.e164 is not null then (select count(distinct x.contact_id) from contact_phones x where x.e164=p.e164 and x.merged_into is null) else 1 end,
 'blocked',case when for_export then array(select distinct s.channel from contact_phones x join current_consent s on s.contact_id=x.contact_id and s.phone_id=x.id where x.e164=p.e164 and x.merged_into is null and s.status='opted_out' and exists(select from contact_phones y where y.e164=p.e164 and y.contact_id<>c.id and y.merged_into is null)) else '{}'::text[] end) order by p.created_at,p.id) from contact_phones p where p.contact_id=c.id and p.merged_into is null),'[]') phones,
 coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'status',e.status,'channel',e.channel,'phone_id',e.phone_id,'needs_review',e.needs_review,'recorded_at',e.recorded_at)) from current_consent e where e.contact_id=c.id),'[]') events,
 coalesce((select jsonb_agg(jsonb_build_object('normalized',m.normalized,'format_status',m.format_status)) from contact_emails m where for_export and m.contact_id=c.id and m.merged_into is null),'[]') emails
 from chosen h join contacts c on c.id=h.id
 )
 select jsonb_build_object('total',count(*),'gaps',jsonb_build_object('Missing phone',count(*) filter(where missing),'Invalid phone',count(*) filter(where invalid),'Unknown consent',count(*) filter(where unknown_consent),'No city',count(*) filter(where no_city),'No interests',count(*) filter(where no_interests)),
 'list',coalesce((select jsonb_agg(data order by display_name,id) from data),'[]')) into result from hits;
 return result;
end $$;
create function contact_audit(cid uuid,page_no int) returns setof audit_log language plpgsql stable security definer set search_path=public,pg_temp as $$
begin
 perform hygiene.staff(true);
 return query select * from audit_log where entity_id=cid or after->>'contact_id'=cid::text or before->>'contact_id'=cid::text
 or after->>'contact_a'=cid::text or after->>'contact_b'=cid::text or after->>'phone_id' in (select id::text from contact_phones where contact_id=cid)
 order by id desc limit 50 offset (page_no-1)*50;
end $$;
do $$
declare proc regprocedure;
begin
 for proc in select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace and proname in ('commit_import_batch','edit_contact_fields','decide_duplicate','save_segment','log_export','record_verification','contact_page','contact_audit') loop
 execute format('revoke all on function %s from public,anon',proc);
 execute format('grant execute on function %s to authenticated',proc);
 end loop;
end $$;
