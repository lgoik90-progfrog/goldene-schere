const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");
const QRCode = require("qrcode");

const salonConfig = require("./lib/salon-config");
const { readState, updateState, createId, createBookingCode } = require("./lib/data-store");
const {
  clearSession,
  createExpiredSessionCookie,
  createSession,
  createSessionCookie,
  hasValidSession,
  isRateLimited,
  recordFailedAttempt
} = require("./lib/admin-auth");
const { createAppointmentModel } = require("./public/appointment-model");

const HOST = process.env.HOST || "0.0.0.0";
const PREFERRED_PORT = Number(process.env.PORT || 4173);
const PUBLIC_DIR = path.join(__dirname, "public");
const QR_DIR = path.join(PUBLIC_DIR, "qr");
const appointmentModel = createAppointmentModel(salonConfig);
let currentPort = PREFERRED_PORT;

function validateEnvironment() {
  const errors = [];
  const warnings = [];

  if (salonConfig.isProductionLike) {
    if (salonConfig.usesDefaultAdminPin) {
      errors.push("ADMIN_PIN muss in Produktion gesetzt werden (nicht der Default '2580').");
    }
    if (!process.env.PUBLIC_BASE_URL) {
      errors.push("PUBLIC_BASE_URL muss in Produktion gesetzt werden.");
    } else {
      try {
        const url = new URL(process.env.PUBLIC_BASE_URL);
        if (!url.protocol.startsWith("http")) {
          errors.push("PUBLIC_BASE_URL muss eine absolute HTTP/HTTPS-URL sein.");
        }
      } catch {
        errors.push("PUBLIC_BASE_URL muss eine gültige URL sein.");
      }
    }
  }

  if (errors.length > 0) {
    console.error("Konfigurationsfehler:");
    errors.forEach(error => console.error(`- ${error}`));
    process.exit(1);
  }

  if (warnings.length > 0) {
    console.warn("Konfigurationswarnungen:");
    warnings.forEach(warning => console.warn(`- ${warning}`));
  }
}

const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8"
};

function getNetworkUrls() {
  const interfaces = os.networkInterfaces();
  const lanUrls = [];

  Object.values(interfaces).forEach((entries) => {
    (entries || []).forEach((entry) => {
      if (entry.family === "IPv4" && !entry.internal) {
        lanUrls.push(`http://${entry.address}:${currentPort}`);
      }
    });
  });

  return {
    localUrl: `http://127.0.0.1:${currentPort}`,
    lanUrl: lanUrls[0] || null,
    allLanUrls: lanUrls
  };
}

function getPublicBaseUrl() {
  const urls = getNetworkUrls();
  return process.env.PUBLIC_BASE_URL || urls.lanUrl || urls.localUrl;
}

function isUsingPublicBaseUrl() {
  return Boolean(process.env.PUBLIC_BASE_URL);
}

function getRuntimeMode() {
  return salonConfig.isProductionLike ? "production-like" : "local";
}

function getUrlInfo() {
  const urls = getNetworkUrls();
  const publicBaseUrl = getPublicBaseUrl();
  const usingPublicBaseUrl = isUsingPublicBaseUrl();
  const qrMode = usingPublicBaseUrl ? "public-base-url" : (urls.lanUrl ? "lan-fallback" : "localhost-fallback");

  return {
    urls,
    publicBaseUrl,
    usingPublicBaseUrl,
    qrMode,
    customerUrl: `${publicBaseUrl}/`,
    adminUrl: `${publicBaseUrl}/admin`
  };
}

function getCookieOptions() {
  const publicBaseUrl = getPublicBaseUrl();
  return {
    secure: salonConfig.isProductionLike || publicBaseUrl.startsWith("https://"),
    sameSite: "Lax"
  };
}

