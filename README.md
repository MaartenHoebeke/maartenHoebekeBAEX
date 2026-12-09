# DC Access — Datacenter Toegangsbadge Beheer

Fullstack webapplicatie voor het beheer en de realtime verificatie van toegangsbadges in een multi-tenant datacenteromgeving.

---

## Architectuur

De applicatie bestaat uit twee onderdelen:

1. **`api/` — REST API & WebSocket server (Node.js + Express + `ws` + MySQL)**
   - Draait standaard op poort `3000` (configureerbaar via `api/.env`).
   - Voorziet zowel het beheerportaal als fysieke entry point scanners van toegangsdata.
   - Verbindt met **MySQL** via `mysql2/promise` op basis van [`schema.sql`](api/sql/schema.sql) en [`seed.sql`](api/sql/seed.sql). Bij de eerste start wordt de database automatisch aangemaakt en geseed als de `users`-tabel leeg is.
2. **`app/` — Frontend (Angular 22 Standalone + Signals)**
   - Draait standaard op `http://localhost:4200` en proxiet `/api` en `/ws` via [`proxy.conf.json`](app/src/proxy.conf.json).
   - Gebouwd **volledig zonder RxJS** (`fetch()` + `async/await` + Angular `signal()`, `computed()`, `effect()`).
   - Slaat JWT-tokens uitsluitend op in `sessionStorage` (`dc_access_token`).
   - Houdt alle schermen realtime up-to-date via **WebSockets zonder harde pagina-refresh**.

---

## Opstarten (lokaal draaien)

> **Vereisten:** Node.js (v20+ / v22+), npm en lokale MySQL server.

### 1. Lokale MySQL database starten

```bash
mysql.server start
```

Optioneel kan je de SQL-bestanden ook rechtstreeks inspecteren of uitvoeren in [`api/sql/schema.sql`](api/sql/schema.sql) en [`api/sql/seed.sql`](api/sql/seed.sql).

### 2. Omgevingsvariabelen instellen (`api/.env`)

```bash
cp api/.env.example api/.env
```

Pas indien nodig `DB_USER`, `DB_PASSWORD`, `DB_NAME` en de secrets (`JWT_SECRET`, `SCANNER_API_KEY`) aan in `api/.env`. Het `.env`-bestand staat in `.gitignore` en wordt nooit gecommit.

### 3. API opstarten

```bash
cd api
npm install
npm run dev
```

Bij de eerste start maakt de API automatisch het MySQL-schema aan via [`schema.sql`](api/sql/schema.sql) en vult de demodata in als er nog geen gebruikers bestaan.

Handige extra commando's in `api/`:
- `npm run seed` — reset de MySQL-database terug naar de initiële demodata.
- `npm test` — draait de geautomatiseerde integratietests tegen de lokale MySQL-testdatabase.

### 4. Angular Frontend opstarten

Open een tweede terminal:

```bash
cd app
npm install
ng serve
```

Open daarna **`http://localhost:4200`** in de browser.

---

## Login Gegevens

### Hoofdaccounts (Superadmin & Client)

| Rol | E-mailadres | Wachtwoord | Toegang |
| --- | --- | --- | --- |
| **Superadmin** | `superadmin@datacenter.be` | `SuperAdmin123!` | God mode: volledige toegang tot alles (datacenters, zalen, ruimtes, companies, staff, clients, badgeowners, scanner) |
| **Client** (CloudNova NV) | `client@cloudnova.be` | `Client123!` | Beheert eigen langdurige & tijdelijke badgeowners en ruimtetoegang voor CloudNova NV |

### Overige Demo-accounts (per rol)

