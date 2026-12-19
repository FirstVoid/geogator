// Проверка рабочего Supabase на временном тестовом аккаунте, который удаляется в конце.
// Запуск из папки website:  node tools/supabase-check.mjs
//
// Что делает:
//   1. Убеждается, что в базе есть delete_test_account() — иначе ничего не создаёт.
//   2. Регистрирует аккаунт qa_test_<случайное>, играет одну партию через start_game/finish_game,
//      читает свою статистику и проверяет, что аккаунт скрыт из таблицы лидеров.
//   3. В любом случае (даже при ошибке) удаляет аккаунт через delete_test_account()
//      и проверяет, что войти в него больше нельзя — то есть после проверки ничего не осталось.
// Данные реальных игроков скрипт не читает и не меняет: все запросы идут от имени тестового аккаунта.
import { SUPABASE_URL, SUPABASE_KEY, LOGIN_EMAIL_DOMAIN } from '../assets/js/config.js';

const TEST_PREFIX = 'qa_test_';
const login = TEST_PREFIX + Math.random().toString(36).slice(2, 10);
const email = `${login}@${LOGIN_EMAIL_DOMAIN}`;
const password = crypto.randomUUID();
let token = null;
let failed = 0;

const ok = (msg) => console.log(`  ✓ ${msg}`);
const fail = (msg) => { failed++; console.log(`  ✗ ${msg}`); };

async function call(path, { method = 'POST', body, auth = token } = {}) {
    const res = await fetch(`${SUPABASE_URL}${path}`, {
        method,
        headers: {
            apikey: SUPABASE_KEY,
            'Content-Type': 'application/json',
            ...(auth ? { Authorization: `Bearer ${auth}` } : {})
        },
        body: body === undefined ? undefined : JSON.stringify(body)
    });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    return { status: res.status, data };
}

const rpc = (name, args = {}) => call(`/rest/v1/rpc/${name}`, { body: args });

async function main() {
    console.log(`Supabase: ${SUPABASE_URL}`);

    // 1. Без функции удаления тестовый аккаунт останется в базе — тогда не начинаем.
    const probe = await call('/rest/v1/rpc/delete_test_account', { body: {}, auth: null });
    if (probe.status === 404 || probe.data?.code === 'PGRST202') {
        console.log('В базе нет delete_test_account(): выполните supabase/schema.sql в SQL Editor. Проверка не запускалась, ничего не создано.');
        process.exitCode = 2;
        return;
    }
    ok('функция delete_test_account() есть в базе');

    const settings = await call('/auth/v1/settings', { method: 'GET', auth: null });
    if (settings.data?.external?.email !== true) fail('Authentication → Email выключен');
    else ok('вход по Email включён');
    if (settings.data?.mailer_autoconfirm !== true) fail('включено «Confirm email» — регистрация не даст войти');
    else ok('«Confirm email» выключен');
    if (failed) return;

    // 2. Тестовый аккаунт
    const signup = await call('/auth/v1/signup', {
        body: { email, password, data: { nickname: 'Проверка', class_name: '5-А' } }, auth: null
    });
    token = signup.data?.access_token;
    if (!token) { fail(`регистрация: ${signup.status} ${JSON.stringify(signup.data)}`); return; }
    ok(`регистрация ${login}`);

    try {
        const start = await rpc('start_game', { p_mode: 'GuessCapital', p_difficulty: 'easy', p_total: 5 });
        if (start.status !== 200) { fail(`start_game: ${JSON.stringify(start.data)}`); return; }
        ok('start_game');

        // Сервер проверяет правдоподобие длительности партии — ждём пару секунд.
        await new Promise(r => setTimeout(r, 6000));
        const finish = await rpc('finish_game', {
            p_game_id: start.data, p_correct: 4, p_wrong: 1,
            p_region_stats: { europe: { correct: 4, total: 5 } }
        });
        if (finish.status !== 200) fail(`finish_game: ${JSON.stringify(finish.data)}`);
        else ok('finish_game записал статистику');

        const stats = await call('/rest/v1/geogator_stats?select=total_games,is_hidden_from_leaderboard', { method: 'GET' });
        const row = stats.data?.[0];
        if (row?.total_games === 1) ok('статистика читается');
        else fail(`статистика: ${JSON.stringify(stats.data)}`);
        if (row?.is_hidden_from_leaderboard === true) ok('тестовый аккаунт скрыт из таблицы лидеров');
        else fail('тестовый аккаунт виден в таблице лидеров');

        const profile = await call('/rest/v1/global_profiles?select=class_name&login=eq.' + login, { method: 'GET' });
        if (profile.data?.[0]?.class_name === null) ok('у тестового аккаунта нет класса');
        else fail(`класс тестового аккаунта: ${JSON.stringify(profile.data)}`);
    } finally {
        await cleanup();
    }
}

// 3. Уборка: удаляем аккаунт и проверяем, что его больше нет.
async function cleanup() {
    if (!token) return;
    const del = await rpc('delete_test_account');
    token = null;   // повторная уборка не нужна
    if (del.status >= 300) fail(`удаление тестового аккаунта: ${JSON.stringify(del.data)}`);
    const relogin = await call('/auth/v1/token?grant_type=password', { body: { email, password }, auth: null });
    if (relogin.data?.access_token) {
        fail(`тестовый аккаунт ${login} остался в базе! Удалите его: Authentication → Users`);
    } else {
        ok(`уборка: ${login} удалён, в базе ничего не осталось`);
    }
}

main()
    .catch(async (e) => { fail(e.message); await cleanup(); })
    .finally(() => {
        if (process.exitCode === 2) return;   // проверка не запускалась
        console.log(failed ? `\nОшибок: ${failed}` : '\nВсё в порядке');
        if (failed && !process.exitCode) process.exitCode = 1;
    });
