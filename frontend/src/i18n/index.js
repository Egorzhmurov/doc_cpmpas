export const languageKey = "doccompass.language";
export const locales = { ru: "ru-RU", uk: "uk-UA", en: "en-US" };

export function resolveLanguage(saved, browserLanguage) {
  if (Object.hasOwn(locales, saved)) return saved;
  const primary = (browserLanguage || "").toLowerCase().split("-")[0];
  return Object.hasOwn(locales, primary) ? primary : "en";
}

export const messages = {
  ru: {
    language: "Язык", compass: "Компас Документации", loaded: "Документ загружен", demo: "Демонстрация", workspace: "Рабочее пространство",
    search: "Поиск по темам", clearSearch: "Очистить поиск", documentation: "Документация", documentTopics: "Темы документа", noTopicsFound: "Темы не найдены",
    yourSpace: "Ваше пространство", currentDocument: "Текущий документ", exampleDocument: "Пример документа", urlPlaceholder: "Введите ссылку на документацию (например, https://expressjs.com/...)", urlLabel: "Ссылка на документацию",
    analyzing: "Анализ...", analyze: "Разведать", analyzingNotice: "Изучаем документ и строим карту. Это может занять некоторое время.", invalidUrl: "Введите корректную ссылку, начинающуюся с http:// или https://.",
    exampleMap: "ПРИМЕР КАРТЫ", topics: "тем", graphLabel: "Карта тем документа", noGraph: "В ответе нет тем. Попробуйте другую ссылку.", connections: "связей", zoomHint: "Прокрутите для масштабирования",
    context: "Контекст", noTopic: "тема не выбрана", contextHint: "Вопросы по краткому описанию темы", loadFirst: "Загрузите документ, чтобы задать вопрос", noSummary: "Краткое описание отсутствует.",
    assistantAnswer: "Ответ ассистента", answerNote: "Ответ основан на кратком описании темы, а не на полном тексте документа.", stopRecording: "Остановить запись", dictate: "Продиктовать вопрос", recognitionUnsupported: "Распознавание речи не поддерживается",
    listening: "Слушаю...", questionPlaceholder: "Спросите что-нибудь об этой теме...", questionLabel: "Вопрос по теме", sendQuestion: "Отправить вопрос", listeningQuestion: "Слушаю ваш вопрос...", thinking: "Ассистент готовит ответ...",
    voiceUnavailable: "Голосовой ввод недоступен в этом браузере", voiceHint: "Можно ввести вопрос или продиктовать", stop: "Остановить", speak: "Озвучить ответ",
    roadmap: "Дорожная карта", learning: "Изучение", favorites: "Избранное", roadmapDescription: "Отмечайте изученные темы. Порядок соответствует ответу анализа.",
    unmark: "Снять отметку", markStudied: "Отметить изученной", topic: "Тема документа", removeFavorite: "Убрать из избранного", addFavorite: "Добавить в избранное", noTopics: "Здесь пока нет тем.",
    openSource: "Открыть тему в источнике", progressNote: "Прогресс хранится только до загрузки другого документа или обновления страницы.",
    recognitionError: "Не удалось распознать речь", microphoneError: "Не удалось запустить микрофон.", speechError: "Не удалось озвучить ответ.",
    networkError: "Не удалось подключиться к серверу. Проверьте, запущен ли backend.", invalidResponse: "Сервер вернул некорректный ответ.", invalidGraph: "Сервер вернул некорректный граф.", invalidConnections: "Сервер вернул повторяющиеся темы или некорректные связи.", emptyAnswer: "Сервер вернул пустой ответ.", serverError: "Ошибка сервера",
    controls: "Управление картой", zoomIn: "Увеличить", zoomOut: "Уменьшить", fitView: "Показать всю карту", nodeDescription: "Выберите тему для просмотра сведений.", edgeDescription: "Связь между темами.",
  },
  uk: {
    language: "Мова", compass: "Компас документації", loaded: "Документ завантажено", demo: "Демонстрація", workspace: "Робочий простір",
    search: "Пошук за темами", clearSearch: "Очистити пошук", documentation: "Документація", documentTopics: "Теми документа", noTopicsFound: "Тем не знайдено",
    yourSpace: "Ваш простір", currentDocument: "Поточний документ", exampleDocument: "Приклад документа", urlPlaceholder: "Введіть посилання на документацію (наприклад, https://expressjs.com/...)", urlLabel: "Посилання на документацію",
    analyzing: "Аналіз...", analyze: "Дослідити", analyzingNotice: "Вивчаємо документ і будуємо мапу. Це може зайняти деякий час.", invalidUrl: "Введіть коректне посилання, що починається з http:// або https://.",
    exampleMap: "ПРИКЛАД МАПИ", topics: "тем", graphLabel: "Мапа тем документа", noGraph: "У відповіді немає тем. Спробуйте інше посилання.", connections: "зв’язків", zoomHint: "Прокрутіть для масштабування",
    context: "Контекст", noTopic: "тему не обрано", contextHint: "Запитання за коротким описом теми", loadFirst: "Завантажте документ, щоб поставити запитання", noSummary: "Короткий опис відсутній.",
    assistantAnswer: "Відповідь асистента", answerNote: "Відповідь ґрунтується на короткому описі теми, а не на повному тексті документа.", stopRecording: "Зупинити запис", dictate: "Продиктувати запитання", recognitionUnsupported: "Розпізнавання мовлення не підтримується",
    listening: "Слухаю...", questionPlaceholder: "Запитайте щось про цю тему...", questionLabel: "Запитання за темою", sendQuestion: "Надіслати запитання", listeningQuestion: "Слухаю ваше запитання...", thinking: "Асистент готує відповідь...",
    voiceUnavailable: "Голосове введення недоступне в цьому браузері", voiceHint: "Можна ввести запитання або продиктувати", stop: "Зупинити", speak: "Озвучити відповідь",
    roadmap: "Дорожня карта", learning: "Вивчення", favorites: "Обране", roadmapDescription: "Позначайте вивчені теми. Порядок відповідає результату аналізу.",
    unmark: "Зняти позначку", markStudied: "Позначити вивченою", topic: "Тема документа", removeFavorite: "Видалити з обраного", addFavorite: "Додати до обраного", noTopics: "Тут поки немає тем.",
    openSource: "Відкрити тему в джерелі", progressNote: "Прогрес зберігається лише до завантаження іншого документа або оновлення сторінки.",
    recognitionError: "Не вдалося розпізнати мовлення", microphoneError: "Не вдалося запустити мікрофон.", speechError: "Не вдалося озвучити відповідь.",
    networkError: "Не вдалося підключитися до сервера. Перевірте, чи запущено backend.", invalidResponse: "Сервер повернув некоректну відповідь.", invalidGraph: "Сервер повернув некоректний граф.", invalidConnections: "Сервер повернув повторювані теми або некоректні зв’язки.", emptyAnswer: "Сервер повернув порожню відповідь.", serverError: "Помилка сервера",
    controls: "Керування мапою", zoomIn: "Збільшити", zoomOut: "Зменшити", fitView: "Показати всю мапу", nodeDescription: "Виберіть тему, щоб переглянути відомості.", edgeDescription: "Зв’язок між темами.",
  },
  en: {
    language: "Language", compass: "Documentation Compass", loaded: "Document loaded", demo: "Demo", workspace: "Workspace",
    search: "Search topics", clearSearch: "Clear search", documentation: "Documentation", documentTopics: "Document topics", noTopicsFound: "No topics found",
    yourSpace: "Your workspace", currentDocument: "Current document", exampleDocument: "Example document", urlPlaceholder: "Enter a documentation URL (e.g. https://expressjs.com/...)", urlLabel: "Documentation URL",
    analyzing: "Analyzing...", analyze: "Explore", analyzingNotice: "Reading the document and building your map. This may take a moment.", invalidUrl: "Enter a valid URL starting with http:// or https://.",
    exampleMap: "EXAMPLE MAP", topics: "topics", graphLabel: "Document topic map", noGraph: "No topics were returned. Try another URL.", connections: "connections", zoomHint: "Scroll to zoom",
    context: "Context", noTopic: "no topic selected", contextHint: "Questions use the topic summary", loadFirst: "Load a document to ask a question", noSummary: "No summary is available.",
    assistantAnswer: "Assistant answer", answerNote: "The answer is based on the topic summary, not the full document.", stopRecording: "Stop recording", dictate: "Dictate a question", recognitionUnsupported: "Speech recognition is not supported",
    listening: "Listening...", questionPlaceholder: "Ask something about this topic...", questionLabel: "Question about the topic", sendQuestion: "Send question", listeningQuestion: "Listening to your question...", thinking: "The assistant is preparing an answer...",
    voiceUnavailable: "Voice input is unavailable in this browser", voiceHint: "Type or dictate your question", stop: "Stop", speak: "Read answer aloud",
    roadmap: "Roadmap", learning: "Learning", favorites: "Favorites", roadmapDescription: "Mark topics as studied. The order follows the analysis response.",
    unmark: "Mark as not studied", markStudied: "Mark as studied", topic: "Document topic", removeFavorite: "Remove from favorites", addFavorite: "Add to favorites", noTopics: "No topics here yet.",
    openSource: "Open topic in source", progressNote: "Progress lasts until you load another document or refresh the page.",
    recognitionError: "Could not recognize speech", microphoneError: "Could not start the microphone.", speechError: "Could not read the answer aloud.",
    networkError: "Could not reach the server. Make sure the backend is running.", invalidResponse: "The server returned an invalid response.", invalidGraph: "The server returned an invalid graph.", invalidConnections: "The server returned duplicate topics or invalid connections.", emptyAnswer: "The server returned an empty answer.", serverError: "Server error",
    controls: "Map controls", zoomIn: "Zoom in", zoomOut: "Zoom out", fitView: "Fit map", nodeDescription: "Select a topic to view its details.", edgeDescription: "Connection between topics.",
  },
};

