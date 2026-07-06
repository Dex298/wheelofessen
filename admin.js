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
  selectedWheelId: null,
  rotation: -Math.PI / 2,
  dirty: false,
  saving: false,
  config: { wheels: [] }
};

const canvas = document.querySelector("#wheelCanvas");
const context = canvas.getContext("2d");
const wheelList = document.querySelector("#wheelList");
const entryList = document.querySelector("#entryList");
const entryTemplate = document.querySelector("#entryTemplate");
const currentWheelName = document.querySelector("#currentWheelName");
const editorTitle = document.querySelector("#editorTitle");
const latestResult = document.querySelector("#latestResult");
const wheelNameInput = document.querySelector("#wheelNameInput");
const saveStatus = document.querySelector("#saveStatus");
const saveConfigButton = document.querySelector("#saveConfigButton");
const addWheelButton = document.querySelector("#addWheelButton");
const deleteWheelButton = document.querySelector("#deleteWheelButton");
const addEntryButton = document.querySelector("#addEntryButton");

function createId(prefix) {
  const randomPart = globalThis.crypto?.randomUUID
    ? globalThis.crypto.randomUUID().slice(0, 8)
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  return `${prefix}-${randomPart}`;
}

function getWheel(id) {
  return state.config.wheels.find((wheel) => wheel.id === id) || state.config.wheels[0];
}

function getSelectedWheel() {
  return getWheel(state.selectedWheelId);
}

function getEntryColor(index) {
  return palette[index % palette.length];
}

async function fetchJson(url, options) {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || "Request failed");
  }
  return data;
}

async function loadConfig() {
  state.config = await fetchJson("/api/config");
  state.selectedWheelId = state.config.wheels[0]?.id || null;
  state.dirty = false;
  state.saving = false;
  saveStatus.textContent = "Loaded config.json";
  updateSaveButton();
  render();
}

function markDirty() {
  state.dirty = true;
  saveStatus.textContent = "Unsaved changes";
  updateSaveButton();
}

function updateSaveButton() {
  saveConfigButton.disabled = !state.dirty || state.saving;
}

async function saveConfig() {
  if (!state.dirty || state.saving) {
    return;
  }

  state.saving = true;
  saveStatus.textContent = "Saving...";
  updateSaveButton();

  try {
    state.config = await fetchJson("/api/config", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(state.config)
    });
    state.dirty = false;
    saveStatus.textContent = "Saved to config.json";
    renderWheelList();
  } catch (error) {
    saveStatus.textContent = error.message;
  } finally {
    state.saving = false;
    updateSaveButton();
  }
}

function render() {
  const selectedWheel = getSelectedWheel();
  if (!selectedWheel) {
    return;
  }

  currentWheelName.textContent = selectedWheel.name;
  editorTitle.textContent = selectedWheel.name;
  latestResult.textContent = `${selectedWheel.entries.length} segments`;
  wheelNameInput.value = selectedWheel.name;
  deleteWheelButton.disabled = state.config.wheels.length === 1;

  renderWheelList();
  renderEntries();
  drawWheel();
}

function renderWheelList() {
  wheelList.replaceChildren();

  state.config.wheels.forEach((wheel) => {
    const button = document.createElement("button");
    button.className = "wheel-tab";
    button.type = "button";
    button.classList.toggle("is-active", wheel.id === state.selectedWheelId);
    button.innerHTML = `<strong></strong><span></span>`;
    button.querySelector("strong").textContent = wheel.name;
    button.querySelector("span").textContent = `${wheel.entries.length} segments`;
    button.addEventListener("click", () => {
      state.selectedWheelId = wheel.id;
      state.rotation = -Math.PI / 2;
      render();
    });
    wheelList.append(button);
  });
}

