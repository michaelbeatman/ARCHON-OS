"""Titel und Oberflächentexte der Handbücher je Sprache (Startseite und Leseseiten)."""

from __future__ import annotations

# Schlüssel des Buchs: (Slug, Dateiname) je Variante. Reihenfolge = Anzeige, das erste ist hervorgehoben.
_DE = (
    ("erste-schritte", "01_erste_schritte"),
    ("benutzerhandbuch", "02_benutzerhandbuch"),
    ("funktionsuebersicht", "03_funktionsuebersicht"),
    ("boardroom-methoden", "05_boardroom_methoden"),
    ("technik-referenz", "04_technik_referenz"),
)
_INTL = (
    ("getting-started", "01_getting_started"),
    ("user-guide", "02_user_guide"),
    ("feature-overview", "03_feature_overview"),
    ("boardroom-methods", "05_boardroom_methods"),
    ("technical-reference", "04_technical_reference"),
)
TECH = 4  # Die Technik-Referenz gibt es nur auf Deutsch und Englisch.

# Je Sprache: fünfmal Titel und Vorspann, dann die Oberflächentexte in der Reihenfolge von _UI_KEYS.
_UI_KEYS = ("h2", "read", "read_first", "pdf_first", "as_pdf", "step1", "step2", "step3", "note",
            "toc", "more", "download", "eyebrow", "in_english")
