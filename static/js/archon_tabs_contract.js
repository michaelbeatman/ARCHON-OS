/**
 * ARCHON OS — einheitlicher Tab-Vertrag für die klassische UI
 * ------------------------------------------------------------
 * Die Unter-Ansichten waren historisch auf drei verschiedene Arten gebaut:
 *   A) echte Panes (alle im DOM, nur ein-/ausgeblendet)
 *   B) Content-Replacement (Inhalt eines Containers wird ersetzt)
 *   C) ohne jede Kennung
 *
 * Dieses Modul ändert AUSSCHLIESSLICH Attribute, niemals Layout, Klassen oder
 * Text. Es setzt beim Anzeigen einer Ansicht:
 *
 *   Container der Umschalter : role="tablist" data-archon-tabs="<view-id>"
 *   Umschalter               : role="tab" data-tab="<slug>" aria-selected
 *                              aria-controls="<pane-id>" (nur Muster A)
 *   Panes                    : role="tabpanel" data-pane="<slug>" aria-hidden
 *   Muster B                 : der Inhalts-Container bekommt role="tabpanel",
 *                              data-pane spiegelt den aktiven Umschalter
 *
 * Ergebnis: aktiver Zustand ist maschinell lesbar (auch für Screenreader und
 * die React-Migration), Optik bleibt 1:1.
 */
