'use strict';

const $ = id => document.getElementById(id);
const JOURS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const JOURS_LONGS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
const COURTS = ['Janv.', 'Févr.', 'Mars', 'Avril', 'Mai', 'Juin', 'Juil.', 'Août', 'Sept.', 'Oct.', 'Nov.', 'Déc.'];
// L'agenda vit chez Google. Cette appli lit une copie par le programme Apps Script, avec la clé du lien de la famille.
// La clé n'est jamais dans ce code : elle arrive après le « # » du lien et reste sur l'appareil.
const SOURCE = 'https://script.google.com/macros/s/AKfycbyQWVEY64AI5BQm83IR-bGTsylJevTcG97zWerzkAsPLHf3aBXT4DaCmWn-TZOHO9iu/exec';
const FORME_CLE = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/i;

let donnees = null;
let filtre = null;

// Les textes de l'agenda passent toujours par textContent : jamais interprétés comme du HTML.
function el(balise, classe, texte) {
  const n = document.createElement(balise);
  if (classe) n.className = classe;
  if (texte !== undefined) n.textContent = texte;
  return n;
}

// ───────────── Bandeaux à droite ─────────────
// Ce qui dure plusieurs jours : les absences en jaune, les longs événements en clair. Dit une fois, pas répété chaque jour.

const LARGEUR = 46;

/** Un événement de plusieurs jours revient chaque jour dans les données : on réunit ces jours. */
function longs() {
  const vus = new Map();
  donnees.jours.forEach((j, i) => j.evenements.forEach(e => {
    if (e.maison || (filtre && e.prenoms.length && !e.prenoms.includes(filtre))) return;
    const nom = [e.debut, e.prenoms, e.titre].join('|');
    if (!vus.has(nom)) vus.set(nom, { de: i, a: i, jours: [] });
    const long = vus.get(nom);
    long.a = i;
    long.jours.push(e);
  }));
  return [...vus.values()].filter(l => {
    const matin = /^Jusqu.à (\d+)/.exec(l.jours[l.jours.length - 1].horaire);
    const uneNuit = l.a === l.de + 1 && matin && Number(matin[1]) <= 6; // un vol de nuit reste un rendez-vous
    return l.a > l.de && !uneNuit;
  });
}

/** Les bandeaux à dessiner, chacun avec sa colonne : le premier au bord, le suivant à côté s'ils se chevauchent. */
function bandeaux() {
  const premier = donnees.jours[0].date, n = donnees.jours.length, dernier = donnees.jours[n - 1].date;
  const rang = date => donnees.jours.findIndex(j => j.date === date);
  const absences = donnees.deplacements
    .map(d => ({ d, debut: d.debut.slice(0, 10), fin: d.fin.slice(0, 10) }))
    .filter(x => x.fin >= premier && x.debut <= dernier)
    .map(({ d, debut, fin }) => ({
      de: debut < premier ? 0 : rang(debut), a: fin > dernier ? n - 1 : rang(fin), absence: true,
      part: !d.journee && debut >= premier ? heure(d.debut) : '', rentre: !d.journee && fin <= dernier ? heure(d.fin) : '',
      prenoms: d.prenoms, texte: d.lieu || majuscule(d.etat || 'en déplacement'),
    }));
  const evenements = longs().map(l => ({
    de: l.de, a: l.a, jours: l.jours, prenoms: l.jours[0].prenoms, texte: l.jours[0].titre,
    part: (/^Dès (.+)/.exec(l.jours[0].horaire) || [])[1] || '',
    rentre: (/^Jusqu.à (.+)/.exec(l.jours[l.jours.length - 1].horaire) || [])[1] || '',
  }));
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
    // Un bandeau vertical étirerait la ligne.
    const bande = el('div', 'visite route');
    const horaire = b.part && b.rentre ? b.part + ' à ' + b.rentre : b.rentre ? 'retour ' + b.rentre : b.part ? 'dès ' + b.part : '';
    bande.append(ronds(b.prenoms), el('span', 'quoi', b.texte), el('span', 'h', horaire));
    lignes[de - 1].querySelector('.suite').prepend(bande);
    return;
  }
  const li = el('li', 'bande ' + (b.absence ? 'route' : 'long') + (b.part ? ' part' : '') + (b.rentre ? ' rentre' : ''));
  li.style.gridRow = de + ' / ' + (a + 1);
  li.style.marginRight = b.colonne * LARGEUR + 'px';
  if (b.part) li.append(el('span', 'depart', b.part));
  const colle = el('div', 'colle');
  const texte = el('span', 'texte', b.texte);
  colle.append(ronds(b.prenoms), texte);
  if (b.jours) {
    texte.style.maxHeight = Math.max(90, (b.a - b.de + 1) * 38 - (b.part ? 30 : 10) - (b.rentre ? 30 : 10) - 30 * b.prenoms.length - 6) + 'px';
    colle.tabIndex = 0;
    colle.setAttribute('role', 'button');
    li.onclick = () => ouvrir(b.jours[0], donnees.jours[b.a].date, b);
    li.onkeydown = t => { if (t.key === 'Enter' || t.key === ' ') { t.preventDefault(); li.onclick(); } };
  }
  li.append(colle);
  if (b.rentre) li.append(el('span', 'retour', b.rentre));
  $('liste').append(li);
  lignes.slice(de - 1, a).forEach(x => {
    x.style.paddingRight = Math.max(parseInt(x.style.paddingRight, 10) || 0, (b.colonne + 1) * LARGEUR + 2) + 'px';
  });
}

