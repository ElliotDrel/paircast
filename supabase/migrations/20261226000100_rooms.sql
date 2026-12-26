-- Only the server can read or update a room. Clients receive a change notice.
create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  state jsonb not null default '{}'::jsonb,
  version bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.rooms enable row level security;
revoke all on public.rooms from anon, authenticated, public;
grant select, insert, update, delete on public.rooms to service_role;
create index rooms_updated_at_idx on public.rooms (updated_at);

-- The API filters writes by both id and the last observed version.
create function public.room_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    new.version := old.version + 1;
    new.updated_at := now();
  end if;
  perform realtime.send(
    jsonb_build_object('version', new.version),
    'changed', 'room:' || new.id::text, false
  );
  return new;
end;
$$;

revoke execute on function public.room_changed() from public, anon, authenticated;
create trigger notify_room_change before insert or update on public.rooms
for each row execute function public.room_changed();