| Rol | E-mailadres | Wachtwoord | Context |
| --- | --- | --- | --- |
| **NOC Admin** | `noc@datacenter.be` | `NocAdmin123!` | Beheert clients en badgeowners over alle companies |
| **Security** | `security@datacenter.be` | `Security123!` | Alleen-lezen overzicht van badgeowners + Entry Point Scanner |
| **Client 2** (CloudNova NV) | `client2@cloudnova.be` | `Client123!` | Tweede client binnen dezelfde company (CloudNova NV) |
| **Client** (FinSecure BV) | `client@finsecure.be` | `Client123!` | Client-beheerder voor FinSecure BV |
| **Badgeowner** (Langdurig, actief) | `jan.peeters@cloudnova.be` | `Badge123!` | Eigen profiel bewerken + digitale badge & scanlogs bekijken |
| **Badgeowner** (Tijdelijk, actief) | `sara.devries@cloudnova.be` | `Badge123!` | Tijdelijke badge (geldig tot +14 dagen) |
| **Badgeowner** (Tijdelijk, verlopen) | `tom.vermeulen@cloudnova.be` | `Badge123!` | Verlopen tijdelijke badge (`expired`) |
| **Badgeowner** (Geschorst) | `koen.maes@finsecure.be` | `Badge123!` | Geschorste badge (`suspended`) |

> **Fysieke Entry Point Scanner authenticatie:** Deurscanners sturen de header `X-Scanner-Key` mee overeenkomend met `SCANNER_API_KEY` uit `api/.env` (nooit opgeslagen of meegestuurd vanuit de frontend).

---

## REST API Endpoints

Alle beveiligde routes verwachten `Authorization: Bearer <JWT>` in de request header (of `X-Scanner-Key` voor de scanner-endpoints).

| Methode | URL | Request Body / Query | Statuscodes | Rollen / Toegang |
| --- | --- | --- | --- | --- |
| `GET` | `/api/health` | `-` | `200` | Publiek |
| `POST` | `/api/auth/login` | `{ email, password }` | `200`, `400`, `401` | Publiek |
| `GET` | `/api/auth/me` | `-` | `200`, `401` | Elke ingelogde gebruiker |
| `PUT` | `/api/profile` | `{ firstName?, lastName?, email?, phone?, password? }` | `200`, `400`, `401`, `403`, `409` | Elke ingelogde gebruiker (o.a. Badgeowner) |
| `GET` | `/api/companies` | `-` | `200`, `401` | Superadmin, NOC Admin, Security (alles); Client, Badgeowner (eigen company) |
| `POST` | `/api/companies` | `{ name, vatNumber?, contactEmail }` | `201`, `400`, `401`, `403`, `409` | Superadmin |
| `PUT` | `/api/companies/:id` | `{ name?, vatNumber?, contactEmail? }` | `200`, `400`, `401`, `403`, `404`, `409` | Superadmin |
| `DELETE` | `/api/companies/:id` | `-` | `204`, `401`, `403`, `404`, `409` | Superadmin |
| `GET` | `/api/infrastructure` | `-` | `200`, `401` | Superadmin, NOC Admin, Security (alles); Client, Badgeowner (eigen ruimtes) |
| `POST` | `/api/datacenters` | `{ code, name, location }` | `201`, `400`, `401`, `403`, `409` | Superadmin |
| `DELETE` | `/api/datacenters/:id` | `-` | `204`, `401`, `403`, `404`, `409` | Superadmin |
| `POST` | `/api/halls` | `{ datacenterId, name, floor }` | `201`, `400`, `401`, `403`, `404`, `409` | Superadmin |
| `DELETE` | `/api/halls/:id` | `-` | `204`, `401`, `403`, `404`, `409` | Superadmin |
| `GET` | `/api/rooms` | Query: `?companyId=` | `200`, `401` | Superadmin, NOC Admin, Security (alles); Client, Badgeowner (eigen company) |
| `POST` | `/api/rooms` | `{ hallId, companyId, name, rackCount?, securityLevel? }` | `201`, `400`, `401`, `403`, `404` | Superadmin |
| `PUT` | `/api/rooms/:id` | `{ hallId?, companyId?, name?, rackCount?, securityLevel? }` | `200`, `400`, `401`, `403`, `404` | Superadmin |
| `DELETE` | `/api/rooms/:id` | `-` | `204`, `401`, `403`, `404` | Superadmin |
| `GET` | `/api/users` | Query: `?role=` | `200`, `401`, `403` | Superadmin |
| `POST` | `/api/users` | `{ email, password, role, firstName, lastName, phone?, companyId? }` | `201`, `400`, `401`, `403`, `409` | Superadmin |
| `DELETE` | `/api/users/:id` | `-` | `204`, `400`, `401`, `403`, `404` | Superadmin |
| `GET` | `/api/clients` | Query: `?companyId=` | `200`, `401`, `403` | Superadmin, NOC Admin, Client (eigen company) |
| `POST` | `/api/clients` | `{ email, password, firstName, lastName, phone?, companyId }` | `201`, `400`, `401`, `403`, `409` | Superadmin, NOC Admin |
| `PUT` | `/api/clients/:id` | `{ email?, password?, firstName?, lastName?, phone?, companyId? }` | `200`, `400`, `401`, `403`, `404`, `409` | Superadmin, NOC Admin |
| `DELETE` | `/api/clients/:id` | `-` | `204`, `401`, `403`, `404` | Superadmin, NOC Admin |
| `GET` | `/api/badgeowners` | Query: `?companyId=&status=&badgeType=&search=` | `200`, `401`, `403` | Superadmin, NOC Admin, Security (alles); Client (eigen company) |
| `GET` | `/api/badgeowners/:id` | `-` | `200`, `401`, `403`, `404` | Superadmin, NOC Admin, Security, Client (eigen company), Badgeowner (eigen ID) |
| `POST` | `/api/badgeowners` | `{ email, password, firstName, lastName, phone?, companyId?, badgeType, status?, validFrom?, validUntil?, notes?, badgeCode?, roomIds? }` | `201`, `400`, `401`, `403`, `409` | Superadmin, NOC Admin, Client |
| `PUT` | `/api/badgeowners/:id` | `{ email?, password?, firstName?, lastName?, phone?, companyId?, badgeType?, status?, validFrom?, validUntil?, notes?, roomIds? }` | `200`, `400`, `401`, `403`, `404`, `409` | Superadmin, NOC Admin, Client |
| `PATCH` | `/api/badgeowners/:id/status` | `{ status }` (`active` \| `suspended` \| `revoked`) | `200`, `400`, `401`, `403`, `404` | Superadmin, NOC Admin, Client |
| `DELETE` | `/api/badgeowners/:id` | `-` | `204`, `401`, `403`, `404` | Superadmin, NOC Admin, Client |
| `POST` | `/api/scanner/verify` | `{ badgeCode, roomId }` | `200`, `400`, `401`, `403` | Scanner (`X-Scanner-Key`) of Superadmin, NOC Admin, Security |
| `GET` | `/api/scanner/rooms/:roomId/authorized-badges` | `-` | `200`, `401`, `403`, `404` | Scanner (`X-Scanner-Key`) of Superadmin, NOC Admin, Security |
| `GET` | `/api/scanner/logs` | Query: `?limit=` | `200`, `401` | Alle rollen (gefilterd op company of eigen badge) |

