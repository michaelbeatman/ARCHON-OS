(function () {
  "use strict";

  // 1. Theme toggle (persisted dark/light override, hell ist Standard)
  var root = document.documentElement;
  root.classList.add("js");
  var announce = function (msg) {
    var s = document.getElementById("a11y-status");
    if (!s) return;
    s.textContent = "";
    window.setTimeout(function () { s.textContent = msg; }, 30);
  };
  try {
    var savedTheme = localStorage.getItem("archon-theme");
    if (savedTheme === "dark" || savedTheme === "light") {
      root.setAttribute("data-theme", savedTheme);
    }
  } catch (_) {}

  var themeBtn = document.querySelector("[data-theme-toggle]");
  if (themeBtn) {
    var syncLabel = function () {
      var cur = root.getAttribute("data-theme");
      if (!cur) {
        cur = "light";
      }
      themeBtn.textContent = themeBtn.getAttribute(cur === "dark" ? "data-light" : "data-dark") || (cur === "dark" ? "Light" : "Dark");
      themeBtn.setAttribute("aria-label", cur === "dark"
        ? (themeBtn.getAttribute("data-toggle-light-label") || "Switch to light theme")
        : (themeBtn.getAttribute("data-toggle-dark-label") || "Switch to dark theme"));
    };
    syncLabel();
    themeBtn.addEventListener("click", function () {
      var cur = root.getAttribute("data-theme");
      if (!cur) {
        cur = "light";
      }
      var next = cur === "dark" ? "light" : "dark";
      root.setAttribute("data-theme", next);
      try { localStorage.setItem("archon-theme", next); } catch (_) {}
      syncLabel();
      var stateMsg = cur === "light"
        ? (themeBtn.getAttribute("data-theme-on-light") || "Light theme enabled")
        : (themeBtn.getAttribute("data-theme-on-dark") || "Dark theme enabled");
      announce(stateMsg);
      applyThemeImages();
    });
  }

  // 2. Wrap <pre> blocks in clean terminal shell with non-overlapping header Copy button
  var copyLabel = document.body.getAttribute("data-copy") || "Copy";
  var copiedLabel = document.body.getAttribute("data-copied") || "Copied";
  document.querySelectorAll("pre").forEach(function (pre) {
    if (pre.parentElement && pre.parentElement.classList.contains("code-shell")) return;
    var shell = document.createElement("div");
    shell.className = "code-shell";
    var bar = document.createElement("div");
    bar.className = "code-bar";
    var langSpan = document.createElement("span");
    langSpan.textContent = pre.getAttribute("data-lang") || "shell";
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "copy-btn";
    btn.textContent = copyLabel;
    btn.addEventListener("click", function () {
      var text = pre.textContent || "";
      var done = function () {
        btn.textContent = copiedLabel;
        btn.setAttribute("aria-label", copiedLabel);
        announce(copiedLabel);
        setTimeout(function () {
          btn.textContent = copyLabel;
          btn.setAttribute("aria-label", copyLabel);
        }, 1600);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text, done); });
      } else {
        fallbackCopy(text, done);
      }
    });
    bar.appendChild(langSpan);
    bar.appendChild(btn);
    pre.parentNode.insertBefore(shell, pre);
    shell.appendChild(bar);
    shell.appendChild(pre);
  });

  // 3. Interactive Cockpit Tab Showcase
  var cockpit = document.querySelector("[data-cockpit]");
  if (cockpit) {
    var tabs = Array.prototype.slice.call(cockpit.querySelectorAll("[data-shot-tab]"));
    var figures = Array.prototype.slice.call(cockpit.querySelectorAll("[data-shot-panel]"));
    var thumbs = Array.prototype.slice.call(document.querySelectorAll("[data-shot-thumb]"));
    var titleEl = cockpit.querySelector("[data-cockpit-title]");
    var activate = function (idx) {
      tabs.forEach(function (el, i) {
        var on = i === idx;
        el.classList.toggle("is-active", on);
        el.setAttribute("aria-selected", on ? "true" : "false");
        el.setAttribute("tabindex", on ? "0" : "-1");
        if (on && titleEl) titleEl.textContent = "ARCHON OS // " + el.textContent.toUpperCase();
      });
      figures.forEach(function (el, i) {
        el.classList.toggle("is-active", i === idx);
        el.hidden = i !== idx;
      });
      thumbs.forEach(function (el, i) {
        el.classList.toggle("is-active", i === idx);
        el.setAttribute("aria-pressed", i === idx ? "true" : "false");
      });
    };
    tabs.forEach(function (el, i) { el.addEventListener("click", function () { activate(i); }); });
    cockpit.querySelector(".cockpit-tabs").addEventListener("keydown", function (e) {
      var current = 0;
      tabs.forEach(function (t, i) { if (t.getAttribute("aria-selected") === "true") current = i; });
      var next = current;
      if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (current + 1) % tabs.length;
      else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = (current - 1 + tabs.length) % tabs.length;
      else if (e.key === "Home") next = 0;
      else if (e.key === "End") next = tabs.length - 1;
      else return;
      e.preventDefault();
      activate(next);
      tabs[next].focus();
    });
    thumbs.forEach(function (el, i) { el.addEventListener("click", function () { activate(i); cockpit.scrollIntoView({ behavior: "smooth", block: "nearest" }); }); });
  }

  // 4. Bento Spotlight Cursor Tracking (desktop pointers only)
  if (window.matchMedia && window.matchMedia("(pointer: fine)").matches) {
    document.querySelectorAll(".feat").forEach(function (card) {
      card.addEventListener("pointermove", function (e) {
        var r = card.getBoundingClientRect();
        card.style.setProperty("--mx", (e.clientX - r.left) + "px");
        card.style.setProperty("--my", (e.clientY - r.top) + "px");
      });
    });
  }

  // 5. Multi-Layer Depth Parallax for Da-Vinci Silver Copperplate Stage & Creation Hands
  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!reduced) {
    var stage = document.querySelector(".davinci-layers");
    var creationStage = document.querySelector(".creation-davinci-stage");
    var faqStage = document.querySelector(".faq-davinci-stage");
    if (stage || creationStage || faqStage) {

      var updateParallax = function () {
        var sy = window.scrollY || 0;
        if (stage) {
          var yMain = Math.min(sy * 0.16, 180);
          var yDeep = Math.min(sy * 0.08, 90);
          stage.style.setProperty("--parallax-y", yMain.toFixed(1) + "px");
          stage.style.setProperty("--parallax-deep", (-yDeep).toFixed(1) + "px");
        }
        if (creationStage) {
          var r = creationStage.getBoundingClientRect();
          var centerDelta = (r.top + r.height * 0.5) - (window.innerHeight * 0.5);
          var cShift = Math.max(-56, Math.min(56, centerDelta * -0.14));
          creationStage.style.setProperty("--creation-parallax", cShift.toFixed(1) + "px");
        }
        if (faqStage) {
          var fr = faqStage.getBoundingClientRect();
          var fDelta = (fr.top + fr.height * 0.5) - (window.innerHeight * 0.5);
          var fShift = Math.max(-64, Math.min(64, fDelta * -0.16));
          faqStage.style.setProperty("--faq-parallax", fShift.toFixed(1) + "px");
        }

      };
      updateParallax();
      window.addEventListener("scroll", updateParallax, { passive: true });
    }

    // 6. Subtle Scroll Reveals
    if ("IntersectionObserver" in window) {
      document.documentElement.classList.add("reveal-ready");
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            io.unobserve(entry.target);
          }
        });
      }, { rootMargin: "0px 0px -40px 0px", threshold: 0.05 });
      document.querySelectorAll("[data-reveal]").forEach(function (el) { io.observe(el); });
    } else {
      document.querySelectorAll("[data-reveal]").forEach(function (el) { el.classList.add("is-visible"); });
    }
  } else {
    document.querySelectorAll("[data-reveal]").forEach(function (el) { el.classList.add("is-visible"); });
  }


  // 6b. Theme-synchronisierte Bilder: nur die aktive Variante wird geladen
  var themeImages = Array.prototype.slice.call(document.querySelectorAll("[data-theme-dark]"));
  var applyThemeImages = function () {
    var theme = root.getAttribute("data-theme");
    if (!theme) {
      theme = "light";
    }
    themeImages.forEach(function (img) {
      var target = img.getAttribute(theme === "light" ? "data-theme-light" : "data-theme-dark");
      if (target && img.getAttribute("src") !== target) img.setAttribute("src", target);
    });
  };
  applyThemeImages();

  // 8. Hero Quickstart Copy (mit Fallback ohne Clipboard-API)
  var copyCmdBtn = document.querySelector("[data-copy-cmd]");
  var quickstartEl = document.getElementById("quickstart-cmd");
  if (quickstartEl && copyCmdBtn) {
    copyCmdBtn.setAttribute("data-copy-cmd", quickstartEl.textContent.trim());
  }
  if (copyCmdBtn) {
    var copyDone = function () {
      var old = copyCmdBtn.textContent;
      copyCmdBtn.textContent = copiedLabel;
      copyCmdBtn.setAttribute("aria-label", copiedLabel);
      announce(copiedLabel);
      setTimeout(function () {
        copyCmdBtn.textContent = old;
        copyCmdBtn.setAttribute("aria-label", old);
      }, 1600);
    };
    copyCmdBtn.addEventListener("click", function () {
      var cmdEl = document.getElementById("quickstart-cmd");
      var text = (cmdEl && cmdEl.textContent ? cmdEl.textContent : "") || copyCmdBtn.getAttribute("data-copy-cmd") || "";
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(copyDone, function () { fallbackCopy(text, copyDone); });
      } else {
        fallbackCopy(text, copyDone);
      }
    });
  }
  function fallbackCopy(text, done) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (_) { ok = false; }
    document.body.removeChild(ta);
    if (ok) done();
    else announce(document.body.getAttribute("data-copy-failed") || "Copy failed — please select and copy the command manually.");
  }


  // 6c. Mobile Navigation (Hamburger, ARIA, Escape)
  var navToggle = document.querySelector("[data-nav-toggle]");
  var mainNav = document.getElementById("main-nav");
  if (navToggle && mainNav) {
    var setNav = function (open) {
      mainNav.classList.toggle("is-open", open);
      navToggle.setAttribute("aria-expanded", open ? "true" : "false");
    };
    navToggle.addEventListener("click", function () {
      setNav(navToggle.getAttribute("aria-expanded") !== "true");
    });
    mainNav.addEventListener("click", function (e) {
      if (e.target.closest("a")) setNav(false);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") setNav(false);
    });
  }

  // 7. Live Search & Category Filter on Phase 3 Directory Subpages
  var searchInput = document.querySelector("[data-dir-search]");
  var filterPills = Array.prototype.slice.call(document.querySelectorAll("[data-dir-cat]"));
  var dirItems = Array.prototype.slice.call(document.querySelectorAll("[data-dir-item]"));
  var countEl = document.querySelector("[data-dir-count]");
  if (dirItems.length && (searchInput || filterPills.length)) {
    var activeCat = "all";
    var applyFilter = function () {
      var q = searchInput ? searchInput.value.trim().toLowerCase() : "";
      var visible = 0;
      dirItems.forEach(function (item) {
        var cat = item.getAttribute("data-cat") || "";
        var txt = (item.textContent || "").toLowerCase();
        var matchCat = activeCat === "all" || cat === activeCat;
        var matchQ = !q || txt.indexOf(q) !== -1;
        var show = matchCat && matchQ;
        item.style.display = show ? "" : "none";
        if (show) visible++;
      });
      if (countEl) countEl.textContent = String(visible);
    };
    if (searchInput) searchInput.addEventListener("input", applyFilter);
    filterPills.forEach(function (pill) {
      pill.addEventListener("click", function () {
        activeCat = pill.getAttribute("data-dir-cat") || "all";
        filterPills.forEach(function (p) { p.classList.toggle("is-active", p === pill); });
        applyFilter();
      });
    });
  }
})();

