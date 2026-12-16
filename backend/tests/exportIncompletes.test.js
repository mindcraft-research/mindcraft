// SPDX-License-Identifier: AGPL-3.0-or-later
// Export CSV des questionnaires : avec « Uniquement les participants ayant
// terminé » décoché, les passations en cours ou abandonnées figurent dans le
// fichier, même sans aucune réponse enregistrée (un bloc n'envoie ses réponses
// qu'à sa fin). Cochée (?completed=1), seules les terminées restent.
// Test d'intégration : backend lancé sur le port 3002 (comme tests/acces.test.js).

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { createHmac } from 'crypto'
import { PrismaClient } from '@prisma/client'
import dotenv from 'dotenv'

if (!process.env.JWT_SECRET) dotenv.config({ quiet: true })

const BASE = 'http://localhost:3002'
const prisma = new PrismaClient()
const NOM = `exportinc${Date.now()}`
const ids = {}
let jeton

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
function signer(u) {
  const t = Math.floor(Date.now() / 1000)
  const corps = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ id: u.id, username: u.username, email: u.email, typ: 'access', iat: t, exp: t + 600 })}`
  return `${corps}.${createHmac('sha256', process.env.JWT_SECRET).update(corps).digest('base64url')}`
}
const csv = async (options = '') => (await fetch(`${BASE}/api/studies/${ids.etude}/export/csv${options}`, { headers: { Authorization: `Bearer ${jeton}` } })).text()
const lignes = (t) => t.split('\n').slice(1).map((l) => l.split(',').slice(0, 2).join(','))

describe('Export CSV : passations incomplètes', () => {
  beforeAll(async () => {
    const u = await prisma.user.create({ data: { username: NOM, email: `${NOM}@test.com`, password: 'x', emailVerified: true } })
    jeton = signer(u)
    const projet = await prisma.project.create({ data: { name: NOM, ownerId: u.id } })
    const etude = await prisma.study.create({ data: { name: NOM, projectId: projet.id, status: 'COLLECTING' } })
    const b1 = await prisma.block.create({ data: { type: 'QUESTION', order: 0, settings: {}, studyId: etude.id, questions: { create: [{ code: 'Q1', type: 'TEXT', text: 'Q1', order: 0, settings: {} }] } } })
    const b2 = await prisma.block.create({ data: { type: 'QUESTION', order: 1, settings: {}, studyId: etude.id, questions: { create: [{ code: 'Q2', type: 'TEXT', text: 'Q2', order: 0, settings: {} }] } } })
    const session = (suffixe, status) => ({ studyId: etude.id, participantId: `${NOM}${suffixe}`, status, counterbalanceIndex: 0, blockOrder: [b1.id, b2.id] })
    await prisma.participantSession.createMany({ data: [
      session('a', 'COMPLETED'),
      session('b', 'IN_PROGRESS'), // a répondu au 1er bloc, s'est arrêté·e au 2e
      session('c', 'IN_PROGRESS'), // s'est arrêté·e dans le 1er bloc : aucune réponse
      session('d', 'ABANDONED'),
    ] })
    await prisma.questionResponse.createMany({ data: [
      { participantId: `${NOM}a`, studyId: etude.id, blockId: b1.id, questionCode: 'Q1', value: 'oui' },
      { participantId: `${NOM}a`, studyId: etude.id, blockId: b2.id, questionCode: 'Q2', value: 'non' },
      { participantId: `${NOM}b`, studyId: etude.id, blockId: b1.id, questionCode: 'Q1', value: 'peut-etre' },
    ] })
    // b a rechargé la page une fois : deux arrivées sur le 1er bloc.
    await prisma.pageVisit.createMany({ data: [
      { participantId: `${NOM}a`, studyId: etude.id, blockId: b1.id, visitedAt: new Date(Date.now() - 60000) },
      { participantId: `${NOM}a`, studyId: etude.id, blockId: b2.id, visitedAt: new Date(Date.now() - 30000) },
      { participantId: `${NOM}b`, studyId: etude.id, blockId: b1.id, visitedAt: new Date(Date.now() - 50000) },
      { participantId: `${NOM}b`, studyId: etude.id, blockId: b2.id, visitedAt: new Date(Date.now() - 40000) },
      { participantId: `${NOM}b`, studyId: etude.id, blockId: b1.id, visitedAt: new Date(Date.now() - 20000) },
    ] })
    Object.assign(ids, { projet: projet.id, etude: etude.id })
  })
  afterAll(async () => {
    await prisma.study.deleteMany({ where: { projectId: ids.projet } })
    await prisma.project.deleteMany({ where: { name: NOM } })
    await prisma.user.deleteMany({ where: { username: NOM } })
    await prisma.$disconnect()
  })

  it('option décochée : toutes les passations, même sans réponse', async () => {
    const t = await csv()
    expect(lignes(t)).toEqual([`${NOM}a,COMPLETED`, `${NOM}b,IN_PROGRESS`, `${NOM}c,IN_PROGRESS`, `${NOM}d,ABANDONED`])
    expect(t).toContain('peut-etre')
  })

  it('avant-dernière colonne « redemarrages » : 0, 1, ou vide sans page affichée', async () => {
    const t = await csv()
    const [entete, ...rangs] = t.split('\n')
    expect(entete.split(',').slice(-2)).toEqual(['redemarrages', 'redemarrage_blocs'])
    expect(rangs.map((l) => l.split(',').at(-2))).toEqual(['0', '1', '', ''])
    // Bloc du redémarrage : seulement pour la passation redémarrée.
    const blocs = rangs.map((l) => l.split(',').at(-1))
    expect(blocs[0]).toBe('')
    expect(blocs[1]).not.toBe('')
    expect(blocs.slice(2)).toEqual(['', ''])
  })

  it('option cochée : seulement les passations terminées', async () => {
    const t = await csv('?completed=1')
    expect(lignes(t)).toEqual([`${NOM}a,COMPLETED`])
    expect(t).not.toContain('peut-etre')
  })
})
