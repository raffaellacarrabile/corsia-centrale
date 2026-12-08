# Corsia Centrale

Catalogo locale delle offerte **non alimentari di Lidl Italia, Eurospin Online Store e MD Webstore** (Parkside, Enkho, Silvercrest, Livarno, Ultimate Speed…), in stile e-commerce.

## Come si usa

| Cosa | Come |
|---|---|
| Aprire l'app | doppio clic su **`Avvia.bat`** → si apre http://localhost:5173 (lascia aperta la finestra nera) |
| Aggiornare le offerte | pulsante **Aggiorna dati** nell'app, oppure doppio clic su `Aggiorna.bat` |
| Da terminale | `npm start` (server) · `npm run update` (aggiorna dati) |

Serve Node.js 22 o superiore. Nessuna libreria da installare.

## Cosa trovi

- **In negozio ora / In arrivo / Tutto Lidl**: le offerte divise per data di arrivo in negozio.
- **Striscia dei giorni**: quanti prodotti arrivano ogni giorno (di solito lunedì e giovedì); clicca un giorno per filtrare.
- **Filtri**: negozio (Lidl, Eurospin, MD), reparto, marca, prezzo, solo scontati, ricerca libera (tasto `/`).
- **Scheda prodotto**: foto, caratteristiche, date, codice IAN, link a lidl.it, storico prezzo.
- **Preferiti**: salvati nel browser, con il totale della lista.
- **Action**: solo link al sito ufficiale (il sito blocca la lettura automatica).

## Storico prezzi

Ogni aggiornamento salva il prezzo del giorno in `data/history.json`. Più spesso aggiorni (ad es. 2 volte a settimana), più lo storico diventa utile, anche per i prodotti che tornano in offerta mesi dopo.

## Reparti

Alimentari e moda sono esclusi. Per cambiarlo modifica `EXCLUDED_CATEGORY_IDS` in `scraper/lidl.mjs`.

## Metterlo online su GitHub Pages (gratis + aggiornamenti automatici)

1. Crea un repository su GitHub (es. `corsia-centrale`, **Public** per avere GitHub Pages gratuito).
2. Collega questa cartella e fai il push:
   ```powershell
   git remote add origin https://github.com/TUO-UTENTE/corsia-centrale.git
   git push -u origin main
   ```
3. Su GitHub apri **Settings → Pages** e in **Build and deployment → Source** scegli **GitHub Actions**.
4. Il workflow `.github/workflows/deploy.yml` pubblica il sito su `https://TUO-UTENTE.github.io/corsia-centrale/` e aggiorna automaticamente le offerte ogni **lunedì, mercoledì, giovedì e sabato** (puoi lanciarlo anche a mano da **Actions → Run workflow**).

### Installarlo come app sul telefono (PWA)
- **Android (Chrome)**: apri il link → menu `⋮` → **Aggiungi a schermata Home** / **Installa app**.
- **iPhone (Safari)**: apri il link → icona **Condividi** → **Aggiungi alla schermata Home**.

## Note

- I dati arrivano dall'endpoint di ricerca pubblico di lidl.it: se Lidl cambia il sito, lo scraper potrebbe smettere di funzionare.
- Uso esclusivamente personale. Prezzi e disponibilità fanno fede sul sito e nei negozi Lidl.
