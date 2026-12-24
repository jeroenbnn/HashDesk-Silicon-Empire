# HashDesk: Silicon Empire — Cross-Platform Monorepo

Gegenereerd door **HashDesk: Silicon Empire — Complete Game & Animation Studio**.

## Structuur
- `shared/GAME_BIBLE.md` — Volledige product-, compliance- en API-specificatie.
- `shared/game_config.json` — Centrale economie-, miner-, shortlink- en Treasury-instellingen.
- `backend/` — NestJS + Prisma + Redis + Lightning API (100% server-authoritative).
- `admin-web/` — Next.js Online Admin Paneel & Publiek Web Shortlink Portal.
- `game-client/` — Flutter + Flame Universal App (macOS arm64+x86_64, iOS, iPadOS, Android).

## Snelstart
```bash
docker compose up -d
cd backend && npm install && npx prisma migrate dev
cd ../admin-web && npm install && npm run dev
cd ../game-client && flutter pub get && flutter run -d macos
```
