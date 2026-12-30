# Novità

<!-- One "## vX.Y.Z" section per tag, newest first, in Italian (it is shown in the app, in Info e crediti, and used
     as the GitHub release notes by .github/workflows/release.yml). Only what users notice, in plain words. -->

## v1.7.1

- Condividi ricorda le ultime scelte: il formato dell'immagine e gli interruttori Località e Tabella valori restano come li hai lasciati, anche dopo aver chiuso l'app. Con radar, satellite e gli altri livelli extra l'interruttore Località ha una scelta sua, che parte da spento come prima.

## v1.7.0

- Condividi: nuovo interruttore **Tabella valori**, che aggiunge all'immagine una piccola tabella con i valori delle località preferite, in basso a destra. È spento finché non lo accendi, poi la scelta resta memorizzata sul dispositivo.
- Impostazioni: nuova voce **Classifica nei pallini**. Se la spegni, i pallini delle località restano colorati ma senza il numero, sulla mappa, nell'elenco e nell'immagine condivisa.

## v1.6.0

- Nuova mappa **Nuvolosità**, nel menu Grandezza sotto Precipitazioni: la copertura del cielo in percentuale, trasparente dove è sereno e sempre più grigia verso il coperto. C'è per tutti i modelli, mediana compresa, tranne AROME 1,3 km che non pubblica il totale.
- Meteogramma: nuovo riquadro con la nuvolosità, prima del vento, sempre in scala da 0 a 100%.
- WRF e MOLOCH tornano ad aggiornarsi: erano fermi al 15 dicembre perché il servizio che li pubblica aveva cambiato i nomi delle cartelle.

## v1.5.1

- Mappa: se il rilievo di un riquadro non arriva, la mappa non resta più in caricamento. In quel punto manca solo l'ombreggiatura dei monti. Prima la schermata iniziale poteva restare ferma per diversi secondi.

## v1.5.0

- Meteogramma: nuovo riquadro con la temperatura a 2 m, sotto lo zero termico, per tutti i modelli che la forniscono e per la mediana. È quella del punto della mappa, quindi vale per la quota del suolo del modello.
- Meteogramma: la linea del vento è più chiara e si legge meglio.
- Radiosondaggio: quando la temperatura attraversa più volte gli 0 °C, per esempio con un'inversione, lo zero termico ora è quello più alto. Prima era il primo incontrato salendo.

## v1.4.1

- Meteogramma: nei modelli ad alta risoluzione lo zero termico ora è quello del punto scelto, come la quota neve. Prima veniva da un punto vicino, a volte su un versante molto più alto, e poteva risultare "sotto il suolo" anche con la quota neve ben sopra il terreno.

## v1.4.0

- Meteogramma della mediana: accanto al menu del modello c'è la stessa scelta dei modelli del Multimodel (Tutti i modelli, Base ECMWF, Base GFS, Solo LAM e una spunta per ogni modello). La mediana viene ricalcolata solo sui modelli scelti, e la scelta resta memorizzata sul dispositivo.
- Meteogramma: la corsa e il periodo stanno subito sotto il nome della località e non si spostano più quando cambi modello.

## v1.3.2

- Multimodel: il grafico non si blocca più quando uno dei modelli non ha valori nel punto scelto; quel modello viene semplicemente escluso.
- Ensemble: un link con lo zero termico ora si apre sullo zero termico invece che sulla temperatura.

## v1.3.1

- Meteogramma: la quota del suolo del modello è sempre scritta accanto al titolo del riquadro dello zero termico, anche nelle valli dove zero termico e quota neve restano molto più in alto (per esempio a Sondrio).

## v1.3.0

- Ensemble GFS: dal menu in alto si può scegliere anche zero termico e pioggia, al posto di temperatura e pioggia. Ci sono tutti gli scenari, la media, il controllo e la corsa ufficiale. Per ECMWF e AIFS la scelta non è disponibile, perché i loro ensemble non pubblicano lo zero termico.

## v1.2.0

- Condivisione: nuovo formato Storia per Instagram, verticale a tutto schermo, con titolo e legenda fuori dalle zone coperte dai pulsanti di Instagram.
- Menu dei modelli diviso in gruppi: Appena aggiornati, Globali e i modelli ad area limitata secondo il modello su cui si basano (LAM su base ECMWF, GFS, ICON e ARPEGE).
- Quota neve, cioè la quota dove la neve diventa pioggia, per tutti i modelli ICON (ICON-2I, ICON-2I RUC, ICON-D2, ICON-CH1 e ICON-CH2) e per la mediana. Prima c'era solo per ICON-2I RUC.
- Il "Grafico nel tempo" ora si chiama Meteogramma e mostra anche la quota neve, nello stesso riquadro dello zero termico. In montagna l'asse parte dalla quota del terreno del modello.

