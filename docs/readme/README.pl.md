
Aktualne wydanie: v0.6.9.4 (pre-1.0).

<div align="center">

<img src="../system/screenshots/archon_header.png" alt="Archon OS — Agentowy System Operacyjny" width="1024" />

# ARCHON OS - AGENTOWY SYSTEM OPERACYJNY

**Samohostowana wieloagentowa platforma orkiestracji — Governance-First, Fail-Closed Zero-Egress i lokalny Drugi Mózg**

[![Licencja: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../../LICENSE)
[![Wydanie: v0.6.9.4](https://img.shields.io/badge/Release-v0.6.9.4-6366f1.svg)](../../CHANGELOG.md)
[![Agenci: 72 profile](https://img.shields.io/badge/Profiles-72%20in%208%20Domains%20(EN%2FDE)-emerald.svg)](../../agent_profiles.json)
[![Prompty i frameworki](https://img.shields.io/badge/Prompts-832%20%7C%2080%20Frameworks-0ea5e9.svg)](../../prompt_studio_catalog.json)
[![Wieloarchitektura](https://img.shields.io/badge/Docker-amd64%20%7C%20arm64-2496ED.svg)](../../Dockerfile)
[![Bezpieczeństwo: Zero-Trust](https://img.shields.io/badge/Security-Zero--Trust%20Socket%20Proxy-10b981.svg)](../../SECURITY.md)
[![Ocena Glama MCP](https://glama.ai/mcp/servers/michaelbeatman/ARCHON-OS/badges/score.svg)](https://glama.ai/mcp/servers/michaelbeatman/ARCHON-OS)

[🇬🇧 English](../../README.md) · [🇩🇪 Deutsch](../../README.de.md) · [🇪🇸 Español](../../README.es.md) · [🇫🇷 Français](../../README.fr.md) · [🇮🇹 Italiano](../../README.it.md) · [🇯🇵 日本語](../../README.ja.md) · [🇰🇷 한국어](../../README.ko.md) · [🇳🇱 Nederlands](../../README.nl.md) · [🇵🇹 Português](../../README.pt.md) · [🇷🇺 Русский](../../README.ru.md) · [🇨🇳 中文](../../README.zh.md) · **🇵🇱 Polski** · [🇹🇷 Türkçe](../../README.tr.md)

[🌐 Strona docelowa na żywo](https://michaelbeatman.github.io/ARCHON-OS/) | [🤖 Protokół instalacji agenta AI](../../INSTALL_AGENT.md) | [⚡ Demo na żywo bez kluczy](#option-c-instant-zero-key-read-only-demo-archon_demo_modetrue) | [📘 Podręczniki i pliki PDF](#documentation--manuals-pdf)

</div>

---

## Czym jest Archon OS?

Archon OS to **samohostowany, stawiający ład na pierwszym miejscu wieloagentowy zestaw do orkiestracji**, zbudowany na [Hermes Agent](https://github.com/NousResearch/hermes-agent) (Nous Research). Działa na Twoim własnym serwerze i orkiestruje **72 profile agentów** w 8 domenach — wspierany przez lokalny **Drugi Mózg / RAG**, **narzędzia MCP i n8n** oraz **Operacje (Kanban, kalendarz, skrzynka odbiorcza)**.

### Główne filary ładu i orkiestracji (Archon 1.0 Core)

- **Fail-Closed Zero-Egress:** Wrażliwe domeny (finanse, umowy, prawo) mogą zostać ściśle wymuszone wyłącznie na lokalnych LLM-ach; kontenery robotników działają w sieci Docker `internal: true` bez trasy do internetu, gdy opcja zostanie włączona (`privacy.zero_egress`).
- **Atomowy BudgetBank i kontrola kosztów:** Rezerwacja tokenów/kosztów przed wysłaniem (`reserve → settle/release`) przez OmniRoute i `cost_estimator.py` zapobiega wymknięciu się wydatków agenta, zanim zostanie wywołany LLM.
- **Podpisane nakazy narzędzi (Signed Tool Warrants):** Ograniczone czasowo, kryptograficznie podpisane nakazy są obowiązkowe dla uprzywilejowanych narzędzi (`pay`, `mcp__*`), wspierane przez szczegółowy RBAC i ograniczenia ścieżek (path-jails).
- **Uwierzytelnianie sprzętowe agentów (FIDO2 / WebAuthn USB i NFC):** Powiąż Archon OS ze standardowymi zewnętrznymi kluczami bezpieczeństwa (YubiKey, Nitrokey, SoloKeys, Token2) lub platformowymi kluczami dostępu (passkeys) z **4 wybieralnymi przez użytkownika poziomami ochrony** (`off` / `guard` / `strict` / `paranoid`), opcjonalnym wymuszaniem **tylko klucz sprzętowy** (`cross-platform`) oraz **Dynamic Linking** (kryptograficzne powiązanie skrótu akcji SHA-256). Zobacz [ADR 001–006](../adr/README.md).
- **Rejestr Efektów i trwałe wykonywanie:** Każdy efekt uboczny jest śledzony (`PENDING → COMMITTED / FAILED / UNKNOWN`) z obowiązkową uzgadnialnością, kluczami idempotencji, outbox/DLQ oraz dzierżawami/heartbeatami workerów.
- **Odporny na manipulacje łańcuch audytowy HMAC-SHA256:** Łańcuchowe logowanie audytowe (klucz ze zmiennej środowiskowej + kotwica w tle) rejestrujące każde wywołanie LLM (dostawca, model, host) i każdą decyzję zatwierdzającą.
- **Drugi Mózg, RAG i Operacje:** Synchronizacja Obsidian Vault, hybrydowy RAG AnythingLLM/Chroma (CRAG, Core Memory), siatka narzędzi MCP/n8n, Kanban (brama czterech oczu) oraz kalendarz operacyjny dla kampanii i zaplanowanych uruchomień.
- **Strukturyzowane debaty wieloagentowe:** AI Boardroom w 80 frameworkach decyzyjnych (OKR, Pre-Mortem, Six Thinking Hats, …) z odizolowanymi perspektywami, recenzją krytyczną i syntezą.

> ![ERP Alpha](https://img.shields.io/badge/ERP%20%2F%20CRM%20%2F%20DATEV%20%2F%20ZUGFeRF-ALPHA%20(Post--1.0)-dc2626.svg) **Opcjonalne moduły biznesowe (po 1.0):** Zintegrowane moduły CRM, ERP, DATEV i ZUGFeRF są ściśle w fazie **Alpha** i zaplanowane do dostarczenia po wersji 1.0. Archon 1.0 koncentruje się na orkiestracji wieloagentowej, ładzie, Drugim Mózgu i rdzeniu operacyjnym.

**Pre-1.0 i mówimy o tym otwarcie:** Interfejsy i klucze konfiguracji mogą się jeszcze zmieniać przed `v1.0`, pakiet ERP/CRM jest w fazie Alpha, a egzekwowanie ról dla wielu użytkowników jest stale hartowane. Zgłoszenia i PR-y są mile widziane.

### Bieżący stan wydania (`v0.6.9.4`, 2026-12-15)

Wiążącym stanem wydania jest [CHANGELOG.md](../../CHANGELOG.md). Najważniejsze dodatki od `v0.5.6.0`:

- **Utwardzanie wykonania M110:** Rejestr Efektów ze statusem `UNKNOWN` + obowiązkowe uzgadnianie, dzierżawy/heartbeaty workerów z kontrolą żywotności, walidator DAG przed wykonaniem i limit `replan_count`.
- **Żywotność 24/7 i wydajność UI:** Prawdziwy asynchroniczny heartbeat pętli zdarzeń w `/livez` (zwraca `503` przy zastoju) podłączony do healthchecku Dockera, wsparcie zewnętrznego webhooka dead-man-switch (`ARCHON_HEARTBEAT_WEBHOOK_URL`) oraz wyszukiwanie z 180 ms debounce i renderowanie partii po 60 elementów w Prompt Studio.
- **Ład (Governance):** Jeden centralny PolicyEngine i atomowy BudgetBank (`reserve → settle/release`); podpisane nakazy są teraz obowiązkowe dla uprzywilejowanych narzędzi, takich jak `pay` / `mcp__*`.
- **Niezawodność:** Klucze idempotencji i outbox z ponawianiem/DLQ dla zdarzeń, webhooków i schedulera; log audytowy używa teraz HMAC z kluczem ze zmiennej środowiskowej i nieblokującą kotwicą w tle.
- **Obserwowalność i narzędzia:** Ślady OTel w rdzeniu LLM i DAG, fixtures do odtwarzania śladów w ewaluacji, Python 3.13, rozdzielone wymagania testowe.
- **Obszar roboczy:** Kreator wdrożenia v2 w 5 krokach, kalendarz operacyjny i 11 umiejętności LinkedIn.

> **Uwaga dotycząca konfiguracji i bezpieczeństwa (audyt 23.11.2026):** Dostarczany `settings.json` **nie zawiera żadnego bloku `auth`**. System działa zatem w celowym **lokalnym trybie jednego użytkownika** (administrator zapasowy, brak logowania) przy powiązaniu z `127.0.0.1`. **Ten tryb jest przeznaczony wyłącznie do użytku lokalnego na pulpicie.** Powiązania spoza pętli lokalnej już wymuszają uwierzytelnianie przez `_must_force_auth()`, ale przed jakimkolwiek wystawieniem na LAN lub produkcję musisz dodać `"auth": {"enabled": true}`. Flagi egress są również domyślnie wyłączone (`privacy.zero_egress = false`, `zero_egress_strict = false`; tylko `hard_block_on_local_offline = true`). `config/version.json` wskazuje **v0.6.9.1**; podręcznik PDF nadal dotyczy v0.5.2.1 — *PDF nadal opiera się na v0.5.2.1, patrz [CHANGELOG.md](../../CHANGELOG.md) dla v0.6.0.1*.

> **Liczby zmierzone w tym checkoucie:** 72 wpisy w `agent_profiles.json`, 72 role w `roles.json`, 72 zsynchronizowane profile w `.hermes/profiles/`, 312 zasobów portretów w `static/avatars/`, 832 szablony promptów i 11 języków interfejsu. Podręczniki PDF zostały wygenerowane dla `v0.5.2.1` i nie zostały jeszcze ponownie wygenerowane dla `v0.6.0.1` — zobacz [CHANGELOG.md](../../CHANGELOG.md) dla v0.6.0.1.

### Przewodnik po produkcie

| Prompt Studio (otwarte w czacie) | Flota 72 profili agentów (SOUL 3-poziomowy) |
|---|---|
| ![Prompt Studio](../system/screenshots/demo_1_prompt_studio.gif) | ![Flota agentów](../system/screenshots/demo_2_agent_fleet.gif) |
| **Hierarchia organizacyjna i zespoły** | **Debata AI Boardroom (80 frameworków)** |
| ![Hierarchia organizacyjna](../system/screenshots/demo_3_org_hierarchy.gif) | ![AI Boardroom](../system/screenshots/demo_4_boardroom.gif) |

[![Historia gwiazdek](https://api.star-history.com/svg?repos=michaelbeatman/ARCHON-OS&type=Date)](https://star-history.com/#michaelbeatman/ARCHON-OS&Date)

---

## Dokumentacja i podręczniki (PDF)

| Dokument | Angielski (EN) | Niemiecki (DE) | Zakres |
|---|---|---|---|
| **Podręcznik użytkownika i firmy** | [**ARCHON_OS_SYSTEM_MANUAL_2026_EN.pdf**](../system/ARCHON_OS_SYSTEM_MANUAL_2026_EN.pdf) *(97 str., 1.9 MB)* | [ARCHON_OS_SYSTEM_HANDBUCH_2026.pdf](../system/ARCHON_OS_SYSTEM_HANDBUCH_2026.pdf) *(97 str., 1.9 MB)* | Instalacja, rozdziały 1–19, 5 przypadków użycia, przegląd szyfrowania/RODO i słownik A–Z |
| **Pełna lista funkcji (PDF: v0.5.2.1 — patrz CHANGELOG dla v0.6.0.1)** | [**ARCHON_OS_FEATURE_LIST_2026_EN.pdf**](../system/ARCHON_OS_FEATURE_LIST_2026_EN.pdf) | [ARCHON_OS_FEATURELISTE_2026.pdf](../system/ARCHON_OS_FEATURELISTE_2026.pdf) | Pełny katalog modułów, Bilingual Global Edition, tryb demo na żywo, kreator pierwszego uruchomienia, FinOps i bezpieczeństwo |
| **AI Boardroom: 80 frameworków** | [**ARCHON_OS_BOARDROOM_FRAMEWORKS_2026_EN.pdf**](../system/ARCHON_OS_BOARDROOM_FRAMEWORKS_2026_EN.pdf) | [ARCHON_OS_BOARDROOM_FRAMEWORKS_2026.pdf](../system/ARCHON_OS_BOARDROOM_FRAMEWORKS_2026.pdf) | Wszystkie 80 metodyk strukturyzowanego Decision Engine (EN i DE) oraz indeks |

*Więcej przewodników technicznych i dotyczących bezpieczeństwa:* [Poradnik katalogu przypadków użycia](../system/USECASE_KATALOG_GUIDE.md) · [EU AI Act, GoBD PDF i przewodnik multitenancy (M43/M49)](../system/EU_AI_ACT_GOBD_COMPLIANCE_GUIDE.md) · [Przewodnik po funkcjach enterprise i playbookach](../system/ENTERPRISE_FEATURES_2026_GUIDE.md) · [Przewodnik serwera MCP (`/mcp`)](../system/ARCHON_MCP_SERVER_GUIDE.md) · [Przewodnik po trybie demo na żywo](../system/LIVE_DEMO_MODE_GUIDE.md) · [Przewodnik po kreatorze konfiguracji pierwszego uruchomienia](../system/FIRST_RUN_SETUP_WIZARD_GUIDE.md) · [Przewodnik po ekosystemie i migracji](../system/ECOSYSTEM_AND_MIGRATION_GUIDE.md) · [Polityka bezpieczeństwa](../../SECURITY.md) · [Dziennik zmian](../../CHANGELOG.md)


### Korzystanie z serwera MCP Archona

Archon dostarcza serwer MCP, który udostępnia jego rdzeń operacyjny każdemu klientowi MCP — Claude Desktop, Cursor, Antigravity, Hermes lub Twojemu własnemu agentowi.

[![Serwer MCP Archon OS](https://glama.ai/mcp/servers/michaelbeatman/ARCHON-OS/badges/score.svg)](https://glama.ai/mcp/servers/michaelbeatman/ARCHON-OS)

**[Przeglądaj wpis w Glama](https://glama.ai/mcp/servers/michaelbeatman/ARCHON-OS)** — sprawdź schematy narzędzi, oceń wynik jakości i przetestuj serwer online w MCP Inspector, zanim cokolwiek zainstalujesz.

```bash
pip install archon-operating-system     # MCP bridge only, zero dependencies
archon-mcp --stdio                       # or: python -m archon_os_mcp --stdio
```

Udostępnianych jest dziesięć narzędzi: `archon__create_task`, `archon__list_tasks`, `archon__update_task_status`, `archon__search_crm_contacts`, `archon__get_inbox_messages`, `archon__trigger_boardroom_debate`, `archon__get_system_metrics`, `archon__list_workflow_node_plugins`, `archon__create_workflow_template`, `archon__run_workflow_template`.

Claude Desktop (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "archon": { "command": "archon-mcp", "args": ["--stdio"] }
  }
}
```

Pomost komunikuje się z działającą instancją Archona — najpierw uruchom Archona (zobacz *Instalacja Archon OS* powyżej). Pakiet zawiera wyłącznie serwer MCP, a nie samą aplikację.

---

## Pojedynczy czat vs. Super-Agent vs. Archon OS

| Możliwość | Klasyczny czat AI | Pojedynczy "Super-Agent" | **Archon Agentic OS** |
|---|---|---|---|
| **Lista agentów** | 1 ogólny asystent | 1 generalista z wtyczkami narzędzi | **72 odrębne profile** (`agent_profiles.json`) z **3-poziomowym `SOUL.md`** (`Compact` / `Pro` / `Full`) |
| **Decyzje strategiczne** | Jednorazowa odpowiedź | Iteracyjna pętla narzędzi | **AI Boardroom**: odizolowana debata z wieloma perspektywami, prompt krytyczny i synteza w **80 frameworkach** |
| **Pamięć długoterminowa** | Płaska historia czatu | Fragmenty z magazynu wektorowego | **Synchronizacja Obsidian Vault**, karty HR poszczególnych agentów (`Personalakten/`), bazy WAL SQLite i stronicowanie LRU-K |
| **Prywatność i egress** | Wszystkie dane do chmurowych API | Klucze API w środowisku uruchomieniowym | **Zero-Egress Gate i twarda blokada Privacy-Router** (fail-closed dla finansów/umów/CRM, gdy lokalny LLM jest offline) + **sieć workerów `internal: true` (brak trasy do internetu)** + **Dual-LLM Guard** |
| **Ład i odpowiedzialność** | Ślepa odpowiedź | Niekontrolowane wywołania narzędzi | **EU AI Act Engine (Art. 4 / Annex III)**, **proceduralny PDF GoBD jednym kliknięciem**, **bramy HITL** i **łańcuch audytowy HMAC-SHA256 (klucz z env; w tym dowód dostawca/model/host wywołania LLM dla każdego wywołania)** |
| **Operacje i planowanie** | Brak | Zewnętrzne integracje SaaS | **Kanban (brama czterech oczu)**, **kalendarz operacyjny**, **triage e-maili**, **izolacja multitenant SQLite** *(ERP/CRM: Alpha, po 1.0)* |

---

## Podgląd systemu

| Mission Control i operacje | Flota 72 profili i SOUL 3-poziomowy |
|---|---|
| ![Mission Control](../system/screenshots/mission_control.png) | ![Kadra agentów](../system/screenshots/kader.png) |
| **AI Boardroom (debata wieloagentowa)** | **Schemat organizacyjny i zespoły** |
| ![Debata AI Boardroom](../system/screenshots/boardroom_debate.png) | ![Schemat organizacyjny](../system/screenshots/org.png) |

---

## Podstawy systemu (wymagane elementy ekosystemu)

Archon OS opiera się na czterech niezbędnych komponentach, które współpracują ze sobą. Zarówno **Opcja A**, jak i **Opcja B** poniżej automatycznie skonfigurują wszystko za Ciebie (standardowy domyślny profil):

| Komponent | Rola w Archon OS | Sposób instalacji |
|---|---|---|
| **1. Docker** *(Desktop / Engine v2)* | Uruchamia 8 domyślnych kontenerów (Archon OS, OmniRoute, Hermes Agent, AnythingLLM, Chroma, Socket Proxy, Autoheal — do 24 z profilami) | **Oferowany automatycznie** przez `winget` (Windows), `brew` (macOS) lub `get.docker.com` (Linux) |
| **2. Hermes Agent** *(`nousresearch/hermes-agent`)* | Główne środowisko uruchomieniowe dla wielu agentów, brama sesji (port `8644`) i interfejs Telegram | **Pobierany i uruchamiany automatycznie** przez Docker Compose razem z Archon OS |
| **3. AnythingLLM + Chroma** *(RAG wektorowy)* | Zasila **Bibliotekę centralną → RAG** (`http://localhost:3001`) dzięki indeksowaniu semantycznemu | **Pobierany i uruchamiany automatycznie** w domyślnym zestawie `Standard` |
| **4. Obsidian** *(aplikacja desktopowa + zamontowany vault)* | Trwały drugi mózg w Markdown (`/opt/data/obsidian`) przechowujący raporty, pliki HR i grafy | Foldery vaulta są inicjalizowane automatycznie w `./obsidian_vault`; instalacja **Obsidian Desktop** oferowana automatycznie (`winget` / `brew` / Flatpak) |

---

## Instalacja Archon OS (2 sposoby)

### Opcja A: instalacja przez własnego agenta AI (1 prompt — zalecana dla programistów)

Otwórz to repozytorium w **Antigravity**, **Claude Code**, **OpenAI Codex**, **Cursor** lub **Windsurf** i wklej poniższy prompt:

```text
Read INSTALL_AGENT.md and set up Archon OS on my machine. Run the pre-flight check first and ask me the 6 discovery questions before installing.
```

Twój agent AI sprawdzi Docker, RAM i lokalne LLM, zapyta, gdzie zainstalować system i który wariant językowy/technologiczny wybrać, pozna Twoje klucze API dostawców lub konfigurację Ollama/LM Studio oraz ekspozycję sieciową, a następnie automatycznie zweryfikuje `/health`.

---

### Opcja B: interaktywny instalator jednym kliknięciem (bez znajomości CLI)

Oba instalatory automatycznie sprawdzają/ofertują **Docker** i **Obsidian Desktop**, inicjalizują foldery vaulta, pobierają **Nous Research Hermes Agent**, budują Archon OS i synchronizują wszystkie 71 profili `SOUL.md`.

#### Windows (instalacja dwuklikiem)
1. Sklonuj lub pobierz i rozpakuj to repozytorium.
2. Kliknij dwukrotnie **`setup.bat`** (lub kliknij prawym przyciskiem `setup.ps1` → *Uruchom za pomocą programu PowerShell*).
3. Odpowiedz na pytania prowadzonego kreatora (lub naciśnij `Enter`, aby użyć ustawień domyślnych):
   - Automatyczna instalacja brakującego **Docker Desktop** lub **Obsidian Desktop** (przez `winget`, jeśli chcesz)
   - Folder Obsidian Vault (domyślnie `./obsidian_vault`)
   - Język (`en` / `de`) i rozmiar zestawu (`Standard` [domyślny]: Archon + Hermes Agent + AnythingLLM/Chroma RAG + Socket Proxy; `Full Automation`: + n8n + Ollama-Embed; `Minimal Core`)
   - Klucz API (zalecany OpenRouter, współdzielony przez Archon i Hermes — lub pozostaw pole puste dla Ollama / LM Studio)
   - Widoczność w sieci (domyślnie localhost `127.0.0.1` vs. LAN `0.0.0.0`)
4. Przeglądarka otworzy się automatycznie pod adresem `http://localhost:8501`. Następnie otwórz `./obsidian_vault` w Obsidian Desktop (*„Otwórz folder jako vault”*).

*(Do codziennego użytku: kliknij dwukrotnie `start.bat`, aby uruchomić, lub `stop.bat`, aby bezpiecznie zamknąć.)*

#### Linux i macOS (Intel i Apple Silicon ARM64)
```bash
git clone https://github.com/michaelbeatman/ARCHON-OS.git
cd ARCHON-OS
chmod +x install.sh
./install.sh
```
*(Użyj `./install.sh --yes` do instalacji nieinteraktywnej; przy pierwszej wizycie w przeglądarce **4-etapowy kreator konfiguracji internetowej** poprowadzi Cię przez profil firmy, test dostawców na żywo, kanały i aktywację domeny.)*

### Opcja C: natychmiastowe demo w trybie tylko do odczytu bez kluczy (`ARCHON_DEMO_MODE=true`)

Chcesz poznać cały kokpit, 4-fazową debatę AI Boardroom **Mittelstand Muster GmbH** (+ opcjonalnie MoA), karty Kanban i 72 profile **w 30 sekund bez jednego klucza API ani kosztów LLM** (lub udostępnić bezpieczne publiczne demo na VPS za 5 €)?

```bash
ARCHON_DEMO_MODE=true docker compose -f docker-compose.demo.yml up --build -d
# Open http://localhost:8501 — read-only ASGI guard, zero token egress!
```

---

## Architektura systemu

```mermaid
flowchart LR
    U["User / LAN Browser / Telegram"] -->|HTTP 8501 + RBAC Auth| UI["Archon Web Cockpit (FastAPI + SPA)"]
    UI --> OR["Orchestrator & 71-Profile Fleet (3-Tier SOUL · EN/DE)"]
    OR --> BR["AI Boardroom (80 Decision Frameworks)"]
    OR --> OM["OmniRoute Switchboard (Port 20128)"]
    OM -->|Local / Zero-Egress| LOC["Ollama / LM Studio (On-Premise)"]
    OM -->|Cloud Providers| CLD["OpenRouter / OpenAI / Anthropic / Gemini"]
    UI --> DB["SQLite WAL + HMAC-SHA256 Audit Log + Obsidian Vault"]
    UI --> ERP["CRM & ERP Module (Alpha) + Kanban HITL"]
    UI <-->|TCP via Socket Proxy| DOC["Docker Socket Proxy (Least Privilege)"]
    UI <-->|Webhooks| N8N["n8n Automation & RSS Watchdog"]
```

### 4 filary nawigacji
1. **Dowództwo i operacje:** Centrum dowodzenia operacjami, Master Chat, przepływy DAG i rozszerzalność przez wtyczki zewnętrzne/MCP, skrzynka triage (webhooki, e-mail, komunikatory, zatwierdzenia autonomiczne według poziomów), **flota 71 agentów** (w tym Bot Screen PbD i 3-poziomowy SOUL), **Prompt Studio z 832 szablonami**, piaskownica Showroom.
2. **Poznanie i wiedza:** Internet-Watchdog i Oracle Radar (monitorowanie RSS/Web i alerty), Research Lab i Notatniki (triangulacja wielu źródeł i dossier), Biblioteka centralna (Obsidian Vault + AnythingLLM/Chroma RAG + pliki HR agentów i samorozwój), AI Boardroom (4-fazowa debata + opcjonalnie MoA w ramach 80 frameworków).
3. **Ekonomia i strażnicy tokenów:** CRM (adresy, kontakty, pipeline), FinOps tokenów OmniRoute z kontrolą kosztów per model, Atomic BudgetBank (`BEGIN IMMEDIATE`), Context Meter, budżety powtarzalne i limity trajektorii przeciwko wymykającym się pętlom agentów.
4. **Infrastruktura, telemetria i zarządzanie:** Org-Chart i zespoły, telemetria i widok komunikacji między agentami (ślady na żywo, opóźnienia/koszty, wiadomości swarm/mesh), Guardian (współbieżność, sesje, limity szybkości), System Control Center (kreator pierwszego uruchomienia, klucze API, routing, watchdog jądra, aktualizacje), strumień dziennika audytu odporny na manipulacje.

---

## Flota 71 profili (8 domen)

| # | Domena | Liczba | Fokus i zabezpieczenia |
|---|---|---|---|
| **1** | **Strategia, przywództwo i życie** | 12 | Orkiestracja systemu, copilot CEO, fuzje i przejęcia/decyzje, strategia osobista, OKR, synteza międzydomenowa i końcowa kontrola jakości |
| **2** | **Handel, zaopatrzenie i e-commerce** | 7 | Łańcuch dostaw, prognozowanie zapasów, sourcing, negocjacje z dostawcami, Shopify |
| **3** | **Prawo, podatki, finanse i ubezpieczenia** | 11 | Umowy, RODO, IP, struktury korporacyjno-podatkowe, finansowanie dłużne, roszczenia ubezpieczeniowe *(Obowiązkowy dialog ostrzegawczy prawny/podatkowy)* |
| **4** | **Nieruchomości i budownictwo** | 7 | Wycena DCF, pozwolenia zagospodarowania/BauGB, ESG/KfW, zarządzanie budową *(Obowiązkowy dialog ostrzegawczy BauGB/HOAI)* |
| **5** | **Tworzenie, media i treści** | 8 | Copywriting, scenariusze wideo, keynote, ghostwriting, projektowanie marki UI/UX |
| **6** | **Sprzedaż, CRM, marketing i wzrost** | 11 | Outbound B2B, ceny, SEO/GEO, płatne reklamy, retencja, zarządzanie partnerami |
| **7** | **Technologia, oprogramowanie, dane i QA** | 8 | Architektura fullstack, DevOps/CloudSec, strojenie baz danych, automatyzacja testów |
| **8** | **Medycyna, chemia, nauka i inżynieria** | 6 | Doradca kliniczny, regulacje UE-MDR/MedTech, chemia/REACH, farmacja/biotech, synteza literatury, inżynieria przemysłowa *(Obowiązkowy dialog ostrzegawczy UE-MDR/REACH)* |

---

## Bezpieczeństwo, zaufanie i informacja regulacyjna

Archon OS zawiera konkretne, testowalne granice bezpieczeństwa w rdzeniu środowiska ([SECURITY.md](../../SECURITY.md)):

| Mechanizm | Co jest wymuszane | Implementacja |
|---|---|---|
| **Blokowanie SSRF z przypięciem IP** | Rozwiązywanie DNS przed połączeniem, czarna lista prywatnych/metadata IP IPv4/IPv6, przypięcie IP gniazda przeciwko DNS rebinding i ścisłe blokowanie przekierowań 3xx | `utils/safe_http.py`, `utils/egress_guard.py` |
| **Fail-Closed Auth-Gate i blokada IP** | Trasy zapisu odrzucają tokeny usług `read_only` / bez zakresu z `403`; zapisy widza blokowane w trybie fail-closed; blokada logowania na konto i z ograniczeniem na IP | `archon/middleware/auth_gate.py`, `archon/routers/_rbac.py`, `backend/auth_service.py` |
| **Łańcuch skrótów GoBD HMAC-SHA256** | Każde wykonane i zablokowane wywołanie LLM jest łączone łańcuchem skrótów z kluczem HMAC dostarczonym przez zmienną środowiskową, weryfikowane pod kątem manipulacji przy odczycie i eksportowalne jako 1-klikowy PDF GoBD | `backend/audit_log.py`, `backend/gobd_export.py` |
| **Zero-Egress i izolacja Dockera** | Opcjonalny routing lokalny fail-closed dla finansów/umów/CRM/HR oraz sieci robocze `internal: true` bez trasy do internetu i `docker-socket-proxy` | `backend/privacy_router.py`, `docker-compose.yml` |
| **Ograniczenia Memory-DoS i danych wejściowych** | Ograniczone strumieniowe przesyłanie (8–50 MB) na wszystkich endpointach uploadu oraz limity bajtów/głębokości/węzłów i typowane schematy Pydantic dla ładunków zapisu | `archon/core/runtime.py`, `archon/routers/_validated_body.py` |
| **Kwarantanna przed prompt injection** | Sanityzacja kwarantanny Dual-LLM izoluje niezaufane zewnętrzne e-maile i ładunki sieciowe przed wykonaniem narzędzi | `backend/dual_llm_sanitizer.py` |

- **Bezpieczna domyślna sieć:** Domyślnie wiąże się z `127.0.0.1:8501`. Włącz logowanie wieloużytkownikowe (`auth.enabled = true`) przed udostępnieniem `ARCHON_BIND_IP=0.0.0.0` w sieci LAN. Lokalny fallback dla jednego użytkownika (brak bloku `auth` w `settings.json`) jest **z założenia tylko dla localhosta** — nigdy nie traktuj go jako kontroli dostępu dla hostów współdzielonych lub produkcyjnych.
- **Weryfikacja typów i testów:** 0 błędów MyPy w rdzeniu Pythona (`archon/`, `backend/`, `utils/`, `main.py`) oraz 4,620+ testów automatycznych.
- **Brak porad zawodowych:** Wyniki profili specjalistycznych z zakresu prawa, podatków, finansów, budownictwa lub medycyny/chemii służą **wyłącznie do wewnętrznego wsparcia decyzyjnego** i nie stanowią licencjonowanego doradztwa prawnego, podatkowego, inwestycyjnego, inżynierskiego ani medycznego ([DISCLAIMER.md](../../DISCLAIMER.md), [LICENSE](../../LICENSE) i [THIRD_PARTY_LICENSES.md](../../THIRD_PARTY_LICENSES.md)).
- **Syntetyczne awatary:** Wszystkie 312 lokalnych plików portretów w `static/avatars/` to syntetyczne portrety wygenerowane przez AI (Gemini Nano Banana 2) przedstawiające fikcyjne persony; zobacz [THIRD_PARTY_LICENSES.md](../../THIRD_PARTY_LICENSES.md).

---

## Struktura projektu i dokumentacja

```text
ARCHON-OS/
├── archon/                  # Modular FastAPI routers & core runtime (routers/, core/, services/)
├── backend/                 # Auth/RBAC, audit log, privacy router, CRM/ERP, workflow DAG, ~160 modules
├── static/                  # Classic border-first SPA UI, 11 locales & interactive liability modals
├── ui/                      # React 19 / Vite 6 / TypeScript strict Next-UI (18 views under /app/)
├── .hermes/profiles/        # 72 synced SOUL.md profiles (Hermes runtime)
├── .agents/skills/          # Agent skills (LinkedIn suite, SEO, security, MCP bridges, ...)
├── data/                    # Runtime state: ops.db / business.db / memory.db, tenants, secrets, backups
├── obsidian_vault/          # Markdown Second Brain (HR, projects, radar, content)
├── scripts/                 # Bilingual SOUL & profile.yaml sync (sync_soul_modes.py), backups
├── plugins/                 # cost_guard, security_audit_hook, system_metrics, workflow_nodes
├── deploy/ecosystem/        # Self-hosting manifests & ecosystem integration guides
├── docs/system/             # System Architecture, Roadmap (M0–M124) & PDFs
├── INSTALL_AGENT.md         # Structured onboarding guide for AI Coding Agents
├── setup.bat / setup.ps1    # Interactive 1-Click Installer for Windows
├── install.sh               # Interactive Multi-Arch Installer for Linux & macOS
├── docker-compose.yml       # Full production container stack (non-root, socket-proxy, omniroute)
├── docker-compose.demo.yml  # Zero-key read-only showcase container (ARCHON_DEMO_MODE=true)
├── LICENSE                  # MIT License (SPDX: MIT)
├── SECURITY.md              # Zero-Trust Security Architecture & Vulnerability Policy
└── DISCLAIMER.md            # Regulatory & Professional Liability Notice
```

- **Podręcznik użytkownika i firmy (EN, PDF):** [docs/system/ARCHON_OS_SYSTEM_MANUAL_2026_EN.pdf](../system/ARCHON_OS_SYSTEM_MANUAL_2026_EN.pdf) *(niemiecki: [DE PDF](../system/ARCHON_OS_SYSTEM_HANDBUCH_2026.pdf))*
- **Pełna lista funkcji i katalog systemu (PDF: v0.5.2.1 — patrz CHANGELOG dla v0.6.0.1, EN):** [docs/system/ARCHON_OS_FEATURE_LIST_2026_EN.pdf](../system/ARCHON_OS_FEATURE_LIST_2026_EN.pdf)
- **Decision Engine i 80 frameworków Boardroom (EN, PDF):** [docs/system/ARCHON_OS_BOARDROOM_FRAMEWORKS_2026_EN.pdf](../system/ARCHON_OS_BOARDROOM_FRAMEWORKS_2026_EN.pdf)
- **Przewodnik trybu demo na żywo (`ARCHON_DEMO_MODE`):** [docs/system/LIVE_DEMO_MODE_GUIDE.md](../system/LIVE_DEMO_MODE_GUIDE.md)
- **Przewodnik kreatora konfiguracji pierwszego uruchomienia:** [docs/system/FIRST_RUN_SETUP_WIZARD_GUIDE.md](../system/FIRST_RUN_SETUP_WIZARD_GUIDE.md)
- **Przewodnik ekosystemu i migracji:** [docs/system/ECOSYSTEM_AND_MIGRATION_GUIDE.md](../system/ECOSYSTEM_AND_MIGRATION_GUIDE.md)
- **Architektura systemu i audyt:** [docs/system/SYSTEM_ARCHITEKTUR_UND_AUDIT_2026.md](../system/SYSTEM_ARCHITEKTUR_UND_AUDIT_2026.md)
- **Przewodnik bramki typów MyPy:** [docs/system/MYPY_TYPE_GATE_GUIDE.md](../system/MYPY_TYPE_GATE_GUIDE.md)
- **Przewodnik po zestawie narzędzi analizy statycznej:** [docs/system/STATIC_ANALYSIS_TOOLCHAIN_GUIDE.md](../system/STATIC_ANALYSIS_TOOLCHAIN_GUIDE.md)
