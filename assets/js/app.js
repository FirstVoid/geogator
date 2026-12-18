// Ядро приложения: состояние и запуск. Логика разнесена по модулям в ./modules.
import { APP_VERSION } from './data/constants.js';
import { STORAGE, LEGACY_KEYS } from './storage-keys.js';
import { AuthMixin, guestUser, emptyStats } from './modules/auth.js';
import { MapMixin } from './modules/map.js';
import { GameMixin } from './modules/game.js';
import { UiMixin } from './modules/ui.js';
import { MusicMixin } from './modules/music.js';
import { LeaderboardMixin } from './modules/leaderboard.js';
import { AdminMixin } from './modules/admin.js';

export class GeoGator {
    constructor() {
        this.user = guestUser();
        this.stats = emptyStats();      // общая статистика (сервер или гость)
        this.gameStats = {};            // статистика по режимам и сложностям
        this.difficulty = 'normal';     // выбранная на экране настройки
        this.game = null;               // параметры текущей партии
        this.round = null;              // состояние текущей партии (см. newRound)
        this.debugMode = false;         // подсветка ответов для тестера
        this.map = null;
        this.layers = null;
    }

    async init() {
        this.migrateStorage();
        this.loadGuestStats();
        this.round = this.newRound();

        this.applyTexts();
        this.bindUi();
        this.initRegistrationClassSelect();
        this.resetSetupUI();
        this.updateProfileUI();
        this.updateRoleMenu();
        this.updateMusicButton(false);

        this.initMap();         // карта грузится в фоне, меню доступно сразу
        await this.initAuth();
    }

    /** Убирает данные старых версий (до 1.0.0), чтобы не смешивать их с новыми. */
    migrateStorage() {
        try {
            if (localStorage.getItem(STORAGE.version) !== APP_VERSION) {
                LEGACY_KEYS.forEach(k => localStorage.removeItem(k));
                localStorage.setItem(STORAGE.version, APP_VERSION);
            }
        } catch { /* localStorage недоступен — играем без сохранений */ }
    }
}

Object.assign(GeoGator.prototype, AuthMixin, MapMixin, GameMixin, UiMixin, MusicMixin, LeaderboardMixin, AdminMixin);
