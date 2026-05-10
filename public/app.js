const app = document.getElementById("app");

const MESSAGES = {
  invalid_booking_payload: "Bitte Name, Handynummer und einen freien Termin angeben.",
  slot_not_available: "Dieser Termin ist inzwischen nicht mehr frei.",
  booking_not_found: "Keine passende Buchung gefunden.",
  invalid_cancellation_payload: "Bitte Handynummer und Buchungscode eingeben.",
  invalid_pin: "Die PIN ist falsch.",
  too_many_attempts: "Zu viele Fehlversuche. Bitte warten Sie 15 Minuten.",
  admin_auth_required: "Bitte zuerst mit der Admin-PIN anmelden.",
  invalid_status: "Dieser Status ist nicht erlaubt.",
  slot_not_available_for_blocking: "Dieser Slot kann nicht blockiert werden.",
  invalid_vacation_range: "Bitte einen gueltigen Datumsbereich waehlen.",
  appointment_not_found: "Die Buchung wurde nicht gefunden.",
  internal_server_error: "Auf dem lokalen Server ist ein Fehler aufgetreten.",
  request_failed: "Die Anfrage konnte nicht abgeschlossen werden."
};

const state = {
  config: null,
  availability: null,
  meta: null,
  adminSession: false,
  adminOverview: null,
  selectedSlot: null,
  publicNotice: null,
  publicResult: null,
  adminNotice: null,
  loading: true,
  busyKey: null
};

function translateError(code) {
  return MESSAGES[code] || "Die Aktion konnte nicht abgeschlossen werden.";
}

function translateStatus(status) {
  const labels = {
    booked: "Gebucht",
    cancelled: "Storniert",
    attended: "Erschienen",
    past: "Vergangen"
  };
  return labels[status] || status;
}

function isBusy(key) {
  return state.busyKey === key;
}

function setBusy(key) {
  state.busyKey = key;
  renderRoute();
}

function clearBusy() {
  state.busyKey = null;
}

function isLocalDevelopmentMode() {
  return state.meta && state.meta.mode === "local";
}

function shouldShowDefaultPinHint() {
  return Boolean(state.config && state.config.usesDefaultAdminPin && isLocalDevelopmentMode());
}

function request(url, options = {}) {
  return fetch(url, {
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {})
    },
    credentials: "same-origin",
    ...options
  }).then(async (response) => {
    if (response.status === 204) {
      return null;
    }

    const contentType = response.headers.get("content-type") || "";
    const data = contentType.includes("application/json") ? await response.json() : null;

    if (!response.ok) {
      throw new Error(data && data.error ? data.error : "request_failed");
    }

    return data;
  });
}

function formatOpeningHours(config, dayIndex) {
  const hours = config.openingHours[dayIndex];
  return hours ? `${hours.start} - ${hours.end}` : "Geschlossen";
}