async function ensureQrAssets() {
  fs.mkdirSync(QR_DIR, { recursive: true });
  const urlInfo = getUrlInfo();
  await QRCode.toFile(path.join(QR_DIR, "customer.svg"), urlInfo.customerUrl, {
    type: "svg",
    margin: 1,
    color: {
      dark: "#23190f",
      light: "#fffaf2"
    }
  });
  await QRCode.toFile(path.join(QR_DIR, "admin.svg"), urlInfo.adminUrl, {
    type: "svg",
    margin: 1,
    color: {
      dark: "#23190f",
      light: "#fffaf2"
    }
  });
}

function toClientConfig() {
  return {
    name: salonConfig.name,
    shortName: salonConfig.shortName,
    description: salonConfig.description,
    logoPath: salonConfig.logoPath,
    themeColor: salonConfig.themeColor,
    backgroundColor: salonConfig.backgroundColor,
    business: salonConfig.business,
    nodeEnv: salonConfig.nodeEnv,
    usesDefaultAdminPin: salonConfig.usesDefaultAdminPin,
    bookingWindowDays: salonConfig.bookingWindowDays,
    slotDurationMinutes: salonConfig.slotDurationMinutes,
    openingHours: salonConfig.openingHours
  };
}

function buildManifest() {
  return {
    name: salonConfig.name,
    short_name: salonConfig.shortName,
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: salonConfig.backgroundColor,
    theme_color: salonConfig.themeColor,
    description: salonConfig.description,
    icons: [
      {
        src: "/icons/app-192.svg",
        sizes: "192x192",
        type: "image/svg+xml",
        purpose: "any"
      },
      {
        src: "/icons/app-512.svg",
        sizes: "512x512",
        type: "image/svg+xml",
        purpose: "any"
      }
    ]
  };
}

function sendJson(response, statusCode, payload, extraHeaders = {}) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    ...extraHeaders
  });
  response.end(JSON.stringify(payload));
}

function sendText(response, statusCode, body) {
  response.writeHead(statusCode, { "Content-Type": "text/plain; charset=utf-8" });
  response.end(body);
}

function sendNoContent(response, extraHeaders = {}) {
  response.writeHead(204, extraHeaders);
  response.end();
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    let raw = "";

    request.on("data", (chunk) => {
      raw += chunk.toString("utf-8");
      if (raw.length > 1_000_000) {
        reject(new Error("request_too_large"));
      }
    });
    request.on("end", () => {
      if (!raw) {
        resolve({});
        return;
      }

      try {
        resolve(JSON.parse(raw));
      } catch (error) {
        reject(new Error("invalid_json"));
      }
    });
    request.on("error", reject);
  });
}

function normalizePhone(value) {
  return String(value || "").replace(/[^\d+]/g, "");
}

function deriveAppointmentStatus(appointment, now = new Date()) {
  if (appointment.status === "cancelled") {
    return "cancelled";
  }

  if (appointment.status === "attended") {
    return "attended";
  }

  if (new Date(appointment.start).getTime() < now.getTime()) {
    return "past";
  }

  return "booked";
}

function enrichAppointment(appointment) {
  const start = new Date(appointment.start);
  return {
    ...appointment,
    dateLabel: new Intl.DateTimeFormat("de-DE", {
      weekday: "short",
      day: "2-digit",
      month: "2-digit",
      year: "numeric"
    }).format(start),
    timeLabel: new Intl.DateTimeFormat("de-DE", {
      hour: "2-digit",
      minute: "2-digit"
    }).format(start),
    displayStatus: deriveAppointmentStatus(appointment)
  };
}

function getAvailability() {
  const state = readState();
  return appointmentModel.getAvailabilityWindow({
    days: salonConfig.bookingWindowDays,
    appointments: state.appointments,
    blockers: state.blockers,
    vacations: state.vacations
  });
}

function findAvailableSlot(slotStart) {
  const availability = getAvailability();
  return availability.freeSlots.find((slot) => slot.start === slotStart) || null;
}

