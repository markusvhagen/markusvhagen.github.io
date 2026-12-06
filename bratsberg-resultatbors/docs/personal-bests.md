# PB-markering

PB vises når løpstiden er lik eller bedre enn en gyldig, bekreftet `personalBests`-referanse i samme øvelse og underlag. Et uttrykkelig brukergodkjent unntak gjelder når utøveren har levert CSV-svar med et dokumentert tomt PB-felt for øvelsen; se nedenfor. Manuelle referanser uten `sourceProvider` har forrang over WA i samme PB-klasse. Blant gjeldende referanser brukes den raskeste. Et raskere tidligere registrert resultat hindrer at en senere svakere tid får PB. Registrerte resultater alene gir ikke PB uten en slik referanse eller dokumentert tomt CSV-felt. Ingen beregnede resultattider skrives automatisk inn som manuelt bekreftede referanser.

## Tomt PB-felt i innsendt CSV

Brukeren har godkjent følgende unntak 21.11.2026: Når ingen anvendelig PB-referanse finnes, og utøveren har latt det aktuelle PB-feltet stå tomt i en innsendt CSV, får første fullførte registrerte resultat PB. Senere resultater må tangere eller forbedre tidligere bestetid i samme PB-klasse. Regelen beregnes kronologisk i hele arkivet, uten en ny datoavgrensning. Bekreftede manuelle/WA-referanser og aktive avklaringssperrer har fortsatt forrang.

Tomme felter bevares eksplisitt i `manualPbSubmissions[].emptyFields` med kolonnenavn og original `rawValue`. Fravær av et felt i metadata er ikke i seg selv bevis på et tomt felt. Den opprinnelige CSV-en har 182 tomme PB-felt i 44 svar. Michaels eksplisitte «Har ikke tid» på 1500 m, med `status:"no-time-provided"`, behandles også som manglende oppgitt PB. Ugyldige eller uavklarte svar gir ikke dette unntaket.

800 m og 1500 m gjelder bane. Tomme kombinerte 3000/3K-, 5000/5K- og 10000/10K-felt gjelder begge respektive PB-klasser, fortsatt med adskilt historikk. Halvmaraton og maraton gjelder gate. Et utfylt kombinert felt som er avklart til gate, regnes ikke som tomt for bane. «Andre personlige rekorder» kan bare gi unntak for støttede øvelser som ikke har en egen dedikert kolonne; terreng krever fortsatt løype-ID. Ved flere innsendte svar brukes det siste relevante svaret for kolonnen.

Disse PB-merkene har `performanceHistory.basis:"csv-empty-personal-best"` og kildespor i `csvEmptyField`. `hasManualBaseline` er fortsatt false. Verken en oppdiktet tidligere tid eller en ny manuelt bekreftet PB opprettes i utøverregisteret. Verktøytipset forklarer om merket gjelder første registrerte tid, tangering eller forbedring.

Ane Korsvolds 3000-meterfelt var tomt. Hennes 11:18.9 i Nidaros Vinterkarusell løp 1 den 21.11.2026 får derfor PB etter denne regelen. Hennes oppgitte gate-PB-er 39:27 og 1:27:27 beholdes. Se [endringsrapporten](csv-empty-pb-fields-2026-11-21.md) for de tre nye PB-merkene og kontrollene.

## Øvelser og underlag

Gate og bane holdes adskilt. Bane innendørs og utendørs deler én PB-klasse; `environment` beholdes som kildemetadata, men er ikke del av PB-nøkkelen. Hinder og flatt er separate øvelser. Disse PB-reglene endrer ikke klubbrekordregler eller WA-poengberegning.

PB støtter også 3 km gate, engelsk mil gate (1609,344 m), 100/200/400/1000 m bane og 2000 m hinder uten å utvide klubbrekordstøtten. Terreng krever samme `courseId` og samme øvelse. Birkebeinerløpet og Løpebirken samles som én årlig PB-klasse når `courseId` er `birkebeinerlopet`. Kortere Birken-varianter eller andre løyper kobles ikke automatisk.

Brukeren har uttrykkelig godkjent Vemund Gurholts tider 8:48 / 15:01 / 30:51 for både 3000/5000/10000 m bane og 3/5/10 km gate. Dette er lagret som to eksplisitte referanser per punkt, ikke som en generell overgang mellom bane og gate.

## Presisjon og tidsgrunnlag

Bane bruker alle oppgitte desimaler. Utenfor bane rundes både referanser og resultater ned til hele sekunder før enhver PB- eller historikksammenligning. Dermed matcher 37:07.9 en gate-PB på 37:07, mens 37:08 ikke gjør det. På bane matcher 35:24.01 ikke en referanse på 35:24.00.

Visningen følger samme presisjonsregel. Originale CSV-felt, rå løpsresultater og WA-kildetider bevares. `performanceHistory.comparisonTime` og `comparisonSeconds` viser sammenligningsverdien. Referanser i historikken beholder den opprinnelige verdien som `sourceTime`. Rå tider til poengberegning og separate klubbrekordkontroller beholdes.