function getBusiness() {
  const business = (state.config && state.config.business) || {};
  const fallbackName = state.config && state.config.name ? state.config.name : "Salon";

  return {
    name: business.name || fallbackName,
    shortName: business.shortName || (state.config && state.config.shortName) || fallbackName,
    description: business.description || (state.config && state.config.description) || "",
    logoPath: business.logoPath || (state.config && state.config.logoPath) || "/icons/app-192.svg",
    phone: business.phone || "",
    phoneHref: business.phoneHref || "",
    addressLines: business.addressLines || [],
    verificationNotice: business.verificationNotice || "",
    bookingNotice: business.bookingNotice || "",
    cancellationNotice: business.cancellationNotice || "",
    adminNotice: business.adminNotice || "",
    imprint: business.imprint || { title: "Impressum", lines: [] },
    privacy: business.privacy || { title: "Datenschutz", lines: [] }
  };
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeAttribute(value) {
  return escapeHtml(value).replace(/`/g, "&#96;");
}

function escapeUrl(value, fallback = "#") {
  const url = String(value || "").trim();

  if (
    url.startsWith("/") ||
    url.startsWith("#") ||
    url.startsWith("http://") ||
    url.startsWith("https://") ||
    url.startsWith("tel:") ||
    url.startsWith("mailto:")
  ) {
    return escapeAttribute(url);
  }

  return fallback;
}

function renderParagraphs(lines) {
  return lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("");
}

function renderBrand(prefix = "") {
  const business = getBusiness();
  const label = prefix ? `${prefix} - ${business.name}` : business.name;

  return `
    <div class="brand">
      <img class="brand-mark" src="${escapeUrl(business.logoPath, "/icons/app-192.svg")}" alt="">
      <span>${escapeHtml(label)}</span>
    </div>
  `;
}

function renderOpeningHoursList() {
  return `
    <ul class="hours-list">
      <li><span>Montag</span><strong>Geschlossen</strong></li>
      <li><span>Dienstag</span><strong>${formatOpeningHours(state.config, 2)}</strong></li>
      <li><span>Mittwoch</span><strong>${formatOpeningHours(state.config, 3)}</strong></li>
      <li><span>Donnerstag</span><strong>${formatOpeningHours(state.config, 4)}</strong></li>
      <li><span>Freitag</span><strong>${formatOpeningHours(state.config, 5)}</strong></li>
      <li><span>Samstag</span><strong>${formatOpeningHours(state.config, 6)}</strong></li>
    </ul>
  `;
}

function renderBusinessCard() {
  const business = getBusiness();
  const phoneLine = business.phoneHref
    ? `<a href="${escapeUrl(business.phoneHref)}">${escapeHtml(business.phone)}</a>`
    : escapeHtml(business.phone || "Telefonnummer vor Go-live eintragen");

  return `
    <article class="card">
      <div class="eyebrow">Salon</div>
      <div class="brand-lockup">
        <img class="brand-logo" src="${escapeUrl(business.logoPath, "/icons/app-192.svg")}" alt="${escapeAttribute(business.name)}">
        <div>
          <h2>${escapeHtml(business.name)}</h2>
          <p class="muted">${escapeHtml(business.description)}</p>
        </div>
      </div>
      <div class="info-grid">
        <div>
          <h3>Kontakt</h3>
          <div class="info-list">
            <p>${phoneLine}</p>
            ${renderParagraphs(business.addressLines)}
          </div>
        </div>
        <div>
          <h3>Oeffnungszeiten</h3>
          ${renderOpeningHoursList()}
        </div>
      </div>
      ${business.verificationNotice ? `<p class="subtle-warning">${escapeHtml(business.verificationNotice)}</p>` : ""}
    </article>
  `;
}

function renderInfoCard() {
  const business = getBusiness();

  return `
    <article class="card">
      <div class="eyebrow">Hinweise</div>
      <h2>Einfach und datenarm</h2>
      <div class="card-stack">
        <p class="muted">${escapeHtml(business.bookingNotice)}</p>
        <p class="muted">${escapeHtml(business.cancellationNotice)}</p>
        <p class="muted">${escapeHtml(business.adminNotice)}</p>
      </div>
    </article>
  `;
}

function renderPublicRuntimePanel() {
  if (!isLocalDevelopmentMode()) {
    return "";
  }

  return `
    <article class="card runtime-card">
      <div class="eyebrow">Lokaler Test</div>
      <h2>Kunden-Link und QR-Code</h2>
      <p class="muted">Ohne PUBLIC_BASE_URL zeigen Handy-Tests auf die lokale Netzwerkadresse. Fuer echte Nutzung spaeter die oeffentliche HTTPS-URL setzen.</p>
      <div class="link-panel">
        <p><strong>PC lokal:</strong> <a href="${escapeUrl(state.meta.urls.localUrl)}">${escapeHtml(state.meta.urls.localUrl)}</a></p>
        <p><strong>Kunden-Link:</strong> <a href="${escapeUrl(state.meta.customerUrl)}">${escapeHtml(state.meta.customerUrl)}</a></p>
      </div>
      ${state.meta.localQrWarning ? `<p class="subtle-warning">Lokale QR-Tests sind nur ein Behelf. Fuer den Go-live die oeffentliche HTTPS-URL in PUBLIC_BASE_URL setzen.</p>` : ""}
      <div class="qr-grid qr-grid-single">
        <figure class="qr-card">
          <img src="${escapeUrl(state.meta.qr.customer, "/qr/customer.svg")}" alt="QR-Code fuer die Buchungsseite">
          <figcaption>Kunden-Seite</figcaption>
        </figure>
      </div>
    </article>
  `;
}

function renderAdminRuntimePanel() {
  const qrHint = state.meta.usingPublicBaseUrl
    ? "Die QR-Codes zeigen auf die konfigurierte oeffentliche Base-URL."
    : "Ohne PUBLIC_BASE_URL zeigen Links und QR-Codes auf die lokale Netzwerkadresse. Das ist fuer echte Handy-Tests oft fragil.";

  return `
    <article class="card runtime-card">
      <div class="eyebrow">QR und Links</div>
      <h2>Admin-Zugang testen</h2>
      <p class="muted">${shouldShowDefaultPinHint() ? `Lokale Test-PIN: <strong>2580</strong>. ` : ""}${qrHint}</p>
      <div class="link-panel">
        <p><strong>Kunden-Link:</strong> <a href="${escapeUrl(state.meta.customerUrl)}">${escapeHtml(state.meta.customerUrl)}</a></p>
        <p><strong>Admin-Link:</strong> <a href="${escapeUrl(state.meta.adminUrl)}">${escapeHtml(state.meta.adminUrl)}</a></p>
        <p><strong>Druckseite:</strong> <a href="/print">/print</a></p>
      </div>
      ${state.meta.localQrWarning ? `<p class="subtle-warning">Geraet und Rechner muessen im gleichen WLAN sein. Fuer spaetere robuste QR-Nutzung eine oeffentliche HTTPS-URL per PUBLIC_BASE_URL setzen.</p>` : ""}
      <div class="qr-grid">
        <figure class="qr-card">
          <img src="${escapeUrl(state.meta.qr.customer, "/qr/customer.svg")}" alt="QR-Code Kundenbereich">
          <figcaption>Kundenbereich</figcaption>
        </figure>
        <figure class="qr-card">
          <img src="${escapeUrl(state.meta.qr.admin, "/qr/admin.svg")}" alt="QR-Code Adminbereich">
          <figcaption>Adminbereich</figcaption>
        </figure>
      </div>
    </article>
  `;
}

function renderFooterLinks() {
  return `
    <footer class="page-footer">
      <div class="footer-links">
        <a href="/">Buchung</a>
        <a href="/impressum">Impressum</a>
        <a href="/datenschutz">Datenschutz</a>
      </div>
    </footer>
  `;
}

function renderLegalPage(kind) {
  const business = getBusiness();
  const legal = kind === "privacy" ? business.privacy : business.imprint;
  const legalLabel = kind === "privacy" ? "Datenschutz" : "Impressum";

  return `
    <main class="page-shell legal-shell">
      <section class="hero">
        ${renderBrand(legalLabel)}
        <h1>${escapeHtml(legal.title)}</h1>
        <p>${escapeHtml(business.verificationNotice)}</p>
        <div class="hero-actions">
          <a class="button" href="/">Zur Buchung</a>
          <a class="button-secondary" href="/admin">Admin</a>
        </div>
      </section>

      <section class="grid grid-two">
        ${renderBusinessCard()}
        <article class="card legal-copy">
          <div class="eyebrow">${legalLabel}</div>
          <h2>Vor Go-live pruefen</h2>
          ${renderParagraphs(legal.lines)}
          ${kind === "privacy" ? `<p>${escapeHtml(business.bookingNotice)}</p><p>${escapeHtml(business.cancellationNotice)}</p>` : ""}
        </article>
      </section>

      ${renderFooterLinks()}
    </main>
  `;
}

function applyDocumentMetadata(pageTitle = "") {
  const business = getBusiness();
  document.title = pageTitle ? `${business.name} - ${pageTitle}` : business.name;

  const descriptionMeta = document.querySelector('meta[name="description"]');
  if (descriptionMeta) {
    descriptionMeta.setAttribute("content", business.description);
  }

  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta && state.config && state.config.themeColor) {
    themeMeta.setAttribute("content", state.config.themeColor);
  }

  const appleTitleMeta = document.querySelector('meta[name="apple-mobile-web-app-title"]');
  if (appleTitleMeta) {
    appleTitleMeta.setAttribute("content", business.shortName || business.name);
  }

  const favicon = document.querySelector('link[rel="icon"]');
  if (favicon) {
    favicon.setAttribute("href", business.logoPath);
  }
}

function getCurrentPage() {
  if (window.location.pathname === "/admin") {
    return "admin";
  }

  if (window.location.pathname === "/print") {
    return "print";
  }

  if (window.location.pathname === "/impressum") {
    return "imprint";
  }

  if (window.location.pathname === "/datenschutz") {
    return "privacy";
  }

  return "public";
}

function renderNotice(notice) {
  if (!notice) {
    return "";
  }

  return `<div class="notice notice-${escapeAttribute(notice.type)}">${escapeHtml(notice.message)}</div>`;
}

function renderResultCard(result) {
  if (!result) {
    return "";
  }

  return `
    <section class="result-card">
      <div class="eyebrow">${escapeHtml(result.title)}</div>
      <h3>${escapeHtml(result.subtitle)}</h3>
      <dl class="result-list">
        ${result.items
          .map(
            (item) => `
              <div class="result-row">
                <dt>${escapeHtml(item.label)}</dt>
                <dd>${escapeHtml(item.value)}</dd>
              </div>
            `
          )
          .join("")}
      </dl>
    </section>
  `;
}

async function loadPublicData() {
  const [config, availability, meta] = await Promise.all([
    request("/api/config"),
    request("/api/availability"),
    request("/api/meta")
  ]);

  state.config = config;
  state.availability = availability;
  state.meta = meta;

  if (!availability.freeSlots.find((slot) => slot.id === state.selectedSlot)) {
    state.selectedSlot = availability.freeSlots[0] ? availability.freeSlots[0].id : null;
  }
}

async function loadAdminData() {
  const session = await request("/api/admin/session");
  state.adminSession = session.authenticated;
  state.adminOverview = state.adminSession ? await request("/api/admin/overview") : null;
}

async function refreshPublicState() {
  await loadPublicData();
}

async function refreshAdminState() {
  await Promise.all([loadPublicData(), loadAdminData()]);
}

function getSelectedSlot() {
  return state.availability.freeSlots.find((slot) => slot.id === state.selectedSlot) || null;
}

function buildAppointmentSummary(appointment) {
  return [
    { label: "Datum", value: appointment.dateLabel },
    { label: "Uhrzeit", value: `${appointment.timeLabel} Uhr` },
    { label: "Name", value: appointment.customerName || "-" },
    { label: "Handynummer", value: appointment.phone || "-" },
    { label: "Buchungscode", value: appointment.bookingCode || "-" },
    { label: "Status", value: translateStatus(appointment.displayStatus || appointment.status) }
  ];
}

function renderBookingDays(days) {
  return days
    .filter((day) => day.slots.length > 0)
    .map(
      (day) => `
        <section class="day-section">
          <div class="day-header">
            <div>
              <h3>${escapeHtml(day.dateLabel)}</h3>
              <p class="muted">${day.slots.length} freie Slots</p>
            </div>
          </div>
          <ul class="slot-list">
            ${day.slots
              .map(
                (slot) => `
                  <li>
                    <button class="slot-button ${slot.id === state.selectedSlot ? "is-selected" : ""}" type="button" data-slot-id="${escapeAttribute(slot.id)}" aria-pressed="${slot.id === state.selectedSlot}">
                      <strong>${escapeHtml(slot.startLabel)}</strong>
                      <span>${escapeHtml(slot.endLabel)}</span>
                    </button>
                  </li>
                `
              )
              .join("")}
          </ul>
        </section>
      `
    )
    .join("");
}

function renderPublicPage() {
  const business = getBusiness();
  const selectedSlot = getSelectedSlot();
  const runtimePanel = renderPublicRuntimePanel();

  return `
    <main class="page-shell">
      <section class="hero">
        ${renderBrand()}
        <h1>Termin in wenigen Schritten buchen.</h1>
        <p>${escapeHtml(business.description)}</p>
        <div class="hero-actions">
          <a class="button" href="#booking-form">Termin buchen</a>
          <a class="button-secondary" href="#cancel-form">Termin stornieren</a>
        </div>
      </section>

      <section class="grid grid-two">
        ${renderBusinessCard()}
        ${runtimePanel || renderInfoCard()}
      </section>

      <section class="card">
        <div class="eyebrow">Freie Slots</div>
        <h2>Verfuegbare Termine der naechsten ${state.config.bookingWindowDays} Tage</h2>
        <p class="muted">Vergangene Slots von heute, gebuchte Slots, blockierte Slots und Urlaubstage werden automatisch ausgeblendet.</p>
        ${renderBookingDays(state.availability.days) || `<p class="muted">Aktuell sind keine freien Slots verfuegbar.</p>`}
      </section>

      <section class="grid grid-two">
        <article class="card" id="booking-form">
          <div class="eyebrow">Buchung</div>
          <h2>Termin buchen</h2>
          <p class="muted">${escapeHtml(business.bookingNotice)}</p>
          ${renderNotice(state.publicNotice)}
          ${renderResultCard(state.publicResult)}
          <form class="form-grid" id="booking-form-element">
            <label class="field">
              <span>Name</span>
              <input type="text" name="name" placeholder="Vor- und Nachname" autocomplete="name" autocapitalize="words" required>
            </label>
            <label class="field">
              <span>Handynummer</span>
              <input type="tel" name="phone" placeholder="0151 23456789" autocomplete="tel" inputmode="tel" required>
            </label>
            <label class="field field-full">
              <span>Gewaehlter Slot</span>
              <input type="text" name="slotLabel" value="${escapeAttribute(selectedSlot ? `${selectedSlot.dateLabel}, ${selectedSlot.timeLabel}` : "Kein freier Slot verfuegbar")}" readonly>
            </label>
            <input type="hidden" name="slotStart" value="${escapeAttribute(selectedSlot ? selectedSlot.start : "")}">
            <button class="button field-full" type="submit" ${selectedSlot ? "" : "disabled"} ${isBusy("booking") ? "disabled" : ""}>
              ${isBusy("booking") ? "Buchung wird gespeichert..." : "Termin verbindlich buchen"}
            </button>
          </form>
        </article>

        <article class="card" id="cancel-form">
          <div class="eyebrow">Stornierung</div>
          <h2>Termin stornieren</h2>
          <p class="muted">${escapeHtml(business.cancellationNotice)}</p>
          <form class="form-grid" id="cancellation-form-element">
            <label class="field">
              <span>Handynummer</span>
              <input type="tel" name="phone" placeholder="0151 23456789" autocomplete="tel" inputmode="tel" required>
            </label>
            <label class="field">
              <span>Buchungscode</span>
              <input type="text" name="bookingCode" placeholder="ABC123" autocapitalize="characters" spellcheck="false" required>
            </label>
            <button class="button-secondary field-full" type="submit" ${isBusy("cancellation") ? "disabled" : ""}>
              ${isBusy("cancellation") ? "Stornierung laeuft..." : "Termin stornieren"}
            </button>
          </form>
        </article>
      </section>

      ${renderFooterLinks()}
    </main>
  `;
}

function renderAdminLogin() {
  const business = getBusiness();

  return `
    <main class="page-shell">
      <section class="hero">
        ${renderBrand("Admin")}
        <h1>Admin-Zugang mit PIN.</h1>
        <p>${escapeHtml(business.adminNotice)}</p>
      </section>
      <section class="grid grid-two">
        <article class="card admin-login-card">
          <div class="eyebrow">PIN-Schutz</div>
          <h2>Bitte anmelden</h2>
          <p class="muted">${shouldShowDefaultPinHint() ? `Lokale Test-PIN: <strong>2580</strong>. ` : ""}Die Session wird fuer den MVP serverseitig per Cookie gehalten.</p>
          ${renderNotice(state.adminNotice)}
          <form id="admin-login-form" class="form-grid">
            <label class="field field-full">
              <span>Admin-PIN</span>
              <input type="password" name="pin" inputmode="numeric" autocomplete="one-time-code" placeholder="${shouldShowDefaultPinHint() ? "2580" : "PIN"}" required>
            </label>
            <button class="button field-full" type="submit" ${isBusy("admin-login") ? "disabled" : ""}>
              ${isBusy("admin-login") ? "Login laeuft..." : "Admin oeffnen"}
            </button>
          </form>
        </article>
        ${renderBusinessCard()}
      </section>
      ${renderFooterLinks()}
    </main>
  `;
}

function renderBookingsTable(bookings) {
  if (bookings.length === 0) {
    return `<p class="muted">Noch keine Buchungen vorhanden.</p>`;
  }

  return `
    <div class="booking-list">
      ${bookings
        .map(
          (booking) => `
            <article class="booking-item">
              <div class="booking-head">
                <div>
                  <h3>${escapeHtml(booking.customerName)}</h3>
                  <p class="muted">${escapeHtml(booking.phone)}</p>
                </div>
                <span class="status-chip status-${escapeAttribute(booking.displayStatus)}">${escapeHtml(translateStatus(booking.displayStatus))}</span>
              </div>
              <p><strong>${escapeHtml(booking.dateLabel)}</strong> - ${escapeHtml(booking.timeLabel)} Uhr</p>
              <p class="muted">Code: ${escapeHtml(booking.bookingCode)}</p>
              <div class="booking-actions">
                <button class="button-secondary" type="button" data-admin-status="${escapeAttribute(`${booking.id}:booked`)}">Gebucht</button>
                <button class="button-secondary" type="button" data-admin-status="${escapeAttribute(`${booking.id}:cancelled`)}">Storniert</button>
                <button class="button-secondary" type="button" data-admin-status="${escapeAttribute(`${booking.id}:attended`)}">Erschienen</button>
              </div>
            </article>
          `
        )
        .join("")}
    </div>
  `;
}

function renderAdminOverview() {
  const overview = state.adminOverview;

  return `
    <main class="page-shell">
      <section class="hero">
        ${renderBrand("Admin")}
        <h1>Termine und Sperren einfach verwalten.</h1>
        <p>Der Adminbereich bleibt bewusst klein: Buchungen pruefen, Status setzen, Slots blockieren und Urlaub eintragen.</p>
        <div class="hero-actions">
          <a class="button" href="/">Zur Buchungsseite</a>
          <a class="button-secondary" href="/print">QR-Druckseite</a>
          <button class="button-secondary" type="button" id="admin-logout-button" ${isBusy("admin-logout") ? "disabled" : ""}>${isBusy("admin-logout") ? "Meldet ab..." : "Abmelden"}</button>
        </div>
      </section>

      <section class="grid">
        <article class="card">
          <div class="eyebrow">Uebersicht</div>
          <h2>Status</h2>
          ${renderNotice(state.adminNotice)}
          <div class="stats">
            <div class="stat"><span>Heute</span><strong>${overview.stats.today}</strong></div>
            <div class="stat"><span>Gebucht</span><strong>${overview.stats.booked}</strong></div>
            <div class="stat"><span>Vergangen</span><strong>${overview.stats.past}</strong></div>
            <div class="stat"><span>Erschienen</span><strong>${overview.stats.attended}</strong></div>
            <div class="stat"><span>Storniert</span><strong>${overview.stats.cancelled}</strong></div>
            <div class="stat"><span>Blocker / Urlaub</span><strong>${overview.stats.blockers} / ${overview.stats.vacations}</strong></div>
          </div>
        </article>
      </section>

      <section class="grid grid-two">
        <article class="card">
          <div class="eyebrow">Blocker setzen</div>
          <h2>Einzelnen Slot blockieren</h2>
          <form id="blocker-form" class="form-grid">
            <label class="field field-full">
              <span>Freier Slot</span>
              <select name="slotStart" class="select-input" required>
                <option value="">Bitte waehlen</option>
                ${state.availability.freeSlots
                  .map((slot) => `<option value="${escapeAttribute(slot.start)}">${escapeHtml(slot.dateLabel)} - ${escapeHtml(slot.timeLabel)}</option>`)
                  .join("")}
              </select>
            </label>
            <label class="field field-full">
              <span>Grund</span>
              <input type="text" name="reason" placeholder="Pause / Sonstiges" autocapitalize="sentences">
            </label>
            <button class="button field-full" type="submit" ${isBusy("blocker") ? "disabled" : ""}>${isBusy("blocker") ? "Speichert..." : "Slot blockieren"}</button>
          </form>
        </article>

        <article class="card">
          <div class="eyebrow">Urlaub</div>
          <h2>Ganze Tage sperren</h2>
          <form id="vacation-form" class="form-grid">
            <label class="field">
              <span>Von</span>
              <input type="date" name="startDate" required>
            </label>
            <label class="field">
              <span>Bis</span>
              <input type="date" name="endDate" required>
            </label>
            <label class="field field-full">
              <span>Grund</span>
              <input type="text" name="reason" placeholder="Urlaub / Geschlossen" autocapitalize="sentences">
            </label>
            <button class="button field-full" type="submit" ${isBusy("vacation") ? "disabled" : ""}>${isBusy("vacation") ? "Speichert..." : "Urlaub speichern"}</button>
          </form>
        </article>
      </section>

      <section class="grid grid-two">
        <article class="card">
          <div class="eyebrow">Blocker</div>
          <h2>Aktive Slot-Blocker</h2>
          ${
            overview.blockers.length
              ? `<div class="admin-listing">${overview.blockers
                  .map(
                    (blocker) => `
                      <div class="list-row">
                        <div>
                          <strong>${escapeHtml(new Date(blocker.start).toLocaleDateString("de-DE"))} - ${escapeHtml(new Date(blocker.start).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }))}</strong>
                          <p class="muted">${escapeHtml(blocker.reason)}</p>
                        </div>
                        <button class="button-secondary" type="button" data-delete-blocker="${escapeAttribute(blocker.id)}">Entfernen</button>
                      </div>
                    `
                  )
                  .join("")}</div>`
              : `<p class="muted">Keine Blocker gesetzt.</p>`
          }
        </article>

        <article class="card">
          <div class="eyebrow">Urlaubstage</div>
          <h2>Geschlossene Tage</h2>
          ${
            overview.vacations.length
              ? `<div class="admin-listing">${overview.vacations
                  .map(
                    (vacation) => `
                      <div class="list-row">
                        <div>
                          <strong>${escapeHtml(vacation.startDate)}${vacation.startDate !== vacation.endDate ? ` bis ${escapeHtml(vacation.endDate)}` : ""}</strong>
                          <p class="muted">${escapeHtml(vacation.reason)}</p>
                        </div>
                        <button class="button-secondary" type="button" data-delete-vacation="${escapeAttribute(vacation.id)}">Entfernen</button>
                      </div>
                    `
                  )
                  .join("")}</div>`
              : `<p class="muted">Keine Urlaubstage gesetzt.</p>`
          }
        </article>
      </section>

      <section class="grid grid-two">
        <article class="card">
          <div class="eyebrow">Buchungen</div>
          <h2>Alle Termine</h2>
          ${renderBookingsTable(overview.appointments)}
        </article>

        ${renderAdminRuntimePanel()}
      </section>

      ${renderFooterLinks()}
    </main>
  `;
}

function renderPrintPage() {
  const business = getBusiness();
  const customerQrUrl = state.meta ? state.meta.qr.customer : "/qr/customer.svg";
  const adminQrUrl = state.meta ? state.meta.qr.admin : "/qr/admin.svg";
  const customerUrl = state.meta ? state.meta.customerUrl : "/";
  const adminUrl = state.meta ? state.meta.adminUrl : "/admin";
  const phoneLine = business.phoneHref
    ? `<a href="${escapeUrl(business.phoneHref)}">${escapeHtml(business.phone)}</a>`
    : escapeHtml(business.phone || "Telefonnummer vor Go-live eintragen");

  return `
    <main class="page-shell print-page">
      <section class="card print-card">
        ${renderBrand("QR-Druckseite")}
        <h1>${escapeHtml(business.name)}</h1>
        <p class="print-line">${escapeHtml(business.description)}</p>
        <div class="print-contact">
          <p class="print-line"><strong>Kontakt:</strong> ${phoneLine}</p>
          ${business.addressLines.map((line) => `<p class="print-line">${escapeHtml(line)}</p>`).join("")}
        </div>
        <p class="print-line"><strong>Oeffnungszeiten</strong></p>
        <div class="print-hours">${renderOpeningHoursList()}</div>
        ${business.verificationNotice ? `<p class="subtle-warning">${escapeHtml(business.verificationNotice)}</p>` : ""}
        <div class="qr-section">
          <div class="qr-item">
            <h3>Kunden-Terminbuchung</h3>
            <img src="${escapeUrl(customerQrUrl, "/qr/customer.svg")}" alt="QR-Code fuer Kunden" class="qr-code">
            <p class="print-line">${escapeHtml(customerUrl)}</p>
          </div>
          <div class="qr-item">
            <h3>Admin-Verwaltung</h3>
            <img src="${escapeUrl(adminQrUrl, "/qr/admin.svg")}" alt="QR-Code fuer Admin" class="qr-code">
            <p class="print-line">${escapeHtml(adminUrl)}</p>
          </div>
        </div>
        <div class="hero-actions no-print">
          <button class="button" type="button" id="print-button">Drucken</button>
          <a class="button-secondary" href="/admin">Zum Adminbereich</a>
        </div>
      </section>
      <div class="no-print">
        ${renderFooterLinks()}
      </div>
    </main>
  `;
}

function renderLoadingPage() {
  return `
    <main class="page-shell">
      <section class="card">
        <p>Lade den lokalen MVP...</p>
      </section>
    </main>
  `;
}

function renderRoute() {
  if (state.loading) {
    app.innerHTML = renderLoadingPage();
    return;
  }

  const page = getCurrentPage();

  if (page === "admin") {
    app.innerHTML = state.adminSession ? renderAdminOverview() : renderAdminLogin();
    applyDocumentMetadata("Admin");
  } else if (page === "print") {
    app.innerHTML = renderPrintPage();
    applyDocumentMetadata("QR-Druckseite");
  } else if (page === "imprint") {
    app.innerHTML = renderLegalPage("imprint");
    applyDocumentMetadata("Impressum");
  } else if (page === "privacy") {
    app.innerHTML = renderLegalPage("privacy");
    applyDocumentMetadata("Datenschutz");
  } else {
    app.innerHTML = renderPublicPage();
    applyDocumentMetadata();
  }

  bindEvents();
}

async function initializeRoute() {
  state.loading = true;
  renderRoute();

  if (getCurrentPage() === "admin") {
    await refreshAdminState();
  } else {
    await refreshPublicState();
  }

  state.loading = false;
  renderRoute();
}

async function submitBooking(form) {
  const formData = new FormData(form);
  const result = await request("/api/bookings", {
    method: "POST",
    body: JSON.stringify({
      name: formData.get("name"),
      phone: formData.get("phone"),
      slotStart: formData.get("slotStart")
    })
  });

  state.publicNotice = {
    type: "success",
    message: "Der Termin wurde erfolgreich gebucht."
  };
  state.publicResult = {
    title: "Buchung bestaetigt",
    subtitle: "Bitte Buchungscode notieren",
    items: buildAppointmentSummary(result.appointment)
  };

  form.reset();
  await refreshPublicState();
}

async function submitCancellation(form) {
  const formData = new FormData(form);
  const result = await request("/api/cancellations", {
    method: "POST",
    body: JSON.stringify({
      phone: formData.get("phone"),
      bookingCode: formData.get("bookingCode")
    })
  });

  state.publicNotice = {
    type: "success",
    message: "Der Termin wurde storniert und der Slot ist wieder frei."
  };
  state.publicResult = {
    title: "Stornierung bestaetigt",
    subtitle: "Die Buchung wurde aktualisiert",
    items: buildAppointmentSummary(result.appointment)
  };

  form.reset();
  await refreshPublicState();
}

async function submitAdminLogin(form) {
  const formData = new FormData(form);
  await request("/api/admin/login", {
    method: "POST",
    body: JSON.stringify({ pin: formData.get("pin") })
  });

  state.adminNotice = {
    type: "success",
    message: "Admin erfolgreich angemeldet."
  };
  await refreshAdminState();
}

async function updateAdminBookingStatus(id, status) {
  await request(`/api/admin/bookings/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ status })
  });
  state.adminNotice = {
    type: "success",
    message: `Status auf "${translateStatus(status)}" gesetzt.`
  };
  await refreshAdminState();
}