function findAvailableSlotInState(slotStart, state, ignoredAppointmentId = null) {
  const availability = appointmentModel.getAvailabilityWindow({
    days: salonConfig.bookingWindowDays,
    appointments: state.appointments.filter((appointment) => appointment.id !== ignoredAppointmentId),
    blockers: state.blockers,
    vacations: state.vacations
  });
  return availability.freeSlots.find((slot) => slot.start === slotStart) || null;
}

function requireAdmin(request, response) {
  if (!hasValidSession(request)) {
    sendJson(response, 401, { error: "admin_auth_required" });
    return false;
  }
  return true;
}

function resolveFilePath(urlPath) {
  if (
    urlPath === "/" ||
    urlPath === "/admin" ||
    urlPath === "/print" ||
    urlPath === "/impressum" ||
    urlPath === "/datenschutz"
  ) {
    return path.join(PUBLIC_DIR, "index.html");
  }

  const safePath = path.normalize(urlPath).replace(/^(\.\.[/\\])+/, "");
  return path.join(PUBLIC_DIR, safePath);
}

async function handleBooking(request, response) {
  const body = await readBody(request);
  const name = String(body.name || "").trim();
  const phone = normalizePhone(body.phone);
  const slotStart = String(body.slotStart || "");

  if (name.length < 2 || phone.length < 6 || !slotStart) {
    sendJson(response, 400, { error: "invalid_booking_payload" });
    return;
  }

  const freeSlot = findAvailableSlot(slotStart);
  if (!freeSlot) {
    sendJson(response, 409, { error: "slot_not_available" });
    return;
  }

  const appointment = {
    id: createId("apt"),
    bookingCode: createBookingCode(),
    customerName: name,
    phone,
    start: freeSlot.start,
    end: freeSlot.end,
    status: "booked",
    createdAt: new Date().toISOString()
  };

  updateState((state) => ({
    ...state,
    appointments: [...state.appointments, appointment]
  }));

  sendJson(response, 201, {
    appointment: enrichAppointment(appointment),
    message: "Termin erfolgreich gebucht."
  });
}

async function handleCancellation(request, response) {
  const body = await readBody(request);
  const phone = normalizePhone(body.phone);
  const bookingCode = String(body.bookingCode || "").trim().toUpperCase();

  if (!phone || !bookingCode) {
    sendJson(response, 400, { error: "invalid_cancellation_payload" });
    return;
  }

  let cancelledAppointment = null;
  const nextState = updateState((state) => ({
    ...state,
    appointments: state.appointments.map((appointment) => {
      if (
        appointment.phone === phone &&
        appointment.bookingCode === bookingCode &&
        appointment.status === "booked"
      ) {
        cancelledAppointment = {
          ...appointment,
          status: "cancelled",
          cancelledAt: new Date().toISOString()
        };
        return cancelledAppointment;
      }

      return appointment;
    })
  }));

  if (!cancelledAppointment) {
    sendJson(response, 404, { error: "booking_not_found" });
    return;
  }

  sendJson(response, 200, {
    appointment: enrichAppointment(cancelledAppointment),
    counts: {
      appointments: nextState.appointments.length
    },
    message: "Termin storniert. Der Slot ist wieder frei."
  });
}

async function handleAdminLogin(request, response) {
  const ip = request.socket.remoteAddress || "unknown";
  if (isRateLimited(ip)) {
    sendJson(response, 429, { error: "too_many_attempts" });
    return;
  }

  const body = await readBody(request);
  if (String(body.pin || "") !== salonConfig.adminPin) {
    recordFailedAttempt(ip);
    sendJson(response, 401, { error: "invalid_pin" });
    return;
  }

  const token = createSession();
  const cookieOptions = getCookieOptions();
  sendJson(
    response,
    200,
    { ok: true },
    { "Set-Cookie": createSessionCookie(token, cookieOptions) }
  );
}

