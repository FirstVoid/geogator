// Вход, регистрация, профиль и обратная связь.
import { db } from '../supabase.js';
import { LOGIN_EMAIL_DOMAIN } from '../config.js';
import { t } from '../data/locales.js';
import { APP_VERSION, CLASS_LETTERS, DISABLED_CLASSES, ROLE_PANELS } from '../data/constants.js';
import { $, el, readJson, writeJson } from '../utils.js';
import { STORAGE } from '../storage-keys.js';

const LOGIN_RE = /^[a-z0-9_]{3,30}$/;
const NICK_FORBIDDEN = /[<>"'&\\`]/;

export const guestUser = () => ({ id: null, login: '', nickname: '', className: null, role: 'user', recentGames: [] });
export const emptyStats = () => ({ totalGames: 0, totalCorrect: 0, totalWrong: 0, totalTime: 0, bestScore: 0, regionStats: {} });

const toEmail = (login) => `${login}@${LOGIN_EMAIL_DOMAIN}`;

/** Понятный текст ошибки Supabase Auth. fallbackKey — текст для «обычной» ошибки 4xx. */
function authErrorText(error, fallbackKey) {
    const code = error.code || '';
    const msg = error.message || '';
    if (code === 'email_provider_disabled' || /email (logins|signups) are disabled/i.test(msg)) return t('authDisabled');
    if (code === 'signup_disabled' || /signups not allowed/i.test(msg)) return t('registerDisabled');
    if (code === 'email_not_confirmed' || /not confirmed/i.test(msg)) return t('emailNotConfirmed');
    if (code === 'user_already_exists' || /already|registered|exists/i.test(msg)) return t('loginTaken');
    if (code === 'over_request_rate_limit' || code === 'over_email_send_rate_limit' || error.status === 429) return t('tooManyAttempts');
    if (code === 'weak_password') return t('passwordTooShort');
    if (!error.status || error.status >= 500) return t('connectionError');
    return fallbackKey ? t(fallbackKey) : msg;
}

export const AuthMixin = {
    /**
     * Вход необязателен: меню открыто сразу, а сохранённая сессия проверяется в фоне.
     * Пока идёт проверка, кнопка профиля показывает загрузку.
     */
    async initAuth() {
        if (!db) {
            this.showNotification(t('connectionError'), 'error');
            return;
        }

        this.setProfileLoading(true);
        try {
            const { data: { session } } = await db.auth.getSession();
            if (session?.user) await this.loadAccount(session.user.id);
        } catch (e) {
            console.error('Проверка сессии:', e);
        } finally {
            this.setProfileLoading(false);
        }

        db.auth.onAuthStateChange((event, session) => {
            // Supabase не рекомендует вызывать свои методы прямо внутри колбэка.
            setTimeout(() => {
                if (event === 'SIGNED_OUT') this.resetToGuest();
                else if (event === 'SIGNED_IN' && session?.user && session.user.id !== this.user.id) {
                    this.loadAccount(session.user.id);
                }
            }, 0);
        });
    },

    /** Загружает профиль и статистику. Повторный вызов для того же игрока ждёт первый. */
    loadAccount(uid) {
        if (this._accountLoad?.uid === uid) return this._accountLoad.promise;
        const promise = (async () => {
            const [profileRes, statsRes] = await Promise.all([
                db.from('global_profiles').select('id, login, nickname, class_name, role, is_banned').eq('id', uid).maybeSingle(),
                db.from('geogator_stats').select('*').eq('user_id', uid).maybeSingle()
            ]);
            const profile = profileRes.data;
            if (profileRes.error || !profile) {
                console.warn('Профиль не найден:', profileRes.error);
                await db.auth.signOut();
                return false;
            }
            if (profile.is_banned) {
                alert(t('accountBanned'));
                await db.auth.signOut();
                return false;
            }

            this.user = {
                id: profile.id,
                login: profile.login,
                nickname: profile.nickname,
                className: profile.class_name,
                role: profile.role,
                recentGames: []
            };
            this.applyServerStats(statsRes.data);
            if (statsRes.data?.last_game_config) writeJson(STORAGE.lastConfig, statsRes.data.last_game_config);
            localStorage.setItem(STORAGE.login, profile.login);

            this.updateProfileUI();
            this.updateRoleMenu();
            return true;
        })().catch(e => {
            console.error('Загрузка аккаунта:', e);
            return false;
        }).finally(() => {
            if (this._accountLoad?.uid === uid) this._accountLoad = null;
        });
        this._accountLoad = { uid, promise };
        return promise;
    },

    /** Переносит строку geogator_stats из базы в состояние игры. */
    applyServerStats(row) {
        row = row || {};
        this.stats = {
            totalGames: row.total_games || 0,
            totalCorrect: row.total_correct || 0,
            totalWrong: row.total_wrong || 0,
            totalTime: row.total_time || 0,
            bestScore: row.best_score || 0,
            regionStats: row.region_stats || {}
        };
        this.gameStats = row.game_stats || {};
        this.user.recentGames = Array.isArray(row.recent_games) ? row.recent_games : [];
    },

    loadGuestStats() {
        this.stats = { ...emptyStats(), ...readJson(STORAGE.guestStats, {}) };
        if (typeof this.stats.regionStats !== 'object' || !this.stats.regionStats) this.stats.regionStats = {};
        this.gameStats = {};
    },

    resetToGuest() {
        if (!this.user.id) return;
        this.user = guestUser();
        this.loadGuestStats();
        this.updateProfileUI();
        this.updateRoleMenu();
        this.closeAllModals();
    },

    // ---------- Вход ----------

    async login(loginValue, password, errorEl) {
        const login = (loginValue || '').trim().toLowerCase();
        if (!login || !password) {
            this.showError(errorEl, t('fillAllFields'));
            return false;
        }
        if (!db) {
            this.showError(errorEl, t('connectionError'));
            return false;
        }
        try {
            const { data, error } = await db.auth.signInWithPassword({ email: toEmail(login), password });
            if (error) {
                this.showError(errorEl, authErrorText(error, 'loginFailed'));
                return false;
            }
            this.showError(errorEl, '', false);
            return await this.loadAccount(data.user.id);
        } catch (e) {
            console.error('Ошибка входа:', e);
            this.showError(errorEl, t('connectionError'));
            return false;
        }
    },

    /** Окно входа: подставляет последний логин и ставит курсор в нужное поле. */
    openLoginModal() {
        const loginInput = $('loginUsernameInput');
        if (!loginInput.value) loginInput.value = localStorage.getItem(STORAGE.login) || '';
        this.showError($('loginError'), '', false);
        this.openModal('loginModal');
        (loginInput.value ? $('loginPasswordInput') : loginInput).focus();
    },

    openRegisterModal() {
        this.showError($('registerError'), '', false);
        this.openModal('registerModal');
        $('regNicknameInput').focus();
    },

    async performLogin() {
        const btn = $('performLoginBtn');
        btn.disabled = true;
        const ok = await this.login($('loginUsernameInput').value, $('loginPasswordInput').value, $('loginError'));
        btn.disabled = false;
        if (ok) {
            $('loginPasswordInput').value = '';
            this.closeModal('loginModal');
            this.showNotification(t('loginSuccess'), 'success');
        }
    },

    // ---------- Регистрация ----------

    initRegistrationClassSelect() {
        const number = $('regClassNumber');
        const letter = $('regClassLetter');
        number.replaceChildren(
            el('option', { value: '', disabled: true, selected: true }, t('class')),
            ...Array.from({ length: 11 }, (_, i) => el('option', { value: i + 1 }, i + 1))
        );
        const fillLetters = () => {
            letter.replaceChildren(
                el('option', { value: '', disabled: true, selected: true }, 'Буква'),
                ...CLASS_LETTERS.map(l => {
                    const blocked = DISABLED_CLASSES.includes(`${number.value}-${l}`);
                    return el('option', { value: l, disabled: blocked }, blocked ? `${l} (недоступна)` : l);
                })
            );
        };
        number.addEventListener('change', fillLetters);
        fillLetters();
    },

    async performRegister() {
        const errorEl = $('registerError');
        const nick = $('regNicknameInput').value.trim();
        const login = $('regLoginInput').value.trim().toLowerCase();
        const pass = $('regPasswordInput').value;
        const confirm = $('regPasswordConfirmInput').value;
        const classNum = $('regClassNumber').value;
        const classLetter = $('regClassLetter').value;

        if (!nick || !login || !pass || !confirm) return this.showError(errorEl, t('fillAllFields'));
        if (!LOGIN_RE.test(login)) return this.showError(errorEl, t('loginFormatError'));
        // Префикс qa_test_ зарезервирован для автопроверок (tools/supabase-check.mjs).
        if (login.startsWith('qa_test_')) return this.showError(errorEl, t('loginTaken'));
        if (nick.length < 2 || nick.length > 30 || NICK_FORBIDDEN.test(nick)) return this.showError(errorEl, t('nicknameFormatError'));
        if (pass.length < 6) return this.showError(errorEl, t('passwordTooShort'));
        if (pass !== confirm) return this.showError(errorEl, t('passwordMismatch'));
        if (!classNum || !classLetter) return this.showError(errorEl, t('classRequired'));
        if (!db) return this.showError(errorEl, t('connectionError'));

        const btn = $('performRegisterBtn');
        btn.disabled = true;
        try {
            // Роль не передаётся: на сервере новый игрок всегда получает роль 'user'.
            const { data, error } = await db.auth.signUp({
                email: toEmail(login),
                password: pass,
                options: { data: { nickname: nick, class_name: `${classNum}-${classLetter}` } }
            });
            if (error) return this.showError(errorEl, authErrorText(error, null));
            this.showError(errorEl, '', false);
            ['regNicknameInput', 'regLoginInput', 'regPasswordInput', 'regPasswordConfirmInput'].forEach(id => { $(id).value = ''; });

            if (data.session && await this.loadAccount(data.user.id)) {
                this.closeModal('registerModal');
                this.showNotification(t('registerSuccess'), 'success');
            } else {
                // Сессии нет — значит, в Supabase включено подтверждение почты.
                $('loginUsernameInput').value = login;
                this.openLoginModal();
                this.showError($('loginError'), t('emailNotConfirmed'));
            }
        } catch (e) {
            console.error('Ошибка регистрации:', e);
            this.showError(errorEl, t('connectionError'));
        } finally {
            btn.disabled = false;
        }
    },

    async performLogout() {
        if (!confirm(t('logoutConfirm'))) return;
        await db?.auth.signOut();
        this.resetToGuest();
        this.showNotification(t('loggedOut'), 'info');
    },

    // ---------- Профиль ----------

    handleProfileClick() {
        if (this.user.id) this.openModal('profileModal');
        else this.openLoginModal();
    },

    setProfileLoading(loading) {
        const btn = $('profileBtn');
        btn.disabled = loading;
        btn.classList.toggle('is-loading', loading);
        if (loading) $('profileName').textContent = '…';
        else this.updateProfileUI();
    },

    updateProfileUI() {
        const loggedIn = !!this.user.id;
        const nick = loggedIn ? (this.user.nickname || this.user.login) : t('guest');
        // Гостю кнопка профиля предлагает войти.
        $('profileName').textContent = loggedIn ? nick : t('loginAction');
        $('profileBtn').classList.toggle('is-guest', !loggedIn);
        $('profileBtn').title = loggedIn ? t('profile') : t('loginOrRegister');
        $('profileNickname').textContent = nick;
        $('profileLogin').textContent = loggedIn ? `@${this.user.login}` : '';
        const badge = $('profileClass');
        badge.textContent = this.user.className || '';
        badge.classList.toggle('hidden', !loggedIn || !this.user.className);
    },

    /** Правое меню: каждая роль видит только свои панели. */
    updateRoleMenu() {
        const panels = this.user.id ? (ROLE_PANELS[this.user.role] || []) : [];
        const labels = { admin: 'Админ', teacher: 'Учитель', tester: 'Тестер' };
        $('rightMenuDropdown').replaceChildren(...panels.map(p =>
            el('button', { type: 'button', dataset: { panel: p } }, labels[p])
        ));
        $('rightMenuBtn').classList.toggle('hidden', panels.length === 0);
        $('rightMenuDropdown').classList.add('hidden');
    },

    // ---------- Обратная связь ----------

    openFeedbackModal() {
        if (!this.user.id) {
            this.showNotification(t('feedbackLoginReq'), 'info');
            this.openModal('loginModal');
            return;
        }
        $('feedbackMessageInput').value = '';
        this.showError($('feedbackError'), '', false);
        this.openModal('feedbackModal');
    },

    async sendFeedback() {
        const text = $('feedbackMessageInput').value.trim();
        const errorEl = $('feedbackError');
        if (text.length < 5) return this.showError(errorEl, t('messageTooShort'));

        const btn = $('sendFeedbackBtn');
        btn.disabled = true;
        const { error } = await db.from('geogator_feedbacks').insert({ message: text.slice(0, 2000), app_version: APP_VERSION });
        btn.disabled = false;
        if (error) {
            this.showError(errorEl, t('sendErrorPrefix') + error.message);
        } else {
            this.showNotification(t('messageSent'), 'success');
            this.closeModal('feedbackModal');
        }
    }
};
