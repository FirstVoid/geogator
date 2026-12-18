// Таблица лидеров и история игр. Все пользовательские данные выводятся через textContent.
import { db } from '../supabase.js';
import { t } from '../data/locales.js';
import { DIFFICULTIES, DIFFICULTY_CONFIG, MODE_DB_KEYS } from '../data/constants.js';
import { $, el, formatTime } from '../utils.js';

const MODE_LABELS = {
    GuessCapital: 'modeCapitalByCountry',
    FoundOnMap: 'modeCountryByCapital',
    GuessCountry: 'modeCountryByCapitalText',
    MostMost: 'modeTheMost'
};

/** Очки/рекорд/время/игры игрока с учётом фильтров режима и сложности. */
function aggregate(row, mode, diff) {
    if (mode === 'all' && diff === 'all') {
        return { score: row.total_correct || 0, record: row.best_score || 0, time: row.total_time || 0, games: row.total_games || 0 };
    }
    const modes = mode === 'all' ? Object.values(MODE_DB_KEYS) : [MODE_DB_KEYS[mode]];
    const diffs = diff === 'all' ? DIFFICULTIES : [diff];
    const res = { score: 0, record: 0, time: 0, games: 0 };
    for (const m of modes) {
        for (const d of diffs) {
            const leaf = row.game_stats?.[m]?.[d];
            if (!leaf) continue;
            res.score += leaf.correct || 0;
            res.time += leaf.time || 0;
            res.games += leaf.total_games || 0;
            res.record = Math.max(res.record, leaf.best_score || 0);
        }
    }
    return res;
}