(function () {
  "use strict";

  var VIEW_SELECTOR = '[id^="view-"]';
  var TILE_SELECTOR = '[class*="header-tile"], [role="tab"]';
  var ACTIVE_CLASS = "active-cadre-tab";

  function setAttr(el, name, value) {
    if (!el || el.getAttribute(name) === String(value)) return;
    el.setAttribute(name, value);
  }

  function slug(text) {
    return (text || "")
      .toLowerCase()
      .replace(/[äöüß]/g, function (c) {
        return { ä: "ae", ö: "oe", ü: "ue", ß: "ss" }[c];
      })
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40);
  }

  function labelOf(el) {
    var t = (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
    // Emoji-Präfixe entfernen, sonst wird der Slug unbrauchbar
    return t.replace(/^[^\wÄÖÜäöüß]+/, "");
  }

  function isVisible(el) {
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  /** Panes eines Views (Muster A): nur die Blätter der Pane-Ebene.
   *  Verschachtelte Container würden sonst ebenfalls als tabpanel markiert
   *  und die Zählung verfälschen. */
  function panesOf(view) {
    var all = [].slice.call(
      view.querySelectorAll('[id*="-pane"], [data-pane], [id*="-view-"]')
    ).filter(function (p) {
      // Die App-Views selbst (id="view-...") sind keine Panes
      return (p.id || "").indexOf("view-") !== 0;
    });
    return all.filter(function (p) {
      if (p === view) return false;
      var inner = all.some(function (o) {
        return o !== p && p.contains(o);
      });
      return !inner;
    });
  }

  /** aria-controls aus der Umschalter-ID ableiten: *-tab-btn-x -> *-pane-x */
  function controlsFor(view, tile, key) {
    var id = tile.id || "";
    var guesses = [];
    // Es gibt zwei Namensschemata: *-pane-* (Agentenkader, Finance) und
    // *-view-* (Operations: ops-subtab-kanban -> ops-view-kanban).
    [
      [/-tab-btn-([a-z0-9-]+)$/i, "-pane-$1"],
      [/-tab-btn-([a-z0-9-]+)$/i, "-view-$1"],
      [/-subtab-btn-([a-z0-9-]+)$/i, "-pane-$1"],
      [/-subtab-btn-([a-z0-9-]+)$/i, "-view-$1"],
      [/-subtab-([a-z0-9-]+)$/i, "-view-$1"],
      [/-subtab-([a-z0-9-]+)$/i, "-pane-$1"]
    ].forEach(function (pair) {
      if (pair[0].test(id)) guesses.push(id.replace(pair[0], pair[1]));
    });
    guesses.push((view.id || "view") + "-pane-" + key);

    for (var i = 0; i < guesses.length; i++) {
      var el = document.getElementById(guesses[i]);
      if (el) return el;
    }
    return null;
  }

  /** Container, der die Umschalter hält: Eltern mit >= 2 Kachel-Kindern. */
  function tablistsOf(view) {
    var lists = [];
    var tiles = [].slice.call(view.querySelectorAll(TILE_SELECTOR));
    var seen = [];
    tiles.forEach(function (tile) {
      var parent = tile.parentElement;
      if (!parent || seen.indexOf(parent) !== -1) return;
      var siblings = [].slice
        .call(parent.children)
        .filter(function (c) {
          return c.matches && c.matches(TILE_SELECTOR);
        });
      if (siblings.length >= 2) {
        seen.push(parent);
        lists.push({ container: parent, tiles: siblings });
      }
    });
    return lists;
  }

  function annotateView(view) {
    if (!view || !isVisible(view)) return;
    var viewId = view.id || "view";
    var panes = panesOf(view);

    tablistsOf(view).forEach(function (list) {
      setAttr(list.container, "role", "tablist");
      setAttr(list.container, "data-archon-tabs", viewId);

      list.tiles.forEach(function (tile) {
        var label = labelOf(tile);
        var key = slug(label) || slug(tile.id || "") || "tab";
        var active =
          tile.classList.contains(ACTIVE_CLASS) ||
          tile.getAttribute("aria-selected") === "true";

        setAttr(tile, "role", "tab");
        setAttr(tile, "data-tab", key);
        setAttr(tile, "aria-selected", active ? "true" : "false");

        var target = controlsFor(view, tile, key);
        if (target) {
          if (!target.id) target.id = viewId + "-pane-" + key;
          setAttr(tile, "aria-controls", target.id);
          setAttr(target, "role", "tabpanel");
          if (!target.getAttribute("data-pane")) setAttr(target, "data-pane", key);
          setAttr(target, "aria-hidden", active ? "false" : "true");
        }
      });
    });

    // Panes nur markieren, wenn es in diesem View auch Umschalter gibt
    var hasList = view.querySelector('[role="tablist"]');
    if (hasList) {
      panes.forEach(function (p) {
        var hidden = getComputedStyle(p).display === "none" || !isVisible(p);
        if (!p.getAttribute("role")) setAttr(p, "role", "tabpanel");
        if (hidden) setAttr(p, "aria-hidden", "true");
      });
    }

    // Muster B: kein Pane im DOM -> der Inhaltsbereich wird zum tabpanel
    if (!panes.length) {
      var active = view.querySelector('[role="tab"][aria-selected="true"]');
      var body =
        view.querySelector('[data-archon-pane-body]') ||
        [].slice
          .call(view.children)
          .filter(function (c) {
            return !c.matches('[role="tablist"]') && isVisible(c);
          })
          .sort(function (a, b) {
            var ra = a.getBoundingClientRect();
            var rb = b.getBoundingClientRect();
            return rb.width * rb.height - ra.width * ra.height;
          })[0];

      if (body) {
        setAttr(body, "data-archon-pane-body", "1");
        setAttr(body, "role", "tabpanel");
        setAttr(body, "data-pane", active ? active.getAttribute("data-tab") : "");
        if (active) active.setAttribute("aria-controls", body.id || viewId + "-content");
        if (!body.id) body.id = viewId + "-content";
      }
    }
  }


  /* ------------------------------------------------------------------
   * Aktivierung: Umschalten ohne Legacy-JS.
   * Im Original erledigt das die klassische App. Im React-Build gibt es
   * kein setTab - dort übernimmt dieser Zweig. Er ändert ausschließlich
   * display der Panes und die aria/active-Attribute, also keine Optik.
   * ------------------------------------------------------------------ */
  function canActivate() {
    return typeof window.setTab !== "function";
  }

  function activate(tile) {
    if (!canActivate()) return false;
    var targetId = tile.getAttribute("aria-controls");
    if (!targetId) return false;
    var target = document.getElementById(targetId);
    if (!target) return false;

    var list = tile.closest('[role="tablist"]');
    if (list) {
      [].slice.call(list.querySelectorAll('[role="tab"]')).forEach(function (t) {
        t.setAttribute("aria-selected", t === tile ? "true" : "false");
        t.classList.toggle(ACTIVE_CLASS, t === tile);
      });
    }

    // Panes derselben Gruppe: Geschwister des Ziels
    var parent = target.parentElement;
    if (parent) {
      [].slice.call(parent.children).forEach(function (p) {
        if (p === target) return;
        if (
          p.getAttribute("role") === "tabpanel" ||
          p.id.indexOf("-pane") !== -1 ||
          p.id.indexOf("-view-") !== -1
        ) {
          // Panes werden im Original per Klasse "hidden" UND per Inline-Style
          // versteckt - beides muss gesetzt werden, sonst bleibt das Ziel unsichtbar.
          p.classList.add("hidden");
          p.style.display = "none";
          p.setAttribute("aria-hidden", "true");
        }
      });
    }
    target.classList.remove("hidden");
    target.style.display = "";
    target.setAttribute("aria-hidden", "false");
    target.setAttribute("role", "tabpanel");
    return true;
  }

  function annotateAll() {
    [].slice.call(document.querySelectorAll(VIEW_SELECTOR)).forEach(annotateView);
  }

  var scheduled = false;
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(function () {
      scheduled = false;
      try {
        annotateAll();
      } catch (_) {
        /* niemals die UI blockieren */
      }
    });
  }

  // Umschalt-Funktionen des Originals umhüllen (nur beobachten, nicht ersetzen)
  [
    "setTab",
    "setOperationsTab",
    "setAgentSubTab",
    "setBoardroomTab",
    "setGallerySubTab",
    "setBrainStudioTab",
    "openLiveTabFromModal",
  ].forEach(function (name) {
    var orig = window[name];
    if (typeof orig !== "function" || orig.__archonWrapped) return;
    var wrapped = function () {
      var result = orig.apply(this, arguments);
      setTimeout(schedule, 0);
      setTimeout(schedule, 60);
      return result;
    };
    wrapped.__archonWrapped = true;
    window[name] = wrapped;
  });

  // Klicks auf Umschalter + Klassenänderungen nachziehen
  document.addEventListener(
    "click",
    function (e) {
      var tile = e.target && e.target.closest ? e.target.closest('[role="tab"]') : null;
      if (tile) activate(tile);
      if (e.target && e.target.closest && e.target.closest(TILE_SELECTOR)) {
        setTimeout(schedule, 0);
        setTimeout(schedule, 60);
      }
    },
    true
  );

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", schedule);
  } else {
    schedule();
  }

  // Leichtgewichtiger Beobachter: nur Klassen der Tablisten
  try {
    var mo = new MutationObserver(function () {
      schedule();
    });
    mo.observe(document.body, {
      subtree: true,
      // childList ist entscheidend: React haengt die Ansicht erst nach dem
      // ersten Lauf ein. Ohne childList blieb der Vertrag im React-Build leer.
      childList: true,
      attributes: true,
      attributeFilter: ["class", "style"],
    });
  } catch (_) {
    /* optional */
  }

  window.archonAnnotateTabs = annotateAll;
  window.archonTabSlug = slug;
})();
