// SPDX-License-Identifier: AGPL-3.0-or-later
const { sanitize } = require('../lib/sanitize')
const { completeness, LANGUAGE_NAMES } = require('../lib/i18nCatalog')
const { noterAuto, noterStatut, noterReinitialisation, noterModificationPendantCollecte } = require('../lib/notebook')
const { lireFichierImport, fichiersReferences, preparerImport } = require('../lib/importStructure')
const { remapperNiveauxRegles, correspondanceNiveaux } = require('../lib/logicRules')
// Brouillons de préenregistrement dont l'étude disparaît (les verrouillés sont conservés).
const { supprimerBrouillonsOrphelins } = require('./prereg')
const { exigerAcces, verifierAppartenance, roleDansEtude, roleDansProjet, ROLES_ECRITURE } = require('../lib/acces')
const { cleApercu, changerCleApercu } = require('../lib/apercu')
const { supprimerDonneesParticipants } = require('../lib/donneesParticipants')

const BLOCK_LABELS = {
  WELCOME: 'Accueil', INSTRUCTION: 'Instruction', QUESTION: 'Questionnaire',
  STIMULUS: 'Tâche', LOGIC: 'Logique', DEBRIEFING: 'Message de fin',
}

async function studyRoutes(fastify) {
  const { prisma } = fastify
  fastify.addHook('onRequest', fastify.authenticate)

  // Contrôle d'accès commun (lib/acces.js) : toute route « /:id… » exige
  // d'être membre du projet pour lire, propriétaire ou éditeur pour modifier,
  // et vérifie que le bloc ou la question des paramètres appartient à
  // l'étude. Exception : copier un bloc VERS une autre étude ne demande que
  // la lecture de l'étude source (l'écriture est vérifiée sur la cible).
  fastify.addHook('preHandler', async (req, reply) => {
    const id = req.params?.id
    if (!id) return
    const lectureSeule = (req.routeOptions?.url || '').endsWith('/:id/blocks/:blockId/copy-to-study')
    const acces = await exigerAcces(prisma, req, reply, id, lectureSeule ? { ecriture: false } : undefined)
    if (!acces) return reply
    req.acces = acces
    const ok = await verifierAppartenance(prisma, reply, { studyId: acces.study.id, blockId: req.params.blockId, questionId: req.params.questionId })
    if (!ok) return reply
  })

  // ── Créer une étude ────────────────────────────────────────────────────────
  fastify.post('/', async (req, reply) => {
    const { projectId, name, description } = req.body
    const userId = req.user.id

    if (!name || !projectId) return reply.status(400).send({ error: 'Nom et projectId requis.' })

    const project = await prisma.project.findUnique({ where: { id: projectId } })
    if (!project) return reply.status(404).send({ error: 'Projet introuvable.' })
    // Créer une étude : propriétaire ou éditeur du projet.
    const role = await roleDansProjet(prisma, projectId, userId)
    if (!role) return reply.status(404).send({ error: 'Projet introuvable.' })
    if (!ROLES_ECRITURE.includes(role)) return reply.status(403).send({ error: 'Seuls le propriétaire et les éditeurs du projet peuvent créer une étude.' })

    const study = await prisma.study.create({
      data: { name, description, projectId },
    })

    // Snapshot initiale vide
    await prisma.studyVersion.create({
      data: { studyId: study.id, version: 1, snapshot: { blocks: [] } },
    })

    await logActivity(prisma, userId, projectId, 'STUDY_CREATED', `Étude "${name}" créée`)

    return reply.status(201).send({ study })
  })

  // ── Importer une étude (structure .json ou .zip avec ses fichiers) ────────
  // Multipart : `projectId`, `apercu` (« 1 » : vérifier sans rien créer),
  // `nom` (facultatif, remplace celui du fichier), `baseApi`, puis le fichier. La
  // préparation (lib/importStructure.js) vérifie tout et choisit les nouveaux
  // identifiants ; l'écriture se fait d'un bloc (transaction) : en cas
  // d'erreur, rien n'est créé. L'étude importée est toujours un brouillon,
  // sans participants, préenregistrement ni cahier de labo d'origine.
  fastify.post('/import', { config: { rateLimit: { max: 30, timeWindow: '10 minutes' } } }, async (req, reply) => {
    const userId = req.user.id
    const champs = {}
    let contenu = null
    let nomFichier = ''
    try {
      for await (const part of req.parts()) {
        if (part.type === 'file') {
          if (contenu) { part.file.resume(); continue }
          const morceaux = []
          for await (const m of part.file) morceaux.push(m)
          if (part.file.truncated) return reply.status(413).send({ erreurs: ['Fichier trop volumineux (50 Mo maximum).'] })
          contenu = Buffer.concat(morceaux)
          nomFichier = String(part.filename || '').slice(0, 200)
        } else {
          champs[part.fieldname] = String(part.value ?? '').slice(0, 300)
        }
      }
    } catch {
      return reply.status(400).send({ erreurs: ['Envoi du fichier interrompu ou invalide.'] })
    }
    if (!contenu) return reply.status(400).send({ erreurs: ['Aucun fichier reçu.'] })

    const projectId = champs.projectId
    if (!projectId) return reply.status(400).send({ erreurs: ['projectId requis.'] })
    const role = await roleDansProjet(prisma, projectId, userId)
    if (!role) return reply.status(404).send({ erreurs: ['Projet introuvable.'] })
    if (!ROLES_ECRITURE.includes(role)) return reply.status(403).send({ erreurs: ['Seuls le propriétaire et les éditeurs du projet peuvent importer une étude.'] })

    let lu
    try {
      lu = lireFichierImport(contenu)
    } catch (e) {
      return reply.status(400).send({ erreurs: [e.message] })
    }
    const refs = fichiersReferences(lu.dump)
    const stimulusInstance = new Set(refs.stimulus.length ? (await prisma.stimulusFile.findMany({
      where: { filename: { in: refs.stimulus.slice(0, 5000) }, NOT: { data: null } }, select: { filename: true },
    })).map((f) => f.filename) : [])
    const mediasInstance = new Set(refs.medias.length ? (await prisma.mediaFile.findMany({
      where: { filename: { in: refs.medias.slice(0, 5000) } }, select: { filename: true },
    })).map((f) => f.filename) : [])

    // Adresse publique de l'API vue par la page (celle qu'utilisent les envois
    // de médias) : seulement une origine http(s), sinon liens courts.
    const baseApi = /^https?:\/\/[^\s/"'<>]+$/.test(champs.baseApi || '') ? champs.baseApi : ''
    const prep = preparerImport(lu.dump, { zip: lu.zip, stimulusInstance, mediasInstance, baseApi })
    // Avertissements de la conversion (LimeSurvey) en tête, puis ceux de l'import.
    prep.avertissements = [...lu.avertissements, ...prep.avertissements]
    if (prep.erreurs.length) return reply.status(400).send({ erreurs: prep.erreurs, avertissements: prep.avertissements })
    if (champs.apercu === '1') return reply.send({ resume: prep.resume, avertissements: prep.avertissements })

    const d = prep.donnees
    const nom = (champs.nom || '').trim()
    if (nom) d.etude.name = nom
    for (const b of d.blocs) if (typeof b.settings.content === 'string') b.settings.content = sanitize(b.settings.content)
    for (const q of d.questions) q.text = sanitize(q.text) || ''

    await prisma.$transaction(async (tx) => {
      await tx.study.create({ data: { ...d.etude, status: 'DRAFT', projectId } })
      if (d.blocs.length) await tx.block.createMany({ data: d.blocs })
      if (d.questions.length) await tx.question.createMany({ data: d.questions })
      if (d.choix.length) await tx.choice.createMany({ data: d.choix })
      if (d.lignes.length) await tx.matrixItem.createMany({ data: d.lignes })
      if (d.etapes.length) await tx.trialSequenceStep.createMany({ data: d.etapes })
      for (const f of d.fichiers) {
        let data = null
        if (f.source === 'zip') data = lu.zip.get(`stimulus/${f.ancien}`)
        else if (f.source === 'instance') data = (await tx.stimulusFile.findFirst({ where: { filename: f.ancien, NOT: { data: null } }, select: { data: true } }))?.data || null
        await tx.stimulusFile.create({
          data: { filename: f.filename, originalName: f.originalName, mimetype: f.mimetype, size: data ? data.length : 0, url: f.url, data, category: f.category, blockId: f.blockId },
        })
      }
      for (const md of d.medias) {
        const data = lu.zip.get(`medias/${md.ancien}`)
        await tx.mediaFile.create({ data: { filename: md.filename, originalName: md.ancien, mimetype: md.mimetype, size: data.length, data } })
      }
      if (d.plan) {
        await tx.experimentalDesign.create({ data: d.plan.design })
        if (d.plan.facteurs.length) await tx.factor.createMany({ data: d.plan.facteurs })
        if (d.plan.niveaux.length) await tx.factorLevel.createMany({ data: d.plan.niveaux })
      }
      await tx.studyVersion.create({ data: { studyId: d.etude.id, version: 1, snapshot: { blocks: [] } } })
    }, { timeout: 120000, maxWait: 10000 })

    const r = prep.resume
    const origine = [`format ${r.format}`, r.generePar, r.genereLe ? `exporté le ${new Date(r.genereLe).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' })}` : null]
      .filter((x) => x && !String(x).includes('Invalid')).join(', ')
    await noterAuto(prisma, {
      studyId: d.etude.id, userId, event: 'IMPORT',
      content: `Étude importée depuis « ${nomFichier || 'fichier'} » (${origine}) : ${r.blocs} bloc${r.blocs > 1 ? 's' : ''}, ${r.questions} question${r.questions > 1 ? 's' : ''}.`
        + (prep.avertissements.length ? `\nÀ l'import : ${prep.avertissements.join(' ')}` : '').slice(0, 4000),
    })
    await logActivity(prisma, userId, projectId, 'STUDY_IMPORTED', `Étude "${d.etude.name}" importée`)

    return reply.status(201).send({ study: { id: d.etude.id, name: d.etude.name }, avertissements: prep.avertissements })
  })

  // ── Lister les études accessibles (pour les sélecteurs : copie de bloc
  //    vers une autre étude, etc.) ───────────────────────────────────────────
  fastify.get('/', async (req, reply) => {
    const userId = req.user.id
    const studies = await prisma.study.findMany({
      where: { project: { is: { OR: [{ ownerId: userId }, { collaborators: { some: { userId } } }] } } },
      select: { id: true, name: true, status: true, project: { select: { id: true, name: true } } },
      orderBy: { updatedAt: 'desc' },
    })
    return reply.send({ studies })
  })

  // ── Récupérer une étude avec ses blocs ────────────────────────────────────
  fastify.get('/:id', async (req, reply) => {
    const { id } = req.params

    const study = await prisma.study.findFirst({
      where: {
        id,
        project: {
          is: {
            OR: [
              { ownerId: req.user.id },
              { collaborators: { some: { userId: req.user.id } } }
            ]
          }
        }
      },
      include: {
        blocks: {
          orderBy: { order: 'asc' },
          include: {
            questions: {
              orderBy: { order: 'asc' },
              include: {
                choices:     { orderBy: { order: 'asc' } },
                matrixItems: { orderBy: { order: 'asc' } },
                conditions:  true,
              },
            },
            // Étapes d'essai des blocs Tâche : nécessaires à l'onglet
            // « Langues » (textes de consigne et de feedback à traduire).
            sequenceSteps: { orderBy: { order: 'asc' } },
          },
        },
        project: { select: { id: true, name: true, ownerId: true } },
        design: {
          include: {
            factors: {
              orderBy: { order: 'asc' },
              include: { levels: { orderBy: { order: 'asc' } } },
            },
          },
        },
        // État du préenregistrement (avertissement au passage en collecte,
        // barre d'étapes).
        preregistration: { select: { status: true, lockedAt: true, withdrawnAt: true, _count: { select: { amendments: true } } } },
        // Dernière version enregistrée au premier participant (barre d'étapes).
        freezes: { orderBy: { createdAt: 'desc' }, take: 1, select: { createdAt: true, version: true } },
      },
    })

    if (!study) return reply.status(404).send({ error: 'Étude introuvable.' })
    // Participants (barre d'étapes) : ayant commencé (hors abandons, comme
    // pour l'objectif), ayant terminé.
    const [commences, termines] = await Promise.all([
      prisma.participantSession.count({ where: { studyId: id, status: { not: 'ABANDONED' } } }),
      prisma.participantSession.count({ where: { studyId: id, status: 'COMPLETED' } }),
    ])
    return reply.send({ study: { ...study, participants: { commences, termines } } })
  })

  // ── Clé d'aperçu (lib/apercu.js) ──────────────────────────────────────────
  // Lire : tout membre du projet (créée au premier besoin). Changer : propriétaire
  // ou éditeur ; l'ancien lien d'aperçu cesse de fonctionner.
  fastify.get('/:id/preview-key', async (req, reply) => {
    return reply.send({ key: await cleApercu(prisma, req.acces.study.id) })
  })

  fastify.post('/:id/preview-key', async (req, reply) => {
    const key = await changerCleApercu(prisma, req.acces.study.id)
    await noterAuto(prisma, { studyId: req.acces.study.id, userId: req.user.id, event: 'APERCU', content: 'Nouveau lien d\'aperçu : l\'ancien ne fonctionne plus.' })
    return reply.send({ key })
  })

  // ── Propositions pour les métadonnées Open Science ───────────────────────
  // Valeurs que MindCraft peut déduire (auteurs du préenregistrement, profil,
  // passations…). Ce ne sont que des propositions : l'onglet Open Science les
  // affiche, le chercheur choisit de les utiliser et peut les modifier.
  fastify.get('/:id/open-science/suggestions', async (req, reply) => {
    const { id } = req.params
    const study = await prisma.study.findFirst({
      where: { id, project: { is: { OR: [{ ownerId: req.user.id }, { collaborators: { some: { userId: req.user.id } } }] } } },
      select: { id: true, status: true, metadata: true, preregistration: { select: { authors: true, withdrawnAt: true } } },
    })
    if (!study) return reply.status(404).send({ error: 'Étude introuvable.' })
    const moi = await prisma.user.findUnique({ where: { id: req.user.id }, select: { email: true, profile: true } })
    const profil = moi?.profile || {}

    // Auteurs : ceux du préenregistrement (sans leurs e-mails), sinon rien.
    // Le nom d'utilisateur n'est pas un nom : il n'est jamais proposé.
    const datasetAuthors = !study.preregistration?.withdrawnAt && Array.isArray(study.preregistration?.authors)
      ? study.preregistration.authors.filter((a) => a?.name?.trim()).map((a) => ({ name: a.name.trim(), affiliation: (a.affiliation || '').trim(), orcid: '' }))
      : []

    // Passations (hors abandons et exclusions) : effectif, période, origine,
    // langues. Les exclus sont seulement comptés.
    const toutes = await prisma.participantSession.findMany({
      where: { studyId: id, status: { not: 'ABANDONED' } },
      select: { status: true, startedAt: true, allocatedAt: true, completedAt: true, metadata: true },
    })
    const metaInfos = await prisma.question.count({ where: { type: 'META_INFO', block: { studyId: id } } })
    const sessions = toutes.filter((s) => s.status !== 'EXCLUDED')
    const exclus = toutes.length - sessions.length
    const termines = sessions.filter((s) => s.status === 'COMPLETED')
    const jour = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '')
    const debuts = sessions.map((s) => s.startedAt || s.allocatedAt).filter(Boolean).sort((a, b) => a - b)
    const fins = termines.map((s) => s.completedAt).filter(Boolean).sort((a, b) => a - b)
    const prolific = sessions.filter((s) => s.metadata?.source === 'prolific').length

    const meta = study.metadata || {}
    const NOMS_LANGUES = { fr: 'français', en: 'anglais', de: 'allemand', es: 'espagnol', it: 'italien', nl: 'néerlandais', pt: 'portugais' }
    const langues = [meta.i18n?.defaultLang || 'fr', ...(meta.i18n?.languages || []).map((l) => (typeof l === 'string' ? l : l?.code)).filter(Boolean)]
    const nomsLangues = [...new Set(langues)].map((l) => NOMS_LANGUES[l] || l)

    // Libellés des disciplines du profil (cf. pages/settings.jsx).
    const DISCIPLINES = {
      psycho_sociale: 'Psychologie sociale', psycho_cognitive: 'Psychologie cognitive', psycho_dev: 'Psychologie du développement',
      psycho_clinique: 'Psychologie clinique', psycho_travail: 'Psychologie du travail', neuropsycho: 'Neuropsychologie',
      neurosciences: 'Neurosciences', sciences_co: 'Sciences cognitives', sociologie: 'Sociologie', sciences_educ: 'Sciences de l’éducation',
      linguistique: 'Linguistique', economie: 'Économie comportementale', marketing: 'Marketing', ergonomie: 'Ergonomie',
      info_comm: 'Sciences de l’information et de la communication',
    }
    const discipline = profil.discipline === 'autre' ? (profil.disciplineOther || '') : (DISCIPLINES[profil.discipline] || '')

    const recrutement = [
      'Passation en ligne sur MindCraft research',
      prolific ? `recrutement via Prolific (${prolific} participant${prolific > 1 ? 's' : ''}${prolific < sessions.length ? `, les autres par lien direct` : ''})` : null,
      nomsLangues.length > 1 ? `en ${nomsLangues.slice(0, -1).join(', ')} et en ${nomsLangues[nomsLangues.length - 1]}` : `en ${nomsLangues[0]}`,
    ].filter(Boolean).join(', ') + '.'

    return reply.send({
      suggestions: {
        datasetAuthors,
        contactName: '',
        contactEmail: moi?.email || '',
        dataLicense: 'CC-BY-4.0',
        discipline,
        collectionStart: jour(debuts[0]),
        // Fin : seulement une fois la collecte terminée (étude archivée).
        collectionEnd: study.status === 'ARCHIVED' && termines.length ? jour(fins[fins.length - 1]) : '',
        sampleSize: sessions.length
          ? `${termines.length} participant${termines.length > 1 ? 's ont' : ' a'} terminé l’étude (${sessions.length} l’${sessions.length > 1 ? 'ont' : 'a'} commencée)${exclus ? ` ; ${exclus} exclu${exclus > 1 ? 's' : ''}` : ''}.`
          : '',
        population: sessions.length ? recrutement : '',
        // Ce que MindCraft enregistre réellement (cf. pages/run/[studyId].jsx) :
        // un identifiant de participant (aléatoire, ou l'identifiant Prolific)
        // et le type d'appareil ; ni nom, ni e-mail, ni adresse IP.
        anonymisation: 'MindCraft research n’enregistre ni le nom, ni l’adresse e-mail, ni l’adresse IP des participants : seulement un identifiant de participant (tiré au hasard, ou l’identifiant Prolific pour les participants recrutés sur Prolific) et le type d’appareil.'
          + (metaInfos ? ' La question « Méta-infos » de l’étude enregistre aussi le navigateur, le système d’exploitation et la résolution de l’écran.' : ''),
      },
    })
  })

  // ── Modifier les métadonnées d'une étude ─────────────────────────────────
  fastify.patch('/:id', async (req, reply) => {
    const { id } = req.params
    const { name, description, metadata } = req.body

    const study = await prisma.study.findFirst({
      where: { id, project: { is: { OR: [{ ownerId: req.user.id }, { collaborators: { some: { userId: req.user.id } } }] } } },
    })
    if (!study) return reply.status(404).send({ error: 'Étude introuvable.' })

    const updated = await prisma.study.update({
      where: { id },
      data: {
        ...(name !== undefined && { name }),
        ...(description !== undefined && { description }),
        ...(metadata !== undefined && { metadata }),
      },
    })

    return reply.send({ study: updated })
  })

  // ── Supprimer une étude ───────────────────────────────────────────────────
  fastify.delete('/:id', async (req, reply) => {
    const { id } = req.params
    const userId = req.user.id

    const study = await prisma.study.findUnique({
      where: { id },
      include: { project: true },
    })
    if (!study) return reply.status(404).send({ error: 'Étude introuvable.' })
    if (study.project.ownerId !== userId) {
      return reply.status(403).send({ error: 'Seul le propriétaire peut supprimer cette étude.' })
    }

    await prisma.$transaction(async (tx) => {
      await supprimerDonneesParticipants(tx, { studyIds: [id] })
      await tx.study.delete({ where: { id } })
    }, { timeout: 60000 })
    await supprimerBrouillonsOrphelins(prisma)
    await logActivity(prisma, userId, study.projectId, 'STUDY_DELETED', `Étude "${study.name}" supprimée`)

    return reply.send({ message: 'Étude supprimée.' })
  })

  // ── Compter les sessions de participation d'une étude ────────────────────
  // Sert à la modal de confirmation « Réinitialiser les données » pour afficher
  // précisément le nombre de sessions qui seront supprimées avant confirmation.
  fastify.get('/:id/sessions/count', async (req, reply) => {
    const { id } = req.params
    const userId = req.user.id

    const study = await prisma.study.findFirst({
      where: { id, project: { is: { OR: [{ ownerId: userId }, { collaborators: { some: { userId } } }] } } },
      select: { id: true },
    })
    if (!study) return reply.status(404).send({ error: 'Étude introuvable.' })

    const count = await prisma.participantSession.count({ where: { studyId: id } })
    return reply.send({ count })
  })

  // ── Réinitialiser les données d'une étude (sessions + réponses) ──────────
  // Supprime les sessions ET les données des participants (réponses, essais,
  // tâches, temps par page : lib/donneesParticipants.js — ces tables n'ont pas
  // de lien en cascade). L'étude elle-même (blocs, questions, design) est
  // conservée — seules les données collectées sont effacées.
  //
  // Disponible dans tous les statuts (Brouillon / Validée / En collecte /
  // Archivée). En collecte ou Archivée, le frontend impose une confirmation
  // renforcée (saisie du nom de l'étude). Côté serveur, on accepte la requête
  // dans tous les cas et on journalise systématiquement l'action.
  //
  // Seul·e le·la propriétaire du projet peut réinitialiser (pas les
  // collaborateur·rice·s EDITOR/VIEWER), par symétrie avec la suppression
  // de l'étude.
  fastify.delete('/:id/sessions', async (req, reply) => {
    const { id } = req.params
    const userId = req.user.id

    const study = await prisma.study.findUnique({
      where: { id },
      include: { project: true },
    })
    if (!study) return reply.status(404).send({ error: 'Étude introuvable.' })
    if (study.project.ownerId !== userId) {
      return reply.status(403).send({ error: 'Seul le propriétaire peut réinitialiser les données.' })
    }

    const supprime = await prisma.$transaction((tx) => supprimerDonneesParticipants(tx, { studyIds: [id] }), { timeout: 60000 })
    const result = { count: supprime.sessions }
    await logActivity(
      prisma, userId, study.projectId, 'STUDY_DATA_RESET',
      `Données réinitialisées sur "${study.name}" (${result.count} session${result.count > 1 ? 's' : ''} supprimée${result.count > 1 ? 's' : ''}, statut au moment du reset : ${study.status})`,
    )
    await noterReinitialisation(prisma, { studyId: id, userId, nbSessions: result.count, statut: study.status })

    return reply.send({ deleted: result.count })
  })

  // ── Supprimer les données d'UN participant ────────────────────────────────
  // Demande d'un participant (droit à l'effacement, retrait du consentement) :
  // le responsable de traitement efface lui-même ses données, à partir de
  // l'identifiant de l'export (participantId : UUID ou identifiant Prolific).
  // Propriétaire seulement, comme la réinitialisation. Le cahier de labo note
  // la suppression, sans l'identifiant ni les réponses.
  fastify.delete('/:id/participants/:participantId', async (req, reply) => {
    const { id } = req.params
    const participantId = String(req.params.participantId || '').trim()
    const userId = req.user.id
    if (!participantId) return reply.status(400).send({ error: 'Identifiant du participant requis.' })

    const study = await prisma.study.findUnique({ where: { id }, include: { project: true } })
    if (!study) return reply.status(404).send({ error: 'Étude introuvable.' })
    if (study.project.ownerId !== userId) {
      return reply.status(403).send({ error: 'Seul le propriétaire peut supprimer les données d\'un participant.' })
    }

    const r = await prisma.$transaction((tx) => supprimerDonneesParticipants(tx, { studyIds: [id], participantId }))
    if (!r.sessions && !r.lignes) {
      return reply.status(404).send({ error: 'Aucune donnée pour cet identifiant dans cette étude. Vérifiez-le dans l\'export (colonne participantId).' })
    }
    await logActivity(prisma, userId, study.projectId, 'PARTICIPANT_DATA_DELETED', `Données d'un participant supprimées sur "${study.name}"`)
    await noterAuto(prisma, {
      studyId: id, userId, event: 'SUPPRESSION_PARTICIPANT',
      content: 'Données d\'un participant supprimées à sa demande (réponses, essais, tâches, temps par page, session).',
    })
    return reply.send({ deleted: true, sessions: r.sessions, lignes: r.lignes })
  })

  // ── Modifier le statut d'une étude ────────────────────────────────────────
  fastify.patch('/:id/status', async (req, reply) => {
    const { id } = req.params
    const { status } = req.body
    const userId = req.user.id

    const study = await prisma.study.findFirst({
      where: { id, project: { is: { OR: [{ ownerId: req.user.id }, { collaborators: { some: { userId: req.user.id } } }] } } },
      include: { project: true },
    })
    if (!study) return reply.status(404).send({ error: 'Étude introuvable.' })

    // Multilingue : on refuse la mise en collecte tant qu'une langue
    // configurée n'est pas entièrement traduite. Un·e participant·e ne doit
    // jamais tomber sur un texte dans la mauvaise langue.
    if (status === 'COLLECTING') {
      const missing = await missingTranslations(prisma, id)
      if (missing) {
        const detail = Object.entries(missing).map(([l, n]) => `${LANGUAGE_NAMES[l] || l} : ${n} texte${n > 1 ? 's' : ''} non traduit${n > 1 ? 's' : ''}`).join(' ; ')
        return reply.status(400).send({
          error: `Traductions incomplètes — ${detail}. Complétez-les dans l'onglet « Langues » avant de lancer la collecte.`,
          missing,
        })
      }
    }

    const updated = await prisma.study.update({
      where: { id },
      data: { status },
    })

    await logActivity(prisma, userId, study.projectId, 'STUDY_STATUS_CHANGED', `Étude "${study.name}" → ${status}`)
    await noterStatut(prisma, { studyId: id, userId, avant: study.status, apres: updated.status })
    return reply.send({ study: updated })
  })

  // ── Ajouter un bloc ───────────────────────────────────────────────────────
  fastify.post('/:id/blocks', async (req, reply) => {
    const { id } = req.params
    const { type, settings } = req.body
    const userId = req.user.id

    const study = await prisma.study.findFirst({
      where: { id, project: { is: { OR: [{ ownerId: req.user.id }, { collaborators: { some: { userId: req.user.id } } }] } } },
    })
    if (!study) return reply.status(404).send({ error: 'Étude introuvable.' })

    // Calculer l'ordre (dernier + 1)
    const lastBlock = await prisma.block.findFirst({
      where: { studyId: id },
      orderBy: { order: 'desc' },
    })
    const order = (lastBlock?.order ?? -1) + 1

    const block = await prisma.block.create({
      data: { type, order, settings: settings || {}, studyId: id },
      include: { questions: true },
    })

    await saveVersion(prisma, id, req.user.id)
    await logActivity(prisma, userId, study.projectId, 'BLOCK_ADDED', `Bloc "${BLOCK_LABELS[type] || type}" ajouté`)

    return reply.status(201).send({ block })
  })

  // ── Modifier un bloc ──────────────────────────────────────────────────────
  fastify.put('/:id/blocks/:blockId', async (req, reply) => {
    const { id, blockId } = req.params
    const { settings, label } = req.body

    // Verify ownership
    const study = await prisma.study.findFirst({
      where: { id, project: { is: { OR: [{ ownerId: req.user.id }, { collaborators: { some: { userId: req.user.id } } }] } } },
    })
    if (!study) return reply.status(403).send({ error: 'Accès refusé.' })

    // Sanitize content in block settings (welcome, instruction, debriefing)
    if (settings && settings.content) {
      settings.content = sanitize(settings.content)
    }

    const block = await prisma.block.update({
      where: { id: blockId },
      data: {
        settings,
        ...(label !== undefined && { label }),
      },
      include: {
        questions: {
          orderBy: { order: 'asc' },
          include: { choices: true, matrixItems: true, conditions: true },
        },
      },
    })

    await saveVersion(prisma, req.params.id, req.user.id)
    return reply.send({ block })
  })

  // ── Supprimer un bloc ─────────────────────────────────────────────────────
  fastify.delete('/:id/blocks/:blockId', async (req, reply) => {
    const { id, blockId } = req.params
    const userId = req.user.id

    const block = await prisma.block.findUnique({
      where: { id: blockId },
      include: { study: { include: { project: true } } },
    })
    if (!block) return reply.status(404).send({ error: 'Bloc introuvable.' })

    await prisma.block.delete({ where: { id: blockId } })

    // Nettoyer les blockIds orphelins dans les niveaux de facteur
    try {
      const design = await prisma.experimentalDesign.findUnique({
        where: { studyId: id },
        include: { factors: { include: { levels: true } } },
      })
      if (design) {
        for (const factor of design.factors) {
          for (const level of factor.levels) {
            const bIds = Array.isArray(level.blockIds) ? level.blockIds : JSON.parse(level.blockIds || '[]')
            if (bIds.includes(blockId)) {
              await prisma.factorLevel.update({
                where: { id: level.id },
                data: { blockIds: bIds.filter((bid) => bid !== blockId) },
              })
            }
          }
        }
      }
    } catch { /* ne pas bloquer la suppression */ }

    // Réordonner les blocs restants
    const remaining = await prisma.block.findMany({
      where: { studyId: id },
      orderBy: { order: 'asc' },
    })
    for (let i = 0; i < remaining.length; i++) {
      await prisma.block.update({ where: { id: remaining[i].id }, data: { order: i } })
    }

    await saveVersion(prisma, id, req.user.id)
    await logActivity(prisma, userId, block.study.projectId, 'BLOCK_DELETED', `Bloc "${BLOCK_LABELS[block.type] || block.type}" supprimé`)

    return reply.send({ message: 'Bloc supprimé.' })
  })

  // ── Réordonner les blocs ──────────────────────────────────────────────────
  fastify.put('/:id/blocks/reorder', async (req, reply) => {
    const { id } = req.params
    const { order } = req.body // Array d'ids dans le nouvel ordre

    if (!Array.isArray(order)) return reply.status(400).send({ error: 'order doit être un tableau.' })

    await Promise.all(
      // Seulement les blocs de cette étude (les autres identifiants sont ignorés).
      order.map((blockId, index) =>
        prisma.block.updateMany({ where: { id: String(blockId), studyId: id }, data: { order: index } })
      )
    )

    await saveVersion(prisma, id, req.user.id)
    return reply.send({ message: 'Ordre mis à jour.' })
  })

  // ── Dupliquer un bloc ─────────────────────────────────────────────────────
  fastify.post('/:id/blocks/:blockId/duplicate', async (req, reply) => {
    const { id, blockId } = req.params
    const userId = req.user.id

    const study = await prisma.study.findFirst({
      where: { id, project: { is: { OR: [{ ownerId: userId }, { collaborators: { some: { userId } } }] } } },
    })
    if (!study) return reply.status(404).send({ error: 'Étude introuvable.' })

    const source = await prisma.block.findUnique({
      where: { id: blockId },
      include: {
        questions: {
          orderBy: { order: 'asc' },
          include: { choices: { orderBy: { order: 'asc' } }, matrixItems: { orderBy: { order: 'asc' } }, conditions: true },
        },
        stimulusFiles: { select: { id: true, filename: true, originalName: true, mimetype: true, size: true, url: true, data: true, category: true, createdAt: true, blockId: true } },
        sequenceSteps: { orderBy: { order: 'asc' } },
      },
    })
    if (!source || source.studyId !== id) return reply.status(404).send({ error: 'Bloc introuvable.' })

    // Calculer l'ordre (après le dernier bloc)
    const lastBlock = await prisma.block.findFirst({ where: { studyId: id }, orderBy: { order: 'desc' } })
    const newOrder = (lastBlock?.order ?? -1) + 1

    // #143.17 : marquer aussi le nom AFFICHÉ du bloc « (copie) », pour cohérence
    // avec les questions (dont le code reçoit « _copy »). Le titre visible d'un
    // bloc = settings.name ; sans ce marquage, la copie gardait exactement le
    // même titre que l'original.
    const copiedSettings = source.settings?.name
      ? { ...source.settings, name: `${source.settings.name} (copie)` }
      : source.settings

    // Créer le bloc dupliqué
    const newBlock = await prisma.block.create({
      data: {
        type: source.type,
        label: source.label ? `${source.label} (copie)` : null,
        order: newOrder,
        settings: copiedSettings,
        studyId: id,
      },
    })

    // Dupliquer les questions avec leurs choix, items matriciels et conditions.
    // On garde la correspondance ancien→nouvel ID pour réécrire ensuite
    // settings._questionOrder (l'ordre d'affichage personnalisé référence les
    // IDs de questions ; sans remap, il pointerait sur les anciens IDs et
    // l'ordre serait cassé — issue #143, point 22).
    const qIdMap = {}
    for (const q of source.questions) {
      const newQ = await prisma.question.create({
        data: {
          code: q.code ? `${q.code}_copy` : null,
          type: q.type,
          text: q.text,
          required: q.required,
          randomize: q.randomize,
          order: q.order,
          settings: q.settings,
          blockId: newBlock.id,
        },
      })
      qIdMap[q.id] = newQ.id

      if (q.choices.length > 0) {
        await prisma.choice.createMany({
          data: q.choices.map(c => ({
            code: c.code,
            label: c.label,
            order: c.order,
            anchored: c.anchored,
            mediaUrl: c.mediaUrl,
            mediaType: c.mediaType,
            questionId: newQ.id,
          })),
        })
      }

      if (q.matrixItems.length > 0) {
        await prisma.matrixItem.createMany({
          data: q.matrixItems.map(m => ({
            code: m.code,
            label: m.label,
            order: m.order,
            reversed: m.reversed,
            left: m.left,
            right: m.right,
            questionId: newQ.id,
          })),
        })
      }
    }

    // Réécrire l'ordre d'affichage personnalisé avec les nouveaux IDs de
    // questions (sinon l'ordre du bloc copié est cassé — issue #143.22).
    const srcQuestionOrder = Array.isArray(source.settings?._questionOrder)
      ? source.settings._questionOrder : null
    if (srcQuestionOrder) {
      const remapped = srcQuestionOrder.map((oldId) => qIdMap[oldId]).filter(Boolean)
      await prisma.block.update({
        where: { id: newBlock.id },
        data: { settings: { ...copiedSettings, _questionOrder: remapped } },
      })
    }

    // Dupliquer les étapes de séquence (trial sequence)
    if (source.sequenceSteps.length > 0) {
      await prisma.trialSequenceStep.createMany({
        data: source.sequenceSteps.map(s => ({
          type: s.type,
          order: s.order,
          settings: s.settings,
          blockId: newBlock.id,
        })),
      })
    }

    // Recharger le bloc avec toutes ses relations
    const result = await prisma.block.findUnique({
      where: { id: newBlock.id },
      include: {
        questions: {
          orderBy: { order: 'asc' },
          include: { choices: true, matrixItems: true, conditions: true },
        },
        stimulusFiles: { select: { id: true, filename: true, originalName: true, mimetype: true, size: true, url: true, category: true, createdAt: true, blockId: true } },
        sequenceSteps: { orderBy: { order: 'asc' } },
      },
    })

    await saveVersion(prisma, id, req.user.id)
    await logActivity(prisma, userId, study.projectId, 'BLOCK_DUPLICATED', `Bloc "${BLOCK_LABELS[source.type] || source.type}" dupliqué`)

    return reply.status(201).send({ block: result })
  })

  // ── Copier un bloc vers une AUTRE étude ────────────────────────────────────
  // Permet de réutiliser un bloc (avec toutes ses questions, choix, items,
  // séquences et fichiers stimulus) dans une autre étude de l'utilisateur·rice.
  // Contrairement à la duplication intra-étude, on conserve les codes des
  // questions à l'identique : cela permet de réutiliser le même protocole d'une
  // étude à l'autre, et préserve les conditions d'affichage (qui référencent
  // les codes) ainsi que la cohérence des colonnes à l'export.
  fastify.post('/:id/blocks/:blockId/copy-to-study', async (req, reply) => {
    const { id, blockId } = req.params
    const { targetStudyId } = req.body || {}
    const userId = req.user.id

    if (!targetStudyId) return reply.status(400).send({ error: 'targetStudyId requis.' })
    if (targetStudyId === id) return reply.status(400).send({ error: 'Utilisez la duplication pour copier dans la même étude.' })

    const accessFilter = { OR: [{ ownerId: userId }, { collaborators: { some: { userId } } }] }

    // Vérifier l'accès à l'étude source et à l'étude cible
    const sourceStudy = await prisma.study.findFirst({ where: { id, project: { is: accessFilter } } })
    if (!sourceStudy) return reply.status(404).send({ error: 'Étude source introuvable.' })
    // Étude cible : il faut pouvoir la modifier (propriétaire ou éditeur).
    const cible = await roleDansEtude(prisma, targetStudyId, userId)
    if (!cible || !ROLES_ECRITURE.includes(cible.role)) return reply.status(403).send({ error: 'Étude cible introuvable ou non autorisée.' })
    const targetStudy = await prisma.study.findUnique({ where: { id: targetStudyId } })
    if (!targetStudy) return reply.status(403).send({ error: 'Étude cible introuvable ou non autorisée.' })

    const source = await prisma.block.findUnique({
      where: { id: blockId },
      include: {
        questions: {
          orderBy: { order: 'asc' },
          include: { choices: { orderBy: { order: 'asc' } }, matrixItems: { orderBy: { order: 'asc' } } },
        },
        stimulusFiles: { select: { filename: true, originalName: true, mimetype: true, size: true, url: true, data: true, category: true } },
        sequenceSteps: { orderBy: { order: 'asc' } },
      },
    })
    if (!source || source.studyId !== id) return reply.status(404).send({ error: 'Bloc introuvable.' })

    // Ordre = à la fin de l'étude cible
    const lastBlock = await prisma.block.findFirst({ where: { studyId: targetStudyId }, orderBy: { order: 'desc' } })
    const newOrder = (lastBlock?.order ?? -1) + 1

    // Bloc-logique : les règles « condition expérimentale » pointent sur un
    // niveau de l'étude source. On retrouve le niveau correspondant dans
    // l'étude cible (même nom de facteur, même code de niveau) ; sinon la
    // règle est vidée (à rechoisir) et on prévient l'utilisateur·rice.
    let blockSettings = source.settings
    let avertissement = null
    if (source.type === 'LOGIC' && (source.settings?.rules || []).some((r) => r?.type === 'CONDITION_ASSIGNMENT' && r.levelId)) {
      const avecNiveaux = { factors: { include: { levels: true } } }
      const [designSource, designCible] = await Promise.all([
        prisma.experimentalDesign.findUnique({ where: { studyId: id }, include: avecNiveaux }),
        prisma.experimentalDesign.findUnique({ where: { studyId: targetStudyId }, include: avecNiveaux }),
      ])
      const { settings, perdues } = remapperNiveauxRegles(source.settings, correspondanceNiveaux(designSource?.factors, designCible?.factors))
      blockSettings = settings
      if (perdues) avertissement = `${perdues} règle${perdues > 1 ? 's' : ''} « Condition expérimentale » sans niveau correspondant dans l'étude cible : niveau à rechoisir dans le bloc copié.`
    }

    const newBlock = await prisma.block.create({
      data: {
        type: source.type,
        label: source.label,
        order: newOrder,
        settings: blockSettings,
        studyId: targetStudyId,
      },
    })

    // Questions (+ choix, items) — codes conservés à l'identique
    const qIdMapXS = {}
    for (const q of source.questions) {
      const newQ = await prisma.question.create({
        data: {
          code: q.code,
          type: q.type,
          text: q.text,
          required: q.required,
          randomize: q.randomize,
          order: q.order,
          settings: q.settings,
          blockId: newBlock.id,
        },
      })
      qIdMapXS[q.id] = newQ.id
      if (q.choices.length > 0) {
        await prisma.choice.createMany({
          data: q.choices.map(c => ({ code: c.code, label: c.label, order: c.order, anchored: c.anchored, mediaUrl: c.mediaUrl, mediaType: c.mediaType, questionId: newQ.id })),
        })
      }
      if (q.matrixItems.length > 0) {
        await prisma.matrixItem.createMany({
          data: q.matrixItems.map(m => ({ code: m.code, label: m.label, order: m.order, reversed: m.reversed, left: m.left, right: m.right, questionId: newQ.id })),
        })
      }
    }

    // Réécrire l'ordre d'affichage personnalisé avec les nouveaux IDs de
    // questions (même correctif que la duplication intra-étude, issue #143.22).
    const srcQOrderXS = Array.isArray(source.settings?._questionOrder) ? source.settings._questionOrder : null
    if (srcQOrderXS) {
      const remapped = srcQOrderXS.map((oldId) => qIdMapXS[oldId]).filter(Boolean)
      await prisma.block.update({
        where: { id: newBlock.id },
        data: { settings: { ...blockSettings, _questionOrder: remapped } },
      })
    }

    // Étapes de séquence (tâche)
    if (source.sequenceSteps.length > 0) {
      await prisma.trialSequenceStep.createMany({
        data: source.sequenceSteps.map(s => ({ type: s.type, order: s.order, settings: s.settings, blockId: newBlock.id })),
      })
    }

    // Fichiers stimulus (avec les données binaires)
    for (const sf of source.stimulusFiles) {
      await prisma.stimulusFile.create({
        data: { filename: sf.filename, originalName: sf.originalName, mimetype: sf.mimetype, size: sf.size, url: sf.url, data: sf.data, category: sf.category, blockId: newBlock.id },
      })
    }

    await saveVersion(prisma, targetStudyId, req.user.id)
    await logActivity(prisma, userId, targetStudy.projectId, 'BLOCK_COPIED', `Bloc "${BLOCK_LABELS[source.type] || source.type}" copié depuis « ${sourceStudy.name} »`)

    return reply.status(201).send({ block: newBlock, targetStudyId, ...(avertissement ? { avertissement } : {}) })
  })

  // ── Dupliquer une étude entière ────────────────────────────────────────────
  fastify.post('/:id/duplicate', async (req, reply) => {
    const { id } = req.params
    const userId = req.user.id

    // Issue #83 relance (retour utilisateur·rice) : tri à deux clés sur tous
    // les enfants triables. Sans clé secondaire, si la source a des doublons
    // de `order` (race condition lors de la création de plusieurs questions
    // simultanées, ou ancien bug d'édition concurrente), Postgres renvoie
    // les rangs sur ties dans un ordre indéterminé. À la duplication, on
    // recopiait alors les questions dans cet ordre arbitraire — et la copie
    // semblait « mélangée » côté utilisateur·rice. On ajoute une clé
    // secondaire pour garantir un ordre déterministe : `createdAt` quand le
    // modèle le porte (Block, Question), `id` (UUID, donc stable) sinon
    // (Choice, MatrixItem, TrialSequenceStep n'ont pas de createdAt).
    const source = await prisma.study.findFirst({
      where: { id, project: { is: { OR: [{ ownerId: userId }, { collaborators: { some: { userId } } }] } } },
      include: {
        blocks: {
          orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
          include: {
            questions: {
              orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
              include: {
                choices:     { orderBy: [{ order: 'asc' }, { id: 'asc' }] },
                matrixItems: { orderBy: [{ order: 'asc' }, { id: 'asc' }] },
                conditions:  true,
              },
            },
            stimulusFiles: { select: { id: true, filename: true, originalName: true, mimetype: true, size: true, url: true, data: true, category: true, blockId: true } },
            sequenceSteps: { orderBy: [{ order: 'asc' }, { id: 'asc' }] },
          },
        },
        design: {
          include: { factors: { orderBy: { order: 'asc' }, include: { levels: { orderBy: { order: 'asc' } } } } },
        },
      },
    })
    if (!source) return reply.status(404).send({ error: 'Étude introuvable.' })

    // Créer la nouvelle étude
    const newStudy = await prisma.study.create({
      data: {
        name: `${source.name} (copie)`,
        description: source.description,
        status: 'DRAFT',
        metadata: source.metadata,
        projectId: source.projectId,
      },
    })

    // Map ancien blockId → nouveau blockId (pour le design ET les cibles des
    // blocs-logiques). Les blocs-logiques sont remappés après la boucle, une
    // fois blockIdMap complet (une cible peut être un bloc créé plus tard).
    const blockIdMap = {}
    const logicBlocksToRemap = []

    // Dupliquer les blocs
    //
    // Issue #83 relance (retour utilisateur·rice) : auparavant, on recopiait
    // simplement le champ `order` de chaque bloc depuis la source. Si la
    // source avait des valeurs `order` cassées (doublons, trous, NULL héritées
    // d'éditions antérieures), la duplication héritait du problème — et
    // l'ordre d'affichage des blocs devenait imprévisible dans l'étude
    // dupliquée. On renumérote désormais explicitement à partir de 0 dans
    // l'ordre de la source (déjà triée par order ASC à l'include ci-dessus).
    // Même fix que celui appliqué pour les questions/items/sequenceSteps
    // (bug 9 de la première vague de l'issue #83).
    for (let bIdx = 0; bIdx < source.blocks.length; bIdx++) {
      const block = source.blocks[bIdx]
      const newBlock = await prisma.block.create({
        data: { type: block.type, label: block.label, order: bIdx, settings: block.settings, studyId: newStudy.id },
      })
      blockIdMap[block.id] = newBlock.id
      if (block.type === 'LOGIC') logicBlocksToRemap.push({ newId: newBlock.id, settings: block.settings })

      // Dupliquer les questions
      //
      // Bug 9 (issue #83) : auparavant, on recopiait simplement le champ
      // `order` de chaque item depuis la source. Si la source avait des
      // valeurs `order` cassées (doublons, trous, NULL), la duplication
      // héritait du problème — et l'ordre d'affichage devenait imprévisible
      // dans l'étude dupliquée. On renumérote désormais explicitement à
      // partir de 0 dans l'ordre de la source (déjà triée par order ASC).
      // Correspondance ancien→nouvel ID de question, pour réécrire ensuite
      // settings._questionOrder (issue #143, point 21 — même cause que le 22).
      const qIdMap = {}
      for (let qIdx = 0; qIdx < block.questions.length; qIdx++) {
        const q = block.questions[qIdx]
        const newQ = await prisma.question.create({
          data: { code: q.code, type: q.type, text: q.text, required: q.required, randomize: q.randomize, order: qIdx, settings: q.settings, blockId: newBlock.id },
        })
        qIdMap[q.id] = newQ.id
        if (q.choices.length > 0) {
          await prisma.choice.createMany({
            data: q.choices.map((c, i) => ({ code: c.code, label: c.label, order: i, anchored: c.anchored, mediaUrl: c.mediaUrl, mediaType: c.mediaType, questionId: newQ.id })),
          })
        }
        if (q.matrixItems.length > 0) {
          await prisma.matrixItem.createMany({
            data: q.matrixItems.map((m, i) => ({ code: m.code, label: m.label, order: i, reversed: m.reversed, left: m.left, right: m.right, questionId: newQ.id })),
          })
        }
      }

      // Réécrire l'ordre d'affichage personnalisé du bloc avec les nouveaux IDs
      // (sinon _questionOrder pointe sur les anciens IDs → ordre cassé dans la
      // copie de l'étude — issue #143.21).
      const srcQOrder = Array.isArray(block.settings?._questionOrder) ? block.settings._questionOrder : null
      if (srcQOrder) {
        const remapped = srcQOrder.map((oldId) => qIdMap[oldId]).filter(Boolean)
        await prisma.block.update({
          where: { id: newBlock.id },
          data: { settings: { ...block.settings, _questionOrder: remapped } },
        })
      }

      // Dupliquer les fichiers stimulus (avec les données binaires)
      for (const sf of block.stimulusFiles) {
        await prisma.stimulusFile.create({
          data: { filename: sf.filename, originalName: sf.originalName, mimetype: sf.mimetype, size: sf.size, url: sf.url, data: sf.data, category: sf.category, blockId: newBlock.id },
        })
      }

      // Dupliquer les étapes de séquence (avec renumérotation explicite,
      // cf. note sur bug 9 ci-dessus pour la justification)
      if (block.sequenceSteps.length > 0) {
        await prisma.trialSequenceStep.createMany({
          data: block.sequenceSteps.map((s, i) => ({ type: s.type, order: i, settings: s.settings, blockId: newBlock.id })),
        })
      }
    }

    // Dupliquer le design expérimental
    // Map ancien levelId → nouveau (règles « condition expérimentale » des
    // blocs-logiques, remappées plus bas).
    const levelIdMap = new Map()
    if (source.design) {
      const newDesign = await prisma.experimentalDesign.create({
        data: {
          designType: source.design.designType,
          counterbalanceMethod: source.design.counterbalanceMethod,
          quotaMode: source.design.quotaMode,
          targetN: source.design.targetN,
          settings: source.design.settings,
          studyId: newStudy.id,
        },
      })
      for (const factor of source.design.factors) {
        const newFactor = await prisma.factor.create({
          data: { name: factor.name, type: factor.type, order: factor.order, designId: newDesign.id },
        })
        for (const level of factor.levels) {
          // Remapper les blockIds vers les nouveaux IDs
          const oldBlockIds = Array.isArray(level.blockIds) ? level.blockIds : []
          const newBlockIds = oldBlockIds.map(bid => blockIdMap[bid]).filter(Boolean)
          const newLevel = await prisma.factorLevel.create({
            data: { name: level.name, code: level.code, order: level.order, blockIds: newBlockIds, factorId: newFactor.id },
          })
          levelIdMap.set(level.id, newLevel.id)
        }
      }
    }

    // Remapper les blocs-logiques, une fois blocs ET niveaux créés :
    //  - cibles « aller à » vers les nouveaux IDs de blocs (issue #143,
    //    point 20) : sans ça, rules[].targetBlockId et defaultTargetBlockId
    //    pointaient sur les blocs de l'étude source → cible perdue ;
    //  - règles « condition expérimentale » (rules[].levelId) vers les
    //    nouveaux niveaux : sans ça, elles pointaient sur les niveaux de
    //    l'étude source et n'étaient jamais vraies dans la copie.
    for (const lb of logicBlocksToRemap) {
      const s = lb.settings || {}
      const remapId = (bid) => (bid ? (blockIdMap[bid] || null) : bid)
      const rules = Array.isArray(s.rules)
        ? s.rules.map((r) => ({ ...r, targetBlockId: remapId(r.targetBlockId) }))
        : s.rules
      const { settings } = remapperNiveauxRegles({ ...s, rules, defaultTargetBlockId: remapId(s.defaultTargetBlockId) }, levelIdMap)
      await prisma.block.update({ where: { id: lb.newId }, data: { settings } })
    }

    // Version initiale
    await prisma.studyVersion.create({ data: { studyId: newStudy.id, version: 1, snapshot: { blocks: [] } } })

    await logActivity(prisma, userId, source.projectId, 'STUDY_DUPLICATED', `Étude "${source.name}" dupliquée → "${newStudy.name}"`)

    return reply.status(201).send({ study: newStudy })
  })

  // ── Ajouter une question ──────────────────────────────────────────────────
  fastify.post('/:id/blocks/:blockId/questions', async (req, reply) => {
    const { blockId } = req.params
    const { code, type, text, required, randomize, settings, choices, matrixItems } = req.body

    // Types sans code variable ni texte requis
    const NO_CODE_TYPES = ['DISPLAY', 'IMAGE', 'AUDIO', 'VIDEO', 'TIMING', 'META_INFO', 'PAGE_BREAK']
    const NO_TEXT_TYPES = ['IMAGE', 'AUDIO', 'VIDEO', 'TIMING', 'META_INFO', 'PAGE_BREAK']
    if (!type) return reply.status(400).send({ error: 'type requis.' })
    if (!NO_CODE_TYPES.includes(type) && !code) return reply.status(400).send({ error: 'code requis.' })
    if (!NO_TEXT_TYPES.includes(type) && !text) return reply.status(400).send({ error: 'text requis.' })

    const lastQ = await prisma.question.findFirst({
      where: { blockId },
      orderBy: { order: 'desc' },
    })
    const order = (lastQ?.order ?? -1) + 1

    const question = await prisma.question.create({
      data: {
        code: code || null,
        type,
        text: sanitize(text) || '',
        required: required ?? true,
        randomize: randomize ?? false,
        order,
        settings: settings || {},
        blockId,
        choices: choices ? {
          create: choices.map((c, i) => ({
            code: c.code, label: c.label, order: i,
            anchored: c.anchored || false,
            mediaUrl: c.mediaUrl || null,
            mediaType: c.mediaType || null,
          }))
        } : undefined,
        matrixItems: matrixItems ? {
          create: matrixItems.map((m, i) => ({
            code: m.code, label: m.label, order: i,
            reversed: m.reversed || false,
            left: m.left || null,
            right: m.right || null,
          }))
        } : undefined,
      },
      include: {
        choices:     { orderBy: { order: 'asc' } },
        matrixItems: { orderBy: { order: 'asc' } },
        conditions:  true,
      },
    })

    await saveVersion(prisma, req.params.id, req.user.id)
    return reply.status(201).send({ question })
  })

  // ── Réordonner les questions d'un bloc ───────────────────────────────────
  fastify.put('/:id/blocks/:blockId/reorder-questions', async (req, reply) => {
    const { order } = req.body
    if (!Array.isArray(order)) return reply.status(400).send({ error: 'order doit être un tableau.' })
    await Promise.all(
      // Seulement les questions de ce bloc (les autres identifiants sont ignorés).
      order.map((questionId, index) =>
        prisma.question.updateMany({ where: { id: String(questionId), blockId: req.params.blockId }, data: { order: index } })
      )
    )
    return reply.send({ ok: true })
  })

  // ── Modifier une question ─────────────────────────────────────────────────
  fastify.put('/:id/blocks/:blockId/questions/:questionId', async (req, reply) => {
    const { questionId } = req.params
    const { code, type, text, required, randomize, settings, choices, matrixItems } = req.body

    // Code actuel (avant mise à jour) : sert à propager un éventuel renommage
    // aux conditions qui référencent ce code (issue #143, point 18).
    const before = await prisma.question.findUnique({ where: { id: questionId }, select: { code: true } })
    const oldCode = before?.code

    // Supprimer les anciens choix/items puis recréer
    await prisma.$transaction([
      prisma.choice.deleteMany({ where: { questionId } }),
      prisma.matrixItem.deleteMany({ where: { questionId } }),
    ])

    const question = await prisma.question.update({
      where: { id: questionId },
      data: {
        code: code || null,
        type,
        text: sanitize(text) || '',
        required: required ?? true,
        randomize: randomize ?? false,
        settings: settings || {},
        choices: choices ? {
          create: choices.map((c, i) => ({
            code: c.code, label: c.label, order: i,
            anchored: c.anchored || false,
            mediaUrl: c.mediaUrl || null,
            mediaType: c.mediaType || null,
          }))
        } : undefined,
        matrixItems: matrixItems ? {
          create: matrixItems.map((m, i) => ({
            code: m.code, label: m.label, order: i,
            reversed: m.reversed || false,
            left: m.left || null,
            right: m.right || null,
          }))
        } : undefined,
      },
      include: {
        choices:     { orderBy: { order: 'asc' } },
        matrixItems: { orderBy: { order: 'asc' } },
        conditions:  true,
      },
    })

    // Renommage de code → propager aux conditions qui le référencent, pour
    // qu'elles ne pointent plus dans le vide (issue #143, point 18) :
    //  - conditions d'affichage des autres questions (settings.displayCondition)
    //  - règles des blocs-logiques (settings.rules[].sourceQuestionCode)
    if (oldCode && code && oldCode !== code) {
      const studyId = req.params.id

      const questions = await prisma.question.findMany({
        where: { block: { is: { studyId } } },
        select: { id: true, settings: true },
      })
      for (const qq of questions) {
        const dc = qq.settings?.displayCondition
        if (!dc) continue
        // Format multi-conditions (issue #143.6) : remapper dans conditions[].
        if (Array.isArray(dc.conditions)) {
          if (dc.conditions.some((c) => c && c.sourceCode === oldCode)) {
            const conditions = dc.conditions.map((c) => (c && c.sourceCode === oldCode ? { ...c, sourceCode: code } : c))
            await prisma.question.update({
              where: { id: qq.id },
              data: { settings: { ...qq.settings, displayCondition: { ...dc, conditions } } },
            })
          }
        } else if (dc.sourceCode === oldCode) {
          await prisma.question.update({
            where: { id: qq.id },
            data: { settings: { ...qq.settings, displayCondition: { ...dc, sourceCode: code } } },
          })
        }
      }

      const logicBlocks = await prisma.block.findMany({
        where: { studyId, type: 'LOGIC' },
        select: { id: true, settings: true },
      })
      for (const lb of logicBlocks) {
        const rules = lb.settings?.rules
        if (Array.isArray(rules) && rules.some((r) => r.sourceQuestionCode === oldCode)) {
          const newRules = rules.map((r) => (r.sourceQuestionCode === oldCode ? { ...r, sourceQuestionCode: code } : r))
          await prisma.block.update({ where: { id: lb.id }, data: { settings: { ...lb.settings, rules: newRules } } })
        }
      }
    }

    await saveVersion(prisma, req.params.id, req.user.id)
    return reply.send({ question })
  })

  // ── Dupliquer une question ────────────────────────────────────────────────
  // Issue #83 point 6 : accepte un targetBlockId optionnel pour dupliquer
  // la question dans un AUTRE bloc QUESTION de la même étude (et non plus
  // uniquement dans le bloc d'origine). Si targetBlockId n'est pas fourni
  // ou égal au bloc source, comportement inchangé (copie dans le bloc
  // source). Le targetBlockId doit appartenir à la même étude (sinon 403).
  fastify.post('/:id/blocks/:blockId/questions/:questionId/duplicate', async (req, reply) => {
    const { id: studyId, blockId, questionId } = req.params
    const { targetBlockId } = req.body || {}

    const source = await prisma.question.findUnique({
      where: { id: questionId },
      include: {
        choices:     { orderBy: { order: 'asc' } },
        matrixItems: { orderBy: { order: 'asc' } },
      },
    })
    if (!source) return reply.status(404).send({ error: 'Question introuvable.' })

    // Détermine le bloc de destination (par défaut = bloc d'origine)
    let destinationBlockId = blockId
    if (targetBlockId && targetBlockId !== blockId) {
      // Vérifier que le bloc cible existe, est de type QUESTION et appartient
      // à la même étude — sinon refuser (sécurité multi-tenant)
      const targetBlock = await prisma.block.findUnique({
        where: { id: targetBlockId },
        select: { id: true, type: true, studyId: true },
      })
      if (!targetBlock || targetBlock.studyId !== studyId) {
        return reply.status(403).send({ error: 'Bloc cible introuvable ou non autorisé.' })
      }
      if (targetBlock.type !== 'QUESTION') {
        return reply.status(400).send({ error: 'La duplication n\'est possible que vers un bloc de type Questionnaire.' })
      }
      destinationBlockId = targetBlockId
    }

    // Prochain ordre dans le bloc de destination
    const lastQ = await prisma.question.findFirst({
      where: { blockId: destinationBlockId },
      orderBy: { order: 'desc' },
    })
    const nextOrder = (lastQ?.order ?? -1) + 1

    const duplicate = await prisma.question.create({
      data: {
        code: source.code ? `${source.code}_copy` : null,
        type: source.type,
        text: source.text,
        required: source.required,
        randomize: source.randomize,
        order: nextOrder,
        settings: source.settings || {},
        blockId: destinationBlockId,
        choices: source.choices.length ? {
          create: source.choices.map((c, i) => ({
            code: c.code, label: c.label, order: i,
            anchored: c.anchored || false,
            mediaUrl: c.mediaUrl || null,
            mediaType: c.mediaType || null,
          }))
        } : undefined,
        matrixItems: source.matrixItems.length ? {
          create: source.matrixItems.map((m, i) => ({
            code: m.code, label: m.label, order: i,
            reversed: m.reversed || false,
            left: m.left || null,
            right: m.right || null,
          }))
        } : undefined,
      },
      include: {
        choices:     { orderBy: { order: 'asc' } },
        matrixItems: { orderBy: { order: 'asc' } },
        conditions:  true,
      },
    })

    await saveVersion(prisma, req.params.id, req.user.id)
    return reply.status(201).send({ question: duplicate })
  })

  // ── Supprimer une question ────────────────────────────────────────────────
  fastify.delete('/:id/blocks/:blockId/questions/:questionId', async (req, reply) => {
    const { questionId } = req.params
    await prisma.question.delete({ where: { id: questionId } })
    await saveVersion(prisma, req.params.id, req.user.id)
    return reply.send({ message: 'Question supprimée.' })
  })
}

