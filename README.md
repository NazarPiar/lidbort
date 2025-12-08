# ЛидБорт

Рабочая база предприятий для отдела продаж: таблица лидов, фильтры по отраслям и городам, воронка обзвона, заметки менеджера и экспорт выборки в CSV.

Интерфейс написан на чистом JavaScript без фреймворков и сборки — страница открывается как статический файл, состояние хранится в localStorage, отметки синхронизируются между менеджерами через серверную функцию.

---

## Возможности

- Таблица лидов с поиском по названию, почте, телефону, городу и описанию.
- Фильтры: отрасль, город, регион, приоритет A/B/C, «только топ».
- Воронка обзвона: новый, не дозвонился, перезвонить, разговор, интерес, отказ.
- Заметки и дата обратного звонка по каждому лиду.
- Экспорт текущей выборки в CSV.
- Мобильная версия: карточки, выдвижные панели, крупные кнопки действий.
- Индикатор синхронизации: сохранено, ожидание, офлайн — с повторными попытками.

## Стек

- Vanilla JS (ES5-совместимый), HTML, CSS — без зависимостей и сборки.
- Серверная часть: Edge Function на Deno + KV-хранилище для общих отметок.
- Шрифт Manrope локально, иконки — встроенный SVG-спрайт.

## Структура

```
index.html            разметка, SVG-спрайт, подключение стилей и скрипта
app.js                состояние, фильтры, рендер, воронка, экспорт, синхронизация
styles.css            оформление, адаптив, тёмная тема
data.js               демонстрационная база предприятий
functions/routes.mjs  обработчик отметок: чтение, запись, валидация
tools/serve.js        локальный статический сервер
tools/verify.js       CDP-проверка страницы и снятие скриншотов
```

## Синхронизация отметок

Каждое изменение сразу пишется в localStorage и попадает в очередь отправки. Отправка идёт с `keepalive`, при ошибке — повтор с увеличивающейся паузой. Если менеджер закрыл вкладку, несохранённая отметка остаётся в очереди и уходит при следующем открытии.

```javascript
function flushMark(id) {
    clearTimeout(flushTimers[id]);
    if (!dirty[id]) return;
    var st = getState(id);
    var stamp = st.updated;
    fetch(MARKS_API, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
            leadId: id,
            status: st.status,
            note: st.note,
            callback: st.callback,
            author: getAuthor().trim()
        }),
        keepalive: true
    }).then(function(res) {
        if (!res.ok) throw new Error("mark_save_failed");
        return res.json();
    }).then(function() {
        if (progress[id] && progress[id].updated === stamp) {
            delete dirty[id];
            saveDirty();
        }
        if (Object.keys(dirty).length) {
            setSync("pending");
            scheduleSyncRetry();
        } else {
            setSync("saved", Date.now());
        }
    }).catch(function() {
        setSync("offline");
        scheduleSyncRetry();
    });
}
```

## Запуск

```bash
node tools/serve.js
```

Откройте `http://127.0.0.1:4173`.

## Данные

В репозитории демонстрационная база: названия компаний, телефоны и адреса вымышлены, домены — `example.com`. Формат записи совпадает с рабочим, поэтому базу можно заменить своим файлом `data.js`.

## Скриншоты

![Десктоп](screenshots/desktop.png)
![Мобильная версия](screenshots/mobile.png)