function renderEntries() {
  const selectedWheel = getSelectedWheel();
  entryList.replaceChildren();

  if (!selectedWheel.entries.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "Add at least one segment before running this wheel.";
    entryList.append(empty);
    return;
  }

  selectedWheel.entries.forEach((entry, index) => {
    const fragment = entryTemplate.content.cloneNode(true);
    const card = fragment.querySelector(".entry-card");
    const color = fragment.querySelector(".entry-color");
    const labelInput = fragment.querySelector(".entry-label-input");
    const nextSelect = fragment.querySelector(".entry-next-select");
    const cheatInput = fragment.querySelector(".entry-cheat-input");
    const removeButton = fragment.querySelector(".remove-entry-button");

    color.style.background = getEntryColor(index);
    card.classList.toggle("is-cheat", Boolean(entry.cheat));
    labelInput.value = entry.label;
    cheatInput.checked = Boolean(entry.cheat);

    nextSelect.append(new Option("End run", ""));
    state.config.wheels.forEach((wheel) => {
      nextSelect.append(new Option(wheel.name, wheel.id));
    });
    nextSelect.value = entry.nextWheelId || "";

    labelInput.addEventListener("input", () => {
      entry.label = labelInput.value.trimStart() || "Untitled";
      markDirty();
      renderWheelList();
      drawWheel();
    });

    nextSelect.addEventListener("change", () => {
      entry.nextWheelId = nextSelect.value || null;
      markDirty();
    });

    cheatInput.addEventListener("change", () => {
      if (cheatInput.checked) {
        selectedWheel.entries.forEach((candidate) => {
          candidate.cheat = candidate.id === entry.id;
        });
      } else {
        entry.cheat = false;
      }

      markDirty();
      render();
    });

    removeButton.addEventListener("click", () => {
      selectedWheel.entries = selectedWheel.entries.filter((candidate) => candidate.id !== entry.id);
      markDirty();
      render();
    });

    entryList.append(card);
  });
}

function drawWheel() {
  const wheel = getSelectedWheel();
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

function addWheel() {
  const wheel = {
    id: createId("wheel"),
    name: `Wheel ${state.config.wheels.length + 1}`,
    entries: [
      { id: createId("entry"), label: "First option", nextWheelId: null, cheat: false },
      { id: createId("entry"), label: "Second option", nextWheelId: null, cheat: false }
    ]
  };

  state.config.wheels.push(wheel);
  state.selectedWheelId = wheel.id;
  state.rotation = -Math.PI / 2;
  markDirty();
  render();
}

function deleteSelectedWheel() {
  if (state.config.wheels.length === 1) {
    return;
  }

  const deletedId = state.selectedWheelId;
  state.config.wheels = state.config.wheels.filter((wheel) => wheel.id !== deletedId);
  state.config.wheels.forEach((wheel) => {
    wheel.entries.forEach((entry) => {
      if (entry.nextWheelId === deletedId) {
        entry.nextWheelId = null;
      }
    });
  });
  state.selectedWheelId = state.config.wheels[0].id;
  state.rotation = -Math.PI / 2;
  markDirty();
  render();
}

function addEntry() {
  const selectedWheel = getSelectedWheel();
  selectedWheel.entries.push({
    id: createId("entry"),
    label: `Option ${selectedWheel.entries.length + 1}`,
    nextWheelId: null,
    cheat: false
  });
  markDirty();
  render();
}

wheelNameInput.addEventListener("input", () => {
  const selectedWheel = getSelectedWheel();
  selectedWheel.name = wheelNameInput.value.trimStart() || "Untitled wheel";
  markDirty();
  renderWheelList();
  currentWheelName.textContent = selectedWheel.name;
  editorTitle.textContent = selectedWheel.name;
  renderEntries();
});

saveConfigButton.addEventListener("click", saveConfig);
addWheelButton.addEventListener("click", addWheel);
deleteWheelButton.addEventListener("click", deleteSelectedWheel);
addEntryButton.addEventListener("click", addEntry);

window.addEventListener("beforeunload", (event) => {
  if (!state.dirty) {
    return;
  }

  event.preventDefault();
  event.returnValue = "";
});

loadConfig().catch((error) => {
  saveStatus.textContent = error.message;
});
