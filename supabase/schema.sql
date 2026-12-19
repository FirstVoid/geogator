-- =====================================================================
--  Юный Навигатор (GeoGator) v1.0.0 — схема базы данных Supabase
-- =====================================================================
--  Как применить:
--    1. Supabase → SQL Editor → New query → вставить ВЕСЬ файл → Run.
--    2. Authentication → Sign In / Providers → Email:
--         способ Email включён, а "Confirm email" выключен (вход идёт по логину,
--         почта вида login@hub.main не настоящая, письмо подтверждения не дойдёт).
--    3. Зарегистрироваться на сайте, затем назначить себя админом:
--         update public.global_profiles set role = 'admin' where login = 'ваш_логин';
--
--  Принципы безопасности:
--    * Роль, бан и скрытие из таблицы лидеров меняет ТОЛЬКО админ (через RPC).
--    * Статистику нельзя записать напрямую: только через start_game/finish_game,
--      которые проверяют правдоподобие результата на сервере.
--    * Профиль создаётся триггером; роль из метаданных регистрации игнорируется.
--    * Тестовые аккаунты (логин начинается с qa_test_) сразу скрыты из таблиц
--      лидеров и удаляют себя сами через delete_test_account(). Реальные
--      аккаунты эта функция не трогает.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Таблицы
-- ---------------------------------------------------------------------

create table if not exists public.global_profiles (
    id          uuid primary key references auth.users (id) on delete cascade,
    login       text not null,
    nickname    text not null,
    class_name  text,
    role        text not null default 'user'
                check (role in ('user', 'tester', 'teacher', 'admin')),
    is_banned   boolean not null default false,
    created_at  timestamptz not null default now(),

    constraint login_format    check (login ~ '^[a-z0-9_]{3,30}$'),
    constraint nickname_format check (
        char_length(nickname) between 2 and 30
        and nickname = btrim(nickname)
        and nickname !~ '[<>"''&\\`]'
    ),
    constraint class_format    check (class_name is null or class_name ~ '^([1-9]|1[01])-[АБВГДИ]$')
);

create unique index if not exists global_profiles_login_key on public.global_profiles (login);

create table if not exists public.geogator_stats (
    user_id                     uuid primary key references public.global_profiles (id) on delete cascade,
    total_games                 integer not null default 0,
    total_correct               integer not null default 0,
    total_wrong                 integer not null default 0,
    total_time                  integer not null default 0,
    best_score                  integer not null default 0,
    game_stats                  jsonb   not null default '{}'::jsonb,
    recent_games                jsonb   not null default '[]'::jsonb,
    region_stats                jsonb   not null default '{}'::jsonb,
    last_game_config            jsonb,
    is_hidden_from_leaderboard  boolean not null default false,
    updated_at                  timestamptz not null default now(),

    constraint last_game_config_size check (last_game_config is null or pg_column_size(last_game_config) < 2000)
);

-- Каждая партия регистрируется на сервере: время старта нужно для проверки результата.
create table if not exists public.geogator_games (
    id               uuid primary key default gen_random_uuid(),
    user_id          uuid not null references public.global_profiles (id) on delete cascade,
    mode             text not null,
    difficulty       text not null,
    total_questions  integer not null,
    started_at       timestamptz not null default now(),
    finished_at      timestamptz,
    correct          integer,
    wrong            integer,
    duration         integer
);

create index if not exists geogator_games_user_started_idx on public.geogator_games (user_id, started_at desc);

create table if not exists public.geogator_feedbacks (
    id           bigint generated always as identity primary key,
    user_id      uuid not null default auth.uid() references public.global_profiles (id) on delete cascade,
    message      text not null check (char_length(message) between 5 and 2000),
    app_version  text check (char_length(app_version) <= 20),
    created_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 2. Вспомогательные функции
-- ---------------------------------------------------------------------

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1 from public.global_profiles
        where id = auth.uid() and role = 'admin' and not is_banned
    );
$$;

-- Логины тестовых аккаунтов: префикс qa_test_ (подчёркивания экранированы для LIKE).
create or replace function public.is_test_login(p_login text)
returns boolean
language sql
immutable
as $$
    select coalesce(p_login like 'qa\_test\_%', false);
$$;

-- Создание профиля и строки статистики при регистрации.
-- Логин берётся из e-mail (login@hub.main), роль всегда 'user'.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    v_login text := split_part(lower(new.email), '@', 1);
    v_nick  text := btrim(coalesce(new.raw_user_meta_data ->> 'nickname', ''));
    v_class text := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'class_name', '')), '');