// ─── UTILITAIRES ──────────────────────────────────────────────────────────────

// userId (facultatif) : auteur de la modification, pour le cahier de
// laboratoire quand l'étude est en collecte.
async function saveVersion(prisma, studyId, userId = null) {
  try {
    const study = await prisma.study.findUnique({
      where: { id: studyId },
      include: {
        blocks: {
          orderBy: { order: 'asc' },
          include: {
            questions: {
              orderBy: { order: 'asc' },
              include: { choices: true, matrixItems: true, conditions: true },
            },
          },
        },
      },
    })

    await prisma.study.update({
      where: { id: studyId },
      data: {
        version: { increment: 1 },
        versions: {
          create: { version: study.version + 1, snapshot: { blocks: study.blocks } },
        },
      },
    })
    // Cahier de laboratoire : modification pendant la collecte (regroupée).
    await noterModificationPendantCollecte(prisma, { studyId, userId, statut: study.status, version: study.version + 1 })
  } catch { /* ne pas bloquer */ }
}

// Étude multilingue : { en: 3, de: 12 } = nombre de textes non traduits par
// langue configurée ; null si tout est traduit (ou si l'étude est monolingue).
async function missingTranslations(prisma, studyId) {
  const study = await prisma.study.findUnique({
    where: { id: studyId },
    include: {
      blocks: {
        orderBy: { order: 'asc' },
        include: {
          questions: { orderBy: { order: 'asc' }, include: { choices: { orderBy: { order: 'asc' } }, matrixItems: { orderBy: { order: 'asc' } } } },
          sequenceSteps: { orderBy: { order: 'asc' } },
        },
      },
    },
  })
  const i18n = study && study.metadata && typeof study.metadata === 'object' ? study.metadata.i18n : null
  const def = (i18n && i18n.defaultLang) || 'fr'
  const langs = (i18n && Array.isArray(i18n.languages) ? i18n.languages : []).filter((l) => l !== def)
  if (langs.length === 0) return null
  const missing = {}
  for (const l of langs) {
    const c = completeness(study, l)
    if (c.done < c.total) missing[l] = c.total - c.done
  }
  return Object.keys(missing).length ? missing : null
}

async function logActivity(prisma, userId, projectId, action, details) {
  try {
    await prisma.activityLog.create({ data: { userId, projectId, action, details } })
  } catch { /* ne pas bloquer */ }
}

module.exports = studyRoutes
