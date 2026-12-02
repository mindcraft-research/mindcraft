// SPDX-License-Identifier: AGPL-3.0-or-later
// Style léger des textes du préenregistrement : **gras**, *italique*,
// __souligné__ et listes (lignes commençant par « - » ou « • »).
//
// Le texte reste enregistré tel quel (texte brut, sans HTML) : l'empreinte
// du verrouillage ne change pas, et rien n'est interprété comme du code.
// Les marques ne comptent que collées à un mot (« 2*3*4 » reste tel quel).
// Même analyse côté interface : frontend/src/lib/styleLeger.js (à garder
// identique).

const MARQUES = [
  { re: /\*\*(?=\S)(.+?)(?<=\S)\*\*(?!\*)/u, style: 'gras' },
  { re: /(?<![\p{L}\p{N}_])__(?=\S)(.+?)(?<=\S)__(?![\p{L}\p{N}_])/u, style: 'souligne' },
  { re: /(?<![\p{L}\p{N}*])\*(?=[^\s*])(.+?)(?<=[^\s*])\*(?![\p{L}\p{N}*])/u, style: 'italique' },
]
const PUCE = /^\s*[-•]\s+/

// Découpe une ligne en morceaux { texte, gras, italique, souligne }.
function morceaux(texte, style = {}) {
  const sortie = []
  let reste = texte
  while (reste) {
    let premier = null
    for (const m of MARQUES) {
      const r = m.re.exec(reste)
      if (r && (!premier || r.index < premier.r.index)) premier = { r, m }
    }
    if (!premier) { sortie.push({ texte: reste, ...style }); break }
    const { r, m } = premier
    if (r.index > 0) sortie.push({ texte: reste.slice(0, r.index), ...style })
    sortie.push(...morceaux(r[1], { ...style, [m.style]: true }))
    reste = reste.slice(r.index + r[0].length)
  }
  return sortie
}

// Texte → lignes : { vide } ou { puce, morceaux }.
function analyserStyle(texte) {
  return String(texte ?? '').replace(/\r\n?/g, '\n').split('\n').map((ligne) => {
    if (!ligne.trim()) return { vide: true }
    const puce = PUCE.test(ligne)
    return { puce, morceaux: morceaux(puce ? ligne.replace(PUCE, '') : ligne) }
  })
}

module.exports = { analyserStyle }
