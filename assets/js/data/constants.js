// Общие константы игры.

export const APP_VERSION = '1.0.0';

/** Уровни ролей: чем больше число, тем больше прав. */
export const ROLE_LEVELS = { user: 0, tester: 1, teacher: 2, admin: 5 };

/** Какие панели видит каждая роль в правом меню. */
export const ROLE_PANELS = {
    admin: ['admin', 'teacher', 'tester'],
    teacher: ['teacher'],
    tester: ['tester'],
    user: []
};

/** Внутренние режимы → ключи статистики в базе. */
export const MODE_DB_KEYS = {
    capitalByCountry: 'GuessCapital',
    countryByCapital: 'FoundOnMap',
    countryByCapitalText: 'GuessCountry',
    theMost: 'MostMost'
};

export const DIFFICULTIES = ['easy', 'normal', 'hard', 'extreme'];

/** Цвета бренда SEHRIYO для того, что рисуется из JS (карта, кружок результата). */
export const PALETTE = {
    red: '#D22B27',
    green: '#1D833A',
    orange: '#FFB525',
    yellow: '#FEE900',
    vermilion: '#E84120',
    ink: '#00002B',
    paper: '#FFFFFF',
    sea: '#F3EFE4'
};

export const DIFFICULTY_CONFIG = {
    easy:    { answers: 4, timers: [30, 45, 60, 'unlimited'], color: '#1D833A', showCorrect: true,  zoom: true,  showLabels: true,  label: 'diffEasy' },
    normal:  { answers: 6, timers: [15, 20, 30, 'unlimited'], color: '#FFB525', showCorrect: true,  zoom: true,  showLabels: true,  label: 'diffNormal' },
    hard:    { answers: 6, timers: [5, 8, 12, 15],            color: '#E84120', showCorrect: false, zoom: true,  showLabels: false, label: 'diffHard' },
    extreme: { answers: 6, timers: [2, 3, 4, 5],              color: '#00002B', showCorrect: false, zoom: false, showLabels: false, label: 'diffExtreme' }
};

/** Пауза дольше этого времени (сек) — партия не засчитывается. */
export const MAX_PAUSE_SECONDS = 60;

/** Задержка перед следующим вопросом после ответа (мс). */
export const ANSWER_COOLDOWN_MS = 1500;

/** Страны, слишком маленькие для режима «найди на карте». */
export const MAP_EXCLUDED_COUNTRIES = ['Сан-Марино', 'Андорра', 'Ватикан', 'Монако', 'Лихтенштейн'];

/** Буквы классов и классы, которых нет в школе. */
export const CLASS_LETTERS = ['А', 'Б', 'В', 'Г', 'Д', 'И'];
export const DISABLED_CLASSES = ['9-А', '9-Г'];

export const CONTINENT_VIEWS = {
    europe:        { center: [50, 15],   zoom: 4 },
    asia:          { center: [35, 90],   zoom: 3 },
    africa:        { center: [0, 20],    zoom: 3 },
    north_america: { center: [40, -100], zoom: 3 },
    south_america: { center: [-15, -60], zoom: 3 },
    oceania:       { center: [-25, 135], zoom: 4 }
};

export const MUSIC_TRACKS = ['assets/music/BgMusic1.mp3', 'assets/music/BgMusic2.mp3'];
export const MUSIC_VOLUME = 0.15;

