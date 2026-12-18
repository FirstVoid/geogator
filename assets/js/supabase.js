import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

/**
 * Клиент Supabase. Если библиотека не загрузилась (нет интернета, CDN недоступен),
 * здесь будет null и игра продолжит работать в гостевом режиме.
 */
export const db = (() => {
    try {
        return window.supabase?.createClient(SUPABASE_URL, SUPABASE_KEY) ?? null;
    } catch (e) {
        console.error('Supabase init error:', e);
        return null;
    }
})();
