// SPDX-License-Identifier: AGPL-3.0-or-later
'use strict'

const ExcelJS = require('exceljs')
const XLSX = require('xlsx')
const PDFDocument = require('pdfkit')
const { computeOrderedBlocks, orderInfoForSession } = require('../lib/blockOrder')
const { marquerAbandons } = require('../lib/abandonment')
const { appareilDeSession } = require('../lib/device')
const { redemarragesParParticipant, blocsDesRedemarrages } = require('../lib/redemarrages')
const { empreinteEtude } = require('../lib/freeze')
const { noterPremierExport } = require('../lib/deviations')
const { versionsPourPeriode, texteVersions } = require('../lib/versions')
const { structureEtude } = require('../lib/structure')
const { fichiersReferences } = require('../lib/importStructure')
const { creerZip } = require('../lib/zip')
const { sourcesFermees, sourceFermeeDe, colonnesFermees, celluleRangFerme, texteCodebookFerme } = require('../lib/reprise')
const { roleDansEtude, ROLES_ECRITURE } = require('../lib/acces')
const { masquerReponses } = require('../lib/anonymisation')
const { noterAuto } = require('../lib/notebook')
const { indexerReponses } = require('../lib/indexReponses')

module.exports = async function exportRoutes(fastify) {
  const { prisma } = fastify

  // ── Helpers ────────────────────────────────────────────────────────────────

  // Exports (/:id/export/*) : propriétaire et collaborateurs ÉDITEURS. Avant,
  // seul le propriétaire : une collaboratrice recevait 404 sur tous les
  // exports, sans message. Un LECTEUR reçoit 403 avec une explication ; un
  // non-membre, 404 (voir lib/acces.js). Les codebooks des versions figées
  // (/:id/freezes/…) restent lisibles par tous les collaborateurs.
  async function accesExport(req, reply) {
    const acces = await roleDansEtude(prisma, req.params.id, req.user?.id)
    if (!acces) return reply.status(404).send({ error: 'Étude introuvable.' })
    if (!ROLES_ECRITURE.includes(acces.role)) {
      return reply.status(403).send({ error: 'les collaborateurs en lecture seule ne peuvent pas exporter. Demandez au propriétaire du projet un accès en édition' })
    }
    // Export des réponses d'origine (sans les masques d'anonymisation) :
    // propriétaire seulement.
    if (brutDemande(req) && acces.role !== 'OWNER') {
      return reply.status(403).send({ error: 'seul le propriétaire du projet peut exporter les réponses d\'origine (non masquées)' })
    }
  }

  async function loadStudy(studyId, userId) {
    return prisma.study.findFirst({
      where: { id: studyId, project: { is: { OR: [{ ownerId: userId }, { collaborators: { some: { userId, role: 'EDITOR' } } }] } } },
      include: {
        blocks: {
          include: {
            questions: {
              include: { choices: { orderBy: { order: 'asc' } }, matrixItems: { orderBy: { order: 'asc' } } },
              orderBy: { order: 'asc' },
            },
            stimulusFiles: { select: { id: true, filename: true, originalName: true, mimetype: true, size: true, url: true, category: true, createdAt: true, blockId: true } },
            sequenceSteps: { orderBy: { order: 'asc' } },
          },
          orderBy: { order: 'asc' },
        },
        design: {
          include: {
            factors: {
              include: { levels: { orderBy: { order: 'asc' } } },
              orderBy: { order: 'asc' },
            },
          },
        },
      },
    })
  }

  // Charge les visites de page pour une étude, indexées par participant puis
  // par bloc (pour récupérer la 1re visite quand un·e participant·e revient
  // sur un même bloc, ce qui peut arriver dans des scénarios avec navigation
  // arrière hypothétique). Renvoie { pid → { blockId → ISO timestamp } }.
  async function loadPageVisits(studyId) {
    const visits = await prisma.pageVisit.findMany({
      where: { studyId },
      orderBy: { visitedAt: 'asc' },
    })
    const byPid = {}
    for (const v of visits) {
      if (!byPid[v.participantId]) byPid[v.participantId] = {}
      // On garde la PREMIÈRE visite uniquement (les éventuelles re-visites
      // ultérieures sont écrasées par le check ci-dessous).
      if (!byPid[v.participantId][v.blockId]) {
        byPid[v.participantId][v.blockId] = v.visitedAt.toISOString()
      }
    }
    return byPid
  }

  // Option d'export « Uniquement les participants ayant terminé » (?completed=1).
  // ?brut=1 : réponses d'origine, sans les masques d'anonymisation
  // (propriétaire seulement, voir accesExport ; tracé dans le cahier de labo).
  const brutDemande = (req) => req.query.brut === '1' || req.query.brut === 'true'
  async function noterExportBrut(req, format) {
    if (!brutDemande(req)) return
    await noterAuto(prisma, { studyId: req.params.id, userId: req.user.id, event: 'EXPORT_NON_MASQUE', content: `Export ${format} des réponses d'origine, sans les masques d'anonymisation.` })
  }
  const completedOnlyFrom = (req) => req.query.completed === '1' || req.query.completed === 'true'
  // Option d'export « Inclure le type d'appareil » (?device=1) : colonne
  // `appareil` (ordinateur / mobile / tablette) dans les exports par participant.
  const includeDeviceFrom = (req) => req.query.device === '1' || req.query.device === 'true'
  // Option « Inclure la version de l'étude » (?studyVersion=1) : colonne
  // `version_etude` = version vue par chaque participant (vide avant l'ajout
  // de cette mesure).
  const includeVersionFrom = (req) => req.query.studyVersion === '1' || req.query.studyVersion === 'true'

  // Colonne `redemarrage_blocs` : nom du bloc où a eu lieu chaque redémarrage
  // (le dernier bloc affiché avant de revenir au début), séparés par « | ».
  // Vide pour une passation d'une traite.
  function nomsBlocsRedemarrage(study, blockIds) {
    if (!Array.isArray(blockIds) || blockIds.length === 0) return ''
    const parId = new Map((study.blocks || []).map((b) => [b.id, String(b.settings?.name || b.label || `bloc_${(b.order ?? 0) + 1}`)]))
    return blockIds.map((id) => parId.get(id) || id).join(' | ')
  }

  async function loadResponses(studyId, { completedOnly = false, brut = false } = {}) {
    // Statuts à jour avant l'export : passations abandonnées selon le délai
    // fixé dans l'onglet Design (sans délai, rien ne change).
    try {
      const design = await prisma.experimentalDesign.findUnique({ where: { studyId }, select: { settings: true } })
      await marquerAbandons(prisma, studyId, design, { force: true })
    } catch (err) { fastify.log.warn({ err }, 'marquage des abandons impossible') }

    const [questionResponsesRaw, trialResponsesRaw, externalTaskResponsesRaw, sessionsRaw, visites] = await Promise.all([
      prisma.questionResponse.findMany({
        where: { studyId },
        orderBy: [{ participantId: 'asc' }, { createdAt: 'asc' }],
      }),
      prisma.trialResponse.findMany({
        where: { studyId },
        orderBy: [{ participantId: 'asc' }, { blockId: 'asc' }, { trialIndex: 'asc' }],
      }),
      prisma.externalTaskResponse.findMany({
        where: { studyId },
        orderBy: [{ participantId: 'asc' }, { createdAt: 'asc' }],
      }),
      prisma.participantSession.findMany({
        where: { studyId },
        orderBy: { participantId: 'asc' },
        include: {
          conditionAssignments: {
            include: { factorLevel: { include: { factor: true } } },
          },
        },
      }),
      // Arrivées sur les blocs : nombre de redémarrages (lib/redemarrages.js).
      prisma.pageVisit.findMany({
        where: { studyId },
        select: { participantId: true, blockId: true, visitedAt: true },
      }),
    ])
    const redemarrages = redemarragesParParticipant(visites)
    const blocsRedemarrage = blocsDesRedemarrages(visites)

    // Garde anti-pollution prévisualisation : ne retourner que les réponses
    // associées à un *vrai* participant (= ayant une ParticipantSession allouée
    // par /sessions/allocate). Les prévisualisations chercheur ne créent jamais
    // de session — leurs réponses sont donc automatiquement exclues, y compris
    // celles éventuellement présentes en base avant le correctif anti-pollution.
    // Avec l'option « uniquement les participants ayant terminé », seules les
    // sessions COMPLETED sont gardées — et donc seules leurs réponses.
    const sessions = completedOnly ? sessionsRaw.filter((s) => s.status === 'COMPLETED') : sessionsRaw
    const realPids = new Set(sessions.map((s) => s.participantId))
    // Anonymisation : passages des réponses libres masqués par le chercheur
    // (« Paul Durand » → « [NOM] »), appliqués à TOUS les exports de données
    // qui passent par ici. La réponse d'origine reste en base.
    const masquages = brut ? [] : await prisma.masquage.findMany({ where: { studyId }, select: { responseId: true, texte: true, etiquette: true } })
    const questionResponses     = masquerReponses(questionResponsesRaw.filter((r) => realPids.has(r.participantId)), masquages)
    const trialResponses        = trialResponsesRaw.filter((r) => realPids.has(r.participantId))
    const externalTaskResponses = externalTaskResponsesRaw.filter((r) => realPids.has(r.participantId))

    const conditionMap = {}
    for (const s of sessions) {
      const conds = {}
      for (const ca of s.conditionAssignments) {
        conds[ca.factorLevel.factor.name] = ca.factorLevel.code
      }
      conditionMap[s.participantId] = {
        conds,
        status: s.status,
        allocatedAt: s.allocatedAt,
        startedAt: s.startedAt,
        completedAt: s.completedAt,
        blockOrder: s.blockOrder,
        // Langue de passation (étude multilingue) — enregistrée par le runner
        // à l'allocation de la session ; vide pour les sessions antérieures.
        lang: (s.metadata && typeof s.metadata === 'object' && s.metadata.lang) || '',
        appareil: appareilDeSession(s.metadata),
        versionEtude: (s.metadata && typeof s.metadata === 'object' && Number.isInteger(s.metadata.version)) ? s.metadata.version : '',
        // Vide si aucune arrivée enregistrée (passation sans page affichée).
        redemarrages: redemarrages[s.participantId] ?? '',
        // Bloc(s) où ont eu lieu les redémarrages (identifiants ; noms à l'export).
        blocsRedemarrage: blocsRedemarrage[s.participantId] || [],
      }
    }

    return { questionResponses, trialResponses, externalTaskResponses, sessions, conditionMap }
  }

  // Participants des exports « une ligne par participant » (CSV questionnaires,
  // onglet Questions des classeurs) : ceux des sessions retenues, triées par
  // participantId. Avant, la liste venait des réponses enregistrées : comme
  // un bloc de questions n'envoie ses réponses qu'à la fin du bloc, une
  // passation interrompue en plein questionnaire n'en avait souvent aucune et
  // manquait au fichier, même avec « uniquement les participants ayant
  // terminé » décoché.
  function participantsExportes(sessions) {
    return [...new Set(sessions.map((s) => s.participantId))]
  }

  function escapeCSV(v, protegerExcel = false) {
    let s = String(v ?? '')
    // Option « Protéger pour Excel » (?excel=1, décochée par défaut) : une
    // réponse qui commence par = + - @ (ou tabulation) serait lue par Excel
    // comme une formule ; une apostrophe devant la fait lire comme du texte.
    // Les nombres (-3, +2.5) ne sont jamais modifiés.
    if (protegerExcel === true && /^[=+\-@\t\r]/.test(s) && !/^[+-]?\d+([.,]\d+)?(e[+-]?\d+)?$/i.test(s)) s = `'${s}`
    return s.includes(',') || s.includes('"') || s.includes('\n')
      ? `"${s.replace(/"/g, '""')}"`
      : s
  }
  const echappeurCSV = (req) => {
    const proteger = req.query.excel === '1' || req.query.excel === 'true'
    return (v) => escapeCSV(v, proteger)
  }

  // Étude multilingue = au moins une langue de traduction configurée.
  function isMultilingual(study) {
    const i18n = study && study.metadata && typeof study.metadata === 'object' ? study.metadata.i18n : null
    return !!(i18n && Array.isArray(i18n.languages) && i18n.languages.length > 0)
  }

  function jsonVal(v) {
    if (v === null || v === undefined) return ''
    if (typeof v === 'object') return JSON.stringify(v)
    return String(v)
  }

  // Champ `response` d'un essai : objet { keyLabel, expected, feedbackShown }
  // (ou chaîne JSON selon l'ancienneté de l'enregistrement, ou absent).
  function trialExtras(response) {
    let obj = response
    if (typeof obj === 'string') { try { obj = JSON.parse(obj) } catch { obj = null } }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { expected: '', feedbackShown: '' }
    return { expected: obj.expected ?? '', feedbackShown: obj.feedbackShown ?? '' }
  }

  // ── Échelle d'une question matricielle (MATRIX, SEMANTIC_DIFF, SIDE_BY_SIDE)
  //    pour calculer la valeur inversée des items marqués « reversed ».
  function getScaleConfig(question) {
    const s = question.settings || {}
    if (question.type === 'SEMANTIC_DIFF') return { length: Number(s.columns) || 7, start: Number(s.startFrom ?? 1) }
    if (question.type === 'SIDE_BY_SIDE')  return { length: Number(s.columns) || 5, start: 1 }
    // MATRIX par défaut
    return { length: Number(s.columns) || 5, start: Number(s.startFrom ?? 1) }
  }

  // Renvoie la valeur inversée sur une échelle [start..start+length-1].
  // Conserve les valeurs vides ou non numériques telles quelles.
  function reverseValue(rawValue, scale) {
    if (rawValue === null || rawValue === undefined || rawValue === '') return ''
    const num = Number(rawValue)
    if (Number.isNaN(num)) return ''
    const max = scale.start + scale.length - 1
    return scale.start + max - num
  }

  // ── GET /:id/export/csv ────────────────────────────────────────────────────
  // Wide-format: one row per participant, one column per question code

  fastify.get('/:id/export/csv', { onRequest: [fastify.authenticate, accesExport] }, async (req, reply) => {
    const { id } = req.params
    const escapeCSV = echappeurCSV(req)
    // Option : inclure une colonne par bloc avec l'heure d'arrivée du·de la
    // participant·e (utile pour calculer le temps passé sur chaque page et
    // détecter les passations bâclées). Toujours enregistré en base, c'est
    // l'inclusion dans le CSV qui est optionnelle.
    const includePageTimings = req.query.pageTimings === '1' || req.query.pageTimings === 'true'
    // Option : inclure une colonne rt_<question> par question avec le temps de
    // réponse (ms, entre l'affichage de la page et la dernière modification
    // de la réponse). Enregistré depuis l'ajout de la colonne rtMs ; vide
    // pour les réponses antérieures.
    const includeRt = req.query.rt === '1' || req.query.rt === 'true'

    const study = await loadStudy(id, req.user.id)
    if (!study) return reply.status(404).send({ error: 'Étude introuvable.' })

    const { questionResponses, sessions, conditionMap } = await loadResponses(id, { completedOnly: completedOnlyFrom(req), brut: brutDemande(req) })
    await noterExportBrut(req, 'CSV')
    const pageVisitsByPid = includePageTimings ? await loadPageVisits(id) : {}
    const factorNames = study.design?.factors.map((f) => f.name) ?? []

    // Codes de questions présents dans PLUSIEURS blocs : on préfixe alors la
    // colonne par le nom du bloc et on filtre la réponse par bloc, sinon les
    // réponses s'écrasent (ex. « LegitFraud » / « Indices » répétés dans les
    // 15 blocs mails ne donnaient qu'une seule colonne). Les codes uniques
    // restent inchangés.
    const blockNameSlug = (block) => String(block.settings?.name || block.label || `bloc_${(block.order ?? 0) + 1}`)
      .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '')
    const codeBlocks = {}
    for (const block of study.blocks) {
      if (block.type !== 'QUESTION') continue
      for (const q of (block.questions || [])) {
        if (!q.code) continue
        ;(codeBlocks[q.code] = codeBlocks[q.code] || new Set()).add(block.id)
      }
    }
    const isDupCode = (code) => (codeBlocks[code]?.size || 0) > 1

    // Collect columns in block order — expand matrix/semantic-diff/side-by-side into individual item columns
    const MATRIX_TYPES = ['MATRIX', 'SEMANTIC_DIFF', 'SIDE_BY_SIDE']
    const columns = []              // { header, questionCode, itemCode?, scale?, reversed?, blockId? }
    const seenHeaders = new Set()

    // ── Reprise des réponses (représentations sociales) ────────────────────
    // « Liste de mots » (EVOC) → une colonne par mot : EVOC1..EVOCn (le mot).
    // Classement dynamique      → CLASSEMENT1..n = le code du mot classé à ce rang
    //                             (ex. EVOC3 = 3ᵉ mot évoqué placé au rang 1).
    // Matrice dynamique         → JUGEMENT<EVOC>1..n = la valeur pour chaque mot.
    // n = nombre max de mots observé pour la « Liste de mots » source.
    const maxLenByCode = {}
    for (const r of questionResponses) {
      if (Array.isArray(r.value)) {
        const n = r.value.filter((w) => String(w).trim() !== '').length
        if (n > (maxLenByCode[r.questionCode] || 0)) maxLenByCode[r.questionCode] = n
      }
    }
    const wordListCfgByCode = {}
    for (const b of study.blocks) {
      if (b.type !== 'QUESTION') continue
      for (const qq of (b.questions || [])) {
        if (qq.type !== 'WORD_LIST' || !qq.code) continue
        const mx = Number(qq.settings?.maxWords), mn = Number(qq.settings?.minWords)
        wordListCfgByCode[qq.code] = (Number.isFinite(mx) && mx > 0) ? mx : (Number.isFinite(mn) && mn > 0 ? mn : 1)
      }
    }
    const countForSource = (srcCode) => maxLenByCode[srcCode] || wordListCfgByCode[srcCode] || 1
    // Reprise d'une liste fermée (cases cochées, catégorie d'un glisser-déposer) : lib/reprise.js.
    const sourcesF = sourcesFermees(study)

    for (const block of study.blocks) {
      if (block.type === 'QUESTION') {
        for (const q of block.questions) {
          if (q.type === 'PAGE_BREAK') continue // mise en page : aucune donnée
          const dup = isDupCode(q.code)
          const pfx = dup ? `${blockNameSlug(block)}_` : ''
          const bId = dup ? block.id : null
          const srcFermee = sourceFermeeDe(q, sourcesF)
          if (srcFermee) {
            for (const col of colonnesFermees(q, srcFermee, { pfx, blockId: bId, scale: q.type === 'MATRIX' ? getScaleConfig(q) : null })) {
              if (!seenHeaders.has(col.header)) { seenHeaders.add(col.header); columns.push(col) }
            }
          } else if (MATRIX_TYPES.includes(q.type) && q.matrixItems?.length > 0) {
            const scale = getScaleConfig(q)
            for (const item of q.matrixItems) {
              // Toujours exporter la valeur brute (pas de suffixe)
              const rawHeader = `${pfx}${q.code}_${item.code}`
              if (!seenHeaders.has(rawHeader)) {
                seenHeaders.add(rawHeader)
                columns.push({ header: rawHeader, questionCode: q.code, itemCode: item.code, scale, blockId: bId })
              }
              // Item inversé → ajouter une 2e colonne _R avec la valeur recodée
              if (item.reversed) {
                const revHeader = `${pfx}${q.code}_${item.code}_R`
                if (!seenHeaders.has(revHeader)) {
                  seenHeaders.add(revHeader)
                  columns.push({ header: revHeader, questionCode: q.code, itemCode: item.code, scale, reversed: true, blockId: bId })
                }
              }
            }
          } else if (q.type === 'WORD_LIST' || (q.settings?.itemsSource?.fromCode && (q.type === 'RANKING' || q.type === 'MATRIX'))) {
            // Colonnes EVOC (une par mot) — voir bloc « Reprise des réponses ».
            const isWL = q.type === 'WORD_LIST'
            const srcCode = isWL ? q.code : q.settings.itemsSource.fromCode
            const N = countForSource(srcCode)
            const marker = `${pfx}${q.code}#reprise`
            if (!seenHeaders.has(marker)) {
              seenHeaders.add(marker)
              for (let i = 1; i <= N; i++) {
                if (isWL) {
                  columns.push({ header: `${pfx}${q.code}${i}`, questionCode: q.code, blockId: bId, wlIdx: i })
                } else if (q.type === 'RANKING') {
                  columns.push({ header: `${pfx}${q.code}${i}`, questionCode: q.code, blockId: bId, rankPos: i, srcCode })
                } else {
                  columns.push({ header: `${pfx}${q.code}${srcCode}${i}`, questionCode: q.code, blockId: bId, matIdx: i })
                }
              }
            }
          } else {
            const header = `${pfx}${q.code}`
            if (!seenHeaders.has(header)) {
              seenHeaders.add(header)
              columns.push({ header, questionCode: q.code, blockId: bId })
            }
          }
        }
      }
    }

    // Valeur d'une colonne de reprise pour un·e participant·e (format EVOC).
    // `value` = la réponse à la question de la colonne (tableau pour WORD_LIST
    // et RANKING, objet {w1,w2…} pour MATRIX).
    const repriseCell = (col, value) => {
      if (col.wlIdx) {
        const words = Array.isArray(value) ? value.filter((w) => String(w).trim() !== '') : []
        return words[col.wlIdx - 1] ?? ''
      }
      if (col.rankPos && col.ferme) return celluleRangFerme(col, value)
      if (col.rankPos) {
        const arr = Array.isArray(value) ? value : []
        const m = /^w(\d+)$/.exec(String(arr[col.rankPos - 1] || ''))
        return m ? `${col.srcCode}${m[1]}` : ''
      }
      if (col.matIdx) {
        const obj = (value && typeof value === 'object' && !Array.isArray(value)) ? value : {}
        return obj[`w${col.matIdx}`] ?? ''
      }
      return jsonVal(value)
    }
    const isReprise = (col) => col.wlIdx || col.rankPos || col.matIdx
    const condCols = factorNames.map((f) => `condition_${f}`)

    // Colonnes d'ordre de présentation des blocs (within + randomGroup).
    // ordre_blocs = séquence lisible ; pos_<bloc> = position 1-based par bloc.
    const orderedBlocks = computeOrderedBlocks(study)
    const orderCols = orderedBlocks.length > 0
      ? ['ordre_blocs', ...orderedBlocks.map((ob) => `pos_${ob.slug}`)]
      : []

    // Colonnes timing par bloc (uniquement si l'option `pageTimings=1` est
    // activée). Nom de colonne : time_block_<ordre>_<nom> où <nom> est le
    // nom personnalisé du bloc, ou son type si non renseigné. Permet de
    // retrouver à quel bloc correspond chaque colonne.
    const slug = (s) => String(s || '').toLowerCase()
      .normalize('NFD').replace(/[̀-ͯ]/g, '')   // retire les accents
      .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30)
    const pageTimingCols = includePageTimings
      ? study.blocks.map((b, i) => {
          const name = b.settings?.name || b.label || b.type.toLowerCase()
          return { header: `time_block_${i + 1}_${slug(name)}`, blockId: b.id }
        })
      : []

    // Colonnes temporelles par défaut :
    //   allocatedAt  = ouverture de la page MindCraft (création de la session)
    //   startedAt    = affichage de la 1re page, juste après ; fixé une seule
    //                  fois (un retour sur la page reprend la même session)
    //   completedAt  = arrivée sur la dernière page (debriefing)
    //   duration_sec = completedAt − startedAt (en secondes), utile pour
    //                  filtrer sur le temps total de passation.
    // Colonnes de temps de réponse (option `rt=1`) : une par question (pas
    // par item de matrice), dans l'ordre des blocs, nommées rt_<code> avec le
    // même préfixe de bloc que la colonne de réponse en cas de code dupliqué.
    const rtCols = []
    if (includeRt) {
      const seenRt = new Set()
      for (const c of columns) {
        const key = `${c.blockId || ''}|${c.questionCode}`
        if (seenRt.has(key)) continue
        seenRt.add(key)
        const pfx = c.header.startsWith(`${c.questionCode}`) ? '' : c.header.slice(0, c.header.indexOf(c.questionCode))
        rtCols.push({ header: `rt_${pfx}${c.questionCode}`, questionCode: c.questionCode, blockId: c.blockId })
      }
    }

    // Colonne `lang` uniquement pour les études multilingues : les exports
    // des études existantes gardent exactement leurs colonnes.
    const langCols = isMultilingual(study) ? ['lang'] : []
    const deviceCols = includeDeviceFrom(req) ? ['appareil'] : []
    const versionCols = includeVersionFrom(req) ? ['version_etude'] : []

    const headers = [
      'participantId', 'status',
      'allocatedAt', 'startedAt', 'completedAt', 'duration_sec',
      ...langCols,
      ...deviceCols,
      ...versionCols,
      ...condCols,
      ...orderCols,
      ...columns.map((c) => c.header),
      ...pageTimingCols.map((c) => c.header),
      ...rtCols.map((c) => c.header),
      // Toujours présentes, en dernières colonnes : ne décalent pas les autres.
      'redemarrages',
      'redemarrage_blocs',
    ]

    // Une ligne par passation retenue (toutes, ou seulement les terminées
    // avec ?completed=1), même sans aucune réponse enregistrée.
    const reponseDe = indexerReponses(questionResponses)
    const pids = participantsExportes(sessions)
    const rows = pids.map((pid) => {
      const info = conditionMap[pid] || {}
      const startedAt = info.startedAt ? info.startedAt.toISOString() : ''
      const completedAt = info.completedAt ? info.completedAt.toISOString() : ''
      const duration = info.startedAt && info.completedAt
        ? Math.round((info.completedAt - info.startedAt) / 1000)
        : ''
      const row = [
        pid,
        info.status ?? '',
        info.allocatedAt ? info.allocatedAt.toISOString() : '',
        startedAt,
        completedAt,
        duration,
      ]
      if (langCols.length) row.push(info.lang ?? '')
      if (deviceCols.length) row.push(info.appareil ?? '')
      if (versionCols.length) row.push(info.versionEtude ?? '')
      for (const f of factorNames) row.push(info.conds?.[f] ?? '')
      // Ordre de présentation des blocs (within + randomGroup)
      if (orderCols.length > 0) {
        const { positions, readable } = orderInfoForSession(info.blockOrder, orderedBlocks)
        row.push(readable)
        for (const ob of orderedBlocks) row.push(positions[ob.slug])
      }
      for (const col of columns) {
        const r = reponseDe(pid, col)
        if (!r) { row.push(''); continue }
        if (col.itemCode) {
          // Matrix-type: extract individual item value from JSON
          const val = typeof r.value === 'object' ? r.value : (typeof r.value === 'string' ? (() => { try { return JSON.parse(r.value) } catch { return {} } })() : {})
          const raw = val[col.itemCode] ?? ''
          row.push(col.reversed && col.scale ? reverseValue(raw, col.scale) : raw)
        } else if (isReprise(col)) {
          row.push(repriseCell(col, r.value))
        } else {
          row.push(jsonVal(r.value))
        }
      }
      // Timing par bloc (heure d'arrivée), si option activée
      const visits = pageVisitsByPid[pid] || {}
      for (const col of pageTimingCols) row.push(visits[col.blockId] ?? '')
      // Temps de réponse par question, si option activée
      for (const col of rtCols) {
        const r = reponseDe(pid, col)
        row.push(r && r.rtMs != null ? r.rtMs : '')
      }
      row.push(info.redemarrages ?? '')
      row.push(nomsBlocsRedemarrage(study, info.blocsRedemarrage))
      return row.map(escapeCSV).join(',')
    })

    const csv = [headers.map(escapeCSV).join(','), ...rows].join('\n')
    await noterPremierExport(prisma, id) // datation des écarts au préenregistrement
    reply
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="questions_${id}.csv"`)
      .send(csv)
  })

  // ── GET /:id/export/csv-trials ─────────────────────────────────────────────

  fastify.get('/:id/export/csv-trials', { onRequest: [fastify.authenticate, accesExport] }, async (req, reply) => {
    const { id } = req.params
    const escapeCSV = echappeurCSV(req)
    const study = await loadStudy(id, req.user.id)
    if (!study) return reply.status(404).send({ error: 'Étude introuvable.' })

    const { trialResponses, conditionMap } = await loadResponses(id, { completedOnly: completedOnlyFrom(req) })
    const factorNames = study.design?.factors.map((f) => f.name) ?? []
    const condCols = factorNames.map((f) => `condition_${f}`)

    // `expected` et `feedbackShown` (réponse attendue, feedback affiché)
    // proviennent du champ `response` de l'essai ; colonnes ajoutées en fin
    // de ligne, vides pour les essais antérieurs à leur enregistrement.
    const headers = [
      'participantId', ...condCols,
      'blockId', 'phase', 'phaseName', 'trialIndex', 'stimulusFile', 'stimulusCategory',
      'keyPressed', 'correct', 'rtMs', 'response', 'expected', 'feedbackShown',
    ]

    const rows = trialResponses.map((r) => {
      const info = conditionMap[r.participantId] || {}
      const extras = trialExtras(r.response)
      const row = [r.participantId, ...factorNames.map((f) => info.conds?.[f] ?? ''),
        r.blockId, r.phase ?? '', r.phaseName ?? '', r.trialIndex, r.stimulusFile ?? '', r.stimulusCategory ?? '',
        r.keyPressed ?? '', r.correct ?? '', r.rtMs ?? '', jsonVal(r.response), extras.expected, extras.feedbackShown]
      return row.map(escapeCSV).join(',')
    })

    const csv = [headers.map(escapeCSV).join(','), ...rows].join('\n')
    await noterPremierExport(prisma, id) // datation des écarts au préenregistrement
    reply
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="trials_${id}.csv"`)
      .send(csv)
  })

  // ── GET /:id/export/csv-external ────────────────────────────────────────────
  // Déplie les résultats JSON des tâches externes embarquées en lignes CSV

  fastify.get('/:id/export/csv-external', { onRequest: [fastify.authenticate, accesExport] }, async (req, reply) => {
    const { id } = req.params
    const escapeCSV = echappeurCSV(req)
    const study = await loadStudy(id, req.user.id)
    if (!study) return reply.status(404).send({ error: 'Étude introuvable.' })

    const { externalTaskResponses, conditionMap } = await loadResponses(id, { completedOnly: completedOnlyFrom(req) })
    const factorNames = study.design?.factors.map((f) => f.name) ?? []
    const condCols = factorNames.map((f) => `condition_${f}`)

    if (externalTaskResponses.length === 0) {
      return reply
        .header('Content-Type', 'text/csv; charset=utf-8')
        .header('Content-Disposition', `attachment; filename="external_${id}.csv"`)
        .send('participantId,' + condCols.join(',') + ',blockId\n')
    }

    // Collecter toutes les clés présentes dans les résultats pour construire le header
    const dataKeys = new Set()
    for (const etr of externalTaskResponses) {
      const rows = Array.isArray(etr.data) ? etr.data : [etr.data]
      for (const row of rows) {
        if (row && typeof row === 'object') Object.keys(row).forEach((k) => dataKeys.add(k))
      }
    }
    const sortedKeys = [...dataKeys].sort()
    // Colonne `partial` (1 = tâche interrompue, résultats reçus en cours de
    // tâche) seulement s'il y a de telles lignes : sinon, colonnes inchangées.
    const partialCols = externalTaskResponses.some((e) => e.partial) ? ['partial'] : []
    const headers = ['participantId', ...condCols, 'blockId', ...sortedKeys, ...partialCols]

    const csvRows = []
    for (const etr of externalTaskResponses) {
      const info = conditionMap[etr.participantId] || {}
      const prefix = [etr.participantId, ...factorNames.map((f) => info.conds?.[f] ?? ''), etr.blockId]
      const rows = Array.isArray(etr.data) ? etr.data : [etr.data]
      for (const row of rows) {
        const vals = [...prefix, ...sortedKeys.map((k) => jsonVal(row?.[k]))]
        if (partialCols.length) vals.push(etr.partial ? 1 : 0)
        csvRows.push(vals.map(escapeCSV).join(','))
      }
    }

    const csv = [headers.map(escapeCSV).join(','), ...csvRows].join('\n')
    await noterPremierExport(prisma, id) // datation des écarts au préenregistrement
    reply
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="external_${id}.csv"`)
      .send(csv)
  })

  // ── GET /:id/export/csv-external-markers ───────────────────────────────────
  // Marqueurs envoyés par les tâches externes (mindcraft:marker), enregistrés
  // au fil de la tâche : un marqueur par ligne, avec ses données d'essai. Seule
  // source côté MindCraft pour une tâche interrompue qui ne publie pas de
  // résultats partiels.

  fastify.get('/:id/export/csv-external-markers', { onRequest: [fastify.authenticate, accesExport] }, async (req, reply) => {
    const { id } = req.params
    const escapeCSV = echappeurCSV(req)
    const study = await loadStudy(id, req.user.id)
    if (!study) return reply.status(404).send({ error: 'Étude introuvable.' })

    const { externalTaskResponses, conditionMap } = await loadResponses(id, { completedOnly: completedOnlyFrom(req) })
    const factorNames = study.design?.factors.map((f) => f.name) ?? []
    const { headers, rows } = lignesMarqueurs(externalTaskResponses, conditionMap, factorNames)

    const csv = [headers.map(escapeCSV).join(','), ...rows.map((r) => r.map(escapeCSV).join(','))].join('\n')
    await noterPremierExport(prisma, id) // datation des écarts au préenregistrement
    reply
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="external_markers_${id}.csv"`)
      .send(csv)
  })

  // Lignes de l'export des marqueurs (CSV et onglet Excel / ODS).
  //   t_ms        : temps depuis l'ouverture de la tâche (horloge du navigateur)
  //   received_at : date et heure de réception (horloge du participant)
  //   attempt     : tentative (change si la page a été rechargée en cours de tâche)
  function lignesMarqueurs(externalTaskResponses, conditionMap, factorNames) {
    const avecMarqueurs = externalTaskResponses.filter((e) => Array.isArray(e.markers) && e.markers.length)
    const dataKeys = new Set()
    for (const etr of avecMarqueurs) {
      for (const m of etr.markers) if (m?.data && typeof m.data === 'object') Object.keys(m.data).forEach((k) => dataKeys.add(k))
    }
    const keys = [...dataKeys].sort()
    const headers = ['participantId', ...factorNames.map((f) => `condition_${f}`), 'blockId', 'partial', 'attempt', 'index', 't_ms', 'received_at', 'marker', ...keys]
    const rows = []
    for (const etr of avecMarqueurs) {
      const info = conditionMap[etr.participantId] || {}
      const prefix = [etr.participantId, ...factorNames.map((f) => info.conds?.[f] ?? ''), etr.blockId, etr.partial ? 1 : 0]
      for (const m of etr.markers) {
        rows.push([...prefix, m?.a ?? '', m?.i ?? '', m?.t ?? '', m?.at ?? '', m?.marker ?? '', ...keys.map((k) => jsonVal(m?.data?.[k]))])
      }
    }
    return { headers, rows }
  }

  // ── GET /:id/export/json ───────────────────────────────────────────────────
  // Exporte l'intégralité de la STRUCTURE de l'étude (sans les réponses des
  // participants) dans un JSON autoportant et versionné. Permet :
  //   - de sauvegarder localement le design d'une étude
  //   - de la réimplémenter sur une instance MindCraft tierce
  //   - de la migrer vers une autre plateforme (PsychoPy, jsPsych, etc.)
  //     en exposant une description structurée des blocs, questions et
  //     paramètres expérimentaux
  // L'export ne contient AUCUNE donnée personnelle : ni participants, ni
  // réponses, ni utilisateurs.

  fastify.get('/:id/export/json', { onRequest: [fastify.authenticate, accesExport] }, async (req, reply) => {
    const { id } = req.params
    const study = await loadStudy(id, req.user.id)
    if (!study) return reply.status(404).send({ error: 'Étude introuvable.' })

    // Compter les sessions allouées (info utile pour la documentation,
    // mais sans aucune donnée nominative)
    const sessionCount = await prisma.participantSession.count({ where: { studyId: id } })

    const dump = structureEtude(study, { sessionCount })

    const safeName = (study.name || 'etude').replace(/[^\w]/g, '_').slice(0, 60)
    const filename = `mindcraft_structure_${safeName}_${id}.json`

    reply
      .header('Content-Type', 'application/json; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="${filename}"`)
      .send(JSON.stringify(dump, null, 2))
  })

  // ── GET /:id/export/structure-zip ──────────────────────────────────────────
  // La même structure, avec les fichiers dont elle a besoin : fichiers des
  // tâches (stimulus/) et médias cités dans les questions et les textes
  // (medias/). Réimportable tel quel (Importer une étude). Toujours sans
  // aucune donnée participant.

  fastify.get('/:id/export/structure-zip', { onRequest: [fastify.authenticate, accesExport] }, async (req, reply) => {
    const { id } = req.params
    const study = await loadStudy(id, req.user.id)
    if (!study) return reply.status(404).send({ error: 'Étude introuvable.' })

    const sessionCount = await prisma.participantSession.count({ where: { studyId: id } })
    const dump = structureEtude(study, { sessionCount })
    const stimulus = await prisma.stimulusFile.findMany({
      where: { block: { studyId: id }, NOT: { data: null } }, select: { filename: true, data: true },
    })
    const nomsMedias = fichiersReferences(dump).medias
    const medias = nomsMedias.length
      ? await prisma.mediaFile.findMany({ where: { filename: { in: nomsMedias } }, select: { filename: true, data: true } })
      : []

    const vus = new Set()
    const fichiers = [{ nom: 'structure.json', contenu: JSON.stringify(dump, null, 2) }]
    for (const f of stimulus) {
      if (vus.has(`stimulus/${f.filename}`)) continue
      vus.add(`stimulus/${f.filename}`)
      fichiers.push({ nom: `stimulus/${f.filename}`, contenu: Buffer.from(f.data) })
    }
    for (const f of medias) fichiers.push({ nom: `medias/${f.filename}`, contenu: Buffer.from(f.data) })
    fichiers.push({
      nom: 'LISEZMOI.txt',
      contenu: [
        `Structure de l'étude « ${study.name} » exportée de MindCraft research le ${new Date().toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' })}.`,
        '',
        'structure.json : blocs, questions, plan expérimental, réglages (format mindcraft.study.structure, documenté sur https://www.mindcraft-research.fr/docs).',
        `stimulus/ : fichiers des tâches (${vus.size}).`,
        `medias/ : images, sons et vidéos des questions et des textes (${medias.length}).`,
        '',
        'Aucune donnée participant. Pour recréer l\'étude : dans un projet MindCraft research, « Importer une étude », puis choisir ce fichier .zip.',
      ].join('\r\n'),
    })

    const safeName = (study.name || 'etude').replace(/[^\w]/g, '_').slice(0, 60)
    reply
      .header('Content-Type', 'application/zip')
      .header('Content-Disposition', `attachment; filename="mindcraft_structure_${safeName}_${id}.zip"`)
      .send(creerZip(fichiers))
  })

  // ── Helper : construit un classeur ExcelJS multi-feuilles avec les réponses
  //    Utilisé à la fois pour l'export XLSX et l'export ODS.
  async function buildResponsesWorkbook(id, userId, { completedOnly = false, includeDevice = false, includeVersion = false, brut = false } = {}) {
    const study = await loadStudy(id, userId)
    if (!study) return { study: null, wb: null }

    const { questionResponses, trialResponses, externalTaskResponses, sessions, conditionMap } = await loadResponses(id, { completedOnly, brut })
    const factorNames = study.design?.factors.map((f) => f.name) ?? []
    const orderedBlocks = computeOrderedBlocks(study)

    const wb = new ExcelJS.Workbook()
    wb.creator = 'MindCraft research'
    wb.created = new Date()

    const NAVY = { argb: 'FF1e3a5f' }
    const WHITE = { argb: 'FFFFFFFF' }
    const LIGHT = { argb: 'FFF0F4F8' }

    function styleHeader(row) {
      row.eachCell((cell) => {
        cell.font = { bold: true, color: WHITE }
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: NAVY }
        cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }
        cell.border = {
          bottom: { style: 'thin', color: { argb: 'FFe5e7eb' } },
        }
      })
    }

    // ── Sheet 1 : Sessions ──────────────────────────────────────────────────
    const wsS = wb.addWorksheet('Sessions')
    const sessionCols = [
      { header: 'participantId', key: 'pid', width: 38 },
      { header: 'status', key: 'status', width: 14 },
      { header: 'allocatedAt', key: 'allocatedAt', width: 22 },
      { header: 'startedAt', key: 'startedAt', width: 22 },
      { header: 'completedAt', key: 'completedAt', width: 22 },
      { header: 'duration_sec', key: 'duration_sec', width: 14 },
      ...(isMultilingual(study) ? [{ header: 'lang', key: 'lang', width: 8 }] : []),
      ...(includeDevice ? [{ header: 'appareil', key: 'appareil', width: 12 }] : []),
      ...(includeVersion ? [{ header: 'version_etude', key: 'version_etude', width: 14 }] : []),
      ...factorNames.map((f) => ({ header: `condition_${f}`, key: `c_${f}`, width: 18 })),
      ...(orderedBlocks.length > 0
        ? [
            { header: 'ordre_blocs', key: 'ordre_blocs', width: 40 },
            ...orderedBlocks.map((ob) => ({ header: `pos_${ob.slug}`, key: `pos_${ob.slug}`, width: 16 })),
          ]
        : []),
      { header: 'redemarrages', key: 'redemarrages', width: 14 },
      { header: 'redemarrage_blocs', key: 'redemarrage_blocs', width: 30 },
    ]
    wsS.columns = sessionCols
    styleHeader(wsS.getRow(1))
    wsS.views = [{ state: 'frozen', ySplit: 1 }]
    for (const s of sessions) {
      const info = conditionMap[s.participantId] || {}
      const duration = s.startedAt && s.completedAt
        ? Math.round((s.completedAt - s.startedAt) / 1000)
        : null
      const orderInfo = orderedBlocks.length > 0
        ? orderInfoForSession(s.blockOrder, orderedBlocks)
        : null
      const row = {
        pid: s.participantId, status: s.status,
        allocatedAt: s.allocatedAt,
        startedAt: s.startedAt,
        completedAt: s.completedAt,
        duration_sec: duration,
        lang: info.lang ?? '',
        appareil: info.appareil ?? '',
        version_etude: info.versionEtude ?? '',
        redemarrages: info.redemarrages ?? '',
        redemarrage_blocs: nomsBlocsRedemarrage(study, info.blocsRedemarrage),
        ...Object.fromEntries(factorNames.map((f) => [`c_${f}`, info.conds?.[f] ?? ''])),
        ...(orderInfo
          ? {
              ordre_blocs: orderInfo.readable,
              ...Object.fromEntries(orderedBlocks.map((ob) => [`pos_${ob.slug}`, orderInfo.positions[ob.slug]])),
            }
          : {}),
      }
      const r = wsS.addRow(row)
      r.getCell('allocatedAt').numFmt = 'yyyy-mm-dd hh:mm:ss'
      if (s.startedAt) r.getCell('startedAt').numFmt = 'yyyy-mm-dd hh:mm:ss'
      if (s.completedAt) r.getCell('completedAt').numFmt = 'yyyy-mm-dd hh:mm:ss'
    }
    wsS.autoFilter = { from: 'A1', to: wsS.getCell(1, wsS.columns.length).address }

    // ── Sheet 2 : Questions (wide format) ──────────────────────────────────
    // Pour les items matriciels, on exporte la valeur brute dans une colonne
    // sans suffixe ; les items marqués « inversés » bénéficient d'une 2e
    // colonne avec suffixe _R contenant la valeur effectivement recodée.
    // Codes présents dans plusieurs blocs → colonne préfixée par le nom du bloc
    // et réponse filtrée par bloc (voir export CSV). Codes uniques inchangés.
    const blockNameSlugXL = (block) => String(block.settings?.name || block.label || `bloc_${(block.order ?? 0) + 1}`)
      .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '')
    const codeBlocksXL = {}
    for (const block of study.blocks) {
      if (block.type !== 'QUESTION') continue
      for (const q of (block.questions || [])) {
        if (!q.code) continue
        ;(codeBlocksXL[q.code] = codeBlocksXL[q.code] || new Set()).add(block.id)
      }
    }
    const isDupCodeXL = (code) => (codeBlocksXL[code]?.size || 0) > 1

    // Reprise des réponses (format EVOC, voir export CSV pour le détail).
    const maxLenByCodeXL = {}
    for (const r of questionResponses) {
      if (Array.isArray(r.value)) {
        const n = r.value.filter((w) => String(w).trim() !== '').length
        if (n > (maxLenByCodeXL[r.questionCode] || 0)) maxLenByCodeXL[r.questionCode] = n
      }
    }
    const wordListCfgByCodeXL = {}
    for (const block of study.blocks) {
      if (block.type !== 'QUESTION') continue
      for (const qq of (block.questions || [])) {
        if (qq.type !== 'WORD_LIST' || !qq.code) continue
        const mx = Number(qq.settings?.maxWords), mn = Number(qq.settings?.minWords)
        wordListCfgByCodeXL[qq.code] = (Number.isFinite(mx) && mx > 0) ? mx : (Number.isFinite(mn) && mn > 0 ? mn : 1)
      }
    }
    const countForSourceXL = (srcCode) => maxLenByCodeXL[srcCode] || wordListCfgByCodeXL[srcCode] || 1
    const repriseCellXL = (col, value) => {
      if (col.wlIdx) {
        const words = Array.isArray(value) ? value.filter((w) => String(w).trim() !== '') : []
        return words[col.wlIdx - 1] ?? ''
      }
      if (col.rankPos && col.ferme) return celluleRangFerme(col, value)
      if (col.rankPos) {
        const arr = Array.isArray(value) ? value : []
        const m = /^w(\d+)$/.exec(String(arr[col.rankPos - 1] || ''))
        return m ? `${col.srcCode}${m[1]}` : ''
      }
      if (col.matIdx) {
        const obj = (value && typeof value === 'object' && !Array.isArray(value)) ? value : {}
        return obj[`w${col.matIdx}`] ?? ''
      }
      return jsonVal(value)
    }
    const isRepriseXL = (col) => col.wlIdx || col.rankPos || col.matIdx

    const MATRIX_TYPES_XL = ['MATRIX', 'SEMANTIC_DIFF', 'SIDE_BY_SIDE']
    const xlColumns = []
    const seenXL = new Set()
    const sourcesFXL = sourcesFermees(study)
    for (const block of study.blocks) {
      if (block.type === 'QUESTION') {
        for (const q of block.questions) {
          if (q.type === 'PAGE_BREAK') continue // mise en page : aucune donnée
          const dup = isDupCodeXL(q.code)
          const pfx = dup ? `${blockNameSlugXL(block)}_` : ''
          const bId = dup ? block.id : null
          const srcFermee = sourceFermeeDe(q, sourcesFXL)
          if (srcFermee) {
            for (const col of colonnesFermees(q, srcFermee, { pfx, blockId: bId, scale: q.type === 'MATRIX' ? getScaleConfig(q) : null })) {
              if (!seenXL.has(col.header)) { seenXL.add(col.header); xlColumns.push({ ...col, key: `q_${col.header}` }) }
            }
          } else if (MATRIX_TYPES_XL.includes(q.type) && q.matrixItems?.length > 0) {
            const scale = getScaleConfig(q)
            for (const item of q.matrixItems) {
              const rawHeader = `${pfx}${q.code}_${item.code}`
              if (!seenXL.has(rawHeader)) {
                seenXL.add(rawHeader)
                xlColumns.push({ header: rawHeader, key: `q_${rawHeader}`, questionCode: q.code, itemCode: item.code, scale, blockId: bId })
              }
              if (item.reversed) {
                const revHeader = `${pfx}${q.code}_${item.code}_R`
                if (!seenXL.has(revHeader)) {
                  seenXL.add(revHeader)
                  xlColumns.push({ header: revHeader, key: `q_${revHeader}`, questionCode: q.code, itemCode: item.code, scale, reversed: true, blockId: bId })
                }
              }
            }
          } else if (q.type === 'WORD_LIST' || (q.settings?.itemsSource?.fromCode && (q.type === 'RANKING' || q.type === 'MATRIX'))) {
            const isWL = q.type === 'WORD_LIST'
            const srcCode = isWL ? q.code : q.settings.itemsSource.fromCode
            const N = countForSourceXL(srcCode)
            const marker = `${pfx}${q.code}#reprise`
            if (!seenXL.has(marker)) {
              seenXL.add(marker)
              for (let i = 1; i <= N; i++) {
                if (isWL) {
                  const h = `${pfx}${q.code}${i}`
                  xlColumns.push({ header: h, key: `q_${h}`, questionCode: q.code, blockId: bId, wlIdx: i })
                } else if (q.type === 'RANKING') {
                  const h = `${pfx}${q.code}${i}`
                  xlColumns.push({ header: h, key: `q_${h}`, questionCode: q.code, blockId: bId, rankPos: i, srcCode })
                } else {
                  const h = `${pfx}${q.code}${srcCode}${i}`
                  xlColumns.push({ header: h, key: `q_${h}`, questionCode: q.code, blockId: bId, matIdx: i })
                }
              }
            }
          } else {
            const header = `${pfx}${q.code}`
            if (!seenXL.has(header)) {
              seenXL.add(header)
              xlColumns.push({ header, key: `q_${header}`, questionCode: q.code, blockId: bId })
            }
          }
        }
      }
    }

    const wsQ = wb.addWorksheet('Questions')
    wsQ.columns = [
      { header: 'participantId', key: 'pid', width: 38 },
      ...factorNames.map((f) => ({ header: `condition_${f}`, key: `c_${f}`, width: 18 })),
      ...xlColumns.map((c) => ({ header: c.header, key: c.key, width: 16 })),
    ]
    styleHeader(wsQ.getRow(1))
    wsQ.views = [{ state: 'frozen', ySplit: 1 }]

    const reponseDe = indexerReponses(questionResponses)
    const pids = participantsExportes(sessions)
    for (const pid of pids) {
      const info = conditionMap[pid] || {}
      const row = {
        pid,
        ...Object.fromEntries(factorNames.map((f) => [`c_${f}`, info.conds?.[f] ?? ''])),
      }
      for (const col of xlColumns) {
        const r = reponseDe(pid, col)
        if (!r) { row[col.key] = ''; continue }
        if (col.itemCode) {
          const val = typeof r.value === 'object' ? r.value : (typeof r.value === 'string' ? (() => { try { return JSON.parse(r.value) } catch { return {} } })() : {})
          const raw = val[col.itemCode] ?? ''
          row[col.key] = col.reversed && col.scale ? reverseValue(raw, col.scale) : raw
        } else if (isRepriseXL(col)) {
          row[col.key] = repriseCellXL(col, r.value)
        } else {
          row[col.key] = r ? jsonVal(r.value) : ''
        }
      }
      wsQ.addRow(row)
    }
    wsQ.autoFilter = { from: 'A1', to: wsQ.getCell(1, wsQ.columns.length).address }

    // ── Sheet 3 : Stimulus RT ──────────────────────────────────────────────
    const wsT = wb.addWorksheet('Essais RT')
    wsT.columns = [
      { header: 'participantId', key: 'pid', width: 38 },
      ...factorNames.map((f) => ({ header: `condition_${f}`, key: `c_${f}`, width: 18 })),
      { header: 'blockId', key: 'blockId', width: 28 },
      { header: 'phase', key: 'phase', width: 12 },
      { header: 'phaseName', key: 'phaseName', width: 18 },
      { header: 'trialIndex', key: 'trialIndex', width: 12 },
      { header: 'stimulusFile', key: 'stimulusFile', width: 26 },
      { header: 'stimulusCategory', key: 'stimulusCategory', width: 18 },
      { header: 'keyPressed', key: 'keyPressed', width: 12 },
      { header: 'correct', key: 'correct', width: 10 },
      { header: 'rtMs', key: 'rtMs', width: 12 },
      { header: 'response', key: 'response', width: 20 },
      { header: 'expected', key: 'expected', width: 16 },
      { header: 'feedbackShown', key: 'feedbackShown', width: 20 },
    ]
    styleHeader(wsT.getRow(1))
    wsT.views = [{ state: 'frozen', ySplit: 1 }]
    for (const r of trialResponses) {
      const info = conditionMap[r.participantId] || {}
      const extras = trialExtras(r.response)
      wsT.addRow({
        expected: extras.expected, feedbackShown: extras.feedbackShown,
        pid: r.participantId,
        ...Object.fromEntries(factorNames.map((f) => [`c_${f}`, info.conds?.[f] ?? ''])),
        blockId: r.blockId,
        phase: r.phase ?? '', phaseName: r.phaseName ?? '',
        trialIndex: r.trialIndex,
        stimulusFile: r.stimulusFile ?? '', stimulusCategory: r.stimulusCategory ?? '',
        keyPressed: r.keyPressed ?? '', correct: r.correct ?? '',
        rtMs: r.rtMs ?? '', response: jsonVal(r.response),
      })
    }
    wsT.autoFilter = { from: 'A1', to: wsT.getCell(1, wsT.columns.length).address }

    // ── Sheet 4 : Tâches externes embarquées ──────────────────────────────
    if (externalTaskResponses.length > 0) {
      // Collecter toutes les clés de données pour construire les colonnes dynamiques
      const extKeys = new Set()
      for (const etr of externalTaskResponses) {
        const rows = Array.isArray(etr.data) ? etr.data : [etr.data]
        for (const row of rows) {
          if (row && typeof row === 'object') Object.keys(row).forEach((k) => extKeys.add(k))
        }
      }
      const sortedExtKeys = [...extKeys].sort()
      // Colonne `partial` seulement s'il y a des lignes partielles (voir CSV).
      const avecPartial = externalTaskResponses.some((e) => e.partial)

      const wsE = wb.addWorksheet('Tâches externes')
      wsE.columns = [
        { header: 'participantId', key: 'pid', width: 38 },
        ...factorNames.map((f) => ({ header: `condition_${f}`, key: `c_${f}`, width: 18 })),
        { header: 'blockId', key: 'blockId', width: 28 },
        ...sortedExtKeys.map((k) => ({ header: k, key: `d_${k}`, width: 16 })),
        ...(avecPartial ? [{ header: 'partial', key: '_partial', width: 10 }] : []),
      ]
      styleHeader(wsE.getRow(1))
      wsE.views = [{ state: 'frozen', ySplit: 1 }]

      for (const etr of externalTaskResponses) {
        const info = conditionMap[etr.participantId] || {}
        const base = {
          pid: etr.participantId,
          ...Object.fromEntries(factorNames.map((f) => [`c_${f}`, info.conds?.[f] ?? ''])),
          blockId: etr.blockId,
        }
        const rows = Array.isArray(etr.data) ? etr.data : [etr.data]
        for (const row of rows) {
          const r = { ...base }
          for (const k of sortedExtKeys) r[`d_${k}`] = jsonVal(row?.[k])
          if (avecPartial) r._partial = etr.partial ? 1 : 0
          wsE.addRow(r)
        }
      }
      wsE.autoFilter = { from: 'A1', to: wsE.getCell(1, wsE.columns.length).address }
    }

    // ── Sheet 5 : Marqueurs des tâches externes (s'il y en a) ──────────────
    const marqueurs = lignesMarqueurs(externalTaskResponses, conditionMap, factorNames)
    if (marqueurs.rows.length > 0) {
      const wsM = wb.addWorksheet('Marqueurs tâches externes')
      wsM.columns = marqueurs.headers.map((h, i) => ({ header: h, key: `m_${i}`, width: i === 0 ? 38 : 14 }))
      styleHeader(wsM.getRow(1))
      wsM.views = [{ state: 'frozen', ySplit: 1 }]
      for (const row of marqueurs.rows) wsM.addRow(row)
      wsM.autoFilter = { from: 'A1', to: wsM.getCell(1, wsM.columns.length).address }
    }

    return { wb, study }
  }

  // ── GET /:id/export/excel ──────────────────────────────────────────────────
  // Format Microsoft Excel (.xlsx)

  fastify.get('/:id/export/excel', { onRequest: [fastify.authenticate, accesExport] }, async (req, reply) => {
    const { id } = req.params
    const { wb, study } = await buildResponsesWorkbook(id, req.user.id, { completedOnly: completedOnlyFrom(req), includeDevice: includeDeviceFrom(req), includeVersion: includeVersionFrom(req), brut: brutDemande(req) })
    if (!study) return reply.status(404).send({ error: 'Étude introuvable.' })
    await noterExportBrut(req, 'Excel')

    const buf = await wb.xlsx.writeBuffer()
    await noterPremierExport(prisma, id) // datation des écarts au préenregistrement
    reply
      .header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .header('Content-Disposition', `attachment; filename="export_${study.name.replace(/[^\w]/g, '_')}_${id}.xlsx"`)
      .send(buf)
  })

  // ── GET /:id/export/ods ────────────────────────────────────────────────────
  // Format ouvert OpenDocument (.ods, ISO/IEC 26300). Réutilise le classeur
  // ExcelJS construit par buildResponsesWorkbook puis le convertit en ODS via
  // SheetJS (xlsx).

  fastify.get('/:id/export/ods', { onRequest: [fastify.authenticate, accesExport] }, async (req, reply) => {
    const { id } = req.params
    const { wb, study } = await buildResponsesWorkbook(id, req.user.id, { completedOnly: completedOnlyFrom(req), includeDevice: includeDeviceFrom(req), includeVersion: includeVersionFrom(req), brut: brutDemande(req) })
    if (!study) return reply.status(404).send({ error: 'Étude introuvable.' })
    await noterExportBrut(req, 'ODS')

    // ExcelJS → buffer XLSX → SheetJS workbook → buffer ODS
    const xlsxBuf = await wb.xlsx.writeBuffer()
    const sheetjsWb = XLSX.read(xlsxBuf, { type: 'buffer' })
    const odsBuf = XLSX.write(sheetjsWb, { type: 'buffer', bookType: 'ods' })

    await noterPremierExport(prisma, id) // datation des écarts au préenregistrement
    reply
      .header('Content-Type', 'application/vnd.oasis.opendocument.spreadsheet')
      .header('Content-Disposition', `attachment; filename="export_${study.name.replace(/[^\w]/g, '_')}_${id}.ods"`)
      .send(odsBuf)
  })

  // ── GET /:id/export/codebook ───────────────────────────────────────────────

  fastify.get('/:id/export/codebook', { onRequest: [fastify.authenticate, accesExport] }, async (req, reply) => {
    try {
      const { id } = req.params
      const study = await loadStudy(id, req.user.id)
      if (!study) return reply.status(404).send({ error: 'Étude introuvable.' })

      const { sessions } = await loadResponses(id, { completedOnly: completedOnlyFrom(req) })
      // Préenregistrement MindCraft verrouillé : son lien figure dans le codebook.
      const prereg = await prisma.preregistration.findUnique({
        where: { studyId: id },
        select: { status: true, lockedAt: true, withdrawnAt: true, reviewToken: true, publicToken: true, publicEnabled: true },
      })
      const buf = await genererCodebookPdf(study, { sessions, prereg })
      return reply
        .header('Content-Type', 'application/pdf')
        .header('Content-Disposition', `attachment; filename="codebook_${study.name.replace(/[^\w]/g, '_')}_${id}.pdf"`)
        .send(buf)
    } catch (err) {
      fastify.log.error({ msg: 'Codebook generation error', err: err.message, stack: err.stack })
      return reply.status(500).send({ error: err.message })
    }
  })

  // ── Gel du matériel : codebook et structure de la version figée ──────────
  // Accessible au propriétaire et aux collaborateurs (comme le cahier de
  // laboratoire, où le gel est signalé).
  async function chargerGel(studyId, freezeId, userId) {
    const study = await prisma.study.findFirst({
      where: { id: studyId, project: { is: { OR: [{ ownerId: userId }, { collaborators: { some: { userId } } }] } } },
      select: { id: true },
    })
    if (!study) return null
    return prisma.studyFreeze.findFirst({ where: { id: freezeId, studyId } })
  }

  fastify.get('/:id/freezes/:freezeId/codebook', { onRequest: [fastify.authenticate] }, async (req, reply) => {
    try {
      const gel = await chargerGel(req.params.id, req.params.freezeId, req.user.id)
      if (!gel) return reply.status(404).send({ error: 'Version enregistrée introuvable.' })
      const buf = await genererCodebookPdf(gel.snapshot, { figeLe: gel.createdAt, empreinte: gel.fingerprint, avantGel: gel.priorSessions })
      return reply
        .header('Content-Type', 'application/pdf')
        .header('Content-Disposition', `attachment; filename="codebook_version_${gel.version}_${String(gel.snapshot.name || '').replace(/[^\w]/g, '_')}.pdf"`)
        .send(buf)
    } catch (err) {
      fastify.log.error({ msg: 'Frozen codebook error', err: err.message })
      return reply.status(500).send({ error: err.message })
    }
  })

  fastify.get('/:id/freezes/:freezeId/structure', { onRequest: [fastify.authenticate] }, async (req, reply) => {
    const gel = await chargerGel(req.params.id, req.params.freezeId, req.user.id)
    if (!gel) return reply.status(404).send({ error: 'Version enregistrée introuvable.' })
    const contenu = {
      mindcraft: { format: 'mindcraft.study.frozen', figeLe: gel.createdAt, version: gel.version, empreinte: gel.fingerprint, participantsAvantGel: gel.priorSessions },
      study: gel.snapshot,
    }
    return reply
      .header('Content-Type', 'application/json; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="structure_version_${gel.version}_${String(gel.snapshot.name || '').replace(/[^\w]/g, '_')}.json"`)
      .send(JSON.stringify(contenu, null, 2))
  })

  // Valeur lisible d'un champ Open Science du codebook (listes, codes de
  // licence et d'accès, dates). Cf. components/builder/OpenSciencePanel.jsx.
  function valeurOpenScience(cle, meta) {
    const v = meta[cle]
    const date = (d) => new Date(d).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' })
    if (cle === 'datasetAuthors' && Array.isArray(v)) {
      return v.filter((a) => a?.name).map((a) => [a.name, a.affiliation && `(${a.affiliation})`, a.orcid && `ORCID ${a.orcid}`].filter(Boolean).join(' ')).join(' ; ')
    }
    if (cle === 'dataLicense') return v === 'autre' ? (meta.dataLicenseOther || 'autre') : v
    if (cle === 'accessType') {
      if (v === 'embargo') return `embargo jusqu'au ${meta.embargoDate ? date(meta.embargoDate) : '…'}`
      if (v === 'restreint') return `sur demande${meta.accessConditions ? ` : ${meta.accessConditions}` : ''}`
      return v === 'ouvert' ? 'ouvert' : v
    }
    if ((cle === 'collectionStart' || cle === 'collectionEnd') && /^\d{4}-\d{2}-\d{2}/.test(String(v))) return date(v)
    return Array.isArray(v) ? v.join(', ') : String(v)
  }

  // Ligne « préenregistrement » du codebook : [libellé, texte] ou null.
  function ligneCodebookPrereg(prereg, meta) {
    if (prereg?.status === 'LOCKED' && !prereg.withdrawnAt) {
      const front = (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '')
      const jeton = prereg.publicEnabled ? prereg.publicToken : prereg.reviewToken
      const date = new Date(prereg.lockedAt).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' })
      return ['Préenregistrement (MindCraft research)', `verrouillé le ${date} · ${front}/prereg/${jeton}${prereg.publicEnabled ? '' : ' (version pour relecture anonyme)'}`]
    }
    if (meta?.preregMode === 'aucun') return ['Préenregistrement', 'aucun (étude sans préenregistrement)']
    return null
  }

  // Codebook PDF d'une étude : objet chargé par loadStudy (codebook courant)
  // ou copie figée (snapshot d'un StudyFreeze). Renvoie le PDF en Buffer.
  //   sessions : participants (codebook courant seulement : nombre total et
  //              par condition ; absents d'une version figée) ;
  //   figeLe / empreinte : version figée au lancement de la collecte ;
  //   avantGel : participants inscrits avant le gel (étude déjà en collecte).
  async function genererCodebookPdf(study, { sessions = null, figeLe = null, empreinte = null, avantGel = 0, prereg = null } = {}) {
      const nbParticipants = Array.isArray(sessions) ? sessions.length : null
      const empreinteMat = empreinte || empreinteEtude(study)
      const maintenant = new Date()
      const dateHeure = (d) => new Date(d).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' })

      // ── Translation maps ──────────────────────────────────────────────
      const STATUS_FR = { DRAFT: 'Brouillon', VALIDATED: 'Validée', COLLECTING: 'En collecte', COMPLETED: 'Terminée', ARCHIVED: 'Archivée' }
      const DESIGN_TYPE_FR = { BETWEEN: 'Intersujet', WITHIN: 'Intrasujet', MIXED: 'Mixte', NONE: 'Pas expérimental' }
      const COUNTERBALANCE_FR = {
        LATIN_SQUARE: 'Carré latin — Chaque condition apparaît exactement une fois à chaque position, éliminant les effets d\'ordre.',
        WILLIAMS: 'Design de Williams — Séquences balancées assurant que chaque condition précède et suit chaque autre condition.',
        RANDOM: 'Randomisation — Attribution aléatoire des conditions aux participants.',
      }
      const QUOTA_FR = {
        STRICT: 'Strict — Chaque condition a exactement le même nombre de participants.',
        SOFT: 'Souple — Tolérance de déséquilibre entre conditions.',
        FLEXIBLE: 'Flexible — Tolérance de déséquilibre entre conditions.',
      }
      const QUESTION_TYPE_FR = {
        RADIO: 'Choix unique', CHECKBOX: 'Choix multiple', LIKERT: 'Échelle de Likert', MATRIX: 'Matrice',
        SLIDER: 'Curseur', TEXT: 'Texte libre', NUMERIC: 'Numérique', RANKING: 'Classement',
        CONSENT: 'Consentement', PAGE_BREAK: 'Saut de page', SELECT: 'Liste déroulante', BUTTON_GROUP: 'Groupe de boutons',
        MEDIA_RADIO: 'Choix unique (médias)', RADIO_COMMENT: 'Choix unique + commentaire',
        DRILL_DOWN: 'Menu en cascade', MEDIA_CHECKBOX: 'Choix multiple (médias)',
        CHECKBOX_COMMENT: 'Choix multiple + commentaire', SEMANTIC_DIFF: 'Différentiel sémantique',
        SIDE_BY_SIDE: 'Side-by-side', CONSTANT_SUM: 'Somme constante', EQUATION: 'Calcul',
        COMPUTED: 'Calcul automatique', DATE: 'Date/Heure', INPUT_DEMAND: 'Saisie demandée',
        FILL_BLANK: 'Texte à trous', DROP_WORD: 'Mots à glisser', HIGHLIGHT: 'Surlignage',
        DRAG_DROP: 'Glisser-déposer', FILE_UPLOAD: 'Dépôt de fichier', HOTSPOT: 'Zone cliquable',
        TIMING: 'Chronométrage', META_INFO: 'Métadonnées', DISPLAY: 'Affichage texte',
        IMAGE: 'Affichage image', AUDIO: 'Affichage audio', VIDEO: 'Affichage vidéo',
      }
      const BLOCK_TYPE_FR = {
        WELCOME: 'Message d\'accueil', INSTRUCTION: 'Instruction', QUESTION: 'Questionnaire',
        STIMULUS: 'Tâche', LOGIC: 'Logique', DEBRIEFING: 'Message de fin',
      }

      // Retire les balises HTML ET décode les entités, pour que le codebook
      // n'affiche jamais de « code » résiduel (ex. « d&eacute;forestation »
      // au lieu de « déforestation », ou « &#39; » au lieu de « ' »). On
      // couvre les entités numériques (décimales et hexadécimales) et les
      // entités nommées les plus courantes (accents français, ponctuation
      // typographique). &amp; est traité en dernier pour éviter un double
      // décodage (ex. « &amp;lt; » ne doit pas devenir « < »).
      const ENTITY_MAP = {
        nbsp: ' ', lt: '<', gt: '>', quot: '"', apos: "'",
        eacute: 'é', egrave: 'è', ecirc: 'ê', euml: 'ë',
        agrave: 'à', acirc: 'â', auml: 'ä', aacute: 'á',
        ccedil: 'ç', ugrave: 'ù', ucirc: 'û', uuml: 'ü', uacute: 'ú',
        icirc: 'î', iuml: 'ï', iacute: 'í', ocirc: 'ô', ouml: 'ö', oacute: 'ó',
        ntilde: 'ñ', oelig: 'œ', aelig: 'æ',
        laquo: '«', raquo: '»', hellip: '…',
        rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”',
        ndash: '–', mdash: '—', deg: '°', euro: '€', times: '×', copy: '©', reg: '®',
      }
      const stripHtml = (html) => {
        if (!html) return ''
        let s = String(html).replace(/<[^>]*>/g, '')
        s = s.replace(/&#x([0-9a-fA-F]+);/g, (_, h) => { try { return String.fromCodePoint(parseInt(h, 16)) } catch { return '' } })
        s = s.replace(/&#(\d+);/g, (_, n) => { try { return String.fromCodePoint(parseInt(n, 10)) } catch { return '' } })
        s = s.replace(/&([a-zA-Z]+);/g, (m, name) => (name === 'amp' ? m : (ENTITY_MAP[name] ?? m)))
        s = s.replace(/&amp;/g, '&')
        return s.replace(/\s+/g, ' ').trim()
      }

      const parseSettings = (s) => (typeof s === 'string' ? JSON.parse(s) : s) || {}

      // ── PDF generation ────────────────────────────────────────────────
      return new Promise((resolve, reject) => {
        const doc = new PDFDocument({ margin: 50, size: 'A4', info: { Title: `Codebook – ${study.name}`, Author: 'MindCraft research' } })
        const chunks = []
        doc.on('data', (c) => chunks.push(c))
        doc.on('error', reject)
        doc.on('end', () => resolve(Buffer.concat(chunks)))

        const C_BRAND = '#6366f1'
        const C_NAVY = '#1e3a5f'
        const C_TEAL = '#0d9488'
        const C_GRAY = '#6b7280'
        const C_DARK = '#111827'
        const C_LINE = '#e5e7eb'
        const W = 495 // usable width (595 - 2*50)

        // Pas de footer dynamique — ajouté en post-traitement via bufferPages
        const ensureSpace = (minRemaining = 80) => {
          if (doc.y > 842 - 50 - minRemaining) {
            doc.addPage()
          }
        }

        const hline = () => {
          doc.moveDown(0.2)
          doc.moveTo(50, doc.y).lineTo(545, doc.y).strokeColor(C_LINE).lineWidth(0.5).stroke()
          doc.moveDown(0.3)
        }

        const section = (title) => {
          ensureSpace(120) // besoin d'au moins 120px pour titre + début de contenu
          if (doc.y > 60) doc.moveDown(0.4)
          doc.fontSize(13).fillColor(C_NAVY).font('Helvetica-Bold').text(title)
          doc.moveDown(0.2)
          doc.moveTo(50, doc.y).lineTo(545, doc.y).strokeColor(C_BRAND).lineWidth(1.5).stroke()
          doc.moveDown(0.3)
        }

        const kvLine = (label, value) => {
          doc.fontSize(10).fillColor(C_GRAY).font('Helvetica-Bold').text(`${label} : `, { continued: true })
            .font('Helvetica').fillColor(C_DARK).text(value)
        }

        const smallText = (text, opts = {}) => {
          doc.fontSize(9).fillColor(C_DARK).font('Helvetica').text(text, opts)
        }

        // Count total questions across all blocks
        let totalQuestions = 0
        for (const b of study.blocks) {
          if (b.type === 'QUESTION') totalQuestions += (b.questions || []).length
        }

        // ══════════════════════════════════════════════════════════════════
        // PAGE 1 : COVER
        // ══════════════════════════════════════════════════════════════════
        doc.rect(0, 0, 595, 8).fill(C_BRAND)
        doc.moveDown(2)
        doc.fontSize(28).fillColor(C_BRAND).font('Helvetica-Bold')
          .text('Codebook MindCraft research', { align: 'center' })
        doc.moveDown(0.3)
        doc.fontSize(16).fillColor(C_NAVY).font('Helvetica')
          .text(study.name, { align: 'center' })
        doc.moveDown(0.3)
        if (figeLe) {
          // Version figée : matériel tel que vu par les participants au lancement.
          doc.fontSize(11).fillColor(C_TEAL).font('Helvetica-Bold')
            .text(avantGel > 0
              ? `Version de l'étude enregistrée en cours de collecte, le ${dateHeure(figeLe)} (heure de Paris), après ${avantGel} participant${avantGel > 1 ? 's' : ''}`
              : `Version de l'étude enregistrée au premier participant, le ${dateHeure(figeLe)} (heure de Paris)`, { align: 'center' })
          doc.moveDown(0.2)
        }
        doc.fontSize(10).fillColor(C_GRAY).font('Helvetica')
          .text(
            [
              `Version ${study.version}`,
              figeLe ? null : `Statut : ${STATUS_FR[study.status] || study.status}`,
              nbParticipants === null ? null : `${nbParticipants} participant(s)`,
              `Généré le ${dateHeure(maintenant)}`,
            ].filter(Boolean).join('  ·  '),
            { align: 'center' },
          )
        doc.moveDown(0.2)
        // Empreinte du matériel : deux codebooks de même empreinte décrivent
        // exactement le même matériel (voir lib/freeze.js).
        doc.fontSize(8.5).fillColor(C_GRAY)
          .text(`Empreinte du matériel : ${empreinteMat}`, { align: 'center' })
        doc.moveDown(1.5)
        doc.moveTo(50, doc.y).lineTo(545, doc.y).strokeColor(C_BRAND).lineWidth(1).stroke()
        doc.moveDown(0.8)

        // ══════════════════════════════════════════════════════════════════
        // SECTION 1 : Métadonnées de l'étude
        // ══════════════════════════════════════════════════════════════════
        section('1. Métadonnées de l\'étude')
        kvLine('Nom', study.name)
        kvLine('Version', String(study.version))
        kvLine('Statut', STATUS_FR[study.status] || study.status)
        kvLine('Nombre de blocs', String(study.blocks.length))
        kvLine('Nombre de questions', String(totalQuestions))
        if (nbParticipants !== null) kvLine('Participants', String(nbParticipants))
        kvLine('Empreinte du matériel', empreinteMat)
        // Version(s) de MindCraft utilisée(s) pendant la collecte, à citer :
        // période des passations (codebook courant) ou date de la version
        // enregistrée (codebook d'une version figée).
        {
          const dates = Array.isArray(sessions)
            ? sessions.map((s) => s.startedAt || s.allocatedAt).filter(Boolean).map((d) => new Date(d).getTime())
            : []
          const fins = Array.isArray(sessions) ? sessions.map((s) => s.completedAt).filter(Boolean).map((d) => new Date(d).getTime()) : []
          const debut = figeLe || (dates.length ? new Date(Math.min(...dates)) : null)
          const fin = figeLe || (study.status === 'ARCHIVED' && fins.length ? new Date(Math.max(...fins)) : null)
          kvLine('Logiciel', texteVersions(versionsPourPeriode(debut, fin)))
        }

        // ══════════════════════════════════════════════════════════════════
        // SECTION 2 : Design expérimental
        // ══════════════════════════════════════════════════════════════════
        if (study.design) {
          const d = study.design
          section('2. Design expérimental')
          kvLine('Type', DESIGN_TYPE_FR[d.designType] || d.designType)
          kvLine('Contrebalancement', COUNTERBALANCE_FR[d.counterbalanceMethod] || d.counterbalanceMethod)
          kvLine('Mode de quotas', QUOTA_FR[d.quotaMode] || d.quotaMode)
          kvLine('N cible', String(d.targetN))
          doc.moveDown(0.6)

          for (const factor of d.factors) {
            ensureSpace()
            doc.fontSize(11).fillColor(C_NAVY).font('Helvetica-Bold')
              .text(`Facteur : ${factor.name}`)
            doc.fontSize(9).fillColor(C_GRAY).font('Helvetica')
              .text(`Type : ${DESIGN_TYPE_FR[factor.type] || factor.type}`, { indent: 16 })
            doc.moveDown(0.2)
            for (const level of factor.levels) {
              doc.fontSize(9).fillColor(C_DARK).font('Helvetica')
                .text(`  [${level.code}]  ${level.name}`, { indent: 16 })
            }
            doc.moveDown(0.5)
          }

          // Participant counts per condition
          const condCounts = {}
          for (const s of sessions || []) {
            const key = s.conditionAssignments
              .map((ca) => `${ca.factorLevel.factor.name}=${ca.factorLevel.code}`)
              .sort()
              .join(' × ')
            if (key) condCounts[key] = (condCounts[key] || 0) + 1
          }
          if (Object.keys(condCounts).length > 0) {
            ensureSpace()
            doc.fontSize(10).fillColor(C_NAVY).font('Helvetica-Bold').text('Participants par condition :')
            doc.moveDown(0.2)
            for (const [cond, count] of Object.entries(condCounts)) {
              doc.fontSize(9).fillColor(C_DARK).font('Helvetica')
                .text(`  ${cond}  :  ${count} participant(s)`, { indent: 16 })
            }
            doc.moveDown(0.5)
          }

          // Condition matrix (cartesian product)
          if (d.factors.length > 0) {
            ensureSpace()
            doc.fontSize(10).fillColor(C_NAVY).font('Helvetica-Bold').text('Matrice des conditions :')
            doc.moveDown(0.3)
            let combinations = [[]]
            for (const factor of d.factors) {
              const next = []
              for (const combo of combinations) {
                for (const level of factor.levels) {
                  next.push([...combo, { factor: factor.name, code: level.code, name: level.name }])
                }
              }
              combinations = next
            }
            doc.fontSize(9).fillColor(C_GRAY).font('Helvetica')
              .text(`Nombre total de conditions : ${combinations.length}`)
            doc.moveDown(0.2)
            for (let ci = 0; ci < combinations.length; ci++) {
              ensureSpace(60)
              const label = combinations[ci].map((c) => `${c.factor}=${c.code}`).join(' × ')
              doc.fontSize(9).fillColor(C_DARK).font('Helvetica')
                .text(`  ${ci + 1}. ${label}`, { indent: 16 })
            }
            doc.moveDown(0.5)
          }
        }

        // ══════════════════════════════════════════════════════════════════
        // SECTION 3 : Métadonnées Open Science
        // ══════════════════════════════════════════════════════════════════
        const openScienceFields = [
          ['projectTitle',           'Titre du projet'],
          ['projectDescription',     'Description du projet'],
          ['projectDoi',             'DOI du projet'],
          ['projectEthicsNumber',    'N° d\'avis éthique du projet (CER / CPP)'],
          ['studyTitle',             'Titre de l\'étude'],
          ['studyDescription',       'Description de l\'étude'],
          ['datasetAuthors',         'Auteurs du jeu de données'],
          ['contactName',            'Contact'],
          ['contactEmail',           'E-mail du contact'],
          ['discipline',             'Discipline'],
          ['dataLicense',            'Licence des données'],
          ['accessType',             'Accès aux fichiers'],
          ['collectionStart',        'Début de la collecte'],
          ['collectionEnd',          'Fin de la collecte'],
          ['sampleSize',             'Participants'],
          ['population',             'Population et recrutement'],
          ['anonymisation',          'Anonymisation'],
          ['relatedPublication',     'Publication associée'],
          ['preregistration',        'Lien du préenregistrement'],
          ['preregistrationUrl',     'URL de pré-enregistrement'],
          ['preregistrationPlatform','Plateforme de pré-enregistrement'],
          ['materialsUrl',           'Matériel en ligne'],
          ['dataUrl',                'Données en ligne'],
          ['studyEthicsNumber',      'N° d\'avis éthique de l\'étude (si différent du projet)'],
          ['ethicsApproval',         'Approbation éthique'],
          ['ethicsCommittee',        'Comité d\'éthique'],
          ['ethicsNumber',           'Numéro d\'approbation éthique'],
          ['funding',                'Financement'],
          ['doi',                    'DOI'],
          ['dataAvailability',       'Disponibilité des données'],
          ['conflictOfInterest',     'Conflit d\'intérêts'],
        ]
        const brut = typeof study.metadata === 'string' ? JSON.parse(study.metadata) : study.metadata
        const studyMeta = brut && typeof brut === 'object' ? brut : {}
        // Préenregistrement : MindCraft (verrouillé), fait ailleurs (lien
        // parmi les champs ci-dessous) ou volontairement absent (onglet
        // Préenregistrement ; un ancien lien éventuel n'est alors pas repris).
        const lignePrereg = ligneCodebookPrereg(prereg, studyMeta)
        const sansPrereg = studyMeta.preregMode === 'aucun'
        const present = (v) => (Array.isArray(v) ? v.some((x) => (typeof x === 'string' ? x.trim() : x?.name?.trim())) : !!v && String(v).trim() !== '')
        const presentFields = openScienceFields.filter(([key]) => present(studyMeta[key]) && !(sansPrereg && key.startsWith('preregistration')))
        if (presentFields.length > 0 || lignePrereg) {
          section('3. Métadonnées Open Science')
          if (lignePrereg) kvLine(lignePrereg[0], lignePrereg[1])
          for (const [key, label] of presentFields) {
            kvLine(label, valeurOpenScience(key, studyMeta))
          }
        }

        // ══════════════════════════════════════════════════════════════════
        // SECTION 4 : Matériel de l'étude — bloc par bloc
        // ══════════════════════════════════════════════════════════════════
        section('4. Matériel de l\'étude')

        for (let bi = 0; bi < study.blocks.length; bi++) {
          const block = study.blocks[bi]
          const blockSettings = parseSettings(block.settings)
          const blockName = blockSettings.name || block.label || `Bloc ${block.order + 1}`
          const typeFr = BLOCK_TYPE_FR[block.type] || block.type
          const blockNum = bi + 1

          ensureSpace()

          // ── WELCOME / INSTRUCTION / DEBRIEFING ────────────────────────
          if (['WELCOME', 'INSTRUCTION', 'DEBRIEFING'].includes(block.type)) {
            doc.fontSize(11).fillColor(C_BRAND).font('Helvetica-Bold')
              .text(`Bloc ${blockNum} — ${typeFr} : ${blockName}`)
            doc.moveDown(0.3)
            // Texte complet : le codebook documente le matériel tel quel.
            const content = stripHtml(blockSettings.content || blockSettings.text || blockSettings.message || '')
            if (content) {
              doc.fontSize(9).fillColor(C_DARK).font('Helvetica').text(content, { indent: 14 })
            }
            doc.moveDown(0.4)
          }

          // ── QUESTION block ────────────────────────────────────────────
          else if (block.type === 'QUESTION') {
            doc.fontSize(11).fillColor(C_BRAND).font('Helvetica-Bold')
              .text(`Bloc ${blockNum} — Questionnaire : ${blockName}`)
            doc.moveDown(0.4)

            // Determine question order: use _questionOrder if available
            const questionOrder = blockSettings._questionOrder
            let orderedQuestions
            if (Array.isArray(questionOrder) && questionOrder.length > 0) {
              const qMap = {}
              for (const q of block.questions) qMap[q.id] = q
              orderedQuestions = questionOrder.map((qid) => qMap[qid]).filter(Boolean)
              // Append any questions not in the order array
              const inOrder = new Set(questionOrder)
              for (const q of block.questions) {
                if (!inOrder.has(q.id)) orderedQuestions.push(q)
              }
            } else {
              orderedQuestions = [...block.questions].sort((a, b) => a.order - b.order)
            }

            for (const q of orderedQuestions) {
              if (q.type === 'PAGE_BREAK') continue // mise en page : pas une variable
              ensureSpace(100)
              const qSettings = parseSettings(q.settings)
              const typeFrQ = QUESTION_TYPE_FR[q.type] || q.type
              const questionText = stripHtml(q.text)

              // Question header
              doc.fontSize(10).fillColor(C_TEAL).font('Helvetica-Bold')
                .text(`Q: ${q.code || '—'} — ${typeFrQ}`)
              if (questionText) {
                doc.fontSize(9).fillColor(C_DARK).font('Helvetica')
                  .text(questionText, { indent: 14 })
              }
              if (q.required) {
                doc.fontSize(8.5).fillColor(C_GRAY).font('Helvetica-Oblique')
                  .text('(Obligatoire)', { indent: 14 })
              }

              // ── Type-specific details ─────────────────────────────────
              const choiceTypes = ['RADIO', 'CHECKBOX', 'SELECT', 'BUTTON_GROUP', 'RADIO_COMMENT', 'CHECKBOX_COMMENT', 'RANKING', 'DRILL_DOWN', 'CONSENT']
              if (choiceTypes.includes(q.type) && q.choices?.length > 0) {
                doc.moveDown(0.2)
                for (const c of q.choices) {
                  doc.fontSize(8.5).fillColor(C_DARK).font('Helvetica')
                    .text(`${c.code}. ${c.label}${c.anchored ? '  (ancré)' : ''}`, { indent: 28 })
                }
              }

              if (['MEDIA_RADIO', 'MEDIA_CHECKBOX'].includes(q.type) && q.choices?.length > 0) {
                doc.moveDown(0.2)
                for (const c of q.choices) {
                  const mediaInfo = c.mediaUrl ? ` (Fichier : ${c.mediaUrl.split('/').pop()})` : ''
                  doc.fontSize(8.5).fillColor(C_DARK).font('Helvetica')
                    .text(`${c.code}. ${c.label}${mediaInfo}`, { indent: 28 })
                }
              }

              if (['MATRIX', 'SIDE_BY_SIDE'].includes(q.type) && q.matrixItems?.length > 0) {
                doc.moveDown(0.2)
                const matrixStart = qSettings.startFrom ?? 1
                const matrixCols = qSettings.columns || 5
                doc.fontSize(8.5).fillColor(C_GRAY).font('Helvetica')
                  .text(`Échelle : ${matrixStart} à ${matrixStart + matrixCols - 1}`, { indent: 14 })
                const hasReversed = q.matrixItems.some((it) => it.reversed)
                if (hasReversed) {
                  doc.fontSize(8).fillColor(C_GRAY).font('Helvetica-Oblique')
                    .text('Note : pour chaque item inversé, deux colonnes sont exportées — celle sans suffixe contient la valeur brute, celle avec _R contient la valeur recodée.', { indent: 14 })
                }
                doc.fontSize(8.5).fillColor(C_GRAY).font('Helvetica-Bold').text('Items :', { indent: 14 })
                for (const item of q.matrixItems) {
                  const cols = item.reversed
                    ? `${q.code}_${item.code}, ${q.code}_${item.code}_R`
                    : `${q.code}_${item.code}`
                  doc.fontSize(8.5).fillColor(C_DARK).font('Helvetica')
                    .text(`${item.code}. ${item.label}${item.reversed ? '  (inversé)' : ''}  →  export : ${cols}`, { indent: 28 })
                }
              }

              if (q.type === 'SEMANTIC_DIFF' && q.matrixItems?.length > 0) {
                doc.moveDown(0.2)
                doc.fontSize(8.5).fillColor(C_GRAY).font('Helvetica-Bold').text('Items :', { indent: 14 })
                for (const item of q.matrixItems) {
                  const left = item.leftLabel || item.label || ''
                  const right = item.rightLabel || ''
                  doc.fontSize(8.5).fillColor(C_DARK).font('Helvetica')
                    .text(`${item.code}. ${left} ←→ ${right}`, { indent: 28 })
                }
              }

              if (q.type === 'WORD_LIST') {
                const mn = qSettings.minWords ?? 1
                const mx = (qSettings.maxWords === '' || qSettings.maxWords == null) ? 'illimité' : qSettings.maxWords
                doc.fontSize(8.5).fillColor(C_GRAY).font('Helvetica')
                  .text(`Liste de mots — min : ${mn}, max : ${mx}. Export : une colonne par mot, ${q.code}1, ${q.code}2, … (le mot saisi).`, { indent: 14 })
              }

              // Cases à cocher : nombre de réponses min / max (facultatifs).
              if (['CHECKBOX', 'MEDIA_CHECKBOX', 'CHECKBOX_COMMENT'].includes(q.type)) {
                const lim = (v) => (Number.isInteger(Number(v)) && Number(v) >= 1 && v !== '' && v != null ? Number(v) : null)
                const mn = lim(qSettings.minChoices)
                let mx = lim(qSettings.maxChoices)
                if (mn && mx && mx < mn) mx = null
                if (mn || mx) {
                  doc.fontSize(8.5).fillColor(C_GRAY).font('Helvetica')
                    .text(`Nombre de réponses : ${mn ? `au moins ${mn}` : ''}${mn && mx ? ', ' : ''}${mx ? `au plus ${mx}` : ''}.`, { indent: 14 })
                }
              }

              // Classement / Matrice reprenant les mots d'une « Liste de mots »
              // précédente : items dynamiques (un par mot), documentés ici.
              const srcFermeeCb = (q.type === 'RANKING' || q.type === 'MATRIX') && qSettings.itemsSource?.fromCode ? sourcesFermees(study).get(qSettings.itemsSource.fromCode) : null
              if (srcFermeeCb) {
                doc.fontSize(8.5).fillColor(C_GRAY).font('Helvetica')
                  .text(texteCodebookFerme({ ...q, settings: qSettings }, srcFermeeCb, qSettings.itemsSource.zone), { indent: 14 })
              } else if (qSettings.itemsSource?.fromCode && (q.type === 'RANKING' || q.type === 'MATRIX')) {
                const src = qSettings.itemsSource.fromCode
                doc.fontSize(8.5).fillColor(C_GRAY).font('Helvetica')
                if (q.type === 'RANKING') {
                  doc.text(`Classement des mots repris de « ${src} ». Export : ${q.code}1, ${q.code}2, … = le code du mot classé à ce rang (ex. ${src}3 = 3ᵉ mot évoqué placé au rang 1).`, { indent: 14 })
                } else {
                  const mStart = qSettings.startFrom ?? 1
                  const mCols = qSettings.columns || 5
                  doc.text(`Jugement des mots repris de « ${src} » (échelle ${mStart} à ${mStart + mCols - 1}). Export : ${q.code}${src}1, ${q.code}${src}2, … = la valeur pour chaque mot.`, { indent: 14 })
                }
              }

              if (q.type === 'LIKERT') {
                const startFrom = qSettings.startFrom ?? 1
                const points = qSettings.points || 5
                const min = qSettings.min ?? startFrom
                const max = qSettings.max ?? (startFrom + points - 1)
                const left = qSettings.leftLabel || (qSettings.pointLabels?.[0] || '')
                const right = qSettings.rightLabel || (qSettings.pointLabels?.[points - 1] || '')
                const scaleText = left && right ? `${min} (${left}) à ${max} (${right})` : `${min} à ${max}`
                doc.fontSize(8.5).fillColor(C_GRAY).font('Helvetica')
                  .text(`Échelle : ${scaleText}`, { indent: 14 })
              }

              if (q.type === 'SLIDER') {
                doc.fontSize(8.5).fillColor(C_GRAY).font('Helvetica')
                  .text(`Min: ${qSettings.min ?? 0} — Max: ${qSettings.max ?? 100} — Pas: ${qSettings.step ?? 1}`, { indent: 14 })
              }

              // Consentement : les modalités (accept/refuse) ne sont pas
              // stockées dans q.choices — on les documente explicitement avec
              // le code enregistré dans les données et le libellé affiché.
              if (q.type === 'CONSENT') {
                const acc = stripHtml(qSettings.acceptLabel) || 'Je participe'
                const ref = stripHtml(qSettings.refuseLabel) || 'Je refuse de participer'
                doc.moveDown(0.2)
                doc.fontSize(8.5).fillColor(C_GRAY).font('Helvetica-Bold').text('Modalités :', { indent: 14 })
                doc.fontSize(8.5).fillColor(C_DARK).font('Helvetica')
                  .text(`accept. ${acc}`, { indent: 28 })
                doc.fontSize(8.5).fillColor(C_DARK).font('Helvetica')
                  .text(`refuse. ${ref}  (le·la participant·e est alors redirigé·e vers la fin)`, { indent: 28 })
              }

              if (q.type === 'NUMERIC') {
                const parts = []
                if (qSettings.min != null) parts.push(`min : ${qSettings.min}`)
                if (qSettings.max != null) parts.push(`max : ${qSettings.max}`)
                doc.fontSize(8.5).fillColor(C_GRAY).font('Helvetica')
                  .text(parts.length ? `Valeur numérique (${parts.join(', ')})` : 'Valeur numérique', { indent: 14 })
              }

              if (q.type === 'DATE') {
                const fmt = qSettings.format === 'datetime' ? 'date + heure'
                  : qSettings.format === 'time' ? 'heure' : 'date'
                doc.fontSize(8.5).fillColor(C_GRAY).font('Helvetica')
                  .text(`Format : ${fmt}`, { indent: 14 })
              }

              if (q.type === 'CONSTANT_SUM') {
                const total = qSettings.total ?? qSettings.sum ?? '?'
                doc.fontSize(8.5).fillColor(C_GRAY).font('Helvetica')
                  .text(`Total : ${total}`, { indent: 14 })
                if (q.choices?.length > 0) {
                  for (const c of q.choices) {
                    doc.fontSize(8.5).fillColor(C_DARK).font('Helvetica')
                      .text(`${c.code}. ${c.label}`, { indent: 28 })
                  }
                }
              }

              if (q.type === 'COMPUTED') {
                const formula = qSettings.formula || qSettings.expression || ''
                const vars = qSettings.variables || qSettings.refs || ''
                if (formula) {
                  doc.fontSize(8.5).fillColor(C_GRAY).font('Helvetica')
                    .text(`Formule : ${formula}`, { indent: 14 })
                }
                if (vars) {
                  doc.fontSize(8.5).fillColor(C_GRAY).font('Helvetica')
                    .text(`Variables : ${typeof vars === 'object' ? JSON.stringify(vars) : vars}`, { indent: 14 })
                }
              }

              if (['FILL_BLANK', 'DROP_WORD'].includes(q.type)) {
                const passage = qSettings.passage || qSettings.text || ''
                if (passage) {
                  const cleaned = stripHtml(passage).replace(/\{\{[^}]*\}\}/g, '[BLANK]')
                  doc.fontSize(8.5).fillColor(C_DARK).font('Helvetica')
                    .text(cleaned.substring(0, 300), { indent: 14 })
                }
              }

              if (['DISPLAY', 'IMAGE', 'AUDIO', 'VIDEO'].includes(q.type)) {
                const url = qSettings.url || qSettings.src || qSettings.mediaUrl || ''
                const caption = qSettings.caption || ''
                const parts = []
                if (url) parts.push(`URL : ${url}`)
                if (caption) parts.push(`Légende : ${caption}`)
                if (parts.length > 0) {
                  doc.fontSize(8.5).fillColor(C_GRAY).font('Helvetica')
                    .text(parts.join('  ·  '), { indent: 14 })
                } else {
                  const typeLabel = { DISPLAY: 'texte', IMAGE: 'image', AUDIO: 'audio', VIDEO: 'vidéo' }[q.type]
                  doc.fontSize(8.5).fillColor(C_GRAY).font('Helvetica')
                    .text(`Affichage ${typeLabel}`, { indent: 14 })
                }
              }

              if (['TIMING', 'META_INFO'].includes(q.type)) {
                doc.fontSize(8.5).fillColor(C_GRAY).font('Helvetica-Oblique')
                  .text('Collecte automatique (invisible)', { indent: 14 })
              }

              doc.moveDown(0.5)
            }
            doc.moveDown(0.3)
          }

          // ── STIMULUS (Tâche) block ────────────────────────────────────
          else if (block.type === 'STIMULUS') {
            doc.fontSize(11).fillColor(C_BRAND).font('Helvetica-Bold')
              .text(`Bloc ${blockNum} — Tâche : ${blockName}`)
            doc.moveDown(0.3)

            // External vs internal
            if (blockSettings.external || blockSettings.externalUrl) {
              kvLine('URL', blockSettings.externalUrl || blockSettings.url || '—')
              kvLine('Mode', blockSettings.mode || 'iframe')
            } else {
              const files = block.stimulusFiles || []
              const categories = [...new Set(files.map((f) => f.category).filter(Boolean))]
              const catStr = categories.length > 0 ? ` (catégories : ${categories.join(', ')})` : ''
              doc.fontSize(9).fillColor(C_DARK).font('Helvetica')
                .text(`Nombre de stimuli : ${files.length}${catStr}`, { indent: 14 })
              doc.moveDown(0.2)

              // List stimuli
              for (let fi = 0; fi < files.length; fi++) {
                ensureSpace(60)
                const f = files[fi]
                const catLabel = f.category ? ` (catégorie : ${f.category})` : ''
                const isText = f.mimetype && f.mimetype.startsWith('text/')
                const displayName = isText ? (f.originalName || f.filename) : (f.originalName || f.filename)
                doc.fontSize(8.5).fillColor(C_DARK).font('Helvetica')
                  .text(`${fi + 1}. ${displayName}${catLabel}`, { indent: 28 })
              }
              doc.moveDown(0.3)

              // Sequence steps
              const steps = block.sequenceSteps || []
              if (steps.length > 0) {
                doc.fontSize(10).fillColor(C_NAVY).font('Helvetica-Bold').text('Séquence d\'essai :', { indent: 14 })
                doc.moveDown(0.2)
                for (const step of steps) {
                  ensureSpace(60)
                  const ss = parseSettings(step.settings)
                  const stepNum = step.order + 1
                  let desc = ''

                  switch (step.type) {
                    case 'FIXATION': {
                      const durMin = ss.durationMin || ss.duration || 400
                      const durMax = ss.durationMax || ss.duration || 700
                      desc = durMin === durMax
                        ? `Point de fixation (+) — durée : ${durMin} ms`
                        : `Point de fixation (+) — durée : ${durMin}-${durMax} ms`
                      break
                    }
                    case 'STIMULUS': {
                      const dur = ss.duration || ss.timeout
                      desc = dur ? `Affichage du stimulus — durée : ${dur} ms` : 'Affichage du stimulus — durée : jusqu\'à la réponse'
                      break
                    }
                    case 'RESPONSE_KEY': {
                      const keys = ss.keys || ss.keyMapping || {}
                      const keyDescs = Object.entries(keys).map(([k, v]) => `Touche ${k} = ${v}`).join(', ')
                      const timeout = ss.timeout || ss.maxDuration || ''
                      desc = `Capture de la réponse${keyDescs ? ` — ${keyDescs}` : ''}${timeout ? ` — délai max : ${timeout} ms` : ''}`
                      break
                    }
                    case 'FEEDBACK': {
                      const dur = ss.duration || 600
                      const labels = []
                      if (ss.correctLabel !== undefined || ss.correct !== undefined) labels.push(`✓ (${ss.correctLabel || 'correct'})`)
                      if (ss.incorrectLabel !== undefined || ss.incorrect !== undefined) labels.push(`✗ (${ss.incorrectLabel || 'incorrect'})`)
                      if (ss.timeoutLabel !== undefined || ss.timeout !== undefined) labels.push(`${ss.timeoutLabel || 'Trop lent !'}  (timeout)`)
                      desc = labels.length > 0
                        ? `Feedback — ${labels.join(', ')} — durée : ${dur} ms`
                        : `Feedback — durée : ${dur} ms`
                      break
                    }
                    case 'ITI': {
                      const durMin = ss.durationMin || ss.duration || 300
                      const durMax = ss.durationMax || ss.duration || 500
                      desc = durMin === durMax
                        ? `Intervalle inter-essais — durée : ${durMin} ms`
                        : `Intervalle inter-essais — durée : ${durMin}-${durMax} ms`
                      break
                    }
                    default: {
                      const details = Object.entries(ss)
                        .filter(([, v]) => v !== null && v !== undefined && v !== '')
                        .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`)
                        .join(', ')
                      desc = `${step.type}${details ? ' — ' + details : ''}`
                    }
                  }
                  doc.fontSize(9).fillColor(C_DARK).font('Helvetica')
                    .text(`${stepNum}. ${desc}`, { indent: 28 })
                }
                doc.moveDown(0.3)
              }

              // Settings
              if (blockSettings.repetitions != null) kvLine('Répétitions', String(blockSettings.repetitions))
              if (blockSettings.randomize != null) kvLine('Randomisation', blockSettings.randomize ? 'Oui' : 'Non')
              if (blockSettings.practiceTrials != null) kvLine('Essais de pratique', String(blockSettings.practiceTrials))
            }

            doc.moveDown(0.4)
          }

          // ── LOGIC block ───────────────────────────────────────────────
          else if (block.type === 'LOGIC') {
            doc.fontSize(11).fillColor(C_BRAND).font('Helvetica-Bold')
              .text(`Bloc ${blockNum} — Logique : ${blockName}`)
            doc.moveDown(0.3)
            const rules = blockSettings.rules || blockSettings.conditions || []
            if (Array.isArray(rules) && rules.length > 0) {
              const OPERATOR_FR = { equals: 'est égal à', not_equals: 'est différent de', contains: 'contient', gt: 'est supérieur à', lt: 'est inférieur à', gte: '≥', lte: '≤' }
              const ACTION_FR = { skip_to: 'Sauter vers', end_study: 'Terminer l\'étude', skip_next: 'Sauter le bloc suivant', continue: 'Continuer' }

              for (let ri = 0; ri < rules.length; ri++) {
                const rule = rules[ri]
                ensureSpace(80)

                // Titre de la règle
                const ruleLabel = rule.label || `Règle ${ri + 1}`
                doc.fontSize(10).fillColor(C_NAVY).font('Helvetica-Bold')
                  .text(`Règle ${ri + 1} : ${ruleLabel}`, { indent: 10 })
                doc.moveDown(0.2)

                // Type de condition
                const typeLabel = rule.type === 'response' ? 'Basée sur la réponse du participant' : rule.type === 'condition' ? 'Basée sur la condition expérimentale (intersujet)' : rule.type || '—'
                doc.fontSize(9).fillColor(C_GRAY).font('Helvetica')
                  .text(`Type : ${typeLabel}`, { indent: 20 })

                // Condition
                const source = rule.sourceCode === '_condition' ? 'Condition expérimentale' : `Variable « ${rule.sourceCode} »`
                const op = OPERATOR_FR[rule.operator] || rule.operator || '='
                doc.fontSize(9).fillColor(C_DARK).font('Helvetica')
                  .text(`Si ${source} ${op} « ${rule.value} »`, { indent: 20 })

                // Action
                const action = ACTION_FR[rule.action] || rule.action || '—'
                let actionText = action
                if (rule.action === 'skip_to' && rule.targetBlockId) {
                  const targetBlock = study.blocks.find((b) => b.id === rule.targetBlockId)
                  const targetSettings = typeof targetBlock?.settings === 'string' ? JSON.parse(targetBlock.settings) : (targetBlock?.settings || {})
                  const targetName = targetSettings.name || targetBlock?.label || BLOCK_TYPE_FR[targetBlock?.type] || 'bloc inconnu'
                  actionText = `${action} le bloc « ${targetName} »`
                }
                doc.fontSize(9).fillColor(C_DARK).font('Helvetica')
                  .text(`Alors : ${actionText}`, { indent: 20 })

                // Description
                if (rule.description) {
                  doc.fontSize(8).fillColor(C_GRAY).font('Helvetica-Oblique')
                    .text(rule.description, { indent: 20 })
                }

                doc.moveDown(0.4)
              }
            } else {
              doc.fontSize(9).fillColor(C_GRAY).font('Helvetica-Oblique')
                .text('Aucune règle définie.', { indent: 14 })
            }
            doc.moveDown(0.4)
          }
        }

        // ══════════════════════════════════════════════════════════════════
        // SECTION 5 : Structure des fichiers exportés
        // ══════════════════════════════════════════════════════════════════
        ensureSpace()
        section('5. Structure des fichiers exportés')

        doc.fontSize(11).fillColor(C_NAVY).font('Helvetica-Bold').text('CSV Questionnaire')
        doc.moveDown(0.3)
        // Mêmes colonnes, même ordre que l'export CSV (voir route /export/csv).
        for (const col of [
          'participantId',
          'status (ALLOCATED / IN_PROGRESS / COMPLETED / ABANDONED)',
          'allocatedAt', 'startedAt', 'completedAt', 'duration_sec',
          'lang (si étude multilingue)',
          'appareil (option « Inclure le type d\'appareil » : ordinateur / mobile / tablette, indicatif)',
          'version_etude (option « Inclure la version de l\'étude » : version vue par le participant)',
          'condition_<facteur> (si design expérimental)',
          'ordre_blocs, pos_<bloc> (si l\'ordre des blocs varie)',
          '<code question> (une colonne par question ; matrices : <code>_<item>, item inversé : _R)',
          'time_block_<n>_<bloc> (option « temps par page » : heure d\'arrivée sur le bloc)',
          'rt_<code question> (option « temps de réponse » : ms)',
          'redemarrages (dernière colonne : nombre de fois où le participant a recommencé l\'étude depuis le début, par ex. en rechargeant la page ; 0 = d\'une traite)',
          'redemarrage_blocs (bloc où a eu lieu chaque redémarrage : le dernier bloc affiché avant le retour au début ; plusieurs blocs séparés par « | »)',
        ]) {
          smallText(`  ${col}`, { indent: 14 })
        }
        doc.moveDown(0.3)
        smallText('  COMPLETED : arrivée sur le Message de fin (ou dernier bloc passé) ; ABANDONED : refus du consentement ou délai d\'abandon dépassé.', { indent: 14 })
        smallText('  redemarrages > 0 : les réponses du fichier sont les premières données ; les questions atteintes seulement après un redémarrage ont été vues après un premier passage partiel. À signaler, ou à exclure dans une analyse de sensibilité.', { indent: 14 })
        doc.moveDown(0.6)

        doc.fontSize(11).fillColor(C_NAVY).font('Helvetica-Bold').text('CSV Essais RT')
        doc.moveDown(0.3)
        for (const col of ['participantId', 'condition_*', 'blockId', 'phase (TRAINING / TEST)', 'phaseName', 'trialIndex', 'stimulusFile', 'stimulusCategory', 'keyPressed', 'correct', 'rtMs', 'response']) {
          smallText(`  ${col}`, { indent: 14 })
        }
        doc.moveDown(0.6)

        doc.fontSize(11).fillColor(C_NAVY).font('Helvetica-Bold').text('Excel (.xlsx)')
        doc.moveDown(0.3)
        for (const sheet of ['Sessions — une ligne par session participante', 'Questions — format large, une colonne par question', 'Essais RT — une ligne par essai']) {
          smallText(`  ${sheet}`, { indent: 14 })
        }
        doc.moveDown(0.6)

        doc.fontSize(9).fillColor(C_GRAY).font('Helvetica-Oblique')
          .text('Note : Les valeurs complexes (réponses matricielles, choix multiples) sont encodées en JSON dans la colonne « value ». '
            + 'Les tableaux sont sérialisés sous forme de tableaux JSON (["a","b"]) et les objets sous forme d\'objets JSON ({"item1":3,"item2":5}).', { indent: 0 })

        // ══════════════════════════════════════════════════════════════════
        // SECTION 6 : Annexe — Résumé des variables
        // ══════════════════════════════════════════════════════════════════
        const allQuestions = []
        for (const block of study.blocks) {
          if (block.type === 'QUESTION' && block.questions) {
            const bs = parseSettings(block.settings)
            const questionOrder = bs._questionOrder
            let ordered
            if (Array.isArray(questionOrder) && questionOrder.length > 0) {
              const qMap = {}
              for (const q of block.questions) qMap[q.id] = q
              ordered = questionOrder.map((qid) => qMap[qid]).filter(Boolean)
              const inOrder = new Set(questionOrder)
              for (const q of block.questions) {
                if (!inOrder.has(q.id)) ordered.push(q)
              }
            } else {
              ordered = [...block.questions].sort((a, b) => a.order - b.order)
            }
            for (const q of ordered) if (q.type !== 'PAGE_BREAK') allQuestions.push(q)
          }
        }

        if (allQuestions.length > 0) {
          ensureSpace()
          section('6. Annexe — Résumé des variables')

          const colX = [50, 140, 250, 310]
          const colW = [90, 110, 60, 235]

          const drawTableHeader = () => {
            doc.fontSize(9).font('Helvetica-Bold')
            doc.rect(50, doc.y, W, 18).fill(C_NAVY)
            const hy = doc.y + 5
            doc.fillColor('#ffffff')
            doc.text('Code', colX[0] + 4, hy, { width: colW[0], align: 'left' })
            doc.text('Type', colX[1] + 4, hy, { width: colW[1], align: 'left' })
            doc.text('Obligatoire', colX[2] + 4, hy, { width: colW[2], align: 'left' })
            doc.text('Description', colX[3] + 4, hy, { width: colW[3], align: 'left' })
            doc.y = hy + 18
          }

          drawTableHeader()

          for (let qi = 0; qi < allQuestions.length; qi++) {
            const q = allQuestions[qi]
            if (doc.y > 750) {
              doc.addPage()
              drawTableHeader()
            }

            // Description: stripped text or type-based fallback
            let desc = stripHtml(q.text).substring(0, 60)
            if (!desc) {
              const displayTypes = ['DISPLAY', 'IMAGE', 'AUDIO', 'VIDEO']
              if (displayTypes.includes(q.type)) {
                const typeLabel = { DISPLAY: 'texte', IMAGE: 'image', AUDIO: 'audio', VIDEO: 'vidéo' }[q.type]
                desc = `Affichage ${typeLabel}`
              } else {
                desc = QUESTION_TYPE_FR[q.type] || q.type
              }
            }

            const rowColor = qi % 2 === 0 ? '#f9fafb' : '#ffffff'
            const rowY = doc.y
            doc.rect(50, rowY, W, 16).fill(rowColor)
            doc.fontSize(8).fillColor(C_DARK).font('Helvetica')
            doc.text(q.code || '', colX[0] + 4, rowY + 4, { width: colW[0], align: 'left' })
            doc.text(QUESTION_TYPE_FR[q.type] || q.type, colX[1] + 4, rowY + 4, { width: colW[1], align: 'left' })
            doc.text(q.required ? 'Oui' : 'Non', colX[2] + 4, rowY + 4, { width: colW[2], align: 'left' })
            doc.text(desc, colX[3] + 4, rowY + 4, { width: colW[3], align: 'left' })
            doc.y = rowY + 16
          }
        }

        // ══════════════════════════════════════════════════════════════════
        // FOOTER on each page
        // Pas de footer post-hoc (évite les pages blanches liées à bufferPages)

        doc.end()
      }) // end Promise
  }
}
