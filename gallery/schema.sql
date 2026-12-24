-- ============================================================
-- 병아리반 작품 갤러리 — Supabase 스키마
-- Supabase 대시보드 → SQL Editor 에 전체 붙여넣고 Run 하면 끝.
-- ============================================================

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- ---------- 개인 작품 (apps) ----------
create table if not exists public.apps (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  assignment   text not null check (assignment in (
                 '1일차 MBTI 페이지',
                 '2일차 인구 대시보드',
                 '3일차 AI 채팅앱',
                 '4일차 머신러닝 프로젝트',
                 '5일차 최종 프로젝트'
               )),
  nickname     text not null check (char_length(nickname) between 1 and 20),
  url          text not null check (url ~ '^https://' and char_length(url) <= 300),
  description  text not null check (char_length(description) between 1 and 100),
  likes        integer not null default 0 check (likes >= 0),

  -- 최종 프로젝트 상세 항목 (2026-07-24 추가 · 모두 선택 입력)
  project_topic   text check (project_topic   is null or char_length(project_topic)   between 1 and 60),
  data_used       text check (data_used       is null or char_length(data_used)       between 1 and 120),
  data_source_url text check (data_source_url is null or (data_source_url ~ '^https://' and char_length(data_source_url) <= 300)),
  project_intro   text check (project_intro   is null or char_length(project_intro)   between 1 and 300)
);

alter table public.apps add column if not exists updated_at timestamptz not null default now();
create index if not exists apps_assignment_idx on public.apps (assignment);

-- ---------- 작품 비밀번호 (app_secrets) ----------
-- 숫자 4자리는 암호로 바꿔 이 표에만 둔다. 화면(공개 키)에서는 이 표를 읽을 수 없다.
create table if not exists public.app_secrets (
  app_id       uuid primary key references public.apps (id) on delete cascade,
  pin_hash     text not null,
  fail_count   integer not null default 0,
  locked_until timestamptz
);

-- ---------- 한 줄 피드백 (feedback) ----------
create table if not exists public.feedback (
  id           uuid primary key default gen_random_uuid(),
  app_id       uuid not null references public.apps (id) on delete cascade,
  created_at   timestamptz not null default now(),
  nickname     text not null check (char_length(nickname) between 1 and 16),
  content      text not null check (char_length(content) between 1 and 80)
);

create index if not exists feedback_app_id_idx on public.feedback (app_id);

-- ============================================================
-- 권한과 RLS (Row Level Security)
-- 원칙: 누구나 읽을 수 있다. 피드백은 바로 쓸 수 있다.
--       작품 등록 · 수정 · 삭제는 아래 함수로만 한다(4자리 비밀번호 확인).
--       비밀번호 표(app_secrets)는 화면에서 읽기도 쓰기도 할 수 없다.
-- 2026-10-30부터 새 테이블은 앱(Data API)에 자동으로 열리지 않으므로 grant를 직접 적는다.
-- ============================================================

alter table public.apps enable row level security;
alter table public.feedback enable row level security;
alter table public.app_secrets enable row level security;

revoke all on table public.apps, public.feedback, public.app_secrets from public, anon, authenticated;
grant select on table public.apps, public.feedback to anon, authenticated;
grant insert on table public.feedback to anon, authenticated;

drop policy if exists "apps_public_select" on public.apps;
drop policy if exists "apps_public_insert" on public.apps;
drop policy if exists "feedback_public_select" on public.feedback;
drop policy if exists "feedback_public_insert" on public.feedback;

create policy "apps_public_select" on public.apps
  for select using (true);

create policy "feedback_public_select" on public.feedback
  for select using (true);

create policy "feedback_public_insert" on public.feedback
  for insert with check (true);

-- ============================================================
-- 작품 등록 · 수정 · 삭제 함수 (숫자 4자리 비밀번호)
-- - 비밀번호가 틀려도 오류(raise)를 내지 않고 결과로 알려 준다.
--   오류를 내면 '틀린 횟수' 기록까지 함께 취소되기 때문이다.
-- - 5번 틀리면 그 작품은 10분 동안 잠긴다.
-- ============================================================

