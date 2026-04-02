const path = require("path");
const nodeEnv = process.env.NODE_ENV || "development";
const adminPin = process.env.ADMIN_PIN || "2580";
const dataDir = process.env.DATA_DIR || path.join(__dirname, "..", "data");
const dataDir = process.env.DATA_DIR || path.join(__dirname, "..", "data");

module.exports = {
  name: "Goldene Schere",
  nodeEnv,
  isProductionLike: nodeEnv === "production",
  bookingWindowDays: 14,
  slotDurationMinutes: 30,
  adminPin,
  usesDefaultAdminPin: !process.env.ADMIN_PIN,
  dataDir,
  openingHours: {
    2: { start: "09:00", end: "18:00" },
    3: { start: "09:00", end: "18:00" },
    4: { start: "09:00", end: "18:00" },
    5: { start: "09:00", end: "18:00" },
    6: { start: "09:00", end: "16:00" }
  }
};
