// Панели ролей: тестер, учитель, администратор.
// Права проверяет сервер (RPC admin_*), меню на клиенте — лишь удобство.
import { db } from '../supabase.js';
import { CLASS_LETTERS, DISABLED_CLASSES, ROLE_PANELS } from '../data/constants.js';
import { $, el, icon } from '../utils.js';

const PANEL_TITLES = {
    tester: ['fa-flask', 'Панель тестера'],
    teacher: ['fa-chalkboard-teacher', 'Мои классы'],
    admin: ['fa-user-shield', 'Панель администратора']
};

const ROLE_NAMES = { user: 'Игрок', tester: 'Тестер', teacher: 'Учитель', admin: 'Админ' };

export const AdminMixin = {
    openRoleDashboard(panel) {
        if (!(ROLE_PANELS[this.user.role] || []).includes(panel)) return;
        const content = $('roleModalContent');
        const title = $('roleModalTitle');
        content.replaceChildren();
        const [titleIcon, titleText] = PANEL_TITLES[panel];
        title.dataset.role = panel;
        title.replaceChildren(icon(titleIcon), ` ${titleText}`);
        this.openModal('roleModal');

        if (panel === 'tester') {
            content.append(this.buildDebugToggle());
        } else if (panel === 'teacher') {
            content.append(
                this.buildClassSection('Начальная школа', [1, 2, 3, 4]),
                this.buildClassSection('Средняя школа', [5, 6, 7, 8, 9]),
                this.buildClassSection('Старшая школа', [10, 11])
            );
        } else if (panel === 'admin') {
            content.append(this.buildDebugToggle(), this.buildPlayersBlock());
            this.loadAdminPlayers();
        }
    },

    buildDebugToggle() {
        const input = el('input', { type: 'checkbox', class: 'toggle-switch', checked: !!this.debugMode });
        input.addEventListener('change', () => {
            this.debugMode = input.checked;
            this.showNotification(`Подсветка ответов: ${input.checked ? 'ВКЛ' : 'ВЫКЛ'}`, 'info');
        });
        return el('div', { class: 'role-block' },
            el('label', { class: 'toggle-container' }, el('span', { class: 'toggle-label' }, 'Подсветка правильных ответов'), input));
    },

    buildClassSection(label, grades) {
        const container = el('div', { class: 'school-section' });
        const buttons = el('div', { class: 'grade-buttons' });
        container.append(buttons);

        for (const grade of grades) {
            const dropdown = el('div', { class: 'letters-dropdown' }, ...CLASS_LETTERS.map(letter => {
                const className = `${grade}-${letter}`;
                const disabled = DISABLED_CLASSES.includes(className);
                return el('button', {
                    type: 'button',
                    class: `class-btn${disabled ? ' disabled' : ''}`,
                    disabled,
                    onclick: () => { this.closeModal('roleModal'); this.openLeaderboard(className); }
                }, className);
            }));
            const gradeBtn = el('button', { type: 'button', class: 'grade-btn' }, `${grade} класс`);
            gradeBtn.addEventListener('click', () => {
                const wasActive = gradeBtn.classList.contains('active');
                container.querySelectorAll('.grade-btn').forEach(b => b.classList.remove('active'));
                container.querySelectorAll('.letters-dropdown').forEach(d => d.classList.remove('show'));
                if (!wasActive) {
                    gradeBtn.classList.add('active');
                    dropdown.classList.add('show');
                }
            });
            buttons.append(gradeBtn);
            container.append(dropdown);
        }

        return el('div', { class: 'role-block' },
            el('div', { class: 'role-section-title' }, icon('fa-users'), ` ${label}`), container);
    },

    buildPlayersBlock() {
        const search = el('input', { type: 'text', id: 'adminSearchInput', class: 'admin-search-input', placeholder: 'Поиск по логину или имени...' });
        search.addEventListener('input', () => this.filterAdminPlayers(search.value));
        const refresh = el('button', { type: 'button', class: 'admin-refresh-btn', title: 'Обновить' }, icon('fa-sync-alt'));
        refresh.addEventListener('click', () => this.loadAdminPlayers());

        return el('div', { class: 'role-block' },
            el('div', { class: 'admin-header' },
                el('h3', { class: 'admin-section-title' }, icon('fa-users'), ' Управление игроками'), refresh),
            el('div', { class: 'admin-search-box' }, search),
            el('div', { id: 'adminPlayersList', class: 'admin-players-list' },
                el('div', { class: 'admin-loading' }, icon('fa-spinner fa-spin'), ' Загрузка...')));
    },

    async loadAdminPlayers() {
        const list = $('adminPlayersList');
        if (!list) return;
        const { data, error } = await db.from('global_profiles')
            .select('id, nickname, login, class_name, role, is_banned, created_at, geogator_stats(is_hidden_from_leaderboard, total_correct, total_games)')
            .order('created_at', { ascending: false })
            .limit(500);

        if (error) {
            list.replaceChildren(el('div', { class: 'admin-error' }, icon('fa-exclamation-triangle'), el('p', {}, `Ошибка загрузки: ${error.message}`)));
            return;
        }
        if (!data.length) {
            list.replaceChildren(el('div', { class: 'admin-empty' }, icon('fa-inbox'), el('p', {}, 'Список игроков пуст')));
            return;
        }
        list.replaceChildren(...data.map(p => this.buildPlayerCard(p)));
        this.filterAdminPlayers($('adminSearchInput')?.value || '');
    },

    buildPlayerCard(player) {
        const stats = (Array.isArray(player.geogator_stats) ? player.geogator_stats[0] : player.geogator_stats) || {};
        const isSelf = player.id === this.user.id;

        const toggle = (checked, onText, offText, rpc) => {
            const input = el('input', { type: 'checkbox', class: 'admin-toggle-input', checked, disabled: isSelf && rpc === 'admin_set_banned' });
            const label = el('span', { class: 'admin-toggle-label' }, checked ? onText : offText);
            input.addEventListener('change', async () => {
                input.disabled = true;
                const { error } = await db.rpc(rpc, { p_user: player.id, p_value: input.checked });
                input.disabled = false;
                if (error) {
                    input.checked = !input.checked;
                    this.showNotification(`Ошибка: ${error.message}`, 'error');
                } else {
                    label.textContent = input.checked ? onText : offText;
                    this.showNotification(`@${player.login}: ${label.textContent.toLowerCase()}`, 'success');
                }
            });
            return el('label', { class: 'admin-toggle' }, input, el('span', { class: 'admin-toggle-slider' }), label);
        };

        const roleSelect = el('select', { class: 'admin-role-select', disabled: isSelf, 'aria-label': 'Роль' },
            ...Object.entries(ROLE_NAMES).map(([value, name]) => el('option', { value, selected: value === player.role }, name)));
        roleSelect.addEventListener('change', async () => {
            const previous = player.role;
            roleSelect.disabled = true;
            const { error } = await db.rpc('admin_set_role', { p_user: player.id, p_role: roleSelect.value });
            roleSelect.disabled = false;
            if (error) {
                roleSelect.value = previous;
                this.showNotification(`Ошибка: ${error.message}`, 'error');
            } else {
                player.role = roleSelect.value;
                this.showNotification(`@${player.login}: роль «${ROLE_NAMES[player.role]}»`, 'success');
            }
        });

        return el('div', { class: 'admin-player-card', dataset: { search: `${player.login} ${player.nickname}`.toLowerCase() } },
            el('div', { class: 'admin-player-header' },
                el('div', { class: 'admin-player-info' },
                    el('span', { class: 'admin-player-nickname' }, player.nickname || '—'),
                    el('span', { class: 'admin-player-login' }, `@${player.login}`),
                    player.class_name ? el('span', { class: 'admin-player-class' }, player.class_name) : null),
                roleSelect),
            el('div', { class: 'admin-player-stats' },
                el('span', {}, icon('fa-check-circle'), ` ${stats.total_correct || 0}`),
                el('span', {}, icon('fa-gamepad'), ` ${stats.total_games || 0}`)),
            el('div', { class: 'admin-player-toggles' },
                toggle(!!stats.is_hidden_from_leaderboard, 'Скрыт из таблицы', 'Виден в таблице', 'admin_set_hidden'),
                toggle(!!player.is_banned, 'Заблокирован', 'Активен', 'admin_set_banned')));
    },

    filterAdminPlayers(term) {
        term = term.trim().toLowerCase();
        document.querySelectorAll('.admin-player-card').forEach(card => {
            card.classList.toggle('hidden', !!term && !card.dataset.search.includes(term));
        });
    }
};
