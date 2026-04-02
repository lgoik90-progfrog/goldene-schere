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

function renderNotice(notice) {
  if (!notice) {
    return "";
  }

  return `<div class="notice notice-${notice.type}">${notice.message}</div>`;
}

function renderResultCard(result) {
  if (!result) {
    return "";
  }

  return `
    <section class="result-card">
      <div class="eyebrow">${result.title}</div>
      <h3>${result.subtitle}</h3>
      <dl class="result-list">
        ${result.items
          .map(
            (item) => `
              <div class="result-row">
                <dt>${item.label}</dt>
                <dd>${item.value}</dd>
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
              <h3>${day.dateLabel}</h3>
              <p class="muted">${day.slots.length} freie Slots</p>
            </div>
          </div>
          <ul class="slot-list">
            ${day.slots
              .map(
                (slot) => `
                  <li>
                    <button class="slot-button ${slot.id === state.selectedSlot ? "is-selected" : ""}" type="button" data-slot-id="${slot.id}" aria-pressed="${slot.id === state.selectedSlot}">
                      <strong>${slot.startLabel}</strong>
                      <span>${slot.endLabel}</span>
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
  const selectedSlot = getSelectedSlot();
  const qrHint = state.meta.usingPublicBaseUrl
    ? "Die QR-Codes und Links zeigen bereits auf die konfigurierte oeffentliche Base-URL."
    : "Ohne PUBLIC_BASE_URL zeigen QR-Codes auf die lokale Netzwerkadresse. Das kann auf echten Handys je nach Hotspot- oder WLAN-Setup unzuverlaessig sein.";

  return `
    <main class="page-shell">
      <section class="hero">
        <div class="brand">Salon PWA • ${state.config.name}</div>
        <h1>Termine direkt im Browser buchen.</h1>
        <p>Der MVP ist fuer mobile Nutzung vorbereitet: freie Termine laden, buchen, stornieren und spaeter per oeffentlicher HTTPS-URL robust per QR-Code auf dem Handy oeffnen.</p>
        <div class="hero-actions">
          <a class="button" href="#booking-form">Termin buchen</a>
          <a class="button-secondary" href="#cancel-form">Termin stornieren</a>
          <a class="button-secondary" href="/admin">Admin</a>
        </div>
      </section>

      <section class="grid grid-two">
        <article class="card">
          <div class="eyebrow">Oeffnungszeiten</div>
          <h2>Goldene Schere</h2>
          <ul class="hours-list">
            <li><span>Montag</span><strong>Geschlossen</strong></li>
            <li><span>Dienstag</span><strong>${formatOpeningHours(state.config, 2)}</strong></li>
            <li><span>Mittwoch</span><strong>${formatOpeningHours(state.config, 3)}</strong></li>
            <li><span>Donnerstag</span><strong>${formatOpeningHours(state.config, 4)}</strong></li>
            <li><span>Freitag</span><strong>${formatOpeningHours(state.config, 5)}</strong></li>
            <li><span>Samstag</span><strong>${formatOpeningHours(state.config, 6)}</strong></li>
          </ul>
        </article>

        <article class="card">
          <div class="eyebrow">Handy-Test</div>
          <h2>Links und QR-Codes</h2>
          <p class="muted">${qrHint}</p>
          <div class="link-panel">
            <p><strong>PC lokal:</strong> <a href="${state.meta.urls.localUrl}">${state.meta.urls.localUrl}</a></p>
            <p><strong>Kunden-Link:</strong> <a href="${state.meta.customerUrl}">${state.meta.customerUrl}</a></p>
            <p><strong>Admin-Link:</strong> <a href="${state.meta.adminUrl}">${state.meta.adminUrl}</a></p>
          </div>
          ${state.meta.localQrWarning ? `<p class="subtle-warning">Lokaler QR-Test ist nur ein Notbehelf. Fuer robuste Handy-Nutzung spaeter eine oeffentliche HTTPS-URL per PUBLIC_BASE_URL setzen.</p>` : ""}
          <div class="qr-grid">
            <figure class="qr-card">
              <img src="${state.meta.qr.customer}" alt="QR-Code fuer die Buchungsseite">
              <figcaption>Kunden-Seite</figcaption>
            </figure>
            <figure class="qr-card">
              <img src="${state.meta.qr.admin}" alt="QR-Code fuer die Admin-Seite">
              <figcaption>Admin-Seite</figcaption>
            </figure>
          </div>
        </article>
      </section>

      <section class="card">
        <div class="eyebrow">Freie Slots</div>
        <h2>Verfuegbare Termine der naechsten 14 Tage</h2>
        <p class="muted">Vergangene Slots von heute, gebuchte Slots, blockierte Slots und Urlaubstage werden automatisch ausgeblendet.</p>
        ${renderBookingDays(state.availability.days) || `<p class="muted">Aktuell sind keine freien Slots verfuegbar.</p>`}
      </section>

      <section class="grid grid-two">
        <article class="card" id="booking-form">
          <div class="eyebrow">Buchung</div>
          <h2>Termin buchen</h2>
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
              <input type="text" name="slotLabel" value="${selectedSlot ? `${selectedSlot.dateLabel}, ${selectedSlot.timeLabel}` : "Kein freier Slot verfuegbar"}" readonly>
            </label>
            <input type="hidden" name="slotStart" value="${selectedSlot ? selectedSlot.start : ""}">
            <button class="button field-full" type="submit" ${selectedSlot ? "" : "disabled"} ${isBusy("booking") ? "disabled" : ""}>
              ${isBusy("booking") ? "Buchung wird gespeichert..." : "Termin verbindlich buchen"}
            </button>
          </form>
        </article>

        <article class="card" id="cancel-form">
          <div class="eyebrow">Stornierung</div>
          <h2>Termin stornieren</h2>
          <p class="muted">Fuer die Stornierung reichen Handynummer und Buchungscode. Nach erfolgreicher Stornierung wird der Slot sofort wieder freigegeben.</p>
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
          <div class="helper-links">
            <a href="/print">Druckseite</a>
          </div>
        </article>
      </section>
    </main>
  `;
}

function renderAdminLogin() {
  return `
    <main class="page-shell">
      <section class="hero">
        <div class="brand">Admin • ${state.config.name}</div>
        <h1>Admin-Zugang mit PIN.</h1>
        <p>${shouldShowDefaultPinHint() ? `Lokale Test-PIN: <strong>2580</strong>. ` : ""}Die Session wird fuer den MVP serverseitig per Cookie gehalten.</p>
      </section>
      <section class="grid">
        <article class="card admin-login-card">
          <div class="eyebrow">PIN-Schutz</div>
          <h2>Bitte anmelden</h2>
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
      </section>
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
                  <h3>${booking.customerName}</h3>
                  <p class="muted">${booking.phone}</p>
                </div>
                <span class="status-chip status-${booking.displayStatus}">${translateStatus(booking.displayStatus)}</span>
              </div>
              <p><strong>${booking.dateLabel}</strong> · ${booking.timeLabel} Uhr</p>
              <p class="muted">Code: ${booking.bookingCode}</p>
              <div class="booking-actions">
                <button class="button-secondary" type="button" data-admin-status="${booking.id}:booked">Gebucht</button>
                <button class="button-secondary" type="button" data-admin-status="${booking.id}:cancelled">Storniert</button>
                <button class="button-secondary" type="button" data-admin-status="${booking.id}:attended">Erschienen</button>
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
  const qrHint = state.meta.usingPublicBaseUrl
    ? "Die QR-Codes zeigen auf die konfigurierte oeffentliche Base-URL."
    : "Ohne PUBLIC_BASE_URL zeigen Links und QR-Codes auf die lokale Netzwerkadresse. Das ist fuer echte Handy-Tests oft fragil.";

  return `
    <main class="page-shell">
      <section class="hero">
        <div class="brand">Admin • ${state.config.name}</div>
        <h1>Lokaler Salonbetrieb im Blick.</h1>
        <p>Buchungen, Stornierungen, Blocker und Urlaubstage laufen auf derselben lokalen JSON-Basis. Das reicht fuer einen stabilen MVP auf einem Rechner im Salon.</p>
        <div class="hero-actions">
          <a class="button" href="/">Zur Buchungsseite</a>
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
                  .map((slot) => `<option value="${slot.start}">${slot.dateLabel} · ${slot.timeLabel}</option>`)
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
                          <strong>${new Date(blocker.start).toLocaleDateString("de-DE")} · ${new Date(blocker.start).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}</strong>
                          <p class="muted">${blocker.reason}</p>
                        </div>
                        <button class="button-secondary" type="button" data-delete-blocker="${blocker.id}">Entfernen</button>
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
                          <strong>${vacation.startDate}${vacation.startDate !== vacation.endDate ? ` bis ${vacation.endDate}` : ""}</strong>
                          <p class="muted">${vacation.reason}</p>
                        </div>
                        <button class="button-secondary" type="button" data-delete-vacation="${vacation.id}">Entfernen</button>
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

        <article class="card">
          <div class="eyebrow">Handy-Test</div>
          <h2>Test-Links und QR-Codes</h2>
          <p class="muted">${shouldShowDefaultPinHint() ? `Lokale Test-PIN: <strong>2580</strong>. ` : ""}${qrHint}</p>
          <div class="link-panel">
            <p><strong>Kunden-Link:</strong> <a href="${state.meta.customerUrl}">${state.meta.customerUrl}</a></p>
            <p><strong>Admin-Link:</strong> <a href="${state.meta.adminUrl}">${state.meta.adminUrl}</a></p>
          </div>
          ${state.meta.localQrWarning ? `<p class="subtle-warning">Geraet und Rechner muessen im gleichen WLAN sein. Fuer spaetere robuste QR-Nutzung eine oeffentliche HTTPS-URL per PUBLIC_BASE_URL setzen.</p>` : ""}
          <div class="qr-grid">
            <figure class="qr-card">
              <img src="${overview.qr.customer}" alt="QR-Code Kundenbereich">
              <figcaption>Kundenbereich</figcaption>
            </figure>
            <figure class="qr-card">
              <img src="${overview.qr.admin}" alt="QR-Code Adminbereich">
              <figcaption>Adminbereich</figcaption>
            </figure>
          </div>
        </article>
      </section>
    </main>
  `;
}

function renderPrintPage() {
  const customerQrUrl = state.meta ? state.meta.qr.customer : "/qr/customer.svg";
  const adminQrUrl = state.meta ? state.meta.qr.admin : "/qr/admin.svg";
  const customerUrl = state.meta ? state.meta.customerUrl : "/";
  const adminUrl = state.meta ? state.meta.adminUrl : "/admin";

  return `
    <main class="page-shell print-page">
      <section class="card print-card">
        <div class="eyebrow">Oeffnungszeiten</div>
        <h1>Goldene Schere</h1>
        <p class="print-line"><strong>Oeffnungszeiten</strong></p>
        <p class="print-line">Dienstag bis Freitag: 09:00 &ndash; 18:00 Uhr</p>
        <p class="print-line">Samstag: 09:00 &ndash; 16:00 Uhr</p>
        <p class="print-line">Montag: geschlossen</p>
        <div class="qr-section">
          <div class="qr-item">
            <h3>Kunden-Terminbuchung</h3>
            <img src="${customerQrUrl}" alt="QR-Code für Kunden" class="qr-code">
            <p class="print-line">${customerUrl}</p>
          </div>
          <div class="qr-item">
            <h3>Admin-Verwaltung</h3>
            <img src="${adminQrUrl}" alt="QR-Code für Admin" class="qr-code">
            <p class="print-line">${adminUrl}</p>
          </div>
        </div>
        <div class="hero-actions no-print">
          <button class="button" type="button" id="print-button">Drucken</button>
          <a class="button-secondary" href="/">Zur Buchungsseite</a>
        </div>
      </section>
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

  if (window.location.pathname === "/admin") {
    app.innerHTML = state.adminSession ? renderAdminOverview() : renderAdminLogin();
  } else if (window.location.pathname === "/print") {
    app.innerHTML = renderPrintPage();
  } else {
    app.innerHTML = renderPublicPage();
  }

  bindEvents();
}

async function initializeRoute() {
  state.loading = true;
  renderRoute();

  if (window.location.pathname === "/admin") {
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
        <p>${translateError(error.message)}</p>
      </section>
    </main>
  `;
});
