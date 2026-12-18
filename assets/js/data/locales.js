// Тексты интерфейса (русский язык).

const RU = {
    gameTitle: 'Юный Навигатор',
    gameSubtitle: 'Исследуй мир, ставь рекорды.',
    guest: 'Гость',

    // Меню
    startGame: 'ИГРАТЬ',
    quickStart: 'БЫСТРЫЙ СТАРТ',
    noQuickStart: 'Нет сохранённой игры',
    statsTitle: 'СТАТИСТИКА',
    aboutUs: 'О НАС',
    aboutUsTitle: 'О НАС',
    back: 'Назад',
    musicOn: 'Музыка включена',
    musicOff: 'Музыка выключена',

    // Авторизация
    loginTitle: 'Вход',
    registerTitle: 'Регистрация',
    nickname: 'Имя',
    login: 'Логин',
    password: 'Пароль',
    confirmPassword: 'Повторите пароль',
    loginAction: 'Войти',
    registerAction: 'Зарегистрироваться',
    noAccount: 'Нет аккаунта?',
    registerLink: 'Зарегистрироваться',
    playAsGuest: 'Играть как гость',
    continueAsGuest: 'Продолжить как гость',
    haveAccount: 'Уже есть аккаунт?',
    profile: 'Профиль',
    loginOrRegister: 'Войти или зарегистрироваться',
    authDisabled: 'Вход сейчас недоступен: на сервере выключен вход по логину. Сообщите администратору.',
    registerDisabled: 'Регистрация сейчас недоступна. Сообщите администратору.',
    emailNotConfirmed: 'Аккаунт создан, но не активирован: на сервере включено подтверждение почты. Сообщите администратору.',
    tooManyAttempts: 'Слишком много попыток. Подождите минуту.',
    class: 'Класс',
    fillAllFields: 'Заполните все поля',
    loginFailed: 'Неверный логин или пароль.',
    connectionError: 'Ошибка подключения. Попробуйте позже.',
    loginSuccess: 'Вход выполнен!',
    welcome: 'Добро пожаловать!',
    loginFormatError: 'Логин: 3–30 символов, латинские буквы, цифры и _',
    nicknameFormatError: 'Имя: 2–30 символов, без символов < > " \' & \\ `',
    passwordTooShort: 'Пароль должен быть не короче 6 символов',
    passwordMismatch: 'Пароли не совпадают',
    classRequired: 'Укажите класс и букву',
    loginTaken: 'Такой логин уже занят',
    registerSuccess: 'Регистрация успешна!',
    loggedOut: 'Вы вышли из аккаунта',
    logoutConfirm: 'Выйти из аккаунта?',
    accountBanned: 'Ваш аккаунт заблокирован администратором.',

    // Статистика
    totalGames: 'Всего игр',
    totalCorrect: 'Всего верно',
    totalWrong: 'Всего неверно',
    totalTime: 'Время в игре',
    statRecord: 'Рекорд',
    regionSuccess: 'Успешность по регионам',
    region: 'Регион',
    success: 'Успех',
    noData: 'Нет данных',
    guestStatsNote: 'Статистика гостя хранится только на этом устройстве.',

    // Настройки игры
    gameSettingsTitle: 'НОВАЯ ИГРА',
    gameContinents: 'РЕГИОНЫ',
    startGameAction: 'ПОЕХАЛИ!',
    selectContinent: 'Выберите хотя бы один регион!',
    europe: 'Европа',
    asia: 'Азия',
    africa: 'Африка',
    north_america: 'Сев. Америка',
    south_america: 'Юж. Америка',
    oceania: 'Океания',

    gameMode: 'РЕЖИМ',
    modeCapitalByCountry: 'Угадай столицу',
    descCapitalByCountry: 'Выбери столицу по стране',
    modeCountryByCapital: 'Найти на карте',
    descCountryByCapital: 'Укажи страну на карте по столице',
    modeCountryByCapitalText: 'Угадай страну',
    descCountryByCapitalText: 'Выбери страну по столице',
    modeTheMost: 'Самый-самый',
    descTheMost: 'Найди рекордсмена на карте',

    questions: 'ВОПРОСЫ',
    timer: 'ТАЙМЕР',
    quick: 'Быстро',
    short: 'Коротко',
    medium: 'Средне',
    long: 'Длинно',
    all: 'Все',

    difficulty: 'СЛОЖНОСТЬ',
    diffEasy: 'Легко',
    diffNormal: 'Нормально',
    diffHard: 'Сложно',
    diffExtreme: 'Экстрим',

    // Игра
    skipQuestion: 'Пропустить вопрос',
    guessCapital: 'Столица этой страны?',
    findCountry: 'Где находится {capital}?',
    guessCountry: 'Чья это столица?',
    clickOnCountry: 'найдите эту страну на карте',
    in: 'регион:',
    correct: 'Верно!',
    wrong: 'Ошибка!',
    correctAnswer: '{capital} — столица страны {country}',
    timeOut: 'Время вышло!',
    errorGeneric: 'Ошибка запуска игры. Попробуйте ещё раз.',

    // Пауза и итоги
    pauseTitle: 'ПАУЗА',
    resume: 'ПРОДОЛЖИТЬ',
    restart: 'ЗАНОВО',
    mainMenu: 'МЕНЮ',
    score: 'Очки',
    timePlayed: 'Время',
    progress: 'Прогресс',
    pauseTime: 'Время в паузе',
    pauseStatus: 'Статус',
    pauseCounted: 'Засчитывается',
    pauseNotCounted: 'Не засчитывается',
    pauseExceeded: 'Статистика не засчитывается: слишком долгая пауза',
    gameNotCounted: 'Игра не засчитана: превышено время в паузе',

    resultsTitle: 'ФИНАЛ',
    correctAnswers: 'Верно',
    wrongAnswers: 'Ошибки',
    time: 'Время',
    playAgain: 'ЕЩЁ РАЗ',
    perfectResult: 'Гениально! 🏆',
    greatResult: 'Отлично! 🔥',
    goodResult: 'Неплохо! 👍',
    tryAgain: 'Тренируйся! 🔄',
    resultSaved: 'Результат сохранён!',
    resultSaveError: 'Не удалось сохранить результат',

    // Обратная связь
    feedbackTitle: 'Обратная связь',
    feedbackDesc: 'Нашли баг или есть идея? Напишите нам!',
    send: 'Отправить',
    messagePlaceholder: 'Ваше сообщение...',
    messageTooShort: 'Сообщение слишком короткое (минимум 5 символов)',
    messageSent: 'Спасибо! Ваш отзыв отправлен.',
    feedbackLoginReq: 'Войдите, чтобы оставить отзыв',
    sendErrorPrefix: 'Ошибка отправки: ',

    // Таблица лидеров и история
    globalLeaderboard: 'Таблица лидеров',
    leaderboardLoginReq: 'Войдите, чтобы увидеть таблицу лидеров',
    player: 'Игрок',
    games: 'Игр',
    record: 'Рекорд',
    historyTitle: 'ИСТОРИЯ ИГР',
    historyEmpty: 'История пуста',
    loadError: 'Ошибка загрузки',

    // О нас
    founders: 'Основатель',
    foundersText: 'Хашимов Умар 9В',
    programmers: 'Программисты',
    programmersText: 'Муродходжаев Муслим 9В\nЛаптев Егор 9В\nАсходжаев Саидамир 9Д',
    betaTesters: 'Бета-тестеры',
    betaTestersText: 'Нозимов Абдурахмон 9В\nМухаммад Али 9В\nАбраров Артур 8А',
    specialThanks: 'Отдельное спасибо',
    specialThanksText: 'Незаметдинов Гайрат'
};

/** Текст по ключу; {name} в тексте заменяется значениями из vars. */
export function t(key, vars = null) {
    let text = RU[key] ?? key;
    if (vars) {
        for (const [k, v] of Object.entries(vars)) text = text.replaceAll(`{${k}}`, v);
    }
    return text;
}
