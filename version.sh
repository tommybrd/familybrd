#!/bin/sh
# À lancer avant chaque publication : donne au cache de l'appli un nom tiré du contenu des fichiers.
cd "$(dirname "$0")" || exit 1
v=$({ grep -v "^const CACHE" sw.js; cat index.html style.css app.js manifest.webmanifest icone-*.png; } | sha256sum | cut -c1-10)
sed -i.bak "s/^const CACHE = .*/const CACHE = 'agenda-$v';/" sw.js && rm -f sw.js.bak
echo "Version : $v"