begin
    if v_nick = '' then
        v_nick := v_login;
    end if;

    -- Тестовый аккаунт (tools/supabase-check.mjs): без класса и скрыт из таблиц лидеров,
    -- чтобы реальные игроки и учителя его не видели.
    if public.is_test_login(v_login) then
        v_class := null;
    end if;

    insert into public.global_profiles (id, login, nickname, class_name)
    values (new.id, v_login, v_nick, v_class);

    insert into public.geogator_stats (user_id, is_hidden_from_leaderboard)
    values (new.id, public.is_test_login(v_login));
    return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
    after insert on auth.users
    for each row execute function public.handle_new_user();

-- Ограничение отзывов: не забаненным, не чаще 5 в час.
create or replace function public.feedback_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    if exists (select 1 from public.global_profiles where id = new.user_id and is_banned) then
        raise exception 'Аккаунт заблокирован';
    end if;
    if (select count(*) from public.geogator_feedbacks
        where user_id = new.user_id and created_at > now() - interval '1 hour') >= 5 then
        raise exception 'Слишком много сообщений. Попробуйте позже.';
    end if;
    new.created_at := now();
    return new;
end;
$$;

drop trigger if exists feedback_guard on public.geogator_feedbacks;
create trigger feedback_guard
    before insert on public.geogator_feedbacks
    for each row execute function public.feedback_guard();

-- ---------------------------------------------------------------------
-- 3. Игровые RPC
-- ---------------------------------------------------------------------

-- Начало партии. Возвращает id игры, который нужно передать в finish_game.
create or replace function public.start_game(p_mode text, p_difficulty text, p_total integer)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
    v_uid uuid := auth.uid();
    v_id  uuid;
    v_max integer;
begin
    if v_uid is null then
        raise exception 'Требуется вход';
    end if;
    if exists (select 1 from global_profiles where id = v_uid and is_banned) then
        raise exception 'Аккаунт заблокирован';
    end if;
    if p_mode not in ('GuessCapital', 'FoundOnMap', 'GuessCountry', 'MostMost') then
        raise exception 'Неизвестный режим';
    end if;
    if p_difficulty not in ('easy', 'normal', 'hard', 'extreme') then
        raise exception 'Неизвестная сложность';
    end if;

    v_max := case when p_mode = 'MostMost' then 30 else 195 end;
    if p_total is null or p_total < 1 or p_total > v_max then
        raise exception 'Некорректное число вопросов';
    end if;

    if (select count(*) from geogator_games
        where user_id = v_uid and started_at > now() - interval '1 minute') >= 10 then
        raise exception 'Слишком много игр подряд. Подождите минуту.';
    end if;

    -- Незавершённые партии старше суток больше не нужны.
    delete from geogator_games
    where user_id = v_uid and finished_at is null and started_at < now() - interval '1 day';

    insert into geogator_games (user_id, mode, difficulty, total_questions)
    values (v_uid, p_mode, p_difficulty, p_total)
    returning id into v_id;

    return v_id;
end;
$$;