Løpets eksplisitte valg av `net` eller `gun` styrer tidsgrunnlaget. DNF, DNS og ugyldige tider gir aldri PB. En gyldig resultatdato overstyrer løpsdato for stevner som går over flere dager. Samme dags resultater vurderes samlet fordi startrekkefølgen ikke er kjent.

## Referanser og kildeprioritet

Referansen må ha gyldig `date` eller, når løpsdato er ukjent, `asOf`. Referansetiden gjelder også eldre resultater. `asOf` er datoen referansen ble kjent, og fremstilles ikke som datoen rekorden ble satt. Match krever ikke `raceId`.

WA-referanser krever `sourceProvider:"world-athletics"`, `userApproved:true` og `evidenceKind` lik `profile-personal-best` eller `competition-result`. Sistnevnte er et dokumentert løpsresultat brukeren har godkjent som referanse, ikke en påstand om at WA har bekreftet livstids-PB. `worldAthletics.performances` lagrer kildedata separat og gir aldri PB i seg selv. Se `world-athletics-import-2026-11-20.md` for importens historiske omfang.

Uavklarte nye manuelle svar kan fortsatt bevares i `manualPbSubmissions` med `needs-review`. De etablerer ingen PB. `personalBestReviewBlocks` kan sperre WA i en konkret utøvers øvelse på gate eller bane; en baneblokk gjelder nå samlet inne/ute. Blokker endrer ikke gyldige manuelle referanser. Et kombinert CSV-felt kopieres ikke automatisk til begge underlag. Manglende inne/ute for en kjent banetid krever derimot ikke avklaring.

## CSV-en etter brukerens avklaring 21. november 2026

Alle 44 svar og 176 tidspunkter er behandlet: 171 importerte punkter og 5 allerede eksisterende. De 41 siste punktene ga 44 nye referanser, inkludert Vemunds tre ekstra underlagsreferanser. 16 tidsavvik er gjennomgått og 7 tidligere referansetider er rettet med uttrykkelig brukergodkjenning. Ingen CSV-punkter eller WA-sperrer gjenstår. Registeret inneholder 258 referanseoppføringer og 179 utøvere. Antall referanser er ikke antall PB-merker.

Trond Sliper har gate 10 km 35:12, bane 10000 m 35:24.00 og engelsk mil gate 4:59. Hans halvmaraton 1:18:32 matcher fortsatt den bekreftede nettotiden fra Amsterdam. Ingvild Saksvik-Lehouilliers halvmaraton er rettet til 1:30:17. Alle øvrige avklaringer og rettelser står i [brukeravklaringsrapporten](manual-pb-user-clarifications-2026-11-21.md).

Både `dist/` og den selvstendige `Bratsberg-resultatbors.html` bruker samme regel og samme utøverdata. Arkivfilter, PB-teller, resultatkort og PB-merker leser `performanceHistory.isPersonalBest`. «Beste registrerte» beregnes separat og er ikke en PB-bekreftelse.

Kjør kontrollene med:

```sh
node --test tests/*.test.mjs
```

## Oppdaterte CSV-svar 3. desember 2026

Den nye CSV-en viderefører de opprinnelige 44 svarene og legger til 16 innsendinger fra 15 utøvere. Importen legger til 57 tidsreferanser, dedupliserer Johans 7 gjentatte tider og bevarer 5 ultra-/triatlonprestasjoner separat. Registeret har nå 181 utøvere og 315 referanseoppføringer. Se [import- og avviksrapporten](manual-pb-update-2026-12-03.md).

Bjarne Austads nye svar er en delvis oppdatering av 3000 m. De øvrige blanke feltene registreres i `omittedFields`, ikke `emptyFields`; tidligere svar for disse kolonnene gjelder fortsatt. Nye fulle svar bevarer alle tomme felt. Utfylte bane-/terrengfelter i en kombinert kolonne gir ikke automatisk tomfeltunntak for gate.

Nikolais 5000/10000 m, Arnes 10000 m og Theas 5000 m er identifisert som bane. Theas 24:57.71 beholder hundredelene. Fire av de nye tidsreferansene er terreng med eksplisitt løype-ID: `oppdal-fjellmaraton`, `fjellseterlopet` og `forbordsfjellet-opp`. `otherPersonalBests` er et separat kilderegister for ultra-/triatlonprestasjoner og inngår ikke i beregningen av ordinære løps-PB-er.

## Theas avklaring 3. desember 2026

Brukeren har uttrykkelig godkjent Thea Elise Andersens 24:57.71 for både 5000 m bane og 5 km gate. Dette er to separate referanser: 24:57.71 på bane og 24:57 på gate etter den eksisterende avrundingsregelen. Ingen generell overføring mellom bane og gate innføres.

Hennes manuelle 10 km-referanse er korrigert fra 52:50 til 52:05 med Trondheim Maraton 6. september 2026 som godkjent kilde. Original CSV-verdi og rå løpsresultat er bevart. Registeret har nå 316 referanser. Se `thea-pb-user-clarification-2026-12-03.json`.