function handleAdminLogout(request, response) {
  const cookieOptions = getCookieOptions();
  clearSession(request);
  sendNoContent(response, { "Set-Cookie": createExpiredSessionCookie(cookieOptions) });
}

function handleAdminSession(request, response) {
  sendJson(response, 200, { authenticated: hasValidSession(request) });
}

function handleAdminOverview(request, response) {
  const state = readState();
  const now = new Date();
  const appointments = state.appointments
    .slice()
    .sort((left, right) => new Date(left.start) - new Date(right.start))
    .map((appointment) => enrichAppointment(appointment));

  const stats = {
    booked: appointments.filter((appointment) => appointment.displayStatus === "booked").length,
    past: appointments.filter((appointment) => appointment.displayStatus === "past").length,
    attended: appointments.filter((appointment) => appointment.displayStatus === "attended").length,
    cancelled: appointments.filter((appointment) => appointment.displayStatus === "cancelled").length,
    blockers: state.blockers.length,
    vacations: state.vacations.length,
    today: appointments.filter((appointment) => {
      const start = new Date(appointment.start);
      return start.toDateString() === now.toDateString();
    }).length
  };

  sendJson(response, 200, {
    appointments,
    blockers: state.blockers,
    vacations: state.vacations,
    stats,
    qr: {
      customer: "/qr/customer.svg",
      admin: "/qr/admin.svg"
    }
  });
}

async function handleAdminBookingUpdate(request, response, id) {
  const body = await readBody(request);
  const nextStatus = String(body.status || "");

  if (!["booked", "cancelled", "attended"].includes(nextStatus)) {
    sendJson(response, 400, { error: "invalid_status" });
    return;
  }

  let updatedAppointment = null;
  let nextStateError = null;
  updateState((state) => {
    const currentAppointment = state.appointments.find((appointment) => appointment.id === id);

    if (!currentAppointment) {
      return state;
    }

    if (nextStatus === "booked") {
      const freeSlot = findAvailableSlotInState(currentAppointment.start, state, currentAppointment.id);
      if (!freeSlot) {
        nextStateError = "slot_not_available";
        return state;
      }
    }

    return {
      ...state,
      appointments: state.appointments.map((appointment) => {
        if (appointment.id === id) {
          updatedAppointment = {
            ...appointment,
            status: nextStatus
          };
          return updatedAppointment;
        }
        return appointment;
      })
    };
  });

  if (!updatedAppointment) {
    if (nextStateError) {
      sendJson(response, 409, { error: nextStateError });
      return;
    }

    sendJson(response, 404, { error: "appointment_not_found" });
    return;
  }

  sendJson(response, 200, {
    appointment: enrichAppointment(updatedAppointment),
    message: "Buchungsstatus aktualisiert."
  });
}

async function handleAdminBlockerCreate(request, response) {
  const body = await readBody(request);
  const slotStart = String(body.slotStart || "");
  const reason = String(body.reason || "").trim() || "Blockiert";
  const freeSlot = findAvailableSlot(slotStart);

  if (!freeSlot) {
    sendJson(response, 409, { error: "slot_not_available_for_blocking" });
    return;
  }

  const blocker = {
    id: createId("blk"),
    start: freeSlot.start,
    end: freeSlot.end,
    reason,
    createdAt: new Date().toISOString()
  };

  updateState((state) => ({
    ...state,
    blockers: [...state.blockers, blocker]
  }));

  sendJson(response, 201, {
    blocker,
    message: "Slot blockiert."
  });
}

async function handleAdminVacationCreate(request, response) {
  const body = await readBody(request);
  const startDate = String(body.startDate || "");
  const endDate = String(body.endDate || "");
  const reason = String(body.reason || "").trim() || "Urlaub";

  if (!startDate || !endDate || startDate > endDate) {
    sendJson(response, 400, { error: "invalid_vacation_range" });
    return;
  }

  const vacation = {
    id: createId("vac"),
    startDate,
    endDate,
    reason,
    createdAt: new Date().toISOString()
  };

  updateState((state) => ({
    ...state,
    vacations: [...state.vacations, vacation]
  }));

  sendJson(response, 201, {
    vacation,
    message: "Urlaubstag(e) gespeichert."
  });
}

