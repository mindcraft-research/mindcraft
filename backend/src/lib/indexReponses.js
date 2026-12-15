// SPDX-License-Identifier: AGPL-3.0-or-later
// ─── RÉPONSES D'UN PARTICIPANT, POUR LES EXPORTS ─────────────────────────────
//
// Les exports « une ligne par participant » (CSV questionnaires, onglet
// Questions des classeurs) cherchent, pour chaque case, la réponse d'un
// participant à une colonne. Avant, chaque case parcourait TOUTES les réponses
// de l'étude (participants × colonnes × réponses) : sur une grosse étude,
// l'export prenait des dizaines de secondes, et le classeur Excel dépassait le
// temps d'attente du serveur (« erreur de serveur »).
//
// Ici, les réponses sont rangées une seule fois, puis retrouvées directement.
// Même résultat qu'avant : la PREMIÈRE réponse dans l'ordre reçu (réponses
// triées par participant puis date d'enregistrement), filtrée par bloc
// seulement quand la colonne en a un (code présent dans plusieurs blocs).
//
// Entrée : réponses [{ participantId, questionCode, blockId, ... }].
// Sortie : (participantId, colonne { questionCode, blockId? }) → réponse ou undefined.

function indexerReponses(reponses) {
  const parCode = new Map()      // participant + code
  const parCodeBloc = new Map()  // participant + code + bloc
  for (const r of reponses) {
    const k = `${r.participantId}\u0000${r.questionCode}`
    if (!parCode.has(k)) parCode.set(k, r)
    const kb = `${k}\u0000${r.blockId}`
    if (!parCodeBloc.has(kb)) parCodeBloc.set(kb, r)
  }
  return (pid, col) => col.blockId
    ? parCodeBloc.get(`${pid}\u0000${col.questionCode}\u0000${col.blockId}`)
    : parCode.get(`${pid}\u0000${col.questionCode}`)
}

module.exports = { indexerReponses }