export const LeaderboardMixin = {
    bindLeaderboardControls() {
        this.leaderboard = { mode: 'all', diff: 'all', className: null, requestId: 0 };

        for (const btnId of ['lbModeBtn', 'lbDiffBtn']) {
            $(btnId).addEventListener('click', e => {
                e.stopPropagation();
                const container = e.currentTarget.parentElement;
                document.querySelectorAll('.lb-dropdown-container').forEach(c => { if (c !== container) c.classList.remove('active'); });
                container.classList.toggle('active');
            });
        }

        document.querySelectorAll('.lb-dropdown-menu .lb-filter-btn').forEach(btn => {
            btn.addEventListener('click', e => {
                e.stopPropagation();
                btn.closest('.lb-dropdown-container').classList.remove('active');
                if (btn.dataset.mode) this.leaderboard.mode = btn.dataset.mode;
                if (btn.dataset.diff) this.leaderboard.diff = btn.dataset.diff;
                this.loadLeaderboard();
            });
        });

        $('refreshLeaderboardBtn').addEventListener('click', () => this.loadLeaderboard());
    },

    /** Открывает таблицу лидеров: общую или одного класса (для учителя). */
    openLeaderboard(className = null) {
        if (!this.user.id) {
            this.showNotification(t('leaderboardLoginReq'), 'info');
            this.openModal('loginModal');
            return;
        }
        this.leaderboard.className = className;
        this.openModal('leaderboardModal');
        $('leaderboardTitleText').textContent = className ? `Класс ${className}` : t('globalLeaderboard');
        this.loadLeaderboard();
    },

    async loadLeaderboard() {
        const lb = this.leaderboard;
        const requestId = ++lb.requestId;
        const table = $('leaderboardTable');
        const loader = $('leaderboardLoading');
        const footer = $('leaderboardFooter');
        const refreshIcon = $('refreshLeaderboardBtn').querySelector('i');

        // Подписи и активные пункты фильтров
        for (const [menuId, btnId, key, value] of [['lbModeMenu', 'lbModeBtn', 'mode', lb.mode], ['lbDiffMenu', 'lbDiffBtn', 'diff', lb.diff]]) {
            $(menuId).querySelectorAll('.lb-filter-btn').forEach(b => {
                const active = b.dataset[key] === value;
                b.classList.toggle('active', active);
                if (active) $(btnId).querySelector('span').textContent = b.textContent;
            });
        }

        table.replaceChildren();
        footer.classList.add('hidden');
        loader.classList.remove('hidden');
        refreshIcon.classList.add('fa-spin');

        // Скрытых игроков и чужие скрытые строки отсекает RLS на сервере.
        let query = db.from('geogator_stats')
            .select('user_id, best_score, total_correct, total_games, total_time, game_stats, global_profiles!inner(nickname, login, class_name, is_banned)')
            .eq('global_profiles.is_banned', false)
            .limit(1000);
        if (lb.className) query = query.eq('global_profiles.class_name', lb.className);

        const { data, error } = await query;
        if (requestId !== lb.requestId) return;
        loader.classList.add('hidden');
        refreshIcon.classList.remove('fa-spin');

        if (error || !data) {
            console.error('Таблица лидеров:', error);
            table.replaceChildren(el('tr', {}, el('td', { colspan: 6, class: 'error-cell' }, t('loadError'))));
            return;
        }

        const rows = data
            .map(row => ({ row, profile: row.global_profiles, ...aggregate(row, lb.mode, lb.diff) }))
            .sort((a, b) => b.score - a.score || b.record - a.record);

        const myIndex = rows.findIndex(r => r.row.user_id === this.user.id);
        table.replaceChildren(...rows.slice(0, 100).map((r, i) => {
            const rank = i + 1;
            const tr = el('tr', { class: `leaderboard-row${rank <= 3 ? ` row-top-${rank}` : ''}${i === myIndex ? ' row-me' : ''}` },
                el('td', { class: `rank${rank <= 3 ? ` rank-${rank}` : ''}` }, rank <= 3 ? ['🥇', '🥈', '🥉'][i] : rank),
                el('td', { class: 'player-cell' },
                    el('div', { class: 'lb-user-col' },
                        el('div', { class: 'lb-top-line' },
                            el('span', { class: 'lb-name' }, r.profile.nickname || r.profile.login),
                            !lb.className && r.profile.class_name ? el('span', { class: 'lb-class-badge' }, r.profile.class_name) : null),
                        el('span', { class: 'lb-login' }, `@${r.profile.login}`))),
                el('td', { class: 'score-cell' }, r.score),
                el('td', { class: 'time-cell' }, formatTime(r.time)),
                el('td', { class: 'games-cell' }, r.games),
                el('td', { class: 'record-cell' }, r.record));
            return tr;
        }));

        // Строка «Я» внизу
        const mine = myIndex >= 0 ? rows[myIndex] : aggregate({
            total_correct: this.stats.totalCorrect, best_score: this.stats.bestScore,
            total_time: this.stats.totalTime, total_games: this.stats.totalGames, game_stats: this.gameStats
        }, lb.mode, lb.diff);
        footer.replaceChildren(
            el('div', { class: 'footer-rank' }, myIndex >= 0 ? myIndex + 1 : '-'),
            el('div', { class: 'footer-player' }, el('span', {}, this.user.nickname), el('small', {}, `@${this.user.login}`)),
            el('div', { class: 'footer-score' }, mine.score),
            el('div', { class: 'footer-time' }, formatTime(mine.time)),
            el('div', { class: 'footer-games' }, mine.games),
            el('div', { class: 'footer-record' }, mine.record)
        );
        footer.classList.remove('hidden');
    },

    showHistory() {
        this.openModal('historyModal');
        const list = $('historyList');
        const history = (this.user.recentGames || []).filter(g => g && typeof g === 'object');
        if (!history.length) {
            list.replaceChildren(el('div', { class: 'history-empty' }, t('historyEmpty')));
            return;
        }
        list.replaceChildren(...history.map(game => {
            const color = DIFFICULTY_CONFIG[game.difficulty]?.color || '#ccc';
            const date = game.date ? new Date(game.date).toLocaleDateString('ru-RU') : '—';
            return el('div', { class: 'history-item' },
                el('div', { class: 'history-info' },
                    el('span', { class: 'diff-dot', style: `background:${color};box-shadow:0 0 5px ${color}` }),
                    el('span', {},
                        el('span', { class: 'history-mode' }, t(MODE_LABELS[game.mode] || 'all')), ' · ',
                        'Верно: ', el('b', {}, Number(game.correct) || 0),
                        ' | Ошибок: ', el('span', { class: 'stat-wrong' }, Number(game.wrong) || 0),
                        ' | ', formatTime(game.time))),
                el('div', { class: 'history-date' }, date));
        }));
    }
};
