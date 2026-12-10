# Maratontoppen og Valencia – 10. desember 2026

Maratontoppen ligger i resultatportalen under `#maratontoppen`, med lenke fra forsiden.
Begge leveranser er oppdatert: den samlede `Bratsberg-resultatbors.html` og nettstedet i `dist/`.

## Datagrunnlag

100 kvinner og 100 menn fra Kondis' hovedlister for maraton 2026:

- [Kvinner](https://www.kondis.no/statistikk/de-beste-2026-maraton-kvinner/1547450)
- [Menn](https://www.kondis.no/statistikk/de-beste-2026-maraton-menn/1547444)

Begge årslistene var sist oppdatert **20. november 2026**, kontrollert 10. desember.
Valencia er derfor **ikke** med i denne nasjonale årsoversikten. Datoen og manglende
Valencia-oppdatering vises på siden. Ingen delvis supplering av Norges-rangeringen er gjort.

Utvalget gjelder én årsbeste per løper fra hovedlisten, norske løpere og gate.
Utenlandske statsborgere merket (*), innendørs-/bane- og passeringstider samt
tilleggslister for avvikende løyper er utelatt. Plasseringene er beregnet på nytt,
med delt plassering ved lik tid. Kildens opprinnelige plassering er bevart i `sourceRank`.
Søk og klubbfilter beholder Norges-plasseringen. Tidsgrunnlaget fra årslisten er
ikke dokumentert som netto/brutto; publiserte tider er bevart uten konvertering.

Bratsberg-markering er koblet mot registerets navn og godkjente aliaser. Sju kvinner
og fire menn er koblet. Ved navn/fødselsår-konflikt kreves særskilt gjennomgang.

**Morten Schei:** Kondis oppgir 2000, mens registerets EQ Timing-kilde oppgir 1996.
Identiteten er koblet etter sammenfallende navn, nøyaktig CSV-PB 2:34:27 og brukerens
opplysning om ny PB rundt 2:29 i Valencia. Fødselsåret vises som «—» i årslisten;
2000 er bevart som kildeverdi og registerets 1996 er uendret. Avvik og begrunnelse
ligger i `marathon-top.json` og `marathon-identity-overrides.json`.

## Valencia

- Tesfaye Deriba: 2:03:11, vinner menn.
- Agnes Ngetich: 2:15:31, vinner kvinner.

Vinnerne er kontrollert mot [arrangørens løpsreferat 6. desember](https://www.valenciaciudaddelrunning.com/en/deriba-and-ngetich-valencia-marathon/).

Etter brukerens presisering er Morten Schei lagt til i klubbens Valencia-resultater:
**2:29:23 netto**, **2:29:29 brutto**, startnummer 4263. Kilde:
[Kondis' norske Valencia-resultater](https://www.kondis.no/idrett/her-er-alle-de-norske-loperne-i-valencia-marathon/1601295).
PB følger automatisk av eksisterende, manuelt oppgitt CSV-referanse på 2:34:27.
Kildens plassering 33 gjelder norske menn og er ikke importert som total kjønnsplassering.
Valencia har nå 12 fullførte klubbresultater med 9 støttede PB-er, i tillegg til én DNF.

Alle tidligere resultatrader, manuelle PB-referanser og PB-regler er bevart.
Maratontoppen er et separat datasett; nasjonale statistikkrader oppretter ikke
løpsresultater, utøvere eller PB-referanser i klubbarkivet.

## Senere oppdatering

Lagre de to oppdaterte Kondis-sidene som HTML. Kjør fra prosjektroten:

```sh
python3 scripts/import-marathon-top.py kvinner.html menn.html --checked-at ÅÅÅÅ-MM-DD
```

Importen oppdaterer `dist/data/marathon-top.json`, dataindeksen og den samme
årsoversikten i den samlede HTML-filen. Endret tabellformat, tvetydige navnetreff,
ugyldige tider eller færre enn 100 kvalifiserte rader stopper importen.
SHA-256 for kildefilene lagres med kildedatoene.

Testene i `tests/` kontrollerer rangering, datakilder, identiteter, søk, lik tid,
HTML-escaping, uendret PB-logikk og samsvar mellom nettsteds- og HTML-versjonen.
Visningen er kontrollert i nettleser på stor skjerm og ved 390 og 320 piksler.
