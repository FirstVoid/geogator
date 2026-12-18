// Подключение к Supabase.
// Publishable-ключ публичный по замыслу Supabase: безопасность обеспечивают
// политики RLS и RPC-функции из supabase/schema.sql.
export const SUPABASE_URL = 'https://lufuihfwjohfzzsqspwz.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_xEjj6bHURXD1raasLFtqqQ_mNfJ6WrT';

// Вход по логину: Supabase требует e-mail, поэтому логин превращается в login@hub.main.
export const LOGIN_EMAIL_DOMAIN = 'hub.main';
