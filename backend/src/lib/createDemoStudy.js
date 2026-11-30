/**
 * Creates a demo study for a new user from the template.
 * Called during user registration, and on request for an existing account
 * (« Recréer l'étude de démonstration », route POST /api/projects/demo).
 *
 * Avec `complete` (par défaut), l'étude est ensuite remplie de données
 * fictives (lib/demoStudyData.js) : préenregistrement verrouillé, collecte
 * terminée, cahier de labo, écarts, description Open Science. Un échec de ce
 * remplissage ne bloque pas la création de l'étude elle-même.
 */
const template = require('./demoStudyTemplate.json')
const { seedDemoMedia } = require('./seedDemoMedia')
const { remplirDemo } = require('./demoStudyData')

// Nom exact du projet : sert aussi à exclure les démos des statistiques
// (routes/admin.js) et à limiter leur nombre par compte (routes/projects.js).
const NOM_PROJET_DEMO = 'Démo MindCraft'
const NOM_ETUDE ='Étude de démonstration (données fictives)'
const MENTION = ' Les participants, les réponses, le préenregistrement et le cahier de labo de cette étude sont fictifs.'

async function createDemoStudy(prisma, userId, { complete = true, maintenant = new Date(), log = console } = {}) {
  // 0. Seed demo media files into the DB if missing (idempotent)
  // Ensures IMAGE/AUDIO/MEDIA_RADIO/MEDIA_CHECKBOX questions of the
  // template have their underlying files available, even on a fresh
  // production DB or after a redeploy of the serverless container.
  try {
    await seedDemoMedia(prisma)
  } catch (err) {
    // Don't block demo creation if seeding fails
    console.error('[createDemoStudy] seedDemoMedia failed:', err.message)
  }

  // 1. Create project
  const project = await prisma.project.create({
    data: {
      name: NOM_PROJET_DEMO,
      // Démo complète (données fictives) : la carte du projet ne propose pas
      // de la remplacer (frontend/src/pages/dashboard.jsx).
      ...(complete ? { metadata: { demo: 'complete' } } : {}),
      description: 'Projet de démonstration — explorez toutes les fonctionnalités de la plateforme. Vous pouvez le supprimer à tout moment.',
      ownerId: userId,
    },
  })

  // 2. Create study
  const study = await prisma.study.create({
    data: {
      name: complete ? NOM_ETUDE : template.name,
      description: complete ? `${template.description}${MENTION}` : template.description,
      metadata: template.metadata || {},
      projectId: project.id,
    },
  })

  // 3. Create blocks with all nested data
  for (const blockTpl of template.blocks) {
    // _questionOrder référence des IDs de questions : ceux du modèle ne peuvent
    // pas correspondre aux questions créées ici, l'ordre vient donc de `order`.
    const { _questionOrder, ...blockSettings } = blockTpl.settings || {}
    const block = await prisma.block.create({
      data: {
        type: blockTpl.type,
        order: blockTpl.order,
        label: blockTpl.label || null,
        settings: blockSettings,
        studyId: study.id,
      },
    })

    // Questions
    for (const qTpl of (blockTpl.questions || [])) {
      await prisma.question.create({
        data: {
          code: qTpl.code || null,
          type: qTpl.type,
          text: qTpl.text || '',
          required: qTpl.required ?? true,
          randomize: qTpl.randomize ?? false,
          order: qTpl.order,
          settings: qTpl.settings || {},
          blockId: block.id,
          choices: (qTpl.choices?.length > 0) ? {
            create: qTpl.choices.map((c) => ({
              code: c.code,
              label: c.label,
              order: c.order,
              anchored: c.anchored || false,
              mediaUrl: c.mediaUrl || null,
              mediaType: c.mediaType || null,
            })),
          } : undefined,
          matrixItems: (qTpl.matrixItems?.length > 0) ? {
            create: qTpl.matrixItems.map((m) => ({
              code: m.code,
              label: m.label,
              order: m.order,
              reversed: m.reversed || false,
              left: m.left || null,
              right: m.right || null,
            })),
          } : undefined,
        },
      })
    }

    // Sequence steps
    for (const stepTpl of (blockTpl.sequenceSteps || [])) {
      await prisma.trialSequenceStep.create({
        data: {
          type: stepTpl.type,
          order: stepTpl.order,
          settings: stepTpl.settings || {},
          blockId: block.id,
        },
      })
    }

    // Stimulus files (text-based only — skip actual file uploads)
    for (const fileTpl of (blockTpl.stimulusFiles || [])) {
      await prisma.stimulusFile.create({
        data: {
          filename: fileTpl.filename,
          originalName: fileTpl.originalName,
          mimetype: fileTpl.mimetype,
          size: fileTpl.size || 0,
          url: fileTpl.url || '',
          category: fileTpl.category || null,
          blockId: block.id,
        },
      })
    }
  }

  // 4. Create experimental design
  if (template.design) {
    const design = await prisma.experimentalDesign.create({
      data: {
        designType: template.design.designType,
        counterbalanceMethod: template.design.counterbalanceMethod,
        quotaMode: template.design.quotaMode,
        targetN: template.design.targetN,
        settings: template.design.settings || {},
        studyId: study.id,
      },
    })

    for (const factorTpl of (template.design.factors || [])) {
      await prisma.factor.create({
        data: {
          name: factorTpl.name,
          type: factorTpl.type,
          order: factorTpl.order,
          designId: design.id,
          levels: (factorTpl.levels?.length > 0) ? {
            create: factorTpl.levels.map((l) => ({
              name: l.name,
              code: l.code,
              order: l.order,
            })),
          } : undefined,
        },
      })
    }
  }

  // 5. Create initial version snapshot
  await prisma.studyVersion.create({
    data: {
      studyId: study.id,
      version: 1,
      snapshot: {},
    },
  })

  // 6. Données fictives : préenregistrement, collecte, cahier de labo…
  if (complete) {
    try {
      await remplirDemo(prisma, { studyId: study.id, userId, maintenant })
    } catch (err) {
      log.error?.('[createDemoStudy] remplirDemo failed:', err.message)
    }
  }

  return { project, study }
}

module.exports = { createDemoStudy, NOM_PROJET_DEMO }