async function createBlocker(form) {
  const formData = new FormData(form);
  await request("/api/admin/blockers", {
    method: "POST",
    body: JSON.stringify({
      slotStart: formData.get("slotStart"),
      reason: formData.get("reason")
    })
  });
  state.adminNotice = {
    type: "success",
    message: "Der Slot wurde blockiert."
  };
  form.reset();
  await refreshAdminState();
}

async function createVacation(form) {
  const formData = new FormData(form);
  await request("/api/admin/vacations", {
    method: "POST",
    body: JSON.stringify({
      startDate: formData.get("startDate"),
      endDate: formData.get("endDate"),
      reason: formData.get("reason")
    })
  });
  state.adminNotice = {
    type: "success",
    message: "Der Urlaub wurde gespeichert."
  };
  form.reset();
  await refreshAdminState();
}

async function deleteAdminItem(kind, id) {
  await request(`/api/admin/${kind}/${id}`, { method: "DELETE" });
  state.adminNotice = {
    type: "success",
    message: kind === "blockers" ? "Der Blocker wurde entfernt." : "Der Urlaub wurde entfernt."
  };
  await refreshAdminState();
}

async function logoutAdmin() {
  await request("/api/admin/logout", {
    method: "POST",
    body: JSON.stringify({})
  });
  state.adminSession = false;
  state.adminOverview = null;
  state.adminNotice = {
    type: "success",
    message: "Admin abgemeldet."
  };
}

