# Projektplan

## Phase 1 Online-Test

Ziel:

- So schnell wie moeglich eine oeffentliche URL bereitstellen
- Fuer den ersten externen Handytest reicht eine minimale statische Seite mit dem Text `Test 1`
- Deployment-Pfad zuerst ohne Node-Backend, damit der QR-Test sofort pruefbar ist

## Folgeentscheidung nach Phase 1

- Fuer die echte Termin-App wird wieder der Node-Server benoetigt
- Grund: Buchung, Storno, Admin-Login, Blocker und Urlaub laufen ueber `/api/*` und `data/store.json`
- Konsequenz fuer den naechsten echten Online-Schritt: kein reiner `public/`-Deploy mehr, sondern Node-faehiges Hosting wie Render oder Railway

## Stack-Entscheidung

Gewaehlter Stack:

- HTML, CSS, Vanilla JavaScript
- Node.js `http`-Server fuer lokale Entwicklung und spaeteres einfaches Hosting
- Keine UI-Library, kein Build-Step, keine Datenbank in den ersten Milestones

Begruendung:

- Das Repo ist leer, der Scope ist klein und der MVP ist klar begrenzt.
- Der Prototyp muss zuerst lokal sauber laufen, ohne Setup-Reibung.
- Eine statische PWA laesst sich spaeter einfach auf Netlify, Vercel, Cloudflare Pages oder einem kleinen Node-Host deployen.

## Milestones

1. Projektgrundlage: Struktur, Server, Startskripte, Dokumentation
2. Basisrouting und erste Screens fuer Kunde und Admin
3. Terminmodell und Slot-Generierung fuer 14 Tage
4. Buchungsformular mit Name und Handynummer
5. Buchungsstatus und lokale Speicherung
6. Stornierung ueber Handynummer und Buchungscode
7. Admin-PIN-Login und Sitzungszustand
8. Admin-Liste aller Buchungen inklusive Statuspflege
9. Blocker- und Urlaubsverwaltung
10. PWA-Finishing, Druckseite und QR-Code-Dateien
11. Deployment-Vorbereitung und Produktions-Checkliste

## Milestone 1

Ziel:

- Grundgeruest anlegen
- Lokalen Start sicherstellen
- Statischen Asset- und Routen-Server bereitstellen

## Milestone 2

Ziel:

- Basisrouting fuer `/` und `/admin`
- Oeffentliche Buchungsseite als erste UI
- Admin-Grundgeruest mit Platzhaltern fuer spaetere Funktionen
