const palette = [
  "#176f79",
  "#f0b35b",
  "#dc5f49",
  "#4d8f68",
  "#355c9a",
  "#8a5a9f",
  "#d78345",
  "#5797a8",
  "#a3a04f",
  "#c54f73"
];

let state = {
  config: { wheels: [] },
  output: null,
  outputExists: false,
  activeWheelId: null,
  rotation: -Math.PI / 2,
  spinning: false
};

const canvas = document.querySelector("#wheelCanvas");
const context = canvas.getContext("2d");
const wheelStage = document.querySelector("#wheelStage");
const pathStack = document.querySelector("#pathStack");
const currentWheelName = document.querySelector("#currentWheelName");
const latestResult = document.querySelector("#latestResult");
const outputStatus = document.querySelector("#outputStatus");
const runHint = document.querySelector("#runHint");
const spinButton = document.querySelector("#spinButton");
const spinButtonLabel = document.querySelector("#spinButtonLabel");
const bonusButton = document.querySelector("#bonusButton");
const finalResultText = document.querySelector("#finalResultText");
const finalResultMeta = document.querySelector("#finalResultMeta");

function getWheel(id) {
  return state.config.wheels.find((wheel) => wheel.id === id) || state.config.wheels[0] || { entries: [], name: "No wheel" };
}

function getEntryColor(index) {
  return palette[index % palette.length];
}

function getBonusWheel() {
  return state.config.wheels.find((wheel) => wheel.id === "bonus") ||
    state.config.wheels.find((wheel) => wheel.name.toLowerCase().includes("bonus"));
}

function normalizeAngle(angle) {
  const fullCircle = Math.PI * 2;
  return ((angle % fullCircle) + fullCircle) % fullCircle;
}

async function fetchJson(url, options) {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || "Request failed");
  }
  return data;
}

async function loadState() {
  const data = await fetchJson("/api/output");
  state.config = data.config;
  state.output = data.output;
  state.outputExists = data.outputExists;
  state.activeWheelId = data.output ? data.output.activeWheelId : state.config.wheels[0]?.id;
  render();
}

function render() {
  const wheel = getWheel(state.activeWheelId);
  const lastStep = state.output?.path?.at(-1);
  const isComplete = Boolean(state.output?.completed);
  const finalResult = state.output?.finalResult;
  const bonusWheel = getBonusWheel();

  currentWheelName.textContent = wheel.name;
  latestResult.textContent = lastStep ? lastStep.entryLabel : "Ready";
  wheelStage.classList.toggle("is-final", isComplete);
  finalResultText.textContent = finalResult?.entryLabel || "No result";
  finalResultMeta.textContent = finalResult?.wheelName ? `From ${finalResult.wheelName}` : "";

  if (!state.outputExists) {
    outputStatus.textContent = "No output.json yet. Spin once to create it.";
    runHint.textContent = "After a result is saved, this page will reuse output.json until that file is deleted.";
  } else if (isComplete) {
    outputStatus.textContent = "output.json has a completed result. Delete output.json to reset.";
    runHint.textContent = "Delete output.json to unlock a new run.";
  } else {
    outputStatus.textContent = "output.json exists. Continue from the saved wheel.";
    runHint.textContent = "The current flow is saved. Refreshing will keep this exact state.";
  }

  spinButton.disabled = state.spinning || isComplete || !wheel.entries.length;
  bonusButton.hidden = !isComplete || !bonusWheel || finalResult?.wheelId === bonusWheel.id;
  bonusButton.disabled = state.spinning || !bonusWheel;
  spinButtonLabel.textContent = isComplete
    ? "Locked"
    : state.output?.path?.length
      ? "Continue"
      : "Spin";

  renderPath();
  drawWheel();
}

async function goToBonusWheel() {
  const bonusWheel = getBonusWheel();
  if (!bonusWheel || state.spinning) {
    return;
  }

  const wantsBonus = window.confirm(`Go to ${bonusWheel.name}?`);
  if (!wantsBonus) {
    return;
  }

  try {
    const data = await fetchJson("/api/bonus", { method: "POST" });
    state.config = data.config;
    state.output = data.output;
    state.outputExists = data.outputExists;
    state.activeWheelId = data.output.activeWheelId;
    state.rotation = -Math.PI / 2;
    latestResult.textContent = bonusWheel.name;
    render();
  } catch (error) {
    latestResult.textContent = error.message;
  }
}

