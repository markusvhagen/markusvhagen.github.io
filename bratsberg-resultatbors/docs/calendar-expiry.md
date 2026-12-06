# Automatisk utløp av terminlisten

Et løp med dato `YYYY-MM-DD` vises til og med denne dagen. Fra kl. 00:00 neste dag i `Europe/Oslo` skjules det automatisk fra både «Neste løp» på forsiden og den fulle terminlisten. Nettleserens lokale tidssone påvirker ikke datoavgrensningen.

Datoen kontrolleres ved lasting, på hele timegrenser mens siden er synlig og når en skjult eller hurtigbufret side blir synlig igjen. Dermed oppdateres også en åpen side ved norsk midnatt. Sommer- og vintertid håndteres av tidssonen.

Løpene skjules i visningen; originaloppføringene og påmeldingene i `dist/data/upcoming.json` bevares. Det kreves verken manuell opprydding eller ny publisering når datoen passerer. Resultatarkivet endres ikke.

Denne oppførselen var allerede implementert i versjon 44 og er nå kontrollert med seks regresjonstester i `tests/calendar.test.mjs`: samme dag/neste dag, sommertid/vintertid, åpne faner, skjulte faner, gjenåpning fra nettleserens hurtigbuffer og lik oppførsel i den selvstendige HTML-filen.

Eksempel: Valencia Maraton 6. desember 2026 blir stående hele 6. desember og skjules 7. desember kl. 00:00 norsk tid.
