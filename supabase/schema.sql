-- =============================================================================
-- SMART CART — Supabase Database Schema, Security (RLS) & Server-Side Scoring
-- Run this ENTIRE script once in: Supabase Dashboard -> SQL Editor -> New Query
-- =============================================================================

create extension if not exists pgcrypto;

-- 1) Admin Allowlist (add your real admin email after creating the user in
--    Supabase Dashboard -> Authentication -> Users)
create table if not exists public.admin_users (
  email text primary key,
  created_at timestamptz not null default now()
);

-- Replace with your real admin email (must match a Supabase Auth Email/Password user):
insert into public.admin_users (email)
values ('your_admin_email@mepcoeng.ac.in')
on conflict (email) do nothing;

alter table public.admin_users enable row level security;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.admin_users au
    where lower(au.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

drop policy if exists "Admins can read admin_users" on public.admin_users;
create policy "Admins can read admin_users"
  on public.admin_users for select
  to authenticated
  using (public.is_admin());

-- 2) Private Server-Side Game Config & Product Scoring Table (NOT readable by anon)
create table if not exists public.game_config (
  id text primary key,
  budget numeric(10,2) not null default 1500,
  game_date date not null default '2027-01-15',
  required_categories jsonb not null default '[]'::jsonb,
  scoring_rules jsonb not null default '{"Green":10,"Blue":8,"Lavender":5,"Yellow":2,"Red":-5}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.game_config enable row level security;
drop policy if exists "Admins can manage game_config" on public.game_config;
create policy "Admins can manage game_config"
  on public.game_config for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create table if not exists public.product_scoring (
  sku text primary key,
  category_key text not null,
  category_label text not null,
  brand text not null,
  product_name text not null,
  pack_size numeric(10,2) not null,
  unit text not null,
  mrp_per_pack numeric(10,2),
  selling_price_per_pack numeric(10,2) not null,
  offer_text text not null default 'No offer',
  packs_in_offer integer not null default 1,
  total_paid_for_offer numeric(10,2) not null,
  best_before date,
  rating text not null,
  points integer not null,
  alert_type text,
  reason text not null default ''
);

alter table public.product_scoring enable row level security;
drop policy if exists "Admins can read product_scoring" on public.product_scoring;
create policy "Admins can read product_scoring"
  on public.product_scoring for select
  to authenticated
  using (public.is_admin());

-- 3) Main Players Table (Name, Roll No, Email, First Score, Time & Details)
--    STRICT uniqueness on BOTH email and roll_no (case-insensitive via normalization)
create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 100),
  roll_no text not null check (roll_no ~ '^[A-Z0-9][A-Z0-9/-]{3,24}$'),
  email text not null check (email ~* '^[^@\s]+@mepcoeng\.ac\.in$'),
  score integer,
  completion_time_sec integer,
  final_bill numeric(10,2),
  budget numeric(10,2) default 1500,
  remaining_budget numeric(10,2),
  total_packs integer,
  is_valid boolean not null default false,
  has_submitted boolean not null default false,
  status text not null default 'Registered',
  rating_counts jsonb,
  items jsonb,
  score_breakdown jsonb,
  invalid_reasons jsonb,
  registered_at timestamptz not null default now(),
  submitted_at timestamptz,
  constraint players_email_unique unique (email),
  constraint players_roll_no_unique unique (roll_no)
);

create index if not exists players_leaderboard_idx
  on public.players (is_valid desc, score desc, completion_time_sec asc)
  where has_submitted = true;

create index if not exists players_registered_at_idx
  on public.players (registered_at desc);

alter table public.players enable row level security;

-- Participants (anon) CANNOT directly SELECT/INSERT/UPDATE/DELETE players.
-- They interact ONLY through the validated RPC functions below.
-- Only authenticated admins can directly view/manage all rows in /admin.
drop policy if exists "Admins can read all players" on public.players;
create policy "Admins can read all players"
  on public.players for select
  to authenticated
  using (public.is_admin());

drop policy if exists "Admins can update players" on public.players;
create policy "Admins can update players"
  on public.players for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins can delete players" on public.players;
create policy "Admins can delete players"
  on public.players for delete
  to authenticated
  using (public.is_admin());

-- 4) Helper: Normalize Email & Roll Number
create or replace function public.normalize_roll(p_roll text)
returns text
language sql
immutable
as $$
  select upper(regexp_replace(trim(coalesce(p_roll, '')), '\s+', '', 'g'));
$$;

create or replace function public.normalize_email(p_email text)
returns text
language sql
immutable
as $$
  select lower(trim(coalesce(p_email, '')));
$$;

