# Oberflaeche bauen: ui/dist ist nicht eingecheckt, ein frischer Klon braucht diesen Schritt.
FROM node:22-slim@sha256:c88745c2d38bc82ba20d2bdfdb18423b1d2b8968dbcfc6dbae140044ed14b31e AS ui-build
WORKDIR /ui
COPY ui/package.json ui/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY ui/ ./
RUN npm run build

# Schlanke ARCX-Programme ohne fertiges Paket (clipen, llama.cpp, qsv, RTK, Sculta), aus festen Quellstaenden.
# Dauert beim ersten Bau deutlich laenger und braucht dabei Arbeitsspeicher. An mit ARCHON_WITH_SLIM_TOOLS=1.
# Der Update-Knopf setzt ARCHON_SLIM_*_REF in der .env. Leer heisst: der hier festgeschriebene Stand (gleich dem in
# backend/arcx_local/slim_sources.json). Jedes Programm hat seinen eigenen Schritt, das mit den haeufigsten Versionen
# steht hinten. So baut ein Update nur dieses Programm und die Schritte danach neu. In NAME.ref steht der gebaute Stand.
FROM rust:1-trixie@sha256:6b610a3d7898d4531aee71ec90b7ac072f128c323e5719af8ff8a97fd1fbe663 AS slim-build
ARG ARCHON_WITH_SLIM_TOOLS=0
RUN set -eu; mkdir -p /opt/slim/bin; \
    printf '%s\n' '#!/bin/sh' 'set -eu' 'git init -q "/src/$1"' 'cd "/src/$1"' \
      'git fetch -q --depth 1 "https://github.com/$2" "$3"' 'git checkout -q FETCH_HEAD' 'echo "$3" > "/opt/slim/bin/$1.ref"' \
      > /usr/local/bin/fetch-source; chmod +x /usr/local/bin/fetch-source; \
    [ "${ARCHON_WITH_SLIM_TOOLS}" = "1" ] || exit 0; \
    apt-get update; apt-get install -y --no-install-recommends git cmake g++
ARG ARCHON_SLIM_SCULTA_REF=
RUN set -eu; [ "${ARCHON_WITH_SLIM_TOOLS}" = "1" ] || exit 0; \
    fetch-source sculta wrong-nebula/sculta "${ARCHON_SLIM_SCULTA_REF:-b7079ac750f59270f8466f65af9dbf2e28db71de}"; \
    cargo install --locked --root /opt/slim --path /src/sculta/crates/sculta-cli
ARG ARCHON_SLIM_CLIPEN_REF=
RUN set -eu; [ "${ARCHON_WITH_SLIM_TOOLS}" = "1" ] || exit 0; \
    fetch-source clipen wrong-nebula/clipen "${ARCHON_SLIM_CLIPEN_REF:-c9d92b14ae34c35ffd7d5f10842fd93a5d9d482a}"; \
    cargo install --locked --root /opt/slim --path /src/clipen/crates/clipen-cli
# qsv: der Flicken auf das verschwundene Repository nihohit/cached wird entfernt, deshalb dort ohne --locked.
ARG ARCHON_SLIM_QSV_REF=
RUN set -eu; [ "${ARCHON_WITH_SLIM_TOOLS}" = "1" ] || exit 0; \
    fetch-source qsv dathere/qsv "${ARCHON_SLIM_QSV_REF:-376266e0d84f49b2bad93be286f7874df438628a}"; \
    sed -i '/nihohit\/cached/d' /src/qsv/Cargo.toml; \
    CARGO_NET_GIT_FETCH_WITH_CLI=true cargo install --root /opt/slim --path /src/qsv --bin qsvlite -F lite
# RTK wird ohne seinen BUSL-Teil gebaut (--no-default-features), also als reine Apache-2.0-Ausgabe.
ARG ARCHON_SLIM_RTK_REF=
RUN set -eu; [ "${ARCHON_WITH_SLIM_TOOLS}" = "1" ] || exit 0; \
    fetch-source rtk rtk-ai/rtk "${ARCHON_SLIM_RTK_REF:-33b7d8bbf049665a2092c3b2817087635f9ebe6f}"; \
    cargo install --locked --no-default-features --root /opt/slim --path /src/rtk
ARG ARCHON_SLIM_LLAMA_CPP_REF=
RUN set -eu; [ "${ARCHON_WITH_SLIM_TOOLS}" = "1" ] || exit 0; \
    fetch-source llama-cpp ggml-org/llama.cpp "${ARCHON_SLIM_LLAMA_CPP_REF:-2836c22f36f803f83b7bf6804f52f3d8ace96562}"; \
    cmake -S /src/llama-cpp -B /src/llama-cpp/build -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DGGML_NATIVE=OFF \
      -DLLAMA_CURL=OFF -DLLAMA_OPENSSL=OFF -DLLAMA_BUILD_TESTS=OFF; \
    cmake --build /src/llama-cpp/build -j4 --target llama-completion; \
    install -m 0755 /src/llama-cpp/build/bin/llama-completion /opt/slim/bin/

