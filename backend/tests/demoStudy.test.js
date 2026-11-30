// SPDX-License-Identifier: AGPL-3.0-or-later
// Étude de démonstration (lib/createDemoStudy.js) : le modèle ne doit pas
// apporter de références vers l'étude d'où il a été exporté — en particulier
// settings._questionOrder, qui listait des IDs de questions d'une autre étude.
// L'ordre d'affichage voulu est porté par le champ `order` des questions.
// Test d'intégration : base de test (pas besoin du serveur).

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PrismaClient } from '@prisma/client'
import template from '../src/lib/demoStudyTemplate.json'
import { createDemoStudy } from '../src/lib/createDemoStudy.js'
import { supprimerPreregsDemo } from '../src/lib/demoStudyData.js'
import { structureEtude, referencesManquantes } from '../src/lib/structure.js'
import { empreintePrereg, manquants } from '../src/lib/prereg.js'
import { empreinteEtude, INCLUDE_ETUDE_COMPLETE } from '../src/lib/freeze.js'

const prisma = new PrismaClient()
const NOM = `demo${Date.now()}`
let user

describe('Étude de démonstration', () => {
  beforeAll(async () => {
    user = await prisma.user.create({ data: { username: NOM, email: `${NOM}@test.com`, password: 'x', emailVerified: true } })
  })
  afterAll(async () => {
    // Les préenregistrements verrouillés survivent à la suppression du compte.
    const etudes = (await prisma.study.findMany({ where: { project: { owner: { username: NOM } } }, select: { id: true } })).map((e) => e.id)
    await prisma.preregistration.deleteMany({ where: { studyId: { in: etudes } } })
    await prisma.user.deleteMany({ where: { username: NOM } })
    await prisma.$disconnect()
  })

  it('le modèle ne contient pas de _questionOrder, et les `order` de chaque bloc sont 0..n-1', () => {
    for (const b of template.blocks) {
      expect(b.settings || {}).not.toHaveProperty('_questionOrder')
      const ordres = (b.questions || []).map((q) => q.order).sort((x, y) => x - y)
      expect(ordres).toEqual(ordres.map((_, i) => i))
    }
  })

  it('l’ordre voulu des blocs « choix unique » et « spéciales » est respecté', () => {
    const codes = (nom) => template.blocks.find((b) => b.settings?.name === nom)
      .questions.slice().sort((a, b) => a.order - b.order).map((q) => q.code)
    expect(codes('Bloc questions "choix unique"')).toEqual(['ChoixUnique1', 'ChoixUnique2', 'ChoixUnique3', 'ChoixUnique4', 'ChoixUnique5', 'ChoixUnique6'])
    expect(codes('Bloc questions "spéciales"')).toEqual(['Special1', 'Special2', 'Special3', 'Special4', 'Special5', 'Special6', 'Special7', 'Special8', 'Special9', 'Special10'])
  })

  it('l’étude créée n’a aucune référence interne manquante', async () => {
    const { study } = await createDemoStudy(prisma, user.id)
    const complete = await prisma.study.findUnique({
      where: { id: study.id },
      include: {
        blocks: {
          orderBy: { order: 'asc' },
          include: {
            questions: { orderBy: { order: 'asc' }, include: { choices: true, matrixItems: true } },
            sequenceSteps: true,
            stimulusFiles: true,
          },
        },
        design: { include: { factors: { include: { levels: true } } } },
      },
    })
    for (const b of complete.blocks) expect(b.settings || {}).not.toHaveProperty('_questionOrder')
    expect(referencesManquantes(structureEtude(complete))).toEqual([])
  })
  it('la démo est complète : préenregistrement verrouillé, collecte terminée, cahier, écarts, description', async () => {
    const maintenant = new Date('2026-11-30T12:00:00Z')
    const { project, study } = await createDemoStudy(prisma, user.id, { maintenant })
    expect(project.metadata).toEqual({ demo: 'complete' })
    const etude = await prisma.study.findUnique({ where: { id: study.id }, include: { design: true } })
    expect(etude.name).toMatch(/fictives/)
    expect(etude.status).toBe('ARCHIVED')
    expect(etude.design.targetN).toBe(30)
    expect(etude.metadata.collectionStart).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(etude.metadata.datasetAuthors.length).toBeGreaterThan(0)
    expect(etude.metadata.dataLicense).toBe('CC-BY-4.0')

    const p = await prisma.preregistration.findUnique({ where: { studyId: study.id }, include: { deviations: true } })
    expect(p.status).toBe('LOCKED')
    expect(p.answers.title).toMatch(/FICTIVE/)
    expect(manquants(p).obligatoires).toEqual([])
    expect(p.fingerprint).toBe(empreintePrereg(p))
    expect(p.reviewToken).toBeTruthy()
    expect(p.structure.targetN).toBe(30)
    expect(p.structure.sessionsAtLock).toBe(0)
    expect(p.deviations.map((d) => d.key)).toEqual(expect.arrayContaining(['EFFECTIF', null]))

    const sessions = await prisma.participantSession.findMany({ where: { studyId: study.id }, include: { conditionAssignments: { include: { factorLevel: true } } } })
    expect(sessions).toHaveLength(32)
    expect(sessions.filter((s) => s.status === 'COMPLETED')).toHaveLength(28)
    // Collecte après le verrouillage, et terminée avant la création de la démo.
    expect(sessions.every((s) => s.allocatedAt > p.lockedAt)).toBe(true)
    expect(sessions.every((s) => s.allocatedAt < maintenant)).toBe(true)
    const refus = await prisma.questionResponse.findMany({ where: { studyId: study.id, questionCode: 'Consent', value: { equals: 'refuse' } } })
    expect(refus).toHaveLength(1)
    // Essais de la tâche : groupe expérimental seulement.
    const essais = await prisma.trialResponse.findMany({ where: { studyId: study.id }, select: { participantId: true } })
    const groupe = Object.fromEntries(sessions.map((s) => [s.participantId, s.conditionAssignments[0].factorLevel.code]))
    expect(essais.length).toBeGreaterThan(0)
    expect(essais.every((e) => groupe[e.participantId] === 'experimental')).toBe(true)

    const gel = await prisma.studyFreeze.findFirst({ where: { studyId: study.id } })
    const complete = await prisma.study.findUnique({ where: { id: study.id }, include: INCLUDE_ETUDE_COMPLETE })
    expect(gel.fingerprint).toBe(empreinteEtude(complete))
    expect(p.structure.materialFingerprint).toBe(gel.fingerprint)

    const cahier = await prisma.notebookEntry.findMany({ where: { studyId: study.id } })
    for (const kind of ['PASSATION', 'INCIDENT', 'DECISION', 'ECART']) expect(cahier.some((e) => e.kind === kind)).toBe(true)
    const correction = cahier.find((e) => e.correctsId)
    expect(cahier.find((e) => e.id === correction.correctsId).kind).toBe(correction.kind)
    expect(cahier.some((e) => e.autoEvent === 'PREREG')).toBe(true)
    expect(cahier.some((e) => e.autoEvent === 'GEL')).toBe(true)
    expect(cahier.every((e) => e.createdAt < maintenant)).toBe(true)
  })
  it('supprimerPreregsDemo ne supprime que le préenregistrement des démos complètes', async () => {
    const autre = await prisma.project.create({ data: { name: 'Vrai projet', ownerId: user.id, studies: { create: { name: 'Vraie étude' } } }, include: { studies: true } })
    const vrai = await prisma.preregistration.create({ data: { studyId: autre.studies[0].id, status: 'LOCKED', lockedAt: new Date() } })
    const avant = await prisma.preregistration.count({ where: { study: { project: { ownerId: user.id, name: 'Démo MindCraft' } } } })
    expect(avant).toBeGreaterThan(0)
    expect(await supprimerPreregsDemo(prisma, { ownerId: user.id })).toBe(avant)
    expect(await prisma.preregistration.findUnique({ where: { id: vrai.id } })).not.toBeNull()
    await prisma.preregistration.delete({ where: { id: vrai.id } })
  })
})
