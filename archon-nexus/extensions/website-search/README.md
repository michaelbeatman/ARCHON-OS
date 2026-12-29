# Website durchsuchen

Manche Websites bieten seit Ende 2026 unter `/.well-known/search` eine Suche eigens für KI-Agenten an („Search for Agents“ von Cloudflare). Der Baustein fragt sie ab und gibt die Textstellen weiter. Das spart Tokens, weil keine ganzen Seiten gelesen werden.

Zum Ausprobieren: `developers.cloudflare.com` oder `blog.cloudflare.com`.

Bietet eine Website das nicht an, sagt der Baustein es. Dann hilft Scrapling. Für die eigene Website schaltest du die Suche bei Cloudflare unter **AI Search** ein.
