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

/** L'heure de la famille, même si le téléphone est dans un autre fuseau. */
const maintenant = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' }).format(new Date());

// Les instants arrivent en texte, « 2027-01-04 07:30 », à l'heure de la famille : on les compare tels quels.
const semaine = d => new Date(d.slice(0, 10) + 'T00:00Z').getUTCDay();
const enBref = d => JOURS[semaine(d)] + ' ' + Number(d.slice(8, 10)) + ' ' + COURTS[d.slice(5, 7) - 1].toLowerCase();
const heure = d => Number(d.slice(11, 13)) + '\u00a0h' + (d.slice(14) === '00' ? '' : '\u00a0' + d.slice(14));
const gardeA = t => donnees.gardes.find(g => g.debut <= t && g.fin > t);
const maisonDe = g => g ? (g.chezPapa ? 'papa' : 'maman') : 'sans';
const enDeplacement = jour => donnees.deplacements.filter(d => d.debut.slice(0, 10) <= jour && d.fin.slice(0, 10) >= jour);

// Le bandeau dit où en est la famille le jour affiché en haut de la liste ; pour aujourd'hui, à l'instant présent.
let affiche = null;
function bandeau(jour) {
  if (affiche === jour) return;
  affiche = jour;
  const auj = jour === donnees.jours[0].date;
  $('titre').textContent = auj
    ? 'Aujourd\u2019hui, ' + JOURS_LONGS[semaine(jour)].toLowerCase() + ' ' + Number(jour.slice(8)) + ' ' + COURTS[jour.slice(5, 7) - 1].toLowerCase()
    : JOURS_LONGS[semaine(jour)] + ' ' + Number(jour.slice(8)) + ' ' + MOIS[jour.slice(5, 7) - 1];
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

function filtres() {
  const zone = $('filtres');
  zone.replaceChildren(...[null, ...donnees.prenoms].map(p => {
    const b = el('button', '', p === null ? 'Tous' : p);
    b.type = 'button';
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

function carte(e) {
  const c = el('div', 'ev');
  c.append(el('div', 'h', e.horaire));
  const t = el('div', 't');
  e.prenoms.forEach((p, i) => {
    const s = el('span', 'qui', p);
    s.style.color = 'var(--p' + donnees.prenoms.indexOf(p) % 4 + ')';
    t.append(s, i < e.prenoms.length - 1 ? ', ' : ' ');
  });
  t.append(e.titre);
  c.append(t);
  if (e.lieu) c.append(el('div', 'l', e.lieu));
  return c;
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
  let veille = false; // en déplacement la veille : le second ruban traverse aussi les titres de mois

  donnees.jours.forEach((j, i) => {
    const [a, m, d] = j.date.split('-').map(Number);
    const voyages = enDeplacement(j.date);
    const route = voyages.length ? ' enroute' : '';
    const titreDeMois = moisCourant !== null && m !== moisCourant
      ? el('li', 'mois ' + maison + (veille && route)) : null;
    if (titreDeMois) {
      titreDeMois.append(el('div', 'bout'), el('div', 'voie'), el('p', '', MOIS[m - 1][0].toUpperCase() + MOIS[m - 1].slice(1) + ' ' + a));
      liste.append(titreDeMois);
    }

    const li = el('li', 'jour ' + maison + route + (i === 0 ? ' auj' : ''));
    li.dataset.jour = j.date;
    if (m !== moisCourant) (titreDeMois || li).dataset.mois = j.date.slice(0, 7);
    moisCourant = m;
    const quand = el('div', 'quand');
    quand.append(el('b', '', d), el('span', '', i === 0 ? 'auj.' : JOURS[new Date(Date.UTC(a, m - 1, d)).getUTCDay()]));
    const suite = el('div', 'suite');
    voyages.forEach(d => {
      const part = d.debut.slice(0, 10) === j.date, rentre = d.fin.slice(0, 10) === j.date;
      const moment = d.journee ? '' : ' à ' + heure(part ? d.debut : d.fin);
      const quoi = part === rentre ? 'en déplacement' + (d.lieu ? '\u00a0: ' + d.lieu : '')
        : part ? (d.lieu ? 'part pour ' + d.lieu : 'part en déplacement') + moment : 'rentre' + (moment || ' de déplacement');
      suite.append(el('div', 'etat', d.prenoms.join(', ') + ' ' + quoi));
    });
    const vus = j.evenements.filter(e => !filtre || !e.prenoms.length || e.prenoms.includes(filtre));
    if (vus.length) suite.append(...vus.map(carte)); else if (!voyages.length) suite.append(el('div', 'rien', 'Rien de prévu'));
    li.append(quand, el('div', 'voie'), suite);
    liste.append(li);

    const c = donnees.gardes.find(g => g.debut.slice(0, 10) === j.date);
    if (c) {
      maison = maisonDe(c);
      const encore = route && voyages.some(d => d.fin.slice(0, 10) > j.date) ? ' enroute' : '';
      const b = el('li', 'bascule ' + maison + encore);
      b.append(el('div', 'bout', heure(c.debut)), el('div', 'voie'), el('p', '', 'Enfants chez ' + (c.chezPapa ? 'Papa' : 'Maman')));
      liste.append(b);
    }
    veille = Boolean(route);
  });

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

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { /* l'appli marche sans, mais pas hors ligne */ });

demarrer(location.hash);
