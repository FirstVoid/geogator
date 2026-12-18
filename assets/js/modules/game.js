// Игровой процесс: генерация вопросов, ответы, таймер, пауза, итоги.
import { db } from '../supabase.js';
import { t } from '../data/locales.js';
import { COUNTRY_DATA, COUNTRIES_BY_CONTINENT, CONTINENTS, countryTier } from '../data/countries.js';
import {
    DIFFICULTIES, DIFFICULTY_CONFIG, MODE_DB_KEYS, THE_MOST_QUESTIONS, MAP_EXCLUDED_COUNTRIES,
    MAX_PAUSE_SECONDS, ANSWER_COOLDOWN_MS
} from '../data/constants.js';
import { $, el, shuffle, readJson, writeJson } from '../utils.js';
import { PALETTE } from '../data/constants.js';
import { STORAGE } from '../storage-keys.js';

const MODES = Object.keys(MODE_DB_KEYS);
let roundCounter = 0;

/** Доля стран каждого уровня известности для разных сложностей, в процентах. */
const TIER_WEIGHTS = {
    easy:    { 1: 40, 2: 40, 3: 20, 4: 0 },
    normal:  { 1: 20, 2: 40, 3: 40, 4: 0 },
    hard:    { 1: 0,  2: 40, 3: 40, 4: 20 },
    extreme: { 1: 0,  2: 20, 3: 40, 4: 40 }
};

function pickTier(difficulty) {
    const weights = TIER_WEIGHTS[difficulty] || TIER_WEIGHTS.normal;
    let roll = Math.random() * 100;
    for (const tier of [1, 2, 3, 4]) {
        roll -= weights[tier];
        if (roll < 0) return tier;
    }
    return 3;
}

