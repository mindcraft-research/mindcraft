// SPDX-License-Identifier: AGPL-3.0-or-later
'use strict'

// ─── ÉTUDE DE DÉMONSTRATION : DONNÉES FICTIVES ───────────────────────────────
// Complète l'étude créée par createDemoStudy.js pour qu'on puisse parcourir
// tout le cycle d'une étude, jusqu'au dossier prêt à déposer :
//   - préenregistrement rempli et VERROUILLÉ (PDF, liens de consultation) ;
//   - collecte terminée : 32 participants simulés (28 ont terminé, 3 abandons,
//     1 refus de consentement), avec réponses, essais de la tâche, conditions,
//     visites de page ;
//   - gel du matériel au premier participant ;
//   - cahier de labo (passations, une correction, un incident, un écart, une
//     décision, entrées automatiques) ;
//   - écarts au préenregistrement annotés, plus un écart déclaré à la main ;
//   - description des données (onglet Open Science) préremplie.
//
// Tout est fictif et dit comme tel (titre, préenregistrement, cahier, README).
// Les dates sont calculées à partir de `maintenant` : la collecte se termine
// trois semaines avant la création de la démo.
// Les réponses sont tirées avec un générateur pseudo-aléatoire à graine fixe :
// deux démos ont les mêmes réponses (seuls les identifiants changent).

const crypto = require('node:crypto')
const { INCLUDE_ETUDE_COMPLETE, empreinteEtude, empreinteCourte } = require('./freeze')
const { structureEtude, empreintePrereg, nouveauJeton, MODELE_OSF } = require('./prereg')

const JOUR = 24 * 60 * 60 * 1000
const MENTION_FICTIF = 'Données fictives, générées pour la démonstration de MindCraft research.'

