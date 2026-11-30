// SPDX-License-Identifier: AGPL-3.0-or-later
// Remplacer l'étude de démonstration (POST /api/projects/demo) : l'ancien
// projet « Démo MindCraft » est supprimé, avec ses données, et une démo
// complète est créée ; les autres projets ne sont pas touchés. Supprimer une
// démo complète emporte son préenregistrement (fictif).
// Test d'intégration : backend lancé sur le port 3002 (comme tests/comptes.test.js).

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { createHmac } from 'crypto'
import { PrismaClient } from '@prisma/client'
import dotenv from 'dotenv'
import { createDemoStudy } from '../src/lib/createDemoStudy.js'

if (!process.env.JWT_SECRET) dotenv.config({ quiet: true })

const BASE = 'http://localhost:3002'
const prisma = new PrismaClient()
const NOM = `demorempl${Date.now()}`
let user

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
function jeton() {
  const t = Math.floor(Date.now() / 1000)
  const corps = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ id: user.id, username: user.username, email: user.email, typ: 'access', iat: t, exp: t + 300 })}`
  return `${corps}.${createHmac('sha256', process.env.JWT_SECRET).update(corps).digest('base64url')}`
}
const appel = async (methode, url, corps) => {
  const res = await fetch(BASE + url, {
    method: methode,
    headers: { Authorization: `Bearer ${jeton()}`, ...(corps ? { 'Content-Type': 'application/json' } : {}) },
    body: corps ? JSON.stringify(corps) : undefined,
  })
  return { statut: res.status, data: await res.json().catch(() => null) }
}

describe('Remplacer l’étude de démonstration', () => {
  beforeAll(async () => {
    user = await prisma.user.create({ data: { username: NOM, email: `${NOM}@test.com`, password: 'x', emailVerified: true } })
  })
  afterAll(async () => {
    const etudes = (await prisma.study.findMany({ where: { project: { ownerId: user.id } }, select: { id: true } })).map((e) => e.id)
    await prisma.preregistration.deleteMany({ where: { studyId: { in: etudes } } })
    await prisma.user.deleteMany({ where: { username: NOM } })
    await prisma.$disconnect()
  })

  it('remplace l’ancienne démo par une démo complète, sans toucher aux autres projets', async () => {
    const { project: ancienne, study: ancienneEtude } = await createDemoStudy(prisma, user.id, { complete: false })
    const autre = await prisma.project.create({ data: { name: 'Mon projet', ownerId: user.id } })

    const r = await appel('POST', '/api/projects/demo', { remplacer: true })
    expect(r.statut).toBe(201)
    expect(r.data.project.metadata).toEqual({ demo: 'complete' })

    expect(await prisma.project.findUnique({ where: { id: ancienne.id } })).toBeNull()
    expect(await prisma.study.findUnique({ where: { id: ancienneEtude.id } })).toBeNull()
    expect(await prisma.project.findUnique({ where: { id: autre.id } })).not.toBeNull()
    const demos = await prisma.project.findMany({ where: { ownerId: user.id, name: 'Démo MindCraft' } })
    expect(demos.map((p) => p.id)).toEqual([r.data.project.id])
    const p = await prisma.preregistration.findUnique({ where: { studyId: r.data.studyId } })
    expect(p.status).toBe('LOCKED')
  })

  it('supprimer une démo complète supprime aussi son préenregistrement fictif', async () => {
    const demo = await prisma.project.findFirst({ where: { ownerId: user.id, name: 'Démo MindCraft' }, include: { studies: true } })
    const studyId = demo.studies[0].id
    const prereg = await prisma.preregistration.findUnique({ where: { studyId } })
    expect((await appel('DELETE', `/api/projects/${demo.id}`)).statut).toBe(200)
    expect(await prisma.preregistration.findUnique({ where: { id: prereg.id } })).toBeNull()
    expect(await prisma.participantSession.count({ where: { studyId } })).toBe(0)
  })
})