---

## Architecturale & Beveiligingsnotities

- **Zero RxJS:** Alle API-calls in `app/src/` lopen via de native `fetch()` API in [`Api`](app/src/app/services/api.ts). Reactieve UI-updates gebeuren uitsluitend met Angular Signals (`signal`, `computed`, `effect`).
- **Dev Proxy:** [`proxy.conf.json`](app/src/proxy.conf.json) proxiet `/api` en `/ws` (WebSockets) transparant door naar de lokale API zonder backend-URLs of secrets in de frontendcode te embedden.
- **Gevoelige gegevens afgeschermd:** Alle databasegegevens, `JWT_SECRET` en `SCANNER_API_KEY` zitten uitsluitend in `api/.env` (uitgesloten via `.gitignore`). WebSocket-verbindingen sturen geen JWT-token in de URL, maar authenticeren via het eerste JSON-bericht (`{ type: 'auth', token }`) in [`Realtime`](app/src/app/services/realtime.ts) en [`realtime.js`](api/src/ws/realtime.js).
- **Session Storage voor JWT:** [`Auth`](app/src/app/services/auth.ts) bewaart de JWT enkel in `sessionStorage` (`dc_access_token`), zodat meerdere rollen parallel in aparte browsertabbladen getest kunnen worden.
- **Realtime updates zonder harde refresh:** Zodra een badgeowner, client, serverruimte of scan verandert, stuurt de backend een WebSocket-event via `/ws`. [`Realtime`](app/src/app/services/realtime.ts) verhoogt de `eventTick`-signal, waardoor actieve componenten via `effect()` stil de relevante data opnieuw ophalen.
- **Bedrijfsregels afgedwongen in MySQL, backend én UI:**
  - Elke client hoort bij een company (meerdere clients per company, zie `client@cloudnova.be` en `client2@cloudnova.be`).
  - Serverruimtes per company zijn verdeeld over meerdere zalen en datacenters (`DC-BRU-01` en `DC-ANT-02`).
  - Toegang wordt per individuele serverruimte toegekend: pogingen om een badgeowner toegang te geven tot een ruimte van een andere company worden geweigerd (`400 Bad Request`).