function handleAdminBlockerDelete(response, id) {
  updateState((state) => ({
    ...state,
    blockers: state.blockers.filter((blocker) => blocker.id !== id)
  }));
  sendNoContent(response);
}

function handleAdminVacationDelete(response, id) {
  updateState((state) => ({
    ...state,
    vacations: state.vacations.filter((vacation) => vacation.id !== id)
  }));
  sendNoContent(response);
}

async function handleApiRequest(request, response, pathname) {
  if (pathname === "/api/config" && request.method === "GET") {
    sendJson(response, 200, toClientConfig());
    return true;
  }

  if (pathname === "/api/meta" && request.method === "GET") {
    const urlInfo = getUrlInfo();
    sendJson(response, 200, {
      mode: getRuntimeMode(),
      nodeEnv: salonConfig.nodeEnv,
      urls: urlInfo.urls,
      publicBaseUrl: urlInfo.publicBaseUrl,
      usingPublicBaseUrl: urlInfo.usingPublicBaseUrl,
      qrMode: urlInfo.qrMode,
      customerUrl: urlInfo.customerUrl,
      adminUrl: urlInfo.adminUrl,
      localQrWarning: !urlInfo.usingPublicBaseUrl,
      qr: {
        customer: "/qr/customer.svg",
        admin: "/qr/admin.svg"
      }
    });
    return true;
  }

  if (pathname === "/api/health" && request.method === "GET") {
    const state = readState();
    sendJson(response, 200, {
      status: "ok",
      timestamp: new Date().toISOString(),
      version: "1.0.0",
      data: {
        appointments: state.appointments.length,
        blockers: state.blockers.length,
        vacations: state.vacations.length
      }
    });
    return true;
  }

  if (pathname === "/api/availability" && request.method === "GET") {
    sendJson(response, 200, getAvailability());
    return true;
  }

  if (pathname === "/api/bookings" && request.method === "POST") {
    await handleBooking(request, response);
    return true;
  }

  if (pathname === "/api/cancellations" && request.method === "POST") {
    await handleCancellation(request, response);
    return true;
  }

  if (pathname === "/api/admin/login" && request.method === "POST") {
    await handleAdminLogin(request, response);
    return true;
  }

  if (pathname === "/api/admin/logout" && request.method === "POST") {
    handleAdminLogout(request, response);
    return true;
  }

  if (pathname === "/api/admin/session" && request.method === "GET") {
    handleAdminSession(request, response);
    return true;
  }

  if (!pathname.startsWith("/api/admin")) {
    return false;
  }

  if (!requireAdmin(request, response)) {
    return true;
  }

  if (pathname === "/api/admin/overview" && request.method === "GET") {
    handleAdminOverview(request, response);
    return true;
  }

  if (pathname === "/api/admin/blockers" && request.method === "POST") {
    await handleAdminBlockerCreate(request, response);
    return true;
  }

  if (pathname === "/api/admin/vacations" && request.method === "POST") {
    await handleAdminVacationCreate(request, response);
    return true;
  }

  const bookingMatch = pathname.match(/^\/api\/admin\/bookings\/([^/]+)$/);
  if (bookingMatch && request.method === "PATCH") {
    await handleAdminBookingUpdate(request, response, bookingMatch[1]);
    return true;
  }

  const blockerMatch = pathname.match(/^\/api\/admin\/blockers\/([^/]+)$/);
  if (blockerMatch && request.method === "DELETE") {
    handleAdminBlockerDelete(response, blockerMatch[1]);
    return true;
  }

  const vacationMatch = pathname.match(/^\/api\/admin\/vacations\/([^/]+)$/);
  if (vacationMatch && request.method === "DELETE") {
    handleAdminVacationDelete(response, vacationMatch[1]);
    return true;
  }

  sendJson(response, 404, { error: "not_found" });
  return true;
}

