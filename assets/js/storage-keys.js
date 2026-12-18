// Ключи localStorage. Префикс yn. — чтобы не путать с данными старых версий (geoGator*).
export const STORAGE = {
    version: 'yn.version',
    guestStats: 'yn.guestStats',
    lastConfig: 'yn.lastConfig',
    login: 'yn.login'
};

/** Ключи версий до 1.0.0: удаляются при первом запуске новой версии. */
export const LEGACY_KEYS = [
    'geoGatorSettings', 'geoGatorStats', 'geoGatorLastConfig', 'geoGatorLogin',
    'geoGatorNickname', 'geoGatorAppCache'
];
