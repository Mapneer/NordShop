'use strict';
// Mise en forme commune des boutons et des messages Telegram des bots NordShop.
// Couleurs (Bot API 9.4) : primary = bleu (à traiter), success = vert (valider), danger = rouge (refuser, supprimer).
// Les applications Telegram plus anciennes ignorent la couleur : les boutons restent utilisables.
const DANGER = /^(❌|🗑|☢)|^↩️ Annuler une|Refuser/u;
const PRIMARY = /à valider|à vérifier|^📦 (Préparer|Préparation|Démarrer)|^🚚|^➕|^🧩 Regroupements|^🛠️ Décisions/iu;
const SUCCESS = /^(✅|✔)/u;

function paint(button) {
  if (button.style) return button;
  const t = String(button.text || '');
  const style = DANGER.test(t) ? 'danger' : PRIMARY.test(t) ? 'primary' : SUCCESS.test(t) ? 'success' : '';
  return style ? { ...button, style } : button;
}

// Telegram n'écrit jamais un bouton sur deux lignes : les libellés longs sont raccourcis pour tenir à deux par ligne.
const RACCOURCIS = [
  [/^🔄 Actualiser (?:les |le )?(\S)(.*)$/u, (_, a, b) => `🔄 ${a.toUpperCase()}${b}`],
  [/Encaissements à vérifier/u, 'Encaissements'],
  [/Paiements à valider/u, 'Paiements'],
  [/Démarrer la préparation/u, 'Préparer'],
  [/Fiches? de livraison/u, 'Fiche'],
  [/Argent remis à/u, 'Remis à'],
  [/Annuler une opération/u, 'Annuler']
];
// Les cases à cocher des livraisons (s: et t:) restent seules : elles nomment la commande et le bot les lit ligne par ligne.
// Ceux de la tournée (T:v, T:o, T:r) et les noms à cocher (R:) aussi : le montant doit rester lisible en entier.
const seul = row => row.length === 1 && !/^(?:[st]:|T:(?:[vor]:|[dk]$)|R:)/.test(row[0].callback_data || '');

// Deux boutons qui se suivent, chacun seul sur sa ligne, passent sur la même ligne.
function arrange(rows) {
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    if (seul(rows[i]) && rows[i + 1] && seul(rows[i + 1])) out.push([rows[i][0], rows[++i][0]]);
    else out.push(rows[i]);
  }
  return out;
}

// Seulement sur les boutons sous les messages : le texte des boutons permanents est envoyé au bot, on n'y touche pas.
function raccourcir(button) {
  if (/^[st]:/.test(button.callback_data || '')) return button;
  const text = RACCOURCIS.reduce((t, [motif, court]) => t.replace(motif, court), String(button.text));
  return { ...button, text };
}

function mettreEnForme(markup) {
  if (!markup) return markup;
  const key = markup.inline_keyboard ? 'inline_keyboard' : markup.keyboard ? 'keyboard' : '';
  if (!key) return markup;
  let rows = markup[key].map(row => row.slice());
  if (key === 'keyboard' && rows.length > 1 && rows[0].length === 1) { // « Menu » et « Actualiser » sur la première ligne
    const last = rows[rows.length - 1];
    if (/Actualiser/.test(last[last.length - 1]?.text || '')) {
      rows[0].push(last.pop());
      if (!last.length) rows.pop();
    }
  }
  const court = key === 'inline_keyboard' ? raccourcir : b => b;
  return { ...markup, [key]: arrange(rows).map(row => row.map(b => court(paint(b)))) };
}

// ----- Disposition des messages : titre en gras, trait de séparation, fiches et montants mis en évidence -----
// S'applique à l'envoi seulement : le texte relu par les bots reste le même (aux gras et au trait près).
const TRAIT = '━━━━━━━━━━━━';
const VALEURS = /^(\s*)((?:Montant|Total)[^:<]{0,30}|Commande|Client) : (.+)$/;
const echapper = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function disposer(texte, dejaHtml) {
  const lignes = String(texte).split('\n');
  if (lignes.length < 3) return null; // messages courts : inchangés
  if (dejaHtml && !/^<b>[^\n]*<\/b>$/.test(lignes[0])) return null;
  let corps = lignes.slice(1);
  if (corps[0] === TRAIT) corps = corps.slice(1);
  while (corps[0] === '') corps = corps.slice(1);
  if (!dejaHtml) {
    corps = corps.map((brute, i) => {
      const l = echapper(brute);
      if (/^• /.test(l) && /^ {2}\S/.test(corps[i + 1] || '')) return `• <b>${l.slice(2)}</b>`;
      const v = VALEURS.exec(l);
      return v ? `${v[1]}${v[2]} : <b>${v[3]}</b>` : l;
    });
  }
  const titre = dejaHtml ? lignes[0] : `<b>${echapper(lignes[0])}</b>`;
  return [titre, TRAIT, ...corps].join('\n');
}

const CHAMPS = { sendMessage: 'text', editMessageText: 'text', editMessageCaption: 'caption', sendPhoto: 'caption', sendDocument: 'caption' };

function habiller(method, payload, form) {
  const champ = CHAMPS[method];
  if (form) { // envoi de fichier : la légende est dans le formulaire
    const legende = champ && form.get('caption');
    const html = form.get('parse_mode') === 'HTML';
    const texte = legende && String(legende).length <= 1000 ? disposer(legende, html) : null;
    if (texte) { form.set('caption', texte); form.set('parse_mode', 'HTML'); }
    const boutons = form.get('reply_markup');
    if (boutons) form.set('reply_markup', JSON.stringify(mettreEnForme(JSON.parse(boutons))));
    return payload;
  }
  if (!payload) return payload;
  const out = { ...payload };
  if (out.reply_markup) out.reply_markup = mettreEnForme(out.reply_markup);
  const brut = champ && out[champ];
  if (brut && !out.entities && (!out.parse_mode || out.parse_mode === 'HTML') && (champ === 'text' || brut.length <= 1000)) {
    const texte = disposer(brut, out.parse_mode === 'HTML');
    if (texte) { out[champ] = texte; out.parse_mode = 'HTML'; }
  }
  return out;
}

module.exports = { mettreEnForme, disposer, habiller };