function bindEvents() {
  document.querySelectorAll("[data-slot-id]").forEach((button) => {
    button.addEventListener("click", () => {
      state.selectedSlot = button.dataset.slotId;
      renderRoute();
    });
  });

  const bookingForm = document.getElementById("booking-form-element");
  if (bookingForm) {
    bookingForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      setBusy("booking");
      try {
        await submitBooking(bookingForm);
      } catch (error) {
        state.publicNotice = {
          type: "error",
          message: translateError(error.message)
        };
      } finally {
        clearBusy();
        renderRoute();
      }
    });
  }

  const cancellationForm = document.getElementById("cancellation-form-element");
  if (cancellationForm) {
    cancellationForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      setBusy("cancellation");
      try {
        await submitCancellation(cancellationForm);
      } catch (error) {
        state.publicNotice = {
          type: "error",
          message: translateError(error.message)
        };
      } finally {
        clearBusy();
        renderRoute();
      }
    });
  }

  const adminLoginForm = document.getElementById("admin-login-form");
  if (adminLoginForm) {
    adminLoginForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      setBusy("admin-login");
      try {
        await submitAdminLogin(adminLoginForm);
      } catch (error) {
        state.adminNotice = {
          type: "error",
          message: translateError(error.message)
        };
      } finally {
        clearBusy();
        renderRoute();
      }
    });
  }

  document.querySelectorAll("[data-admin-status]").forEach((button) => {
    button.addEventListener("click", async () => {
      const [id, status] = button.dataset.adminStatus.split(":");
      setBusy(`status-${id}`);
      try {
        await updateAdminBookingStatus(id, status);
      } catch (error) {
        state.adminNotice = {
          type: "error",
          message: translateError(error.message)
        };
      } finally {
        clearBusy();
        renderRoute();
      }
    });
  });

  const blockerForm = document.getElementById("blocker-form");
  if (blockerForm) {
    blockerForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      setBusy("blocker");
      try {
        await createBlocker(blockerForm);
      } catch (error) {
        state.adminNotice = {
          type: "error",
          message: translateError(error.message)
        };
      } finally {
        clearBusy();
        renderRoute();
      }
    });
  }

  const vacationForm = document.getElementById("vacation-form");
  if (vacationForm) {
    vacationForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      setBusy("vacation");
      try {
        await createVacation(vacationForm);
      } catch (error) {
        state.adminNotice = {
          type: "error",
          message: translateError(error.message)
        };
      } finally {
        clearBusy();
        renderRoute();
      }
    });
  }

  document.querySelectorAll("[data-delete-blocker]").forEach((button) => {
    button.addEventListener("click", async () => {
      setBusy(`delete-blocker-${button.dataset.deleteBlocker}`);
      try {
        await deleteAdminItem("blockers", button.dataset.deleteBlocker);
      } catch (error) {
        state.adminNotice = {
          type: "error",
          message: translateError(error.message)
        };
      } finally {
        clearBusy();
        renderRoute();
      }
    });
  });

  document.querySelectorAll("[data-delete-vacation]").forEach((button) => {
    button.addEventListener("click", async () => {
      setBusy(`delete-vacation-${button.dataset.deleteVacation}`);
      try {
        await deleteAdminItem("vacations", button.dataset.deleteVacation);
      } catch (error) {
        state.adminNotice = {
          type: "error",
          message: translateError(error.message)
        };
      } finally {
        clearBusy();
        renderRoute();
      }
    });
  });

  const logoutButton = document.getElementById("admin-logout-button");
  if (logoutButton) {
    logoutButton.addEventListener("click", async () => {
      setBusy("admin-logout");
      try {
        await logoutAdmin();
      } catch (error) {
        state.adminNotice = {
          type: "error",
          message: translateError(error.message)
        };
      } finally {
        clearBusy();
        renderRoute();
      }
    });
  }

  const printButton = document.getElementById("print-button");
  if (printButton) {
    printButton.addEventListener("click", () => window.print());
  }
}

initializeRoute().catch((error) => {
  console.error(error);
  state.loading = false;
  app.innerHTML = `
    <main class="page-shell">
      <section class="card">
        <h1>Fehler beim Laden</h1>
        <p>${escapeHtml(translateError(error.message))}</p>
      </section>
    </main>
  `;
});
