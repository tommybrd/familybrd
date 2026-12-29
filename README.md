# FamilyBrd

Appli installable (PWA) pour consulter et tenir l'agenda de la famille : https://tommybrd.github.io/familybrd/

- **La base est Google Agenda.** Un programme Google Apps Script en sert une copie en JSON ; cette appli l'affiche.
- **Créer, modifier, supprimer** : l'appli envoie la demande au même programme, qui vérifie, écrit dans Google Agenda et note l'ancienne version.
- **Les personnes** sont les « #Prénom » écrits dans les titres des six prochains mois : « dentiste #Alice #Bob ». Sans « # », l'événement est à « Inconnu ». Au premier lancement, l'appli demande qui l'on est et le retient sur l'appareil.
- **Aucune donnée ni clé dans ce dépôt.** La clé arrive par le lien de la famille, après le `#`, et reste sur l'appareil.
- **Hors ligne**, l'appli montre la dernière copie lue.

## Publier

1. Lancer `sh version.sh`, pour que les appareils déjà équipés prennent la nouvelle version.
2. Pousser sur `main` : GitHub Pages publie la racine du dépôt.

## Changer de source

L'adresse du programme Apps Script est la constante `SOURCE`, en tête de `app.js`.