const server = http.createServer(async (request, response) => {
  try {
    const requestUrl = new URL(request.url, `http://${request.headers.host || "localhost"}`);

    if (requestUrl.pathname.startsWith("/api/")) {
      const handled = await handleApiRequest(request, response, requestUrl.pathname);
      if (!handled) {
        sendJson(response, 404, { error: "not_found" });
      }
      return;
    }

    if (requestUrl.pathname === "/manifest.webmanifest") {
      sendJson(response, 200, buildManifest(), {
        "Content-Type": "application/manifest+json; charset=utf-8",
        "Cache-Control": "no-store"
      });
      return;
    }

    const filePath = resolveFilePath(requestUrl.pathname);
    fs.readFile(filePath, (error, content) => {
      if (error) {
        sendText(response, 404, "Not found");
        return;
      }

      const extension = path.extname(filePath);
      const headers = {
        "Content-Type": MIME_TYPES[extension] || "application/octet-stream"
      };

      if (requestUrl.pathname.startsWith("/qr/")) {
        headers["Cache-Control"] = "no-store";
      }

      if (requestUrl.pathname === "/service-worker.js") {
        headers["Cache-Control"] = "no-cache";
      }

      response.writeHead(200, headers);
      response.end(content);
    });
  } catch (error) {
    if (error.message === "invalid_json") {
      sendJson(response, 400, { error: "invalid_json" });
      return;
    }

    if (error.message === "request_too_large") {
      sendJson(response, 413, { error: "request_too_large" });
      return;
    }

    sendJson(response, 500, { error: "internal_server_error" });
  }
});

async function startServer(port) {
  validateEnvironment();
  currentPort = port;
  await ensureQrAssets();

  return new Promise((resolve, reject) => {
    function onError(error) {
      server.off("listening", onListening);

      if (error.code === "EADDRINUSE" && !process.env.PORT) {
        server.off("error", onError);
        startServer(port + 1).then(resolve).catch(reject);
        return;
      }

      reject(error);
    }

    function onListening() {
      server.off("error", onError);
      const urlInfo = getUrlInfo();
      if (port !== PREFERRED_PORT) {
        console.log(`Port ${PREFERRED_PORT} belegt, weiche auf ${port} aus.`);
      }
      console.log(`Modus: ${getRuntimeMode()} (${salonConfig.nodeEnv})`);
      console.log(`Aktiver Port: ${port}`);
      console.log(`Aktiver Datenpfad: ${salonConfig.dataDir}`);
      console.log(`Goldene Schere laeuft lokal: ${urlInfo.urls.localUrl}`);
      console.log(`Aktive Base-URL: ${urlInfo.publicBaseUrl}`);
      console.log(`QR-Code-Modus: ${urlInfo.qrMode}`);
      if (salonConfig.usesDefaultAdminPin) {
        console.log("WARNUNG: Default-Admin-PIN '2580' ist aktiv. In Produktion ADMIN_PIN setzen.");
      }
      if (urlInfo.urls.lanUrl && !urlInfo.usingPublicBaseUrl) {
        console.log(`Goldene Schere im WLAN/LAN: ${urlInfo.urls.lanUrl}`);
        console.log("Lokale QR-Tests koennen je nach Hotspot-, Router- oder WLAN-Setup scheitern.");
      } else {
        console.log("Fuer robuste Handy-QR-Tests PUBLIC_BASE_URL auf eine oeffentliche HTTPS-URL setzen.");
      }
      resolve();
    }

    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(port, HOST);
  });
}

startServer(PREFERRED_PORT).catch((error) => {
  console.error("Serverstart fehlgeschlagen:", error);
  process.exitCode = 1;
});