-- Завершение партии: сервер проверяет результат и сам обновляет статистику.
-- p_region_stats — статистика ТОЛЬКО этой партии: {"europe": {"correct": 3, "total": 5}, ...}
create or replace function public.finish_game(
    p_game_id       uuid,
    p_correct       integer,
    p_wrong         integer,
    p_region_stats  jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_uid       uuid := auth.uid();
    g           geogator_games%rowtype;
    s           geogator_stats%rowtype;
    v_answered  integer;
    v_elapsed   integer;
    v_duration  integer;
    v_diff      text;
    v_leaf      jsonb;
    v_stats     jsonb;
    v_regions   jsonb;
    v_key       text;
    v_val       jsonb;
    v_rc        integer;
    v_rt        integer;
    v_sum_total   integer := 0;
    v_sum_correct integer := 0;
    v_allowed   text[] := array['europe', 'asia', 'africa', 'north_america', 'south_america', 'oceania'];
begin
    if v_uid is null then
        raise exception 'Требуется вход';
    end if;
    if exists (select 1 from global_profiles where id = v_uid and is_banned) then
        raise exception 'Аккаунт заблокирован';
    end if;

    select * into g from geogator_games where id = p_game_id and user_id = v_uid for update;
    if not found then
        raise exception 'Игра не найдена';
    end if;
    if g.finished_at is not null then
        raise exception 'Игра уже завершена';
    end if;

    if p_correct is null or p_wrong is null or p_correct < 0 or p_wrong < 0
       or p_correct + p_wrong > g.total_questions then
        raise exception 'Некорректный результат';
    end if;

    v_answered := p_correct + p_wrong;
    v_elapsed  := floor(extract(epoch from now() - g.started_at))::integer;

    -- Каждый ответ занимает минимум ~1.5 с (анимация ответа), берём запас: 1 с.
    if v_elapsed < v_answered then
        raise exception 'Результат отклонён: слишком быстро';
    end if;

    -- Время в статистике: не больше 5 минут на вопрос + 2 минуты паузы.
    v_duration := least(v_elapsed, v_answered * 300 + 120);

    select * into s from geogator_stats where user_id = v_uid for update;
    if not found then
        insert into geogator_stats (user_id) values (v_uid) returning * into s;
    end if;

    -- Статистика по регионам
    v_regions := coalesce(s.region_stats, '{}'::jsonb);
    if p_region_stats is not null and jsonb_typeof(p_region_stats) = 'object' then
        for v_key, v_val in select * from jsonb_each(p_region_stats) loop
            if not (v_key = any (v_allowed)) or jsonb_typeof(v_val) <> 'object' then
                continue;
            end if;
            v_rc := coalesce((v_val ->> 'correct')::integer, 0);
            v_rt := coalesce((v_val ->> 'total')::integer, 0);
            if v_rc < 0 or v_rt < 0 or v_rc > v_rt then
                raise exception 'Некорректная статистика по регионам';
            end if;
            v_sum_total   := v_sum_total + v_rt;
            v_sum_correct := v_sum_correct + v_rc;
            v_regions := jsonb_set(
                v_regions,
                array[v_key],
                jsonb_build_object(
                    'correct', coalesce((v_regions -> v_key ->> 'correct')::integer, 0) + v_rc,
                    'total',   coalesce((v_regions -> v_key ->> 'total')::integer, 0) + v_rt
                )
            );
        end loop;
        if v_sum_total > v_answered or v_sum_correct > p_correct then
            raise exception 'Некорректная статистика по регионам';
        end if;
    end if;

    -- Статистика по режиму и сложности: game_stats -> Режим -> Сложность
    v_diff  := case when g.mode = 'MostMost' then 'normal' else g.difficulty end;
    v_stats := coalesce(s.game_stats, '{}'::jsonb);
    v_leaf  := coalesce(
        v_stats -> g.mode -> v_diff,
        '{"correct":0,"wrong":0,"time":0,"best_score":0,"total_games":0}'::jsonb
    );
    v_leaf := jsonb_build_object(
        'correct',     coalesce((v_leaf ->> 'correct')::integer, 0) + p_correct,
        'wrong',       coalesce((v_leaf ->> 'wrong')::integer, 0) + p_wrong,
        'time',        coalesce((v_leaf ->> 'time')::integer, 0) + v_duration,
        'best_score',  greatest(coalesce((v_leaf ->> 'best_score')::integer, 0), p_correct),
        'total_games', coalesce((v_leaf ->> 'total_games')::integer, 0) + 1
    );
    v_stats := jsonb_set(
        v_stats,
        array[g.mode],
        coalesce(v_stats -> g.mode, '{}'::jsonb) || jsonb_build_object(v_diff, v_leaf)
    );

    update geogator_stats set
        total_games   = total_games + 1,
        total_correct = total_correct + p_correct,
        total_wrong   = total_wrong + p_wrong,
        total_time    = total_time + v_duration,
        best_score    = greatest(best_score, p_correct),
        game_stats    = v_stats,
        region_stats  = v_regions,
        recent_games  = (
            select coalesce(jsonb_agg(x.e order by x.i), '[]'::jsonb)
            from (
                select e, i
                from jsonb_array_elements(
                    jsonb_build_array(jsonb_build_object(
                        'mode', g.mode, 'difficulty', v_diff,
                        'correct', p_correct, 'wrong', p_wrong,
                        'time', v_duration, 'date', now()
                    )) || coalesce(s.recent_games, '[]'::jsonb)
                ) with ordinality as t (e, i)
                order by i
                limit 50
            ) x
        ),
        updated_at    = now()
    where user_id = v_uid
    returning * into s;

    update geogator_games
    set finished_at = now(), correct = p_correct, wrong = p_wrong, duration = v_duration
    where id = g.id;

    return to_jsonb(s);
end;
$$;

-- ---------------------------------------------------------------------
-- 4. RPC администратора
-- ---------------------------------------------------------------------

create or replace function public.admin_set_banned(p_user uuid, p_value boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
    if not public.is_admin() then raise exception 'Нет прав'; end if;
    if p_user = auth.uid() then raise exception 'Нельзя заблокировать самого себя'; end if;
    update global_profiles set is_banned = p_value where id = p_user;
end;
$$;

create or replace function public.admin_set_hidden(p_user uuid, p_value boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
    if not public.is_admin() then raise exception 'Нет прав'; end if;
    update geogator_stats set is_hidden_from_leaderboard = p_value where user_id = p_user;
end;
$$;

create or replace function public.admin_set_role(p_user uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
    if not public.is_admin() then raise exception 'Нет прав'; end if;
    if p_user = auth.uid() then raise exception 'Нельзя менять собственную роль'; end if;
    if p_role not in ('user', 'tester', 'teacher', 'admin') then raise exception 'Неизвестная роль'; end if;
    update global_profiles set role = p_role where id = p_user;
end;
$$;

-- ---------------------------------------------------------------------
-- 4a. Удаление тестового аккаунта (для автопроверок)
-- ---------------------------------------------------------------------

-- Тестовый аккаунт удаляет сам себя вместе со всеми данными: профиль, статистика,
-- партии и отзывы удаляются каскадом. Для любого другого аккаунта — ошибка,
-- поэтому данные реальных игроков через эту функцию удалить нельзя.
create or replace function public.delete_test_account()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    v_uid   uuid := auth.uid();
    v_login text;
begin
    if v_uid is null then
        raise exception 'Требуется вход';
    end if;
    select login into v_login from global_profiles where id = v_uid;
    if not public.is_test_login(v_login) then
        raise exception 'Удалять можно только тестовые аккаунты (qa_test_)';
    end if;
    delete from auth.users where id = v_uid;
end;
$$;

-- ---------------------------------------------------------------------
-- 5. Row Level Security и права
-- ---------------------------------------------------------------------

alter table public.global_profiles    enable row level security;
alter table public.geogator_stats     enable row level security;
alter table public.geogator_games     enable row level security;
alter table public.geogator_feedbacks enable row level security;

-- Гости (anon) к таблицам доступа не имеют.
revoke all on public.global_profiles, public.geogator_stats,
              public.geogator_games, public.geogator_feedbacks from anon;

-- Явные права для вошедших (на случай, если в проекте выключены права по умолчанию).
grant usage on schema public to authenticated;
grant select on public.global_profiles, public.geogator_stats,
                public.geogator_games, public.geogator_feedbacks to authenticated;
grant insert on public.geogator_feedbacks to authenticated;

-- Пользователи только читают профили; изменения — через триггер и RPC админа.
revoke insert, update, delete on public.global_profiles from authenticated;
-- Статистику меняют только RPC; напрямую можно обновить лишь last_game_config.
revoke insert, update, delete on public.geogator_stats from authenticated;
grant update (last_game_config) on public.geogator_stats to authenticated;
revoke insert, update, delete on public.geogator_games from authenticated;
revoke update, delete on public.geogator_feedbacks from authenticated;

drop policy if exists "profiles_select" on public.global_profiles;
create policy "profiles_select" on public.global_profiles
    for select to authenticated using (true);

drop policy if exists "stats_select" on public.geogator_stats;
create policy "stats_select" on public.geogator_stats
    for select to authenticated
    using (not is_hidden_from_leaderboard or user_id = auth.uid() or public.is_admin());

drop policy if exists "stats_update_own" on public.geogator_stats;
create policy "stats_update_own" on public.geogator_stats
    for update to authenticated
    using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "games_select_own" on public.geogator_games;
create policy "games_select_own" on public.geogator_games
    for select to authenticated using (user_id = auth.uid());

drop policy if exists "feedback_insert_own" on public.geogator_feedbacks;
create policy "feedback_insert_own" on public.geogator_feedbacks
    for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "feedback_select_admin" on public.geogator_feedbacks;
create policy "feedback_select_admin" on public.geogator_feedbacks
    for select to authenticated using (public.is_admin());

-- Функции: вызывать могут только вошедшие пользователи.
revoke execute on function public.is_admin()                                from public, anon;
revoke execute on function public.handle_new_user()                         from public, anon, authenticated;
revoke execute on function public.feedback_guard()                          from public, anon, authenticated;
revoke execute on function public.start_game(text, text, integer)           from public, anon;
revoke execute on function public.finish_game(uuid, integer, integer, jsonb) from public, anon;
revoke execute on function public.admin_set_banned(uuid, boolean)           from public, anon;
revoke execute on function public.admin_set_hidden(uuid, boolean)           from public, anon;
revoke execute on function public.admin_set_role(uuid, text)                from public, anon;
revoke execute on function public.delete_test_account()                     from public, anon;

grant execute on function public.is_admin()                                 to authenticated;
grant execute on function public.start_game(text, text, integer)            to authenticated;
grant execute on function public.finish_game(uuid, integer, integer, jsonb) to authenticated;
grant execute on function public.admin_set_banned(uuid, boolean)            to authenticated;
grant execute on function public.admin_set_hidden(uuid, boolean)            to authenticated;
grant execute on function public.admin_set_role(uuid, text)                 to authenticated;
grant execute on function public.delete_test_account()                      to authenticated;
