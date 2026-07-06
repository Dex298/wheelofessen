const crypto = require("crypto");
const fs = require("fs");
const http = require("http");
const path = require("path");

const port = Number(process.env.PORT || 3000);
const rootDir = __dirname;
const configPath = path.join(rootDir, "config.json");
const outputPath = path.join(rootDir, "output.json");

const staticFiles = new Map([
  ["/", "index.html"],
  ["/admin", "admin.html"],
  ["/styles.css", "styles.css"],
  ["/run.js", "run.js"],
  ["/admin.js", "admin.js"],
  ["/assets/happy-happy-cat.gif", path.join("assets", "happy-happy-cat.gif")]
]);

function sendJson(response, statusCode, data) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(JSON.stringify(data, null, 2));
}

function sendText(response, statusCode, text) {
  response.writeHead(statusCode, {
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(text);
}

function serveFile(response, fileName) {
  const filePath = path.join(rootDir, fileName);
  const extension = path.extname(fileName);
  const types = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".gif": "image/gif"
  };

  fs.readFile(filePath, (error, content) => {
    if (error) {
      sendText(response, 404, "Not found");
      return;
    }

    response.writeHead(200, {
      "Content-Type": types[extension] || "application/octet-stream",
      "Cache-Control": "no-store"
    });
    response.end(content);
  });
}

function readJsonFile(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return fallback;
  }
}

