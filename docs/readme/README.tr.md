
Güncel sürüm: v0.6.9.4 (1.0 öncesi).

<div align="center">

<img src="../system/screenshots/archon_header.png" alt="Archon OS — Ajan Tabanlı İşletim Sistemi" width="1024" />

# ARCHON OS - AJAN TABANLI İŞLETİM SİSTEMİ

**Kendi Sunucunuzda Barındırılan Çoklu Ajan Orkestrasyon Paketi — Yönetişim Öncelikli, Fail-Closed Sıfır Dışa Çıkış ve Yerel İkinci Beyin**

[![Lisans: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](../../LICENSE)
[![Sürüm: v0.6.9.4](https://img.shields.io/badge/Release-v0.6.9.4-6366f1.svg)](../../CHANGELOG.md)
[![Ajanlar: 72 Profil](https://img.shields.io/badge/Profiles-72%20in%208%20Domains%20(EN%2FDE)-emerald.svg)](../../agent_profiles.json)
[![İstemler ve Çerçeveler](https://img.shields.io/badge/Prompts-832%20%7C%2080%20Frameworks-0ea5e9.svg)](../../prompt_studio_catalog.json)
[![Çoklu Mimari](https://img.shields.io/badge/Docker-amd64%20%7C%20arm64-2496ED.svg)](../../Dockerfile)
[![Güvenlik: Zero-Trust](https://img.shields.io/badge/Security-Zero--Trust%20Socket%20Proxy-10b981.svg)](../../SECURITY.md)
[![Glama MCP Puanı](https://glama.ai/mcp/servers/michaelbeatman/ARCHON-OS/badges/score.svg)](https://glama.ai/mcp/servers/michaelbeatman/ARCHON-OS)

[🇬🇧 English](../../README.md) · [🇩🇪 Deutsch](../../README.de.md) · [🇪🇸 Español](../../README.es.md) · [🇫🇷 Français](../../README.fr.md) · [🇮🇹 Italiano](../../README.it.md) · [🇯🇵 日本語](../../README.ja.md) · [🇰🇷 한국어](../../README.ko.md) · [🇳🇱 Nederlands](../../README.nl.md) · [🇵🇹 Português](../../README.pt.md) · [🇷🇺 Русский](../../README.ru.md) · [🇨🇳 中文](../../README.zh.md) · [🇵🇱 Polski](../../README.pl.md) · **🇹🇷 Türkçe**

[🌐 Canlı Tanıtım Sayfası](https://michaelbeatman.github.io/ARCHON-OS/) | [🤖 AI Ajan Kurulum Protokolü](../../INSTALL_AGENT.md) | [⚡ Anahtarsız Canlı Demo](#option-c-instant-zero-key-read-only-demo-archon_demo_modetrue) | [📘 Kılavuzlar ve PDF'ler](#documentation--manuals-pdf)

</div>

---

## Archon OS Nedir?

Archon OS, [Hermes Agent](https://github.com/NousResearch/hermes-agent) (Nous Research) üzerine kurulu, **kendi sunucunuzda barındırılan, yönetişim öncelikli çoklu ajan orkestrasyon paketidir**. Kendi sunucunuzda çalışır ve 8 alanda **72 ajan profilini** orkestre eder — yerel bir **İkinci Beyin / RAG**, **MCP ve n8n araçları** ve **Operasyonlar (Kanban, Takvim, Gelen Kutusu)** ile desteklenir.

### Temel Yönetişim ve Orkestrasyon Sütunları (Archon 1.0 Çekirdeği)

- **Fail-Closed Sıfır Dışa Çıkış:** Hassas alanlar (finans, sözleşmeler, hukuk) sıkı biçimde yalnızca yerel LLM'ler içinde çalışmaya zorlanabilir; çalışan kapsayıcıları etkinleştirildiğinde internet rotası olmayan bir `internal: true` Docker ağında çalışır (`privacy.zero_egress`).
- **Atomik BudgetBank ve Maliyet Kontrolü:** OmniRoute ve `cost_estimator.py` üzerinden dağıtım öncesi token/maliyet rezervasyonu (`reserve → settle/release`), bir LLM çağrısı dağıtılmadan önce kontrolden çıkan ajan harcamalarını önler.
- **İmzalı Araç Emirleri:** Ayrıcalıklı araçlar (`pay`, `mcp__*`) için süre sınırlı, kriptografik olarak imzalanmış emirler zorunludur; bunlar ayrıntılı RBAC ve yol hapishaneleriyle (path-jails) desteklenir.
- **Donanım Ajan Kimlik Doğrulayıcı (FIDO2 / WebAuthn USB ve NFC):** Archon OS'u standart üçüncü taraf donanım güvenlik anahtarlarına (YubiKey, Nitrokey, SoloKeys, Token2) veya platform geçiş anahtarlarına (passkeys) **4 kullanıcı tarafından seçilebilir koruma kademesi** (`off` / `guard` / `strict` / `paranoid`), isteğe bağlı **Yalnızca Donanım Anahtarı** zorlaması (`cross-platform`) ve **Dinamik Bağlama** (kriptografik SHA-256 eylem karması bağlama) ile bağlayın. Bkz. [ADR'ler 001–006](../adr/README.md).
- **Etki Defteri ve Dayanıklı Yürütme:** Her yan etki izlenir (`PENDING → COMMITTED / FAILED / UNKNOWN`) ve zorunlu mutabakat, idempotency anahtarları, outbox/DLQ ile çalışan kiraları/kalp atışları eşlik eder.
- **Kurcalamaya Dayanıklı HMAC-SHA256 Denetim Zinciri:** Her LLM dağıtımını (sağlayıcı, model, ana makine) ve onay kararını kaydeden karma zincirli denetim günlüğü (ortam değişkeni anahtarı + arka plan çapası).
- **İkinci Beyin, RAG ve Operasyonlar:** Obsidian Vault eşitleme, AnythingLLM/Chroma hibrit RAG (CRAG, Çekirdek Bellek), MCP/n8n araç ağı, Kanban (4 göz kapısı) ve kampanyalar ile zamanlanmış çalışmalar için Operasyon Takvimi.
- **Yapılandırılmış Çoklu Ajan Tartışmaları:** 80 karar çerçevesinde (OKR, Pre-Mortem, Altı Düşünme Şapkası, …) izole perspektifler, eleştirmen incelemesi ve sentez içeren AI Boardroom.

> ![ERP Alpha](https://img.shields.io/badge/ERP%20%2F%20CRM%20%2F%20DATEV%20%2F%20ZUGFeRF-ALPHA%20(Post--1.0)-dc2626.svg) **İsteğe Bağlı İş Modülleri (1.0 Sonrası):** Entegre CRM, ERP, DATEV ve ZUGFeRF modülleri kesinlikle **Alpha** aşamasındadır ve 1.0 sonrası teslim için planlanmıştır. Archon 1.0, çoklu ajan orkestrasyonu, yönetişim, İkinci Beyin ve operasyon çekirdeğine odaklanır.

**1.0 öncesi ve bunu baştan söylüyoruz:** arayüzler ve yapılandırma anahtarları `v1.0` öncesinde hâlâ gelişebilir, ERP/CRM paketi Alpha aşamasındadır ve çok kullanıcılı rol uygulaması sürekli sertleştirilmektedir. Issue ve PR'lar memnuniyetle karşılanır.

### Güncel Sürüm Durumu (`v0.6.9.4`, 2026-12-15)

Yetkili sürüm durumu [CHANGELOG.md](../../CHANGELOG.md) dosyasındadır. `v0.5.6.0` sürümünden bu yana önemli eklemeler:

- **M110 Yürütme Sertleştirmesi:** `UNKNOWN` + zorunlu mutabakat içeren etki defteri, canlılık denetimli çalışan kiraları/kalp atışları, yürütme öncesi DAG doğrulayıcı ve `replan_count` sınırı.
- **7/24 Canlılık ve Arayüz Performansı:** `/livez` içinde gerçek asenkron olay döngüsü kalp atışı (takılma durumunda `503` döndürür), Docker healthcheck'e bağlandı; harici dead-man-switch webhook desteği (`ARCHON_HEARTBEAT_WEBHOOK_URL`), ayrıca Prompt Studio'da 180 ms gecikmeli arama ve 60 öğelik toplu işleme.
- **Yönetişim:** tek bir merkezî PolicyEngine ve atomik bir BudgetBank (`reserve → settle/release`); imzalı emirler artık `pay` / `mcp__*` gibi ayrıcalıklı araçlar için zorunlu.
- **Güvenilirlik:** idempotency anahtarları ve olaylar, webhook'lar ile zamanlayıcı için yeniden deneme/DLQ içeren bir outbox; denetim günlüğü artık bir ortam değişkeni anahtarı ve engellemeyen bir arka plan çapasıyla HMAC kullanır.
- **Gözlemlenebilirlik ve araçlar:** LLM çekirdeği ve DAG'de OTel izleri, izden değerlendirmeye yeniden oynatma fikstürleri (trace-to-eval), Python 3.13, ayrılmış test gereksinimleri.
- **Çalışma Alanı:** 5 adımlı kurulum sihirbazı v2, operasyon takvimi ve 11 LinkedIn becerisi.

> **Yapılandırma ve güvenlik notu (denetim 23.11.2026):** teslim edilen `settings.json` dosyasında **hiçbir `auth` bloğu yoktur**. Bu nedenle sistem, `127.0.0.1` adresine bağlandığında kasıtlı olarak **yerel tek kullanıcı modunda** çalışır (yedek yönetici, giriş yok). **Bu mod yalnızca yerel masaüstü kullanımı içindir.** Loopback dışı bağlamalar `_must_force_auth()` aracılığıyla kimlik doğrulamayı zaten zorunlu kılar; ancak herhangi bir LAN veya üretim ortamına açmadan önce `"auth": {"enabled": true}` eklemelisiniz. Dışa çıkış bayrakları da varsayılan olarak kapalıdır (`privacy.zero_egress = false`, `zero_egress_strict = false`; yalnızca `hard_block_on_local_offline = true`). `config/version.json` **v0.6.9.1** bildirir; PDF kılavuzu hâlâ v0.5.2.1 sürümünü hedefler — *PDF hâlâ v0.5.2.1 tabanlıdır, v0.6.0.1 için [CHANGELOG.md](../../CHANGELOG.md) sayfasına bakın*.

> **Bu çalışma kopyasında ölçülen sayılar:** `agent_profiles.json` içinde 72 giriş, `roles.json` içinde 72 rol, `.hermes/profiles/` içinde 72 eşitlenmiş profil, `static/avatars/` içinde 312 portre varlığı, 832 istem şablonu ve 11 arayüz dili. PDF kılavuzları `v0.5.2.1` için oluşturulmuştur ve `v0.6.0.1` için henüz yeniden üretilmemiştir — v0.6.0.1 için [CHANGELOG.md](../../CHANGELOG.md) sayfasına bakın.

### Ürün Turu

| Prompt Studio (sohbette açıldığında) | 72 Profilli Ajan Filosu (3 kademeli SOUL) |
|---|---|
| ![Prompt Studio](../system/screenshots/demo_1_prompt_studio.gif) | ![Ajan Filosu](../system/screenshots/demo_2_agent_fleet.gif) |
| **Organizasyon Hiyerarşisi ve Ekipler** | **AI Boardroom Tartışması (80 çerçeve)** |
| ![Org Hierarchy](../system/screenshots/demo_3_org_hierarchy.gif) | ![AI Boardroom](../system/screenshots/demo_4_boardroom.gif) |

[![Yıldız Geçmişi](https://api.star-history.com/svg?repos=michaelbeatman/ARCHON-OS&type=Date)](https://star-history.com/#michaelbeatman/ARCHON-OS&Date)

---

## Dokümantasyon ve Kılavuzlar (PDF)

| Belge | İngilizce (EN) | Almanca (DE) | Kapsam |
|---|---|---|---|
| **Kullanıcı ve Şirket Kılavuzu** | [**ARCHON_OS_SYSTEM_MANUAL_2026_EN.pdf**](../system/ARCHON_OS_SYSTEM_MANUAL_2026_EN.pdf) *(97 s., 1,9 MB)* | [ARCHON_OS_SYSTEM_HANDBUCH_2026.pdf](../system/ARCHON_OS_SYSTEM_HANDBUCH_2026.pdf) *(97 s., 1,9 MB)* | Kurulum, Bölümler 1–19, 5 Kullanım Senaryosu, Şifreleme/GDPR Genel Bakışı ve A–Z Sözlük |
| **Tam Özellik Listesi (PDF: v0.5.2.1 — v0.6.0.1 için CHANGELOG'a bakın)** | [**ARCHON_OS_FEATURE_LIST_2026_EN.pdf**](../system/ARCHON_OS_FEATURE_LIST_2026_EN.pdf) | [ARCHON_OS_FEATURELISTE_2026.pdf](../system/ARCHON_OS_FEATURELISTE_2026.pdf) | Tam modül kataloğu, İki Dilli Küresel Sürüm, Canlı Demo Modu, İlk Çalıştırma Sihirbazı, FinOps ve Güvenlik |
| **AI Boardroom: 80 Çerçeve** | [**ARCHON_OS_BOARDROOM_FRAMEWORKS_2026_EN.pdf**](../system/ARCHON_OS_BOARDROOM_FRAMEWORKS_2026_EN.pdf) | [ARCHON_OS_BOARDROOM_FRAMEWORKS_2026.pdf](../system/ARCHON_OS_BOARDROOM_FRAMEWORKS_2026.pdf) | 80 yapılandırılmış Decision Engine metodolojisinin tamamı (EN ve DE) ve dizin |

*Daha fazla teknik ve güvenlik kılavuzu:* [Kullanım Senaryosu Kataloğu Kılavuzu](../system/USECASE_KATALOG_GUIDE.md) · [EU AI Act, GoBD PDF ve Çok Kiracılı Kılavuzu (M43/M49)](../system/EU_AI_ACT_GOBD_COMPLIANCE_GUIDE.md) · [Kurumsal Özellikler ve Oyun Kitapları Kılavuzu](../system/ENTERPRISE_FEATURES_2026_GUIDE.md) · [MCP Sunucusu (`/mcp`) Kılavuzu](../system/ARCHON_MCP_SERVER_GUIDE.md) · [Canlı Demo Modu Kılavuzu](../system/LIVE_DEMO_MODE_GUIDE.md) · [İlk Çalıştırma Kurulum Sihirbazı Kılavuzu](../system/FIRST_RUN_SETUP_WIZARD_GUIDE.md) · [Ekosistem ve Geçiş Kılavuzu](../system/ECOSYSTEM_AND_MIGRATION_GUIDE.md) · [Güvenlik Politikası](../../SECURITY.md) · [Değişiklik Günlüğü](../../CHANGELOG.md)


### Archon'un MCP sunucusunu kullanın

Archon, operasyon çekirdeğini herhangi bir MCP istemcisine — Claude Desktop, Cursor, Antigravity, Hermes veya kendi ajanınız — sunan bir MCP sunucusuyla gelir.

[![Archon OS MCP sunucusu](https://glama.ai/mcp/servers/michaelbeatman/ARCHON-OS/badges/score.svg)](https://glama.ai/mcp/servers/michaelbeatman/ARCHON-OS)

**[Glama'daki listeye göz atın](https://glama.ai/mcp/servers/michaelbeatman/ARCHON-OS)** — araç şemalarını inceleyin, kalite puanını kontrol edin ve herhangi bir şey kurmadan önce sunucuyu MCP Inspector ile çevrimiçi test edin.

```bash
pip install archon-operating-system     # MCP bridge only, zero dependencies
archon-mcp --stdio                       # or: python -m archon_os_mcp --stdio
```

On araç sunulur: `archon__create_task`, `archon__list_tasks`, `archon__update_task_status`, `archon__search_crm_contacts`, `archon__get_inbox_messages`, `archon__trigger_boardroom_debate`, `archon__get_system_metrics`, `archon__list_workflow_node_plugins`, `archon__create_workflow_template`, `archon__run_workflow_template`.

Claude Desktop (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "archon": { "command": "archon-mcp", "args": ["--stdio"] }
  }
}
```

Köprü, çalışan bir Archon örneğiyle konuşur — önce Archon'u başlatın (yukarıdaki *Archon OS'u Yükle* bölümüne bakın). Paket yalnızca MCP sunucusunu içerir, uygulamanın kendisini değil.

---

## Tek Sohbet vs. Süper-Ajan vs. Archon OS

| Yetenek | Klasik AI Sohbeti | Tek "Süper-Ajan" | **Archon Agentic OS** |
|---|---|---|---|
| **Ajan Kadrosu** | 1 genel asistan | Araç eklentileri olan 1 generalist | **72 farklı profil** (`agent_profiles.json`) ve **3 kademeli `SOUL.md`** (`Compact` / `Pro` / `Full`) |
| **Stratejik Kararlar** | Tek seferlik yanıt | Yinelemeli araç döngüsü | **AI Boardroom**: **80 çerçeve** genelinde izole çok perspektifli tartışma, eleştiri istemi ve sentez |
| **Uzun Vadeli Bellek** | Düz sohbet geçmişi | Vektör deposu parçacıkları | **Obsidian Vault eşitleme**, ajan başına İK karne kartları (`Personalakten/`), WAL SQLite veritabanları ve LRU-K sayfalama |
| **Gizlilik ve Dışa Çıkış** | Tüm veriler bulut API'lerine | Çalışma zamanı ortamında API anahtarları | **Sıfır Dışa Çıkış Kapısı ve Gizlilik Yönlendiricisi Sabit Engelleme** (yerel LLM çevrimdışıyken finans/sözleşmeler/CRM için fail-closed) + **`internal: true` Çalışan Ağı (internet rotası yok)** + **İkili LLM Koruması** |
| **Yönetişim ve Sorumluluk** | Kör çıktı | Denetlenmemiş araç çağrıları | **EU AI Act Motoru (Madde 4 / Ek III)**, **Tek Tıkla GoBD Prosedürel PDF**, **HITL Kapıları** ve **HMAC-SHA256 Denetim Zinciri (Ortam Değişkeni Anahtarı; çağrı başına LLM dağıtım sağlayıcı/model/ana makine kanıtı dahil)** |
| **Operasyonlar ve Zamanlama** | Yok | Harici SaaS entegrasyonları | **Kanban (4 göz kapısı)**, **Operasyon Takvimi**, **E-posta Triyajı**, **Çok Kiracılı SQLite İzolasyonu** *(ERP/CRM: Alpha, 1.0 Sonrası)* |

---

## Sistem Önizlemesi

| Mission Control ve Operasyonlar | 72 Profilli Filo ve 3 Kademeli SOUL |
|---|---|
| ![Mission Control](../system/screenshots/mission_control.png) | ![Ajan Kadrosu](../system/screenshots/kader.png) |
| **AI Boardroom (Çoklu Ajan Tartışması)** | **Organizasyon Şeması ve Ekipler** |
| ![AI Boardroom Tartışması](../system/screenshots/boardroom_debate.png) | ![Organizasyon Şeması](../system/screenshots/org.png) |

---

## Temel Yapı Taşları (Gerekli Ekosistem)

Archon OS, birlikte çalışan dört temel bileşen üzerine kuruludur. Aşağıdaki **Seçenek A** ve **Seçenek B** kurulumu sizin için yönetir (Standart Varsayılan Profil):

| Bileşen | Archon OS'teki Rolü | Kurulum Şekli |
|---|---|---|
| **1. Docker** *(Desktop / Engine v2)* | 8 varsayılan konteyneri çalıştırır (Archon OS, OmniRoute, Hermes Agent, AnythingLLM, Chroma, Socket Proxy, Autoheal — profillerle 24'e kadar) | `winget` (Windows), `brew` (macOS) veya `get.docker.com` (Linux) üzerinden **otomatik önerilir** |
| **2. Hermes Agent** *(`nousresearch/hermes-agent`)* | Temel çoklu ajan çalışma zamanı, oturum ağ geçidi (`8644` portu) ve Telegram arayüzü | Archon OS ile birlikte Docker Compose tarafından **otomatik olarak çekilir ve başlatılır** |
| **3. AnythingLLM + Chroma** *(Vector RAG)* | Anlamsal indeksleme ile **Merkezi Kütüphane → RAG** (`http://localhost:3001`) işlevini sağlar | Varsayılan `Standard` yığınında **otomatik olarak çekilir ve başlatılır** |
| **4. Obsidian** *(Desktop App + Mounted Vault)* | Raporları, İK dosyalarını ve grafikleri saklayan kalıcı Markdown İkinci Beyin (`/opt/data/obsidian`) | Vault klasörleri `./obsidian_vault` içinde otomatik başlatılır; **Obsidian Desktop** kurulumu otomatik önerilir (`winget` / `brew` / Flatpak) |

---

## Archon OS'yi Kurun (2 Yol)

### Seçenek A: Yapay Zeka Ajanınızla Kurulum (1 İstem — Geliştiriciler için Önerilir)

Bu depoyu **Antigravity**, **Claude Code**, **OpenAI Codex**, **Cursor** veya **Windsurf** içinde açın ve şu istemi yapıştırın:

```text
Read INSTALL_AGENT.md and set up Archon OS on my machine. Run the pre-flight check first and ask me the 6 discovery questions before installing.
```

Yapay zeka ajanınız Docker'ı, RAM'i ve yerel LLM'leri kontrol edecek; nereye kurmak istediğinizi, hangi dil/yığın düzeyini istediğinizi, sağlayıcı API anahtarlarınızı veya Ollama/LM Studio kurulumunuzu ve ağ erişimini soracak, `/health` durumunu otomatik olarak doğrulayacaktır.

---

### Seçenek B: Etkileşimli Tek Tıkla Kurulum (CLI Gerektirmeyen)

Her iki kurulum aracı da **Docker** ve **Obsidian Desktop**'ı otomatik olarak kontrol eder/önerir, Vault klasörlerinizi başlatır, **Nous Research Hermes Agent**'ı çeker, Archon OS'yi oluşturur ve 71 `SOUL.md` profilinin tümünü senkronize eder.

#### Windows (Çift Tıkla Kurulum)
1. Bu depoyu klonlayın veya indirip çıkarın.
2. **`setup.bat`** dosyasına çift tıklayın (veya `setup.ps1` dosyasına sağ tıklayıp *Run with PowerShell* seçin).
3. Yönlendirmeli istemleri yanıtlayın (veya varsayılanlar için `Enter` tuşuna basın):
   - Eksik **Docker Desktop** veya **Obsidian Desktop**'ı otomatik kurun (istenirse `winget` ile)
   - Obsidian Vault klasörü (varsayılan `./obsidian_vault`)
   - Dil (`en` / `de`) ve Yığın Boyutu (`Standard` [Varsayılan]: Archon + Hermes Agent + AnythingLLM/Chroma RAG + Socket Proxy; `Full Automation`: + n8n + Ollama-Embed; `Minimal Core`)
   - API Anahtarı (OpenRouter önerilir, Archon ve Hermes ile paylaşılır — veya Ollama / LM Studio için boş bırakın)
   - Ağ görünürlüğü (varsayılan `127.0.0.1` localhost veya `0.0.0.0` LAN)
4. Tarayıcınız otomatik olarak `http://localhost:8501` adresinde açılır. Ardından `./obsidian_vault` klasörünü Obsidian Desktop'ta açın (*"Open folder as vault"*).

*(Sonraki günlük kullanım için: başlatmak için `start.bat`, düzgün kapatmak için `stop.bat` dosyasına çift tıklayın.)*

#### Linux ve macOS (Intel ve Apple Silicon ARM64)
```bash
git clone https://github.com/michaelbeatman/ARCHON-OS.git
cd ARCHON-OS
chmod +x install.sh
./install.sh
```
*(Etkileşimsiz kurulum için `./install.sh --yes` kullanın; tarayıcıda ilk ziyarette **4 Adımlı Web Kurulum Sihirbazı** şirket profili, canlı sağlayıcı kontrolü, kanallar ve alan etkinleştirme konularında size rehberlik eder.)*

### Seçenek C: Anında Anahtarsız Salt Okunur Demo (`ARCHON_DEMO_MODE=true`)

Tüm Kokpit'i, **Mittelstand Muster GmbH** 4 aşamalı AI Boardroom tartışmasını (+ isteğe bağlı MoA), Kanban kartlarını ve 72 profili **30 saniyede tek bir API anahtarı veya LLM maliyeti olmadan** keşfetmek ister misiniz (veya 5 € değerinde bir VPS'te güvenli bir herkese açık vitrin barındırmak mı)?

```bash
ARCHON_DEMO_MODE=true docker compose -f docker-compose.demo.yml up --build -d
# Open http://localhost:8501 — read-only ASGI guard, zero token egress!
```

---

## Sistem Mimarisi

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

### 4 Gezinme Sütunu
1. **Komuta ve Operasyonlar:** Operasyon Komuta Merkezi, Ana Sohbet, DAG İş Akışları ve Üçüncü Taraf Eklenti/MCP Genişletilebilirliği, Triyaj Gelen Kutusu (Webhooks, E-posta, Messenger, Kademeli Otonomi Onayları), **71 Profilli Ajan Filosu** (Bot Screen PbD ve 3 kademeli SOUL dahil), **832 Şablonlu İstem Stüdyosu**, Showroom Sandbox.
2. **Biliş ve Bilgi:** İnternet Gözeti ve Oracle Radar (RSS/Web izleme ve uyarılar), Research Lab ve Not Defterleri (çok kaynaklı üçgenleme ve dosyalar), Merkezi Kütüphane (Obsidian Vault + AnythingLLM/Chroma RAG + Ajan İK Dosyaları ve Kendi Kendine Evrim), AI Boardroom (80 çerçeve genelinde 4 aşamalı tartışma + isteğe bağlı MoA).
3. **Ekonomi ve Token Guard:** CRM (adresler, kişiler, satış hunisi), model başına maliyet kontrolü ile OmniRoute token FinOps, Atomik BudgetBank (`BEGIN IMMEDIATE`), Bağlam Ölçer, tekrar bütçeleri ve kontrolden çıkan ajan döngülerine karşı yörünge sınırları.
4. **Altyapı, Telemetri ve Yönetişim:** Organizasyon Şeması ve Ekipler, Telemetri ve Ajanlar Arası İletişim Görünümü (canlı izler, gecikme/maliyet, sürü/ağ mesajları), Guardian (Eşzamanlılık, Oturumlar, Hız Sınırları), System Control Center (İlk Çalıştırma Sihirbazı, API Anahtarları, Yönlendirme, Çekirdek Gözeti, Güncellemeler), Kurcalamaya Dayanıklı Denetim Günlüğü Akışı.

---

## 71 Profilli Filo (8 Alan)

| # | Alan | Sayı | Odak ve Koruma Korkulukları |
|---|---|---|---|
| **1** | **Strateji, Liderlik ve Yaşam** | 12 | Sistem orkestrasyonu, CEO yardımcı pilotu, M&A/kararlar, kişisel strateji, OKR'lar, alanlar arası sentez ve nihai kalite güvencesi |
| **2** | **Ticaret, Satın Alma ve E-Ticaret** | 7 | Tedarik zinciri, envanter tahmini, tedarik, tedarikçi müzakeresi, Shopify |
| **3** | **Hukuk, Vergi, Finans ve Sigorta** | 11 | Sözleşmeler, GDPR, Fikri Mülkiyet, kurumsal/varlık yapıları, borç finansmanı, sigorta talepleri *(Zorunlu Hukuki/Vergi Uyarı Penceresi)* |
| **4** | **Gayrimenkul ve İnşaat** | 7 | DCF değerleme, imar/BauGB izinleri, ESG/KfW, inşaat yönetimi *(Zorunlu BauGB/HOAI Uyarı Penceresi)* |
| **5** | **Yaratım, Medya ve İçerik** | 8 | Metin yazarlığı, video senaryoları, açılış konuşmaları, gölge yazarlık, UI/UX marka tasarımı |
| **6** | **Satış, CRM, Pazarlama ve Büyüme** | 11 | B2B erişim, fiyatlandırma, SEO/GEO, ücretli reklamlar, elde tutma, iş ortağı yönetimi |
| **7** | **Teknoloji, Yazılım, Veri ve QA** | 8 | Fullstack mimarisi, DevOps/CloudSec, veritabanı ayarı, test otomasyonu |
| **8** | **Tıp, Kimya, Bilim ve Mühendislik** | 6 | Klinik danışman, AB-MDR/MedTech düzenleyiciliği, kimya/REACH, ilaç/biyotek, literatür sentezi, endüstri mühendisliği *(Zorunlu AB-MDR/REACH Uyarı Penceresi)* |

---

## Güvenlik, Güven ve Düzenleyici Bildirim

Archon OS, çekirdek çalışma zamanında somut, test edilebilir güvenlik sınırlarıyla birlikte gelir ([SECURITY.md](../../SECURITY.md)):

| Kontrol | Uygulanan Şey | Uygulama |
|---|---|---|
| **IP Sabitlenmiş SSRF Engelleme** | Bağlantıdan önce DNS çözümlemesi, IPv4/IPv6 özel/meta veri IP kara listesi, DNS yeniden bağlanmasına karşı soket IP sabitleme ve sıkı 3xx yönlendirme engelleme | `utils/safe_http.py`, `utils/egress_guard.py` |
| **Kapalı-Başarısız Kimlik Doğrulama Kapısı ve IP Kilitleme** | Yazma rotaları `read_only` / kapsamsız servis token'larını `403` ile reddeder; görüntüleyici yazmaları kapalı-başarısız engellenir; hesap başına ve sınırlı IP başına giriş kilitleme | `archon/middleware/auth_gate.py`, `archon/routers/_rbac.py`, `backend/auth_service.py` |
| **GoBD HMAC-SHA256 Hash Zinciri** | Yürütülen ve engellenen her LLM gönderimi, ortamdan sağlanan bir HMAC anahtarıyla hash zincirine bağlanır, okumada kurcalama kontrolü yapılır ve tek tıkla GoBD PDF olarak dışa aktarılabilir | `backend/audit_log.py`, `backend/gobd_export.py` |
| **Sıfır Çıkış ve Docker İzolasyonu** | Finans/sözleşmeler/CRM/İK için isteğe bağlı kapalı-başarısız yerel yönlendirme ile internet rotası olmayan `internal: true` çalışan ağları ve `docker-socket-proxy` | `backend/privacy_router.py`, `docker-compose.yml` |
| **Bellek DoS ve Girdi Sınırları** | Tüm yükleme uç noktalarında sınırlandırılmış akış yüklemeleri (8–50 MB) ile yazma yüklerinde bayt/derinlik/düğüm sınırları ve tipli Pydantic şemaları | `archon/core/runtime.py`, `archon/routers/_validated_body.py` |
| **İstem Enjeksiyonu Karantinası** | Çift-LLM karantina temizliği, güvenilmeyen harici e-postaları ve web yüklerini araç yürütmesinden önce izole eder | `backend/dual_llm_sanitizer.py` |

- **Güvenli Ağ Varsayılanı:** Varsayılan olarak `127.0.0.1:8501` adresine bağlanır. LAN üzerinde `ARCHON_BIND_IP=0.0.0.0` açığa çıkarmadan önce çok kullanıcılı girişi (`auth.enabled = true`) etkinleştirin. Yerel tek kullanıcılı yedek (`settings.json` içinde `auth` bloğu yok) **tasarım gereği yalnızca localhost içindir** — bunu paylaşılan veya üretim ana makineleri için asla erişim kontrolü olarak görmeyin.
- **Tip ve Test Doğrulaması:** Python çekirdeğinde (`archon/`, `backend/`, `utils/`, `main.py`) 0 MyPy hatası ve 4.620+ otomatik test.
- **Mesleki Tavsiye Değildir:** Hukuk, vergi, finans, inşaat veya tıp/kimya uzman profillerinden elde edilen çıktılar **yalnızca dahili karar desteği amaçlıdır** ve lisanslı hukuki, vergi, yatırım, mühendislik veya tıbbi tavsiye teşkil etmez ([DISCLAIMER.md](../../DISCLAIMER.md), [LICENSE](../../LICENSE) ve [THIRD_PARTY_LICENSES.md](../../THIRD_PARTY_LICENSES.md)).
- **Sentetik Avatarlar:** `static/avatars/` içindeki 312 yerel portre varlığının tümü, kurgusal karakterleri temsil eden sentetik yapay zeka üretimi portrelerdir (Gemini Nano Banana 2); bkz. [THIRD_PARTY_LICENSES.md](../../THIRD_PARTY_LICENSES.md).

---

## Proje Yapısı ve Dokümantasyon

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

- **Kullanıcı ve Şirket Kılavuzu (EN, PDF):** [docs/system/ARCHON_OS_SYSTEM_MANUAL_2026_EN.pdf](../system/ARCHON_OS_SYSTEM_MANUAL_2026_EN.pdf) *(Almanca: [DE PDF](../system/ARCHON_OS_SYSTEM_HANDBUCH_2026.pdf))*
- **Tam Özellik Listesi ve Sistem Kataloğu (PDF: v0.5.2.1 — v0.6.0.1 için CHANGELOG'a bakın, EN):** [docs/system/ARCHON_OS_FEATURE_LIST_2026_EN.pdf](../system/ARCHON_OS_FEATURE_LIST_2026_EN.pdf)
- **Decision Engine ve 80 Boardroom Çerçevesi (EN, PDF):** [docs/system/ARCHON_OS_BOARDROOM_FRAMEWORKS_2026_EN.pdf](../system/ARCHON_OS_BOARDROOM_FRAMEWORKS_2026_EN.pdf)
- **Canlı Demo Modu Kılavuzu (`ARCHON_DEMO_MODE`):** [docs/system/LIVE_DEMO_MODE_GUIDE.md](../system/LIVE_DEMO_MODE_GUIDE.md)
- **İlk Çalıştırma Kurulum Sihirbazı Kılavuzu:** [docs/system/FIRST_RUN_SETUP_WIZARD_GUIDE.md](../system/FIRST_RUN_SETUP_WIZARD_GUIDE.md)
- **Ekosistem ve Geçiş Kılavuzu:** [docs/system/ECOSYSTEM_AND_MIGRATION_GUIDE.md](../system/ECOSYSTEM_AND_MIGRATION_GUIDE.md)
- **Sistem Mimarisi ve Denetim:** [docs/system/SYSTEM_ARCHITEKTUR_UND_AUDIT_2026.md](../system/SYSTEM_ARCHITEKTUR_UND_AUDIT_2026.md)
- **MyPy Tip Kapısı Kılavuzu:** [docs/system/MYPY_TYPE_GATE_GUIDE.md](../system/MYPY_TYPE_GATE_GUIDE.md)
- **Statik Analiz Araç Zinciri Kılavuzu:** [docs/system/STATIC_ANALYSIS_TOOLCHAIN_GUIDE.md](../system/STATIC_ANALYSIS_TOOLCHAIN_GUIDE.md)
