# Pilskaart

Tab **Pils** in de app: wat kost een vaasje in elk café in Amsterdam. Iedereen met de link kan een prijs
toevoegen (zonder account); niemand kan iets wijzigen of wissen. Jij modereert achteraf.

## Hoe het werkt

| Onderdeel | Waar |
|---|---|
| Cafés (± 770) | `site/pils/places.json` – kroegen, bars, clubs en brouwerijen uit OpenStreetMap + alle podia uit de agenda (venues.json), gemaakt met `python pils/fetch_places.py` (© OpenStreetMap-bijdragers, ODbL) |
| Cafés die bezoekers toevoegen | Supabase-tabel `places` |
| Prijsmeldingen | Supabase-tabel `reports` (maat vaasje 25 cl of fluitje 20 cl, prijs € 1–15, happy hour, merk) |
| Wat de app leest | views `pils_prices` (mediaan van de laatste 10 meldingen per café en maat, 18 maanden), `pils_recent`, `pils_places` |
| Database-regels | `pils/schema.sql` – alleen toevoegen; max. 20 meldingen per uur per netwerk, dezelfde melding niet binnen 10 minuten, max. 5 nieuwe cafés per uur |
| Koppeling | `site/pils/config.js` (`api` + publieke `key`) |
| Wakker houden | de dagelijkse workflow roept de database één keer aan (gratis Supabase pauzeert na een week stilte) |

Geen pint: die is per ml bijna altijd goedkoper en maakt de vergelijking scheef. De ranglijst rekent een fluitje
naar verhouding (prijs per liter), maar toont gewoon de echte prijs. Toevoegen gaat via de + rechtsboven.

## Eenmalig instellen (± 5 minuten)

1. Maak een gratis account op supabase.com en een nieuw project (regio: West EU / Frankfurt of Ierland).
   Het databasewachtwoord heb je verder niet nodig; bewaar het wel ergens.
2. Ga in het project naar **SQL Editor → New query**, plak de hele inhoud van `pils/schema.sql` en klik **Run**.
3. Ga naar **Project Settings → API** (of **Data API**) en kopieer:
   - **Project URL** (iets als `https://abcdefgh.supabase.co`)
   - de **anon / public** key (een lange tekst die met `eyJ…` begint, of een nieuwe `sb_publishable_…` key).
     Deze sleutel is bedoeld om in een website te staan; de regels in de database bepalen wat ermee kan.
     Geef **nooit** de `service_role` / `secret` key.
4. Stuur die twee aan Claude, of zet ze zelf in `site/pils/config.js`:
   ```js
   window.PILS_CONFIG = { api: "https://abcdefgh.supabase.co/rest/v1", key: "eyJ…" };
   ```

## Modereren

Supabase → **Table Editor** → `reports` (of `places`) → zet bij een foute regel `hidden` op `true`.
Hij verdwijnt direct uit de app. Echte verwijdering kan ook, maar `hidden` laat zien wat er gebeurd is.