export const THE_MOST_QUESTIONS = [
    { id: 'AS1', question: 'Самая высокая гора в мире', answer: 'Эверест', fact: 'Высота 8849 м. Находится в Гималаях.' },
    { id: 'AS2', question: 'Самая низкая точка суши', answer: 'Мертвое море', fact: '430 м ниже уровня моря.' },
    { id: 'AF1', question: 'Самая большая жаркая пустыня', answer: 'Сахара', fact: 'Площадь около 9.2 млн км².' },
    { id: 'SA1', question: 'Самая полноводная река', answer: 'Амазонка', fact: 'Бассейн охватывает 7 млн км².' },
    { id: 'AF2', question: 'Самая длинная река', answer: 'Нил', fact: 'Длина около 6650 км.' },
    { id: 'SA2', question: 'Самый высокий водопад', answer: 'Анхель', fact: 'Высота 979 м (Венесуэла).' },
    { id: 'W4', question: 'Самое высокое здание', answer: 'Бурдж Халифа', fact: 'Высота 828 м (Дубай).' },
    { id: 'W3', question: 'Самая маленькая страна', answer: 'Ватикан', fact: 'Площадь всего 0.49 км².' },
    { id: 'W1', question: 'Самая большая страна', answer: 'Россия', fact: 'Площадь 17.1 млн км².' },
    { id: 'AS3', question: 'Самое глубокое озеро', answer: 'Байкал', fact: 'Глубина 1642 м.' },
    { id: 'W5', question: 'Самое большое озеро (по площади)', answer: 'Каспийское море', fact: 'Площадь 371 000 км².' },
    { id: 'NA1', question: 'Самый большой остров', answer: 'Гренландия', fact: 'Площадь 2.16 млн км².' },
    { id: 'W7', question: 'Самый населенный город', answer: 'Токио', fact: 'Население агломерации > 37 млн.' },
    { id: 'W1_old', question: 'Самое глубокое место океана', answer: 'Марианская впадина', fact: 'Глубина около 11 000 м.' },
    { id: 'W3_old', question: 'Самое холодное место на Земле', answer: 'Станция Восток', fact: 'Рекорд: -89.2°C (Антарктида).' },
    { id: 'SA4', question: 'Самое сухое место (не полярное)', answer: 'Атакама', fact: 'В некоторых местах дождей не было столетиями.' },
    { id: 'SA17', question: 'Точка, наиболее удаленная от центра Земли', answer: 'Чимборасо', fact: 'Из-за выпуклости Земли выше Эвереста.' },
    { id: 'OC3', question: 'Самая высокая гора от основания', answer: 'Мауна-Кеа', fact: 'Более 10 000 м от дна океана.' },
    { id: 'W5_2', question: 'Самый холодный населенный пункт', answer: 'Оймякон', fact: 'Температуры опускаются ниже -60°C.' },
    { id: 'SA20', question: 'Самый высокогорный город', answer: 'Ла-Ринконада', fact: 'Высота 5100 м (Перу).' },
    { id: 'AF3', question: 'Самый высокий вулкан Африки', answer: 'Килиманджаро', fact: '5895 м над уровнем моря.' },
    { id: 'NA22', question: 'Самое объёмное дерево', answer: 'Генерал Шерман', fact: 'Секвойядендрон в Калифорнии.' },
    { id: 'NA3', question: 'Самый глубокий каньон', answer: 'Гранд-Каньон', fact: 'Глубина до 1800 м.' },
    { id: 'OC1', question: 'Самый большой коралловый риф', answer: 'Большой Барьерный риф', fact: 'Длина более 2500 км.' },
    { id: 'OC5', question: 'Самый изолированный архипелаг', answer: 'Гавайи', fact: 'В центре Тихого океана.' },
    { id: 'AF26', question: 'Одно из самых жарких мест', answer: 'Эль-Азизия', fact: 'Регистрировалось +58°C.' },
    { id: 'SA5', question: 'Самое высокогорное судоходное озеро', answer: 'Титикака', fact: 'Высота 3812 м.' },
    { id: 'AF4', question: 'Самый широкий водопад', answer: 'Водопад Виктория', fact: 'Ширина около 1700 м.' },
    { id: 'SA29', question: 'Самый большой солончак', answer: 'Салар-де-Уюни', fact: 'Более 10 000 км² соли.' },
    { id: 'NA30', question: 'Первый национальный парк', answer: 'Йеллоустоун', fact: 'Основан в 1872 году.' }
];
