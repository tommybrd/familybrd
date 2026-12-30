'use strict';

const $ = id => document.getElementById(id);
const JOURS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const JOURS_LONGS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
const COURTS = ['Janv.', 'Févr.', 'Mars', 'Avril', 'Mai', 'Juin', 'Juil.', 'Août', 'Sept.', 'Oct.', 'Nov.', 'Déc.'];
// L'agenda vit dans Google Agenda, seule source. Cette appli le lit par un programme Apps Script, avec la clé du lien de la famille.
// La clé n'est jamais dans ce code : elle arrive après le « # » du lien et reste sur l'appareil.
const SOURCE = 'https://script.google.com/macros/s/AKfycbyQWVEY64AI5BQm83IR-bGTsylJevTcG97zWerzkAsPLHf3aBXT4DaCmWn-TZOHO9iu/exec';
const FORME_CLE = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/i;

let donnees = null;
let filtre = null;
let moi = null; // la personne qui utilise cet appareil
const INCONNU = 'Inconnu'; // un événement sans « #Prénom » dans son titre

// Les textes de l'agenda passent toujours par textContent : jamais interprétés comme du HTML.
function el(balise, classe, texte) {
  const n = document.createElement(balise);
  if (classe) n.className = classe;
  if (texte !== undefined) n.textContent = texte;
  return n;
}

// ───────────── Bandeaux à droite ─────────────
// Ce qui dure plusieurs jours, absence ou événement : un bandeau jaune. Dit une fois, pas répété chaque jour.

const LARGEUR = 46;

/** Un événement de plusieurs jours revient chaque jour dans les données : on réunit ces jours. */
function longs() {
  const vus = new Map();
  donnees.jours.forEach((j, i) => j.evenements.forEach(e => {
    if (e.maison || !concerne(e)) return;
    const nom = [e.debut, e.prenoms, e.titre].join('|');
    if (!vus.has(nom)) vus.set(nom, { de: i, a: i, jours: [] });
    const long = vus.get(nom);
    long.a = i;
    long.jours.push(e);
  }));
  return [...vus.values()].filter(l => {
    const { debut, fin, journee } = l.jours[0], arrivee = enTexte(fin);
    const uneNuit = !journee && veilleDe(arrivee.slice(0, 10)) === enTexte(debut).slice(0, 10) && arrivee.slice(11) < '07:00'; // un vol de nuit reste un rendez-vous
    return l.a > l.de && !uneNuit;
  });
}

/** Les bandeaux à dessiner, chacun avec sa colonne : le premier au bord, le suivant à côté s'ils se chevauchent. */
function bandeaux() {
  const premier = donnees.jours[0].date, n = donnees.jours.length, dernier = donnees.jours[n - 1].date;
  const rang = date => donnees.jours.findIndex(j => j.date === date);
  const absences = donnees.deplacements
    .map(d => ({ d, debut: d.debut.slice(0, 10), fin: dernierJour(d.debut, d.fin) }))
    .filter(x => x.fin >= premier && x.debut <= dernier)
    .map(({ d, debut, fin }) => ({
      de: debut < premier ? 0 : rang(debut), a: fin > dernier ? n - 1 : rang(fin), absence: true,
      part: !d.journee && debut >= premier ? heure(d.debut) : '', rentre: !d.journee && fin <= dernier ? heure(d.fin) : '',
      prenoms: d.prenoms, signe: signeVu(d), texte: d.lieu || majuscule(d.etat || 'en déplacement'), ouvrir: () => ouvrirAbsence(d),
    }));
  const evenements = longs().map(l => ({
    de: l.de, a: l.a, jours: l.jours, prenoms: l.jours[0].prenoms, signe: signeVu(l.jours[0]), texte: l.jours[0].titre,
    part: (/^Dès (.+)/.exec(l.jours[0].horaire) || [])[1] || '',
    rentre: (/^Jusqu.à (.+)/.exec(l.jours[l.jours.length - 1].horaire) || [])[1] || '',
  }));
  evenements.forEach(b => { b.ouvrir = () => ouvrir(b.jours[0], donnees.jours[b.a].date, b); });
  const occupe = []; // dernier jour pris dans chaque colonne
  return [...absences, ...evenements]
    .sort((x, y) => x.de - y.de || Boolean(y.absence) - Boolean(x.absence) || y.a - x.a)
    .filter(b => {
      if (b.de === b.a) return true; // absence d'un seul jour : une bande dans ce jour
      const libre = occupe.findIndex(a => a < b.de);
      b.colonne = libre < 0 ? occupe.length : libre;
      if (b.jours && b.colonne > 1) return false; // plus de place : il reste une ligne chaque jour
      occupe[b.colonne] = b.a;
      return true;
    });
}

function poserBandeau(b, lignes, ligneDuJour) {
  const de = ligneDuJour[b.de], a = ligneDuJour[b.a];
  if (b.de === b.a) {
    // Une absence d'un seul jour est une ligne comme les autres : le jaune est réservé à ce qui dure.
    if (!concerne(b)) return; // et elle suit le filtre, comme elles
    const bande = el('button', 'ev route');
    bande.type = 'button';
    bande.onclick = b.ouvrir;
    const horaire = b.part && b.rentre ? b.part + ' à ' + b.rentre : b.rentre ? 'retour ' + b.rentre : b.part ? 'dès ' + b.part : '';
    bande.append(ronds(b.prenoms, b.signe), el('span', 't', b.texte), el('span', 'h', horaire));
    lignes[de - 1].querySelector('.suite').prepend(bande);
    return;
  }
  const li = el('li', 'bande ' + (b.absence ? 'route' : 'long'));
  li.style.gridRow = de + ' / ' + (a + 1);
  li.style.marginRight = b.colonne * LARGEUR + 'px';
  if (b.part) li.append(el('span', 'h', b.part));
  const colle = el('div', 'colle');
  const texte = el('span', 'texte', b.texte);
  colle.append(ronds(b.prenoms, b.signe), texte);
  if (b.jours) {
    texte.style.maxHeight = Math.max(90, (b.a - b.de + 1) * 38 - 20 - 32 * Math.max(1, b.prenoms.length) - 6) + 'px';
  }
  colle.tabIndex = 0;
  colle.setAttribute('role', 'button');
  li.onclick = b.ouvrir;
  li.onkeydown = t => { if (t.key === 'Enter' || t.key === ' ') { t.preventDefault(); b.ouvrir(); } };
  li.append(colle);
  if (b.rentre) li.append(el('span', 'h', b.rentre));
  $('liste').append(li);
  lignes.slice(de - 1, a).forEach(x => {
    x.style.paddingRight = Math.max(parseInt(x.style.paddingRight, 10) || 0, (b.colonne + 1) * LARGEUR + 2) + 'px';
  });
}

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

// Les instants arrivent en texte, « 2027-01-04 07:30 », à l'heure de la famille : on les compare tels quels.
const semaine = d => new Date(d.slice(0, 10) + 'T00:00Z').getUTCDay();
const quantieme = d => d.slice(8, 10) === '01' ? '1er' : String(Number(d.slice(8, 10)));
const enBref = d => JOURS[semaine(d)] + ' ' + quantieme(d) + ' ' + COURTS[d.slice(5, 7) - 1].toLowerCase();
const heure = d => Number(d.slice(11, 13)) + '\u00a0h' + (d.slice(14) === '00' ? '' : '\u00a0' + d.slice(14));
const gardeA = t => donnees.gardes.find(g => g.debut <= t && g.fin > t);
const majuscule = t => t[0].toUpperCase() + t.slice(1);
const maisonDe = g => g ? (g.chezPapa ? 'papa' : 'maman') : 'sans';