_TEXT: dict[str, tuple[tuple[tuple[str, str], ...], tuple[str, ...]]] = {
    "de": (
        (
            ('Erste Schritte', 'In einer halben Stunde von der Installation zur ersten erledigten Aufgabe.'),
            ('Benutzerhandbuch', 'Acht typische Aufgaben, Schritt für Schritt, und alle Bereiche erklärt.'),
            ('Funktionsübersicht', 'Was Archon kann und wofür du es brauchst.'),
            ('Boardroom-Methoden', '82 Denkwerkzeuge, einfach erklärt, mit Beispiel.'),
            ('Technik-Referenz', 'Betrieb, Sicherheit und Schnittstellen für Administratoren und Entwickler.'),
        ),
        (
            'Handbücher',
            'Lesen',
            'Jetzt lesen',
            'Als PDF',
            'als PDF',
            'Archon installieren',
            'Ein KI-Modell verbinden',
            'Die erste Aufgabe abgeben',
            '',
            'Inhalt',
            'Weitere Handbücher',
            'Als PDF herunterladen',
            'Handbuch',
            '',
        ),
    ),
    "en": (
        (
            ('Getting Started', 'From installation to your first completed task in half an hour.'),
            ('User Guide', 'Eight typical jobs, step by step, and every area explained.'),
            ('Feature Overview', 'What Archon can do and what you need it for.'),
            ('Boardroom Methods', '82 thinking tools, explained simply, with examples.'),
            ('Technical Reference', 'Operation, security and interfaces for administrators and developers.'),
        ),
        (
            'Manuals',
            'Read',
            'Start reading',
            'Get the PDF',
            'as PDF',
            'Install Archon',
            'Connect an AI model',
            'Hand over your first task',
            'Screenshots show the German interface.',
            'Contents',
            'More manuals',
            'Download PDF',
            'Manual',
            '',
        ),
    ),
    "es": (
        (
            ('Primeros pasos', 'De la instalación a la primera tarea terminada en media hora.'),
            ('Manual de usuario', 'Ocho tareas habituales, paso a paso, y todas las áreas explicadas.'),
            ('Resumen de funciones', 'Qué puede hacer Archon y para qué te sirve.'),
            ('Métodos del Boardroom', '82 herramientas de pensamiento, explicadas con sencillez y con ejemplos.'),
            ('Referencia técnica', 'Operación, seguridad e interfaces para administradores y desarrolladores.'),
        ),
        (
            'Manuales',
            'Leer',
            'Empezar a leer',
            'En PDF',
            'en PDF',
            'Instalar Archon',
            'Conectar un modelo de IA',
            'Encargar la primera tarea',
            'Las capturas de pantalla muestran la interfaz en alemán.',
            'Contenido',
            'Más manuales',
            'Descargar PDF',
            'Manual',
            'en inglés',
        ),
    ),
    "fr": (
        (
            ('Premiers pas', "De l'installation à la première tâche terminée en une demi-heure."),
            ("Guide d'utilisation", 'Huit tâches courantes, pas à pas, et tous les domaines expliqués.'),
            ('Aperçu des fonctions', "Ce qu'Archon sait faire et à quoi il vous sert."),
            ('Méthodes du Boardroom', '82 outils de réflexion, expliqués simplement, avec des exemples.'),
            ('Référence technique', 'Exploitation, sécurité et interfaces pour administrateurs et développeurs.'),
        ),
        (
            'Manuels',
            'Lire',
            'Commencer la lecture',
            'En PDF',
            'en PDF',
            'Installer Archon',
            "Connecter un modèle d'IA",
            'Confier la première tâche',
            "Les captures d'écran montrent l'interface en allemand.",
            'Sommaire',
            'Autres manuels',
            'Télécharger le PDF',
            'Manuel',
            'en anglais',
        ),
    ),
    "it": (
        (
            ('Primi passi', "Dall'installazione alla prima attività completata in mezz'ora."),
            ('Manuale utente', 'Otto attività tipiche, passo dopo passo, e tutte le aree spiegate.'),
            ('Panoramica delle funzioni', 'Cosa sa fare Archon e a cosa ti serve.'),
            ('Metodi del Boardroom', '82 strumenti di pensiero, spiegati in modo semplice, con esempi.'),
            ('Riferimento tecnico', 'Gestione, sicurezza e interfacce per amministratori e sviluppatori.'),
        ),
        (
            'Manuali',
            'Leggi',
            'Inizia a leggere',
            'In PDF',
            'in PDF',
            'Installare Archon',
            'Collegare un modello di IA',
            'Affidare la prima attività',
            "Le schermate mostrano l'interfaccia in tedesco.",
            'Indice',
            'Altri manuali',
            'Scarica il PDF',
            'Manuale',
            'in inglese',
        ),
    ),
    "pt": (
        (
            ('Primeiros passos', 'Da instalação à primeira tarefa concluída em meia hora.'),
            ('Manual do utilizador', 'Oito tarefas típicas, passo a passo, e todas as áreas explicadas.'),
            ('Visão geral das funções', 'O que o Archon faz e para que precisa dele.'),
            ('Métodos do Boardroom', '82 ferramentas de pensamento, explicadas de forma simples, com exemplos.'),
            ('Referência técnica', 'Operação, segurança e interfaces para administradores e programadores.'),
        ),
        (
            'Manuais',
            'Ler',
            'Começar a ler',
            'Em PDF',
            'em PDF',
            'Instalar o Archon',
            'Ligar um modelo de IA',
            'Entregar a primeira tarefa',
            'As capturas de ecrã mostram a interface em alemão.',
            'Índice',
            'Mais manuais',
            'Descarregar PDF',
            'Manual',
            'em inglês',
        ),
    ),
    "nl": (
        (
            ('Aan de slag', 'Van installatie tot je eerste voltooide taak in een half uur.'),
            ('Gebruikershandleiding', 'Acht veelvoorkomende taken, stap voor stap, en alle onderdelen uitgelegd.'),
            ('Functieoverzicht', 'Wat Archon kan en waarvoor je het nodig hebt.'),
            ('Boardroom-methoden', '82 denkgereedschappen, eenvoudig uitgelegd, met voorbeelden.'),
            ('Technische referentie', 'Beheer, beveiliging en interfaces voor beheerders en ontwikkelaars.'),
        ),
        (
            'Handleidingen',
            'Lezen',
            'Begin met lezen',
            'Als PDF',
            'als PDF',
            'Archon installeren',
            'Een AI-model koppelen',
            'De eerste taak geven',
            'De schermafbeeldingen tonen de Duitse interface.',
            'Inhoud',
            'Meer handleidingen',
            'PDF downloaden',
            'Handleiding',
            'in het Engels',
        ),
    ),
    "pl": (
        (
            ('Pierwsze kroki', 'Od instalacji do pierwszego wykonanego zadania w pół godziny.'),
            ('Podręcznik użytkownika', 'Osiem typowych zadań krok po kroku i objaśnienie wszystkich obszarów.'),
            ('Przegląd funkcji', 'Co potrafi Archon i do czego ci się przyda.'),
            ('Metody Boardroom', '82 narzędzia myślenia, prosto wyjaśnione, z przykładami.'),
            ('Dokumentacja techniczna', 'Eksploatacja, bezpieczeństwo i interfejsy dla administratorów i programistów.'),
        ),
        (
            'Podręczniki',
            'Czytaj',
            'Zacznij czytać',
            'Jako PDF',
            'jako PDF',
            'Zainstaluj Archon',
            'Podłącz model AI',
            'Zleć pierwsze zadanie',
            'Zrzuty ekranu pokazują niemiecki interfejs.',
            'Spis treści',
            'Inne podręczniki',
            'Pobierz PDF',
            'Podręcznik',
            'po angielsku',
        ),
    ),
    "tr": (
        (
            ('İlk adımlar', 'Kurulumdan tamamlanan ilk göreve yarım saatte.'),
            ('Kullanım kılavuzu', 'Adım adım sekiz tipik görev ve tüm alanların açıklaması.'),
            ('İşlevlere genel bakış', 'Archon neler yapabilir ve ne işinize yarar.'),
            ('Boardroom yöntemleri', 'Örneklerle sade biçimde anlatılan 82 düşünme aracı.'),
            ('Teknik başvuru', 'Yöneticiler ve geliştiriciler için işletim, güvenlik ve arayüzler.'),
        ),
        (
            'Kılavuzlar',
            'Oku',
            'Okumaya başla',
            'PDF olarak',
            'PDF olarak',
            "Archon'u kurun",
            'Bir yapay zekâ modeli bağlayın',
            'İlk görevi verin',
            'Ekran görüntüleri Almanca arayüzü gösterir.',
            'İçindekiler',
            'Diğer kılavuzlar',
            'PDF indir',
            'Kılavuz',
            'İngilizce',
        ),
    ),
    "ru": (
        (
            ('Первые шаги', 'От установки до первой выполненной задачи за полчаса.'),
            ('Руководство пользователя', 'Восемь типичных задач шаг за шагом и объяснение всех разделов.'),
            ('Обзор функций', 'Что умеет Archon и для чего он вам нужен.'),
            ('Методы Boardroom', '82 инструмента мышления, простыми словами и с примерами.'),
            ('Технический справочник', 'Эксплуатация, безопасность и интерфейсы для администраторов и разработчиков.'),
        ),
        (
            'Руководства',
            'Читать',
            'Начать читать',
            'В PDF',
            'в PDF',
            'Установить Archon',
            'Подключить модель ИИ',
            'Поручить первую задачу',
            'На снимках экрана показан немецкий интерфейс.',
            'Содержание',
            'Другие руководства',
            'Скачать PDF',
            'Руководство',
            'на английском',
        ),
    ),
    "ja": (
        (
            ('はじめに', 'インストールから最初のタスク完了まで30分。'),
            ('ユーザーガイド', 'よくある8つの作業を手順ごとに、すべての画面も解説。'),
            ('機能の概要', 'Archonでできることと、役立つ場面。'),
            ('Boardroomの手法', '82の思考ツールを例とともにやさしく解説。'),
            ('技術リファレンス', '管理者と開発者向けの運用、セキュリティ、インターフェース。'),
        ),
        (
            'マニュアル',
            '読む',
            '読みはじめる',
            'PDFで見る',
            'PDF',
            'Archonをインストール',
            'AIモデルを接続',
            '最初のタスクを依頼',
            'スクリーンショットはドイツ語の画面です。',
            '目次',
            'ほかのマニュアル',
            'PDFをダウンロード',
            'マニュアル',
            '英語',
        ),
    ),
    "ko": (
        (
            ('시작하기', '설치부터 첫 작업 완료까지 30분.'),
            ('사용 설명서', '자주 하는 8가지 작업을 단계별로, 모든 영역까지 설명합니다.'),
            ('기능 개요', 'Archon이 할 수 있는 일과 필요한 이유.'),
            ('Boardroom 방법론', '82가지 사고 도구를 예시와 함께 쉽게 설명합니다.'),
            ('기술 참고서', '관리자와 개발자를 위한 운영, 보안, 인터페이스.'),
        ),
        (
            '설명서',
            '읽기',
            '읽기 시작',
            'PDF로 보기',
            'PDF',
            'Archon 설치',
            'AI 모델 연결',
            '첫 작업 맡기기',
            '스크린샷은 독일어 화면입니다.',
            '목차',
            '다른 설명서',
            'PDF 내려받기',
            '설명서',
            '영어',
        ),
    ),
    "zh": (
        (
            ('入门指南', '半小时内从安装到完成第一个任务。'),
            ('用户手册', '八个常见任务分步讲解，并介绍所有功能区。'),
            ('功能概览', 'Archon 能做什么，你为什么需要它。'),
            ('Boardroom 方法', '82 种思考工具，通俗讲解并附示例。'),
            ('技术参考', '面向管理员和开发者的运维、安全与接口说明。'),
        ),
        (
            '手册',
            '阅读',
            '开始阅读',
            'PDF 版',
            'PDF 版',
            '安装 Archon',
            '连接 AI 模型',
            '交付第一个任务',
            '截图显示的是德语界面。',
            '目录',
            '其他手册',
            '下载 PDF',
            '手册',
            '英文',
        ),
    ),
}

LANGS = tuple(_TEXT)
UI = {lang: dict(zip(_UI_KEYS, ui, strict=True)) for lang, (_, ui) in _TEXT.items()}


def folder(lang: str) -> str:
    """Ordner der Leseseiten unterhalb von site/, ohne Schrägstrich am Ende."""
    if lang == "de":
        return "de/handbuch"
    return "handbook" if lang == "en" else f"{lang}/handbook"


def books(lang: str) -> list[tuple[str, str, str, str]]:
    """(Slug, Dateiname, Titel, Vorspann) je Buch."""
    files = _DE if lang == "de" else _INTL
    return [(slug, name, title, lead) for (slug, name), (title, lead) in zip(files, _TEXT[lang][0], strict=True)]


def own_books(lang: str) -> list[int]:
    """Indizes der Bücher, die es in dieser Sprache selbst gibt."""
    return [i for i in range(5) if i != TECH or lang in ("de", "en")]