## v1.1.0

- Multimodel: un menu unico per scegliere i modelli, con i gruppi (Tutti i modelli, Base ECMWF, Base GFS e il nuovo Solo LAM, cioè tutti i modelli non globali) e una spunta per ogni modello nel colore della sua linea. La mediana è ricalcolata sui modelli scelti.
- Multimodel: l'ultima scelta dei modelli resta memorizzata sul dispositivo e viene inclusa nel link quando condividi il grafico.
- Multimodel si apre anche da un punto qualsiasi della mappa, non solo dalle località.
- Multimodel: nella legenda i nomi lunghi non si sovrappongono più alla voce accanto, e c'è più spazio sotto il grafico.

## v1.0.2

- Condivisione: il pulsante per scaricare l'immagine non dà più errore se la mappa si stava ancora muovendo; se l'immagine non è pronta compare un avviso invece di non succedere nulla.

## v1.0.1

- iPhone: zoomando avanti e indietro velocemente la mappa non resta più bloccata. Ora è disegnata con meno memoria, quindi lo sfarfallio che precedeva il blocco dovrebbe essere raro; se capita ancora, la pagina si ricarica da sola sulla stessa vista.
- iPhone: un pinch con un dito sopra una località zooma la mappa invece dell'intera pagina.

## v1.0.0

- Prima versione stabile.
- Ensemble di ECMWF AIFS nel livello extra Ensemble: con AIFS scelto come modello, una località o un punto della mappa apre i suoi spaghi (50 membri più il controllo, fino a 15 giorni, quattro corse al giorno), con la corsa ufficiale di AIFS in verde.

## v1.0.0-rc32

- ICON-D2 di nuovo aggiornato: il servizio meteo tedesco ha cambiato il modo in cui pubblica i dati e le mappe erano ferme al 3 dicembre. Ora a sud il modello arriva fino a circa 43,5°N.

## v1.0.0-rc31

- Menu sul telefono: la sfumatura in fondo alle sezioni arriva fino alla linea, senza più una striscia di testo che scorre sotto né lo scatto dopo l'apertura.
- Menu sul telefono più grande: va dall'alto al basso e da un bordo all'altro, passando sopra la pillola del modello, con lo stesso margine su tutti i lati.

## v1.0.0-rc30

- Aggiornamenti delle mappe di nuovo regolari: l'ultima versione di una libreria esterna bloccava la generazione del sito, che ora usa la versione precedente.

## v1.0.0-rc29

- Carte a 500 hPa: passando a un'altra grandezza la linea del tempo ripartisce dal primo passo invece di restare oltre la fine delle altre mappe. Dalle altre grandezze alla 500 hPa l'ora mostrata resta quella.

## v1.0.0-rc28

- App dalla schermata Home: tolto il bottone per ricaricare. Corse e passi nuovi arrivano da soli quando riapri l'app e con il controllo periodico.

## v1.0.0-rc27

- Spaghi (ensemble): se la pagina era aperta da prima dell'ultimo aggiornamento, il grafico di una località non dice più "ensemble non disponibile per questo punto": ricarica i dati della corsa nuova e la mostra.

## v1.0.0-rc26

- Livelli extra: la pillola in alto mostra il nome del livello acceso (Radar, Satellite infrarosso, Satellite visibile, Radiosondaggi, Ensemble) invece di restare vuota, sul telefono e sul computer.

## v1.0.0-rc25

- Barra in basso: chiudendo la legenda gli angoli non scattano più, sul telefono e sul computer; la chiusura parte subito.

## v1.0.0-rc24

### Telefono

- Nuovo menu: in basso a destra una pillola nera con condividi e il bottone del menu. Il menu si apre da lì, come una scheda sopra il bottone, e le tre linee diventano una X.
- In alto resta solo una pillola con logo e modello; il nome dell'app è in cima al menu, che ha più respiro.
- La barra in basso è una pillola più bassa, senza play: data, slider e la maniglia della legenda. I pallini dello slider sono più piccoli ma facili da prendere.
- Condividendo, le linee della mappa non diventano più spesse.

### Computer

- Il pannello chiuso è una pillola con logo e modello; aprendolo si allarga nel pannello, e il bottone del menu (che diventa una X) resta sotto il cursore. Il pannello è un po' più largo e le select non tagliano più i nomi.
- La barra in basso è una pillola più bassa, senza il modello (è già nel pannello).
- Zoom (+ / −) e condividi sono in una pillola nera in basso a destra.
- Esc chiude prima la select o la finestra aperta, poi il pannello.

### Condivisione

- La schermata si apre e si chiude con un'animazione; si chiude con la X tonda in basso e non ha più i bottoni dello zoom.

