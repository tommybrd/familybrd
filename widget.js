// FamilyBrd, le widget pour l'app gratuite Scriptable (iPhone et iPad).
// Chacun colle une fois un petit programme (widget-a-coller.js) ; il va chercher ce fichier-ci, qui se met donc à jour seul.
// Aucune donnée ici : le lien de la famille reste dans le trousseau de l'iPhone, l'agenda arrive de Google Agenda.
'use strict';

const SOURCE = 'https://script.google.com/macros/s/AKfycbyQWVEY64AI5BQm83IR-bGTsylJevTcG97zWerzkAsPLHf3aBXT4DaCmWn-TZOHO9iu/exec';
const APPLI = 'https://tommybrd.github.io/familybrd/';
const FORME_CLE = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/i;
const TROUSSEAU = 'familybrd.cle';
const INCONNU = 'Inconnu';
const JOURS_GARDES = 60; // un widget n'a que peu de mémoire : on ne garde que les deux mois qui viennent

let donnees = null;
const fichiers = FileManager.local(), COPIE = fichiers.joinPath(fichiers.libraryDirectory(), 'familybrd-copie.json');
const memoire = {
  lire() { try { return fichiers.fileExists(COPIE) ? JSON.parse(fichiers.readString(COPIE)) : null; } catch { return null; } },
  garder(copie) { fichiers.writeString(COPIE, JSON.stringify(copie)); },
  oublier() { if (fichiers.fileExists(COPIE)) fichiers.remove(COPIE); },
};
const heure = d => Number(d.slice(11, 13)) + '\u00a0h' + (d.slice(14) === '00' ? '' : '\u00a0' + d.slice(14));
const majuscule = t => t[0].toUpperCase() + t.slice(1);
const semaine = d => new Date(d.slice(0, 10) + 'T00:00Z').getUTCDay();
const lendemain = jour => new Date(Date.parse(jour + 'T00:00Z') + 864e5).toISOString().slice(0, 10);
const enCourt = jour => 'DLMMJVS'[semaine(jour)] + '\u00a0' + Number(jour.slice(8, 10));

// ───────────── Repris tel quel de app.js ─────────────
// Pour que l'appli et le widget lisent les titres de la même façon. Ne rien changer ici : changer app.js, puis « node essais/widget.js --recopier ».
//<repris>
/** L'heure de la famille, même si le téléphone est dans un autre fuseau. */
const enTexte = date => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' }).format(date);
const maintenant = () => enTexte(new Date());
// La journée bascule à 5 h, pas à minuit : une soirée reste entière dans le jour où elle commence.
const BASCULE = '05:00';
const veilleDe = jour => new Date(Date.parse(jour + 'T00:00Z') - 864e5).toISOString().slice(0, 10);
const aujourdhui = () => {
  const t = maintenant(), jour = t.slice(0, 10);
  return t.slice(11) < BASCULE ? veilleDe(jour) : jour;
};
/** Le dernier jour d'un événement, de « debut » à « fin » : la veille s'il finit dans la nuit. */
const dernierJour = (debut, fin) => {
  const jour = fin.slice(0, 10);
  return debut.slice(0, 10) < jour && fin.slice(11) <= BASCULE ? veilleDe(jour) : jour;
};

const BALAI = 'M20.300 2.300a1.150 1.150 0 0 1 1.600 1.600l-7 7.300 1 1a1.300 1.300 0 0 1 0 1.800l-.8.8-6.100-6.100.8-.8a1.300 1.300 0 0 1 1.800 0l1.200 1.200ZM7.700 9.700l6.600 6.600c-1.900 1.300-3 3-3.300 5.200-1.300-.4-2.500-1-3.600-1.800l1.700-2.600-3 1.500a15 15 0 0 1-1.700-2l3-2.200-3.900.7a13 13 0 0 1-1-2.300c2.200-.3 3.900-1.200 5.200-3.100ZM18.500 15l.85 2.150 2.150.85-2.150.85L18.500 21l-.85-2.150-2.150-.85 2.150-.85ZM6 2l.7 1.800 1.800.7-1.800.7L6 7l-.7-1.800-1.800-.7 1.800-.7Z';

