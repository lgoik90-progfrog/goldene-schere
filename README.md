# Goldene Schere

Lokaler und deployment-faehiger MVP fuer einen Friseursalon mit Kunden-Buchungsseite, Admin-Bereich, JSON-Persistenz und PWA-Basis.

## Stack

- Statisches Frontend mit HTML, CSS und Vanilla JavaScript
- Minimaler Node.js-Server mit dem eingebauten `http`-Modul
- JSON-Datei als serverseitige Persistenz unter `data/store.json`
- Eine kleine Zusatzbibliothek: `qrcode` fuer echte QR-SVG-Dateien

## ENV-Variablen

Beispiel: [.env.example](/home/lgoik/code/goldene-schere/.env.example)

- `NODE_ENV`
  Lokal standardmaessig `development`
  Fuer produktionsnahe Starts oder Deployment `production`
- `HOST`
  Standard `0.0.0.0`
  Erlaubt lokales LAN-Binding und Plattform-Hosting
- `PORT`
  Standard `4173`
  Wenn nicht gesetzt und `4173` belegt ist, weicht der Server automatisch auf den naechsten freien Port aus
- `ADMIN_PIN`
  Admin-PIN fuer `/admin`
  Lokal faellt der Server auf `2580` zurueck
  Vor oeffentlichem Betrieb unbedingt setzen
- `PUBLIC_BASE_URL`
  Oeffentliche oder gewuenschte Basis-URL, z. B. `https://goldene-schere.onrender.com`
  Wenn gesetzt, wird sie fuer sichtbare Kunden-/Admin-Links und fuer QR-Codes bevorzugt verwendet

## Lokal starten

```bash
npm start
```

Der Server versucht zuerst Port `4173`. Wenn der Port belegt ist und keine feste `PORT`-Variable gesetzt wurde, weicht er automatisch auf den naechsten freien Port aus und zeigt ihn im Terminal an.

Danach:

- Kunde: `http://127.0.0.1:<PORT>/`
- Admin: `http://127.0.0.1:<PORT>/admin`
- Druckseite: `http://127.0.0.1:<PORT>/print`

## Produktionsnah starten

```bash
NODE_ENV=production HOST=0.0.0.0 PORT=4173 ADMIN_PIN=deine-pin PUBLIC_BASE_URL=https://deine-domain.example npm start
```

Produktionsnah bedeutet hier:

- reduzierte lokale Testhinweise
- sichere Cookie-Einstellungen soweit im aktuellen Setup sinnvoll
- QR-Codes und sichtbare Links zeigen auf `PUBLIC_BASE_URL`

## QR-Code-Verhalten

- Ohne `PUBLIC_BASE_URL`
  QR-Codes und sichtbare Links verwenden die lokale Netzwerkadresse, falls vorhanden
  Das ist nur ein Behelf fuer lokale Tests und kann auf echten Handys je nach Hotspot-, Router- oder WLAN-Setup scheitern
- Mit `PUBLIC_BASE_URL`
  QR-Codes und sichtbare Links verwenden konsequent diese URL
  Das ist der vorgesehene Weg fuer spaetere robuste Handy-Nutzung ueber HTTPS

## Handy-Test

- Lokal:
  Nur sinnvoll, wenn Handy und Rechner wirklich im gleichen funktionierenden WLAN/LAN sind
  Lokale QR-Scans sind nicht der primaere robuste Weg
- Spaeter oeffentlich:
  `PUBLIC_BASE_URL` auf die oeffentliche HTTPS-URL setzen
  Genau diese Kunden-URL per QR-Code auf dem Handy oeffnen

## Funktionen im MVP

- Kunden sehen freie 30-Minuten-Slots fuer 14 Tage
- Vergangene Slots am heutigen Tag werden nicht angezeigt
- Buchungen werden serverseitig gespeichert
- Doppelbuchungen werden verhindert
- Buchungscode wird automatisch erzeugt und im UI angezeigt
- Stornierung ueber Handynummer und Buchungscode
- Admin-Zugang unter `/admin`
- Admin kann Buchungen sehen und Status aendern
- Admin kann einzelne Slots blockieren
- Admin kann ganze Tage als Urlaub schliessen
- Druckseite unter `/print`
- QR-Codes unter `public/qr/customer.svg` und `public/qr/admin.svg`
- Test-Links fuer PC und Handy direkt im UI
- PWA-Basis mit Manifest, Icons und Service Worker

## Deployment-Hinweise fuer Render oder Railway

- Startkommando:
  `npm start`
- Build-Schritt:
  keiner noetig
- Wichtige ENV-Werte:
  `NODE_ENV=production`
  `HOST=0.0.0.0`
  `PORT` wird meist von der Plattform gesetzt
  `ADMIN_PIN` unbedingt setzen
  `PUBLIC_BASE_URL` auf die oeffentliche HTTPS-Domain setzen
- Persistenz-Hinweis:
  `data/store.json` ist nur eine einfache Dateiloesung
  Auf Render oder Railway ist lokaler Dateispeicher nicht fuer dauerhafte Produktionsdaten verlaesslich
  Fuer echte oeffentliche Nutzung spaeter durch eine externe Datenbank ersetzen

## Worauf du vor oeffentlichem Deployment achten musst

- `ADMIN_PIN` nicht beim lokalen Default `2580` lassen
- `PUBLIC_BASE_URL` auf eine echte HTTPS-URL setzen
- Dateibasierte Persistenz ist nur MVP-tauglich, nicht dauerhaft robust
- Admin-Login ist einfach gehalten und nur begrenzt sicher
- Vor oeffentlicher Nutzung Backend-Persistenz und Admin-Schutz weiter haerten

## Daten

Die serverseitigen Daten liegen in:

- `data/store.json`

Struktur:

- `appointments`
- `blockers`
- `vacations`