let affiche = null; // le jour en haut de la liste : « Ajouter » le propose

const concerne = e => !filtre || (filtre === INCONNU ? !e.prenoms.length : e.prenoms.includes(filtre));
const sigle = p => p === INCONNU ? '?' : p.slice(0, 3).toUpperCase();
/** Les personnes de l'agenda, celle de cet appareil en premier. */
const personnes = () => [...new Set([...(moi ? [moi] : []), ...donnees.prenoms])];
/** La couleur de chacun est celle de ses événements dans Google Agenda ; gris pour qui n'y est pas encore. */
const couleur = p => 'var(--g' + ((donnees.couleurs || {})[p] || 8) + ')';

function filtres() {
  const zone = $('filtres');
  const inconnus = donnees.jours.some(j => j.evenements.some(e => !e.maison && !e.prenoms.length));
  if (filtre === INCONNU && !inconnus) filtre = null;
  zone.replaceChildren(...[null, ...personnes(), ...(inconnus ? [INCONNU] : [])].map(p => {
    const b = el('button', '', p === null ? 'Tous' : p === moi ? 'Moi' : p);
    b.type = 'button';
    if (p) b.style.setProperty('--c', couleur(p));
    b.setAttribute('aria-pressed', String(filtre === p));
    b.onclick = () => { filtre = p; choix(false); dessiner(); $('filtrer').focus({ preventScroll: true }); };
    return b;
  }));
  const bouton = $('filtrer');
  bouton.textContent = filtre === null ? 'Tous' : filtre === moi ? 'Moi' : filtre;
  bouton.setAttribute('aria-label', 'Personne affichée : ' + bouton.textContent);
  bouton.classList.toggle('choisi', filtre !== null);
  bouton.style.setProperty('--c', filtre ? couleur(filtre) : '');
}
/** Ouvre ou ferme la liste des personnes, sous le bouton en haut à droite. */
function choix(oui) {
  $('filtres').hidden = !oui;
  $('filtrer').setAttribute('aria-expanded', String(oui));
}
$('filtrer').onclick = () => choix($('filtres').hidden);
document.addEventListener('pointerdown', e => { if (!e.target.closest('#filtres, #filtrer')) choix(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') choix(false); });

const bas = () => document.querySelector('header').getBoundingClientRect().bottom;
const debutsDeMois = () => [...document.querySelectorAll('[data-mois]')];

function raccourcis() {
  $('raccourcis').replaceChildren(...debutsDeMois().map((li, i) => {
    const m = li.dataset.mois;
    const b = el('button', '', COURTS[m.slice(5) - 1]);
    b.type = 'button';
    b.dataset.vers = m;
    b.onclick = () => aller(debutsDeMois().find(x => x.dataset.mois === m), i === 0);
    return b;
  }));
  situer();
}

function aller(li, enHaut) {
  const doux = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  scrollTo({ top: enHaut ? 0 : scrollY + li.getBoundingClientRect().top - bas(), behavior: doux });
}

// Souligne le mois affiché en haut de la liste, et le garde visible dans la rangée.
let actif = null;
function situer() {
  if (!donnees) return;
  const mois = debutsDeMois();
  const vu = mois.filter(li => li.getBoundingClientRect().top <= bas() + 24).pop() || mois[0];
  if (!vu) return;
  const jour = [...document.querySelectorAll('.jour')].find(li => li.getBoundingClientRect().bottom > bas() + 24);
  if (jour) affiche = jour.dataset.jour;
  [...$('raccourcis').children].forEach(b => {
    const ici = b.dataset.vers === vu.dataset.mois;
    b.setAttribute('aria-current', String(ici));
    if (ici && actif !== b) {
      actif = b;
      const rangee = $('raccourcis');
      rangee.scrollTo({ left: b.offsetLeft - rangee.offsetLeft - (rangee.clientWidth - b.offsetWidth) / 2 });
    }
  });
}
let attente = false;
addEventListener('scroll', () => {
  if (attente) return;
  attente = true;
  requestAnimationFrame(() => { attente = false; situer(); });
}, { passive: true });

// Dessins des passages à la maison : un balai et ses éclats pour le ménage, une maison pour le reste.
const BALAI = 'M20.300 2.300a1.150 1.150 0 0 1 1.600 1.600l-7 7.300 1 1a1.300 1.300 0 0 1 0 1.800l-.8.8-6.100-6.100.8-.8a1.300 1.300 0 0 1 1.800 0l1.200 1.200ZM7.700 9.700l6.600 6.600c-1.900 1.300-3 3-3.300 5.200-1.300-.4-2.500-1-3.600-1.800l1.700-2.600-3 1.500a15 15 0 0 1-1.700-2l3-2.200-3.900.7a13 13 0 0 1-1-2.300c2.200-.3 3.900-1.200 5.200-3.100ZM18.500 15l.85 2.150 2.150.85-2.150.85L18.500 21l-.85-2.150-2.150-.85 2.150-.85ZM6 2l.7 1.800 1.800.7-1.800.7L6 7l-.7-1.800-1.800-.7 1.800-.7Z';
const MAISON = 'M3.500 11 12 3.800l8.500 7.200v8.700a1 1 0 0 1-1 1H14.700v-5.700H9.300v5.700H4.500a1 1 0 0 1-1-1Z';
function icone(trace) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', trace);
  svg.append(p);
  return svg;
}

const enLettres = d => JOURS_LONGS[semaine(d)].toLowerCase() + ' ' + quantieme(d) + ' ' + MOIS[d.slice(5, 7) - 1];

/** La fiche complète d'un événement : heures de début et de fin, lieu. Avec un bandeau, « jour » est le dernier jour. */
function ouvrir(e, jour, bandeau) {
  const quand = bandeau
    ? 'du ' + enLettres(enTexte(e.debut)) + (e.journee ? '' : ', ' + heure(enTexte(e.debut)) + ',') + ' au ' + enLettres(jour) + (bandeau.rentre ? ', ' + bandeau.rentre : '')
    : enLettres(jour) + (e.horaire === 'Journée' ? ', toute la journée' : ', ' + e.horaire.replace(/^[DJ]/, l => l.toLowerCase()));
  // En journée entière, la fin est le lendemain à minuit.
  const personne = e.de && VACANCES.test(e.titre) ? 'Pas d\u2019école' : e.saisi ? ['À la maison', ...e.prenoms].join(', ') : e.maison ? e.titre + ', à la maison' : e.prenoms.join(', ') || INCONNU;
  montrerFiche(e.saisi ? e.titre : e.maison || e.titre, personne, quand, e.lieu,
    e.id && { ...e, ...(e.saisi || (e.maison && { titre: e.maison.toLowerCase(), prenoms: e.titre.split(', ') })), debut: enTexte(e.debut), fin: enTexte(e.journee ? e.fin - 1 : e.fin) });
}

function ouvrirAbsence(d) {
  const instant = t => enLettres(t) + (d.journee ? '' : ', ' + heure(t));
  const unJour = d.debut.slice(0, 10) === d.fin.slice(0, 10);
  const quand = unJour ? enLettres(d.debut) + (d.journee ? ', toute la journée' : ', ' + heure(d.debut) + ' à ' + heure(d.fin))
    : 'du ' + instant(d.debut) + (d.journee ? '' : ',') + ' au ' + instant(d.fin);
  montrerFiche(majuscule(d.etat || 'en déplacement') + (d.lieu ? ' : ' + d.lieu : ''), d.prenoms.join(', '), quand, d.adresse === d.lieu ? '' : d.adresse,
    d.id && { ...d, lieu: d.adresse });
}

/** « modifiable » est l'événement tel que le formulaire le lit ; absent si la copie vient d'une ancienne version. */
function montrerFiche(titre, qui, quand, lieu, modifiable) {
  const type = modifiable && leType(signeVu(modifiable));
  $('fiche-titre').replaceChildren(...(type ? [silhouette(type)] : []), titre);
  $('fiche-qui').textContent = qui;
  $('fiche-quand').textContent = majuscule(quand);
  $('fiche-lieu').textContent = lieu || '';
  $('fiche-modifier').hidden = !modifiable;
  $('fiche-modifier').onclick = () => { $('fiche').close(); saisir(modifiable); };
  $('fiche').showModal();
  $('fiche-fermer').focus();
}

/** Un rond par personne, à sa couleur, avec ses trois premières lettres ; « ? » quand on ne sait pas pour qui c'est.
 *  Avec un type, le rond en prend la forme : une mallette bleue, un maillot vert. */
function ronds(prenoms, signe) {
  const zone = el('span', 'ronds'), type = leType(signe);
  zone.append(...(prenoms.length ? prenoms : [INCONNU]).map(p => {
    const rond = el('span', type ? 'rond avec' : 'rond'), lettres = el('span', '', sigle(p));
    if (type) {
      const fond = silhouette(type);
      fond.style.color = couleur(p);
      lettres.style.top = type.y - 15 + 'px';
      lettres.style.left = (type.x || 0) + 'px';
      rond.append(fond);
    } else rond.style.backgroundColor = couleur(p);
    rond.append(lettres);
    rond.setAttribute('role', 'img');
    rond.setAttribute('aria-label', type ? p + ', ' + type.nom.toLowerCase() : p);
    return rond;
  }));
  return zone;
}

/** Une ligne par événement : qui, quoi. L'heure (« h ») n'est pas montrée, seulement dite aux lecteurs d'écran : elle est dans la fiche. */
function ligne(e, jour) {
  const b = el('button', 'ev');
  b.type = 'button';
  b.dataset.id = e.id || '';
  b.onclick = () => ouvrir(e, jour);
  b.append(el('span', 'h', e.horaire.split(' à ')[0].replace(/^Dès /, '').replace(/^Jusqu.à /, '\u2192 ')));
  b.append(ronds(e.prenoms, signeVu(e)), el('span', 't', e.titre));
  return b;
}

/** Quelqu'un vient à la maison : ni un rendez-vous, ni un membre de la famille, donc un style à part. */
function visite(e, jour) {
  const menage = signeVu(e) === '🧹'; // le balai suffit : le reste n'est que dit aux lecteurs d'écran, et écrit dans la fiche
  const b = el('button', menage ? 'visite balai' : 'visite');
  b.type = 'button';
  b.dataset.id = e.id || '';
  b.onclick = () => ouvrir(e, jour);
  b.append(signeVu(e) ? silhouette(leType(signeVu(e))) : icone(MAISON), el('span', menage ? 'h' : 'quoi', menage && !e.saisi ? 'Ménage, ' + e.titre + ' ' : e.titre + ' '), el('span', 'h', e.horaire.replace(/\d+ h( \d+)?/g, h => h.replace(/ /g, '\u00a0'))));
  return b;
}

$('fiche-fermer').onclick = () => $('fiche').close();
$('fiche').onclick = e => { if (e.target === $('fiche')) $('fiche').close(); };

/** Un bloc par semaine, du lundi au dimanche. Les deux premières ont un nom ; ensuite, un simple espace : les dates sont dans le ruban. */
function titreDeSemaine(i) {
  const nom = i === 0 ? 'Cette semaine' : i <= 7 ? 'Semaine prochaine' : '';
  const li = el('li', 'semaine');
  if (nom) li.append(el('h2', '', nom));
  return li;
}

/** Le nom des vacances, une seule fois : le premier jour, ou aujourd'hui si elles ont commencé. Le trait dit le reste. */
function debutDeVacances(v) {
  const b = el('button', 'vacances'), svg = forme('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' });
  b.type = 'button';
  b.dataset.id = v.id;
  svg.append(forme('path', { d: SOLEIL }));
  b.append(svg, el('span', '', v.titre));
  b.onclick = () => v.de === v.a ? ouvrir(v, v.a) : ouvrir(v, v.a, {});
  return b;
}

function dessiner() {
  affiche = null;
  filtres();

  const liste = $('liste');
  // Un filtre ou une relecture ne fait pas perdre la place : on retient le jour affiché en haut.
  const repere = scrollY > 0 && [...liste.querySelectorAll('.jour')].find(li => li.getBoundingClientRect().bottom > bas());
  const jourVu = repere ? repere.dataset.jour : null;
  const ecart = repere ? repere.getBoundingClientRect().top - bas() : 0;
  liste.replaceChildren();
  let maison = maisonDe(gardeA(donnees.jours[0].date + ' 00:00'));
  let moisCourant = null;
  const lignes = [];
  const ligneDuJour = [];
  const bandes = bandeaux();
  const aDroite = new Set(bandes.flatMap(b => b.jours || []));
  const poser = li => { lignes.push(li); li.style.gridRow = lignes.length; liste.append(li); };

  donnees.jours.forEach((j, i) => {
    const jour = semaine(j.date), mois = j.date.slice(0, 7);
    const titre = i === 0 || jour === 1 ? titreDeSemaine(i) : null;
    if (titre) poser(titre);

    // Le jour où les enfants changent de maison, le bas du ruban prend déjà la couleur de la suivante.
    const change = donnees.gardes.find(g => g.debut.slice(0, 10) === j.date), ensuite = change ? maisonDe(change) : maison;
    const conge = enVacances(j.date);
    const li = el('li', 'jour ' + maison + (conge ? ' conge' : '') + (conge && !enVacances(veilleDe(j.date)) ? ' conge-de' : '') + (conge && conge.a === j.date ? ' conge-a' : '') + (ensuite === maison ? '' : ' vers-' + ensuite) + (i === 0 ? ' auj' : ''));
    li.dataset.jour = j.date;
    if (mois !== moisCourant) (titre || li).dataset.mois = mois;
    const quand = el('div', 'quand');
    const nom = el('span', 'nom', JOURS_LONGS[jour][0].toUpperCase());
    nom.setAttribute('role', 'img');
    nom.setAttribute('aria-label', JOURS_LONGS[jour] + (maison === 'sans' ? '' : ', enfants chez ' + majuscule(maison)) + (ensuite === maison ? '' : ', puis chez ' + majuscule(ensuite) + ' à ' + heure(change.debut)) + (conge ? ', ' + conge.titre.toLowerCase() : ''));
    quand.append(nom, el('b', '', Number(j.date.slice(8))));
    moisCourant = mois;
    const suite = el('div', 'suite');
    if (conge && (i === 0 || conge.de === j.date)) suite.append(debutDeVacances(conge));
    const vus = j.evenements.filter(e => !aDroite.has(e)).filter(e => e.maison || concerne(e));
    suite.append(...vus.filter(e => e.maison).map(e => visite(e, j.date)), ...vus.filter(e => !e.maison).map(e => ligne(e, j.date)));
    li.append(quand, suite);
    poser(li);
    ligneDuJour[i] = lignes.length;
    maison = ensuite;
  });
  bandes.forEach(b => poserBandeau(b, lignes, ligneDuJour));

  const retrouve = jourVu && liste.querySelector('[data-jour="' + jourVu + '"]');
  if (retrouve) scrollTo(0, scrollY + retrouve.getBoundingClientRect().top - bas() - ecart);
  raccourcis();
}

// ───────────── Pour patienter ─────────────
// Google met quelques secondes à répondre : une famille d'oiseaux sautille en attendant, puis s'envole.

const LECTURE = ['On va chercher les nouvelles…', 'Ça arrive à tire-d\u2019aile…', 'Tout le monde est là ?', 'Encore un battement d\u2019ailes…'];
const ECRITURE = ['On porte ça à l\u2019agenda…', 'Ça vole, ça vole…', 'Presque posé…'];

function forme(nom, traits, classe) {
  const f = document.createElementNS('http://www.w3.org/2000/svg', nom);
  Object.entries(traits).forEach(([nomDuTrait, valeur]) => f.setAttribute(nomDuTrait, valeur));
  if (classe) f.setAttribute('class', classe);
  return f;
}
function nuage() {
  const svg = forme('svg', { viewBox: '0 0 120 50' }, 'nuage');
  svg.append(forme('path', { d: 'M22 48a18 18 0 0 1 2-36 26 26 0 0 1 47-4 20 20 0 0 1 29 13 14 14 0 0 1-2 27z' }));
  return svg;
}
function oiseau(teinte) {
  const svg = forme('svg', { viewBox: '0 0 34 30' }, 'oiseau');
  svg.style.setProperty('--c', teinte);
  svg.append(
    forme('path', { d: 'M14 23v5M19 23v5' }, 'pattes'),
    forme('path', { d: 'M9 13 1 9l2 9 7 1z' }, 'corps'),
    forme('circle', { cx: 17, cy: 15, r: 10 }, 'corps'),
    forme('path', { d: 'M26 11.5l7 3-7 3z' }, 'bec'),
    forme('circle', { cx: 21.5, cy: 12, r: 1.8 }, 'oeil'),
    forme('path', { d: 'M8 14h12c0 5-3 7.5-6 7.5S8 19 8 14z' }, 'aile'));
  return svg;
}

/** Montre les oiseaux en plein écran si l'attente dure. Rend de quoi les renvoyer : avec un dernier mot, ils
 *  s'envolent ; sans, ils disparaissent. Une touche les écarte dès qu'il y a un agenda à lire.
 *  « zone » est la page, ou la fiche ouverte : ce qui est hors d'elle resterait caché dessous. */
function patienter(zone, phrases, delai = 350) {
  const boite = el('div', 'patience'), ciel = el('div', 'ciel'), fil = el('div', 'fil'), mots = el('p', '', phrases[0]);
  boite.setAttribute('role', 'status');
  const teintes = donnees ? personnes().slice(0, 5).map(couleur) : [];
  fil.append(...(teintes.length > 1 ? teintes : ['var(--g9)', 'var(--g10)', 'var(--g3)', 'var(--g4)']).map(oiseau));
  fil.setAttribute('aria-hidden', 'true');
  ciel.setAttribute('aria-hidden', 'true');
  ciel.append(el('i', 'astre'), nuage(), nuage(), nuage());
  boite.append(ciel, fil, mots);
  boite.onclick = () => { if (donnees) boite.remove(); };
  let n = 0, suite;
  const montrerOiseaux = () => {
    const ouverte = document.querySelector('dialog[open]');
    if (document.querySelector('.patience') || (ouverte && ouverte !== zone)) return; // déjà là, ou fiche ouverte
    zone.append(boite);
    suite = setInterval(() => { mots.textContent = phrases[++n % phrases.length]; }, 2600);
  };
  const debut = setTimeout(montrerOiseaux, delai);
  return fin => {
    clearTimeout(debut);
    clearInterval(suite);
    if (!fin || !boite.isConnected) return boite.remove();
    mots.textContent = fin;
    boite.classList.add('envol');
    if (zone !== document.body) document.body.append(boite); // la fiche s'est fermée
    setTimeout(() => boite.remove(), 1100);
  };
}

// ───────────── Mémoire de l'appareil ─────────────

const memoire = {
  lire(nom) { try { return JSON.parse(localStorage.getItem('agenda.' + nom)); } catch { return null; } },
  garder(nom, valeur) { try { localStorage.setItem('agenda.' + nom, JSON.stringify(valeur)); } catch { /* mémoire pleine ou interdite */ } },
  oublier(nom) { try { localStorage.removeItem('agenda.' + nom); } catch { /* rien à oublier */ } },
};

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

// ───────────── Lecture de l'agenda ─────────────

let cle = null;
let derniere = 0;
let enCours = false;
let ecritures = 0;

/** Affiche une copie de l'agenda ; les jours passés depuis la lecture sont retirés. */
function montrer(copie) {
  const auj = aujourdhui();
  const jours = copie.donnees.jours.filter(j => j.date >= auj);
  if (!jours.length) return false;
  donnees = comprendre({ ...copie.donnees, jours });
  $('ajouter').hidden = $('inviter').hidden = $('filtrer').hidden = $('raccourcis').hidden = $('identite').hidden = false;
  identite();
  $('accueil').hidden = true;
  conseiller();
  if (filtre !== INCONNU && !personnes().includes(filtre)) filtre = null;
  dessiner();
  if (!moi && !$('qui').open) choisirQui();
  return true;
}

function avis(texte) {
  $('avis').textContent = texte || '';
  $('avis').hidden = !texte;
}

function recevoir(recu) {
  const lu = comprendre(avecLaVeille(recu));
  const copie = { le: maintenant(), donnees: lu };
  memoire.garder('copie', copie);
  derniere = Date.now();
  avis('');
  montrer(copie);
  signaler();
  return lu;
}

/** « discret » : sans les oiseaux, pour les relectures que personne n'attend. */
async function relire(discret) {
  if (enCours || !cle) return;
  enCours = true;
  const avant = ecritures;
  $('relire').setAttribute('aria-busy', 'true');
  const fini = discret ? () => {} : patienter(document.body, LECTURE);
  let reussi = false;
  try {
    const reponse = await fetch(SOURCE + '?format=json&cle=' + encodeURIComponent(cle), { credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(45000) }); // sans limite, une lecture coupée bloquerait les suivantes
    const recu = await reponse.json();
    if (recu.erreur === 'lien') return demander('Ce lien ne marche plus. Demande le nouveau.');
    if (!recu.jours) throw new Error('Réponse inattendue');
    if (avant !== ecritures) return; // un rendez-vous vient d'être enregistré : cette lecture est déjà dépassée
    reussi = true;
    recevoir(recu);
  } catch {
    const copie = memoire.lire('copie');
    const quand = copie && (copie.le.slice(0, 10) === maintenant().slice(0, 10) ? 'à ' + heure(copie.le) : enBref(copie.le) + ' à ' + heure(copie.le));
    avis(donnees ? 'Hors ligne. Dernière lecture ' + quand + '.' : 'Pas de connexion. Réessaie dans un instant.');
  } finally {
    enCours = false;
    fini(reussi && 'C\u2019est à jour !');
    $('relire').removeAttribute('aria-busy');
  }
}

// ───────────── Créer, modifier, supprimer ─────────────
// Le programme Apps Script vérifie tout, écrit dans Google Agenda et renvoie l'agenda à jour.

let ouvert = null; // l'événement en cours de saisie : sans « v » s'il est nouveau
let choisis = new Set();
let proposes = []; // les prénoms du formulaire
let parDefaut = false; // vrai tant que personne n'a été choisi à la main
let ecart = 0; // durée en minutes : la fin suit le début

const champ = nom => $('rdv-' + nom);
const enMinutes = (jour, h) => Date.parse(jour + 'T' + h + 'Z') / 60000;
const deMinutes = m => new Date(m * 60000).toISOString().slice(0, 16).split('T');

/** Un type ne pose que son icône : le titre, la date et les personnes ne bougent pas. Une deuxième touche l'enlève. */
function types() {
  champ('types').replaceChildren(...TYPES.map(t => {
    const b = el('button', '');
    b.type = 'button';
    b.append(silhouette(t)); // le dessin suffit ; le nom reste dit aux lecteurs d'écran
    b.setAttribute('aria-label', t.nom);
    b.setAttribute('aria-pressed', String(t.signe === ouvert.signe));
    b.onclick = () => { ouvert.signe = ouvert.signe === t.signe ? '' : t.signe; types(); };
    return b;
  }));
  const choisi = leType(ouvert.signe);
  champ('details').hidden = Boolean(choisi && choisi.seul);
  champ('titre').placeholder = choisi ? choisi.nom : ''; // sans titre, c'est le nom du type qui sera écrit
}

function nouveau() {
  const auj = maintenant();
  const jour = affiche || auj.slice(0, 10);
  const debut = enMinutes(jour, jour === auj.slice(0, 10) ? auj.slice(11, 13) + ':00' : '08:00') + 60; // l'heure qui vient, sinon 9 h
  const texte = m => deMinutes(m).join(' ');
  const id = [...crypto.getRandomValues(new Uint8Array(16))].map(n => n.toString(16).padStart(2, '0')).join('');
  const pour = filtre === INCONNU ? null : filtre || moi;
  saisir({ id, titre: '', prenoms: pour ? [pour] : [], journee: false, debut: texte(debut), fin: texte(debut + 60), lieu: '' });
}

function saisir(e) {
  const type = leType(signeVu(e)), seul = Boolean(type && type.seul);
  ouvert = { id: e.id, v: e.v, signe: seul ? type.signe : e.signe || '', seul };
  choisis = new Set(e.prenoms);
  $('saisie-nom').textContent = e.v ? 'Modifier' : 'Nouveau rendez-vous';
  champ('titre').value = seul && e.titre.toLowerCase() === type.nom.toLowerCase() ? '' : e.titre; // vide si on change de type : « ménage » n'irait plus
  champ('lieu').value = e.lieu || '';
  champ('journee').checked = Boolean(e.journee);
  champ('du').value = e.debut.slice(0, 10);
  champ('au').value = e.fin.slice(0, 10);
  champ('de').value = e.journee ? '09:00' : e.debut.slice(11);
  champ('a').value = e.journee ? '10:00' : e.fin.slice(11);
  ouvert.serie = Boolean(e.serie);
  champ('repete').value = champ('jusque').value = '';
  rythme();
  porter('');
  proposes = [...new Set([...personnes(), ...e.prenoms])];
  types();
  parDefaut = !e.v;
  qui();
  journee();
  mesurer();
  erreurSaisie('');
  suppression(false);
  occupe(false);
  $('saisie').showModal();
  $('saisie').scrollTop = 0;
  (e.v ? $('saisie-nom') : champ('titre')).focus();
}

function qui() {
  champ('qui').textContent = proposes.filter(p => choisis.has(p)).join(', ') || INCONNU;
  if (champ('prenoms').children.length !== proposes.length || [...champ('prenoms').children].some((b, i) => b.getAttribute('aria-label') !== proposes[i])) {
    champ('prenoms').replaceChildren(...proposes.map(p => {
      const b = el('button', '');
      b.type = 'button';
      b.append(el('span', '', sigle(p)));
      b.setAttribute('aria-label', p);
      b.onclick = () => { parDefaut = false; if (!choisis.delete(p)) choisis.add(p); qui(); };
      return b;
    }));
  }
  [...champ('prenoms').children].forEach(b => {
    b.style.setProperty('--c', couleur(b.getAttribute('aria-label')));
    b.setAttribute('aria-pressed', String(choisis.has(b.getAttribute('aria-label'))));
  });
}

/** « coiffeur #Alice » écrit dans le titre : le prénom devient un rond coché, à la place de celui coché d'avance. */
function prendreEtiquettes() {
  const lu = separer(champ('titre').value, proposes);
  if (!lu.prenoms.length) return;
  if (parDefaut) choisis.clear();
  parDefaut = false;
  lu.prenoms.forEach(p => { choisis.add(p); if (!proposes.includes(p)) proposes.push(p); });
  champ('titre').value = lu.titre;
  qui();
}

/** « chloé » devient « Chloé » ; vide si ce n'est pas un prénom.  */
function enPrenom(texte) {
  const t = texte.normalize('NFC').trim();
  return /^\p{L}[\p{L}'\u2019-]{0,19}$/u.test(t) && sansAccent(t) !== 'inconnu' ? t.toLowerCase().replace(/(^|-)\p{L}/gu, l => l.toUpperCase()) : '';
}
const sansAccent = t => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/** Le prénom tel qu'il est déjà dans l'agenda, s'il y est. */
const memeNom = (p, liste) => liste.find(x => sansAccent(x) === sansAccent(p)) || p;

// Ce qui se répète. Un programme plus ancien ne sait pas le faire : rien n'est alors proposé.
function rythme() {
  champ('rythme').hidden = !donnees.repetition || ouvert.serie;
  document.querySelectorAll('[for="rdv-jusque"], #rdv-jusque, #rdv-sansfin').forEach(n => { n.hidden = !champ('repete').value; });
  champ('serie').hidden = !ouvert.serie || Boolean(donnees.repetition);
  champ('portees').hidden = !ouvert.serie || !donnees.repetition;
}
/** « serie » : ce qu'on enregistre ou supprime vaut pour toutes les dates ; vide : pour celle-ci seulement. */
function porter(portee) {
  ouvert.portee = portee;
  champ('une').setAttribute('aria-pressed', String(!portee));
  champ('toutes').setAttribute('aria-pressed', String(Boolean(portee)));
  suppression(false);
}

function journee() { champ('de').hidden = champ('a').hidden = champ('journee').checked; }

const bornes = () => champ('journee').checked ? ['00:00', '00:00'] : [champ('de').value, champ('a').value];
const complet = () => champ('du').value && champ('au').value && bornes().every(Boolean);
function mesurer() {
  if (!complet()) return;
  const [de, a] = bornes();
  const duree = enMinutes(champ('au').value, a) - enMinutes(champ('du').value, de);
  if (duree >= 0) ecart = duree;
}
function decaler() {
  if (!champ('du').value || !bornes()[0]) return;
  const [jour, h] = deMinutes(enMinutes(champ('du').value, bornes()[0]) + ecart);
  champ('au').value = jour;
  if (!champ('journee').checked) champ('a').value = h;
}

function erreurSaisie(texte) { champ('erreur').textContent = texte; }
function occupe(oui) {
  $('saisie').setAttribute('aria-busy', String(oui));
  $('rdv').querySelectorAll('button, input, select').forEach(b => { b.disabled = oui; });
  champ('ok').textContent = oui ? 'Un instant…' : 'Enregistrer';
}
/** Supprimer demande deux touches : la première prévient, la deuxième supprime. */
function suppression(prevenu) {
  const b = champ('supprimer');
  b.hidden = !ouvert.v;
  b.textContent = prevenu ? 'Oui, supprimer pour de bon' : !ouvert.serie ? 'Supprimer' : ouvert.portee ? 'Supprimer cette date et les suivantes' : 'Supprimer cette date';
  b.classList.toggle('sur', prevenu);
  b.onclick = () => prevenu ? envoyer({ action: 'supprimer', id: ouvert.id, v: ouvert.v, portee: ouvert.portee || undefined }) : suppression(true);
}

function enregistrer() {
  prendreEtiquettes();
  const [de, a] = bornes(), type = leType(ouvert.signe), seul = Boolean(type && type.seul);
  if (seul && !(ouvert.seul && champ('titre').value.trim())) champ('titre').value = type.nom.toLowerCase();
  if (!champ('titre').value.trim()) champ('titre').value = champ('titre').placeholder;
  if (!champ('titre').value.trim()) { erreurSaisie('Écris ce que c\u2019est.'); champ('titre').focus(); return; }
  if (!complet()) return erreurSaisie('Il manque une date ou une heure.');
  const duree = enMinutes(champ('au').value, a) - enMinutes(champ('du').value, de);
  if (duree < 0 || (duree === 0 && !champ('journee').checked)) return erreurSaisie('La fin doit être après le début.');
  const repete = champ('rythme').hidden ? '' : champ('repete').value;
  if (repete && champ('jusque').value && champ('jusque').value < champ('du').value) return erreurSaisie('La répétition finit avant de commencer.');
  envoyer({
    action: ouvert.v ? 'modifier' : 'creer', id: ouvert.id, v: ouvert.v,
    signe: ouvert.signe, titre: champ('titre').value, prenoms: seul && !ouvert.seul ? [] : [...choisis], journee: champ('journee').checked,
    debut: champ('du').value + ' ' + de, fin: champ('au').value + ' ' + a, lieu: champ('lieu').value,
    ...(repete && { repete, jusque: champ('jusque').value }), portee: ouvert.portee || undefined,
  });
}

async function envoyer(demande) {
  erreurSaisie('');
  occupe(true);
  const fini = patienter($('saisie'), ECRITURE, 0);
  let recu;
  try {
    // Texte simple : le navigateur l'envoie sans demande préalable, qu'Apps Script ne sait pas traiter.
    const reponse = await fetch(SOURCE, { method: 'POST', body: JSON.stringify({ cle, ...demande, titre: etiqueter(demande), signe: undefined, prenoms: [] }), credentials: 'omit', signal: AbortSignal.timeout(45000) });
    recu = await reponse.json();
  } catch { /* pas de réseau, ou réponse illisible : recu reste vide */ }
  occupe(false);
  if (!recu || !recu.ok) fini();
  if (!recu) return erreurSaisie('Pas de réponse. Réessaie dans un instant : il ne sera pas en double.');
  if (recu.erreur === 'lien') { $('saisie').close(); return demander('Ce lien ne marche plus. Demande le nouveau.'); }
  if (recu.donnees) {
    ecritures++;
    recu.donnees = recevoir(recu.donnees);
  }
  if (recu.ok) {
    $('saisie').close();
    fini(demande.action === 'supprimer' ? 'C\u2019est supprimé !' : 'C\u2019est noté !');
    return retrouver(demande);
  }
  if (recu.erreur === 'absent') return erreurSaisie('Quelqu\u2019un l\u2019a supprimé entre-temps.');
  if (recu.erreur === 'conflit') {
    const actuel = [...recu.donnees.deplacements, ...recu.donnees.jours.flatMap(j => j.evenements)].find(e => e.id === demande.id);
    if (!actuel) return erreurSaisie('Quelqu\u2019un l\u2019a changé entre-temps. Ferme et rouvre-le.');
    ouvert.v = actuel.v;
    suppression(false);
    const debut = typeof actuel.debut === 'number' ? enTexte(actuel.debut) : actuel.debut;
    return erreurSaisie('Quelqu\u2019un vient de le changer : « ' + actuel.titre + ' », ' + enBref(debut) + (actuel.journee ? '' : ', ' + heure(debut)) + '. Enregistre encore pour garder ta version.');
  }
  erreurSaisie(recu.message || 'L\u2019agenda n\u2019a pas répondu. Réessaie dans un instant.');
}

/** Après l'enregistrement : on va au bon jour, et le rendez-vous s'éclaire un instant. */
function retrouver(demande) {
  if (demande.action === 'supprimer') return dire('Supprimé.');
  if (demande.signe !== '🧹' && !concerne(demande)) { filtre = null; dessiner(); }
  const jour = demande.debut.slice(0, 10);
  const li = document.querySelector('[data-jour="' + (jour < donnees.jours[0].date ? donnees.jours[0].date : jour) + '"]');
  const visible = li && demande.fin.slice(0, 10) >= donnees.jours[0].date;
  if (!visible) return dire('Enregistré, mais hors des dates affichées ici.');
  const place = li.getBoundingClientRect();
  if (place.top < bas() || place.bottom > innerHeight - 90) aller(li, li === document.querySelector('.jour'));
  const ligneNeuve = [...li.querySelectorAll('[data-id]')].find(b => b.dataset.id === demande.id || b.dataset.id.startsWith(demande.id + '_'));
  if (ligneNeuve) ligneNeuve.classList.add('neuf');
  dire('Enregistré.');
}

let silence = 0;
function dire(texte) {
  avis(texte);
  clearTimeout(silence);
  silence = setTimeout(() => { if ($('avis').textContent === texte) avis(''); }, 4000);
}

$('ajouter').onclick = nouveau;
$('rdv').onsubmit = e => { e.preventDefault(); enregistrer(); };
champ('annuler').onclick = () => $('saisie').close();
champ('titre').onchange = prendreEtiquettes;
champ('repete').onchange = rythme;
champ('une').onclick = () => porter('');
champ('toutes').onclick = () => porter('serie');
champ('journee').onchange = () => { journee(); mesurer(); };
champ('du').onchange = champ('de').onchange = decaler;
champ('au').onchange = champ('a').onchange = mesurer;
$('saisie').oncancel = e => { if ($('saisie').getAttribute('aria-busy') === 'true') e.preventDefault(); };

/** Demande le lien de la famille : premier lancement, ou lien remplacé. */
function demander(erreur) {
  partir();
  donnees = cle = null;
  memoire.oublier('cle');
  memoire.oublier('copie');
  avis('');
  history.replaceState(null, '', location.pathname);
  $('liste').replaceChildren();
  $('ajouter').hidden = $('inviter').hidden = $('filtrer').hidden = $('filtres').hidden = $('raccourcis').hidden = $('identite').hidden = true;
  if ($('qui').open) $('qui').close();
  $('erreur').textContent = erreur || '';
  $('erreur').hidden = !erreur;
  $('accueil').hidden = false;
  conseiller();
}

// ───────────── Qui utilise cet appareil ─────────────
// Un simple réglage, gardé ici : il ne donne aucun droit. Il ne part que pour dire à la famille qui a l'appli ouverte.

function identite() {
  $('identite').hidden = !moi;
  $('identite-nom').textContent = moi || '';
}

function choisirQui() {
  $('qui-liste').replaceChildren(...donnees.prenoms.map(p => {
    const b = el('button', '', p);
    b.type = 'button';
    b.style.setProperty('--c', couleur(p));
    b.setAttribute('aria-pressed', String(p === moi));
    b.onclick = () => jeSuis(p);
    return b;
  }));
  $('qui-autre').value = '';
  $('qui-erreur').textContent = '';
  $('qui').showModal();
  $('qui-titre').focus();
}

function jeSuis(p) {
  moi = p;
  memoire.garder('moi', p);
  $('qui').close();
  identite();
  dessiner();
  signaler();
}

$('identite-changer').onclick = choisirQui;
$('qui-formulaire').onsubmit = e => {
  e.preventDefault();
  const p = enPrenom($('qui-autre').value);
  if (p) jeSuis(memeNom(p, donnees.prenoms));
  else $('qui-erreur').textContent = 'Écris juste ton prénom.';
};

function demarrer(texte) {
  const trouvee = FORME_CLE.exec(texte || '');
  cle = trouvee ? trouvee[0].toLowerCase() : memoire.lire('cle');
  if (!cle) return demander('');
  if (memoire.lire('cle') !== cle) memoire.oublier('copie');
  memoire.garder('cle', cle);
  // La clé reste dans l'adresse : l'icône ajoutée à l'écran d'accueil l'emporte avec elle.
  if (!location.hash.includes(cle)) history.replaceState(null, '', '#cle=' + cle);
  $('accueil').hidden = true;
  const copie = memoire.lire('copie');
  let repris = false;
  if (copie && montrer(copie)) repris = reprendre();
  relire(repris); // après un changement de version, on a déjà vu les oiseaux
}

/** Envoie le lien de la famille : il ouvre l'agenda, et la personne n'a plus qu'à dire qui elle est. */
$('inviter').onclick = async () => {
  const url = location.origin + location.pathname + '#cle=' + cle;
  try {
    // Le lien est dans le texte : partagé à part, « Copier » sur iPhone peut ne donner que la phrase, sans le lien.
    if (navigator.share) return await navigator.share({ title: 'FamilyBrd', text: 'L\u2019agenda de la famille. Ouvre le lien et choisis ton prénom.\n' + url });
    await navigator.clipboard.writeText(url);
    dire('Lien copié : colle-le dans un message.');
  } catch (e) {
    if (e.name !== 'AbortError') dire('L\u2019envoi n\u2019a pas marché. Réessaie.'); // fermer la feuille de partage n'est pas une panne
  }
};

$('relire').onclick = () => { relire(); chercherVersion(); };
$('formulaire').onsubmit = e => {
  e.preventDefault();
  if (FORME_CLE.test($('collage').value)) demarrer($('collage').value);
  else { $('erreur').textContent = 'Ce texte ne contient pas le lien. Copie-le en entier.'; $('erreur').hidden = false; }
};
// Le texte des bandeaux reste visible sous l'en-tête pendant le défilement.
new ResizeObserver(() => document.documentElement.style.setProperty('--bas', $('entete').offsetHeight + 'px')).observe($('entete'));
addEventListener('hashchange', () => { if (FORME_CLE.test(location.hash) && !location.hash.includes(cle)) demarrer(location.hash); });
addEventListener('online', () => relire());

// L'appli se tient à jour seule : en y revenant, puis toutes les cinq minutes tant qu'elle est à l'écran.
function rafraichir(discret) {
  if (document.hidden) return;
  chercherVersion();
  if (!donnees) return;
  if (donnees.jours[0].date < aujourdhui()) montrer({ donnees }); // les jours passés s'en vont tout de suite
  else { affiche = null; situer(); }
  if (Date.now() - derniere > 60000) relire(discret);
}
document.addEventListener('visibilitychange', () => rafraichir());
setInterval(() => rafraichir(true), 5 * 60000);

// ───────────── Qui est dans l'appli en ce moment ─────────────
// L'appli se signale tant qu'elle est à l'écran et qu'on s'en sert. Le programme Apps Script oublie tout en moins d'une minute.

const PRESENCE = { rythme: 15000, repos: 5 * 60000 };
const appareil = [...crypto.getRandomValues(new Uint8Array(8))].map(n => n.toString(16).padStart(2, '0')).join(''); // change à chaque ouverture
let signale = false, signalEnCours = false, dernierGeste = Date.now();
const message = fini => JSON.stringify({ cle, action: 'presence', appareil, nom: moi, fini });

function montrerPresents(noms) {
  const autres = noms.filter(p => typeof p === 'string' && p !== moi), place = autres.length > 2 ? 1 : 2;
  $('presents').hidden = !autres.length;
  $('presents').replaceChildren(...autres.slice(0, place).map(p => {
    const rond = el('span', 'present', sigle(p));
    rond.style.setProperty('--c', couleur(p));
    return rond;
  }), ...(autres.length > place ? [el('span', 'present plus', '+' + (autres.length - place))] : []));
  // Pas la place pour le titre : juste leur nombre.
  if (autres.length > 1 && $('titre').scrollWidth > $('titre').clientWidth) $('presents').replaceChildren(el('span', 'present nombre', String(autres.length)));
  const texte = 'Dans l\u2019appli en ce moment : ' + [...autres, 'toi'].join(', ').replace(/, toi$/, ' et toi') + '.';
  $('presents').setAttribute('aria-label', texte);
  $('presents').onclick = () => dire(texte);
}

async function signaler() {
  if (signalEnCours || document.hidden || !cle || !moi || !donnees || !donnees.presence) return;
  if (Date.now() - dernierGeste > PRESENCE.repos) return partir(); // un écran oublié n'est pas quelqu'un
  signalEnCours = signale = true;
  try {
    const reponse = await fetch(SOURCE, { method: 'POST', body: message(false), credentials: 'omit', signal: AbortSignal.timeout(12000) });
    const recu = await reponse.json();
    if (signale && recu.presents) montrerPresents(recu.presents);
  } catch {
    montrerPresents([]); // sans réseau, on ne sait plus qui est là
  } finally {
    signalEnCours = false;
  }
}

function partir() {
  if (signale) navigator.sendBeacon(SOURCE, message(true));
  signale = false;
  montrerPresents([]);
}

setInterval(signaler, PRESENCE.rythme);
document.addEventListener('visibilitychange', () => { if (document.hidden) partir(); else { dernierGeste = Date.now(); signaler(); } });
addEventListener('pagehide', partir);
for (const geste of ['pointerdown', 'touchmove', 'wheel', 'keydown']) {
  addEventListener(geste, () => { dernierGeste = Date.now(); if (!signale) signaler(); }, { passive: true });
}

// ───────────── La promenade ─────────────
// De temps en temps, un ou deux oiseaux de la famille arrivent, se posent à côté du titre ou sur « Ajouter », font
// quelques pas et repartent. Ils ne prennent jamais une touche, et rien ne tourne entre deux passages.

const PROMENADE = { premiere: 5000, entre: [40000, 100000] };
const TAILLE = { l: 28, h: 25, pieds: 23.5 };
const sansMouvement = matchMedia('(prefers-reduced-motion: reduce)');
const entre = (a, b) => a + Math.random() * (b - a);
const pause = ms => new Promise(r => setTimeout(r, ms));

/** Où se poser : de « de » à « a », les pieds à la hauteur « y ». Jamais sur du texte. */
function perchoirs() {
  const texte = document.createRange();
  texte.selectNodeContents($('titre'));
  const titre = texte.getBoundingClientRect(), bouton = $('ajouter').getBoundingClientRect();
  const droite = ($('presents').hidden ? $('filtrer') : $('presents')).getBoundingClientRect().left; // pas sur les ronds des présents
  return [
    { de: titre.right + 10, a: droite - TAILLE.l, y: titre.bottom - 4 },
    { de: bouton.left + 14, a: bouton.right - 14 - TAILLE.l, y: bouton.top + 1 },
  ].filter(p => p.y > 0 && p.a - p.de > 30);
}

/** Un trajet courbe entre deux points, en battant des ailes. */
function voler(o, de, vers, duree) {
  const haut = { x: (de.x + vers.x) / 2, y: Math.min(de.y, vers.y) - entre(10, 50) }, pas = 14;
  o.sens(vers.x >= de.x);
  o.boite.classList.add('vole');
  return o.boite.animate(Array.from({ length: pas + 1 }, (_, i) => {
    const t = i / pas, u = 1 - t, ondule = Math.sin(t * Math.PI * 5) * 5 * u * t * 4;
    return { transform: 'translate(' + (u * u * de.x + 2 * u * t * haut.x + t * t * vers.x) + 'px,' + (u * u * de.y + 2 * u * t * haut.y + t * t * vers.y + ondule) + 'px)' };
  }), { duration: duree, easing: 'ease-out', fill: 'forwards' }).finished.then(() => o.boite.classList.remove('vole'));
}

function sautiller(o, de, vers) {
  o.sens(vers.x >= de.x);
  const place = (x, y) => 'translate(' + x + 'px,' + y + 'px)';
  return o.boite.animate([{ transform: place(de.x, de.y) }, { transform: place((de.x + vers.x) / 2, de.y - 6) }, { transform: place(vers.x, vers.y) }],
    { duration: 240, easing: 'ease-in-out', fill: 'forwards' }).finished;
}

async function passage(ciel, perchoir, teinte) {
  const boite = el('div', 'promeneur'), dessin = oiseau(teinte);
  boite.append(dessin);
  const o = { boite, sens: droite => dessin.classList.toggle('demi-tour', !droite) };
  const dehors = () => ({ x: Math.random() < .5 ? -40 : innerWidth + 12, y: entre(.08, .5) * innerHeight });
  let ici = { x: entre(perchoir.de, perchoir.a), y: perchoir.y - TAILLE.pieds };
  const depart = dehors();
  boite.style.transform = 'translate(' + depart.x + 'px,' + depart.y + 'px)';
  ciel.append(boite);
  await voler(o, depart, ici, entre(1900, 2600));
  for (let tour = 0; tour < 3; tour++) {
    await pause(entre(500, 1500));
    const cote = ici.x - perchoir.de < 12 ? 1 : perchoir.a - ici.x < 12 ? -1 : Math.random() < .5 ? 1 : -1;
    for (let n = Math.round(entre(2, 5)); n; n--) {
      const la = { x: ici.x + cote * 9, y: ici.y };
      if (la.x < perchoir.de || la.x > perchoir.a) break;
      await sautiller(o, ici, la);
      ici = la;
      await pause(90);
    }
  }
  await pause(entre(600, 1600));
  await voler(o, ici, { ...dehors(), y: -40 }, entre(1500, 2100));
}

async function promener() {
  let suivante = 10000; // ce n'est pas le moment : on repasse bientôt
  if (donnees && !document.hidden && !sansMouvement.matches && !document.querySelector('dialog[open], .patience')) {
    const ciel = el('div', 'promenade'), teintes = personnes().map(couleur).sort(() => Math.random() - .5);
    const places = perchoirs().sort(() => Math.random() - .5).slice(0, Math.random() < .35 ? 2 : 1);
    ciel.setAttribute('aria-hidden', 'true');
    document.body.append(ciel);
    try {
      await Promise.all(places.map((p, i) => pause(i * 700).then(() => passage(ciel, p, teintes[i % teintes.length] || 'var(--g9)'))));
    } finally {
      ciel.remove();
    }
    suivante = entre(...PROMENADE.entre);
  }
  setTimeout(promener, suivante);
}
setTimeout(promener, PROMENADE.premiere);

// ───────────── Installation ─────────────

const installee = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const iphone = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let invite = null;

// Sur iPhone, l'icône de l'écran d'accueil a sa propre mémoire : elle doit emporter l'adresse complète, clé comprise.
// Le manifeste imposerait l'adresse sans clé : on le retire, les balises « apple- » de la page suffisent.
if (iphone) document.querySelector('link[rel="manifest"]').remove();

// L'astuce attend que l'agenda soit ouvert : installée trop tôt, l'appli ne connaîtrait pas le lien.
let conseil = iphone ? 'Pour l\u2019installer : Partager, puis « Sur l\u2019écran d\u2019accueil ».' : '';
function conseiller() {
  $('astuce').hidden = installee || !conseil || !donnees || Boolean(memoire.lire('astuce'));
  $('astuce-texte').textContent = conseil;
  $('installer').hidden = !invite;
}
addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  invite = e;
  conseil = 'Installe l\u2019agenda sur cet appareil.';
  conseiller();
});
$('installer').onclick = () => { if (invite) invite.prompt(); $('astuce').hidden = true; };
$('fermer').onclick = () => { memoire.garder('astuce', true); $('astuce').hidden = true; };

