#!/usr/bin/env node
"use strict";

/**
 * Archon OS MCP server — npm launcher.
 *
 * This package does not reimplement the MCP server. It locates a Python 3
 * interpreter and runs `python -m archon_os_mcp --stdio`, installing the
 * `archon-operating-system` PyPI package into a private venv on first use.
 *
 * Overrides:
 *   ARCHON_MCP_PYTHON   absolute path to a Python 3.10+ interpreter
 *   ARCHON_MCP_NO_INSTALL=1   never pip-install; fail if the module is missing
 */

const { spawnSync, spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const MODULE = "archon_os_mcp";
const PYPI_SPEC = "archon-operating-system";

function log(msg) {
  process.stderr.write(`[archon-mcp] ${msg}\n`);
}

function findPython() {
  if (process.env.ARCHON_MCP_PYTHON) {
    return { cmd: process.env.ARCHON_MCP_PYTHON, args: [] };
  }
  const candidates =
    process.platform === "win32"
      ? [
          { cmd: "python", args: [] },
          { cmd: "py", args: ["-3"] },
          { cmd: "python3", args: [] },
        ]
      : [
          { cmd: "python3", args: [] },
          { cmd: "python", args: [] },
        ];

  for (const candidate of candidates) {
    const probe = spawnSync(candidate.cmd, [...candidate.args, "-c", "import sys; print(sys.version_info[0])"], {
      encoding: "utf8",
    });
    if (probe.status === 0 && probe.stdout.trim() === "3") {
      return candidate;
    }
  }
  return null;
}

function hasModule(python) {
  const probe = spawnSync(python.cmd, [...python.args, "-c", `import ${MODULE}`], {
    encoding: "utf8",
    stdio: "ignore",
  });
  return probe.status === 0;
}

function venvPython(venvDir) {
  return process.platform === "win32"
    ? path.join(venvDir, "Scripts", "python.exe")
    : path.join(venvDir, "bin", "python");
}

function ensureInstalled(python) {
  if (hasModule(python)) return python;

  if (process.env.ARCHON_MCP_NO_INSTALL === "1") {
    log(`module ${MODULE} is not installed and ARCHON_MCP_NO_INSTALL=1`);
    process.exit(1);
  }

  const venvDir = path.join(os.homedir(), ".archon-mcp", "venv");
  const target = venvPython(venvDir);

  if (!fs.existsSync(target)) {
    log(`creating private venv at ${venvDir}`);
    fs.mkdirSync(path.dirname(venvDir), { recursive: true });
    const created = spawnSync(python.cmd, [...python.args, "-m", "venv", venvDir], { stdio: "inherit" });
    if (created.status !== 0) {
      log("could not create venv; run `pip install archon-operating-system` manually");
      process.exit(1);
    }
  }

  const venvPy = { cmd: target, args: [] };
  if (!hasModule(venvPy)) {
    log(`installing ${PYPI_SPEC} (first run only)`);
    const installed = spawnSync(target, ["-m", "pip", "install", "--quiet", "--upgrade", PYPI_SPEC], {
      stdio: "inherit",
    });
    if (installed.status !== 0) {
      log(`install failed; run \`pip install ${PYPI_SPEC}\` manually`);
      process.exit(1);
    }
  }
  return venvPy;
}

const basePython = findPython();
if (!basePython) {
  log("no Python 3 interpreter found. Install Python 3.10+ or set ARCHON_MCP_PYTHON.");
  process.exit(1);
}

const python = ensureInstalled(basePython);

// Forward our argv to the Python entry point.
const argv = process.argv.slice(2);
const args = argv.length > 0 ? ["-m", MODULE, ...argv] : ["-m", MODULE, "--stdio"];

const child = spawn(python.cmd, [...python.args, ...args], { stdio: "inherit" });

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    if (!child.killed) child.kill(signal);
  });
}

child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exit(code === null ? 1 : code);
});

child.on("error", (err) => {
  log(`failed to start python: ${err.message}`);
  process.exit(1);
});