## v1.0.0-rc23

### Nuova carta: Vento - Geop. 500

- Nel gruppo Sinottica c'è una nuova carta in quota: la velocità del vento a 500 hPa a colori (la corrente a getto risalta dal verde al rosso), le frecce con la direzione e, con la lunghezza, la forza del vento, e le linee del geopotenziale ogni 4 dam con la 552 in grassetto.
- Per GFS, ECMWF, AIFS e la loro mediana, sulla stessa area della carta sinottica e fino alla fine della corsa.

### Condivisione

- Sul telefono, condividendo le carte a 500 hPa le linee bianche non diventano più spesse.

## v1.0.0-rc22

- Carta sinottica: le mappe delle corse già scaricate prima della rc21 non sono più tagliate in basso con una fascia grigia. Vengono riscaricate sull'area nuova, fino al Nord Africa.

## v1.0.0-rc21

### Carta sinottica (pressione e geopotenziale 500 hPa)

- L'area scende fino al Nord Africa e al Sahel: sul telefono e nelle immagini condivise il Nord Italia non resta più schiacciato in basso.
- Nella condivisione si può allontanare la mappa e spostarla fino al bordo dei dati: i limiti ora valgono per il riquadro dell'immagine e non per tutto lo schermo.
- Tornando dalla carta sinottica a un'altra grandezza, la mappa si apre sull'area intera invece che con uno zoom a caso.

### Telefono in orizzontale

- Tenendo premuto ‹ o › le mappe avanzano da sole e si fermano al primo o all'ultimo passo.
- I tocchi veloci sulle frecce non vanno più persi e l'area da toccare è più grande.
- Un doppio tocco non seleziona più il testo.

## v1.0.0-rc20

- Sul telefono la barra in basso della carta sinottica non esce più dallo schermo: la legenda, più lunga delle altre, la allargava oltre il bordo destro.

## v1.0.0-rc19

### Carta sinottica (pressione e geopotenziale 500 hPa)

- Arriva fino alla fine della corsa: GFS e mediana fino a +384h (16 giorni), ECMWF e AIFS fino a +360h, con una mappa ogni 6 ore dopo le 192h. Le altre grandezze restano a +192h.
- Si condivide come le altre mappe: inquadri la zona che vuoi e scegli il formato, invece dell'inquadratura fissa sull'Europa.

### Menu

- Modello e grandezza sono di nuovo in un riquadro, così si vede che si possono cambiare.
- Sul computer i due menu si aprono con un clic e non più passandoci sopra col mouse. Il pannello che si apre ha una punta che lo collega alla voce scelta.
- In alto a destra c'è l'icona del menu al posto della freccia, e il tasto per ricaricare l'app non ha più il riquadro.

## v1.0.0-rc18

### Nuovi menu di modello e grandezza

- Sul computer i due menu si aprono in un pannello accanto al menu principale, anche solo passandoci sopra col mouse, e restano aperti se nel tragitto si esce di poco.
- Nel menu dei modelli, a sinistra ci sono i modelli appena aggiornati con da quanto sono arrivati i dati; a destra tutti i modelli in due colonne. Un pallino arancione segnala i modelli in ritardo.
- Le grandezze sono raggruppate per tema (precipitazioni, temperatura, neve e quote, vento, sinottica), ognuna con un'anteprima della mappa.
- Sul telefono i due menu si aprono dal basso: si sceglie con un tocco e si chiudono trascinandoli verso il basso.

### Altro

- Al posto dei + e − ci sono le stesse frecce in tutto il menu.
- Sul telefono la descrizione del modello (icona "i") non viene più tagliata.

## v1.0.0-rc17

### Nuovi modelli

- **BOLAM 8 km** e **MOLOCH ISAC 1,2 km** del CNR-ISAC: la catena GLOBO → BOLAM → MOLOCH, l'unica fra i modelli ad alta risoluzione che parte dal GFS americano invece che dall'IFS europeo.
- **AROME 1,3 km** di Météo-France, la griglia fine accanto all'AROME a 2,5 km, con una corsa ogni 3 ore fino a +51h.

### Menu dei modelli

- Sotto ogni modello c'è l'ultima corsa disponibile e il modello globale da cui parte (base IFS, GFS, ICON, ARPEGE).

### Modelli a confronto

- Nel grafico dei modelli a confronto si può scegliere di vedere tutti i modelli, solo quelli su base ECMWF o solo quelli su base GFS, ognuno con la sua mediana.
- Sul telefono l'intestazione del grafico è più corta.

### Altro

- In Ensemble, senza località salvate, un avviso spiega come vedere l'ensemble di un punto o aggiungere le proprie località.
- La barra in basso si allarga per mostrare il nome intero del modello invece di tagliarlo.
