// Style léger des textes du préenregistrement : **gras**, *italique*,
// __souligné__ et listes (lignes commençant par « - » ou « • »).
//
// Le texte reste enregistré tel quel (texte brut, sans HTML) ; l'affichage
// passe par des éléments React, jamais par du HTML injecté. Les marques ne
// comptent que collées à un mot (« 2*3*4 » reste tel quel).
// Même analyse côté serveur, pour le PDF : backend/src/lib/styleLeger.js
// (à garder identique).

const MARQUES = [
  { re: /\*\*(?=\S)(.+?)(?<=\S)\*\*(?!\*)/u, style: 'gras' },
  { re: /(?<![\p{L}\p{N}_])__(?=\S)(.+?)(?<=\S)__(?![\p{L}\p{N}_])/u, style: 'souligne' },
  { re: /(?<![\p{L}\p{N}*])\*(?=[^\s*])(.+?)(?<=[^\s*])\*(?![\p{L}\p{N}*])/u, style: 'italique' },
]
const PUCE = /^\s*[-•]\s+/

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

export function analyserStyle(texte) {
  return String(texte ?? '').replace(/\r\n?/g, '\n').split('\n').map((ligne) => {
    if (!ligne.trim()) return { vide: true }
    const puce = PUCE.test(ligne)
    return { puce, morceaux: morceaux(puce ? ligne.replace(PUCE, '') : ligne) }
  })
}

function Morceaux({ liste }) {
  return liste.map((m, i) => {
    let el = m.texte
    if (m.souligne) el = <u>{el}</u>
    if (m.italique) el = <em>{el}</em>
    if (m.gras) el = <strong>{el}</strong>
    return <span key={i}>{el}</span>
  })
}

// Affiche un texte avec son style. Les lignes à puce qui se suivent forment
// une liste ; une ligne vide sépare les paragraphes.
export function TexteStyle({ texte, style }) {
  const lignes = analyserStyle(texte)
  const blocs = []
  for (const l of lignes) {
    const dernier = blocs[blocs.length - 1]
    if (l.vide) { blocs.push({ vide: true }); continue }
    if (l.puce) {
      if (dernier?.liste) dernier.liste.push(l.morceaux)
      else blocs.push({ liste: [l.morceaux] })
    } else {
      blocs.push({ ligne: l.morceaux })
    }
  }
  return (
    <div style={{ lineHeight: 1.6, ...style }}>
      {blocs.map((b, i) => {
        if (b.vide) return <div key={i} style={{ height: '0.8em' }} />
        if (b.liste) return <ul key={i} style={{ margin: '2px 0', paddingLeft: 20 }}>{b.liste.map((m, j) => <li key={j}><Morceaux liste={m} /></li>)}</ul>
        return <div key={i} style={{ whiteSpace: 'pre-wrap' }}><Morceaux liste={b.ligne} /></div>
      })}
    </div>
  )
}