function writeJsonFile(filePath, data) {
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`);
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) {
        request.destroy();
        reject(new Error("Request body is too large"));
      }
    });
    request.on("end", () => resolve(body));
    request.on("error", reject);
  });
}

function isValidConfig(config) {
  const wheels = config && config.wheels;
  if (!Array.isArray(wheels) || wheels.length === 0) {
    return false;
  }

  const ids = new Set();
  for (const wheel of wheels) {
    if (!wheel || typeof wheel.id !== "string" || typeof wheel.name !== "string") {
      return false;
    }
    if (ids.has(wheel.id) || !Array.isArray(wheel.entries)) {
      return false;
    }
    ids.add(wheel.id);

    for (const entry of wheel.entries) {
      const hasValidRoute = entry.nextWheelId === null || typeof entry.nextWheelId === "string";
      const hasValidCheat = entry.cheat === undefined || typeof entry.cheat === "boolean";
      if (!entry || typeof entry.id !== "string" || typeof entry.label !== "string" || !hasValidRoute || !hasValidCheat) {
        return false;
      }
    }
  }

  return true;
}

function sanitizeConfig(config) {
  return {
    wheels: config.wheels.map((wheel) => {
      let cheatAlreadyUsed = false;

      return {
        id: wheel.id,
        name: wheel.name.trim() || "Untitled wheel",
        entries: wheel.entries.map((entry) => {
          const useCheat = Boolean(entry.cheat) && !cheatAlreadyUsed;
          cheatAlreadyUsed = cheatAlreadyUsed || useCheat;

          return {
            id: entry.id,
            label: entry.label.trim() || "Untitled",
            nextWheelId: entry.nextWheelId || null,
            cheat: useCheat
          };
        })
      };
    })
  };
}

function loadConfig() {
  const config = readJsonFile(configPath, null);
  if (isValidConfig(config)) {
    return sanitizeConfig(config);
  }

  const fallback = {
    wheels: [
      {
        id: "main",
        name: "Main Wheel",
        entries: [
          { id: "main-a", label: "a", nextWheelId: null },
          { id: "main-b", label: "b", nextWheelId: null }
        ]
      }
    ]
  };
  writeJsonFile(configPath, fallback);
  return fallback;
}

function getOutput() {
  if (!fs.existsSync(outputPath)) {
    return null;
  }

  return readJsonFile(outputPath, null);
}

function findWheel(config, id) {
  return config.wheels.find((wheel) => wheel.id === id) || config.wheels[0];
}

function findBonusWheel(config) {
  return config.wheels.find((wheel) => wheel.id === "bonus") ||
    config.wheels.find((wheel) => wheel.name.toLowerCase().includes("bonus"));
}

function findEntryIndex(wheel, entryId) {
  const index = wheel.entries.findIndex((entry) => entry.id === entryId);
  return index >= 0 ? index : 0;
}

function createEmptyOutput(config) {
  return {
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    completed: false,
    activeWheelId: config.wheels[0].id,
    finalResult: null,
    path: []
  };
}

function normalizeOutput(config, output) {
  if (!output || !Array.isArray(output.path)) {
    return createEmptyOutput(config);
  }

  const activeWheelId = findWheel(config, output.activeWheelId).id;
  return {
    createdAt: output.createdAt || new Date().toISOString(),
    updatedAt: output.updatedAt || new Date().toISOString(),
    completed: Boolean(output.completed),
    activeWheelId,
    finalResult: output.finalResult || null,
    path: output.path
  };
}

function resultPayload(config) {
  const output = getOutput();
  return {
    config,
    output: output ? normalizeOutput(config, output) : null,
    outputExists: Boolean(output)
  };
}

function spin(config) {
  const existingOutput = getOutput();
  const output = normalizeOutput(config, existingOutput);

  if (existingOutput && output.completed) {
    return { config, output, outputExists: true, reused: true, spunStep: null };
  }

  const wheel = findWheel(config, output.activeWheelId);
  if (!wheel.entries.length) {
    output.completed = true;
    output.finalResult = {
      wheelId: wheel.id,
      wheelName: wheel.name,
      entryId: null,
      entryLabel: "No segments"
    };
    output.updatedAt = new Date().toISOString();
    writeJsonFile(outputPath, output);
    return { config, output, outputExists: true, reused: false, spunStep: null };
  }

  const cheatIndex = wheel.entries.findIndex((entry) => entry.cheat);
  const selectedIndex = cheatIndex >= 0 ? cheatIndex : crypto.randomInt(wheel.entries.length);
  const entry = wheel.entries[selectedIndex];
  const nextWheel = entry.nextWheelId ? config.wheels.find((candidate) => candidate.id === entry.nextWheelId) : null;
  const step = {
    wheelId: wheel.id,
    wheelName: wheel.name,
    entryId: entry.id,
    entryLabel: entry.label,
    entryIndex: selectedIndex,
    cheated: Boolean(entry.cheat),
    nextWheelId: nextWheel ? nextWheel.id : null,
    nextWheelName: nextWheel ? nextWheel.name : null,
    selectedAt: new Date().toISOString()
  };

  output.path.push(step);
  output.activeWheelId = nextWheel ? nextWheel.id : wheel.id;
  output.completed = !nextWheel;
  output.finalResult = {
    wheelId: wheel.id,
    wheelName: wheel.name,
    entryId: entry.id,
    entryLabel: entry.label
  };
  output.updatedAt = step.selectedAt;

  writeJsonFile(outputPath, output);
  return { config, output, outputExists: true, reused: false, spunStep: step };
}

function goToBonus(config) {
  const bonusWheel = findBonusWheel(config);
  if (!bonusWheel) {
    return { error: "Bonus wheel is not configured" };
  }

  const existingOutput = getOutput();
  const output = normalizeOutput(config, existingOutput);

  const now = new Date().toISOString();
  output.activeWheelId = bonusWheel.id;
  output.completed = false;
  output.finalResult = null;
  output.updatedAt = now;
  output.path.push({
    wheelId: "bonus-choice",
    wheelName: "Bonus choice",
    entryId: bonusWheel.id,
    entryLabel: `Go to ${bonusWheel.name}`,
    entryIndex: -1,
    cheated: false,
    nextWheelId: bonusWheel.id,
    nextWheelName: bonusWheel.name,
    selectedAt: now
  });

  writeJsonFile(outputPath, output);
  return { config, output, outputExists: true, reused: false, bonusStep: output.path.at(-1) };
}

async function handleApi(request, response, pathname) {
  try {
    if (request.method === "GET" && pathname === "/api/config") {
      sendJson(response, 200, loadConfig());
      return;
    }

    if (request.method === "PUT" && pathname === "/api/config") {
      const body = await readBody(request);
      const config = JSON.parse(body);
      if (!isValidConfig(config)) {
        sendJson(response, 400, { error: "Invalid config shape" });
        return;
      }

      const sanitized = sanitizeConfig(config);
      writeJsonFile(configPath, sanitized);
      sendJson(response, 200, sanitized);
      return;
    }

    if (request.method === "GET" && pathname === "/api/output") {
      sendJson(response, 200, resultPayload(loadConfig()));
      return;
    }

    if (request.method === "POST" && pathname === "/api/spin") {
      sendJson(response, 200, spin(loadConfig()));
      return;
    }

    if (request.method === "POST" && pathname === "/api/bonus") {
      const result = goToBonus(loadConfig());
      if (result.error) {
        sendJson(response, 404, { error: result.error });
        return;
      }
      sendJson(response, 200, result);
      return;
    }

    sendJson(response, 404, { error: "API route not found" });
  } catch (error) {
    sendJson(response, 500, { error: error.message || "Server error" });
  }
}

const server = http.createServer((request, response) => {
  const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);
  const pathname = url.pathname.replace(/\/$/, "") || "/";

  if (pathname.startsWith("/api/")) {
    handleApi(request, response, pathname);
    return;
  }

  if (staticFiles.has(pathname)) {
    serveFile(response, staticFiles.get(pathname));
    return;
  }

  sendText(response, 404, "Not found");
});

server.listen(port, () => {
  console.log(`Layered wheel running at http://localhost:${port}`);
  console.log(`Admin configuration at http://localhost:${port}/admin`);
});