const demoText = {
  ru: [
    ["Model Context Protocol", "Пример карты документации. Введите ссылку, чтобы построить карту по вашему документу."],
    ["Архитектура", "Как устроены компоненты и связи между ними."], ["Серверы", "Серверы предоставляют доступные возможности клиентам."],
    ["Инструменты (Tools)", "Инструменты позволяют вызывать функции, предоставляемые сервером."], ["Ресурсы", "Ресурсы предоставляют контекст и данные."],
    ["Валидация", "Проверка входных данных помогает обеспечить корректность вызовов."], ["Клиенты", "Клиенты подключаются к серверам и используют их возможности."],
    ["Примеры", "Практические примеры применения протокола."], ["Начало работы", "Базовые шаги настройки проекта."],
  ],
  uk: [
    ["Model Context Protocol", "Приклад мапи документації. Введіть посилання, щоб побудувати мапу вашого документа."],
    ["Архітектура", "Як влаштовані компоненти та зв’язки між ними."], ["Сервери", "Сервери надають доступні можливості клієнтам."],
    ["Інструменти (Tools)", "Інструменти дозволяють викликати функції, надані сервером."], ["Ресурси", "Ресурси надають контекст і дані."],
    ["Валідація", "Перевірка вхідних даних допомагає забезпечити коректність викликів."], ["Клієнти", "Клієнти підключаються до серверів та використовують їхні можливості."],
    ["Приклади", "Практичні приклади використання протоколу."], ["Початок роботи", "Базові кроки налаштування проєкту."],
  ],
  en: [
    ["Model Context Protocol", "Example documentation map. Enter a URL to map your own document."],
    ["Architecture", "How the components and their connections are organized."], ["Servers", "Servers provide capabilities to clients."],
    ["Tools", "Tools let clients call functions provided by a server."], ["Resources", "Resources provide context and data."],
    ["Validation", "Input validation helps ensure calls are correct."], ["Clients", "Clients connect to servers and use their capabilities."],
    ["Examples", "Practical examples of using the protocol."], ["Getting started", "Basic steps for setting up a project."],
  ],
};

export function makeDemo(language) {
  const ids = ["mcp", "architecture", "servers", "tools", "resources", "validation", "clients", "examples", "setup"];
  return {
    title: "Model Context Protocol",
    nodes: demoText[language].map(([label, summary], index) => ({ id: ids[index], label, summary, anchor: null })),
    edges: ids.slice(1).map((id) => ({ source: "mcp", target: id })),
  };
}
