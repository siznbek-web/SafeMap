<div align="center">

<img src="public/icons/icon-192.png" width="96" alt="SafeMap AI">

# SafeMap AI

**Вся безопасность города на одной карте.**
Платформа общественной безопасности Узбекистана: жители, патрульные экипажи и кол-центр 102 работают на одной живой карте.

[![Демо](https://img.shields.io/badge/%D0%B4%D0%B5%D0%BC%D0%BE-%D0%BE%D1%82%D0%BA%D1%80%D1%8B%D1%82%D1%8C-2563eb?style=for-the-badge)](https://safemap-ai.onrender.com)
![React 19](https://img.shields.io/badge/React-19-61dafb?style=for-the-badge&logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?style=for-the-badge&logo=typescript&logoColor=white)
![Firebase](https://img.shields.io/badge/Firebase-Firestore-ffca28?style=for-the-badge&logo=firebase&logoColor=black)
![Gemini](https://img.shields.io/badge/AI-Gemini-8e75b2?style=for-the-badge&logo=googlegemini&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-ready-5a0fc8?style=for-the-badge&logo=pwa&logoColor=white)

Хакатон «Общественная безопасность 2026», направление «Общественная безопасность»

<img src="docs/screenshots/hero.jpg" alt="Главная страница SafeMap AI" width="900">

</div>

## Демо

**Сайт:** https://safemap-ai.onrender.com (бесплатный хостинг: первое открытие после простоя занимает до минуты) · **Код:** https://github.com/siznbek-web/SafeMap

На главной странице можно войти без регистрации в роли гражданина, офицера или оператора кол-центра 102.

## Скриншоты

| Кол-центр 102: назначение экипажа | Гражданин: сообщить и позвонить 102 |
|---|---|
| <img src="docs/screenshots/dispatch_map.jpg" alt="Карта кол-центра"> | <img src="docs/screenshots/citizen.jpg" alt="Кабинет гражданина"> |
| **Безопасный маршрут А → Б** | **SOS с геолокацией** |
| <img src="docs/screenshots/route.jpg" alt="Безопасный маршрут"> | <img src="docs/screenshots/sos.jpg" alt="SOS"> |
| **ИИ-прогноз рисков** | **Экономический эффект (ROI)** |
| <img src="docs/screenshots/analytics.jpg" alt="ИИ-аналитика"> | <img src="docs/screenshots/roi.jpg" alt="ROI"> |

<p align="center">
  <img src="docs/screenshots/mobile.jpg" width="260" alt="Мобильная версия">
  &nbsp;&nbsp;
  <img src="docs/screenshots/mobile_map.jpg" width="260" alt="Карта на телефоне">
</p>

## Что умеет

| Роль | Возможности |
|---|---|
| **Гражданин** | Отметить точку на карте и сообщить о проблеме (с фото, анонимно), SOS с геолокацией и звонком 102, безопасный маршрут А→Б в обход зон риска, отслеживание статуса своего обращения |
| **Офицер** | Карта своей области, задания от кол-центра, подтверждение выезда и закрытие задания |
| **Кол-центр 102** | Вся страна (14 регионов), назначение ближайшего свободного экипажа с расчётом времени прибытия, управление патрулями, ИИ-прогноз рисков на +24 ч / +7 дней, расчёт экономического эффекта (ROI) |

Дополнительно:
- **PWA**: устанавливается на телефон, ярлыки «SOS 102» и «Сообщить» на иконке, офлайн-страница с кнопками 102 / 112 / 103 / 101.
- **Двуязычный интерфейс**: русский и узбекский.
- **Доступность**: клавиатурная навигация, видимый фокус, ссылка «Перейти к входу», учёт `prefers-reduced-motion`.

## Стек

React 19, TypeScript, Vite 8, Tailwind CSS 4, Express + WebSocket, Firebase (Auth + Firestore), Google Maps Platform, Gemini API.

## Запуск

```bash
npm install
cp .env.example .env.local   # заполните ключи
npm run dev                  # http://localhost:3000
```

Продакшн:

```bash
npm run build
npm start
```

Тесты и проверка типов:

```bash
npm test        # 25 тестов: логика рисков, маршрутов, прогноза, ROI и модуль безопасности
npm run lint    # tsc --noEmit
```

### Переменные окружения

| Переменная | Назначение |
|---|---|
| `GEMINI_API_KEY` | ИИ-аналитика (только на сервере) |
| `VITE_GOOGLE_MAPS_API_KEY` | Карта в браузере (ограничьте по HTTP referrer) |
| `STAFF_ACCESS_CODE` | Код, который дежурная часть выдаёт офицерам и операторам для регистрации. Пусто: регистрация служебных ролей отключена |
| `ADMIN_API_TOKEN` | Bearer-токен (не короче 24 символов) для служебного REST API. Пусто: API отключён |
| `VITE_ADMIN_EMAIL` | E-mail главного администратора (вход через Google). Тот же адрес укажите в `firestore.rules` вместо `admin@example.com` |


## Развёртывание

Сайту нужен сервер (Express + WebSocket для живых обновлений, загрузка фото, запросы к Gemini), поэтому он размещается как Node-сервис, а не как статическая страница.

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/siznbek-web/SafeMap)

В репозитории есть [`render.yaml`](render.yaml) для бесплатного тарифа [Render](https://render.com): **New → Blueprint →** выбрать этот репозиторий и заполнить ключи. Сборка: `npm ci --include=dev && npm run build`, запуск: `npm start`.

## Безопасность

Подробная модель угроз описана в [`security_spec.md`](security_spec.md).

- **Firestore Rules**: изменять статусы, назначать патрули и публиковать оповещения могут только подтверждённые администраторы. Контакты заявителя хранятся в закрытой подколлекции, координаты проверяются по границам Узбекистана.
- **Сервер** (`server/security.ts`):
  - служебные REST-эндпоинты (`PATCH/DELETE /api/incidents`, `/dispatch`, `/api/patrols`) требуют `ADMIN_API_TOKEN` и при его отсутствии отключены;
  - ограничение частоты запросов по IP: общее, на создание обращений, загрузку фото, вход сотрудников и ИИ-анализ (3 в минуту + кэш на 45 секунд, чтобы не расходовать квоту Gemini);
  - телефоны заявителей вырезаются из `/api/state` и всех WebSocket-рассылок;
  - заголовки `nosniff`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, HSTS в продакшене; размер WebSocket-сообщений ограничен;
  - сравнение токенов и кодов в постоянное время (`timingSafeEqual`).
- **Роли**: офицер и оператор кол-центра регистрируются только со служебным кодом, который проверяет сервер. Демо-профили для жюри помечены отдельно.

## Структура

```
server.ts                 Express + WebSocket, REST API
server/security.ts        заголовки, лимиты, токены, удаление PII
server/ai.ts              Gemini: сводка и рекомендации
src/components/           экраны (LandingPage, SafetyMapView, SafeRouteView, AnalyticsView…)
src/utils/                чистая логика с тестами: риски, маршруты, прогноз, ROI
src/hooks/                Firestore и WebSocket
firestore.rules           правила доступа к БД
public/                   PWA: manifest, service worker, иконки, офлайн-страница
```

## Важно

Это прототип. Он не заменяет экстренные службы: при угрозе жизни звоните **102** (полиция), **112**, **103** (скорая), **101** (пожарная).