FROM python:3.13-slim@sha256:e48f59cdba69a3cbd9ed2cf0f348d90d45a8d350d98134cf1070bc106ee9ed90
# F-063: Multi-Arch-Index-Digest von python:3.13-slim (3.13.18-slim-trixie).
# Aufgeloest am 24.11.2026 via `docker buildx imagetools inspect python:3.13-slim`.

ARG TARGETARCH
WORKDIR /app

# Base CLI tools + Multi-Arch static Docker CLI (amd64 & arm64 / Apple Silicon)
# Debian 13 (trixie) ships no docker CLI binary in docker.io, so fetch static CLI for isolated sandboxes.
# WP-3 H-03: Tarball per SHA-256 verifiziert (kein ungeprueftes curl|tar).
ARG DOCKER_CLI_VERSION=27.3.1
ARG DOCKER_CLI_SHA256_AMD64=9b4f6fe406e50f9085ee474c451e2bb5adb119a03591f467922d3b4e2ddf31d3
ARG DOCKER_CLI_SHA256_ARM64=4da6a6c7502b7ab561675a5ff5ac192d9b49d76d0b8847cf17ade246122279f4
RUN set -eu; apt-get update && apt-get install -y --no-install-recommends git curl ca-certificates ffmpeg && \
    case "${TARGETARCH:-amd64}" in \
      arm64|aarch64) DOCKER_ARCH="aarch64"; DOCKER_SHA="${DOCKER_CLI_SHA256_ARM64}" ;; \
      *) DOCKER_ARCH="x86_64"; DOCKER_SHA="${DOCKER_CLI_SHA256_AMD64}" ;; \
    esac && \
    curl -fsSL "https://download.docker.com/linux/static/stable/${DOCKER_ARCH}/docker-${DOCKER_CLI_VERSION}.tgz" -o /tmp/docker-cli.tgz && \
    echo "${DOCKER_SHA}  /tmp/docker-cli.tgz" | sha256sum -c - && \
    tar -xz --strip-components=1 -C /usr/local/bin -f /tmp/docker-cli.tgz docker/docker && \
    rm -f /tmp/docker-cli.tgz && \
    chmod +x /usr/local/bin/docker && \
    rm -rf /var/lib/apt/lists/*

# B4: der 6-h-Restore-Gate laeuft im App-Container und braucht ein echtes
# `litestream restore`-Binary. Release-Tarball hash-gepinnt (offizielle
# checksums.txt v0.5.1), kein ungeprueftes curl|tar und kein pip-Install.
ARG LITESTREAM_VERSION=0.5.1
ARG LITESTREAM_SHA256_AMD64=a9584520f49ef3cfec3cb79fa8144ec5abc88e966b143e24e3a3dc87afdc9881
ARG LITESTREAM_SHA256_ARM64=6c60eea90c8ff1dfc526780951a6470d6754fa1ba040f8ed29b40d21048887c9
RUN set -eu; \
    case "${TARGETARCH:-amd64}" in \
      amd64|x86_64) LS_ARCH="x86_64"; LS_SHA="${LITESTREAM_SHA256_AMD64}" ;; \
      arm64|aarch64) LS_ARCH="arm64"; LS_SHA="${LITESTREAM_SHA256_ARM64}" ;; \
      *) echo "B4: unsupported TARGETARCH ${TARGETARCH}" >&2; exit 1 ;; \
    esac; \
    curl -fsSL "https://github.com/benbjohnson/litestream/releases/download/v${LITESTREAM_VERSION}/litestream-${LITESTREAM_VERSION}-linux-${LS_ARCH}.tar.gz" -o /tmp/litestream.tar.gz; \
    echo "${LS_SHA}  /tmp/litestream.tar.gz" | sha256sum -c -; \
    tar -xz -C /tmp -f /tmp/litestream.tar.gz litestream; \
    install -m 0755 /tmp/litestream /usr/local/bin/litestream; \
    rm -f /tmp/litestream /tmp/litestream.tar.gz; \
    /usr/local/bin/litestream version

# OpenCode fuer den ARCX-Baustein "opencode-agent" (rund 200 MB, abschaltbar mit
# ARCHON_WITH_OPENCODE=0). Offizielles npm-Paket, Version und SHA-256 gepinnt.
# "baseline" laeuft auch auf Prozessoren ohne AVX2.
ARG ARCHON_WITH_OPENCODE=1
ARG OPENCODE_VERSION=1.19.6
ARG OPENCODE_SHA256_AMD64=99493c1b96d102faa5e3807c5f2e20f7f1dfc2e5915f0c03c37663adc308a5be
ARG OPENCODE_SHA256_ARM64=a5931cbf47a2ddd72b966e2e46b7752902026f54d088736337a524ee198232e3
RUN set -eu; \
    [ "${ARCHON_WITH_OPENCODE}" = "1" ] || exit 0; \
    case "${TARGETARCH:-amd64}" in \
      amd64|x86_64) OC_PKG="opencode-linux-x64-baseline"; OC_SHA="${OPENCODE_SHA256_AMD64}" ;; \
      arm64|aarch64) OC_PKG="opencode-linux-arm64"; OC_SHA="${OPENCODE_SHA256_ARM64}" ;; \
      *) echo "opencode: unsupported TARGETARCH ${TARGETARCH}" >&2; exit 1 ;; \
    esac; \
    curl -fsSL "https://registry.npmjs.org/${OC_PKG}/-/${OC_PKG}-${OPENCODE_VERSION}.tgz" -o /tmp/opencode.tgz; \
    echo "${OC_SHA}  /tmp/opencode.tgz" | sha256sum -c -; \
    tar -xz -C /tmp -f /tmp/opencode.tgz package/bin/opencode; \
    install -m 0755 /tmp/package/bin/opencode /usr/local/bin/opencode; \
    rm -rf /tmp/package /tmp/opencode.tgz; \
    /usr/local/bin/opencode --version

# Claude Code fuer den ARCX-Baustein "claude-code" (rund 320 MB, ab Werk aus, an mit
# ARCHON_WITH_CLAUDE_CODE=1). Unveraendertes Originalpaket, Version und SHA-256 gepinnt.
# Wer ein Image damit weitergibt, braucht Anthropics Commercial Terms:
# https://code.claude.com/docs/en/legal-and-compliance
ARG ARCHON_WITH_CLAUDE_CODE=0
ARG CLAUDE_CODE_VERSION=2.1.358
ARG CLAUDE_CODE_SHA256_AMD64=2da49c7c61ec87f27789f9f2e0cbd40b39a1dffa156f10df74c3e674cd83368a
ARG CLAUDE_CODE_SHA256_ARM64=481284aeba50821b2ba3dbd10a9e94e348f85ccc3133b9b8b50ac80123693844
RUN set -eu; \
    [ "${ARCHON_WITH_CLAUDE_CODE}" = "1" ] || exit 0; \
    case "${TARGETARCH:-amd64}" in \
      amd64|x86_64) CC_PKG="claude-code-linux-x64"; CC_SHA="${CLAUDE_CODE_SHA256_AMD64}" ;; \
      arm64|aarch64) CC_PKG="claude-code-linux-arm64"; CC_SHA="${CLAUDE_CODE_SHA256_ARM64}" ;; \
      *) echo "claude-code: unsupported TARGETARCH ${TARGETARCH}" >&2; exit 1 ;; \
    esac; \
    curl -fsSL "https://registry.npmjs.org/@anthropic-ai/${CC_PKG}/-/${CC_PKG}-${CLAUDE_CODE_VERSION}.tgz" -o /tmp/claude.tgz; \
    echo "${CC_SHA}  /tmp/claude.tgz" | sha256sum -c -; \
    tar -xz -C /tmp -f /tmp/claude.tgz package/claude; \
    install -m 0755 /tmp/package/claude /usr/local/bin/claude; \
    rm -rf /tmp/package /tmp/claude.tgz; \
    /usr/local/bin/claude --version

# Codex fuer den ARCX-Baustein "codex" (rund 380 MB, Apache-2.0, ab Werk aus, an mit
# ARCHON_WITH_CODEX=1). Unveraenderte Originalprogramme, Version und SHA-256 gepinnt.
ARG ARCHON_WITH_CODEX=0
ARG CODEX_VERSION=0.180.0
ARG CODEX_SHA256_AMD64=237ce4730665925c4d49d870daf3a26605a24fdc60987abc939c47085ab44571
ARG CODEX_SHA256_ARM64=c023b0091a4ecbd300f3dccdda38c65b325149569afd3b23878a151ee6372c12
RUN set -eu; \
    [ "${ARCHON_WITH_CODEX}" = "1" ] || exit 0; \
    case "${TARGETARCH:-amd64}" in \
      amd64|x86_64) CX_ARCH="x64"; CX_DIR="x86_64-unknown-linux-musl"; CX_SHA="${CODEX_SHA256_AMD64}" ;; \
      arm64|aarch64) CX_ARCH="arm64"; CX_DIR="aarch64-unknown-linux-musl"; CX_SHA="${CODEX_SHA256_ARM64}" ;; \
      *) echo "codex: unsupported TARGETARCH ${TARGETARCH}" >&2; exit 1 ;; \
    esac; \
    curl -fsSL "https://registry.npmjs.org/@openai/codex/-/codex-${CODEX_VERSION}-linux-${CX_ARCH}.tgz" -o /tmp/codex.tgz; \
    echo "${CX_SHA}  /tmp/codex.tgz" | sha256sum -c -; \
    mkdir -p /opt/codex; \
    tar -xz -C /opt/codex --strip-components=3 --no-same-owner -f /tmp/codex.tgz \
      "package/vendor/${CX_DIR}/bin" "package/vendor/${CX_DIR}/codex-path" "package/vendor/${CX_DIR}/codex-package.json"; \
    ln -s /opt/codex/bin/codex /usr/local/bin/codex; \
    rm -f /tmp/codex.tgz; \
    /usr/local/bin/codex --version

# Programme aus der Stufe slim-build (leer ohne ARCHON_WITH_SLIM_TOOLS=1). libgomp1 braucht llama.cpp, Tesseract und Ghostscript OCRmyPDF.
ARG ARCHON_WITH_SLIM_TOOLS=0
RUN [ "${ARCHON_WITH_SLIM_TOOLS}" = "1" ] || exit 0; apt-get update && apt-get install -y --no-install-recommends \
    libgomp1 tesseract-ocr tesseract-ocr-deu ghostscript && rm -rf /var/lib/apt/lists/*
COPY --from=slim-build /opt/slim/bin/ /opt/slim/bin/

# Non-root runtime user & group
RUN groupadd -g 1000 streamlitgroup && \
    useradd -u 1000 -g streamlitgroup -m -s /bin/bash streamlituser

# Persistent runtime directories
RUN mkdir -p /app/data /app/data/inbox /app/agent_workspace /app/agent_workspace/builds /app/obsidian_vault /app/.hermes/profiles && \
    chown -R streamlituser:streamlitgroup /app

# Python dependencies
COPY --chown=streamlituser:streamlitgroup requirements.lock.txt .
# Reproduzierbare, hash-geprüfte Installation (Audit 23.11.2026).
# D09/S-9.2: kein ungepinntes Upgrade von pip mehr — das gepinnte Basisimage
# liefert eine feste pip-Version, sonst aendert sich der Resolver ohne Codechange.
# F002: dieselbe Regel gilt jetzt auch in CI: dort kommt pip und alle Helfer
# hash-geprueft aus requirements-ci.lock.txt (ohne pip-Upgrade-Schritt).
RUN pip install --no-cache-dir --require-hashes --no-deps -r requirements.lock.txt

# Complete application code & static assets (runs standalone even without bind-mount)
COPY --chown=streamlituser:streamlitgroup *.py ./
COPY --chown=streamlituser:streamlitgroup agent_profiles.json agents.json roles.json settings.json prompt_studio_catalog.json hermes_skills_index.json hermes_skills_cache.json ./
COPY --chown=streamlituser:streamlitgroup archon/ archon/
COPY --chown=streamlituser:streamlitgroup backend/ backend/
COPY --chown=streamlituser:streamlitgroup utils/ utils/
COPY --chown=streamlituser:streamlitgroup plugins/ plugins/
COPY --chown=streamlituser:streamlitgroup archon-nexus/ archon-nexus/
COPY --chown=streamlituser:streamlitgroup config/ config/
COPY --chown=streamlituser:streamlitgroup scripts/ scripts/
COPY --chown=streamlituser:streamlitgroup static/ static/
COPY --chown=streamlituser:streamlitgroup templates/ templates/
COPY --chown=streamlituser:streamlitgroup tools/ tools/
COPY --chown=streamlituser:streamlitgroup views/ views/
COPY --from=ui-build --chown=streamlituser:streamlitgroup /ui/dist/ ui/dist/
# D09-M5 + Tiefenscan #4: Alle Python-Module NACH den COPY-Schritten vorkompilieren,
# damit read_only:true beim Cold-Start nicht 230k LOC neu uebersetzt.
RUN python -m compileall -q *.py archon backend utils tools views && \
    chown -R streamlituser:streamlitgroup /app/archon /app/backend /app/utils /app/tools /app/views /app/__pycache__
RUN cp /app/agents.json /app/agent_workspace/agents.json && \
    cp /app/agents.json /app/data/agents.json && \
    chown -R streamlituser:streamlitgroup /app/agent_workspace /app/data

ARG ARCHON_BUILD_COMMIT=""
# Claude Code und Codex legen Anmeldung und Zustand hier ab, damit sie einen Neustart ueberstehen.
ENV PYTHONUNBUFFERED=1 \
    CLAUDE_CONFIG_DIR=/app/data/claude-code \
    CODEX_HOME=/app/data/codex \
    ARCHON_BUILD_COMMIT=${ARCHON_BUILD_COMMIT}

VOLUME ["/app/data", "/app/agent_workspace"]

USER streamlituser

EXPOSE 8501

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8501", "--no-access-log"]