/** « chloé » devient « Chloé » ; vide si ce n'est pas un prénom.  */
function enPrenom(texte) {
  const t = texte.normalize('NFC').trim();
  return /^\p{L}[\p{L}'\u2019-]{0,19}$/u.test(t) && sansAccent(t) !== 'inconnu' ? t.toLowerCase().replace(/(^|-)\p{L}/gu, l => l.toUpperCase()) : '';
}
const sansAccent = t => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/** Le prénom tel qu'il est déjà dans l'agenda, s'il y est. */
const memeNom = (p, liste) => liste.find(x => sansAccent(x) === sansAccent(p)) || p;

// ───────────── Les « #Prénom » des titres ─────────────
// « dentiste #Alice #Bob » : le titre dit pour qui c'est, et rien n'est deviné. Le programme Apps Script ne connaît
// que l'ancien format « Alice, Bob : dentiste » : il est encore compris ici, mais n'est plus écrit.

const ETIQUETTE = /(^|[\s,(&])#(\p{L}[\p{L}'\u2019-]{0,19})(?![\p{L}\p{N}_'\u2019-])/gu;
const TEINTES = [9, 4, 3, 10, 6, 5, 1, 11]; // couleurs de Google Agenda, dans l'ordre des personnes
const MOIS_DES_PRENOMS = 6; // on ne cherche les prénoms que dans les six prochains mois

/** « dentiste #Alice » devient { titre: 'dentiste', prenoms: ['Alice'] }. */
function separer(texte, connus) {
  const prenoms = [];
  const reste = texte.normalize('NFC').replace(ETIQUETTE, (tout, avant, nom) => {
    const p = enPrenom(nom) && memeNom(enPrenom(nom), [...prenoms, ...connus]);
    if (p && !prenoms.includes(p)) prenoms.push(p);
    return avant;
  });
  return { prenoms, titre: reste.replace(/\(\s*\)/g, '').replace(/\s+/g, ' ').replace(/^[\s,&]+|[\s,&]+$/g, '') };
}

/** Les types tout prêts. Leur signe s'écrit au début du titre dans Google Agenda : « 🏃 judo #Alice ».
 *  Dans l'appli, c'est un dessin à la couleur de la personne, assez large pour ses trois lettres ; « x » et « y » les placent. */
const TYPES = [
  { signe: '🏃', nom: 'Sport', x: -2, y: 17, dessin: 'M1 4.500C1 3 2.400 2.200 3.600 3c1.800 1.200 4.600 1.200 6.400-.600.900-1 2.300-1 3.200-.100l7.300 7.300c1.600 1.600 3.200 2.300 5.200 2.700 3.500.700 5.800 3 5.800 7v2.200H1ZM1 23.200h30.500V25a3.500 3.500 0 0 1-3.500 3.500H4a3 3 0 0 1-3-3Z' }, // une basket
  { signe: '📅', aussi: ['✂️', '🩺', '💅'], nom: 'Rendez-vous', y: 20.5, dessin: 'M7.500 0h1a1.500 1.500 0 0 1 1.500 1.500V3h12V1.500A1.500 1.500 0 0 1 23.500 0h1A1.500 1.500 0 0 1 26 1.500V3h1a4 4 0 0 1 4 4v3.500H1V7a4 4 0 0 1 4-4h1V1.500A1.500 1.500 0 0 1 7.500 0ZM1 12.300h30V25a4 4 0 0 1-4 4H5a4 4 0 0 1-4-4Z' }, // une page de calendrier : coiffeur, ongles, médecin
  { signe: '🧸', nom: 'Nounou', y: 16.5, dessin: 'M6 1a5 5 0 0 1 4.700 3.300 16 16 0 0 1 10.600 0A5 5 0 1 1 28.500 10.400 12.500 12.500 0 0 1 30.500 17C30.500 24 24 29 16 29S1.500 24 1.500 17a12.500 12.500 0 0 1 2-6.600A5 5 0 0 1 6 1Z' }, // une tête d'ourson
  { signe: '💼', nom: 'Déplacement pro', y: 18, dessin: 'M9.500 7V5A4 4 0 0 1 13.500 1h5a4 4 0 0 1 4 4v2H27a4 4 0 0 1 4 4v14a4 4 0 0 1-4 4H5a4 4 0 0 1-4-4V11a4 4 0 0 1 4-4ZM12.300 7h7.400V5a1.200 1.200 0 0 0-1.200-1.200h-5A1.200 1.200 0 0 0 12.300 5Z' }, // une mallette
  { signe: '🎉', nom: 'Événement', y: 21.5, dessin: 'M8 .300c1 1.100 1.600 1.900 1.600 2.700a1.600 1.600 0 0 1-3.200 0C6.400 2.200 7 1.400 8 .300ZM16 .300c1 1.100 1.600 1.900 1.600 2.700a1.600 1.600 0 0 1-3.200 0c0-.800.600-1.600 1.600-2.700ZM24 .300c1 1.100 1.600 1.900 1.600 2.700a1.600 1.600 0 0 1-3.200 0c0-.800.600-1.600 1.600-2.700ZM6.700 5.600h2.600V9h5.400V5.600h2.600V9h5.400V5.600h2.600V9H28a3 3 0 0 1 3 3c-2.500 0-2.500 1.500-5 1.500S23.500 12 21 12s-2.500 1.500-5 1.500S13.500 12 11 12s-2.500 1.500-5 1.500S3.500 12 1 12a3 3 0 0 1 3-3h2.700ZM1 13.300c2.500 0 2.500 1.500 5 1.500s2.500-1.500 5-1.500 2.500 1.500 5 1.500 2.500-1.500 5-1.500 2.500 1.500 5 1.500 2.500-1.500 5-1.500V26a3 3 0 0 1-3 3H4a3 3 0 0 1-3-3Z' }, // un gâteau : fête, sortie, tout ce qui se fête un peu
  { signe: '🧹', nom: 'Ménage', seul: true, vue: '0 0 24 24', dessin: BALAI }, // quelqu'un vient à la maison : ni titre ni personne
];
const leType = signe => TYPES.find(t => t.signe === signe);
/** Le type montré : celui qui est choisi, ou celui que dit déjà le premier mot d'une absence ou d'une nounou. */
const signeVu = e => e.signe || (/m[ée]nage/i.test(e.maison || '') ? '🧹' : e.maison === 'Nounou' ? '🧸' : /^en déplacement/.test(e.etat || '') ? '💼' : '');
function silhouette(type) {
  const svg = forme('svg', { viewBox: type.vue || '0 0 32 30', 'aria-hidden': 'true', 'data-type': type.nom }, 'type');
  svg.append(forme('path', { d: type.dessin, 'fill-rule': 'evenodd' }));
  return svg;
}
/** « 🏃 judo » devient { signe: '🏃', titre: 'judo' }. « aussi » : d'autres icônes comptent pour ce type. Le reste demeure dans le titre. */
function lireSigne(titre) {
  let ecrit = '';
  const t = TYPES.find(x => (ecrit = [x.signe, ...(x.aussi || [])].map(s => s.replace('\uFE0F', '')).find(s => titre.startsWith(s)) || ''));
  if (!t) return { signe: '', titre };
  // Le téléphone peut y ajouter une couleur de peau, ou en faire une femme ou un homme.
  return { signe: t.signe, titre: titre.slice(ecrit.length).replace(/^(?:\uFE0F|\p{Emoji_Modifier}|\u200D[\u2640\u2642\u27A1])+/u, '').trim() };
}

/** Le titre à écrire dans Google Agenda. La garde reste nue : le programme la reconnaît et refuse. */
function etiqueter({ titre, prenoms, signe }) {
  const nu = (titre || '').trim();
  return !nu || /^enfants chez (papa|maman)$/i.test(nu) ? nu : [...(signe ? [signe, lireSigne(nu).signe === signe ? lireSigne(nu).titre : nu] : [nu]), ...(prenoms || []).map(p => '#' + p)].join(' ');
}

/** Une soirée revient le lendemain dans les données : on l'en retire, et son heure de fin passe à la veille. */
function soirees(jours) {
  const finies = new Map(); // jour -> événements qui s'y terminent, dans la nuit qui suit
  const triees = jours.map(j => ({ ...j, evenements: j.evenements.filter(e => {
    if (e.journee || dernierJour(enTexte(e.debut), enTexte(e.fin)) >= j.date) return true;
    const veille = veilleDe(j.date);
    finies.set(veille, (finies.get(veille) || new Set()).add(e.id));
    return false;
  }) }));
  return triees.map(j => !finies.has(j.date) ? j : { ...j, evenements: j.evenements.map(e => {
    if (!finies.get(j.date).has(e.id)) return e;
    const fin = heure(enTexte(e.fin)).replace(/\u00a0/g, ' ');
    return { ...e, horaire: /^Dès /.test(e.horaire) ? e.horaire.slice(4) + ' à ' + fin : 'Jusqu\'à ' + fin };
  }) });
}

/** Entre minuit et 5 h, le programme a déjà changé de jour : on remet devant celui qui n'est pas fini. */
function avecLaVeille(recu) {
  const veille = aujourdhui(), premier = recu.jours[0];
  if (premier.date <= veille) return recu;
  const copie = memoire.lire('copie');
  const avant = copie ? comprendre(copie.donnees) : { jours: [], gardes: [], deplacements: [] };
  const encore = premier.evenements.filter(e => enTexte(e.debut).slice(0, 10) <= veille)
    .map(e => ({ ...e, horaire: e.journee || enTexte(e.debut).slice(0, 10) < veille ? 'Journée' : 'Dès ' + heure(enTexte(e.debut)).replace(/\u00a0/g, ' ') }));
  const passes = (avant.jours.find(j => j.date === veille) || { evenements: [] }).evenements.filter(e => enTexte(e.fin) <= premier.date + ' 00:00');
  const evenements = [...encore, ...passes].sort((a, b) => b.journee - a.journee || a.debut - b.debut);
  return {
    ...recu,
    jours: [{ date: veille, evenements }, ...recu.jours],
    gardes: [...avant.gardes.filter(g => g.fin > veille && g.fin <= premier.date + ' 00:00'), ...recu.gardes],
    deplacements: [...avant.deplacements.filter(d => d.fin.slice(0, 10) === veille), ...recu.deplacements],
  };
}

/** Complète ce que le programme renvoie : personnes, couleurs et absences se lisent dans les titres. */
// Les vacances scolaires sont un état, comme la garde : un trait à côté des dates, pas un rendez-vous. Une journée entière, sans personne.
const VACANCES = /^[^\p{L}\p{N}]*(vacances( scolaires| (de |d['\u2019])(la )?(toussaint|no[ëe]l|hiver|f[ée]vrier|printemps|p[âa]ques|[ée]t[ée]))?|pont de l['\u2019]ascension)$/iu;
const enVacances = jour => (donnees.vacances || []).find(v => v.de <= jour && jour <= v.a);
const SOLEIL = 'M12 6.500a5.500 5.500 0 1 0 0 11 5.500 5.500 0 0 0 0-11ZM11 1h2v3.500h-2ZM11 19.500h2V23h-2ZM1 11h3.500v2H1ZM19.500 11H23v2h-3.500ZM3.500 4.900 4.900 3.500 7.400 6 6 7.400ZM16.600 18 18 16.600 20.500 19.100 19.100 20.500ZM19.100 3.500 20.500 4.900 18 7.400 16.600 6ZM6 16.600 7.400 18 4.900 20.500 3.500 19.100Z';
const NOUNOU = /^[^\p{L}\p{N}]*nounou(?![\p{L}\p{N}])/iu; // quelqu'un vient à la maison, comme pour le ménage
const estMenage = (signe, titre, prenoms) => signe === '🧹' || (!prenoms.length && /^m[ée]nage$/i.test(titre));
function comprendre(recu) {
  if (recu.couleurs) return recu; // déjà fait
  const connus = [...recu.prenoms], absents = new Map();
  const lire = e => {
    const lu = separer(e.titre, connus);
    lu.prenoms.forEach(p => { if (!connus.includes(p)) connus.push(p); });
    const { signe, titre: nu } = lireSigne(lu.titre), type = leType(signe);
    const titre = nu || (type ? type.nom : 'Sans titre'), prenoms = [...new Set([...e.prenoms, ...lu.prenoms])];
    e = { ...e, signe: signe || e.signe || '' };
    if (estMenage(e.signe, titre, prenoms)) return { ...e, signe: '🧹', maison: 'Ménage', titre: majuscule(titre), prenoms, saisi: { titre, prenoms } };
    return NOUNOU.test(titre) ? { ...e, maison: 'Nounou', titre: majuscule(titre), prenoms, saisi: { titre, prenoms } } : { ...e, titre, prenoms };
  };
  const deplacements = recu.deplacements.map(lire), vacances = new Map();
  const jours = soirees(recu.jours).map(j => ({ ...j, evenements: j.evenements.map(e => e.maison ? e : lire(e)).filter(e => {
    if (e.journee && !e.prenoms.length && VACANCES.test(e.titre)) {
      vacances.set(e.id, { ...e, de: enTexte(e.debut).slice(0, 10), a: enTexte(e.fin - 1).slice(0, 10) });
      return false;
    }
    const parti = !e.maison && e.prenoms.length && /^[^\p{L}\p{N}]*(déplacement|deplacement|absente?)(?![\p{L}\p{N}])(\s+pro(?![\p{L}\p{N}]))?[\s,:-]*(?:(?:à|a|au|aux|en)\s+)?/iu.exec(e.titre);
    if (!parti) return true;
    const mot = sansAccent(parti[1]);
    absents.set(e.id, { id: e.id, v: e.v, serie: e.serie, signe: e.signe, titre: e.titre, adresse: e.lieu, prenoms: e.prenoms, etat: mot === 'deplacement' ? 'en déplacement' + (parti[2] ? ' pro' : '') : mot,
      lieu: e.titre.slice(parti[0].length).trim() || e.lieu, journee: e.journee, debut: enTexte(e.debut), fin: enTexte(e.journee ? e.fin - 60000 : e.fin) });
    return false;
  }) }));
  deplacements.push(...absents.values());
  deplacements.sort((a, b) => a.debut < b.debut ? -1 : a.debut > b.debut ? 1 : 0);
  const limite = new Date(jours[0].date + 'T00:00Z');
  limite.setUTCMonth(limite.getUTCMonth() + MOIS_DES_PRENOMS);
  const fin = limite.toISOString().slice(0, 10);
  const vus = new Set([...deplacements.filter(d => d.debut < fin), ...jours.filter(j => j.date < fin).flatMap(j => j.evenements)].flatMap(e => e.prenoms));
  const autres = connus.slice(recu.prenoms.length).sort((a, b) => a.localeCompare(b, 'fr'));
  const couleurs = Object.fromEntries([...recu.prenoms, ...autres].map((p, i) => [p, TEINTES[i % TEINTES.length]]));
  return { vacances: [...vacances.values()], repetition: recu.repetition, presence: recu.presence, gardes: recu.gardes, deplacements, jours, couleurs, prenoms: [...vus].sort((a, b) => a.localeCompare(b, 'fr')) };
}
//</repris>

// ───────────── Couleurs ─────────────

const c = (clair, sombre) => Color.dynamic(new Color(clair), new Color(sombre));
const COULEURS = {
  carte: ['#ffffff', '#18232b'], encre: ['#15212b', '#e8eef2'], doux: ['#5b6975', '#9aa9b5'], sans: ['#dbe2e7', '#2a3842'], sur: ['#1b2733', '#14202b'],
  papa: ['#a9cdf4', '#9cc3ee'], maman: ['#f6b6cf', '#f0aac6'], route: ['#f2d27a', '#e8c973'], visite: ['#bfe5d0', '#a3d3b8'], conge: ['#e8772e', '#f59a5b'], 'conge-t': ['#a8480c', '#f7ab75'],
  g1: ['#5a63b0', '#aab4f0'], g2: ['#2a7459', '#7fd0ae'], g3: ['#8e24aa', '#d59be6'], g4: ['#b8473d', '#f2a29b'], g5: ['#8a6400', '#f0cd5a'], g6: ['#c0400f', '#f7a07c'],
  g7: ['#0b6f9e', '#7cc8ee'], g8: ['#5f6368', '#b5bbc1'], g9: ['#2b5ea7', '#7fb0f0'], g10: ['#0b7a3e', '#7fd29c'], g11: ['#c1121f', '#f28b8b'],
};
const teinte = nom => c(...COULEURS[nom]);
/** Sur le jaune et le vert, qui restent clairs la nuit, il faut les couleurs du jour. */
const teinteDeJour = nom => new Color(COULEURS[nom][0]);
const RIEN = new Color('#000000', 0);

// ───────────── Dessins ─────────────
// Un dessin par personne, à sa couleur, avec ses trois lettres en creux : l'image n'a qu'une teinte, que l'iPhone change la nuit.

/** Contours des lettres (police Inter, grasse, licence SIL OFL 1.1), en quatre centièmes de la taille. */
const LETTRES = {
  "A":[299,"M10 0L75 0L97 -68L200 -68L223 0L289 0L187 -291L109 -291ZM112 -114L120 -140C129 -170 138 -204 147 -244C158 -205 167 -170 176 -140L185 -114Z"],
  "B":[265,"M26 0L149 0C215 0 249 -34 249 -80C249 -123 218 -149 186 -151L186 -154C215 -160 238 -182 238 -216C238 -260 206 -291 142 -291L26 -291ZM86 -49L86 -128L139 -128C169 -128 188 -110 188 -86C188 -64 172 -49 138 -49ZM86 -169L86 -242L134 -242C162 -242 178 -228 178 -207C178 -183 159 -169 133 -169Z"],
  "C":[296,"M154 4C227 4 272 -46 279 -100L219 -100C213 -68 188 -49 154 -49C110 -49 79 -82 79 -145C79 -207 109 -242 155 -242C188 -242 213 -223 218 -192L279 -192C270 -257 220 -295 154 -295C77 -295 18 -240 18 -145C18 -51 76 4 154 4Z"],
  "D":[289,"M129 0C217 0 271 -55 271 -146C271 -236 217 -291 130 -291L26 -291L26 0ZM86 -51L86 -240L126 -240C182 -240 211 -211 211 -146C211 -80 182 -51 126 -51Z"],
  "E":[243,"M26 0L221 0L221 -49L86 -49L86 -123L211 -123L211 -171L86 -171L86 -242L221 -242L221 -291L26 -291Z"],
  "F":[235,"M26 0L86 0L86 -112L205 -112L205 -160L86 -160L86 -242L218 -242L218 -291L26 -291Z"],
  "G":[300,"M155 4C228 4 281 -42 281 -119L281 -155L160 -155L160 -110L223 -110C222 -72 197 -49 156 -49C109 -49 79 -84 79 -146C79 -207 110 -242 155 -242C187 -242 209 -225 217 -197L278 -197C270 -255 219 -295 154 -295C77 -295 18 -239 18 -145C18 -53 74 4 155 4Z"],
  "H":[299,"M26 0L86 0L86 -124L213 -124L213 0L272 0L272 -291L213 -291L213 -173L86 -173L86 -291L26 -291Z"],
  "I":[112,"M86 -291L26 -291L26 0L86 0Z"],
  "J":[234,"M111 4C171 4 207 -29 207 -88L207 -291L148 -291L148 -87C148 -59 134 -44 111 -44C88 -44 73 -59 73 -87L73 -104L13 -104L13 -88C13 -29 50 4 111 4Z"],
  "K":[288,"M26 0L86 0L86 -83L125 -126L207 0L278 0L166 -165L275 -291L202 -291L130 -207C111 -184 98 -166 85 -145L86 -212L86 -291L26 -291Z"],
  "L":[226,"M26 0L212 0L212 -49L86 -49L86 -291L26 -291Z"],
  "M":[373,"M26 0L86 0L86 -137C86 -159 84 -202 83 -237C94 -198 105 -157 112 -137L161 0L212 0L260 -137C267 -158 279 -200 289 -240C288 -203 287 -159 287 -137L287 0L346 0L346 -291L255 -291L208 -157C202 -139 193 -100 187 -69C180 -100 171 -139 165 -157L118 -291L26 -291Z"],
  "N":[305,"M26 0L87 0L87 -134C87 -151 86 -182 83 -217C101 -181 112 -160 128 -134L212 0L279 0L279 -291L218 -291L218 -151C218 -132 219 -101 221 -72C209 -103 196 -125 185 -144L93 -291L26 -291Z"],
  "O":[308,"M154 4C231 4 290 -51 290 -145C290 -240 231 -295 154 -295C77 -295 18 -240 18 -145C18 -51 77 4 154 4ZM154 -49C109 -49 79 -83 79 -145C79 -208 109 -242 154 -242C199 -242 229 -208 229 -145C229 -83 199 -49 154 -49Z"],
  "P":[259,"M26 0L86 0L86 -95L138 -95C205 -95 244 -135 244 -193C244 -250 206 -291 140 -291L26 -291ZM86 -143L86 -242L129 -242C165 -242 182 -222 182 -193C182 -163 165 -143 129 -143Z"],
  "Q":[311,"M154 4C173 4 191 1 207 -6L231 24L286 24L244 -29C272 -54 290 -94 290 -145C290 -240 231 -295 154 -295C77 -295 18 -240 18 -145C18 -51 77 4 154 4ZM136 -100L173 -51C167 -50 161 -49 154 -49C109 -49 79 -83 79 -145C79 -208 109 -242 154 -242C199 -242 229 -208 229 -145C229 -113 221 -89 208 -73L187 -100Z"],
  "R":[263,"M26 0L86 0L86 -104L133 -104L188 0L254 0L192 -113C226 -128 244 -156 244 -196C244 -254 206 -291 140 -291L26 -291ZM86 -152L86 -242L129 -242C165 -242 182 -226 182 -196C182 -167 165 -152 129 -152Z"],
  "S":[262,"M133 4C204 4 245 -30 245 -83C245 -132 207 -157 158 -168L132 -174C107 -180 86 -189 86 -211C86 -231 103 -245 133 -245C163 -245 182 -231 184 -208L241 -208C240 -259 198 -295 134 -295C71 -295 24 -260 24 -207C24 -165 54 -140 103 -128L135 -120C167 -112 185 -103 185 -83C185 -61 164 -46 132 -46C100 -46 77 -61 75 -90L17 -90C18 -28 63 4 133 4Z"],
  "T":[267,"M15 -242L104 -242L104 0L163 0L163 -242L252 -242L252 -291L15 -291Z"],
  "U":[293,"M146 4C218 4 267 -38 267 -102L267 -291L207 -291L207 -107C207 -73 183 -49 146 -49C110 -49 86 -73 86 -107L86 -291L26 -291L26 -102C26 -38 74 4 146 4Z"],
  "V":[299,"M112 0L189 0L289 -291L223 -291L178 -151C170 -121 161 -88 151 -48C141 -87 131 -121 122 -151L76 -291L10 -291Z"],
  "W":[415,"M88 0L156 0L194 -149C200 -171 204 -194 207 -218C211 -193 215 -170 221 -149L259 0L327 0L405 -291L340 -291L306 -148C301 -121 296 -90 291 -60C286 -90 280 -121 274 -148L238 -291L177 -291L141 -148C134 -121 129 -89 124 -60C119 -89 114 -121 108 -148L75 -291L10 -291Z"],
  "X":[295,"M10 0L79 0L121 -61C135 -81 140 -93 148 -107C155 -92 161 -81 174 -61L215 0L285 0L182 -151L277 -291L209 -291L177 -242C163 -221 156 -206 148 -190C141 -206 134 -221 120 -242L88 -291L19 -291L114 -149Z"],
  "Y":[292,"M117 0L177 0L177 -109L283 -291L213 -291L166 -200C159 -187 153 -175 147 -160C142 -175 136 -187 129 -200L79 -291L10 -291L117 -109Z"],
  "Z":[266,"M22 0L244 0L244 -49L152 -49C132 -49 113 -49 93 -48C105 -63 117 -77 127 -91L243 -255L243 -291L22 -291L22 -242L117 -242C136 -242 154 -242 173 -242C161 -229 150 -216 140 -202L22 -36Z"],
  "À":[299,"M10 0L75 0L97 -68L200 -68L223 0L289 0L187 -291L109 -291ZM112 -114L120 -140C129 -170 138 -204 147 -244C158 -205 167 -170 176 -140L185 -114ZM129 -319L170 -319L143 -379L88 -379Z"],
  "Â":[299,"M10 0L75 0L97 -68L200 -68L223 0L289 0L187 -291L109 -291ZM121 -320L149 -354L177 -320L228 -320L228 -322L171 -379L126 -379L70 -322L70 -320ZM112 -114L120 -140C129 -170 138 -204 147 -244C158 -205 167 -170 176 -140L185 -114Z"],
  "Ç":[296,"M128 82L155 82C188 82 202 72 202 48C202 28 188 16 163 18L164 4C231 -1 272 -48 279 -100L219 -100C213 -68 188 -49 154 -49C110 -49 79 -82 79 -145C79 -207 109 -242 155 -242C188 -242 213 -223 218 -192L279 -192C270 -257 220 -295 154 -295C77 -295 18 -240 18 -145C18 -56 69 -3 140 3L134 35L152 35C165 35 170 38 170 47C170 55 165 59 152 59L128 59Z"],
  "È":[243,"M26 0L221 0L221 -49L86 -49L86 -123L211 -123L211 -171L86 -171L86 -242L221 -242L221 -291L26 -291ZM104 -319L145 -319L118 -379L64 -379Z"],
  "É":[243,"M26 0L221 0L221 -49L86 -49L86 -123L211 -123L211 -171L86 -171L86 -242L221 -242L221 -291L26 -291ZM103 -319L144 -319L184 -379L130 -379Z"],
  "Ê":[243,"M26 0L221 0L221 -49L86 -49L86 -123L211 -123L211 -171L86 -171L86 -242L221 -242L221 -291L26 -291ZM96 -320L124 -354L152 -320L203 -320L203 -322L146 -379L102 -379L45 -322L45 -320Z"],
  "Ë":[243,"M26 0L221 0L221 -49L86 -49L86 -123L211 -123L211 -171L86 -171L86 -242L221 -242L221 -291L26 -291ZM81 -321C97 -321 110 -334 110 -350C110 -365 97 -378 81 -378C65 -378 52 -365 52 -350C52 -334 65 -321 81 -321ZM168 -321C184 -321 197 -334 197 -350C197 -365 184 -378 168 -378C151 -378 138 -365 138 -350C138 -334 151 -321 168 -321Z"],
  "Î":[112,"M86 -291L26 -291L26 0L86 0ZM29 -320L56 -354L84 -320L135 -320L135 -322L79 -379L34 -379L-22 -322L-22 -320Z"],
  "Ï":[112,"M86 -291L26 -291L26 0L86 0ZM100 -321C116 -321 129 -334 129 -350C129 -365 116 -378 100 -378C84 -378 71 -365 71 -350C71 -334 84 -321 100 -321ZM13 -321C29 -321 42 -334 42 -350C42 -365 29 -378 13 -378C-3 -378 -16 -365 -16 -350C-16 -334 -3 -321 13 -321Z"],
  "Ô":[308,"M154 4C231 4 290 -51 290 -145C290 -240 231 -295 154 -295C77 -295 18 -240 18 -145C18 -51 77 4 154 4ZM154 -49C109 -49 79 -83 79 -145C79 -208 109 -242 154 -242C199 -242 229 -208 229 -145C229 -83 199 -49 154 -49ZM126 -320L154 -354L182 -320L233 -320L233 -322L177 -379L132 -379L75 -322L75 -320Z"],
  "Ö":[308,"M154 4C231 4 290 -51 290 -145C290 -240 231 -295 154 -295C77 -295 18 -240 18 -145C18 -51 77 4 154 4ZM154 -49C109 -49 79 -83 79 -145C79 -208 109 -242 154 -242C199 -242 229 -208 229 -145C229 -83 199 -49 154 -49ZM111 -321C127 -321 140 -334 140 -350C140 -365 127 -378 111 -378C95 -378 82 -365 82 -350C82 -334 95 -321 111 -321ZM197 -321C213 -321 227 -334 227 -350C227 -365 213 -378 197 -378C181 -378 168 -365 168 -350C168 -334 181 -321 197 -321Z"],
  "Ù":[293,"M146 4C218 4 267 -38 267 -102L267 -291L207 -291L207 -107C207 -73 183 -49 146 -49C110 -49 86 -73 86 -107L86 -291L26 -291L26 -102C26 -38 74 4 146 4ZM126 -319L167 -319L140 -379L86 -379Z"],
  "Û":[293,"M146 4C218 4 267 -38 267 -102L267 -291L207 -291L207 -107C207 -73 183 -49 146 -49C110 -49 86 -73 86 -107L86 -291L26 -291L26 -102C26 -38 74 4 146 4ZM119 -320L146 -354L174 -320L225 -320L225 -322L169 -379L124 -379L68 -322L68 -320Z"],
  "Ü":[293,"M146 4C218 4 267 -38 267 -102L267 -291L207 -291L207 -107C207 -73 183 -49 146 -49C110 -49 86 -73 86 -107L86 -291L26 -291L26 -102C26 -38 74 4 146 4ZM103 -321C119 -321 132 -334 132 -350C132 -365 119 -378 103 -378C87 -378 74 -365 74 -350C74 -334 87 -321 103 -321ZM190 -321C206 -321 219 -334 219 -350C219 -365 206 -378 190 -378C174 -378 161 -365 161 -350C161 -334 174 -321 190 -321Z"],
  "?":[224,"M76 -89L129 -89L129 -94C129 -122 139 -133 161 -146C188 -162 205 -183 205 -216C205 -266 165 -295 109 -295C58 -295 16 -268 15 -212L72 -212C73 -235 90 -248 109 -248C129 -248 145 -235 145 -214C145 -196 131 -183 114 -172C90 -157 76 -144 76 -94ZM103 4C123 4 137 -10 137 -29C137 -49 123 -62 103 -62C82 -62 68 -49 68 -29C68 -10 82 4 103 4Z"],
};

/** Un tracé SVG en contours : [['M', x, y], ['L', x, y], ['C', x1, y1, x2, y2, x, y]], tout en absolu. */
function contours(d) {
  const sortie = [];
  let x = 0, y = 0, debut = [0, 0];
  const ajouter = (...p) => { sortie[sortie.length - 1].push(p); [x, y] = p.slice(-2); };
  for (const [, lettre, suite] of d.matchAll(/([a-z])([^a-z]*)/gi)) {
    const type = lettre.toUpperCase(), relatif = lettre !== type;
    // Les deux drapeaux d'un arc s'écrivent parfois collés au nombre qui suit.
    const n = type === 'A' ? [...suite.matchAll(/(-?[\d.]+)[\s,]*(-?[\d.]+)[\s,]*(-?[\d.]+)[\s,]*([01])[\s,]*([01])[\s,]*(-?[\d.]+)[\s,]*(-?[\d.]+)/g)].flatMap(m => m.slice(1).map(Number)) : (suite.match(/-?(?:\d+\.?\d*|\.\d+)/g) || []).map(Number);
    if (type === 'Z') { [x, y] = debut; continue; }
    const pas = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, A: 7 }[type];
    for (let i = 0; i < n.length; i += pas) {
      const v = n.slice(i, i + pas), ox = relatif ? x : 0, oy = relatif ? y : 0;
      if (type === 'M' && i === 0) { x = v[0] + ox; y = v[1] + oy; debut = [x, y]; sortie.push([['M', x, y]]); }
      else if (type === 'M' || type === 'L') ajouter('L', v[0] + ox, v[1] + oy);
      else if (type === 'H') ajouter('L', v[0] + ox, y);
      else if (type === 'V') ajouter('L', x, v[0] + oy);
      else if (type === 'C') ajouter('C', v[0] + ox, v[1] + oy, v[2] + ox, v[3] + oy, v[4] + ox, v[5] + oy);
      else if (type === 'S') { const a = sortie[sortie.length - 1].slice(-1)[0], [mx, my] = a[0] === 'C' ? [2 * x - a[3], 2 * y - a[4]] : [x, y]; ajouter('C', mx, my, v[0] + ox, v[1] + oy, v[2] + ox, v[3] + oy); }
      else arc(x, y, v[0], v[1], v[3], v[4], v[5] + ox, v[6] + oy).forEach(p => ajouter(...p));
    }
  }
  return sortie;
}
/** Un arc de cercle ou d'ellipse droite, en courbes d'un quart de tour au plus. */
function arc(x1, y1, rx, ry, grand, sens, x2, y2) {
  const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2, l = dx * dx / rx / rx + dy * dy / ry / ry;
  if (l > 1) { rx *= Math.sqrt(l); ry *= Math.sqrt(l); }
  const k = Math.sqrt(Math.max(0, (rx * rx * ry * ry - rx * rx * dy * dy - ry * ry * dx * dx) / (rx * rx * dy * dy + ry * ry * dx * dx))) * (grand === sens ? -1 : 1);
  const u = k * rx * dy / ry, w = -k * ry * dx / rx, cx = u + (x1 + x2) / 2, cy = w + (y1 + y2) / 2;
  const a = Math.atan2((dy - w) / ry, (dx - u) / rx);
  let ecart = Math.atan2((-dy - w) / ry, (-dx - u) / rx) - a;
  if (sens && ecart < 0) ecart += 2 * Math.PI;
  if (!sens && ecart > 0) ecart -= 2 * Math.PI;
  const n = Math.max(1, Math.ceil(Math.abs(ecart) / (Math.PI / 2) - 1e-6)), s = ecart / n, t = 4 / 3 * Math.tan(s / 4);
  return Array.from({ length: n }, (_, i) => {
    const p = a + i * s, q = p + s;
    return ['C', cx + rx * (Math.cos(p) - t * Math.sin(p)), cy + ry * (Math.sin(p) + t * Math.cos(p)), cx + rx * (Math.cos(q) + t * Math.sin(q)), cy + ry * (Math.sin(q) - t * Math.cos(q)), cx + rx * Math.cos(q), cy + ry * Math.sin(q)];
  });
}
const sommets = contour => contour.map(p => p.slice(-2));
const aire = contour => sommets(contour).reduce((s, [x, y], i, t) => { const [u, v] = t[(i + 1) % t.length]; return s + x * v - u * y; }, 0);
const cadre = contour => { const s = sommets(contour), xs = s.map(p => p[0]), ys = s.map(p => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
function retourner(contour) {
  const s = [['M', ...contour[contour.length - 1].slice(-2)]];
  for (let i = contour.length - 1; i > 0; i--) {
    const p = contour[i], vers = contour[i - 1].slice(-2);
    s.push(p[0] === 'L' ? ['L', ...vers] : ['C', p[3], p[4], p[1], p[2], ...vers]);
  }
  return s;
}
/** Un contour qui tourne à l'envers de celui qui l'entoure y fait un trou. Ici : les pleins dans un sens, les creux dans l'autre. */
function orienter(liste) {
  const dans = (a, b) => a !== b && a[0] >= b[0] && a[1] >= b[1] && a[2] <= b[2] && a[3] <= b[3];
  const cadres = liste.map(cadre);
  return liste.map((contour, i) => {
    const creux = cadres.filter(b => dans(cadres[i], b)).length % 2 === 1;
    return aire(contour) > 0 === creux ? retourner(contour) : contour;
  });
}
const poser = (liste, x, y, k) => liste.map(contour => contour.map(([t, ...v]) => [t, ...v.map((n, i) => n * k + (i % 2 ? y : x))]));
const ROND = contours('M0 15a15 15 0 1 1 30 0a15 15 0 1 1-30 0Z');

/** Les trois lettres, centrées en (x, y). Une lettre inconnue perd son accent ; à défaut, un « ? ». */
function lettres(mot, x, y, taille) {
  const k = taille / 400, serre = -6;
  const signes = [...mot].map(s => LETTRES[s] || LETTRES[s.normalize('NFD')[0]] || LETTRES['?']);
  let place = x - (signes.reduce((s, [large]) => s + large + serre, -serre) * k) / 2;
  return signes.flatMap(([large, trace]) => { const ici = poser(orienter(contours(trace)), place, y + 145.5 * k, k); place += (large + serre) * k; return ici; });
}
/** Le dessin d'un type, ou un rond, large de « cote » ; « mot » y est en creux. */
function dessin(type, mot, cote) {
  const vue = type && type.vue ? 24 : 32, k = cote / vue, haut = type && type.vue ? cote : cote * 30 / 32;
  const forme = type ? poser(orienter(contours(type.dessin)), 0, 0, k) : poser(ROND, k, 0, k);
  const creux = mot ? lettres(mot, (16 + ((type && type.x) || 0)) * k, (type ? type.y : 15) * k, (type ? 10.2 : 10.8) * k).map(retourner) : [];
  const trace = new Path();
  for (const contour of [...forme, ...creux]) {
    contour.forEach(([t, ...v]) => {
      if (t === 'M') trace.move(new Point(v[0], v[1]));
      else if (t === 'L') trace.addLine(new Point(v[0], v[1]));
      else trace.addCurve(new Point(v[4], v[5]), new Point(v[0], v[1]), new Point(v[2], v[3]));
    });
    trace.closeSubpath();
  }
  const toile = new DrawContext();
  toile.size = new Size(cote, haut);
  toile.opaque = false;
  toile.respectScreenScale = true;
  toile.setFillColor(Color.black());
  toile.addPath(trace);
  toile.fillPath();
  return toile.getImage();
}
const sigle = p => p === INCONNU ? '?' : p.slice(0, 3).toUpperCase();
const couleurDe = p => 'g' + ((donnees.couleurs || {})[p] || 8);
function marques(pile, x, cote, max, fond) {
  const type = leType(x.signe);
  const poserImage = (image, teinte) => { const w = pile.addImage(image); w.imageSize = image.size.width > cote * 1.5 ? new Size(cote, cote * image.size.height / image.size.width) : image.size; w.tintColor = teinte; };
  if (x.visite) return poserImage(dessin(type || leType('🧸'), '', type && type.seul ? cote - 4 : cote - 6), x.menage ? teinte('encre') : teinteDeJour('sur'));
  (x.prenoms.length ? x.prenoms : [INCONNU]).slice(0, max).forEach((p, i) => {
    if (i) pile.addSpacer(3);
    poserImage(dessin(type, sigle(p), cote), fond ? teinteDeJour(couleurDe(p)) : teinte(couleurDe(p)));
  });
}

// ───────────── Ce qu'il faut montrer ─────────────

const maisonLe = t => { const g = donnees.gardes.find(x => x.debut <= t && x.fin > t); return g ? (g.chezPapa ? 'papa' : 'maman') : 'sans'; };


/** Tout ce qui vient, dans l'ordre. Ce qui dure plusieurs jours n'est dit qu'une fois, le premier jour, ou aujourd'hui. */
function aVenir(pour) {
  const auj = aujourdhui(), vus = new Map();
  const ajouter = (e, texte, extra) => {
    const debut = typeof e.debut === 'string' ? e.debut : enTexte(e.debut), fin = typeof e.fin === 'string' ? e.fin : enTexte(e.fin - (e.journee ? 60000 : 0));
    const a = e.journee ? fin.slice(0, 10) : dernierJour(debut, fin), nom = e.id + '|' + debut;
    if (vus.has(nom) || a < auj || (!e.journee && fin <= maintenant())) return;
    if (pour && !extra.visite && !e.prenoms.includes(pour)) return;
    const jour = debut.slice(0, 10) < auj ? auj : debut.slice(0, 10);
    vus.set(nom, { jour, a, debut, fin, journee: e.journee, texte, prenoms: e.prenoms, signe: signeVu(e), long: a > debut.slice(0, 10), ...extra,
      // Ce qui a commencé avant, ou n'a pas d'heure, vient après les rendez-vous du jour.
      rang: jour + (debut.slice(0, 10) < auj || e.journee ? ' 99' : debut.slice(10)) });
  };
  donnees.deplacements.forEach(d => ajouter(d, d.lieu || majuscule(d.etat || 'en déplacement'), {}));
  donnees.jours.forEach(j => j.evenements.forEach(e => {
    const signe = signeVu(e);
    ajouter(e, e.maison && !e.saisi ? e.maison : e.titre, { visite: Boolean(e.maison), menage: signe === '🧹' });
  }));
  return [...vus.values()].sort((x, y) => x.rang < y.rang ? -1 : x.rang > y.rang ? 1 : 0);
}
const quand = x => x.debut.slice(0, 10) < aujourdhui() ? '\u2192\u00a0' + enCourt(x.a) : x.journee ? enCourt(x.jour) : (x.jour === aujourdhui() ? '' : enCourt(x.jour) + ', ') + heure(x.debut);

// ───────────── Le widget ─────────────

const plein = (pile, large, haut) => { pile.size = new Size(large, haut); return pile; };
function ecrire(pile, texte, taille, police, couleur, lignes = 1) {
  const t = pile.addText(texte);
  t.font = Font[police + 'SystemFont'](taille);
  t.textColor = couleur;
  t.lineLimit = lignes;
  t.minimumScaleFactor = lignes > 1 ? 0.85 : 0.75;
  return t;
}
/** La lettre et le numéro ; aujourd'hui, le numéro est dans une pastille. */
function date(pile, jour, large, haut) {
  const ligne = plein(pile.addStack(), large, haut), maison = maisonLe(jour + ' 12:00'), encre = maison === 'sans' ? teinte('encre') : teinte('sur');
  ligne.centerAlignContent(); // une pile à taille fixe centre ce qu'elle contient
  const l = plein(ligne.addStack(), 13, 0);
  ecrire(l, 'DLMMJVS'[semaine(jour)], 12, 'semibold', encre).centerAlignText();
  ligne.addSpacer(1);
  const n = plein(ligne.addStack(), 26, 26);
  n.centerAlignContent();
  const auj = jour === aujourdhui();
  if (auj) { n.backgroundColor = encre; n.cornerRadius = 13; }
  ecrire(n, String(Number(jour.slice(8, 10))), auj ? 15 : 17, 'bold', auj ? teinte(maison) : encre).centerAlignText();
}
/** Une couleur ou, s'il y en a plusieurs de haut en bas, un dégradé aux bords nets. « parts » : [nom, hauteur]. */
function peindre(pile, parts) {
  const total = parts.reduce((s, p) => s + p[1], 0);
  if (new Set(parts.map(p => p[0])).size === 1) { pile.backgroundColor = parts[0][0] ? teinte(parts[0][0]) : RIEN; return; }
  const d = new LinearGradient(), couleurs = [], places = [];
  let y = 0;
  parts.forEach(([nom, h]) => { const t = nom ? teinte(nom) : RIEN; couleurs.push(t, t); places.push(y / total, (y + h) / total); y += h; });
  d.colors = couleurs; d.locations = places;
  d.startPoint = new Point(0, 0); d.endPoint = new Point(0, 1);
  pile.backgroundGradient = d;
}
const vacancesLe = jour => (donnees.vacances || []).find(v => v.de <= jour && jour <= v.a);

/** Le ruban des dates, le trait des vacances, puis une ligne par événement. */
function liste(widget, lignes, haut) {
  const RUBAN = 46, PIED = 9, corps = widget.addStack();
  const jours = lignes.reduce((s, x) => { if (!s.length || s[s.length - 1].jour !== x.jour) s.push({ jour: x.jour, n: 0 }); s[s.length - 1].n++; return s; }, []);
  const ruban = plein(corps.addStack(), RUBAN, haut * lignes.length);
  ruban.layoutVertically();
  ruban.cornerRadius = 10;
  // Le jour où les enfants changent de maison, le bas du ruban prend la couleur de la suivante.
  peindre(ruban, jours.flatMap(({ jour, n }) => {
    const ici = maisonLe(jour + ' 12:00'), apres = maisonLe(lendemain(jour) + ' 04:00');
    return ici === apres || apres === 'sans' ? [[ici, n * haut]] : [[ici, n * haut - PIED], [apres, PIED]];
  }));
  jours.forEach(({ jour, n }) => { date(ruban, jour, RUBAN, haut); if (n > 1) ruban.addSpacer((n - 1) * haut); });
  corps.addSpacer(3);
  const trait = plein(corps.addStack(), 4, haut * lignes.length);
  peindre(trait, jours.map(({ jour, n }) => [vacancesLe(jour) ? 'conge' : '', n * haut]));
  trait.addSpacer();
  corps.addSpacer(4);
  const suite = corps.addStack();
  suite.layoutVertically();
  lignes.forEach(x => {
    const cadre = plein(suite.addStack(), 0, haut);
    cadre.centerAlignContent();
    const ligne = cadre.addStack(), fond = x.long ? 'route' : x.visite && !x.menage ? 'visite' : '';
    ligne.size = new Size(0, haut - 4);
    ligne.centerAlignContent();
    ligne.setPadding(0, 4, 0, 4);
    if (fond) { ligne.backgroundColor = teinte(fond); ligne.cornerRadius = 10; }
    marques(ligne, x, Math.min(38, haut - 8), 3, fond);
    if (!x.menage) {
      ligne.addSpacer(8);
      const encre = fond ? teinteDeJour('sur') : teinte('encre');
      if (x.long) {
        const deux = ligne.addStack();
        deux.layoutVertically();
        ecrire(deux, x.texte, 15, 'semibold', encre);
        ecrire(deux, '\u2192\u00a0' + enCourt(x.a), 12, 'regular', encre);
      } else ecrire(ligne, x.texte, 15, 'regular', encre, 2);
    }
    ligne.addSpacer();
  });
}
function petit(widget, x) {
  const haut = widget.addStack();
  haut.centerAlignContent();
  const tuile = plein(haut.addStack(), 46, 36);
  tuile.cornerRadius = 10;
  tuile.backgroundColor = teinte(maisonLe(x.jour + ' 12:00'));
  date(tuile, x.jour, 46, 36);
  haut.addSpacer(3);
  const trait = plein(haut.addStack(), 4, 36);
  trait.backgroundColor = vacancesLe(x.jour) ? teinte('conge') : RIEN;
  trait.addSpacer();
  haut.addSpacer(5);
  marques(haut, x, x.prenoms.length > 1 ? 32 : 38, 2, '');
  haut.addSpacer();
  widget.addSpacer(8);
  if (x.menage) return widget.addSpacer();
  const texte = widget.addStack();
  texte.layoutVertically();
  if (x.long) { texte.backgroundColor = teinte('route'); texte.cornerRadius = 10; texte.setPadding(5, 8, 5, 8); }
  const encre = x.long ? teinteDeJour('sur') : teinte('encre');
  ecrire(texte, x.texte, 15, 'semibold', encre, x.long ? 2 : 3);
  if (x.long) ecrire(texte, '\u2192\u00a0' + enCourt(x.a), 12, 'regular', encre);
  widget.addSpacer();
}
/** La hauteur d'un widget dépend de l'iPhone. Un peu court vaut mieux que coupé. */
function hauteur(famille) {
  const e = Device.screenSize(), h = Math.max(e.width, e.height);
  if (Device.isPad()) return famille === 'medium' ? 141 : 305;
  const [, m, g] = [[950, 170, 382], [896, 169, 360], [840, 158, 354], [800, 155, 345], [730, 157, 351], [660, 148, 324], [0, 141, 311]].find(x => h >= x[0]);
  return famille === 'medium' ? m : g;
}
function message(widget, texte) {
  widget.addSpacer();
  ecrire(widget, texte, 14, 'semibold', teinte('encre'), 4);
  widget.addSpacer();
}
/** Sur l'écran verrouillé, une seule chose, avec son heure. L'iPhone choisit la couleur. */
function verrouille(widget, famille, x) {
  if (!x) { ecrire(widget, 'Rien de prévu', 13, 'semibold', Color.white(), 2); return; }
  const qui = x.visite ? '' : (x.prenoms.length ? x.prenoms : [INCONNU]).map(sigle).join(', ');
  if (famille === 'accessoryInline') widget.addText([quand(x), x.texte].join(' '));
  else if (famille === 'accessoryCircular') {
    widget.addAccessoryWidgetBackground = true;
    const t = ecrire(widget, x.visite ? x.texte.slice(0, 6) : sigle(x.prenoms[0] || INCONNU), 14, 'bold', Color.white()); t.centerAlignText();
    const h = ecrire(widget, x.journee || x.long ? enCourt(x.jour) : heure(x.debut), 12, 'regular', Color.white()); h.centerAlignText();
  } else {
    ecrire(widget, [quand(x), qui].filter(Boolean).join(' · '), 14, 'semibold', Color.white());
    ecrire(widget, x.texte, 14, 'regular', Color.white(), 2);
  }
}

function dessiner(famille, parametre, etat) {
  const widget = new ListWidget(), verrou = /^accessory/.test(famille || '');
  widget.refreshAfterDate = new Date(Date.now() + 30 * 60000);
  if (!verrou) { widget.backgroundColor = teinte('carte'); widget.setPadding(12, 12, 12, 12); }
  if (!donnees) {
    if (verrou) ecrire(widget, 'FamilyBrd', 13, 'semibold', Color.white());
    else message(widget, etat.texte);
    return widget;
  }
  widget.url = APPLI + '#cle=' + etat.cle;
  const demande = sansAccent(parametre || '').trim(), pour = demande && !/^tous?$/.test(demande) ? donnees.prenoms.find(p => sansAccent(p) === demande) || majuscule(parametre.trim()) : null;
  const tout = aVenir(pour);
  if (verrou) { verrouille(widget, famille, tout.find(x => !x.long && !x.journee) || tout[0]); return widget; }
  if (!tout.length) { message(widget, 'Rien de prévu'); return widget; }
  if (famille === 'small') { petit(widget, tout[0]); return widget; }
  let reste = hauteur(famille === 'medium' ? 'medium' : 'large') - 24;
  const conge = famille !== 'medium' && vacancesLe(aujourdhui()), titre = etat.vieux ? [etat.vieux, 'doux'] : conge ? [conge.titre, 'conge-t'] : null;
  if (titre) { const t = plein(widget.addStack(), 0, 22); ecrire(t, titre[0], etat.vieux ? 12 : 15, 'semibold', teinte(titre[1])); t.addSpacer(); reste -= 22; }
  const n = Math.max(2, Math.floor(reste / 42)), lignes = tout.slice(0, n);
  liste(widget, lignes, Math.floor(reste / n));
  widget.addSpacer();
  return widget;
}

// ───────────── Lire l'agenda ─────────────

/** L'agenda à jour ou, sans réseau, la dernière copie. */
async function lire(cle) {
  const copie = memoire.lire();
  try {
    const demande = new Request(SOURCE + '?format=json&cle=' + encodeURIComponent(cle));
    demande.timeoutInterval = 25;
    const recu = await demande.loadJSON();
    if (recu.erreur === 'lien') { memoire.oublier(); return { texte: 'Le lien de la famille a changé. Ouvre FamilyBrd dans Scriptable pour coller le nouveau.', refuse: true }; }
    if (!recu.jours) throw new Error('Réponse inattendue');
    const lu = comprendre(avecLaVeille(recu)), fin = lu.jours[Math.min(JOURS_GARDES, lu.jours.length) - 1].date;
    donnees = { ...lu, jours: lu.jours.filter(j => j.date <= fin), gardes: lu.gardes.filter(g => g.debut <= fin), deplacements: lu.deplacements.filter(d => d.debut <= fin + ' 24:00') };
    memoire.garder({ le: maintenant(), donnees });
    return { cle };
  } catch {
    if (!copie) return { texte: 'Pas de connexion. FamilyBrd réessaiera tout seul.' };
    donnees = copie.donnees;
    // Quelques heures sans réseau ne se remarquent pas ; au-delà d'une journée, il faut le dire.
    const vieux = Date.parse(maintenant().replace(' ', 'T') + 'Z') - Date.parse(copie.le.replace(' ', 'T') + 'Z') > 864e5;
    return { cle, vieux: vieux ? 'Pas à jour depuis ' + enCourt(copie.le) : '' };
  }
}

/** Le lien se colle une seule fois. Il reste dans le trousseau de l'iPhone. */
async function demanderLien(raison) {
  for (;;) {
    const a = new Alert();
    a.title = 'FamilyBrd';
    a.message = raison || 'Copie le lien de la famille dans le message que tu as reçu, puis reviens ici et touche « Coller le lien ». Tu peux aussi le coller toi-même dans la case.';
    a.addTextField('Lien de la famille');
    a.addAction('Coller le lien');
    a.addCancelAction('Annuler');
    if (await a.presentAlert() === -1) return null;
    const trouvee = FORME_CLE.exec(a.textFieldValue(0)) || FORME_CLE.exec(Pasteboard.pasteString() || '');
    if (trouvee) { const cle = trouvee[0].toLowerCase(); Keychain.set(TROUSSEAU, cle); memoire.oublier(); return cle; }
    raison = 'Je ne trouve pas le lien dans ce que tu as copié. Copie-le de nouveau, ou colle-le toi-même dans la case : il finit par « #cle= » et une suite de lettres et de chiffres.';
  }
}

module.exports = async () => {
  let cle = Keychain.contains(TROUSSEAU) ? Keychain.get(TROUSSEAU) : null;
  if (!config.runsInApp) {
    const etat = cle ? await lire(cle) : { texte: 'Ouvre FamilyBrd dans Scriptable pour coller le lien de la famille.' };
    Script.setWidget(dessiner(config.widgetFamily, args.widgetParameter, etat));
    return Script.complete();
  }
  if (!cle && !(cle = await demanderLien())) return Script.complete();
  let etat = await lire(cle);
  while (etat.refuse) {
    Keychain.remove(TROUSSEAU);
    if (!(cle = await demanderLien('Ce lien ne marche plus. Copie le nouveau, puis touche « Coller le lien ».'))) return Script.complete();
    etat = await lire(cle);
  }
  const a = new Alert();
  a.title = 'FamilyBrd est prêt';
  a.message = 'Sur l\u2019écran d\u2019accueil, ajoute un widget Scriptable. Touche-le longuement, puis « Modifier le widget », et choisis ce programme dans « Script ».';
  a.addAction('Voir le moyen');
  a.addAction('Voir le grand');
  a.addAction('Changer de lien');
  a.addCancelAction('Fermer');
  const choix = await a.presentAlert();
  if (choix === 0) await dessiner('medium', '', etat).presentMedium();
  if (choix === 1) await dessiner('large', '', etat).presentLarge();
  if (choix === 2) await demanderLien();
  Script.complete();
};
