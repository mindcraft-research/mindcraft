// SPDX-License-Identifier: AGPL-3.0-or-later
// Recherche des réponses pour les exports : même résultat que l'ancienne
// recherche case par case, en une fraction du temps.

import { describe, it, expect } from 'vitest'
import { createRequire } from 'module'

const require = createRequire(import.meta.url)
const { indexerReponses } = require('../src/lib/indexReponses')

// Ancienne recherche, gardée ici comme référence.
const ancienne = (reponses) => (pid, col) => reponses.find((r) => r.participantId === pid && r.questionCode === col.questionCode && (!col.blockId || r.blockId === col.blockId))

const reponses = [
  { id: 1, participantId: 'A', questionCode: 'age', blockId: 'b1', value: '24' },
  { id: 2, participantId: 'A', questionCode: 'age', blockId: 'b1', value: '25' },     // doublon plus récent
  { id: 3, participantId: 'A', questionCode: 'humeur', blockId: 'b1', value: 'calme' },
  { id: 4, participantId: 'A', questionCode: 'humeur', blockId: 'b2', value: 'agacée' }, // même code, autre bloc
  { id: 5, participantId: 'B', questionCode: 'age', blockId: 'b1', value: '31' },
]

describe('indexerReponses', () => {
  it('donne la même réponse que l’ancienne recherche', () => {
    const nouveau = indexerReponses(reponses)
    const ref = ancienne(reponses)
    const colonnes = [{ questionCode: 'age' }, { questionCode: 'humeur' }, { questionCode: 'humeur', blockId: 'b1' }, { questionCode: 'humeur', blockId: 'b2' }, { questionCode: 'absente' }]
    for (const pid of ['A', 'B', 'C']) for (const col of colonnes) expect(nouveau(pid, col)).toBe(ref(pid, col))
  })

  it('garde la première réponse enregistrée, et distingue les blocs', () => {
    const r = indexerReponses(reponses)
    expect(r('A', { questionCode: 'age' }).value).toBe('24')
    expect(r('A', { questionCode: 'humeur', blockId: 'b2' }).value).toBe('agacée')
    expect(r('B', { questionCode: 'humeur' })).toBeUndefined()
  })

  it('reste rapide sur une grosse étude (2 000 participants × 150 questions)', () => {
    const grosses = []
    for (let p = 0; p < 2000; p++) for (let q = 0; q < 150; q++) grosses.push({ participantId: `P${p}`, questionCode: `Q${q}`, blockId: 'b', value: q })
    const debut = Date.now()
    const r = indexerReponses(grosses)
    let n = 0
    for (let p = 0; p < 2000; p++) for (let q = 0; q < 150; q++) if (r(`P${p}`, { questionCode: `Q${q}` })) n++
    expect(n).toBe(300000)
    expect(Date.now() - debut).toBeLessThan(3000)
  })
})
