// Фоновая музыка. Никогда не включается сама: только кнопкой в главном меню.
// Файлы начинают загружаться лишь после первого нажатия.
import { t } from '../data/locales.js';
import { MUSIC_TRACKS, MUSIC_VOLUME } from '../data/constants.js';
import { $ } from '../utils.js';

export const MusicMixin = {
    toggleMusic() {
        const audio = $('bgMusic');
        if (!this._musicInited) {
            this._musicInited = true;
            this._track = Math.floor(Math.random() * MUSIC_TRACKS.length);
            audio.volume = MUSIC_VOLUME;
            audio.src = MUSIC_TRACKS[this._track];
            audio.addEventListener('ended', () => {
                this._track = (this._track + 1) % MUSIC_TRACKS.length;
                audio.src = MUSIC_TRACKS[this._track];
                audio.play().catch(() => {});
            });
        }

        if (audio.paused) {
            audio.play()
                .then(() => this.updateMusicButton(true))
                .catch(e => {
                    console.warn('Музыка не запустилась:', e);
                    this.updateMusicButton(false);
                });
        } else {
            audio.pause();
            this.updateMusicButton(false);
        }
    },

    updateMusicButton(playing) {
        const btn = $('musicToggleBtn');
        btn.querySelector('i').className = `fas ${playing ? 'fa-volume-up' : 'fa-volume-mute'}`;
        btn.classList.toggle('active', playing);
        btn.title = t(playing ? 'musicOn' : 'musicOff');
        btn.setAttribute('aria-pressed', String(playing));
    }
};
