const path = require("path");

const nodeEnv = process.env.NODE_ENV || "development";
const adminPin = process.env.ADMIN_PIN || "2580";
const dataDir = process.env.DATA_DIR || path.join(__dirname, "..", "data");

const business = {
  name: "Goldene Schere",
  shortName: "Schere",
  description: "Einfache Terminbuchung fuer Kunden und ein schlanker Adminbereich fuer den Salon.",
  logoPath: "/icons/app-192.svg",
  phone: "Telefonnummer vor Go-live vom Inhaber pruefen",
  phoneHref: "",
  addressLines: [
    "Adresse vor Go-live vom Inhaber eintragen"
  ],
  verificationNotice: "Adresse, Telefonnummer, Oeffnungszeiten und Rechtstexte vor Go-live vom Inhaber pruefen.",
  bookingNotice: "Gespeichert werden nur Name, Handynummer und Buchungscode fuer die Terminverwaltung.",
  cancellationNotice: "Zur Stornierung reichen Handynummer und Buchungscode.",
  adminNotice: "Der Adminbereich ist fuer Inhaber oder Mitarbeiter gedacht und per PIN geschuetzt.",
  imprint: {
    title: "Impressum",
    lines: [
      "Anbieterangaben vor Go-live vom Inhaber ergaenzen.",
      "Rechtsverbindliche Adresse, Kontakt und Vertretungsangaben vor Freischaltung pruefen."
    ]
  },
  privacy: {
    title: "Datenschutz",
    lines: [
      "Diese App speichert nur Name, Handynummer und Buchungscode zur Terminverwaltung.",
      "Weitere Pflichtangaben zum Datenschutz vor Go-live vom Inhaber ergaenzen."
    ]
  }
};

module.exports = {
  name: business.name,
  shortName: business.shortName,
  description: business.description,
  logoPath: business.logoPath,
  themeColor: "#d78b2c",
  backgroundColor: "#f6f1e8",
  business,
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
