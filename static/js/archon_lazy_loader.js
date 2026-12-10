/**
 * Archon OS On-Demand Lazy Script Loader (M135)
 *
 * Defers downloading and parsing heavy optional / ERP-Alpha / Studio scripts
 * until the user actually opens the corresponding view or triggers its shortcut.
 * Preserves full backward compatibility with `typeof fn === "function"` checks
 * and inline `onclick="..."` handlers.
 */
(function () {
  "use strict";

  if (window.archonLazyLoader) return;

  const MODULES = {
    erp: {
      src: "/static/erp_studio.js?v=2026111113",
      exports: ["initItemsView", "initOperationsErpView"],
    },
    crm: {
      src: "/static/js/crm_studio.js?v=2026112801",
      exports: ["initAddressesView"],
    },
    finance: {
      src: "/static/js/finance_controller.js?v=2026112047",
      exports: ["initFinanceView"],
    },
    watchdog: {
      src: "/static/js/watchdog_controller.js?v=2026111113",
      exports: ["initWatchdogView", "switchWatchdogSubTab"],
    },
    prompt_studio: {
      src: "/static/js/prompt_studio.js?v=2026112801",
      exports: ["openSurePromptsModal", "closeSurePromptsModal", "optimizePromptWithAI"],
    },
    css_live_studio: {
      src: "/static/js/css_live_studio.js?v=2026120328",
      exports: ["toggleCssStudio", "reapplyArchonStudioToDOM"],
      onLoad: function () {
        if (typeof window.archonStudioAutoInit === "function") {
          try {
            window.archonStudioAutoInit();
          } catch (err) {
            console.warn("[ArchonLazy] archonStudioAutoInit failed:", err);
          }
        }
      },
    },
    research_lab: {
      src: "/static/js/research_lab.js?v=2026112201",
      exports: ["switchResearchSubTab"],
    },
    boardroom_war_room: {
      src: "/static/js/boardroom_war_room.js?v=2026120701",
      exports: ["initBoardroomWarRoom", "runBoardroomWarRoom"],
    },
    boardroom_trading_desk: {
      src: "/static/js/boardroom_trading_desk.js?v=2026121001",
      exports: ["initBoardroomTradingDesk", "runBoardroomTradingDesk", "stopBoardroomTradingDesk"],
    },
  };

  const _inFlight = {};
  const _loaded = {};

  function loadModule(key) {
    const def = MODULES[key];
    if (!def) return Promise.reject(new Error("Unknown lazy module: " + key));
    if (_loaded[key]) return Promise.resolve();
    if (_inFlight[key]) return _inFlight[key];

    _inFlight[key] = new Promise(function (resolve, reject) {
      const script = document.createElement("script");
      script.src = def.src;
      script.async = false;
      script.onload = function () {
        _loaded[key] = true;
        delete _inFlight[key];
        if (typeof def.onLoad === "function") {
          def.onLoad();
        }
        resolve();
      };
      script.onerror = function (err) {
        delete _inFlight[key];
        console.error("[ArchonLazy] Failed to load module:", key, def.src, err);
        reject(err);
      };
      document.head.appendChild(script);
    });

    return _inFlight[key];
  }

  function installStubs() {
    Object.keys(MODULES).forEach(function (key) {
      const def = MODULES[key];
      def.exports.forEach(function (fnName) {
        if (typeof window[fnName] === "function" && !window[fnName].__archonLazyStub) {
          return;
        }
        const stub = function () {
          const ctx = this;
          const args = Array.prototype.slice.call(arguments);
          return loadModule(key).then(function () {
            const realFn = window[fnName];
            if (typeof realFn === "function" && realFn !== stub && !realFn.__archonLazyStub) {
              return realFn.apply(ctx, args);
            }
            return undefined;
          });
        };
        stub.__archonLazyStub = true;
        stub.__archonLazyModule = key;
        window[fnName] = stub;
      });
    });
  }

  // Lightweight Alt+S bootstrap for CSS Live Studio (removed once loaded)
  function _altSBootstrap(e) {
    if (_loaded.css_live_studio) {
      document.removeEventListener("keydown", _altSBootstrap);
      return;
    }
    if (e.altKey && (e.key === "s" || e.key === "S" || e.code === "KeyS")) {
      e.preventDefault();
      document.removeEventListener("keydown", _altSBootstrap);
      loadModule("css_live_studio").then(function () {
        if (typeof window.toggleCssStudio === "function" && !window.toggleCssStudio.__archonLazyStub) {
          window.toggleCssStudio();
        }
      });
    }
  }
  document.addEventListener("keydown", _altSBootstrap);

  installStubs();

  window.archonLazyLoader = {
    load: loadModule,
    isLoaded: function (key) {
      return Boolean(_loaded[key]);
    },
    modules: MODULES,
  };
})();