-- 내부용: 비밀번호 확인 (화면에서는 직접 부를 수 없다)
create or replace function public.check_app_pin(p_app_id uuid, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.app_secrets%rowtype;
  max_fail constant integer := 5;
begin
  -- 같은 작품의 확인은 한 번에 하나씩 (동시에 여러 번 찔러 보는 것을 막는다)
  select * into s from public.app_secrets where app_id = p_app_id for update;
  if not found then
    if exists (select 1 from public.apps where id = p_app_id) then
      return jsonb_build_object('ok', false, 'reason', 'no_pin');
    end if;
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  if s.locked_until is not null and s.locked_until > now() then
    return jsonb_build_object('ok', false, 'reason', 'locked',
      'minutes', ceil(extract(epoch from (s.locked_until - now())) / 60)::integer);
  end if;

  if p_pin is not null and p_pin ~ '^[0-9]{4}$'
     and extensions.crypt(p_pin, s.pin_hash) = s.pin_hash then
    update public.app_secrets set fail_count = 0, locked_until = null where app_id = p_app_id;
    return jsonb_build_object('ok', true);
  end if;

  if s.fail_count + 1 >= max_fail then
    update public.app_secrets
       set fail_count = 0, locked_until = now() + interval '10 minutes'
     where app_id = p_app_id;
    return jsonb_build_object('ok', false, 'reason', 'locked', 'minutes', 10);
  end if;

  update public.app_secrets set fail_count = s.fail_count + 1, locked_until = null where app_id = p_app_id;
  return jsonb_build_object('ok', false, 'reason', 'wrong_pin', 'left', max_fail - s.fail_count - 1);
end;
$$;

-- 등록
create or replace function public.submit_app(
  p_pin text, p_assignment text, p_nickname text, p_url text, p_description text,
  p_project_topic text default null, p_data_used text default null,
  p_data_source_url text default null, p_project_intro text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.apps%rowtype;
begin
  if p_pin is null or p_pin !~ '^[0-9]{4}$' then
    return jsonb_build_object('ok', false, 'reason', 'bad_pin');
  end if;
  insert into public.apps (assignment, nickname, url, description,
                           project_topic, data_used, data_source_url, project_intro)
  values (p_assignment, p_nickname, p_url, p_description,
          p_project_topic, p_data_used, p_data_source_url, p_project_intro)
  returning * into a;
  insert into public.app_secrets (app_id, pin_hash)
  values (a.id, extensions.crypt(p_pin, extensions.gen_salt('bf', 8)));
  return jsonb_build_object('ok', true, 'app', to_jsonb(a));
end;
$$;

-- 비밀번호만 먼저 확인 (수정 창을 열 때)
create or replace function public.verify_app_pin(p_app_id uuid, p_pin text)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select public.check_app_pin(p_app_id, p_pin);
$$;

-- 수정 (좋아요 · 등록 시각 · 피드백은 그대로)
create or replace function public.update_app(
  p_app_id uuid, p_pin text, p_assignment text, p_nickname text, p_url text, p_description text,
  p_project_topic text default null, p_data_used text default null,
  p_data_source_url text default null, p_project_intro text default null,
  p_seen_at timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r jsonb;
  a public.apps%rowtype;
begin
  r := public.check_app_pin(p_app_id, p_pin);
  if not (r->>'ok')::boolean then return r; end if;
  update public.apps
     set assignment = p_assignment, nickname = p_nickname, url = p_url, description = p_description,
         project_topic = p_project_topic, data_used = p_data_used,
         data_source_url = p_data_source_url, project_intro = p_project_intro,
         updated_at = clock_timestamp()
   where id = p_app_id
     -- 다른 창에서 먼저 고쳤으면 덮어쓰지 않는다
     and (p_seen_at is null or updated_at = p_seen_at)
  returning * into a;
  if not found then return jsonb_build_object('ok', false, 'reason', 'changed'); end if;
  return jsonb_build_object('ok', true, 'app', to_jsonb(a));
end;
$$;

-- 삭제 (달린 피드백과 비밀번호도 함께 지워진다)
create or replace function public.delete_app(p_app_id uuid, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r jsonb;
begin
  r := public.check_app_pin(p_app_id, p_pin);
  if not (r->>'ok')::boolean then return r; end if;
  delete from public.apps where id = p_app_id;
  return jsonb_build_object('ok', true);
end;
$$;

-- 강사용: 잊어버린 비밀번호를 임시 번호로 바꾼다 (SQL Editor에서만, 화면에서는 부를 수 없다)
create or replace function public.reset_app_pin(p_app_id uuid, p_new_pin text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_new_pin is null or p_new_pin !~ '^[0-9]{4}$' then
    raise exception '임시 번호는 숫자 4자리여야 합니다';
  end if;
  if not exists (select 1 from public.apps where id = p_app_id) then
    raise exception '이 id의 작품이 없습니다';
  end if;
  insert into public.app_secrets (app_id, pin_hash)
  values (p_app_id, extensions.crypt(p_new_pin, extensions.gen_salt('bf', 8)))
  on conflict (app_id) do update
     set pin_hash = excluded.pin_hash, fail_count = 0, locked_until = null;
  return '바꿨습니다';
end;
$$;

revoke all on function public.reset_app_pin(uuid, text) from public, anon, authenticated;
revoke all on function public.check_app_pin(uuid, text) from public, anon, authenticated;
revoke all on function public.submit_app(text, text, text, text, text, text, text, text, text) from public;
revoke all on function public.verify_app_pin(uuid, text) from public;
revoke all on function public.update_app(uuid, text, text, text, text, text, text, text, text, text, timestamptz) from public;
revoke all on function public.delete_app(uuid, text) from public;
grant execute on function public.submit_app(text, text, text, text, text, text, text, text, text) to anon, authenticated;
grant execute on function public.verify_app_pin(uuid, text) to anon, authenticated;
grant execute on function public.update_app(uuid, text, text, text, text, text, text, text, text, text, timestamptz) to anon, authenticated;
grant execute on function public.delete_app(uuid, text) to anon, authenticated;

-- ============================================================
-- 좋아요 증가 RPC
-- - 원자적 UPDATE 한 줄로 처리 → 동시에 여러 명이 눌러도 카운트 안전(레이스 컨디션 없음)
-- - SECURITY DEFINER: 이 함수를 만든 소유자(postgres) 권한으로 실행되어
--   apps 테이블에 update 정책이 없어도 likes 컬럼만 안전하게 증가시킬 수 있음
--   → 클라이언트는 이 함수 호출(rpc) 외에는 절대 likes를 직접 update 할 수 없음
-- ============================================================

create or replace function public.increment_likes(p_app_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_likes integer;
begin
  update public.apps
     set likes = likes + 1
   where id = p_app_id
  returning likes into new_likes;

  if new_likes is null then
    raise exception 'app not found: %', p_app_id;
  end if;

  return new_likes;
end;
$$;

-- anon(공개) 롤과 authenticated 롤 모두 이 함수만 실행 가능 (테이블 직접 update는 여전히 불가)
revoke all on function public.increment_likes(uuid) from public;
grant execute on function public.increment_likes(uuid) to anon, authenticated;

-- ============================================================
-- (선택) 실시간 구독을 쓰고 싶다면 아래 주석 해제
-- ============================================================
-- alter publication supabase_realtime add table public.apps;
-- alter publication supabase_realtime add table public.feedback;

-- 좋아요 위조 방지 (확실판 · 2026-07-18)
-- REVOKE 방식은 테이블 전체 INSERT 권한에 무시되므로, 트리거로 강제한다.
-- insert 시 likes 값을 무엇으로 보내든 항상 0으로 덮어씀. 증가는 increment_likes RPC로만.
create or replace function public.force_likes_zero()
returns trigger language plpgsql as $$
begin
  new.likes := 0;
  return new;
end;
$$;

drop trigger if exists trg_force_likes_zero on public.apps;
create trigger trg_force_likes_zero
  before insert on public.apps
  for each row execute function public.force_likes_zero();

-- 방금 만든 함수를 앱(Data API)이 바로 알아보게 한다
notify pgrst, 'reload schema';