-- 5) RPC: Register or Resume Player (NO OTP, prevents duplicate email/roll)
create or replace function public.register_player(
  p_name text,
  p_roll_no text,
  p_email text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_roll text := public.normalize_roll(p_roll_no);
  v_email text := public.normalize_email(p_email);
  v_by_email public.players%rowtype;
  v_by_roll public.players%rowtype;
  v_created public.players%rowtype;
begin
  if char_length(v_name) < 2 or char_length(v_name) > 100 then
    return jsonb_build_object('ok', false, 'code', 'invalid_name', 'message', 'Please enter your full name (2–100 characters).');
  end if;

  if v_roll !~ '^[A-Z0-9][A-Z0-9/-]{3,24}$' then
    return jsonb_build_object('ok', false, 'code', 'invalid_roll', 'message', 'Please enter a valid college roll number (e.g., 22CSE001).');
  end if;

  if v_email !~* '^[^@\s]+@mepcoeng\.ac\.in$' then
    return jsonb_build_object('ok', false, 'code', 'invalid_email', 'message', 'Only college email addresses ending in @mepcoeng.ac.in are allowed.');
  end if;

  select * into v_by_email from public.players where email = v_email;
  select * into v_by_roll from public.players where roll_no = v_roll;

  -- Existing exact match (same email AND same roll_no) -> allow replay/resume without duplicating
  if v_by_email.id is not null and v_by_roll.id is not null and v_by_email.id = v_by_roll.id then
    return jsonb_build_object(
      'ok', true,
      'is_new', false,
      'player', jsonb_build_object(
        'id', v_by_email.id,
        'name', v_by_email.name,
        'roll_no', v_by_email.roll_no,
        'email', v_by_email.email,
        'has_submitted', v_by_email.has_submitted,
        'score', v_by_email.score,
        'completion_time_sec', v_by_email.completion_time_sec,
        'final_bill', v_by_email.final_bill,
        'status', v_by_email.status,
        'is_valid', v_by_email.is_valid
      )
    );
  end if;

  -- Duplicate email with a different roll number
  if v_by_email.id is not null then
    return jsonb_build_object(
      'ok', false,
      'code', 'duplicate_email',
      'message', 'This college email is already registered with another roll number.'
    );
  end if;

  -- Duplicate roll number with a different email
  if v_by_roll.id is not null then
    return jsonb_build_object(
      'ok', false,
      'code', 'duplicate_roll',
      'message', 'This college roll number is already registered with another email.'
    );
  end if;

  insert into public.players (name, roll_no, email)
  values (v_name, v_roll, v_email)
  returning * into v_created;

  return jsonb_build_object(
    'ok', true,
    'is_new', true,
    'player', jsonb_build_object(
      'id', v_created.id,
      'name', v_created.name,
      'roll_no', v_created.roll_no,
      'email', v_created.email,
      'has_submitted', v_created.has_submitted,
      'score', v_created.score,
      'completion_time_sec', v_created.completion_time_sec,
      'final_bill', v_created.final_bill,
      'status', v_created.status,
      'is_valid', v_created.is_valid
    )
  );
exception
  when unique_violation then
    return jsonb_build_object(
      'ok', false,
      'code', 'duplicate',
      'message', 'This email or roll number is already registered.'
    );
end;
$$;

-- 5b) RPC: Participant Sign-In (Email as username + Roll Number as password)
create or replace function public.login_player(
  p_email text,
  p_roll_no text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := public.normalize_email(p_email);
  v_roll text := public.normalize_roll(p_roll_no);
  v_player public.players%rowtype;
begin
  if v_email !~* '^[^@\s]+@mepcoeng\.ac\.in$' then
    return jsonb_build_object(
      'ok', false,
      'code', 'invalid_email',
      'message', 'Please enter a valid college email ending in @mepcoeng.ac.in.'
    );
  end if;

  if v_roll = '' then
    return jsonb_build_object(
      'ok', false,
      'code', 'invalid_roll',
      'message', 'Please enter your college roll number as your password.'
    );
  end if;

  select * into v_player from public.players where email = v_email;

  if v_player.id is null then
    return jsonb_build_object(
      'ok', false,
      'code', 'not_found',
      'message', 'No account found for this email. Please Register first.'
    );
  end if;

  if v_player.roll_no <> v_roll then
    return jsonb_build_object(
      'ok', false,
      'code', 'wrong_credentials',
      'message', 'Email ID and Roll Number do not match.'
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'player', jsonb_build_object(
      'id', v_player.id,
      'name', v_player.name,
      'roll_no', v_player.roll_no,
      'email', v_player.email,
      'has_submitted', v_player.has_submitted,
      'score', v_player.score,
      'completion_time_sec', v_player.completion_time_sec,
      'final_bill', v_player.final_bill,
      'status', v_player.status,
      'is_valid', v_player.is_valid
    )
  );
end;
$$;

-- 6) RPC: Compute Score Server-Side & Insert FIRST Score ONLY
--    Users may replay unlimited times; the server computes a practice score
--    for every run, BUT only their FIRST score is persisted in public.players!
create or replace function public.submit_first_score(
  p_name text,
  p_roll_no text,
  p_email text,
  p_items jsonb,
  p_completion_time_sec integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_roll text := public.normalize_roll(p_roll_no);
  v_email text := public.normalize_email(p_email);
  v_time integer := greatest(1, least(coalesce(p_completion_time_sec, 1), 86400));

  v_cfg public.game_config%rowtype;
  v_existing_email public.players%rowtype;
  v_existing_roll public.players%rowtype;
  v_target public.players%rowtype;

  v_item jsonb;
  v_sku text;
  v_qty integer;
  v_prod public.product_scoring%rowtype;

  v_final_bill numeric(10,2) := 0;
  v_total_packs integer := 0;
  v_line_packs integer;
  v_line_total numeric(10,2);
  v_points integer;
  v_base_points integer := 0;
  v_total_points integer := 0;

  v_green integer := 0;
  v_blue integer := 0;
  v_lavender integer := 0;
  v_yellow integer := 0;
  v_red integer := 0;

  v_evaluated_items jsonb := '[]'::jsonb;
  v_cat_picks jsonb := '{}'::jsonb;
  v_cat_key text;
  v_cat_min_pts integer;
  v_missing_cats jsonb := '[]'::jsonb;
  v_breakdown jsonb := '[]'::jsonb;
  v_invalid_reasons jsonb := '[]'::jsonb;
  v_is_complete boolean := true;
  v_is_within_budget boolean := true;
  v_is_valid boolean := false;
  v_status text;
  v_rating_counts jsonb;
begin
  if char_length(v_name) < 2 or char_length(v_name) > 100 then
    return jsonb_build_object('ok', false, 'code', 'invalid_name', 'message', 'Please enter a valid full name.');
  end if;
  if v_roll !~ '^[A-Z0-9][A-Z0-9/-]{3,24}$' then
    return jsonb_build_object('ok', false, 'code', 'invalid_roll', 'message', 'Please enter a valid college roll number.');
  end if;
  if v_email !~* '^[^@\s]+@mepcoeng\.ac\.in$' then
    return jsonb_build_object('ok', false, 'code', 'invalid_email', 'message', 'Only @mepcoeng.ac.in college email addresses are allowed.');
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    return jsonb_build_object('ok', false, 'code', 'empty_cart', 'message', 'Your basket is empty.');
  end if;

  select * into v_cfg from public.game_config where id = 'default';
  if v_cfg.id is null then
    return jsonb_build_object('ok', false, 'code', 'config_missing', 'message', 'Game config not seeded. Run supabase/seed-scoring.sql in SQL Editor.');
  end if;

  -- Evaluate cart items strictly from server-side product_scoring table
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_sku := trim(coalesce(v_item ->> 'sku', ''));
    v_qty := greatest(1, least(coalesce((v_item ->> 'bundleQty')::integer, 1), 50));

    select * into v_prod from public.product_scoring where sku = v_sku;
    if v_prod.sku is null then
      return jsonb_build_object('ok', false, 'code', 'unknown_sku', 'message', format('Unknown product SKU: %s', v_sku));
    end if;

    v_line_packs := v_prod.packs_in_offer * v_qty;
    v_line_total := v_prod.total_paid_for_offer * v_qty;
    v_final_bill := v_final_bill + v_line_total;
    v_total_packs := v_total_packs + v_line_packs;
    v_points := coalesce((v_cfg.scoring_rules ->> v_prod.rating)::integer, v_prod.points);

    if v_prod.rating = 'Green' then v_green := v_green + 1;
    elsif v_prod.rating = 'Blue' then v_blue := v_blue + 1;
    elsif v_prod.rating = 'Lavender' then v_lavender := v_lavender + 1;
    elsif v_prod.rating = 'Yellow' then v_yellow := v_yellow + 1;
    elsif v_prod.rating = 'Red' then v_red := v_red + 1;
    end if;

    -- Track lowest-scoring selection per category to prevent multi-brand gaming
    if not (v_cat_picks ? v_prod.category_key)
       or v_points < (v_cat_picks -> v_prod.category_key ->> 'points')::integer then
      v_cat_picks := jsonb_set(
        v_cat_picks,
        array[v_prod.category_key],
        jsonb_build_object(
          'brand', v_prod.brand,
          'rating', v_prod.rating,
          'points', v_points
        )
      );
    end if;

    v_evaluated_items := v_evaluated_items || jsonb_build_object(
      'sku', v_prod.sku,
      'categoryKey', v_prod.category_key,
      'categoryLabel', v_prod.category_label,
      'brand', v_prod.brand,
      'productName', v_prod.product_name,
      'packSize', v_prod.pack_size,
      'unit', v_prod.unit,
      'mrpPerPack', v_prod.mrp_per_pack,
      'sellingPricePerPack', v_prod.selling_price_per_pack,
      'offerText', v_prod.offer_text,
      'packsInOffer', v_prod.packs_in_offer,
      'bundleQty', v_qty,
      'linePacks', v_line_packs,
      'lineTotal', v_line_total,
      'rating', v_prod.rating,
      'points', v_points,
      'alertType', v_prod.alert_type,
      'reason', v_prod.reason
    );
  end loop;

  -- Check required categories & compute base points
  for v_cat_key in select jsonb_array_elements_text(v_cfg.required_categories) loop
    if not (v_cat_picks ? v_cat_key) then
      v_is_complete := false;
      v_missing_cats := v_missing_cats || to_jsonb(v_cat_key);
      v_breakdown := v_breakdown || jsonb_build_object(
        'categoryKey', v_cat_key,
        'selectedBrand', null,
        'rating', null,
        'points', 0,
        'status', 'missing'
      );
    else
      v_cat_min_pts := (v_cat_picks -> v_cat_key ->> 'points')::integer;
      v_base_points := v_base_points + v_cat_min_pts;
      v_breakdown := v_breakdown || jsonb_build_object(
        'categoryKey', v_cat_key,
        'selectedBrand', v_cat_picks -> v_cat_key ->> 'brand',
        'rating', v_cat_picks -> v_cat_key ->> 'rating',
        'points', v_cat_min_pts,
        'status', 'scored'
      );
    end if;
  end loop;

  v_is_within_budget := v_final_bill <= v_cfg.budget;
  if not v_is_complete then
    v_invalid_reasons := v_invalid_reasons || to_jsonb(format('Missing %s required mission item(s).', jsonb_array_length(v_missing_cats)));
  end if;
  if not v_is_within_budget then
    v_invalid_reasons := v_invalid_reasons || to_jsonb(format('Exceeded budget of ₹%s (final bill ₹%s).', v_cfg.budget, v_final_bill));
  end if;

  v_is_valid := v_is_complete and v_is_within_budget;
  v_total_points := v_base_points;
  v_status := case
    when v_is_valid then 'Valid'
    when not v_is_complete then 'Incomplete'
    else 'Over Budget'
  end;
  v_rating_counts := jsonb_build_object(
    'Green', v_green,
    'Blue', v_blue,
    'Lavender', v_lavender,
    'Yellow', v_yellow,
    'Red', v_red
  );

  -- Check duplicates / existing first score atomically
  select * into v_existing_email from public.players where email = v_email for update;
  select * into v_existing_roll from public.players where roll_no = v_roll for update;

  if v_existing_email.id is not null and v_existing_roll.id is not null and v_existing_email.id <> v_existing_roll.id then
    return jsonb_build_object(
      'ok', false,
      'code', 'duplicate_conflict',
      'message', 'Email and roll number belong to different registered players.'
    );
  end if;

  if v_existing_email.id is not null and v_existing_roll.id is null then
    return jsonb_build_object(
      'ok', false,
      'code', 'duplicate_email',
      'message', 'This college email is already registered with a different roll number.'
    );
  end if;

  if v_existing_roll.id is not null and v_existing_email.id is null then
    return jsonb_build_object(
      'ok', false,
      'code', 'duplicate_roll',
      'message', 'This college roll number is already registered with a different email.'
    );
  end if;

  if v_existing_email.id is not null then
    v_target := v_existing_email;

    -- FIRST SCORE ALREADY LOCKED: do NOT overwrite! Return practice run score separately.
    if v_target.has_submitted then
      return jsonb_build_object(
        'ok', true,
        'saved_as_first_score', false,
        'already_submitted', true,
        'message', 'Your first score is already saved! This run was counted as practice.',
        'practice_run', jsonb_build_object(
          'score', v_total_points,
          'completion_time_sec', v_time,
          'final_bill', v_final_bill,
          'remaining_budget', v_cfg.budget - v_final_bill,
          'status', v_status,
          'is_valid', v_is_valid
        ),
        'saved_record', jsonb_build_object(
          'id', v_target.id,
          'name', v_target.name,
          'roll_no', v_target.roll_no,
          'email', v_target.email,
          'score', v_target.score,
          'completion_time_sec', v_target.completion_time_sec,
          'final_bill', v_target.final_bill,
          'remaining_budget', v_target.remaining_budget,
          'status', v_target.status,
          'is_valid', v_target.is_valid,
          'submitted_at', v_target.submitted_at
        )
      );
    end if;

    -- First time submitting for this already-registered player
    update public.players
    set score = v_total_points,
        completion_time_sec = v_time,
        final_bill = v_final_bill,
        budget = v_cfg.budget,
        remaining_budget = v_cfg.budget - v_final_bill,
        total_packs = v_total_packs,
        is_valid = v_is_valid,
        has_submitted = true,
        status = v_status,
        rating_counts = v_rating_counts,
        items = v_evaluated_items,
        score_breakdown = jsonb_build_object('byCategory', v_breakdown, 'ratingCounts', v_rating_counts),
        invalid_reasons = v_invalid_reasons,
        submitted_at = now()
    where id = v_target.id
    returning * into v_target;
  else
    -- Insert new player WITH their first score in one atomic statement
    insert into public.players (
      name, roll_no, email, score, completion_time_sec, final_bill, budget,
      remaining_budget, total_packs, is_valid, has_submitted, status,
      rating_counts, items, score_breakdown, invalid_reasons, submitted_at
    )
    values (
      v_name, v_roll, v_email, v_total_points, v_time, v_final_bill, v_cfg.budget,
      v_cfg.budget - v_final_bill, v_total_packs, v_is_valid, true, v_status,
      v_rating_counts, v_evaluated_items,
      jsonb_build_object('byCategory', v_breakdown, 'ratingCounts', v_rating_counts),
      v_invalid_reasons, now()
    )
    returning * into v_target;
  end if;

  return jsonb_build_object(
    'ok', true,
    'saved_as_first_score', true,
    'already_submitted', false,
    'message', 'Your first score has been officially recorded! You can keep playing anytime for practice.',
    'saved_record', jsonb_build_object(
      'id', v_target.id,
      'name', v_target.name,
      'roll_no', v_target.roll_no,
      'email', v_target.email,
      'score', v_target.score,
      'completion_time_sec', v_target.completion_time_sec,
      'final_bill', v_target.final_bill,
      'remaining_budget', v_target.remaining_budget,
      'status', v_target.status,
      'is_valid', v_target.is_valid,
      'submitted_at', v_target.submitted_at
    )
  );
exception
  when unique_violation then
    return jsonb_build_object(
      'ok', false,
      'code', 'duplicate',
      'message', 'Duplicate email or roll number detected.'
    );
end;
$$;

-- 7) RPC: Public Top-5 Leaderboard (ZERO emails, roll numbers, or cart details)
create or replace function public.get_public_leaderboard()
returns table (
  rank bigint,
  name text,
  score integer,
  completion_time_sec integer
)
language sql
stable
security definer
set search_path = public
as $$
  select
    row_number() over (order by p.score desc, p.completion_time_sec asc, p.submitted_at asc) as rank,
    p.name,
    p.score,
    p.completion_time_sec
  from public.players p
  where p.has_submitted = true
    and p.is_valid = true
  order by p.score desc, p.completion_time_sec asc, p.submitted_at asc
  limit 5;
$$;

-- 8) Table & Function Grants (RLS still enforces admin-only access on tables!)
grant usage on schema public to anon, authenticated;

-- Public RPCs callable by participants (anon) & admins (authenticated)
grant execute on function public.register_player(text, text, text) to anon, authenticated;
grant execute on function public.login_player(text, text) to anon, authenticated;
grant execute on function public.submit_first_score(text, text, text, jsonb, integer) to anon, authenticated;
grant execute on function public.get_public_leaderboard() to anon, authenticated;
grant execute on function public.is_admin() to authenticated;

-- Authenticated table privileges (strictly gated by RLS policies above:
-- only emails present in public.admin_users can actually read/modify rows)
grant select, update, delete on table public.players to authenticated;
grant select on table public.admin_users to authenticated;
grant select, insert, update, delete on table public.game_config to authenticated;
grant select on table public.product_scoring to authenticated;

-- Explicitly ensure anon cannot read/write tables directly
revoke all on table public.players from anon;
revoke all on table public.admin_users from anon;
revoke all on table public.game_config from anon;
revoke all on table public.product_scoring from anon;
