const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const salonConfig = require("./salon-config");

const DATA_DIR = salonConfig.dataDir;
const DATA_FILE = path.join(DATA_DIR, "store.json");
const EMPTY_STATE = {
  appointments: [],
  blockers: [],
  vacations: []
};

function ensureDataFile() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify(EMPTY_STATE, null, 2));
  }
}

function readState() {
  ensureDataFile();
  const raw = fs.readFileSync(DATA_FILE, "utf-8");
  return {
    ...EMPTY_STATE,
    ...JSON.parse(raw)
  };
}

function writeState(state) {
  ensureDataFile();
  const tempFile = `${DATA_FILE}.tmp`;
  fs.writeFileSync(tempFile, JSON.stringify(state, null, 2));
  fs.renameSync(tempFile, DATA_FILE);
}

function updateState(updater) {
  const state = readState();
  const nextState = updater(state);
  writeState(nextState);
  return nextState;
}

function createId(prefix) {
  return `${prefix}_${crypto.randomUUID()}`;
}

function createBookingCode() {
  return crypto.randomBytes(3).toString("hex").toUpperCase();
}

module.exports = {
  DATA_FILE,
  createBookingCode,
  createId,
  readState,
  updateState
};