/** L'heure de la famille, même si le téléphone est dans un autre fuseau. */
const enTexte = date => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' }).format(date);
const maintenant = () => enTexte(new Date());

// Les instants arrivent en texte, « 2027-01-04 07:30 », à l'heure de la famille : on les compare tels quels.
const semaine = d => new Date(d.slice(0, 10) + 'T00:00Z').getUTCDay();
const quantieme = d => d.slice(8, 10) === '01' ? '1er' : String(Number(d.slice(8, 10)));
const enBref = d => JOURS[semaine(d)] + ' ' + quantieme(d) + ' ' + COURTS[d.slice(5, 7) - 1].toLowerCase();
const heure = d => Number(d.slice(11, 13)) + '\u00a0h' + (d.slice(14) === '00' ? '' : '\u00a0' + d.slice(14));
const gardeA = t => donnees.gardes.find(g => g.debut <= t && g.fin > t);
const majuscule = t => t[0].toUpperCase() + t.slice(1);
const maisonDe = g => g ? (g.chezPapa ? 'papa' : 'maman') : 'sans';
const enDeplacement = jour => donnees.deplacements.filter(d => d.debut.slice(0, 10) <= jour && d.fin.slice(0, 10) >= jour);

// Le bandeau dit où en est la famille le jour affiché en haut de la liste ; pour aujourd'hui, à l'instant présent.
let affiche = null;
function bandeau(jour) {
  if (affiche === jour) return;
  affiche = jour;
  const auj = jour === donnees.jours[0].date;
  $('titre').textContent = auj
    ? 'Aujourd\u2019hui, ' + JOURS_LONGS[semaine(jour)].toLowerCase() + ' ' + quantieme(jour) + ' ' + COURTS[jour.slice(5, 7) - 1].toLowerCase()
    : JOURS_LONGS[semaine(jour)] + ' ' + quantieme(jour) + ' ' + MOIS[jour.slice(5, 7) - 1];
  const tuile = (classe, gros, petit) => {
    const t = el('div', classe);
    t.append(el('b', '', gros), el('span', '', petit));
    return t;
  };
  const g = gardeA(auj ? maintenant() : jour + ' 12:00');
  const tuiles = [g ? tuile(maisonDe(g), 'Enfants chez ' + (g.chezPapa ? 'Papa' : 'Maman'), 'jusqu\u2019au ' + enBref(g.fin))
    : tuile('sans', 'Garde non renseignée', 'pour ce jour')];
  enDeplacement(jour).slice(0, 1).forEach(d => tuiles.push(
    tuile('route', d.prenoms.join(', ') + (d.lieu ? ' : ' + d.lieu : ''), 'de retour ' + enBref(d.fin))));
  $('etats').replaceChildren(...tuiles);
}

