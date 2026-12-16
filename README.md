# HomeOps – Reine Haushalts- & Motivations-App für die ganze Familie

Zwei fokussierte Oberflächen auf einem gemeinsamen Supabase-Backend – **100 % Haushalt, Aufgaben & Motivation** (ohne Kalender-, Wetter- oder Energie-Ablenkung):
1. **Moderne Web-App** (`src/`): für **alle Familienmitglieder** (Helene 15, Jacob 12, Mama & Papa), inkl. Eltern-Admin (PIN `1234`).
2. **Dedizierte iPad-Kiosk-Ansicht** (`public/kiosk.html` → `dist/kiosk.html`): eigenständige HTML-Datei ohne React/Vite/ES-Module, streng ES5 (`var`, `function`, `XMLHttpRequest`) und Safari-12-CSS (ohne Flex-`gap`, ohne Dauer-Animationen) für **iOS 12.5.8 / ~1 GB RAM**.

## Motivations- & Haushaltssystem
- **Alle Familienmitglieder an Bord:** Eigene Aufgaben & Checklisten für Helene (15), Jacob (12), Mama & Papa (Vorbild- & Fairness-Effekt).
- **Gemeinsames Familien-Wochenziel (Co-op):** Jede erledigte Aufgabe füllt das gemeinsame Wochenziel für eine Familien-Belohnung.
- **Bonus-Börse (Freie Aufgaben):** Unzugewiesene Haushaltsaufgaben lassen sich per 1 Tipp von jedem Familienmitglied schnappen – für Extra-Spielminuten, Sparpunkte & Teamziel.
- **Zwei Freigabemodi:** `parent_approval` (Warteschlange im Eltern-Admin) und `trust_auto` (Direkt-Gutschrift).
- **Spielzeit-Countdown & Sperre:** Start/Pause/Abbuchen, automatische Sperre bei Eskalation (`blocks_gaming`).
- **Sparpunkte, Meilenstein-Leiter & Ränge:** 20 / 35 / 50 / 100 Pkt., Streaks, 7-Tage-Konstanz-Kette, faire Team-Quote (%) und sachliche Ränge (*Starter → Zuverlässig → Haushalts-Profi → Team-MVP*).
- **Minus-Konto & Eskalationsstufen:** Überfällige Pflichtaufgaben ziehen `penalty_points` ab; Schwellen (-10 WhatsApp, -20 Snapchat, -30 iPad & Konsole) inkl. fertiger Sperr-/Entsperr-Textvorlagen mit Kopieren-Button.

## Schnellstart

```bash
npm install
npm run dev
```

- Web-App: `http://localhost:5173/`
- iPad-Kiosk: `http://localhost:5173/kiosk.html`
- Eltern-Admin Standard-PIN: `1234`

## Supabase-Setup
1. Frisches Projekt: `supabase/migrations/20260101000000_homeops_schema.sql` im SQL Editor ausführen.
2. Bestehendes HomeOps-Projekt upgraden: `supabase/migrations/20260103000000_pure_household_gamification.sql` ausführen.
3. `.env.example` nach `.env` kopieren und `VITE_SUPABASE_URL` sowie `VITE_SUPABASE_ANON_KEY` eintragen.

## Prüfskripte

```bash
npm run check:kiosk   # Strenge ES5- & Safari-12-Prüfung für public/kiosk.html
npm run typecheck     # TypeScript-Prüfung
npm run build         # Produktions-Build inkl. dist/kiosk.html
```