export const GameMixin = {
    newRound() {
        return {
            id: ++roundCounter,
            active: false,
            questions: [],
            index: 0,
            score: 0,
            wrong: 0,
            regionStats: {},
            startedAt: 0,
            inputBlocked: true,
            paused: false,
            timerId: null,
            timeLeft: null,
            pause: { total: 0, startedAt: null, valid: true, intervalId: null },
            serverGame: null      // Promise<uuid|null> — id партии на сервере
        };
    },

    // ---------- Параметры партии ----------

    readSetupParams() {
        const checked = (name) => document.querySelector(`input[name="${name}"]:checked`)?.value;
        return {
            continents: [...document.querySelectorAll('input[name="continent"]:checked')].map(cb => cb.value),
            mode: checked('gameMode'),
            questionCount: checked('questionCount'),
            timerDuration: checked('timer'),
            difficulty: this.difficulty
        };
    },

    /** Проверяет и нормализует параметры (в том числе сохранённые для «Быстрого старта»). */
    sanitizeConfig(cfg) {
        if (!cfg || typeof cfg !== 'object') return null;
        const continents = Array.isArray(cfg.continents) ? cfg.continents.filter(c => CONTINENTS.includes(c)) : [];
        if (!continents.length) return null;

        const mode = MODES.includes(cfg.mode) ? cfg.mode : 'capitalByCountry';
        const difficulty = DIFFICULTIES.includes(cfg.difficulty) ? cfg.difficulty : 'normal';

        const count = String(cfg.questionCount);
        const questionCount = count === 'all' ? 'all' : Math.min(Math.max(parseInt(count, 10) || 10, 1), 195);

        const timers = DIFFICULTY_CONFIG[difficulty].timers;
        const timer = cfg.timerDuration === 'unlimited' ? 'unlimited' : parseInt(cfg.timerDuration, 10);
        const timerDuration = timers.includes(timer) ? timer : timers[0];

        return { continents, mode, questionCount, timerDuration, difficulty };
    },

    generateQuestions({ mode, continents, questionCount, difficulty }) {
        if (mode === 'theMost') {
            const all = shuffle(THE_MOST_QUESTIONS).filter(q => !this.layers || this.layers.mostById.has(q.id));
            return questionCount === 'all' ? all : all.slice(0, questionCount);
        }

        let pool = continents.flatMap(c => COUNTRIES_BY_CONTINENT[c] || []);
        if (mode === 'countryByCapital') pool = pool.filter(c => !MAP_EXCLUDED_COUNTRIES.includes(c));

        const total = questionCount === 'all' ? pool.length : Math.min(questionCount, pool.length);
        const questions = [];
        while (questions.length < total && pool.length) {
            // «Умная» сложность: сначала выбираем уровень известности, потом страну этого уровня.
            const tier = pickTier(difficulty);
            const sameTier = pool.filter(name => countryTier(COUNTRY_DATA[name].code) === tier);
            const source = sameTier.length ? sameTier : pool;
            const name = source[Math.floor(Math.random() * source.length)];
            pool = pool.filter(c => c !== name);
            const d = COUNTRY_DATA[name];
            questions.push({ country: name, capital: d.capital, code: d.code, continent: d.continent });
        }
        return questions;
    },

    // ---------- Старт и завершение ----------

    async startGame(config = null) {
        const params = this.sanitizeConfig(config ?? this.readSetupParams());
        if (!params) {
            this.showNotification(t('selectContinent'), 'error');
            return;
        }

        try {
            this.stopRound();
            this.game = params;
            this.round = this.newRound();
            this.showScreen('gameScreen');
            $('gameScreen').classList.toggle('mode-text-country', params.mode === 'countryByCapitalText');

            await this.initMap();
            this.prepareMapForGame(params);

            const round = this.round;
            round.questions = this.generateQuestions(params);
            if (!round.questions.length) throw new Error('Нет вопросов');

            this.saveLastConfig(params);
            round.active = true;
            round.startedAt = Date.now();
            $('totalQuestions').textContent = round.questions.length;
            $('correctCount').textContent = '0';

            if (this.user.id && db) {
                round.serverGame = db.rpc('start_game', {
                    p_mode: MODE_DB_KEYS[params.mode],
                    p_difficulty: params.difficulty,
                    p_total: round.questions.length
                }).then(({ data, error }) => {
                    if (error) { console.warn('start_game:', error); return null; }
                    return data;
                }).catch(() => null);
            }

            this.showQuestion();
        } catch (e) {
            console.error('Ошибка запуска игры:', e);
            this.stopRound();
            this.showNotification(t('errorGeneric'), 'error');
            this.showScreen('mainMenu');
        }
    },

    quickStartGame() {
        const config = this.sanitizeConfig(readJson(STORAGE.lastConfig));
        if (config) {
            this.startGame(config);
        } else {
            this.showNotification(t('noQuickStart'), 'info');
            this.openSetupScreen();
        }
    },

    saveLastConfig(params) {
        writeJson(STORAGE.lastConfig, params);
        if (this.user.id && db) {
            db.from('geogator_stats').update({ last_game_config: params }).eq('user_id', this.user.id)
                .then(({ error }) => { if (error) console.warn('last_game_config:', error); });
        }
    },

    /** Останавливает текущую партию: таймеры, пауза, отложенные переходы. */
    stopRound() {
        const r = this.round;
        if (!r) return;
        r.active = false;
        this.stopTimer();
        if (r.pause.intervalId) clearInterval(r.pause.intervalId);
        r.pause.intervalId = null;
    },

    async endGame() {
        const r = this.round;
        this.stopRound();
        const total = r.questions.length;
        const duration = Math.round((Date.now() - r.startedAt) / 1000);
        $('gameScreen').classList.remove('mode-text-country');

        this.showResults(r.score, total, duration);
        if (r.pause.valid) {
            await this.saveResult(r, duration);
        } else {
            this.showNotification(t('gameNotCounted'), 'error');
        }
    },

    /** Выход в меню из паузы: уже отвеченные вопросы засчитываются. */
    async quitToMenu() {
        const r = this.round;
        this.stopRound();
        this.showScreen('mainMenu');
        const answered = r.score + r.wrong;
        if (answered > 0 && r.pause.valid) {
            await this.saveResult(r, Math.round((Date.now() - r.startedAt) / 1000));
        }
    },

    restartGame() {
        this.startGame(this.game);
    },

    /** Сохраняет итог: гость — на устройстве, игрок — через проверяющую RPC на сервере. */
    async saveResult(r, duration) {
        if (!this.user.id) {
            const s = this.stats;
            s.totalGames += 1;
            s.totalCorrect += r.score;
            s.totalWrong += r.wrong;
            s.totalTime += duration;
            s.bestScore = Math.max(s.bestScore, r.score);
            for (const [region, v] of Object.entries(r.regionStats)) {
                const cur = s.regionStats[region] ??= { correct: 0, total: 0 };
                cur.correct += v.correct;
                cur.total += v.total;
            }
            writeJson(STORAGE.guestStats, s);
            return;
        }

        try {
            const gameId = await r.serverGame;
            if (!gameId) throw new Error('Партия не зарегистрирована на сервере');
            const { data, error } = await db.rpc('finish_game', {
                p_game_id: gameId,
                p_correct: r.score,
                p_wrong: r.wrong,
                p_region_stats: r.regionStats
            });
            if (error) throw error;
            this.applyServerStats(data);
            this.showNotification(t('resultSaved'), 'success');
        } catch (e) {
            console.error('Сохранение результата:', e);
            this.showNotification(`${t('resultSaveError')}: ${e.message || e}`, 'error');
        }
    },

    // ---------- Вопросы ----------

    showQuestion() {
        const r = this.round;
        if (!r.active) return;
        const q = r.questions[r.index];
        if (!q) {
            this.endGame();
            return;
        }

        r.inputBlocked = false;
        this.resetMapHighlights();
        $('currentQuestion').textContent = r.index + 1;
        $('correctCount').textContent = r.score;
        $('progressBar').style.width = `${((r.index + 1) / r.questions.length) * 100}%`;

        const mode = this.game.mode;
        const ui = {
            capitalByCountry:     { flag: true,  options: true,  hint: false },
            countryByCapital:     { flag: false, options: false, hint: true },
            countryByCapitalText: { flag: false, options: true,  hint: true },
            theMost:              { flag: false, options: false, hint: false }
        }[mode];
        $('countryFlagContainer').classList.toggle('hidden', !ui.flag);
        $('capitalHint').classList.toggle('hidden', !ui.hint);
        $('answerOptions').classList.toggle('hidden', !ui.options);

        const hint = $('capitalHintText');
        if (mode === 'capitalByCountry') {
            $('questionText').textContent = t('guessCapital');
            $('countryName').textContent = q.country;
            const img = $('countryFlagImg');
            img.src = `https://flagcdn.com/w320/${q.code}.png`;
            img.alt = `Флаг: ${q.country}`;
            this.renderAnswerOptions(q, 'capital');
        } else if (mode === 'countryByCapital') {
            $('questionText').textContent = t('findCountry', { capital: q.capital });
            hint.replaceChildren(
                el('strong', {}, q.capital), ` — ${t('clickOnCountry')}`,
                el('br'), el('small', {}, `${t('in')} ${t(q.continent)}`)
            );
        } else if (mode === 'countryByCapitalText') {
            $('questionText').textContent = t('guessCountry');
            hint.replaceChildren(el('strong', {}, q.capital));
            this.flyToContinent(q.continent);
            this.renderAnswerOptions(q, 'country');
        } else if (mode === 'theMost') {
            $('questionText').textContent = q.question;
        }

        this.startTimer(true);
    },

    renderAnswerOptions(q, type) {
        const correct = type === 'capital' ? q.capital : q.country;
        const pool = new Set();
        for (const continent of this.game.continents) {
            for (const name of COUNTRIES_BY_CONTINENT[continent]) {
                pool.add(type === 'capital' ? COUNTRY_DATA[name].capital : name);
            }
        }
        pool.delete(correct);
        const count = DIFFICULTY_CONFIG[this.game.difficulty].answers;
        const options = shuffle([correct, ...shuffle([...pool]).slice(0, count - 1)]);

        const grid = $('answerOptions');
        grid.replaceChildren(...options.map(value => {
            const btn = el('button', { class: 'answer-option', type: 'button', dataset: { val: value } }, value);
            if (this.debugMode && value === correct) btn.classList.add('debug-correct');
            btn.addEventListener('click', () => this.onOptionClick(value, correct, q));
            return btn;
        }));
    },

    // ---------- Ответы ----------

    /** Принимает ответ один раз: повторные клики и клики во время паузы игнорируются. */
    lockAnswer() {
        const r = this.round;
        if (!r?.active || r.inputBlocked || r.paused) return false;
        r.inputBlocked = true;
        this.stopTimer();
        return true;
    },

    recordAnswer(q, isCorrect) {
        const r = this.round;
        if (isCorrect) r.score++; else r.wrong++;
        if (q.continent) {
            const rs = r.regionStats[q.continent] ??= { correct: 0, total: 0 };
            rs.total++;
            if (isCorrect) rs.correct++;
        }
        $('correctCount').textContent = r.score;
        this.showNotification(t(isCorrect ? 'correct' : 'wrong'), isCorrect ? 'success' : 'error');
    },

    /** Подсказка с правильным ответом (на сложных уровнях — только при force=true, например при пропуске). */
    revealAnswer(q, force = false) {
        if (!force && DIFFICULTY_CONFIG[this.game.difficulty].showCorrect === false) return;
        const text = q.country
            ? t('correctAnswer', { capital: q.capital, country: q.country })
            : `${q.answer}. ${q.fact || ''}`;
        setTimeout(() => this.showNotification(text, 'info'), force ? 0 : 1000);
    },

    scheduleNext(delay) {
        const id = this.round.id;
        setTimeout(() => {
            if (this.round.id === id && this.round.active) this.nextQuestion();
        }, delay);
    },

    nextQuestion() {
        this.round.index++;
        this.showQuestion();
    },

    onOptionClick(value, correct, q) {
        if (!this.lockAnswer()) return;
        const isCorrect = value === correct;
        this.recordAnswer(q, isCorrect);
        document.querySelectorAll('.answer-option').forEach(btn => {
            if (btn.dataset.val === correct) btn.classList.add('correct');
            else if (btn.dataset.val === value) btn.classList.add('wrong');
        });
        this.highlightCountry(q.code);
        if (!isCorrect) this.revealAnswer(q);
        this.scheduleNext(ANSWER_COOLDOWN_MS);
    },

    onCountryClick(code) {
        if (!this.lockAnswer()) return;
        const q = this.round.questions[this.round.index];
        const isCorrect = code === q.code;
        this.recordAnswer(q, isCorrect);
        if (!isCorrect) {
            this.highlightCountry(code, PALETTE.red, false);
            this.revealAnswer(q);
        }
        this.highlightCountry(q.code);
        this.scheduleNext(ANSWER_COOLDOWN_MS);
    },

    onMostClick(id) {
        if (!this.lockAnswer()) return;
        const q = this.round.questions[this.round.index];
        const isCorrect = id === q.id;
        this.recordAnswer(q, isCorrect);
        if (!isCorrect) this.highlightMost(id, PALETTE.red);
        const target = this.highlightMost(q.id, PALETTE.green);
        if (target && !isCorrect && DIFFICULTY_CONFIG[this.game.difficulty].zoom) {
            this.map.flyTo(target.getLatLng(), 5, { duration: 1.5 });
        }
        if (q.fact) setTimeout(() => this.showNotification(`${q.answer}: ${q.fact}`, 'info'), 1200);
        this.scheduleNext(3000);
    },

    skipQuestion() {
        if (!this.lockAnswer()) return;
        const q = this.round.questions[this.round.index];
        this.round.wrong++;
        if (q.continent) {
            const rs = this.round.regionStats[q.continent] ??= { correct: 0, total: 0 };
            rs.total++;
        }
        if (q.code) this.highlightCountry(q.code);
        if (q.id) this.highlightMost(q.id, PALETTE.green);
        this.revealAnswer(q, true);
        this.scheduleNext(ANSWER_COOLDOWN_MS);
    },

    handleTimeOut() {
        const r = this.round;
        if (!r.active || r.inputBlocked) return;
        r.inputBlocked = true;
        const q = r.questions[r.index];
        r.wrong++;
        if (q.continent) {
            const rs = r.regionStats[q.continent] ??= { correct: 0, total: 0 };
            rs.total++;
        }
        if (q.code) this.highlightCountry(q.code);
        this.showNotification(t('timeOut'), 'warning');
        this.revealAnswer(q);
        this.scheduleNext(ANSWER_COOLDOWN_MS);
    },

    // ---------- Таймер ----------

    /** reset=true — новый вопрос; false — продолжение после паузы с оставшимся временем. */
    startTimer(reset) {
        this.stopTimer();
        const r = this.round;
        const duration = this.game.timerDuration;
        const disp = $('timerDisplay');

        const box = disp.closest('.stat');
        if (duration === 'unlimited') {
            disp.textContent = '∞';
            box.classList.remove('is-low');
            return;
        }
        if (reset || r.timeLeft == null) r.timeLeft = duration;

        const render = () => {
            disp.textContent = r.timeLeft;
            box.classList.toggle('is-low', r.timeLeft <= Math.min(5, Math.ceil(duration / 3)));
        };
        render();
        if (r.paused) return;

        r.timerId = setInterval(() => {
            r.timeLeft--;
            render();
            if (r.timeLeft <= 0) {
                this.stopTimer();
                this.handleTimeOut();
            }
        }, 1000);
    },

    stopTimer() {
        if (this.round?.timerId) clearInterval(this.round.timerId);
        if (this.round) this.round.timerId = null;
    },

    // ---------- Пауза ----------

    showPauseMenu() {
        const r = this.round;
        if (!r.active || r.paused) return;
        r.paused = true;
        this.stopTimer();
        r.pause.startedAt = Date.now();

        $('pauseScore').textContent = r.score;
        $('pauseTime').textContent = `${Math.round((Date.now() - r.startedAt) / 1000)}с`;
        $('pauseProgress').textContent = `${Math.round((r.index / r.questions.length) * 100)}%`;

        const update = () => {
            const total = r.pause.total + Math.round((Date.now() - r.pause.startedAt) / 1000);
            if (total >= MAX_PAUSE_SECONDS && r.pause.valid) {
                r.pause.valid = false;
                this.showNotification(t('pauseExceeded'), 'error');
            }
            this.renderPauseStatus(total);
        };
        update();
        r.pause.intervalId = setInterval(update, 1000);
        this.showScreen('pauseScreen');
    },

    renderPauseStatus(totalPause) {
        const timerEl = $('pauseValidityTimer');
        timerEl.textContent = `${totalPause}с`;
        timerEl.className = totalPause >= 50 ? 'c-red' : totalPause >= 30 ? 'c-orange' : 'c-green';
        const valid = this.round.pause.valid;
        const status = $('pauseValidityStatus');
        status.replaceChildren(
            el('span', { class: `pause-validity ${valid ? 'ok' : 'bad'}` },
                el('i', { class: `fas ${valid ? 'fa-check-circle' : 'fa-times-circle'}`, 'aria-hidden': 'true' }),
                t(valid ? 'pauseCounted' : 'pauseNotCounted'))
        );
    },

    resumeGame() {
        const r = this.round;
        if (!r.paused) return;
        clearInterval(r.pause.intervalId);
        r.pause.intervalId = null;
        r.pause.total += Math.round((Date.now() - r.pause.startedAt) / 1000);
        r.pause.startedAt = null;
        if (r.pause.total >= MAX_PAUSE_SECONDS) r.pause.valid = false;
        r.paused = false;
        this.showScreen('gameScreen');
        this.map?.invalidateSize();
        if (!r.inputBlocked) this.startTimer(false);
    },

    // ---------- Итоги ----------

    showResults(score, total, duration) {
        const wrong = total - score;
        const p = total > 0 ? Math.round((score / total) * 100) : 0;
        $('resultScore').textContent = score;
        $('resultTotal').textContent = total;
        $('correctAnswers').textContent = score;
        $('wrongAnswers').textContent = wrong;
        $('totalTime').textContent = duration;
        $('resultPercentage').textContent = `${p}%`;
        $('resultMessage').textContent = t(p === 100 ? 'perfectResult' : p >= 80 ? 'greatResult' : p >= 60 ? 'goodResult' : 'tryAgain');
        document.querySelector('.score-circle').style.setProperty('--p', p);
        // Маскот радуется хорошему результату и подбадривает при слабом.
        const mascot = $('resultMascot');
        mascot.src = `assets/img/sehriyo/${p >= 60 ? 'thumbs' : 'books'}.webp`;
        this.showScreen('resultScreen');
    }
};
