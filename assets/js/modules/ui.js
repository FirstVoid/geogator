// Экраны, модальные окна, уведомления, экран настроек партии, статистика.
import { t } from '../data/locales.js';
import { APP_VERSION, DIFFICULTIES, DIFFICULTY_CONFIG } from '../data/constants.js';
import { $, el, formatTime } from '../utils.js';

const MODALS = ['loginModal', 'registerModal', 'profileModal', 'statisticsModal', 'feedbackModal',
    'leaderboardModal', 'historyModal', 'roleModal', 'aboutModal'];

export const UiMixin = {
    // ---------- Экраны и окна ----------

    showScreen(name) {
        document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === name));
        if (name === 'gameScreen') requestAnimationFrame(() => this.map?.invalidateSize());
    },

    openModal(id) {
        this.closeAllModals();
        $(id)?.classList.remove('hidden');
    },

    closeModal(id) {
        $(id)?.classList.add('hidden');
    },

    closeAllModals() {
        MODALS.forEach(id => this.closeModal(id));
    },

    showSplash() {
        $('splashScreen').classList.remove('hidden');
    },

    hideSplash() {
        $('splashScreen').classList.add('hidden');
    },

    setSplashLoading(loading) {
        $('splashLoginForm').classList.toggle('hidden', loading);
        $('splashLoading').classList.toggle('hidden', !loading);
    },

    showNotification(msg, type = 'info') {
        const n = $('notification');
        const icons = { success: 'fa-check-circle', error: 'fa-times-circle', warning: 'fa-exclamation-triangle', info: 'fa-info-circle' };
        const colors = { success: '#4ade80', error: '#ef4444', warning: '#f59e0b', info: '#4cc9f0' };
        $('notificationIcon').className = `fas ${icons[type] || icons.info}`;
        n.style.borderLeftColor = colors[type] || colors.info;
        $('notificationText').textContent = msg;
        n.classList.add('show');
        clearTimeout(this._notificationTimer);
        this._notificationTimer = setTimeout(() => n.classList.remove('show'), 3000);
    },

    /** Показывает текст ошибки в блоке формы. Возвращает false для удобного `return this.showError(...)`. */
    showError(element, msg, show = true) {
        if (!element) return false;
        element.textContent = msg;
        element.classList.toggle('hidden', !show);
        return false;
    },

    togglePasswordVisibility(iconEl, inputId) {
        const input = $(inputId);
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        iconEl.classList.toggle('fa-eye', !show);
        iconEl.classList.toggle('fa-eye-slash', show);
    },

    applyTexts() {
        document.querySelectorAll('[data-i18n]').forEach(node => { node.textContent = t(node.dataset.i18n); });
        document.querySelectorAll('[data-i18n-placeholder]').forEach(node => { node.placeholder = t(node.dataset.i18nPlaceholder); });
        $('aboutVersionDisplay').textContent = `v${APP_VERSION}`;
    },

    // ---------- Экран новой игры ----------

    openSetupScreen() {
        this.resetSetupUI();
        this.showScreen('gameSetupScreen');
    },

    resetSetupUI() {
        document.querySelectorAll('input[name="continent"]').forEach(cb => { cb.checked = true; });
        document.querySelector('input[name="gameMode"][value="capitalByCountry"]').checked = true;
        document.querySelector('input[name="questionCount"][value="10"]').checked = true;
        this.setDifficulty('normal');
    },

    setDifficulty(diff) {
        this.difficulty = diff;
        const cfg = DIFFICULTY_CONFIG[diff];
        const label = $('difficultyLabel');
        label.textContent = t(cfg.label);
        label.style.color = cfg.color;

        $('timerContainer').replaceChildren(...cfg.timers.map((value, i) =>
            el('label', { class: 'timer-option' },
                el('input', { type: 'radio', name: 'timer', value, checked: i === 0 }),
                el('span', {}, value === 'unlimited' ? '∞' : `${value}с`)
            )
        ));
    },

    shiftDifficulty(step) {
        const i = DIFFICULTIES.indexOf(this.difficulty);
        this.setDifficulty(DIFFICULTIES[(i + step + DIFFICULTIES.length) % DIFFICULTIES.length]);
    },

    // ---------- Статистика ----------

    openStatisticsModal() {
        const s = this.stats;
        $('statFullGames').textContent = s.totalGames;
        $('statFullCorrect').textContent = s.totalCorrect;
        $('statFullWrong').textContent = s.totalWrong;
        $('statBestScore').textContent = s.bestScore;
        $('statFullTime').textContent = formatTime(s.totalTime);
        $('statsGuestNote').classList.toggle('hidden', !!this.user.id);

        const regions = Object.entries(s.regionStats || {}).filter(([, d]) => d && d.total > 0);
        const tbody = document.querySelector('#regionStatsTable tbody');
        tbody.replaceChildren(...(regions.length
            ? regions.map(([region, d]) => el('tr', {},
                el('td', {}, t(region)),
                el('td', {}, `${Math.round((d.correct / d.total) * 100)}% (${d.correct}/${d.total})`)))
            : [el('tr', {}, el('td', { colspan: 2, class: 'empty-cell' }, t('noData')))]));

        this.openModal('statisticsModal');
    },

    toggleFullscreen() {
        const req = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
        req?.catch?.(err => console.warn('Fullscreen:', err.message));
    },

    // ---------- Обработчики событий ----------

    bindUi() {
        const on = (id, handler, event = 'click') => $(id)?.addEventListener(event, handler);
        const onEnter = (ids, handler) => ids.forEach(id => on(id, e => { if (e.key === 'Enter') handler(); }, 'keydown'));

        // Splash
        on('splashLoginBtn', () => this.performSplashLogin());
        onEnter(['splashLoginInput', 'splashPasswordInput'], () => this.performSplashLogin());
        on('toggleSplashPassword', e => this.togglePasswordVisibility(e.currentTarget, 'splashPasswordInput'));
        on('splashRegisterLink', e => { e.preventDefault(); this.hideSplash(); this.openModal('registerModal'); });
        on('splashGuestLink', e => { e.preventDefault(); this.hideSplash(); });

        // Главное меню
        on('profileBtn', () => this.handleProfileClick());
        on('startGameBtn', () => this.openSetupScreen());
        on('quickStartBtn', () => this.quickStartGame());
        on('openStatisticsBtn', () => this.openStatisticsModal());
        on('openAboutBtn', () => this.openModal('aboutModal'));
        on('feedbackBtn', () => this.openFeedbackModal());
        on('fullscreenToggleBtn', () => this.toggleFullscreen());
        on('musicToggleBtn', () => this.toggleMusic());
        document.addEventListener('fullscreenchange', () => {
            $('fullscreenToggleBtn').querySelector('i').className = `fas ${document.fullscreenElement ? 'fa-compress' : 'fa-expand'}`;
        });

        // Правое меню ролей
        on('rightMenuBtn', e => { e.stopPropagation(); $('rightMenuDropdown').classList.toggle('hidden'); });
        on('rightMenuDropdown', e => {
            const panel = e.target.closest('button')?.dataset.panel;
            if (!panel) return;
            $('rightMenuDropdown').classList.add('hidden');
            this.openRoleDashboard(panel);
        });
        document.addEventListener('click', e => {
            if (!e.target.closest('.menu-container-right')) $('rightMenuDropdown').classList.add('hidden');
            if (!e.target.closest('.lb-dropdown-container')) {
                document.querySelectorAll('.lb-dropdown-container.active').forEach(c => c.classList.remove('active'));
            }
        });

        // Настройки партии
        on('backFromSetupBtn', () => this.showScreen('mainMenu'));
        on('diffPrevBtn', () => this.shiftDifficulty(-1));
        on('diffNextBtn', () => this.shiftDifficulty(1));
        on('startGameWithParamsBtn', () => this.startGame());

        // Игра и пауза
        on('pauseGameBtn', () => this.showPauseMenu());
        on('skipQuestionBtn', () => this.skipQuestion());
        on('resumeGameBtn', () => this.resumeGame());
        on('restartGameBtn', () => this.restartGame());
        on('quitToMenuFromPauseBtn', () => this.quitToMenu());
        on('zoomInBtn', () => this.map?.zoomIn());
        on('zoomOutBtn', () => this.map?.zoomOut());
        on('resetViewBtn', () => this.map?.setView([20, 0], 2));

        // Итоги
        on('playAgainBtn', () => this.restartGame());
        on('backToMenuFromResultBtn', () => this.showScreen('mainMenu'));

        // Модальные окна: крестики и клик по фону
        document.querySelectorAll('.modal').forEach(modal => {
            modal.addEventListener('click', e => {
                if (e.target === modal || e.target.closest('[data-close]')) this.closeModal(modal.id);
            });
        });

        // Формы
        on('performLoginBtn', () => this.performLogin());
        onEnter(['loginUsernameInput', 'loginPasswordInput'], () => this.performLogin());
        on('openRegisterLink', e => { e.preventDefault(); this.openModal('registerModal'); });
        on('toggleLoginPassword', e => this.togglePasswordVisibility(e.currentTarget, 'loginPasswordInput'));
        on('toggleRegPassword', e => this.togglePasswordVisibility(e.currentTarget, 'regPasswordInput'));
        on('performRegisterBtn', () => this.performRegister());
        on('btnLogout', () => this.performLogout());
        on('btnHistory', () => this.showHistory());
        on('btnLeaderboard', () => this.openLeaderboard());
        on('sendFeedbackBtn', () => this.sendFeedback());
        on('closeHistoryBtn', () => this.openModal('profileModal'));

        this.bindLeaderboardControls();
    }
};
