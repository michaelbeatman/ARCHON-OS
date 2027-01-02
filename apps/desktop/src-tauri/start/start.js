const params = new URLSearchParams(location.search);
const fehler = params.get("fehler");
const art = params.get("art");
const titelEl = document.getElementById("titel");
const textEl = document.getElementById("text");
const spinnerEl = document.getElementById("spinner");
const aktionenEl = document.getElementById("aktionen");
const retryBtn = document.getElementById("btn-retry");
const logBtn = document.getElementById("btn-log");

window.__archonSetStatus = function (nachricht) {
  if (!fehler && textEl && typeof nachricht === "string" && nachricht.trim()) {
    textEl.textContent = nachricht.trim();
  }
};

if (fehler) {
  if (spinnerEl) spinnerEl.hidden = true;
  if (titelEl) {
    titelEl.textContent =
      art === "absturz" ? "Archon wurde unerwartet beendet" : "Archon konnte nicht starten";
  }
  if (textEl) textEl.textContent = fehler;
  if (aktionenEl) aktionenEl.hidden = false;
}

if (retryBtn) {
  retryBtn.addEventListener("click", () => {
    location.href = "/__archon_retry";
  });
}

if (logBtn) {
  logBtn.addEventListener("click", () => {
    location.href = "/__archon_open_log";
  });
}
