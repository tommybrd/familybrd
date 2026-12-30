// FamilyBrd, l'agenda de la famille en widget. À coller une seule fois dans l'app Scriptable.
const f = FileManager.local(), copie = f.joinPath(f.libraryDirectory(), 'familybrd-widget.js');
try {
  const r = new Request('https://tommybrd.github.io/familybrd/widget.js');
  r.timeoutInterval = 10;
  const t = await r.loadString();
  if (r.response.statusCode === 200 && t.startsWith('// FamilyBrd') && t.trimEnd().endsWith('};')) f.writeString(copie, t);
} catch { /* sans réseau, la version déjà là suffit */ }
if (f.fileExists(copie)) {
  const m = { exports: {} };
  new Function('module', f.readString(copie))(m);
  await m.exports();
} else {
  const w = new ListWidget();
  w.addText('Pas de connexion. FamilyBrd réessaiera tout seul.');
  Script.setWidget(w);
  Script.complete();
}