/* Hochformat-Clips: immer nur einer spielt */
(function () {
  var clips = document.querySelectorAll('.clip video');
  clips.forEach(function (v) {
    v.addEventListener('play', function () {
      clips.forEach(function (o) { if (o !== v) o.pause(); });
    });
  });
})();

/* Startseite: Link vom Handy an den eigenen Rechner schicken (Teilen-Menü, sonst Mail) */
(function () {
  var link = document.querySelector("[data-share]");
  if (!link || !navigator.share) return;
  link.addEventListener("click", function (e) {
    e.preventDefault();
    navigator.share({ title: document.title, url: location.href.split("#")[0] }).catch(function () {});
  });
})();

/* Startseite: Uhrwerk läuft beim Scrollen schneller und ruht außerhalb des Bildes, Schalter klappt beim Erreichen um */
(function () {
  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var works = document.querySelector(".works");
  if (works && !reduced && works.getAnimations && window.IntersectionObserver) {
    var gears = works.getAnimations({ subtree: true });
    var hands = document.querySelector(".hands");
    var speed = 1, target = 1, lastY = window.scrollY, running = false;
    var step = function () {
      if (!running) return;
      var y = window.scrollY;
      target = 1 + Math.min(Math.abs(y - lastY) * 0.5, 14);
      lastY = y;
      speed += (target - speed) * (target > speed ? 0.25 : 0.04);
      gears.forEach(function (a) { a.playbackRate = speed; });
      window.requestAnimationFrame(step);
    };
    new IntersectionObserver(function (entries) {
      var visible = entries[0].isIntersecting;
      if (visible === running) return;
      running = visible;
      gears.forEach(function (a) { if (visible) a.play(); else a.pause(); });
      if (visible) { lastY = window.scrollY; window.requestAnimationFrame(step); }
    }).observe(works);
    gears.forEach(function (a) { a.pause(); });
    if (hands) {
      new IntersectionObserver(function (entries) {
        hands.classList.toggle("rest", !entries[0].isIntersecting);
      }).observe(hands);
    }
    var toggle = document.querySelector(".zero .switch");
    if (toggle) {
      toggle.classList.add("off");
      var io = new IntersectionObserver(function (entries) {
        if (!entries[0].isIntersecting) return;
        toggle.classList.remove("off");
        io.disconnect();
      }, { threshold: 1, rootMargin: "0px 0px -18% 0px" });
      io.observe(toggle);
    }
  }
})();