// ───────────── Nouvelle version de l'appli ─────────────
// Elle s'installe à côté, puis la page se recharge : au même endroit, et jamais pendant une saisie.

const CALME = 3000; // on ne recharge pas sous le doigt
let installation = null; // le service worker, qui sait chercher une nouvelle version
let prete = false; // une nouvelle version attend le bon moment
let geste = -CALME;
let essai = 0;
const SPECTACLE = 1800; // les oiseaux restent au moins ce temps-là avant le rechargement
let leve = null; // l'heure où ils sont apparus

function chercherVersion() { if (installation) installation.update().catch(() => { /* hors ligne : au prochain retour */ }); }

function changerDeVersion() {
  clearTimeout(essai);
  if (!prete || document.querySelector('dialog[open]') || $('collage').value) return;
  const enScene = leve !== null && document.querySelector('.patience');
  const reste = (enScene ? leve + SPECTACLE : geste + CALME) - performance.now();
  if (reste > 0) { essai = setTimeout(changerDeVersion, reste); return; }
  prete = false;
  const li = scrollY > 0 && [...document.querySelectorAll('.jour')].find(x => x.getBoundingClientRect().bottom > bas());
  try {
    sessionStorage.setItem('agenda.reprise', JSON.stringify({ filtre, jour: li ? li.dataset.jour : null, ecart: li ? li.getBoundingClientRect().top - bas() : 0 }));
  } catch { /* on repartira d'aujourd'hui */ }
  location.reload();
}

