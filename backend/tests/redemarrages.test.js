// SPDX-License-Identifier: AGPL-3.0-or-later
// Colonne `redemarrages` des exports : arrivées sur le premier bloc vu, moins 1.

import { describe, it, expect } from 'vitest'
import { createRequire } from 'module'

const require = createRequire(import.meta.url)
const { redemarragesParParticipant } = require('../src/lib/redemarrages')

const v = (participantId, blockId, minute) => ({ participantId, blockId, visitedAt: new Date(2026, 11, 7, 10, minute) })

describe('redemarragesParParticipant', () => {
  it('passation d’une traite : 0', () => {
    expect(redemarragesParParticipant([v('A', 'b1', 0), v('A', 'b2', 3), v('A', 'fin', 9)])).toEqual({ A: 0 })
  })

  it('page rechargée deux fois : 2', () => {
    const visites = [v('B', 'b1', 0), v('B', 'b2', 2), v('B', 'b1', 4), v('B', 'b1', 5), v('B', 'b2', 7)]
    expect(redemarragesParParticipant(visites)).toEqual({ B: 2 })
  })

  it('premier bloc = le premier vu, quel que soit l’ordre reçu (ordre des blocs tiré au sort)', () => {
    const visites = [v('C', 'b1', 5), v('C', 'b2', 0), v('C', 'b2', 8)]
    expect(redemarragesParParticipant(visites)).toEqual({ C: 1 })
  })

  it('plusieurs participants, et aucune visite : rien', () => {
    expect(redemarragesParParticipant([v('D', 'b1', 0), v('E', 'b1', 1), v('E', 'b1', 2)])).toEqual({ D: 0, E: 1 })
    expect(redemarragesParParticipant([])).toEqual({})
  })
})

describe('blocsDesRedemarrages', () => {
  const { blocsDesRedemarrages } = require('../src/lib/redemarrages')

  it('passation d’une traite : aucun bloc', () => {
    expect(blocsDesRedemarrages([v('A', 'b1', 0), v('A', 'b2', 3)])).toEqual({ A: [] })
  })

  it('dernier bloc affiché avant chaque retour au début', () => {
    const visites = [v('B', 'b1', 0), v('B', 'b2', 2), v('B', 'b3', 3), v('B', 'b1', 4), v('B', 'b1', 5), v('B', 'b2', 7)]
    expect(blocsDesRedemarrages(visites)).toEqual({ B: ['b3', 'b1'] })
  })

  it('ordre reçu quelconque', () => {
    expect(blocsDesRedemarrages([v('C', 'b1', 5), v('C', 'b2', 0), v('C', 'b2', 8)])).toEqual({ C: ['b1'] })
  })
})
