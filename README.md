# DC Access — Datacenter Toegangsbadge Beheer

Fullstack webapplicatie voor het beheer en de realtime verificatie van toegangsbadges in een multi-tenant datacenteromgeving.

---

## Architectuur

De applicatie bestaat uit twee onderdelen:

1. **`api/` — REST API & WebSocket server (Node.js + Express + `ws`)**
   - Draait standaard op `http://localhost:3000` (WebSocket endpoint op `ws://localhost:3000/ws`).
   - Voorziet zowel het beheerportaal als fysieke entry point scanners van toegangsdata.
   - Gebruikt een JSON-gepersisteerde datastore (`api/data/database.json`) die **automatisch geseed wordt** bij de eerste start — er is dus geen externe database-installatie nodig.
2. **`app/` — Frontend (Angular 22 Standalone + Signals)**
   - Draait standaard op `http://localhost:4200`.
   - Gebouwd **volledig zonder RxJS** (`fetch()` + `async/await` + Angular `signal()`, `computed()`, `effect()`).
   - Slaat JWT-tokens uitsluitend op in `sessionStorage` (`dc_access_token`).
   - Houdt alle schermen realtime up-to-date via **WebSockets zonder harde pagina-refresh**.

---

## Opstarten (lokaal draaien)

> **Vereiste:** Node.js (v20+ / aanbevolen v22+) en npm.

### 1. API opstarten

```bash
cd api
npm install
npm start
```

De API draait nu op `http://localhost:3000`. Bij de eerste start wordt `api/data/database.json` automatisch aangemaakt en gevuld met demodata.

Handige extra commando's in `api/`:
- `npm run seed` — reset de database terug naar de initiële demodata.
- `npm test` — draait de geautomatiseerde integratietests (RBAC, bedrijfsregels, scannerlogica en WebSockets).

### 2. Angular Frontend opstarten

Open een tweede terminal:

