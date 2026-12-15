// SPDX-License-Identifier: AGPL-3.0-or-later
// ─── REDÉMARRAGES D'UNE PASSATION ────────────────────────────────────────────
//
// Une personne qui recharge la page de l'étude (ou rouvre le lien dans le même
// navigateur) garde son identifiant et sa condition, mais recommence l'étude
// depuis le premier bloc. Ses premières réponses restent en base ; celles
// données après le redémarrage s'y ajoutent.
//
// Chaque arrivée sur un bloc est enregistrée (PageVisit). Le nombre de
// redémarrages = nombre d'arrivées sur le PREMIER bloc vu par la personne,
// moins 1. Colonne `redemarrages` des exports : 0 = passation d'une traite.
//
// Entrée : visites [{ participantId, blockId, visitedAt }] (ordre quelconque).
// Sortie : { participantId: nombre de redémarrages }.

function redemarragesParParticipant(visites) {
  const parPid = new Map()
  for (const v of visites) {
    if (!parPid.has(v.participantId)) parPid.set(v.participantId, [])
    parPid.get(v.participantId).push(v)
  }
  const resultat = {}
  for (const [pid, liste] of parPid) {
    liste.sort((a, b) => new Date(a.visitedAt) - new Date(b.visitedAt))
    const premierBloc = liste[0].blockId
    resultat[pid] = liste.filter((v) => v.blockId === premierBloc).length - 1
  }
  return resultat
}

module.exports = { redemarragesParParticipant }