const couleur = p => 'var(--p' + donnees.prenoms.indexOf(p) % 4 + ')';

function filtres() {
  const zone = $('filtres');
  zone.replaceChildren(...[null, ...donnees.prenoms].map(p => {
    const b = el('button', '', p === null ? 'Tous' : p);
    b.type = 'button';
    if (p) b.style.setProperty('--c', couleur(p));
    b.setAttribute('aria-pressed', String(filtre === p));
    b.onclick = () => { filtre = p; dessiner(); };
    return b;
  }));
}

const bas = () => document.querySelector('header').getBoundingClientRect().bottom;
const debutsDeMois = () => [...document.querySelectorAll('[data-mois]')];

function raccourcis() {
  $('raccourcis').replaceChildren(...debutsDeMois().map((li, i) => {
    const m = li.dataset.mois;
    const b = el('button', '', COURTS[m.slice(5) - 1] + (i && m.endsWith('-01') ? ' ' + m.slice(0, 4) : ''));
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
  if (jour) bandeau(jour.dataset.jour);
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

/** La fiche complète d'un événement : heures de début et de fin, lieu. Avec un bandeau, « jour » est le dernier jour. */
function ouvrir(e, jour, bandeau) {
  const enLettres = d => JOURS_LONGS[semaine(d)].toLowerCase() + ' ' + quantieme(d) + ' ' + MOIS[d.slice(5, 7) - 1];
  $('fiche-titre').textContent = e.maison || e.titre;
  $('fiche-qui').textContent = e.maison ? e.titre + ', à la maison' : e.prenoms.length ? e.prenoms.join(', ') : 'Toute la famille';
  const quand = bandeau
    ? 'du ' + enLettres(enTexte(e.debut)) + (e.journee ? '' : ', ' + heure(enTexte(e.debut)) + ',') + ' au ' + enLettres(jour) + (bandeau.rentre ? ', ' + bandeau.rentre : '')
    : enLettres(jour) + (e.horaire === 'Journée' ? ', toute la journée' : ', ' + e.horaire.replace(/^[DJ]/, l => l.toLowerCase()));
  $('fiche-quand').textContent = majuscule(quand);
  $('fiche-lieu').textContent = e.lieu;
  $('fiche').showModal();
}

/** Un rond par personne, à sa couleur, avec ses trois lettres (réglées dans le programme, côté Google). */
function ronds(prenoms) {
  const zone = el('span', 'ronds');
  zone.append(...prenoms.map(p => {
    const rond = el('span', 'rond', (donnees.sigles || {})[p] || p.slice(0, 3).toUpperCase());
    rond.style.backgroundColor = couleur(p);
    rond.setAttribute('role', 'img');
    rond.setAttribute('aria-label', p);
    return rond;
  }));
  return zone;
}

/** Une ligne par événement : l'heure, qui, quoi. Le reste est dans la fiche. */
function ligne(e, jour) {
  const b = el('button', 'ev');
  b.type = 'button';
  b.onclick = () => ouvrir(e, jour);
  b.append(el('span', 'h', e.horaire.split(' à ')[0].replace(/^Dès /, '').replace(/^Jusqu.à /, '\u2192 ')));
  if (e.prenoms.length) b.append(ronds(e.prenoms));
  b.append(el('span', 't', e.titre));
  return b;
}

/** Quelqu'un vient à la maison : ni un rendez-vous, ni un membre de la famille, donc un style à part. */
function visite(e, jour) {
  const b = el('button', 'visite');
  b.type = 'button';
  b.onclick = () => ouvrir(e, jour);
  b.append(icone(/m[ée]nage/i.test(e.maison) ? BALAI : MAISON), el('span', 'quoi', e.titre), el('span', 'h', e.horaire.replace(/\d+ h( \d+)?/g, h => h.replace(/ /g, '\u00a0'))));
  return b;
}

$('fiche-fermer').onclick = () => $('fiche').close();
$('fiche').onclick = e => { if (e.target === $('fiche')) $('fiche').close(); };

/** Un titre par semaine, du lundi au dimanche. Les deux premières ont un nom, plus rapide à lire que des dates. */
function titreDeSemaine(i) {
  const du = donnees.jours[i].date;
  const reste = (7 - semaine(du)) % 7; // jours jusqu'au dimanche
  const au = new Date(Date.parse(du + 'T00:00Z') + reste * 864e5).toISOString().slice(0, 10);
  const memeMois = du.slice(0, 7) === au.slice(0, 7);
  const dates = du === au ? quantieme(du) + ' ' + MOIS[du.slice(5, 7) - 1]
    : quantieme(du) + (memeMois ? '' : ' ' + MOIS[du.slice(5, 7) - 1]) + ' au ' + quantieme(au) + ' ' + MOIS[au.slice(5, 7) - 1];
  const nom = i === 0 ? 'Cette semaine' : i <= 7 ? 'Semaine prochaine' : '';
  const li = el('li', 'semaine');
  const h = el('h2', '', nom || majuscule(dates));
  if (nom) h.append(el('span', '', dates));
  li.append(h);
  return li;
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

    const li = el('li', 'jour ' + maison + (i === 0 ? ' auj' : '') + (jour === 6 || jour === 0 ? ' we' : ''));
    li.dataset.jour = j.date;
    if (mois !== moisCourant) (titre || li).dataset.mois = mois;
    const quand = el('div', 'quand');
    const nom = el('span', 'nom', JOURS_LONGS[jour][0].toUpperCase());
    nom.setAttribute('role', 'img');
    nom.setAttribute('aria-label', JOURS_LONGS[jour]);
    quand.append(nom, el('b', '', Number(j.date.slice(8))));
    if (moisCourant && mois !== moisCourant) quand.append(el('span', 'mois', COURTS[mois.slice(5) - 1].toLowerCase()));
    moisCourant = mois;
    const suite = el('div', 'suite');
    const vus = j.evenements.filter(e => !aDroite.has(e)).filter(e => !filtre || !e.prenoms.length || e.prenoms.includes(filtre));
    suite.append(...vus.filter(e => e.maison).map(e => visite(e, j.date)), ...vus.filter(e => !e.maison).map(e => ligne(e, j.date)));
    li.append(quand, suite);
    poser(li);
    ligneDuJour[i] = lignes.length;

    const c = donnees.gardes.find(g => g.debut.slice(0, 10) === j.date);
    if (c) {
      maison = maisonDe(c);
      const b = el('li', 'bascule ' + maison + (jour === 6 || jour === 0 ? ' we' : ''));
      b.append(el('div', 'bout', heure(c.debut)), el('p', '', 'Enfants chez ' + (c.chezPapa ? 'Papa' : 'Maman')));
      poser(b);
    }
  });
  bandes.forEach(b => poserBandeau(b, lignes, ligneDuJour));

  const retrouve = jourVu && liste.querySelector('[data-jour="' + jourVu + '"]');
  if (retrouve) scrollTo(0, scrollY + retrouve.getBoundingClientRect().top - bas() - ecart);
  raccourcis();
}

// ───────────── Mémoire de l'appareil ─────────────

const memoire = {
  lire(nom) { try { return JSON.parse(localStorage.getItem('agenda.' + nom)); } catch { return null; } },
  garder(nom, valeur) { try { localStorage.setItem('agenda.' + nom, JSON.stringify(valeur)); } catch { /* mémoire pleine ou interdite */ } },
  oublier(nom) { try { localStorage.removeItem('agenda.' + nom); } catch { /* rien à oublier */ } },
};

// ───────────── Lecture de l'agenda ─────────────

let cle = null;
let derniere = 0;
let enCours = false;

/** Affiche une copie de l'agenda ; les jours passés depuis la lecture sont retirés. */
function montrer(copie) {
  const auj = maintenant().slice(0, 10);
  const jours = copie.donnees.jours.filter(j => j.date >= auj);
  if (!jours.length) return false;
  donnees = { ...copie.donnees, jours };
  $('ajouter').href = 'https://calendar.google.com/calendar/render?action=TEMPLATE&src=' + encodeURIComponent(donnees.agenda);
  $('ajouter').hidden = $('etats').hidden = $('filtres').hidden = $('raccourcis').hidden = false;
  $('accueil').hidden = true;
  conseiller();
  dessiner();
  return true;
}

function avis(texte) {
  $('avis').textContent = texte || '';
  $('avis').hidden = !texte;
}

async function relire() {
  if (enCours || !cle) return;
  enCours = true;
  $('relire').setAttribute('aria-busy', 'true');
  try {
    const reponse = await fetch(SOURCE + '?format=json&cle=' + encodeURIComponent(cle), { credentials: 'omit', cache: 'no-store' });
    const recu = await reponse.json();
    if (recu.erreur === 'lien') return demander('Ce lien ne marche plus. Demande le nouveau.');
    if (!recu.jours) throw new Error('Réponse inattendue');
    const copie = { le: maintenant(), donnees: recu };
    memoire.garder('copie', copie);
    derniere = Date.now();
    avis('');
    montrer(copie);
  } catch {
    const copie = memoire.lire('copie');
    const quand = copie && (copie.le.slice(0, 10) === maintenant().slice(0, 10) ? 'à ' + heure(copie.le) : enBref(copie.le) + ' à ' + heure(copie.le));
    avis(donnees ? 'Hors ligne. Dernière lecture ' + quand + '.' : 'Pas de connexion. Réessaie dans un instant.');
  } finally {
    enCours = false;
    $('relire').removeAttribute('aria-busy');
  }
}

/** Demande le lien de la famille : premier lancement, ou lien remplacé. */
function demander(erreur) {
  donnees = cle = null;
  memoire.oublier('cle');
  memoire.oublier('copie');
  avis('');
  $('titre').textContent = 'Agenda familial';
  history.replaceState(null, '', location.pathname);
  $('liste').replaceChildren();
  $('ajouter').hidden = $('etats').hidden = $('filtres').hidden = $('raccourcis').hidden = true;
  $('erreur').textContent = erreur || '';
  $('erreur').hidden = !erreur;
  $('accueil').hidden = false;
  conseiller();
}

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
  if (!copie || !montrer(copie)) $('titre').textContent = 'Lecture de l\u2019agenda…';
  relire();
}

$('relire').onclick = relire;
$('formulaire').onsubmit = e => {
  e.preventDefault();
  if (FORME_CLE.test($('collage').value)) demarrer($('collage').value);
  else { $('erreur').textContent = 'Ce texte ne contient pas le lien. Copie-le en entier.'; $('erreur').hidden = false; }
};
// Le texte des bandeaux reste visible sous l'en-tête pendant le défilement.
new ResizeObserver(() => document.documentElement.style.setProperty('--bas', $('entete').offsetHeight + 'px')).observe($('entete'));
addEventListener('hashchange', () => { if (FORME_CLE.test(location.hash) && !location.hash.includes(cle)) demarrer(location.hash); });
addEventListener('online', relire);

// En rouvrant l'appli : on enlève les jours passés tout de suite, puis on relit (au plus une fois par minute).
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !donnees) return;
  if (donnees.jours[0].date < maintenant().slice(0, 10)) montrer({ donnees });
  else { affiche = null; situer(); }
  if (Date.now() - derniere > 60000) relire();
});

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

if ('serviceWorker' in navigator) {
  // Une nouvelle version vient d'arriver : on l'affiche tout de suite, mais seulement si l'appli vient de s'ouvrir.
  let dejaLa = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (dejaLa && performance.now() < 15000 && !$('fiche').open) location.reload();
    dejaLa = true;
  });
  navigator.serviceWorker.register('sw.js').catch(() => { /* l'appli marche sans, mais pas hors ligne */ });
}

demarrer(location.hash);