```bash
cd app
npm install
npm start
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

> **Fysieke Entry Point Scanner API-key:** `X-Scanner-Key: DC-SCANNER-SECRET-2026` (kan gebruikt worden door deurscanners zonder gebruikerslogin).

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
| `DELETE` | `/api/companies/:id` | `-` | `200`, `401`, `403`, `404`, `409` | Superadmin |
| `GET` | `/api/infrastructure` | `-` | `200`, `401` | Superadmin, NOC Admin, Security (alles); Client, Badgeowner (eigen ruimtes) |
| `POST` | `/api/datacenters` | `{ code, name, location }` | `201`, `400`, `401`, `403`, `409` | Superadmin |
| `DELETE` | `/api/datacenters/:id` | `-` | `200`, `401`, `403`, `404`, `409` | Superadmin |
| `POST` | `/api/halls` | `{ datacenterId, name, floor }` | `201`, `400`, `401`, `403`, `404`, `409` | Superadmin |
| `DELETE` | `/api/halls/:id` | `-` | `200`, `401`, `403`, `404`, `409` | Superadmin |
| `GET` | `/api/rooms` | Query: `?companyId=` | `200`, `401` | Superadmin, NOC Admin, Security (alles); Client, Badgeowner (eigen company) |
| `POST` | `/api/rooms` | `{ hallId, companyId, name, rackCount?, securityLevel? }` | `201`, `400`, `401`, `403`, `404` | Superadmin |
| `PUT` | `/api/rooms/:id` | `{ hallId?, companyId?, name?, rackCount?, securityLevel? }` | `200`, `400`, `401`, `403`, `404` | Superadmin |
| `DELETE` | `/api/rooms/:id` | `-` | `200`, `401`, `403`, `404` | Superadmin |
| `GET` | `/api/users` | Query: `?role=` | `200`, `401`, `403` | Superadmin |
| `POST` | `/api/users` | `{ email, password, role, firstName, lastName, phone?, companyId? }` | `201`, `400`, `401`, `403`, `409` | Superadmin |
| `DELETE` | `/api/users/:id` | `-` | `200`, `400`, `401`, `403`, `404` | Superadmin |
| `GET` | `/api/clients` | Query: `?companyId=` | `200`, `401`, `403` | Superadmin, NOC Admin, Client (eigen company) |
| `POST` | `/api/clients` | `{ email, password, firstName, lastName, phone?, companyId }` | `201`, `400`, `401`, `403`, `409` | Superadmin, NOC Admin |
| `PUT` | `/api/clients/:id` | `{ email?, password?, firstName?, lastName?, phone?, companyId? }` | `200`, `400`, `401`, `403`, `404`, `409` | Superadmin, NOC Admin |
| `DELETE` | `/api/clients/:id` | `-` | `200`, `401`, `403`, `404` | Superadmin, NOC Admin |
| `GET` | `/api/badgeowners` | Query: `?companyId=&status=&badgeType=&search=` | `200`, `401`, `403` | Superadmin, NOC Admin, Security (alles); Client (eigen company) |
| `GET` | `/api/badgeowners/:id` | `-` | `200`, `401`, `403`, `404` | Superadmin, NOC Admin, Security, Client (eigen company), Badgeowner (eigen ID) |
| `POST` | `/api/badgeowners` | `{ email, password, firstName, lastName, phone?, companyId?, badgeType, status?, validFrom?, validUntil?, notes?, badgeCode?, roomIds? }` | `201`, `400`, `401`, `403`, `409` | Superadmin, NOC Admin, Client |
| `PUT` | `/api/badgeowners/:id` | `{ email?, password?, firstName?, lastName?, phone?, companyId?, badgeType?, status?, validFrom?, validUntil?, notes?, roomIds? }` | `200`, `400`, `401`, `403`, `404`, `409` | Superadmin, NOC Admin, Client |
| `PATCH` | `/api/badgeowners/:id/status` | `{ status }` (`active` \| `suspended` \| `revoked`) | `200`, `400`, `401`, `403`, `404` | Superadmin, NOC Admin, Client |
| `DELETE` | `/api/badgeowners/:id` | `-` | `200`, `401`, `403`, `404` | Superadmin, NOC Admin, Client |
| `POST` | `/api/scanner/verify` | `{ badgeCode, roomId }` | `200`, `400`, `401`, `403` | Scanner (`X-Scanner-Key`) of Superadmin, NOC Admin, Security |
| `GET` | `/api/scanner/rooms/:roomId/authorized-badges` | `-` | `200`, `401`, `403`, `404` | Scanner (`X-Scanner-Key`) of Superadmin, NOC Admin, Security |
| `GET` | `/api/scanner/logs` | Query: `?limit=` | `200`, `401` | Alle rollen (gefilterd op company of eigen badge) |

---

## Architecturale Notities

- **Zero RxJS:** Alle API-calls in `app/src/` lopen via de native `fetch()` API in [`Api`](app/src/app/services/api.ts). Reactieve UI-updates gebeuren uitsluitend met Angular Signals (`signal`, `computed`, `effect`).
- **Dev Proxy:** [`proxy.conf.json`](app/src/proxy.conf.json) proxiet `/api` en `/ws` (WebSockets) transparant door naar `http://localhost:3000`.
- **Session Storage voor JWT:** [`Auth`](app/src/app/services/auth.ts) bewaart de JWT enkel in `sessionStorage` (`dc_access_token`). Zo kan je verschillende rollen naast elkaar in aparte browsertabbladen testen zonder elkaar te overschrijven.
- **Realtime updates zonder harde refresh:** Zodra een badgeowner, client, serverruimte of scan verandert, stuurt de backend een WebSocket-event via `/ws`. [`Realtime`](app/src/app/services/realtime.ts) verhoogt de `eventTick`-signal, waardoor actieve componenten via `effect()` stil de relevante data opnieuw ophalen.
- **Bedrijfsregels afgedwongen in backend én UI:**
  - Elke client hoort bij een company (meerdere clients per company, zie `client@cloudnova.be` en `client2@cloudnova.be`).
  - Serverruimtes per company zijn verdeeld over meerdere zalen en datacenters (`DC-BRU-01` en `DC-ANT-02`).
  - Toegang wordt per individuele serverruimte toegekend: pogingen om een badgeowner toegang te geven tot een ruimte van een andere company worden geweigerd (`400 Bad Request`).