function renderPath() {
  pathStack.replaceChildren();

  if (!state.output?.path?.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "Spin results will appear here.";
    pathStack.append(empty);
    return;
  }

  state.output.path.forEach((item) => {
    const node = document.createElement("div");
    node.className = "path-item";
    node.innerHTML = `<strong></strong><span></span>`;
    node.querySelector("strong").textContent = item.entryLabel;
    node.querySelector("span").textContent = item.nextWheelName
      ? `${item.wheelName} -> ${item.nextWheelName}`
      : item.wheelName;
    pathStack.append(node);
  });
}

function drawWheel() {
  const wheel = getWheel(state.activeWheelId);
  const entries = wheel.entries.length ? wheel.entries : [{ label: "No segments" }];
  const size = canvas.width;
  const center = size / 2;
  const radius = center - 22;
  const slice = (Math.PI * 2) / entries.length;

  context.clearRect(0, 0, size, size);

  entries.forEach((entry, index) => {
    const start = state.rotation + index * slice;
    const end = start + slice;

    context.beginPath();
    context.moveTo(center, center);
    context.arc(center, center, radius, start, end);
    context.closePath();
    context.fillStyle = getEntryColor(index);
    context.fill();

    context.strokeStyle = "rgba(255,255,255,0.9)";
    context.lineWidth = 6;
    context.stroke();

    drawSegmentLabel(entry.label, start + slice / 2, radius);
  });

  context.beginPath();
  context.arc(center, center, radius, 0, Math.PI * 2);
  context.lineWidth = 12;
  context.strokeStyle = "#ffffff";
  context.stroke();

  context.beginPath();
  context.arc(center, center, 82, 0, Math.PI * 2);
  context.fillStyle = "#ffffff";
  context.fill();
  context.lineWidth = 2;
  context.strokeStyle = "rgba(34,34,31,0.18)";
  context.stroke();
}

function drawSegmentLabel(label, angle, radius) {
  const size = canvas.width;
  const center = size / 2;
  const textRadius = radius * 0.67;
  const text = String(label).slice(0, 24);

  context.save();
  context.translate(center + Math.cos(angle) * textRadius, center + Math.sin(angle) * textRadius);
  context.rotate(angle);
  if (Math.cos(angle) < 0) {
    context.rotate(Math.PI);
  }
  context.fillStyle = "#fff";
  context.font = "700 26px Inter, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.shadowColor = "rgba(0,0,0,0.28)";
  context.shadowBlur = 4;
  context.fillText(text, 0, 0, radius * 0.46);
  context.restore();
}

async function spinWheel() {
  const wheelBeforeSpin = getWheel(state.activeWheelId);
  if (state.spinning || state.output?.completed || !wheelBeforeSpin.entries.length) {
    return;
  }

  state.spinning = true;
  latestResult.textContent = "Spinning...";
  spinButton.disabled = true;

  try {
    const data = await fetchJson("/api/spin", { method: "POST" });
    const step = data.spunStep;
    if (!step) {
      state.config = data.config;
      state.output = data.output;
      state.outputExists = data.outputExists;
      state.activeWheelId = data.output?.activeWheelId || state.config.wheels[0]?.id;
      state.spinning = false;
      render();
      return;
    }

    await animateToIndex(wheelBeforeSpin, step.entryIndex);
    state.config = data.config;
    state.output = data.output;
    state.outputExists = data.outputExists;
    state.activeWheelId = data.output.activeWheelId;
    latestResult.textContent = step.nextWheelName ? `${step.entryLabel} -> ${step.nextWheelName}` : step.entryLabel;
  } catch (error) {
    latestResult.textContent = error.message;
  } finally {
    state.spinning = false;
    render();
  }
}

function animateToIndex(wheel, targetIndex) {
  const startRotation = state.rotation;
  const slice = (Math.PI * 2) / wheel.entries.length;
  const pointerAngle = -Math.PI / 2;
  const targetMiddle = targetIndex * slice + slice / 2;
  const rotations = 5 + Math.floor(Math.random() * 3);
  const endRotation = pointerAngle - targetMiddle + rotations * Math.PI * 2;
  const duration = 3200;
  const startTime = performance.now();

  return new Promise((resolve) => {
    function animate(now) {
      const progress = Math.min((now - startTime) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 4);
      state.rotation = startRotation + (endRotation - startRotation) * eased;
      drawWheel();

      if (progress < 1) {
        requestAnimationFrame(animate);
        return;
      }

      state.rotation = normalizeAngle(endRotation);
      resolve();
    }

    requestAnimationFrame(animate);
  });
}

spinButton.addEventListener("click", spinWheel);
bonusButton.addEventListener("click", goToBonusWheel);
loadState().catch((error) => {
  latestResult.textContent = error.message;
  outputStatus.textContent = "Could not load server state.";
});