---


## AI-logboek

### Gebruikte tools
Voor dit project heb ik enkel Antigravity gebruikt met het model Orchestrator Gemini 4 Neon High

### Prompt 1
Opdracht
Bouw een fullstackapplicatie voor het beheer van toegangsbadges in een datacenter.
Architectuur
De applicatie bestaat uit twee delen:
• REST API (Express, Node.js): nodig om de entry point scanners van gegevens te voorzien.
• Frontend (Angular 22): bedoeld voor het beheer door de volgende rollen.
Rollen
Rol
Bevoegdheden
Superadmin
God mode: volledige toegang tot alles
NOC admins
Beheren clients en badgeowners
Security
Raadplegen de gegevens en de status van badgeowners
Clients
Maken badgeowners aan (langdurig en tijdelijk)
Badgeowners
Passen hun persoonlijke gegevens aan

Bedrijfsregels
• Elke client maakt deel uit van een company.
• Een company kan meerdere clients hebben.
• Elke company heeft serverruimtes in meerdere zalen, die verspreid zijn over meerdere datacenters.
• Niet elke badgeowner heeft toegang tot alle lokalen van zijn werkgever.
README.md
In de root van je repository staat een README.md met:
• de stappen om de API en de Angular-app op te starten, zodat je lesgever ze zonder vragen kan draaien
• de login van 2 accounts (Superadmin & Client)
• een tabel met je endpoints: methode, URL, wat er in de body zit en welke statuscodes je terugstuurt


Extra context (heel belangrijk):
polling of websockets voor de pagina dynamisch te houden en niet zelf te moeten refreshen.
GEEN HARDE REFRESH!!

Session storage gebruiken (JWT)

RXJS NIET GEBRUIKEN!!

Make small atomic commits and put features in features branches + auto merge the feature branches when ready into the main.

Voeg korte en nuttige notities toe.

De app (frontend) gebruikt de LAATSTE VERSIE van angular.
De api (backend) gebruikt express en node.js.

### Prompt 2
In de app, zorg onder src/app/:
- Dat er een components map is met elk een eigen submap met de component in
- Dat er een guards map is met de nodige guards, zoals auth-guard.ts
- Dat er een models map is met elk model erin
- Dat er een pages map met elk een submap waarin de pagina staat (nu is dat de features map)
- Dat er een services map staat met de services erin
- Ik heb app.html en app.css verwijdert dus pas app.ts aan
- Gebruik de nieuwe naamconventie (denk aan api.ts ipv api.service.ts en hetzelfde bij components en guards en models) en auth-guard ipv met een punt ertussen
- Maak gebruik van een proxy (src/proxy.conf.json)

### Prompt 3
Waarom werk je met een database.json en geen .sql? Zorg dat ik met een databse kan verbinden. In dit geval is dat lokaal en start ik mijn lokale db met mysql.server start.

Maak ook het .env bestand aan en zie dat gevoelige gegevens nergens worden meegedeeld waar het niet hoort. Zoals de API keys in de frontend of de url!! Zet het ook in de .gitignore


### Verbeterde code
**1.**
Eén bron van waarheid voor seed-data

seed.js bevat nu alleen nog computeEffectiveBadgeStatus; de dubbele ~400 lijnen JS-seeddata zijn verwijderd.
resetToSeed() in database.js voert rechtstreeks seed.sql uit via runSqlFile(...).

Er waren veel dubbele lijnen code doorheen 2 bestanden.

**2.**
7 DELETE-endpoints zijn omgezet naar 204 No Content (res.status(204).send()) op branch feature/delete-204-no-content en met --no-ff gemerged in master

Alle DELETE endpoints gaven een status 200 in plaats van 204.