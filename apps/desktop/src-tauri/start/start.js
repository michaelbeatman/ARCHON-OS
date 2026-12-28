const fehler = new URLSearchParams(location.search).get("fehler");
if (fehler) {
  document.getElementById("titel").textContent = "Archon konnte nicht starten";
  document.getElementById("text").textContent = fehler;
}