/** Après le changement de version : le même filtre et le même jour en haut de l'écran. */
function reprendre() {
  let avant = null;
  try { avant = JSON.parse(sessionStorage.getItem('agenda.reprise')); sessionStorage.removeItem('agenda.reprise'); } catch { /* rien à reprendre */ }
  if (!avant) return false;
  history.scrollRestoration = 'manual';
  if (avant.filtre === INCONNU || personnes().includes(avant.filtre)) { filtre = avant.filtre; dessiner(); }
  const li = avant.jour && document.querySelector('.jour[data-jour="' + avant.jour + '"]');
  if (li) scrollTo(0, scrollY + li.getBoundingClientRect().top - bas() - avant.ecart);
  return true;
}

['pointerdown', 'touchmove', 'scroll', 'keydown'].forEach(nom => addEventListener(nom, () => { geste = performance.now(); }, { passive: true }));
document.querySelectorAll('dialog').forEach(d => d.addEventListener('close', () => { geste = performance.now(); changerDeVersion(); }));

if ('serviceWorker' in navigator) {
  let dejaLa = Boolean(navigator.serviceWorker.controller); // faux à la toute première visite : rien à recharger
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    prete = dejaLa;
    dejaLa = true;
    changerDeVersion();
  });
  navigator.serviceWorker.register('sw.js').then(r => {
    installation = r;
    r.addEventListener('updatefound', () => {
      const venue = r.installing;
      if (!venue || !navigator.serviceWorker.controller || !donnees) return;
      const fini = patienter(document.body, ['L\u2019appli fait peau neuve…'], 0);
      leve = performance.now();
      // Installée, la page se recharge et les emporte ; si une fiche est ouverte, elle attend sans eux.
      venue.addEventListener('statechange', () => { if (venue.state === 'redundant') { leve = null; fini(); } });
    });
  }).catch(() => { /* l'appli marche sans, mais pas hors ligne */ });
}

moi = memoire.lire('moi');
demarrer(location.hash);