// ── Hasard reproductible ─────────────────────────────────────────────────────
function generateur(graine) {
  let a = graine >>> 0
  const r = () => {
    a = (a + 0x6D2B79F5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const entier = (min, max) => min + Math.floor(r() * (max - min + 1))
  const parmi = (liste) => liste[Math.floor(r() * liste.length)]
  const melange = (liste) => {
    const l = [...liste]
    for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [l[i], l[j]] = [l[j], l[i]] }
    return l
  }
  const quelques = (liste, min, max) => melange(liste).slice(0, entier(min, max))
  // Loi à peu près normale (somme de 4 uniformes), bornée.
  const normale = (moy, et, min = -Infinity, max = Infinity) => {
    const z = (r() + r() + r() + r() - 2) * Math.sqrt(3)
    return Math.min(max, Math.max(min, moy + z * et))
  }
  return { r, entier, parmi, melange, quelques, normale }
}

// ── Textes du préenregistrement ──────────────────────────────────────────────
const AUTEURS = [
  { name: 'Camille Exemple', affiliation: 'Laboratoire fictif de psychologie environnementale, Université Imaginaire', email: '' },
  { name: 'Alex Démo', affiliation: 'Laboratoire fictif de psychologie environnementale, Université Imaginaire', email: '' },
]

function reponsesPrereg(n) {
  return {
    title: 'Connexion à la nature et catégorisation animal / végétal (étude FICTIVE de démonstration)',
    description: `ÉTUDE FICTIVE, créée pour la démonstration de MindCraft research : ce préenregistrement, les participants et les données n'existent pas.\n\n`
      + 'Nous examinons si une courte tâche de catégorisation de mots (animal ou végétal) augmente le sentiment de connexion à la nature, par rapport à un groupe contrôle qui ne fait pas la tâche. '
      + 'Les participants répondent ensuite à des questions sur leurs attitudes et leurs pratiques environnementales.',
    hypotheses: 'H1. Les participants du groupe expérimental (tâche de catégorisation) rapportent un sentiment de connexion à la nature (question Echelle1) plus élevé que ceux du groupe contrôle.\n'
      + 'H2. Dans la tâche de catégorisation, les temps de réponse corrects sont plus courts pour les animaux que pour les végétaux.',
    studyType: 'experiment',
    blinding: ['participants', 'analysts'],
    studyDesign: 'Plan inter-sujets à un facteur (2 conditions) :\n- Groupe (inter-sujets) : Groupe expérimental, Groupe contrôle\nLe groupe expérimental fait la tâche de catégorisation ; le groupe contrôle passe directement au débriefing.',
    randomization: 'Attribution aléatoire et équilibrée des participants aux deux groupes, réalisée automatiquement par MindCraft research. Ordre des essais de la tâche tiré au hasard pour chaque participant.',
    existingData: 'beforeCreation',
    existingDataExplanation: 'Aucune donnée n\'a été collectée avant le verrouillage de ce préenregistrement.',
    dataCollection: 'Passation en ligne sur MindCraft research, par un lien diffusé sur la liste de diffusion (fictive) des étudiants de l\'Université Imaginaire, et en salle informatique lors de séances encadrées. '
      + 'Critères d\'inclusion : être majeur, parler français. Aucune rémunération. Durée : environ 25 minutes.',
    sampleSize: `${n} participants ayant terminé l'étude (${n / 2} par groupe).`,
    sampleSizeRationale: 'Étude pilote : pas d\'analyse de puissance. L\'effectif est fixé par le nombre de créneaux de salle disponibles sur le semestre. Les résultats serviront à estimer la taille d\'effet d\'une étude confirmatoire.',
    stoppingRule: `La collecte s'arrête quand ${n} participants ont terminé l'étude, ou à la fin du semestre si cet objectif n'est pas atteint.`,
    manipulatedVariables: '- Groupe : Groupe expérimental (experimental), Groupe contrôle (controle)',
    measuredVariables: '- Echelle1 : sentiment de connexion à la nature (1 à 5) — mesure principale (H1)\n'
      + '- Tâche « Bloc Tâche (tâche conçue en interne) » : réponse et temps de réaction à chaque essai (H2)\n'
      + '- Echelle2 à Echelle5 : attitudes environnementales (analyses exploratoires)\n'
      + '- ChoixUnique1 à Special10 : autres questions de la démonstration, décrites dans le codebook',
    indices: 'Score de précision à la tâche : pourcentage de réponses correctes aux essais de test.\nTR moyen par catégorie (animal, végétal) : moyenne des temps de réponse des essais de test corrects.',
    statisticalModels: 'H1 : test t de Student pour échantillons indépendants sur Echelle1 (groupe expérimental contre groupe contrôle).\nH2 : test t pour échantillons appariés sur le TR moyen par catégorie (groupe expérimental seulement).',
    transformations: 'Aucune transformation prévue. Les TR sont analysés en millisecondes.',
    inferenceCriteria: 'Seuil alpha = 0,05, tests bilatéraux. Pas de correction pour comparaisons multiples (deux hypothèses distinctes). Tailles d\'effet (d de Cohen) et intervalles de confiance à 95 % rapportés.',
    dataExclusion: 'Exclusion des participants qui refusent le consentement ou ne terminent pas l\'étude, et des participants du groupe expérimental dont la précision aux essais de test est inférieure à 70 %. '
      + 'Exclusion des essais avec un TR inférieur à 200 ms ou sans réponse.',
    missingData: 'Les participants qui ne terminent pas l\'étude sont exclus. Aucune imputation.',
    exploratoryAnalysis: 'Corrélations entre Echelle1 et les autres attitudes environnementales (Echelle2 à Echelle5).',
    other: MENTION_FICTIF,
  }
}

// ── Réponses simulées, question par question ─────────────────────────────────
const MOTS_GESTE = ['Trier mes déchets', 'Prendre le vélo pour aller en cours', 'Éteindre les lumières', 'Acheter local', 'Réduire ma consommation de viande', 'Utiliser une gourde', 'Composter', 'Prendre des douches courtes']
const PHRASES_RECIT = [
  'L\'été dernier, je suis parti marcher plusieurs jours en montagne avec deux amis, loin de toute route et de tout réseau téléphonique.',
  'Nous dormions sous la tente et nous nous réveillions avec le lever du soleil, ce qui ne m\'était jamais arrivé auparavant.',
  'Le deuxième jour, nous avons croisé un troupeau de chamois qui traversait un pierrier juste au-dessus du sentier.',
  'Je me souviens du silence, seulement interrompu par le vent et par le bruit de l\'eau qui coulait dans les torrents.',
  'Nous avons aussi trouvé des déchets laissés par d\'autres randonneurs, et nous avons décidé de les ramasser pour les redescendre.',
  'Ce moment m\'a fait réfléchir à l\'impact de nos loisirs sur des milieux qui paraissent sauvages mais qui restent fragiles.',
  'Le soir, nous parlions longtemps de ce que nous pourrions changer dans notre vie quotidienne une fois rentrés en ville.',
  'J\'ai compris que je ne connaissais presque aucune des plantes que nous voyions, alors j\'ai commencé à les photographier pour les identifier.',
  'Depuis ce voyage, je passe plus de temps dehors, même près de chez moi, dans les parcs et le long de la rivière.',
  'J\'ai aussi rejoint une association qui organise des sorties de découverte de la faune et de la flore locales.',
  'Cette expérience a changé ma façon de voir la nature : je la vois moins comme un décor et davantage comme un ensemble d\'êtres vivants.',
  'Je repense souvent à ces quelques jours quand je dois faire un choix qui a des conséquences sur l\'environnement.',
  'Il m\'arrive désormais de proposer à mes proches des week-ends sans voiture, en train et à pied.',
  'Ce récit est fictif : il a été écrit pour l\'étude de démonstration de MindCraft research.',
]
const MOTS_NATURE = ['arbre', 'forêt', 'oiseau', 'calme', 'eau', 'liberté', 'montagne', 'fleur', 'respiration', 'soleil', 'vent', 'animaux', 'fragile', 'vert', 'silence']
const LIEUX = ['jardin', 'parc', 'quartier', 'balcon', 'village']
const OISEAUX = ['merle', 'rouge-gorge', 'moineau', 'pigeon', 'geai']
const ACTIONS = ['l\'écouter', 'respirer', 'le regarder', 'm\'asseoir', 'ralentir']
const POURQUOI_ANIMAL = { loup: 'Il symbolise la nature sauvage.', aigle: 'Pour sa liberté et sa vue perçante.', dauphin: 'Il est intelligent et joueur.', elephant: 'Pour sa mémoire et sa vie en famille.' }
const POURQUOI_ESPECES = ['Elles sont essentielles aux écosystèmes.', 'Leur disparition serait irréversible.', 'Je les ai vues de près en voyage.', 'Les abeilles pollinisent nos cultures.']
const MOTS_NEGATIFS = ['combustion', 'énergies', 'fossiles', 'déforestation', 'agriculture', 'intensive', 'perturbé', 'CO₂', 'réchauffement', 'montée', 'sécheresses', 'inondations', 'canicules', 'fonte', 'disparition']

function texteRecit(h) {
  const phrases = h.melange(PHRASES_RECIT.slice(0, -1))
  const choisies = []
  let mots = 0
  for (const p of phrases) {
    choisies.push(p)
    mots += p.split(/\s+/).length
    if (mots >= 250) break
  }
  choisies.push(PHRASES_RECIT[PHRASES_RECIT.length - 1])
  return choisies.join(' ')
}

const echelle = (h, centre, max = 5) => String(Math.round(h.normale(centre, 0.9, 1, max)))

// Valeur d'une question pour un participant (format enregistré par le
// lecteur d'étude, voir frontend/src/components/runner/questions). null : la
// question ne collecte rien (affichage, minuterie, méta-infos).
function valeurQuestion(q, h, p) {
  const codes = (q.choices || []).map((c) => c.code)
  const items = (q.matrixItems || []).map((m) => m.code)
  switch (q.type) {
    case 'CONSENT': return 'accept'
    case 'RADIO': case 'SELECT': case 'MEDIA_RADIO':
      if (q.code === 'ChoixUnique1') return p.environnement
      return h.parmi(codes)
    case 'BUTTON_GROUP': return echelle(h, 3.6)
    case 'RADIO_COMMENT': {
      const choix = h.parmi(codes)
      return { choice: choix, comment: POURQUOI_ANIMAL[choix] || 'Je l\'admire depuis toujours.' }
    }
    case 'DRILL_DOWN': {
      const sous = q.settings?.subChoices || {}
      const l1 = h.parmi(codes)
      return { l1, l2: (sous[l1] || []).length ? h.parmi(sous[l1]).code : null }
    }
    case 'CHECKBOX': case 'MEDIA_CHECKBOX': return h.quelques(codes, 1, Math.min(4, codes.length))
    case 'CHECKBOX_COMMENT': return { choices: h.quelques(codes, 1, 3), comment: h.parmi(POURQUOI_ESPECES) }
    case 'TEXT':
      return q.settings?.multiline ? texteRecit(h) : h.parmi(MOTS_GESTE)
    case 'FILL_BLANK': return { 0: h.parmi(LIEUX), 1: h.parmi(OISEAUX), 2: h.parmi(OISEAUX), 3: h.parmi(ACTIONS) }
    case 'WORD_LIST': return h.quelques(MOTS_NATURE, 3, 5)
    case 'RANKING':
      if (q.settings?.itemsSource?.fromCode) {
        const n = (p.reponses[q.settings.itemsSource.fromCode] || []).length
        return h.melange(Array.from({ length: n }, (_, i) => `w${i + 1}`))
      }
      return h.melange(codes)
    case 'LIKERT':
      // Mesure principale (H1) : un peu plus haute dans le groupe expérimental.
      return q.code === 'Echelle1' ? echelle(h, p.groupe === 'experimental' ? 3.9 : 3.3) : echelle(h, 3.5)
    case 'MATRIX': return Object.fromEntries(items.map((c) => [c, echelle(h, 3.7)]))
    case 'SEMANTIC_DIFF': return Object.fromEntries(items.map((c) => [c, echelle(h, 3.4, Number(q.settings?.columns) || 7)]))
    case 'SIDE_BY_SIDE': return Object.fromEntries(items.map((c) => {
      const avant = Number(echelle(h, 2.8))
      return [c, { left: String(avant), right: String(Math.min(5, avant + h.entier(0, 2))) }]
    }))
    case 'SLIDER': return String(Math.round(h.normale(68, 16, 5, 100)))
    case 'NUMERIC': return String(h.entier(3, 14))
    case 'EQUATION': return h.r() < 0.8 ? '18' : h.parmi(['18000', '3.6', '180'])
    case 'CONSTANT_SUM': {
      const a = h.entier(2, 6) * 10
      const b = h.entier(1, (100 - a) / 10 - 1) * 10
      return Object.fromEntries(codes.map((c, i) => [c, [a, b, 100 - a - b][i] ?? 0]))
    }
    case 'COMPUTED': {
      const distance = h.entier(2, 30)
      const temps = h.entier(8, 60)
      return { distance: String(distance), temps: String(temps), _result: Math.round((distance / temps) * 60 * 100) / 100 }
    }
    case 'DATE': {
      const d = new Date(p.fin.getTime() + h.entier(3, 40) * JOUR)
      return { date: d.toISOString().slice(0, 10), time: h.parmi(['09:00', '10:30', '14:00', '15:30', '17:00']) }
    }
    case 'FILE_UPLOAD': return h.parmi(['parc_pres_de_chez_moi.jpg', 'jardin.jpg', 'IMG_2041.jpg', 'bord_de_riviere.png'])
    case 'HOTSPOT': return [{ x: Math.round(h.normale(45, 15, 2, 98) * 10) / 10, y: Math.round(h.normale(62, 12, 2, 98) * 10) / 10 }]
    case 'DRAG_DROP': {
      const eco = ['compost', 'covoit', 'solaire']
      const poll = ['deforest', 'surpeche', 'plastique']
      // Une erreur de classement de temps en temps.
      if (h.r() < 0.2) return { eco: [...eco, 'plastique'], poll: ['deforest', 'surpeche'] }
      return { eco, poll }
    }
    case 'DROP_WORD': return h.r() < 0.85 ? { 0: 'fragile', 1: 'océans', 2: 'corail' } : { 0: 'fragile', 1: 'corail', 2: 'océans' }
    case 'HIGHLIGHT': return h.quelques(MOTS_NEGATIFS, 4, 10)
    case 'RANDOM_CODE': return p.code
    default: return null
  }
}

// Temps de réponse plausible (ms) selon le type de question.
function tempsReponse(q, h) {
  if (q.type === 'TEXT') return Math.round(h.normale(q.settings?.multiline ? 420000 : 25000, q.settings?.multiline ? 90000 : 8000, 4000))
  if (['MATRIX', 'SEMANTIC_DIFF', 'SIDE_BY_SIDE', 'RANKING', 'DRAG_DROP', 'HIGHLIGHT', 'COMPUTED', 'CONSTANT_SUM'].includes(q.type)) return Math.round(h.normale(30000, 9000, 6000))
  return Math.round(h.normale(7000, 2500, 1200))
}

// Essais de la tâche de catégorisation (4 d'entraînement, 8 de test).
function essais(bloc, h) {
  const fichiers = bloc.stimulusFiles || []
  const cles = bloc.sequenceSteps?.find((s) => s.type === 'RESPONSE_KEY')?.settings?.keyMap || []
  const cleDe = (cat) => cles.find((k) => (cat === 'animal' ? /animal/i : /v[ée]g[ée]tal/i).test(k.label)) || cles[0]
  const phases = bloc.settings?.taskPhases || []
  const nomPhase = (type, defaut) => phases.find((ph) => ph.type === type)?.settings?.name || defaut
  const ordre = h.melange(fichiers)
  const liste = []
  const ajouter = (f, phase) => {
    const attendue = cleDe(f.category)
    const autre = cles.find((k) => k !== attendue) || attendue
    const tropLent = h.r() < 0.02
    const correct = !tropLent && h.r() < 0.93
    const touche = tropLent ? null : correct ? attendue : autre
    // H2 : un peu plus rapide pour les animaux.
    const rt = tropLent ? null : Math.round(h.normale(f.category === 'animal' ? 640 : 700, 110, 280, 2400))
    liste.push({
      phase, phaseName: phase === 'TRAINING' ? nomPhase('TRAINING', 'Entraînement') : nomPhase('TEST', 'Test'),
      stimulusFile: f.originalName, stimulusCategory: f.category || null,
      keyPressed: touche?.key || null, correct: tropLent ? null : correct, rtMs: rt,
      response: { keyLabel: touche?.label || null, expected: attendue?.label || null, feedbackShown: tropLent ? 'Trop lent !' : correct ? '✓' : '✗' },
    })
  }
  ordre.slice(0, 4).forEach((f) => ajouter(f, 'TRAINING'))
  h.melange(ordre.slice(4)).slice(0, 8).forEach((f) => ajouter(f, 'TEST'))
  return liste
}

// Résultats de la tâche externe (Stroop, PsyToolkit), tels qu'envoyés par la tâche.
function resultatsStroop(h) {
  const couleurs = ['rouge', 'vert', 'bleu', 'jaune']
  return Array.from({ length: 12 }, (_, i) => {
    const mot = h.parmi(couleurs)
    const congruent = h.r() < 0.5
    const encre = congruent ? mot : h.parmi(couleurs.filter((c) => c !== mot))
    const correct = h.r() < (congruent ? 0.97 : 0.9)
    return {
      essai: i + 1, mot, couleur: encre, congruent: congruent ? 1 : 0,
      reponse: correct ? encre : h.parmi(couleurs.filter((c) => c !== encre)), correct: correct ? 1 : 0,
      tr: Math.round(h.normale(congruent ? 620 : 710, 120, 300, 2000)),
    }
  })
}

// ── Plan des participants ────────────────────────────────────────────────────
// 32 participants : 28 terminés, 3 abandons (dont 2 lors d'une coupure du
// réseau en salle), 1 refus de consentement. Jours = jours avant `maintenant`.
const OBJECTIF = 30
function planParticipants(h) {
  const jours = [63, 63, 62, 61, 59, 56, 56, 56, 55, 55, 54, 52, 49, 48, 48, 48, 47, 45, 42, 41, 41, 41, 41, 41, 38, 35, 34, 31, 28, 27, 24, 22]
  return jours.map((jour, i) => ({
    n: i + 1,
    jour,
    heure: h.entier(9, 16),
    minute: h.entier(0, 59),
    groupe: i % 2 === 0 ? 'experimental' : 'controle',
    // index → issue de la passation
    issue: i === 9 ? 'refus' : (i === 13 || i === 14) ? 'incident' : i === 26 ? 'abandon' : 'termine',
    appareil: h.r() < 0.8 ? 'ordinateur' : 'mobile',
  }))
}

// ── Remplissage ──────────────────────────────────────────────────────────────
async function remplirDemo(prisma, { studyId, userId, maintenant = new Date() }) {
  const h = generateur(20261130)
  const t0 = new Date(maintenant)
  const ilYA = (jours, heure = 10, minute = 0) => {
    const d = new Date(t0.getTime() - jours * JOUR)
    d.setHours(heure, minute, 0, 0)
    return d
  }
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { username: true } })
  const auteur = user?.username || null

  await prisma.experimentalDesign.update({ where: { studyId }, data: { targetN: OBJECTIF } })
  const study = await prisma.study.findUnique({ where: { id: studyId }, include: INCLUDE_ETUDE_COMPLETE })
  const blocs = study.blocks
  await prisma.studyVersion.updateMany({ where: { studyId }, data: { createdAt: ilYA(75, 14, 20) } })

  // 1. Préenregistrement verrouillé.
  const lockedAt = ilYA(70, 16, 42)
  const prereg = {
    template: MODELE_OSF.id, language: 'fr', answers: reponsesPrereg(OBJECTIF), authors: AUTEURS,
  }
  const fingerprint = empreintePrereg({ ...prereg, lockedAt })
  const preregCree = await prisma.preregistration.create({
    data: {
      ...prereg, studyId, status: 'LOCKED', lockedAt, fingerprint, lockedByName: auteur,
      structure: structureEtude(study, { nbSessions: 0 }),
      reviewToken: nouveauJeton(), publicToken: nouveauJeton(), publicEnabled: false,
      firstDataExportAt: ilYA(20, 10, 5),
      createdAt: ilYA(74, 11, 0),
    },
  })

  // 2. Participants.
  const facteur = study.design.factors[0]
  const niveau = Object.fromEntries(facteur.levels.map((l) => [l.code, l]))
  const parType = (type) => blocs.filter((b) => b.type === type)
  const [blocTache, blocExterne] = parType('STIMULUS')
  const blocConsentement = blocs.find((b) => (b.questions || []).some((q) => q.type === 'CONSENT'))
  const ordreBlocs = blocs.map((b) => b.id)
  const codesPris = new Set()

  const sessions = []
  const reponses = []
  const essaisTache = []
  const externes = []
  const visites = []
  const codes = []
  let premiereArrivee = null

  for (const p of planParticipants(h)) {
    const participantId = crypto.randomUUID()
    const allocatedAt = ilYA(p.jour, p.heure, p.minute)
    if (!premiereArrivee || allocatedAt < premiereArrivee) premiereArrivee = allocatedAt
    const startedAt = new Date(allocatedAt.getTime() + h.entier(2, 6) * 1000)
    let instant = startedAt.getTime()
    let code
    do { code = `F${h.entier(10, 99)}Y${h.entier(1000, 9999)}` } while (codesPris.has(code))
    codesPris.add(code)
    const etat = {
      groupe: p.groupe, environnement: h.parmi(['foret', 'ocean', 'montagne', 'desert', 'prairie']),
      reponses: {}, code, fin: t0,
    }
    // Où la passation s'arrête (abandons) : après le bloc d'index `arret`.
    const arret = p.issue === 'refus' ? blocs.indexOf(blocConsentement)
      : p.issue === 'incident' ? h.entier(3, 5)
        : p.issue === 'abandon' ? 6 : blocs.length - 1

    for (const [i, b] of blocs.entries()) {
      if (i > arret) break
      // Le groupe contrôle saute les tâches ; « Forêt » saute la tâche externe.
      if (b.type === 'STIMULUS' && p.groupe === 'controle') continue
      if (b === blocExterne && etat.environnement === 'foret') continue
      if (b.type === 'LOGIC') continue
      visites.push({ participantId, studyId, blockId: b.id, visitedAt: new Date(instant) })

      if (b.type === 'QUESTION') {
        let fin = instant
        for (const q of b.questions || []) {
          if (p.issue === 'refus') {
            if (q.type !== 'CONSENT') continue
            // Le refus est gardé ici pour qu'il apparaisse dans l'export.
            const rt = h.entier(15000, 40000)
            reponses.push({ participantId, studyId, blockId: b.id, questionCode: q.code, value: 'refuse', rtMs: rt, createdAt: new Date(instant + rt) })
            fin = instant + rt
            continue
          }
          const v = valeurQuestion(q, h, etat)
          if (v === null || v === undefined || !q.code) continue
          etat.reponses[q.code] = v
          const rt = tempsReponse(q, h)
          fin = Math.max(fin, instant + rt)
          reponses.push({ participantId, studyId, blockId: b.id, questionCode: q.code, value: v, rtMs: rt })
          if (q.type === 'RANDOM_CODE') codes.push({ studyId, questionCode: q.code, code, participantId })
        }
        instant = fin + h.entier(1500, 4000)
        // Réponses enregistrées à l'envoi de la page.
        for (const r of reponses) if (r.participantId === participantId && r.blockId === b.id && !r.createdAt) r.createdAt = new Date(instant - 1000)
      } else if (b === blocTache) {
        const liste = essais(b, h)
        liste.forEach((e, idx) => essaisTache.push({ ...e, participantId, studyId, blockId: b.id, trialIndex: idx, createdAt: new Date(instant + 60000) }))
        instant += h.entier(90, 150) * 1000
      } else if (b === blocExterne) {
        instant += h.entier(120, 240) * 1000
        externes.push({ participantId, studyId, blockId: b.id, data: resultatsStroop(h), createdAt: new Date(instant) })
      } else {
        instant += h.entier(8, 40) * 1000
      }
    }

    const termine = p.issue === 'termine'
    sessions.push({
      p, participantId, allocatedAt, startedAt,
      status: termine ? 'COMPLETED' : 'ABANDONED',
      completedAt: termine ? new Date(instant) : null,
      niveau: niveau[p.groupe],
      metadata: { source: 'direct', appareil: p.appareil, version: study.version },
    })
  }

  for (const s of sessions) {
    const session = await prisma.participantSession.create({
      data: {
        studyId, participantId: s.participantId, status: s.status,
        counterbalanceIndex: s.p.groupe === 'experimental' ? 0 : 1,
        blockOrder: ordreBlocs, metadata: s.metadata,
        allocatedAt: s.allocatedAt, startedAt: s.startedAt, completedAt: s.completedAt,
        conditionAssignments: { create: [{ factorLevelId: s.niveau.id }] },
      },
    })
    s.id = session.id
  }
  const sessionDe = Object.fromEntries(sessions.map((s) => [s.participantId, s.id]))
  await prisma.questionResponse.createMany({ data: reponses })
  await prisma.trialResponse.createMany({ data: essaisTache })
  if (externes.length) await prisma.externalTaskResponse.createMany({ data: externes })
  await prisma.pageVisit.createMany({ data: visites })
  if (codes.length) {
    await prisma.randomCode.createMany({
      data: codes.map((c) => ({ studyId: c.studyId, questionCode: c.questionCode, code: c.code, sessionId: sessionDe[c.participantId] })),
    })
  }

  // 3. Gel du matériel au premier participant.
  const gelLe = new Date(premiereArrivee.getTime() + 1000)
  const gel = await prisma.studyFreeze.create({
    data: {
      studyId, version: study.version, fingerprint: empreinteEtude(study), priorSessions: 0,
      snapshot: JSON.parse(JSON.stringify(study)), createdAt: gelLe,
    },
  })

  // 4. Cahier de labo.
  const pid = (n) => sessions.find((s) => s.p.n === n).participantId
  const pids = (...ns) => ns.map(pid)
  const termines = sessions.filter((s) => s.status === 'COMPLETED').length
  const derniere = sessions.reduce((m, s) => Math.max(m, (s.completedAt || s.allocatedAt).getTime()), 0)
  const entree = (data) => prisma.notebookEntry.create({
    data: { studyId, participantIds: [], ...data, authorId: data.kind === 'AUTO' && data.autoEvent === 'GEL' ? null : userId, authorName: data.kind === 'AUTO' && data.autoEvent === 'GEL' ? null : auteur },
  })
  const auto = (autoEvent, content, createdAt, refId = null) => entree({ kind: 'AUTO', autoEvent, content, createdAt, refId })

  await entree({ kind: 'NOTE', content: `${MENTION_FICTIF} Ce cahier de labo montre à quoi ressemble le suivi d'une étude : passations, incident, écart, décision, et une correction (sous l'entrée corrigée). Les entrées ne peuvent être ni modifiées ni supprimées.`, createdAt: ilYA(74, 10, 15) })
  await auto('PREREG', `Préenregistrement verrouillé (modèle ${MODELE_OSF.nom}, empreinte ${empreinteCourte(fingerprint)}). Il ne peut plus être modifié ; les ajouts se font par amendements.`, lockedAt, preregCree.id)
  await auto('STATUS', 'Statut : Brouillon → En collecte.', ilYA(63, 8, 50))
  await auto('GEL', `Collecte lancée : version de l'étude enregistrée au premier participant (version ${study.version}, empreinte ${empreinteCourte(gel.fingerprint)}). Le codebook de cette version reste téléchargeable, même si l'étude est modifiée ensuite.`, gelLe, gel.id)
  await entree({ kind: 'PASSATION', content: 'Lancement de la collecte : lien de participation envoyé sur la liste de diffusion (fictive) des étudiants de L1 et L2.', createdAt: ilYA(63, 8, 55) })
  await entree({ kind: 'PASSATION', content: 'Séance en salle informatique B12 : 3 participants. Passations sans difficulté.', participantIds: pids(6, 7, 8), createdAt: ilYA(56, 17, 30) })
  const seance = await entree({ kind: 'PASSATION', content: 'Séance en salle informatique B12 : 3 participants. Un participant a refusé le consentement et a quitté l\'étude.', participantIds: pids(9, 10), createdAt: ilYA(55, 18, 10) })
  await entree({ kind: 'PASSATION', content: 'Correction : 2 participants à cette séance, et non 3 (erreur de comptage sur la feuille d\'émargement). Le refus de consentement est bien celui indiqué.', participantIds: pids(9, 10), correctsId: seance.id, createdAt: ilYA(54, 9, 20) })
  await entree({ kind: 'INCIDENT', content: 'Coupure du réseau en salle B12 pendant environ 10 minutes : 2 passations interrompues, les participants n\'ont pas pu reprendre. Elles apparaissent comme abandonnées.', participantIds: pids(14, 15), createdAt: ilYA(48, 15, 40) })
  const ecart = await entree({ kind: 'ECART', content: 'Recrutement élargi : le lien a aussi été partagé sur le compte du laboratoire sur un réseau social, en plus de la liste de diffusion prévue dans le préenregistrement.', createdAt: ilYA(45, 11, 0) })
  await entree({ kind: 'PASSATION', content: 'Séance en salle informatique B12 : 5 participants.', participantIds: pids(20, 21, 22, 23, 24), createdAt: ilYA(41, 17, 45) })
  await entree({ kind: 'DECISION', content: `Arrêt de la collecte à la fin du semestre, avec ${termines} participants ayant terminé pour un objectif de ${OBJECTIF}, comme le prévoit la règle d'arrêt du préenregistrement. Décision prise avec Alex Démo.`, createdAt: ilYA(21, 9, 30) })
  await auto('STATUS', 'Statut : En collecte → Archivée.', new Date(Math.max(derniere + 3600 * 1000, ilYA(21, 9, 45).getTime())))

  // 5. Écarts au préenregistrement : annotations et écart déclaré à la main.
  const ecarts = [
    {
      key: 'EFFECTIF', category: 'MINEUR',
      reason: 'Fin du semestre : plus de créneaux de salle disponibles. La règle d\'arrêt préenregistrée prévoyait ce cas.',
      impact: 'Puissance un peu plus faible que prévu ; sans effet sur les analyses prévues.',
    },
    {
      key: `CAHIER:${ecart.id}`, category: 'MINEUR',
      reason: 'Peu de réponses à la liste de diffusion au cours des deux premières semaines.',
      impact: 'Population un peu plus large que prévu (pas seulement des étudiants). Analyse de sensibilité prévue sans ces participants.',
    },
    {
      key: null, category: 'MINEUR',
      description: 'H1 analysée avec un test t de Welch au lieu du test t de Student préenregistré.',
      moment: 'Après un premier accès aux données',
      reason: 'Les variances des deux groupes sont différentes (test de Levene significatif).',
      impact: 'Aucun sur la conclusion : les deux tests donnent le même résultat. Les deux sont rapportés.',
    },
  ]
  for (const e of ecarts) {
    await prisma.preregDeviation.create({ data: { preregId: preregCree.id, updatedByName: auteur, createdAt: ilYA(14, 10, 0), updatedAt: ilYA(14, 10, 0), ...e } })
  }

  // 6. Description des données (onglet Open Science) et statut final.
  const jour = (d) => new Date(d).toISOString().slice(0, 10)
  const debut = sessions.reduce((m, s) => (s.startedAt < m ? s.startedAt : m), sessions[0].startedAt)
  const finCollecte = new Date(Math.max(...sessions.filter((s) => s.completedAt).map((s) => s.completedAt.getTime())))
  await prisma.study.update({
    where: { id: studyId },
    data: {
      status: 'ARCHIVED',
      metadata: {
        ...(study.metadata || {}),
        preregMode: 'mindcraft',
        projectTitle: 'Démo MindCraft (projet fictif)',
        projectDescription: `Projet de démonstration. ${MENTION_FICTIF}`,
        datasetAuthors: AUTEURS.map((a) => ({ name: a.name, affiliation: a.affiliation, orcid: '' })),
        contactName: 'Camille Exemple (personne fictive)',
        contactEmail: 'contact@example.org',
        discipline: 'Psychologie environnementale',
        dataLicense: 'CC-BY-4.0',
        accessType: 'ouvert',
        collectionStart: jour(debut),
        collectionEnd: jour(finCollecte),
        sampleSize: `${termines} participants ont terminé l'étude (${sessions.length} l'ont commencée : 3 abandons et 1 refus de consentement). Données fictives.`,
        population: 'Étudiants majeurs et francophones de l\'Université Imaginaire (fictive), recrutés par liste de diffusion et en salle informatique. Passation en ligne sur MindCraft research, en français.',
        anonymisation: 'MindCraft research n’enregistre ni le nom, ni l’adresse e-mail, ni l’adresse IP des participants : seulement un identifiant de participant tiré au hasard et le type d’appareil. Les réponses libres ont été relues avant le dépôt. (Données fictives.)',
        funding: 'Aucun (étude fictive).',
        studyEthicsNumber: 'DEMO-0000 (numéro fictif)',
        keywords: ['démonstration', 'données fictives', 'connexion à la nature', 'catégorisation'],
      },
    },
  })

  return { prereg: preregCree, sessions: sessions.length, termines }
}

// Un préenregistrement verrouillé survit d'ordinaire à la suppression de son
// étude (il doit rester vérifiable). Celui de la démo est fictif : il part
// avec elle. À appeler AVANT de supprimer le projet ou le compte.
// whereProjet : filtre Prisma sur les projets (ex. { id } ou { ownerId }).
async function supprimerPreregsDemo(db, whereProjet) {
  const etudes = await db.study.findMany({
    where: { project: { is: { ...whereProjet, metadata: { path: ['demo'], equals: 'complete' } } } },
    select: { id: true },
  })
  if (!etudes.length) return 0
  return (await db.preregistration.deleteMany({ where: { studyId: { in: etudes.map((e) => e.id) } } })).count
}

module.exports = { remplirDemo, supprimerPreregsDemo, MENTION_FICTIF, OBJECTIF }
