import { useState, useCallback, useRef, useMemo, useEffect, useLayoutEffect } from 'react'
import dynamic from 'next/dynamic'
import toast from 'react-hot-toast'
import { useQuery } from '@tanstack/react-query'
import { confirmDelete } from '../../lib/confirm'
import StimulusInspector from './StimulusInspector'
import LogicInspector from './LogicInspector'
import { Tooltip, Toggle } from './FormWidgets'
import styles from './BlockInspector.module.css'
import api from '../../lib/api'
import { TYPES_SOURCES } from '../../lib/reprise'
import { erreurFormule } from '../../lib/formule'
import { useSuiviModifications } from '../../lib/suiviModifications'
import EtatEnregistrement from './EtatEnregistrement'

// Types de question où une réponse peut être changée mais pas retirée : ils
// proposent l'option « Permettre d'effacer la réponse » (settings.allowClear).
const TYPES_REPONSE_EFFACABLE = ['RADIO', 'BUTTON_GROUP', 'MEDIA_RADIO', 'RADIO_COMMENT', 'LIKERT', 'SLIDER', 'DRILL_DOWN', 'MATRIX', 'SEMANTIC_DIFF', 'SIDE_BY_SIDE']

// Champ de libellé (choix de réponse, item de matrice…) : il grandit avec le
// texte pour qu'un libellé long reste lisible en entier. Le libellé reste sur
// une seule ligne de données : Entrée et les retours à la ligne collés sont
// ignorés.
function ChampLibelle({ className, value, onChange, placeholder }) {
  const ref = useRef(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 3}px`
  }, [value])
  return (
    <textarea
      ref={ref}
      rows={1}
      className={className}
      style={{ resize: 'none', overflow: 'hidden' }}
      value={value ?? ''}
      placeholder={placeholder}
      onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault() }}
      onChange={(e) => onChange({ target: { value: e.target.value.replace(/[\r\n]+/g, ' ') } })}
    />
  )
}
import { useCleApercu, lienApercu } from '../../lib/apercu'

const RichEditor = dynamic(() => import('./RichEditor'), { ssr: false })

// ─── CHAMP MÉDIA (URL + upload) ───────────────────────────────────────────────

function MediaUrlField({ value, onChange, accept, placeholder }) {
  const [uploading, setUploading] = useState(false)
  const [error, setError]         = useState(null)
  const inputRef                  = useRef()

  const handleFile = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setError(null)
    setUploading(true)
    try {
      const fd = new FormData()
      fd.append('file', file)
      const res = await api.post('/api/media/upload', fd, { headers: { 'Content-Type': 'multipart/form-data' } })
      // Le chemin retourné est relatif au serveur API (/uploads/…)
      // On préfixe avec l'URL de base pour que les médias soient accessibles partout
      const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3002'
      const url = res.data.url?.startsWith('/') ? `${apiBase}${res.data.url}` : res.data.url
      onChange(url)
    } catch {
      setError('Échec du chargement')
    } finally {
      setUploading(false)
      e.target.value = ''
    }
  }

  const isImage = accept?.startsWith('image')

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', gap: 8 }}>
        <input
          className="form-input"
          style={{ flex: 1 }}
          value={value || ''}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder || 'https://…'}
        />
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          style={{ flexShrink: 0, whiteSpace: 'nowrap' }}
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
        >
          {uploading ? '…' : 'Choisir un fichier'}
        </button>
        <input ref={inputRef} type="file" accept={accept} style={{ display: 'none' }} onChange={handleFile} />
      </div>
      {error && <span style={{ fontSize: 12, color: 'var(--red)' }}>{error}</span>}
      {isImage && value && (
        <img src={value} alt="aperçu" style={{ maxHeight: 80, maxWidth: '100%', borderRadius: 6, border: '1px solid var(--gray-200)', objectFit: 'contain' }} onError={(e) => { e.target.style.display = 'none' }} />
      )}
    </div>
  )
}

// ─── GROUPES ET TYPES DE QUESTIONS ───────────────────────────────────────────

const QUESTION_GROUPS = [
  {
    label: 'Choix unique',
    types: [
      { value: 'RADIO',         label: 'Boutons radio' },
      { value: 'SELECT',        label: 'Liste déroulante' },
      { value: 'BUTTON_GROUP',  label: 'Boutons côte à côte' },
      { value: 'MEDIA_RADIO',   label: 'Choix avec image / audio / vidéo' },
      { value: 'RADIO_COMMENT', label: 'Choix unique + commentaire libre' },
      { value: 'DRILL_DOWN',    label: 'Choix en cascade' },
    ],
  },
  {
    label: 'Choix multiple',
    types: [
      { value: 'CHECKBOX',         label: 'Cases à cocher' },
      { value: 'MEDIA_CHECKBOX',   label: 'Cases à cocher avec médias' },
      { value: 'CHECKBOX_COMMENT', label: 'Choix multiple + commentaire libre' },
    ],
  },
  {
    label: 'Texte libre',
    types: [
      { value: 'TEXT',         label: 'Texte court / long' },
      { value: 'INPUT_DEMAND', label: 'Saisie à la demande' },
      { value: 'FILL_BLANK',   label: 'Texte à trous (saisie)' },
      { value: 'WORD_LIST',    label: 'Liste de mots (évocation)' },
    ],
  },
  {
    label: 'Échelles et curseurs',
    types: [
      { value: 'LIKERT',        label: 'Échelle de Likert' },
      { value: 'MATRIX',        label: 'Matrice Likert (tableau)' },
      { value: 'SLIDER',        label: 'Curseur (échelle visuelle analogique)' },
      { value: 'SEMANTIC_DIFF', label: 'Différentiel sémantique' },
      { value: 'SIDE_BY_SIDE',  label: 'Deux échelles côte à côte' },
    ],
  },
  {
    label: 'Numérique',
    types: [
      { value: 'NUMERIC',       label: 'Saisie numérique' },
      { value: 'EQUATION',      label: 'Équation / calcul' },
      { value: 'COMPUTED',      label: 'Calcul automatique' },
      { value: 'CONSTANT_SUM',  label: 'Somme constante' },
    ],
  },
  {
    label: 'Affichage (sans collecte)',
    types: [
      { value: 'DISPLAY', label: 'Texte à afficher' },
      { value: 'IMAGE',   label: 'Image' },
      { value: 'AUDIO',   label: 'Fichier audio' },
      { value: 'VIDEO',   label: 'Vidéo' },
    ],
  },
  {
    label: 'Spécial',
    types: [
      { value: 'RANKING',     label: 'Classement (glisser-déposer)' },
      { value: 'DATE',        label: 'Date / heure' },
      { value: 'FILE_UPLOAD', label: 'Dépôt de fichier' },
      { value: 'TIMING',      label: 'Temps passé sur la page' },
      { value: 'HOTSPOT',     label: 'Clic sur une image' },
      { value: 'DRAG_DROP',   label: 'Catégorisation (glisser-déposer)' },
      { value: 'DROP_WORD',   label: 'Texte à trous (glisser les mots)' },
      { value: 'HIGHLIGHT',   label: 'Surlignage de texte' },
      { value: 'RANDOM_CODE', label: 'Code aléatoire' },
      { value: 'PAGE_BREAK',  label: 'Saut de page' },
      { value: 'META_INFO',   label: 'Informations techniques (navigateur, système…)' },
    ],
  },
  {
    label: 'Autre',
    types: [
      { value: 'CONSENT', label: 'Consentement' },
    ],
  },
]

const QUESTION_TYPES = QUESTION_GROUPS.flatMap((g) => g.types)
// types affichage pur (infoBox "aucune donnée collectée") — le code reste optionnel
const DISPLAY_ONLY_TYPES = ['DISPLAY', 'IMAGE', 'AUDIO', 'VIDEO']
// alias conservé pour la vérification dans la liste des questions du bloc
const NO_CODE_TYPES  = DISPLAY_ONLY_TYPES

// ─── DESCRIPTIONS DES TYPES ───────────────────────────────────────────────────

const TYPE_DESCRIPTIONS = {
  RADIO:            "Un seul choix parmi plusieurs options, affiché sous forme de boutons radio.",
  SELECT:           "Un seul choix via une liste déroulante. Préférable quand il y a beaucoup d'options.",
  BUTTON_GROUP:     "Un seul choix parmi des boutons affichés côte à côte. Plus visuel que les boutons radio classiques.",
  MEDIA_RADIO:      "Choix unique où chaque option est accompagnée d'une image, d'un audio ou d'une vidéo.",
  RADIO_COMMENT:    "Choix unique avec un champ texte facultatif pour un commentaire libre.",
  DRILL_DOWN:       "Choix en cascade : le choix de niveau 1 détermine les options de niveau 2 (ex : pays → ville → quartier).",
  CHECKBOX:         "Plusieurs choix simultanément possibles.",
  MEDIA_CHECKBOX:   "Choix multiple où chaque option est accompagnée d'un média (image, audio, vidéo).",
  CHECKBOX_COMMENT: "Choix multiple avec un champ commentaire facultatif en fin de liste.",
  TEXT:             "Saisie de texte libre, court (une ligne) ou long (paragraphe multi-lignes).",
  INPUT_DEMAND:     "Un champ qui n'apparaît que lorsque le participant clique sur un déclencheur (ex : « Ajouter un commentaire »).",
  FILL_BLANK:       "Une phrase à compléter : le participant tape ses réponses dans les trous. Utilisez [BLANK] pour indiquer chaque trou.",
  WORD_LIST:        "Le participant saisit une liste de mots (tâche d'évocation / représentations sociales). Vous fixez un minimum et un maximum (max vide = illimité). Ces mots peuvent être repris ensuite dans un Classement ou une Matrice via « Reprendre une réponse précédente » : le participant classe/juge ses propres mots sans les réécrire.",
  LIKERT:           "Échelle de N points pour évaluer un accord ou une intensité. Pour une batterie de plusieurs items sur la même échelle, utilisez la Matrice Likert.",
  MATRIX:           "Plusieurs items évalués sur la même échelle, présentés en tableau. Gain de place pour les batteries de questions (ex : NEO-PI-R, BFI…).",
  SLIDER:           "Curseur continu entre un minimum et un maximum. Idéal pour les échelles visuelles analogiques (VAS) ou les évaluations en pourcentage.",
  SEMANTIC_DIFF:    "Tableau de paires d'antonymes (ex : Bon ←——→ Mauvais). Pour chaque ligne, le participant positionne son jugement entre les deux pôles opposés sur une même échelle. Chaque ligne = une dimension, un seul objet évalué.",
  SIDE_BY_SIDE:     "Tableau à colonnes multiples : les mêmes lignes (items ou énoncés) sont évaluées simultanément sur plusieurs sous-questions différentes. Exemple : évaluer 5 publicités sur leur crédibilité, leur attrait et leur clarté dans un seul tableau, avec une colonne par critère.",
  CONSTANT_SUM:     "Le participant distribue un total fixe (ex : 100 points) entre plusieurs options. Mesure l'importance relative accordée à chaque option.",
  NUMERIC:          "Saisie d'un nombre entier ou décimal avec des bornes optionnelles (min / max).",
  EQUATION:         "Le participant entre le résultat d'un calcul ou d'une formule.",
  COMPUTED:         "Le participant saisit plusieurs valeurs numériques (ex : taille, poids) et la plateforme calcule automatiquement un résultat via une formule définie par le chercheur (ex : IMC, dépense calorique, score composite).",
  DISPLAY:          "Affiche du texte ou du HTML enrichi (images inline, mise en forme). Aucune réponse collectée.",
  IMAGE:            "Affiche une image depuis une URL. Aucune réponse collectée.",
  AUDIO:            "Diffuse un fichier audio. Aucune réponse collectée.",
  VIDEO:            "Diffuse une vidéo (fichier direct ou YouTube). Aucune réponse collectée.",
  RANKING:          "Le participant ordonne des éléments par glisser-déposer. L'ordre final est enregistré.",
  DATE:             "Saisie d'une date, d'une heure ou des deux.",
  FILE_UPLOAD:      "Le participant télécharge un ou plusieurs fichiers depuis son appareil.",
  TIMING:           "Mesure automatiquement le temps passé sur la page en millisecondes. Aucune interaction du participant.",
  HOTSPOT:          "Le participant clique sur une zone d'une image. Les coordonnées (X/Y en %) sont enregistrées.",
  DRAG_DROP:        "Le participant glisse des cartes (éléments) vers des boîtes (catégories). Exemple : trier une liste de mots en deux colonnes « Positif / Négatif », ou associer des concepts à des catégories.",
  DROP_WORD:        "Le participant complète une phrase à trous en glissant des mots depuis une banque de mots.",
  HIGHLIGHT:        "Le participant surligne des passages dans un texte affiché.",
  RANDOM_CODE:      "Génère un code unique par participant (garanti : aucun autre participant de l'étude n'a le même) selon un format que vous choisissez (ex : F##Y#### → F42Y1387), l'affiche avec un bouton copier, et l'enregistre dans les données. Utile comme code de retrait sans lien avec l'identité, pour rediriger vers un formulaire séparé, ou pour un tirage au sort vérifiable.",
  PAGE_BREAK:       "Insère un saut de page à cet endroit du bloc : les questions situées avant s'affichent sur une page, celles situées après sur la page suivante (avec un bouton « Suivant »). Aucune donnée collectée.",
  META_INFO:        "Collecte automatiquement des informations techniques (navigateur, OS, résolution). Aucune interaction du participant.",
  CONSENT:          "Question de consentement avec un bouton Accepter et un bouton Refuser. Un refus redirige automatiquement vers le Message de fin.",
}

// ─── INSPECTEUR MESSAGE D'ACCUEIL ─────────────────────────────────────────────

function WelcomeInspector({ block, onSave }) {
  const [settings, setSettings] = useState(block.settings || {})
  const { modifie, marquerEnregistre } = useSuiviModifications(settings, block.id)
  const enregistrer = async () => { if (await onSave(block.id, { ...block.settings, ...settings })) marquerEnregistre() }
  const s = (k, v) => setSettings((p) => ({ ...p, [k]: v }))
  useEffect(() => { setSettings(block.settings || {}) }, [block.id])
  return (
    <div className={styles.inspectorBody}>
      <div className="form-group">
        <label className="form-label">Titre de la page</label>
        <input className="form-input" value={settings.title || ''} onChange={(e) => s('title', e.target.value)} placeholder="ex : Bienvenue dans cette étude" />
      </div>
      <div className="form-group">
        <label className="form-label">Contenu (notice d'information)</label>
        <RichEditor value={settings.content || ''} onChange={(html) => s('content', html)} />
      </div>
      <div className="form-group">
        <label className="form-label">Libellé du bouton de démarrage</label>
        <input className="form-input" value={settings.buttonLabel || 'Commencer'} onChange={(e) => s('buttonLabel', e.target.value)} />
      </div>

      <div style={{ borderTop: '1px solid var(--gray-200)', marginTop: 12, paddingTop: 12 }}>
        <label className="form-label">Bandeau de logos (laboratoire, partenaires)</label>
        <p style={{ fontSize: 11, color: 'var(--gray-400)', margin: '0 0 8px' }}>Ajoutez les logos de votre laboratoire et de vos partenaires. Ils seront affichés en haut de la page d'accueil et de fin.</p>
        {(settings.logos || []).map((logo, i) => (
          <div key={i} style={{ display: 'flex', gap: 6, marginBottom: 6, alignItems: 'center' }}>
            <MediaUrlField
              value={logo}
              onChange={(url) => {
                const logos = [...(settings.logos || [])]
                logos[i] = url
                s('logos', logos)
              }}
              accept="image/*"
              placeholder="URL ou uploader un logo"
            />
            <button type="button" className={styles.removeBtn} onClick={() => {
              const logos = (settings.logos || []).filter((_, j) => j !== i)
              s('logos', logos)
            }}>✕</button>
          </div>
        ))}
        <button type="button" className="btn btn-secondary btn-sm" style={{ marginTop: 4 }} onClick={() => s('logos', [...(settings.logos || []), ''])}>
          + Ajouter un logo
        </button>
        {(settings.logos || []).length > 0 && (
          <div style={{ marginTop: 10 }}>
            <label className="form-label">Hauteur des logos (px)</label>
            <input className="form-input" type="number" min={24} max={300} style={{ maxWidth: 120 }} value={settings.logoHeight ?? ''} onChange={(e) => s('logoHeight', e.target.value === '' ? null : Number(e.target.value))} onBlur={() => { if (!settings.logoHeight) s('logoHeight', 56) }} />
          </div>
        )}
      </div>

      <EtatEnregistrement modifie={modifie} style={{ marginTop: 12 }} />
      <button className="btn btn-primary" style={{ width: '100%' }} onClick={enregistrer}>Enregistrer</button>
    </div>
  )
}

// ─── INSPECTEUR INSTRUCTION ───────────────────────────────────────────────────

function InstructionInspector({ block, onSave }) {
  const [settings, setSettings] = useState(block.settings || {})
  const { modifie, marquerEnregistre } = useSuiviModifications(settings, block.id)
  const enregistrer = async () => { if (await onSave(block.id, { ...block.settings, ...settings })) marquerEnregistre() }
  const s = (k, v) => setSettings((p) => ({ ...p, [k]: v }))
  useEffect(() => { setSettings(block.settings || {}) }, [block.id])
  return (
    <div className={styles.inspectorBody}>
      <div className="form-group">
        <label className="form-label">Titre de la page</label>
        <input className="form-input" value={settings.title || ''} onChange={(e) => s('title', e.target.value)} placeholder="ex : Bienvenue" />
      </div>
      <div className="form-group">
        <label className="form-label">Contenu</label>
        <RichEditor value={settings.content || ''} onChange={(html) => s('content', html)} />
      </div>
      <div className="form-group">
        <label className="form-label">Libellé du bouton</label>
        <input className="form-input" value={settings.buttonLabel || 'Continuer'} onChange={(e) => s('buttonLabel', e.target.value)} />
      </div>
      <EtatEnregistrement modifie={modifie} />
      <button className="btn btn-primary" style={{ width: '100%' }} onClick={enregistrer}>Enregistrer</button>
    </div>
  )
}

// ─── INSPECTEUR DEBRIEFING ────────────────────────────────────────────────────

function DebriefingInspector({ block, onSave }) {
  const [settings, setSettings] = useState(block.settings || {})
  const { modifie, marquerEnregistre } = useSuiviModifications(settings, block.id)
  const enregistrer = async () => { if (await onSave(block.id, { ...block.settings, ...settings })) marquerEnregistre() }
  const s = (k, v) => setSettings((p) => ({ ...p, [k]: v }))
  useEffect(() => { setSettings(block.settings || {}) }, [block.id])
  return (
    <div className={styles.inspectorBody}>
      <div className="form-group">
        <label className="form-label">Titre</label>
        <input className="form-input" value={settings.title || 'Merci !'} onChange={(e) => s('title', e.target.value)} />
      </div>
      <div className="form-group">
        <label className="form-label">Contenu du debriefing</label>
        <RichEditor value={settings.content || ''} onChange={(html) => s('content', html)} />
      </div>
      <div className="form-group">
        <label className="form-label">URL de redirection (ex : Prolific)</label>
        <input className="form-input" value={settings.redirectUrl || ''} onChange={(e) => s('redirectUrl', e.target.value)} placeholder="https://app.prolific.com/submissions/complete?cc=XXXX" />
      </div>
      <div className={styles.toggleRow}>
        <label className={styles.toggleLabel}>
          Proposer d'imprimer la notice, le consentement et ce message
          <Tooltip text="Affiche un lien sous le bouton : le participant imprime ou enregistre en PDF les pages d'accueil et de consignes, le texte du consentement, puis ce message de fin. Tout se passe dans son navigateur, rien n'est envoyé." />
        </label>
        <Toggle value={settings.printNotice !== false} onChange={(v) => s('printNotice', v ? null : false)} />
      </div>

      <div style={{ borderTop: '1px solid var(--gray-200)', marginTop: 12, paddingTop: 12 }}>
        <label className="form-label">Bandeau de logos (laboratoire, partenaires)</label>
        <p style={{ fontSize: 11, color: 'var(--gray-400)', margin: '0 0 8px' }}>Les logos seront affichés en bas de la page de fin, comme sur la page d'accueil.</p>
        {(settings.logos || []).map((logo, i) => (
          <div key={i} style={{ display: 'flex', gap: 6, marginBottom: 6, alignItems: 'center' }}>
            <MediaUrlField
              value={logo}
              onChange={(url) => {
                const logos = [...(settings.logos || [])]
                logos[i] = url
                s('logos', logos)
              }}
              accept="image/*"
              placeholder="URL ou uploader un logo"
            />
            <button type="button" className={styles.removeBtn} onClick={() => {
              const logos = (settings.logos || []).filter((_, j) => j !== i)
              s('logos', logos)
            }}>✕</button>
          </div>
        ))}
        <button type="button" className="btn btn-secondary btn-sm" style={{ marginTop: 4 }} onClick={() => s('logos', [...(settings.logos || []), ''])}>
          + Ajouter un logo
        </button>
        {(settings.logos || []).length > 0 && (
          <div style={{ marginTop: 10 }}>
            <label className="form-label">Hauteur des logos (px)</label>
            <input className="form-input" type="number" min={24} max={300} style={{ maxWidth: 120 }} value={settings.logoHeight ?? ''} onChange={(e) => s('logoHeight', e.target.value === '' ? null : Number(e.target.value))} onBlur={() => { if (!settings.logoHeight) s('logoHeight', 56) }} />
          </div>
        )}
      </div>

      <EtatEnregistrement modifie={modifie} style={{ marginTop: 12 }} />
      <button className="btn btn-primary" style={{ width: '100%' }} onClick={enregistrer}>Enregistrer</button>
    </div>
  )
}

// ─── HELPER : coller plusieurs items via saut de ligne (issue #83, point 3) ──
// Composant réutilisable affiché à côté du bouton « Ajouter un item ».
// L'utilisateur·rice colle un texte (ex : préparé dans Word), chaque ligne
// non vide devient un nouvel item dans la liste. Gros gain de temps quand
// on a 10+ items à entrer à la suite (échelles, matrices…).
function PasteMultilineHelper({ label, onPaste }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean)

  const handleConfirm = () => {
    if (lines.length === 0) return
    onPaste(lines)
    setText('')
    setOpen(false)
  }

  if (!open) {
    return (
      <button
        type="button"
        className={styles.addBtn}
        onClick={() => setOpen(true)}
        style={{ marginLeft: 16, color: 'var(--gray-500)' }}
        title={`Coller un texte avec une ligne par ${label}`}
      >
        📋 Coller plusieurs {label}
      </button>
    )
  }

  return (
    <div style={{
      marginTop: 8,
      padding: 12,
      background: '#fafbff',
      border: '1px dashed var(--brand-border, #c7d2fe)',
      borderRadius: 6,
    }}>
      <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: '0 0 6px' }}>
        <strong>Coller plusieurs {label} d'un coup.</strong> Une ligne = un nouvel item.
        Les lignes vides sont ignorées. Les items créés s'ajoutent à la suite
        de ceux déjà présents.
      </p>
      <textarea
        autoFocus
        rows={6}
        className="form-input"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={`Item 1\nItem 2\nItem 3\n…`}
        style={{ fontSize: 13, fontFamily: 'monospace', resize: 'vertical', width: '100%' }}
      />
      <div style={{ display: 'flex', gap: 8, marginTop: 6, justifyContent: 'flex-end' }}>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => { setText(''); setOpen(false) }}
        >
          Annuler
        </button>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={lines.length === 0}
          onClick={handleConfirm}
        >
          Ajouter {lines.length > 0 && `(${lines.length})`}
        </button>
      </div>
    </div>
  )
}

// ─── FORMULAIRE QUESTION ──────────────────────────────────────────────────────

function QuestionForm({ blockId, question, onSave, onCancel, blockQuestions = [], blockRandomized = false, studyId, pendingSaveRef }) {
  const initChoices = question?.choices?.length
    ? question.choices
    : [{ code: '1', label: '' }, { code: '2', label: '' }, { code: '3', label: '' }]

  const initMatrix = question?.matrixItems?.length
    ? question.matrixItems
    : [{ code: 'item1', label: '', reversed: false, left: '', right: '' }]

  const [form, setForm] = useState(
    question
      ? { ...question, choices: initChoices, matrixItems: initMatrix }
      : { code: '', type: 'RADIO', text: '', required: true, randomize: false, settings: {}, choices: initChoices, matrixItems: initMatrix }
  )

  const setField   = (k, v) => setForm((p) => ({ ...p, [k]: v }))
  const setSetting = (k, v) => setForm((p) => ({ ...p, settings: { ...p.settings, [k]: v } }))

  // ── Tous les codes question de l'étude (pour les conditions d'affichage) ──
  const { data: studyData } = useQuery({
    queryKey: ['study', studyId],
    queryFn: async () => { const { data } = await api.get(`/api/studies/${studyId}`); return data },
    enabled: !!studyId,
  })
  const allQuestionCodes = useMemo(() => {
    const blocks = studyData?.study?.blocks || []
    return blocks
      .filter((b) => b.type === 'QUESTION')
      .flatMap((b) => (b.questions || []).map((q) => q.code))
      .filter(Boolean)
  }, [studyData])

  // Questions groupées par bloc (issue #143.15) : pour les sélecteurs de
  // question (condition d'affichage…), on affiche « bloc → ses questions »
  // plutôt qu'une liste à plat, plus lisible et sans ambiguïté quand plusieurs
  // questions partagent le même code.
  const questionsByBlock = useMemo(() => {
    const blocks = studyData?.study?.blocks || []
    return blocks
      .filter((b) => b.type === 'QUESTION')
      .map((b) => ({
        name: b.settings?.name || b.label || `Bloc ${(b.order ?? 0) + 1}`,
        codes: (b.questions || []).map((q) => q.code).filter(Boolean),
      }))
      .filter((g) => g.codes.length > 0)
  }, [studyData])

  // Sources possibles pour la reprise (items dynamiques d'un Classement / d'une
  // Matrice) : « Liste de mots », cases à cocher (choix cochés), glisser-déposer
  // (une catégorie). Un glisser-déposer qui reprend lui-même ses éléments n'est
  // pas proposé. Voir lib/reprise.js.
  const sourcesReprise = useMemo(() => {
    const blocks = studyData?.study?.blocks || []
    return blocks
      .filter((b) => b.type === 'QUESTION')
      .flatMap((b) => (b.questions || [])
        .filter((q) => TYPES_SOURCES[q.type] && q.code && q.id !== question?.id && !(q.type === 'DRAG_DROP' && q.settings?.itemsSource?.fromCode))
        .map((q) => ({ code: q.code, type: q.type, blockName: b.settings?.name || b.label || 'bloc', zones: q.settings?.zones || [] })))
  }, [studyData, question?.id])
  const sourceChoisie = sourcesReprise.find((s) => s.code === form.settings?.itemsSource?.fromCode)

  // Aperçu d'un code généré à partir du masque (# = chiffre aléatoire).
  const randomCodeExample = useMemo(() => {
    const m = form.settings?.mask || 'F##Y####'
    return m.replace(/#/g, () => String(Math.floor(Math.random() * 10)))
  }, [form.settings?.mask])

  // ── Avertissement non bloquant : code déjà utilisé dans un AUTRE bloc ──────
  // L'export sépare alors les colonnes par bloc (ex. P01_Banque_LegitFraud),
  // mais on le signale pour éviter les codes dupliqués involontaires.
  const crossBlockDupNames = useMemo(() => {
    const code = form.code?.trim()
    if (!code) return []
    const blocks = studyData?.study?.blocks || []
    return blocks
      .filter((b) => b.type === 'QUESTION' && b.id !== blockId)
      .filter((b) => (b.questions || []).some((q) => q.code === code))
      .map((b) => b.settings?.name || b.label || 'un autre bloc')
  }, [studyData, form.code, blockId])

  // ── Choix ──────────────────────────────────────────────────────────────────
  const addChoice    = ()         => setForm((p) => ({ ...p, choices: [...(p.choices||[]), { code: String((p.choices||[]).length+1), label:'', anchored:false }] }))
  const updateChoice = (i, f, v)  => setForm((p) => { const c=[...(p.choices||[])]; c[i]={...c[i],[f]:v}; return {...p,choices:c} })
  const removeChoice = async (i) => {
    const label = (form.choices || [])[i]?.label
    if (!(await confirmDelete({ title: 'Supprimer ce choix ?', what: label ? `le choix « ${label} »` : 'ce choix', detail: 'Il disparaîtra de la question à la prochaine sauvegarde.' }))) return
    setForm((p) => ({ ...p, choices:(p.choices||[]).filter((_,j)=>j!==i) }))
  }

  // ── Items matrice / sémantique ─────────────────────────────────────────────
  const addMatrixItem    = (d={}) => setForm((p) => ({ ...p, matrixItems:[...(p.matrixItems||[]), { code:`item${(p.matrixItems||[]).length+1}`, label:'', reversed:false, left:'', right:'', ...d }] }))
  const updateMatrixItem = (i, f, v) => setForm((p) => { const m=[...(p.matrixItems||[])]; m[i]={...m[i],[f]:v}; return {...p,matrixItems:m} })
  const removeMatrixItem = async (i) => {
    const label = (form.matrixItems || [])[i]?.label
    if (!(await confirmDelete({ title: 'Supprimer cette ligne ?', what: label ? `la ligne « ${label} »` : 'cette ligne', detail: 'Elle disparaîtra de la question à la prochaine sauvegarde.' }))) return
    setForm((p) => ({ ...p, matrixItems:(p.matrixItems||[]).filter((_,j)=>j!==i) }))
  }

  // ── Drag-and-drop pour réordonner choix et items (issue #83, point 5) ─────
  // Avant : pour changer l'ordre d'affichage d'un choix de réponse, il fallait
  // le supprimer et le recréer dans la bonne position. Maintenant : poignée
  // de glissement (⠿) à gauche de chaque ligne, on cliquer-glisse pour
  // réorganiser. Persistance immédiate dans le state local du form ; sera
  // sauvegardé quand l'utilisateur·rice cliquera « Enregistrer ».
  //
  // `dragKind` distingue choix vs items matrice (un seul drag actif à la fois).
  const [dragIdx, setDragIdx] = useState(null)
  const [dragOverIdx, setDragOverIdx] = useState(null)
  const [dragKind, setDragKind] = useState(null) // 'choice' | 'matrix'

  // Affichage conditionnel par item de matrice (issue #143.10) : index de la
  // ligne dont l'éditeur de condition est ouvert, + accès à settings.itemConditions.
  const [openMatrixCond, setOpenMatrixCond] = useState(null)
  const getItemCond = (code) => form.settings?.itemConditions?.[code] || null
  const setItemCond = (code, cond) => {
    const cur = { ...(form.settings?.itemConditions || {}) }
    if (cond && cond.sourceCode) cur[code] = cond
    else delete cur[code]
    setSetting('itemConditions', Object.keys(cur).length ? cur : undefined)
  }

  const reorderArray = (arr, fromIdx, toIdx) => {
    const out = [...arr]
    const [moved] = out.splice(fromIdx, 1)
    out.splice(toIdx, 0, moved)
    return out
  }

  const handleItemDragStart = (e, kind, idx) => {
    setDragKind(kind); setDragIdx(idx)
    e.dataTransfer.effectAllowed = 'move'
    // Image fantôme invisible (cf. pattern existant handleDragStart questions)
    const ghost = document.createElement('div')
    ghost.style.cssText = 'width:1px;height:1px;opacity:0;position:fixed;top:-100px'
    document.body.appendChild(ghost)
    e.dataTransfer.setDragImage(ghost, 0, 0)
    setTimeout(() => document.body.removeChild(ghost), 0)
  }

  const handleItemDragOver = (e, kind, idx) => {
    if (dragKind !== kind || dragIdx === null) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    if (idx !== dragIdx) setDragOverIdx(idx)
  }

  const handleItemDrop = (e, kind, idx) => {
    if (dragKind !== kind || dragIdx === null) {
      setDragIdx(null); setDragOverIdx(null); setDragKind(null)
      return
    }
    e.preventDefault()
    if (dragIdx !== idx) {
      if (kind === 'choice') {
        setForm((p) => ({ ...p, choices: reorderArray(p.choices || [], dragIdx, idx) }))
      } else if (kind === 'matrix') {
        setForm((p) => ({ ...p, matrixItems: reorderArray(p.matrixItems || [], dragIdx, idx) }))
      }
    }
    setDragIdx(null); setDragOverIdx(null); setDragKind(null)
  }

  const handleItemDragEnd = () => {
    setDragIdx(null); setDragOverIdx(null); setDragKind(null)
  }

  // Poignée de glissement réutilisable. Seul cet élément est draggable (pas la
  // ligne entière) pour ne pas gêner la sélection de texte dans les inputs.
  //
  // IMPORTANT : c'est une simple fonction de rendu, PAS un composant imbriqué
  // (`const DragHandle = () => …` puis `<DragHandle/>`). Un composant défini
  // dans le corps de QuestionForm change d'identité à chaque render : pendant
  // un glissement, setDragOverIdx déclenche un re-render → React démontait/
  // remontait la poignée en plein drag → sélection perdue, ligne restant en
  // gris (issue #143, point 4). En inlinant la balise, il n'y a plus de
  // remontage et le drag reste stable.
  const renderDragHandle = (kind, idx) => (
    <span
      draggable
      onDragStart={(e) => handleItemDragStart(e, kind, idx)}
      onDragEnd={handleItemDragEnd}
      title="Glisser pour réorganiser"
      style={{
        cursor: 'grab',
        fontSize: 14,
        color: 'var(--gray-400)',
        userSelect: 'none',
        padding: '0 6px',
        lineHeight: 1,
      }}
      aria-label="Réorganiser"
    >
      ⠿
    </span>
  )

  // ── Labels colonnes matrice ────────────────────────────────────────────────
  const getColumnLabels = useCallback(() => {
    const cols = Number(form.settings?.columns) || 5
    const existing = form.settings?.columnLabels || []
    return Array.from({ length: cols }, (_, i) => existing[i] || '')
  }, [form.settings?.columns, form.settings?.columnLabels])

  const updateColumnLabel = (i, val) => {
    const labels = getColumnLabels(); labels[i] = val; setSetting('columnLabels', labels)
  }

  // ── Zones (DRAG_DROP) ──────────────────────────────────────────────────────
  const addZone    = ()        => setSetting('zones', [...(form.settings?.zones||[]), { code:`zone${(form.settings?.zones||[]).length+1}`, label:'' }])
  const updateZone = (i, f, v) => { const z=[...(form.settings?.zones||[])]; z[i]={...z[i],[f]:v}; setSetting('zones',z) }
  const removeZone = async (i) => {
    const label = (form.settings?.zones || [])[i]?.label
    if (label && !(await confirmDelete({ title: 'Supprimer cette zone ?', what: `la zone « ${label} »`, detail: 'Elle disparaîtra de la question à la prochaine sauvegarde.' }))) return
    setSetting('zones', (form.settings?.zones||[]).filter((_,j)=>j!==i))
  }

  // ── Drapeaux de type ───────────────────────────────────────────────────────
  const t = form.type
  const isDisplayType  = NO_CODE_TYPES.includes(t)
  const needsChoices   = ['RADIO','SELECT','BUTTON_GROUP','MEDIA_RADIO','RADIO_COMMENT','CHECKBOX','MEDIA_CHECKBOX','CHECKBOX_COMMENT','RANKING','CONSTANT_SUM','DRAG_DROP','DRILL_DOWN'].includes(t)
  const hasMedia       = ['MEDIA_RADIO','MEDIA_CHECKBOX'].includes(t)
  const hasComment     = ['RADIO_COMMENT','CHECKBOX_COMMENT'].includes(t)
  const isLikert       = t === 'LIKERT'
  const isMatrix       = t === 'MATRIX'
  const isSlider       = t === 'SLIDER'
  const isSemanticDiff = t === 'SEMANTIC_DIFF'
  const isSideBySide   = t === 'SIDE_BY_SIDE'
  const isConstantSum  = t === 'CONSTANT_SUM'
  const isText         = t === 'TEXT'
  const isInputDemand  = t === 'INPUT_DEMAND'
  const isFillBlank    = t === 'FILL_BLANK'
  const isWordList     = t === 'WORD_LIST'
  const isRanking      = t === 'RANKING'
  // Classement/Matrice reprenant les mots d'une « Liste de mots » précédente.
  const useDynamicItems = (isRanking || t === 'MATRIX') && !!form.settings?.itemsSource?.fromCode
  const isNumeric      = t === 'NUMERIC'
  const isEquation     = t === 'EQUATION'
  const isComputed     = t === 'COMPUTED'
  const isDisplay      = t === 'DISPLAY'
  const isImage        = t === 'IMAGE'
  const isAudio        = t === 'AUDIO'
  const isVideo        = t === 'VIDEO'
  const isDate         = t === 'DATE'
  const isFileUpload   = t === 'FILE_UPLOAD'
  const isTiming       = t === 'TIMING'
  const isHotspot      = t === 'HOTSPOT'
  const isDragDrop     = t === 'DRAG_DROP'
  const isDropWord     = t === 'DROP_WORD'
  const isHighlight    = t === 'HIGHLIGHT'
  const isMetaInfo     = t === 'META_INFO'
  const isRandomCode   = t === 'RANDOM_CODE'
  const isPageBreak    = t === 'PAGE_BREAK'
  const isConsent      = t === 'CONSENT'
  const isButtonGroup  = t === 'BUTTON_GROUP'
  const isDrillDown    = t === 'DRILL_DOWN'
  const noInteraction  = isTiming || isMetaInfo || isPageBreak
  // TIMING, META_INFO et SAUT DE PAGE n'ont pas de code générique en haut.
  const hideTopCode    = isTiming || isMetaInfo || isPageBreak

  // ── Validation : code unique dans le bloc (actif si code renseigné) ────────
  const isDuplicateCode = !!form.code && !hideTopCode && blockQuestions.some(
    (q) => q.code === form.code && q.id !== question?.id
  )

  // ── Validation des champs requis (issue #83, point 2) ──────────────────────
  // Avant le fix : la modal se fermait et perdait toutes les saisies si un
  // champ obligatoire manquait (le backend renvoyait juste « Données invalides »
  // dans un toast). Maintenant : on valide côté client AVANT de soumettre,
  // on garde la modal ouverte et on indique précisément les champs à corriger.
  const [errors, setErrors] = useState({})

  const validate = () => {
    const errs = {}
    // Type est toujours requis (devrait être impossible à vider via l'UI mais
    // on garde la check par sécurité)
    if (!form.type) errs.type = 'Type de question requis'
    // Code : requis sauf pour les types qui s'en passent (DISPLAY, IMAGE,
    // AUDIO, VIDEO, TIMING, META_INFO). isDisplayType couvre déjà ces cas.
    // hideTopCode masque le champ pour TIMING et META_INFO (qui ont leur
    // propre champ code plus bas), donc on ne valide pas le top code pour eux.
    if (!hideTopCode && !isDisplayType && !form.code?.trim()) {
      errs.code = 'Code requis'
    }
    if (isDuplicateCode) {
      errs.code = 'Code déjà utilisé dans ce bloc — choisissez un code unique'
    }
    // Texte de la question : requis sauf pour les types média et noInteraction.
    // La condition d'affichage du champ est : !isImage && !isAudio && !isVideo
    // && !isTiming && !isMetaInfo (ligne 512). On reprend exactement la même
    // pour rester cohérent.
    if (!isImage && !isAudio && !isVideo && !isTiming && !isMetaInfo && !isPageBreak) {
      const textPlain = String(form.text || '').replace(/<[^>]+>/g, '').trim()
      if (!textPlain) {
        errs.text = isDisplay ? 'Contenu à afficher requis' : 'Texte de la question requis'
      }
    }
    // Choix : pour les types à choix, exiger au moins un choix avec un libellé
    // non vide. Sans cette check, on peut créer une question RADIO vide.
    // Un choix sans libellé mais avec un média compte aussi : une échelle en
    // images n'a pas de texte.
    if (needsChoices && !useDynamicItems) {
      const labeledCount = (form.choices || []).filter(c => c.label?.trim() || c.mediaUrl).length
      if (labeledCount < 1) {
        errs.choices = 'Au moins un choix avec un libellé ou un média est requis'
      }
    }
    return errs
  }

  // Wrapper appelé par le bouton « Enregistrer / Ajouter ». Valide d'abord,
  // soumet seulement si tout est OK. Si erreurs : remonte en haut pour
  // afficher le bandeau d'alerte.
  const handleSubmit = () => {
    const errs = validate()
    setErrors(errs)
    if (Object.keys(errs).length > 0) {
      // Scroll en haut de la modal pour révéler le bandeau d'erreur
      formulaireRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
      return
    }
    onSave(blockId, form, question?.id)
  }

  // Quand l'utilisateur·rice modifie un champ qui était en erreur, on retire
  // l'erreur correspondante (feedback immédiat de la correction).
  useEffect(() => {
    if (Object.keys(errors).length === 0) return
    const newErrs = { ...errors }
    let changed = false
    if (newErrs.code && form.code?.trim() && !isDuplicateCode) { delete newErrs.code; changed = true }
    if (newErrs.text) {
      const textPlain = String(form.text || '').replace(/<[^>]+>/g, '').trim()
      if (textPlain) { delete newErrs.text; changed = true }
    }
    if (newErrs.choices) {
      const labeledCount = (form.choices || []).filter(c => c.label?.trim() || c.mediaUrl).length
      if (labeledCount >= 1) { delete newErrs.choices; changed = true }
    }
    if (changed) setErrors(newErrs)
  }, [form, isDuplicateCode])

  // ── Enregistrement d'une fonction de sauvegarde appelable de l'extérieur ──
  // Permet au bouton « Prévisualiser le bloc » du parent (BlockInspector) de
  // déclencher le save automatiquement avant d'ouvrir la prévisualisation,
  // évitant que l'onglet de prévisualisation montre une version antérieure
  // aux modifications en cours.
  const formRef = useRef(form)
  const isDuplicateRef = useRef(isDuplicateCode)
  useEffect(() => { formRef.current = form }, [form])
  useEffect(() => { isDuplicateRef.current = isDuplicateCode }, [isDuplicateCode])
  useEffect(() => {
    if (!pendingSaveRef) return
    pendingSaveRef.current = {
      save: async () => {
        if (isDuplicateRef.current) return
        await onSave(blockId, formRef.current, question?.id)
      },
    }
    return () => { pendingSaveRef.current = null }
  }, [pendingSaveRef, blockId, question?.id, onSave])

  const colCount = Number(form.settings?.columns) || 5

  // Modifications non enregistrées (voir lib/suiviModifications.js).
  const { modifie } = useSuiviModifications(form)
  const quitter = async () => {
    if (modifie && !(await confirmDelete({
      title: 'Quitter sans enregistrer ?',
      message: 'Les modifications de cette question ne sont pas enregistrées : elles seront perdues.',
      detail: 'Cliquez sur « Annuler » pour revenir au formulaire, puis sur « Enregistrer ».',
      confirmLabel: 'Quitter sans enregistrer',
      ton: 'attention',
    }))) return
    onCancel()
  }

  // Le formulaire défile avec la page entière (voir builder.module.css) : à
  // l'ouverture, on l'amène en haut de l'écran pour lui donner toute la hauteur.
  const formulaireRef = useRef(null)
  useEffect(() => {
    formulaireRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
  }, [])

  return (
    <div className={styles.questionForm} ref={formulaireRef} data-edition-question>
      <div className={styles.questionFormHeader}>
        <h4 className={styles.questionFormTitle}>{question ? 'Modifier' : 'Nouvel élément'}</h4>
        <button className={styles.cancelBtn} onClick={quitter} title="Fermer">✕</button>
      </div>

      {/* Bandeau d'alerte récapitulatif quand des champs sont en erreur
          (issue #83, point 2). Le bandeau pointe vers les champs en rouge
          ci-dessous pour aider à les retrouver dans une longue modal. */}
      {Object.keys(errors).length > 0 && (
        <div style={{
          margin: '0 16px 12px',
          padding: '10px 14px',
          background: '#fef2f2',
          border: '1px solid #fecaca',
          borderRadius: 8,
          fontSize: 13,
          color: '#b91c1c',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
        }}>
          <span style={{ fontSize: 16 }}>⚠</span>
          <span><strong>Veuillez corriger les champs en rouge ci-dessous</strong> avant d'enregistrer.</span>
        </div>
      )}

      <div className={styles.questionFormBody}>

        {/* ── TYPE ─────────────────────────────────────────────────────────── */}
        <div className="form-group">
          <label className="form-label">Type</label>
          <select
            className="form-input"
            value={form.type}
            onChange={(e) => {
              const type = e.target.value
              // Nouvelle question IMAGE : zoom désactivé par défaut. Les questions
              // IMAGE existantes n'ont pas ce réglage et gardent le zoom (rétrocompatibilité).
              setForm((p) => ({
                ...p,
                type,
                settings: type === 'IMAGE' && p.type !== 'IMAGE' && p.settings?.zoom === undefined
                  ? { ...p.settings, zoom: false }
                  : p.settings,
              }))
            }}
          >
            {QUESTION_GROUPS.map((g) => (
              <optgroup key={g.label} label={g.label}>
                {g.types.map((qt) => <option key={qt.value} value={qt.value}>{qt.label}</option>)}
              </optgroup>
            ))}
          </select>
        </div>

        {/* ── DESCRIPTION DU TYPE ─────────────────────────────────────────── */}
        {TYPE_DESCRIPTIONS[form.type] && (
          <div className={styles.typeDesc}>{TYPE_DESCRIPTIONS[form.type]}</div>
        )}

        {/* ── CODE ─────────────────────────────────────────────────────────── */}
        {!hideTopCode && (
          <div className="form-group">
            <label className="form-label">
              Code {isDisplayType ? <span style={{ fontWeight: 400, color: 'var(--gray-400)' }}>(optionnel)</span> : ''}
              {' '}<Tooltip text={isDisplayType ? "Identifiant de cet élément — utile pour le repérer dans le constructeur. Aucune donnée collectée." : "Identifiant dans le fichier de données (ex: Q1, ATT_CC_1)"} />
            </label>
            <input
              className="form-input"
              style={(isDuplicateCode || errors.code) ? { borderColor: 'var(--red)' } : {}}
              value={form.code || ''}
              onChange={(e) => setField('code', e.target.value)}
              placeholder={isDisplayType ? 'ex: IMG_intro' : 'ex: Q1'}
            />
            {/* Affiche soit l'erreur de doublon (legacy, prioritaire car
                immédiate à la saisie), soit l'erreur de validation déclenchée
                à la soumission (issue #83 point 2). */}
            {isDuplicateCode ? (
              <span style={{ fontSize: 12, color: 'var(--red)', marginTop: 4, display: 'block' }}>
                Ce code est déjà utilisé dans ce bloc — choisissez un code unique.
              </span>
            ) : errors.code && (
              <span style={{ fontSize: 12, color: 'var(--red)', marginTop: 4, display: 'block' }}>
                ⚠ {errors.code}
              </span>
            )}
            {/* Avertissement non bloquant : même code dans un autre bloc.
                L'export sépare les colonnes par bloc, mais c'est souvent
                involontaire (bloc dupliqué) → on le signale. */}
            {!isDuplicateCode && crossBlockDupNames.length > 0 && (
              <span style={{ fontSize: 12, color: 'var(--amber-700, #b45309)', marginTop: 4, display: 'block' }}>
                ⚠ Ce code est aussi utilisé dans&nbsp;: {crossBlockDupNames.join(', ')}.
                Dans l&apos;export, les colonnes seront préfixées par le nom du bloc
                (ex.&nbsp;{`${(form.code || 'Code').trim()}`} → {`Bloc_${(form.code || 'Code').trim()}`}).
                Mettez un code unique si ce n&apos;est pas voulu.
              </span>
            )}
          </div>
        )}

        {/* ── TEXTE / CONSIGNE ─────────────────────────────────────────────── */}
        {!isImage && !isAudio && !isVideo && !isTiming && !isMetaInfo && !isPageBreak && (
          <div className="form-group">
            <label className="form-label">
              {isDisplay ? 'Contenu affiché' : isDragDrop || isDropWord || isHighlight || isFillBlank ? 'Consigne / instruction' : 'Texte de la question'}
              {/* Astuce piping (issue #143) : affichée uniquement quand il existe
                  une AUTRE question dont on pourrait réafficher la réponse. Un 💡
                  discret au survol, plutôt qu'une phrase permanente sous chaque
                  champ (💡 = astuce ; à distinguer du ⓘ = info sur le champ). */}
              {allQuestionCodes.filter((c) => c !== form.code).length > 0 && (
                <span
                  title={'Astuce : réafficher une réponse précédente — insérez ${code} dans le texte (ex. ${' + allQuestionCodes.find((c) => c !== form.code) + '}).'}
                  style={{ marginLeft: 6, cursor: 'help' }}
                >💡</span>
              )}
            </label>
            {/* Wrapper qui prend un contour rouge si erreur (issue #83 point 2).
                RichEditor n'a pas d'API « invalid » donc on encadre son
                container externe. */}
            <div style={errors.text ? { borderRadius: 6, border: '1px solid var(--red)' } : {}}>
              <RichEditor
                value={form.text || ''}
                onChange={(v) => setField('text', v)}
                compact={!isDisplay}
              />
            </div>
            {errors.text && (
              <span style={{ fontSize: 12, color: 'var(--red)', marginTop: 4, display: 'block' }}>
                ⚠ {errors.text}
              </span>
            )}
          </div>
        )}

        {/* ── TEXTE DE TRAVAIL (HIGHLIGHT / FILL_BLANK) ────────────────────── */}
        {(isHighlight || isFillBlank) && (
          <div className="form-group">
            <label className="form-label">
              {isHighlight ? 'Texte à surligner' : 'Phrase avec trous'}
            </label>
            <textarea
              className="form-input"
              rows={8}
              value={form.settings?.passage || ''}
              onChange={(e) => setSetting('passage', e.target.value)}
              placeholder={isHighlight
                ? 'Collez ici le texte sur lequel les participants doivent travailler…'
                : 'ex : Le [BLANK] se couche sur Nice. Les palmiers sont [BLANK] et grands.'}
              style={{ resize: 'vertical', minHeight: 140 }}
            />
            {isFillBlank && (
              <p style={{ fontSize: 11.5, color: 'var(--gray-400)', marginTop: 4 }}>
                Utilisez <strong>[BLANK]</strong> pour indiquer chaque trou à compléter.
              </p>
            )}
          </div>
        )}

        {/* ── Note affichage sans collecte ─────────────────────────────────── */}
        {DISPLAY_ONLY_TYPES.includes(t) && (
          <div className={styles.infoBox}>Élément d'affichage — aucune donnée collectée.</div>
        )}

        {/* ── Réponse obligatoire : déplacé vers la section Paramètres en bas */}

        {/* ═══════════════════════════════════════════════════════════════════
            CHOIX (radio, select, checkbox, ranking, drag drop, somme constante)
        ═════════════════════════════════════════════════════════════════════ */}
        {/* ── Reprise d'une réponse précédente (items dynamiques) ─────────────── */}
        {(isRanking || isMatrix) && (
          <div className="form-group">
            <label className="form-label">
              Source des {isMatrix ? 'lignes' : 'éléments'}
              <Tooltip text="Par défaut, vous définissez les éléments à la main. Ou reprenez la réponse donnée à une question précédente : les mots d'une « Liste de mots », les choix cochés d'une question à cases à cocher, ou les éléments rangés dans une catégorie d'un glisser-déposer. Le·la participant·e classe ou juge alors ses propres éléments." />
            </label>
            <div className={styles.toggleRow} style={{ marginBottom: 8 }}>
              <Toggle
                value={useDynamicItems}
                onChange={(v) => {
                  if (v) {
                    const first = sourcesReprise[0]
                    setSetting('itemsSource', first ? { fromCode: first.code, ...(first.type === 'DRAG_DROP' && first.zones[0] ? { zone: first.zones[0].code } : {}) } : { fromCode: '' })
                  } else {
                    setSetting('itemsSource', undefined)
                  }
                }}
              />
              <span style={{ fontSize: 12, color: 'var(--gray-500)', marginLeft: 8 }}>
                Reprendre les réponses d&apos;une question précédente
              </span>
            </div>
            {useDynamicItems && (
              sourcesReprise.length > 0 ? (
                <>
                  <select
                    className="form-input"
                    value={form.settings?.itemsSource?.fromCode || ''}
                    onChange={(e) => {
                      const s = sourcesReprise.find((x) => x.code === e.target.value)
                      setSetting('itemsSource', { fromCode: e.target.value, ...(s?.type === 'DRAG_DROP' && s.zones[0] ? { zone: s.zones[0].code } : {}) })
                    }}
                  >
                    {sourcesReprise.map((s) => (
                      <option key={s.code} value={s.code}>{TYPES_SOURCES[s.type]} · {s.blockName} · {s.code}</option>
                    ))}
                  </select>
                  {sourceChoisie?.type === 'DRAG_DROP' && (
                    <>
                      <label className="form-label" style={{ marginTop: 8 }}>Catégorie</label>
                      <select
                        className="form-input"
                        value={form.settings?.itemsSource?.zone || ''}
                        onChange={(e) => setSetting('itemsSource', { fromCode: sourceChoisie.code, zone: e.target.value })}
                      >
                        {sourceChoisie.zones.map((z) => (
                          <option key={z.code} value={z.code}>{z.label || z.code}</option>
                        ))}
                      </select>
                    </>
                  )}
                  <span style={{ fontSize: 12, color: 'var(--gray-500)', marginTop: 6, display: 'block' }}>
                    {sourceChoisie?.type === 'DRAG_DROP' ? 'Reprend les éléments rangés dans cette catégorie.'
                      : sourceChoisie && sourceChoisie.type !== 'WORD_LIST' ? 'Reprend les choix cochés.'
                        : `${isMatrix ? 'Une ligne' : 'Un élément'} par mot saisi.`}
                    {' '}Placez cette question <strong>après</strong> la question source (dans un bloc suivant).
                  </span>
                </>
              ) : (
                <span style={{ fontSize: 12, color: 'var(--red)', display: 'block' }}>
                  ⚠ Aucune question source dans l&apos;étude (Liste de mots, Cases à cocher ou Glisser-déposer). Créez-en une d&apos;abord.
                </span>
              )
            )}
          </div>
        )}

        {needsChoices && !useDynamicItems && (
          <div className="form-group">
            <label className="form-label">
              {isDragDrop ? 'Éléments à déplacer' : isConstantSum ? 'Options à répartir' : 'Modalités de réponse'}
              {!isDrillDown && <Tooltip text="Code : identifiant dans le CSV. Ancré : la modalité reste en dernière position même avec la randomisation." />}
            </label>
            {/* Message d'erreur si aucun choix avec libellé (issue #83 point 2).
                Affiché au-dessus de la liste pour être visible avant que
                l'utilisateur·rice scrolle dans une longue liste. */}
            {errors.choices && (
              <div style={{
                fontSize: 12,
                color: 'var(--red)',
                marginBottom: 6,
                padding: '6px 10px',
                background: '#fef2f2',
                border: '1px solid #fecaca',
                borderRadius: 4,
              }}>
                ⚠ {errors.choices}
              </div>
            )}
            <div className={styles.choicesList}>
              <div className={styles.choiceHeader}>
                <span className={styles.choiceHeaderCode}>Code</span>
                <span style={{flex:1}}>Libellé</span>
                {hasMedia && <span style={{width:90,fontSize:11,color:'var(--gray-400)'}}>Média</span>}
                {!isDragDrop && !isConstantSum && <span style={{width:50,textAlign:'center',fontSize:11,color:'var(--gray-400)'}}>Ancré</span>}
                <span style={{width:24}}/>
              </div>
              {(form.choices||[]).map((c, i) => (
                <div key={i}>
                  <div
                    className={styles.choiceRow}
                    onDragOver={(e) => handleItemDragOver(e, 'choice', i)}
                    onDrop={(e) => handleItemDrop(e, 'choice', i)}
                    style={dragKind === 'choice' && dragOverIdx === i
                      ? { boxShadow: 'inset 0 2px 0 var(--brand)' }
                      : dragKind === 'choice' && dragIdx === i
                      ? { opacity: 0.5 }
                      : {}}
                  >
                    {renderDragHandle('choice', i)}
                    <input className={`form-input ${styles.choiceCode}`} value={c.code} onChange={(e) => updateChoice(i,'code',e.target.value)} placeholder="Code" />
                    <ChampLibelle className={`form-input ${styles.choiceLabel}`} value={c.label} onChange={(e) => updateChoice(i,'label',e.target.value)} placeholder="Libellé" />
                    {hasMedia && (
                      <select className="form-input" style={{width:90,fontSize:12,padding:'6px 4px'}} value={c.mediaType||''} onChange={(e) => updateChoice(i,'mediaType',e.target.value)}>
                        <option value="">Aucun</option>
                        <option value="image">Image</option>
                        <option value="audio">Audio</option>
                        <option value="video">Vidéo</option>
                      </select>
                    )}
                    {!isDragDrop && !isConstantSum && (
                      <div style={{width:50,display:'flex',justifyContent:'center'}}>
                        <Toggle value={!!c.anchored} onChange={(v) => updateChoice(i,'anchored',v)} />
                      </div>
                    )}
                    <button className={styles.removeBtn} onClick={() => removeChoice(i)}>✕</button>
                  </div>
                  {hasMedia && c.mediaType && (
                    <div style={{marginLeft:8,marginBottom:6}}>
                      <MediaUrlField
                        value={c.mediaUrl||''}
                        onChange={(url) => updateChoice(i,'mediaUrl',url)}
                        accept={c.mediaType === 'image' ? 'image/*' : c.mediaType === 'audio' ? 'audio/*' : 'video/*'}
                        placeholder={`URL ${c.mediaType === 'image' ? "de l'image" : c.mediaType === 'audio' ? "du fichier audio" : "de la vidéo"}`}
                      />
                    </div>
                  )}
                </div>
              ))}
              {!isConstantSum && (
                <div className={styles.toggleRow} style={{marginTop:4}}>
                  <label className={styles.toggleLabel}>Randomiser l'ordre des choix <Tooltip text="L'ordre des choix (radio, cases à cocher, etc.) est mélangé pour chaque participant·e. Les choix ancrés restent en place." /></label>
                  <Toggle value={form.randomize} onChange={(v) => setField('randomize',v)} />
                </div>
              )}
              <div>
                <button className={styles.addBtn} onClick={addChoice}>+ Ajouter une modalité</button>
                {/* Coller plusieurs modalités d'un coup (issue #83, point 3) */}
                <PasteMultilineHelper
                  label="modalités"
                  onPaste={(lines) => {
                    setForm((p) => ({
                      ...p,
                      choices: [
                        ...(p.choices || []),
                        ...lines.map((label, i) => ({
                          code: String((p.choices?.length || 0) + i + 1),
                          label,
                          anchored: false,
                        })),
                      ],
                    }))
                  }}
                />
              </div>
            </div>
          </div>
        )}

        {/* ── Choix avec médias : taille des images et zoom ───────────────────
            Sans réglage (questions existantes) : moyenne (200 px de haut, le
            comportement d'origine) et pas de zoom. */}
        {hasMedia && (
          <>
            <div className="form-group">
              <label className="form-label">
                Taille des images
                <Tooltip text="Hauteur maximale des images des choix (toutes les images de la question). Une image n'est jamais plus large que l'écran du participant. « Taille réelle » affiche chaque fichier à sa taille d'origine. Ne concerne pas l'audio ni la vidéo." />
              </label>
              <select className="form-input" style={{ maxWidth: 280 }} value={form.settings?.imageSize || 'medium'} onChange={(e) => setSetting('imageSize', e.target.value)}>
                <option value="small">Petite (120 px de haut)</option>
                <option value="medium">Moyenne (200 px)</option>
                <option value="large">Grande (360 px)</option>
                <option value="natural">Taille réelle du fichier</option>
              </select>
            </div>
            <div className={styles.toggleRow}>
              <label className={styles.toggleLabel}>
                Autoriser l&apos;agrandissement (zoom)
                <Tooltip text="Une loupe 🔍 apparaît dans le coin des images réduites : le participant clique dessus pour voir l'image à sa taille réelle. Cliquer sur l'image elle-même sélectionne toujours le choix. Désactivé par défaut." />
              </label>
              <Toggle value={form.settings?.zoom === true} onChange={(v) => setSetting('zoom', v)} />
            </div>
            {/* Choix unique avec médias : disposition en ligne, pour une échelle
                en images (settings.choiceLayout = 'row'). */}
            {form.type === 'MEDIA_RADIO' && (
              <div className={styles.toggleRow}>
                <label className={styles.toggleLabel}>
                  Afficher les choix sur une seule ligne
                  <Tooltip text="Les choix sont placés côte à côte, chaque image au-dessus de son bouton : pratique pour une échelle en images. Pour une échelle sans texte, laissez les libellés vides. Avec beaucoup de choix, les images sont petites sur téléphone." />
                </label>
                <Toggle value={form.settings?.choiceLayout === 'row'} onChange={(v) => setSetting('choiceLayout', v ? 'row' : undefined)} />
              </div>
            )}
          </>
        )}

        {/* ── Somme constante : total ───────────────────────────────────────── */}
        {isConstantSum && (
          <>
            <div className="form-group">
              <label className="form-label">Total à distribuer</label>
              <input className="form-input" type="number" min={1} style={{width:120}} value={form.settings?.total ?? 100} onChange={(e) => setSetting('total', Number(e.target.value))} />
            </div>
            <div className="form-group">
              <div className={styles.toggleRow}>
                <Toggle value={!!form.settings?.enforceTotal} onChange={(v) => setSetting('enforceTotal', v)} />
                <span style={{ fontSize: 12, color: 'var(--gray-600)', marginLeft: 8 }}>
                  Imposer le total exact
                  <Tooltip text="Si activé, le participant ne peut pas continuer tant que la somme distribuée n'est pas EXACTEMENT égale au total (ex. 100). Sinon, toute distribution partielle est acceptée." />
                </span>
              </div>
            </div>
          </>
        )}

        {/* ── Button group : taille ─────────────────────────────────────────── */}
        {isButtonGroup && (
          <div className="form-group">
            <label className="form-label">Taille des boutons</label>
            <select className="form-input" style={{width:160}} value={form.settings?.size||'md'} onChange={(e) => setSetting('size',e.target.value)}>
              <option value="sm">Petit (sm)</option>
              <option value="md">Moyen (md)</option>
              <option value="lg">Grand (lg)</option>
            </select>
          </div>
        )}

        {/* ── Avec commentaire ─────────────────────────────────────────────── */}
        {hasComment && (
          <div className="form-group">
            <label className="form-label">Libellé du champ commentaire <Tooltip text="Un champ texte libre est ajouté après les choix avec ce libellé." /></label>
            <input className="form-input" value={form.settings?.commentLabel||'Commentaire (facultatif)'} onChange={(e) => setSetting('commentLabel',e.target.value)} />
          </div>
        )}

        {/* ── Cases à cocher : nombre de réponses minimum / maximum ──────────── */}
        {['CHECKBOX', 'MEDIA_CHECKBOX', 'CHECKBOX_COMMENT'].includes(t) && (
          <div className={styles.twoCol}>
            <div className="form-group">
              <label className="form-label">
                Minimum de réponses
                <Tooltip text="Facultatif. Dès qu'elle coche une case, la personne doit en cocher au moins ce nombre pour continuer. Laissez vide pour aucun minimum." />
              </label>
              <input
                className="form-input"
                type="number"
                min={1}
                value={form.settings?.minChoices ?? ''}
                onChange={(e) => setSetting('minChoices', e.target.value === '' ? '' : Number(e.target.value))}
                placeholder="aucun"
                style={{ width: 120 }}
              />
            </div>
            <div className="form-group">
              <label className="form-label">
                Maximum de réponses
                <Tooltip text="Facultatif. Une fois ce nombre atteint, les autres cases sont grisées. Laissez vide pour aucun maximum." />
              </label>
              <input
                className="form-input"
                type="number"
                min={1}
                value={form.settings?.maxChoices ?? ''}
                onChange={(e) => setSetting('maxChoices', e.target.value === '' ? '' : Number(e.target.value))}
                placeholder="aucun"
                style={{ width: 120 }}
              />
            </div>
            {Number(form.settings?.minChoices) > 0 && Number(form.settings?.maxChoices) > 0 && Number(form.settings.maxChoices) < Number(form.settings.minChoices) && (
              <span style={{ fontSize: 12, color: 'var(--red)', gridColumn: '1 / -1' }}>⚠ Le maximum est inférieur au minimum : il sera ignoré.</span>
            )}
          </div>
        )}

        {/* ── Drill down : sous-niveaux ─────────────────────────────────────── */}
        {isDrillDown && (form.choices||[]).length > 0 && (
          <div className="form-group">
            <label className="form-label">
              Sous-niveaux (niveau 2)
              <span style={{ fontWeight: 400, color: 'var(--gray-400)', marginLeft: 6, fontSize: 12 }}>
                — pour chaque modalité de niveau 1
              </span>
            </label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {(form.choices||[]).map((c) => {
                const subs = form.settings?.subChoices?.[c.code] || []
                const addSub = () => {
                  const current = form.settings?.subChoices || {}
                  const arr = [...(current[c.code] || [])]
                  arr.push({ code: `${c.code}_${arr.length + 1}`, label: '' })
                  setSetting('subChoices', { ...current, [c.code]: arr })
                }
                const updateSub = (i, field, val) => {
                  const current = form.settings?.subChoices || {}
                  const arr = [...(current[c.code] || [])]
                  arr[i] = { ...arr[i], [field]: val }
                  setSetting('subChoices', { ...current, [c.code]: arr })
                }
                const removeSub = async (i) => {
                  const current = form.settings?.subChoices || {}
                  const label = (current[c.code] || [])[i]?.label
                  if (label && !(await confirmDelete({ title: 'Supprimer ce sous-choix ?', what: `le sous-choix « ${label} »`, detail: 'Il disparaîtra de la question à la prochaine sauvegarde.' }))) return
                  const arr = (current[c.code] || []).filter((_, j) => j !== i)
                  setSetting('subChoices', { ...current, [c.code]: arr })
                }
                return (
                  <div key={c.code} className={styles.drillSubGroup}>
                    <div className={styles.drillSubGroupLabel}>
                      <svg width="11" height="11" viewBox="0 0 12 12" fill="none" style={{ marginRight: 4 }}>
                        <path d="M2 2h4v4M6 6l4 4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
                      </svg>
                      {c.label || c.code || '…'}
                    </div>
                    {subs.map((s, i) => (
                      <div key={i} className={styles.choiceRow} style={{ marginLeft: 12 }}>
                        <input
                          className={`form-input ${styles.choiceCode}`}
                          value={s.code}
                          onChange={(e) => updateSub(i, 'code', e.target.value)}
                          placeholder="Code"
                        />
                        <ChampLibelle
                          className={`form-input ${styles.choiceLabel}`}
                          value={s.label}
                          onChange={(e) => updateSub(i, 'label', e.target.value)}
                          placeholder="Libellé du sous-choix"
                        />
                        <button className={styles.removeBtn} onClick={() => removeSub(i)}>✕</button>
                      </div>
                    ))}
                    <button
                      className={styles.addBtn}
                      style={{ marginLeft: 12, marginTop: 4, fontSize: 12 }}
                      onClick={addSub}
                    >
                      + Sous-choix
                    </button>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* ── Zones DRAG_DROP ───────────────────────────────────────────────── */}
        {isDragDrop && (
          <div className="form-group">
            <label className="form-label">Zones de dépôt (catégories) <Tooltip text="Les participants glissent les éléments ci-dessus vers ces zones." /></label>
            <div className={styles.choicesList}>
              <div className={styles.choiceHeader}>
                <span className={styles.choiceHeaderCode}>Code</span>
                <span style={{flex:1}}>Libellé de la zone</span>
                <span style={{width:24}}/>
              </div>
              {(form.settings?.zones||[]).map((z, i) => (
                <div key={i} className={styles.choiceRow}>
                  <input className={`form-input ${styles.choiceCode}`} value={z.code} onChange={(e) => updateZone(i,'code',e.target.value)} placeholder="zone1" />
                  <ChampLibelle className={`form-input ${styles.choiceLabel}`} value={z.label} onChange={(e) => updateZone(i,'label',e.target.value)} placeholder="ex: Positif" />
                  <button className={styles.removeBtn} onClick={() => removeZone(i)}>✕</button>
                </div>
              ))}
              <button className={styles.addBtn} onClick={addZone}>+ Ajouter une zone</button>
            </div>
          </div>
        )}

        {/* ═══════════════════════════════════════════════════════════════════
            CONSENTEMENT
        ═════════════════════════════════════════════════════════════════════ */}
        {isConsent && (
          <>
            <div className={styles.twoCol}>
              <div className="form-group">
                <label className="form-label">Libellé "Accepter"</label>
                <input className="form-input" value={form.settings?.acceptLabel||"J'accepte"} onChange={(e) => setSetting('acceptLabel',e.target.value)} />
              </div>
              <div className="form-group">
                <label className="form-label">Libellé "Refuser"</label>
                <input className="form-input" value={form.settings?.refuseLabel||'Je refuse'} onChange={(e) => setSetting('refuseLabel',e.target.value)} />
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">
                Message en cas de refus <span style={{ fontWeight: 400, color: 'var(--gray-500)' }}>(facultatif)</span>
                <Tooltip text="Texte affiché à la personne qui refuse de participer, à la place du Message de fin. Utile quand le Message de fin contient le debriefing, qui n'a pas de sens pour quelqu'un qui n'a pas participé. Laissé vide : la personne est envoyée au Message de fin, comme avant." />
              </label>
              <textarea className="form-input" rows={3} value={form.settings?.refusalMessage || ''} placeholder="Ex. : Merci de votre réponse. Vous pouvez fermer cette page." onChange={(e) => setSetting('refusalMessage', e.target.value || null)} />
            </div>
            <div className={styles.infoBox}>Si le participant clique sur "Je refuse", il voit le message ci-dessus s'il est rempli, sinon il est redirigé vers le bloc Message de fin.</div>
          </>
        )}

        {/* ═══════════════════════════════════════════════════════════════════
            LIKERT SIMPLE
        ═════════════════════════════════════════════════════════════════════ */}
        {isLikert && (
          <>
            <div style={{display:'flex',gap:12,flexWrap:'wrap'}}>
              <div className="form-group" style={{flex:'0 0 auto'}}>
                <label className="form-label">Nombre de points</label>
                <input className="form-input" type="number" min={2} max={20} style={{width:100}} value={form.settings?.points ?? ''} onChange={(e) => setSetting('points', e.target.value === '' ? null : Number(e.target.value))} onBlur={() => { if (!form.settings?.points) setSetting('points', 5) }} placeholder="ex: 5" />
              </div>
              <div className="form-group" style={{flex:'0 0 auto'}}>
                <label className="form-label">Valeur de départ <Tooltip text="L'échelle commence à 0 ou à 1." /></label>
                <select className="form-input" style={{width:80}} value={form.settings?.startFrom ?? 1} onChange={(e) => setSetting('startFrom',Number(e.target.value))}>
                  <option value={1}>1</option>
                  <option value={0}>0</option>
                </select>
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">Libellés des points <Tooltip text="Laissez vide les points sans libellé." /></label>
              <div className={styles.likertLabels}>
                {Array.from({ length: form.settings?.points||5 }, (_, i) => (
                  <div key={i} className={styles.likertLabelItem}>
                    <span className={styles.likertPoint}>{i+(form.settings?.startFrom ?? 1)}</span>
                    <input className="form-input" style={{fontSize:13,padding:'8px 12px'}}
                      value={(form.settings?.pointLabels||[])[i]||''}
                      onChange={(e) => {
                        const labels = Array.from({ length: form.settings?.points||5 }, (_, j) => (form.settings?.pointLabels||[])[j]||'')
                        labels[i] = e.target.value; setSetting('pointLabels',labels)
                      }}
                      placeholder={i===0 ? 'ex: Pas du tout' : i===(form.settings?.points||5)-1 ? 'ex: Tout à fait' : ''}
                    />
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        {/* ═══════════════════════════════════════════════════════════════════
            MATRICE LIKERT
        ═════════════════════════════════════════════════════════════════════ */}
        {isMatrix && (
          <>
            <div className="form-group">
              <label className="form-label">
                Mode de réponse
                <Tooltip text="« Points (Likert) » : cases à cocher numérotées. « Curseur (VAS) » : un curseur continu par ligne, avec des bornes et des labels gauche/droite communs (échelle visuelle analogique)." />
              </label>
              <select className="form-input" style={{ width: 220 }} value={form.settings?.responseMode || 'likert'} onChange={(e) => setSetting('responseMode', e.target.value)}>
                <option value="likert">Points (Likert)</option>
                <option value="vas">Curseur (VAS)</option>
              </select>
            </div>
            {form.settings?.responseMode === 'vas' ? (
              <>
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                  <div className="form-group" style={{ flex: '0 0 auto' }}>
                    <label className="form-label">Minimum</label>
                    <input className="form-input" type="number" style={{ width: 100 }} value={form.settings?.min ?? 0} onChange={(e) => setSetting('min', Number(e.target.value))} />
                  </div>
                  <div className="form-group" style={{ flex: '0 0 auto' }}>
                    <label className="form-label">Maximum</label>
                    <input className="form-input" type="number" style={{ width: 100 }} value={form.settings?.max ?? 100} onChange={(e) => setSetting('max', Number(e.target.value))} />
                  </div>
                  <div className="form-group" style={{ flex: '0 0 auto' }}>
                    <label className="form-label">Pas</label>
                    <input className="form-input" type="number" min={1} style={{ width: 100 }} value={form.settings?.step ?? 1} onChange={(e) => setSetting('step', Number(e.target.value))} />
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                  <div className="form-group" style={{ flex: '1 1 160px' }}>
                    <label className="form-label">Label gauche</label>
                    <input className="form-input" value={form.settings?.leftLabel || ''} onChange={(e) => setSetting('leftLabel', e.target.value)} placeholder="ex: Pas du tout" />
                  </div>
                  <div className="form-group" style={{ flex: '1 1 160px' }}>
                    <label className="form-label">Label droite</label>
                    <input className="form-input" value={form.settings?.rightLabel || ''} onChange={(e) => setSetting('rightLabel', e.target.value)} placeholder="ex: Tout à fait" />
                  </div>
                </div>
              </>
            ) : (
              <>
                <div style={{display:'flex',gap:12,flexWrap:'wrap'}}>
                  <div className="form-group" style={{flex:'0 0 auto'}}>
                    <label className="form-label">Nombre de colonnes</label>
                    <input className="form-input" type="number" min={2} max={20} value={form.settings?.columns ?? ''} onChange={(e) => setSetting('columns', e.target.value === '' ? null : Number(e.target.value))} onBlur={() => { if (!form.settings?.columns) setSetting('columns', 5) }} style={{width:100}} />
                  </div>
                  <div className="form-group" style={{flex:'0 0 auto'}}>
                    <label className="form-label">Valeur de départ <Tooltip text="L'échelle commence à 0 ou à 1." /></label>
                    <select className="form-input" style={{width:80}} value={form.settings?.startFrom ?? 1} onChange={(e) => setSetting('startFrom',Number(e.target.value))}>
                      <option value={1}>1</option>
                      <option value={0}>0</option>
                    </select>
                  </div>
                </div>
                <div className="form-group">
                  <label className="form-label">Libellés des colonnes <Tooltip text="Laissez vide pour n'afficher que le numéro." /></label>
                  <div className={styles.likertLabels}>
                    {getColumnLabels().map((lbl, i) => (
                      <div key={i} className={styles.likertLabelItem}>
                        <span className={styles.likertPoint}>{i+(form.settings?.startFrom ?? 1)}</span>
                        <input className="form-input" style={{fontSize:13,padding:'8px 12px'}} value={lbl} onChange={(e) => updateColumnLabel(i,e.target.value)} placeholder={i===0 ? 'ex: Pas du tout' : i===colCount-1 ? 'ex: Tout à fait' : ''} />
                      </div>
                    ))}
                  </div>
                </div>
                <div className={styles.toggleRow}>
                  <label className={styles.toggleLabel}>
                    Numéros au-dessus des libellés
                    <Tooltip text="Affiche les numéros de toutes les colonnes sur une même ligne, avec les libellés en petit en dessous, comme pour une échelle de Likert simple. Utile quand seules les extrémités ont un libellé (1 = Pas du tout d'accord … 5 = Tout à fait d'accord) : sinon, une colonne affiche son libellé ou son numéro, et ils ne sont pas alignés." />
                  </label>
                  <Toggle value={!!form.settings?.numbersAboveLabels} onChange={(v) => setSetting('numbersAboveLabels', v || null)} />
                </div>
              </>
            )}
            {useDynamicItems ? (
              <div style={{ padding: 10, borderRadius: 8, background: '#EFF6FF', border: '1px solid #BFDBFE', color: '#1E40AF', fontSize: 12.5 }}>
                💬 Les lignes seront les <strong>éléments repris</strong> de la question «&nbsp;{form.settings?.itemsSource?.fromCode}&nbsp;» — une ligne par {sourceChoisie?.type === 'WORD_LIST' || !sourceChoisie ? 'mot saisi' : sourceChoisie.type === 'DRAG_DROP' ? 'élément rangé dans la catégorie choisie' : 'choix coché'} par le·la participant·e.
              </div>
            ) : (
            <div className="form-group">
              <label className="form-label">Items de la matrice <Tooltip text="Code : identifiant dans le CSV. Inversé (R) : marque l'item comme à recoder. À l'export, deux colonnes sont produites pour cet item : la valeur brute (sans suffixe) et la valeur recodée (avec suffixe _R)." /></label>
              <div className={styles.choicesList}>
                <div className={styles.choiceHeader}>
                  <span className={styles.choiceHeaderCode}>Code</span>
                  <span style={{flex:1}}>Libellé</span>
                  <span style={{width:60,textAlign:'center',fontSize:11,color:'var(--gray-400)',display:'inline-flex',alignItems:'center',gap:4,justifyContent:'center'}}>
                    Inversé (R)
                    <Tooltip text="Cochez si l'item est formulé en sens inverse de l'échelle (ex : « Je suis détendu » dans une échelle d'anxiété). À l'export : la colonne sans suffixe garde la valeur brute, et une colonne supplémentaire avec suffixe _R contient la valeur recodée (1↔5, 2↔4, etc. selon l'échelle)." />
                  </span>
                  <span style={{width:24}}/>
                </div>
                {(form.matrixItems||[]).map((m, i) => {
                  const cond = getItemCond(m.code)
                  const condOpen = openMatrixCond === i
                  return (
                  <div key={i}>
                    <div
                      className={styles.choiceRow}
                      onDragOver={(e) => handleItemDragOver(e, 'matrix', i)}
                      onDrop={(e) => handleItemDrop(e, 'matrix', i)}
                      style={dragKind === 'matrix' && dragOverIdx === i
                        ? { boxShadow: 'inset 0 2px 0 var(--brand)' }
                        : dragKind === 'matrix' && dragIdx === i
                        ? { opacity: 0.5 }
                        : {}}
                    >
                      {renderDragHandle('matrix', i)}
                      <input className={`form-input ${styles.choiceCode}`} value={m.code} onChange={(e) => updateMatrixItem(i,'code',e.target.value)} placeholder="item1" />
                      <ChampLibelle className={`form-input ${styles.choiceLabel}`} value={m.label} onChange={(e) => updateMatrixItem(i,'label',e.target.value)} placeholder="ex: Je me sens calme" />
                      {/* Condition d'affichage de la ligne (#143.10). Icône
                          bifurcation : contour si aucune condition, pleine sinon.
                          Le title explique au survol. */}
                      <button
                        type="button"
                        onClick={() => setOpenMatrixCond(condOpen ? null : i)}
                        title={cond ? `Affiché uniquement si ${cond.sourceCode} ${cond.operator} ${cond.value ?? ''}` : "Afficher cette ligne sous condition (selon une réponse précédente)"}
                        aria-label="Condition d'affichage de la ligne"
                        style={{
                          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                          width: 26, height: 26, borderRadius: 6, cursor: 'pointer', flex: '0 0 auto',
                          border: `1px solid ${cond ? 'var(--brand,#4f46e5)' : 'var(--gray-300,#cbd5e1)'}`,
                          background: cond ? 'var(--brand,#4f46e5)' : 'transparent',
                          color: cond ? '#fff' : 'var(--gray-500,#64748b)',
                        }}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M21 17h-8l-3.5 -5h-6.5" /><path d="M21 7h-8l-3.5 5" /><path d="M18 10l3 -3l-3 -3" /><path d="M18 20l3 -3l-3 -3" />
                        </svg>
                      </button>
                      <div style={{width:60,display:'flex',justifyContent:'center'}}>
                        <Toggle value={!!m.reversed} onChange={(v) => updateMatrixItem(i,'reversed',v)} />
                      </div>
                      <button className={styles.removeBtn} onClick={() => removeMatrixItem(i)}>✕</button>
                    </div>
                    {condOpen && (
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', padding: '8px 10px', margin: '2px 0 6px', background: 'var(--gray-50,#f8fafc)', border: '1px solid var(--gray-200,#e5e7eb)', borderRadius: 8 }}>
                        <span style={{ fontSize: 11, color: 'var(--gray-600)' }}>Afficher cette ligne si</span>
                        <select className="form-input" style={{ fontSize: 12, flex: '1 1 120px' }}
                          value={cond?.sourceCode || ''}
                          onChange={(e) => setItemCond(m.code, { sourceCode: e.target.value, operator: cond?.operator || 'EQUALS', value: cond?.value || '' })}>
                          <option value="">Choisir…</option>
                          {questionsByBlock.map((g) => {
                            const codes = g.codes.filter((c) => c !== form.code)
                            if (!codes.length) return null
                            return <optgroup key={g.name} label={g.name}>{codes.map((code) => <option key={`${g.name}-${code}`} value={code}>{code}</option>)}</optgroup>
                          })}
                        </select>
                        <select className="form-input" style={{ fontSize: 12, flex: '0 0 100px' }}
                          value={cond?.operator || 'EQUALS'}
                          onChange={(e) => setItemCond(m.code, { sourceCode: cond?.sourceCode || '', operator: e.target.value, value: cond?.value || '' })}>
                          <option value="EQUALS">=</option>
                          <option value="NOT_EQUALS">≠</option>
                          <option value="GREATER_THAN">&gt;</option>
                          <option value="LESS_THAN">&lt;</option>
                          <option value="CONTAINS">contient</option>
                          <option value="NOT_CONTAINS">ne contient pas</option>
                          <option value="IS_NOT_EMPTY">est renseigné</option>
                        </select>
                        {cond?.operator !== 'IS_NOT_EMPTY' && (
                          <input className="form-input" style={{ fontSize: 12, flex: '1 1 90px' }} placeholder="ex: oui"
                            value={cond?.value || ''}
                            onChange={(e) => setItemCond(m.code, { sourceCode: cond?.sourceCode || '', operator: cond?.operator || 'EQUALS', value: e.target.value })} />
                        )}
                        {cond && (
                          <button type="button" className={styles.removeBtn} title="Retirer la condition"
                            onClick={() => { setItemCond(m.code, null); setOpenMatrixCond(null) }}>✕</button>
                        )}
                      </div>
                    )}
                  </div>
                  )
                })}
                <div>
                  <button className={styles.addBtn} onClick={() => addMatrixItem()}>+ Ajouter un item</button>
                  {/* Coller plusieurs items d'un coup (issue #83, point 3) */}
                  <PasteMultilineHelper
                    label="items"
                    onPaste={(lines) => {
                      setForm((p) => ({
                        ...p,
                        matrixItems: [
                          ...(p.matrixItems || []),
                          ...lines.map((label, i) => ({
                            code: `item${(p.matrixItems?.length || 0) + i + 1}`,
                            label,
                            reversed: false,
                            left: '',
                            right: '',
                          })),
                        ],
                      }))
                    }}
                  />
                </div>
              </div>
            </div>
            )}
            {/* « Randomiser l'ordre des items » et « En-tête de matrice toujours visible »
                sont désormais dans la section Paramètres en bas */}
          </>
        )}

        {/* ═══════════════════════════════════════════════════════════════════
            DIFFÉRENTIEL SÉMANTIQUE
        ═════════════════════════════════════════════════════════════════════ */}
        {isSemanticDiff && (
          <>
            <div style={{display:'flex',gap:12,flexWrap:'wrap'}}>
              <div className="form-group" style={{flex:'0 0 auto'}}>
                <label className="form-label">Nombre de points sur l'échelle</label>
                <input className="form-input" type="number" min={2} max={20} style={{width:100}} value={form.settings?.points ?? ''} onChange={(e) => setSetting('points', e.target.value === '' ? null : Number(e.target.value))} onBlur={() => { if (!form.settings?.points) setSetting('points', 7) }} placeholder="ex: 7" />
              </div>
              <div className="form-group" style={{flex:'0 0 auto'}}>
                <label className="form-label">Valeur de départ <Tooltip text="L'échelle commence à 0 ou à 1." /></label>
                <select className="form-input" style={{width:80}} value={form.settings?.startFrom ?? 1} onChange={(e) => setSetting('startFrom',Number(e.target.value))}>
                  <option value={1}>1</option>
                  <option value={0}>0</option>
                </select>
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">Paires d'antonymes <Tooltip text="Pour chaque paire, définissez les deux pôles opposés et un code pour l'export." /></label>
              <div className={styles.choicesList}>
                <div className={styles.choiceHeader}>
                  <span className={styles.choiceHeaderCode}>Code</span>
                  <span style={{flex:1}}>Pôle gauche</span>
                  <span style={{flex:1}}>Pôle droit</span>
                  <span style={{width:24}}/>
                </div>
                {(form.matrixItems||[]).map((m, i) => (
                  <div key={i} className={styles.choiceRow}>
                    <input className={`form-input ${styles.choiceCode}`} value={m.code} onChange={(e) => updateMatrixItem(i,'code',e.target.value)} placeholder="dim1" />
                    <ChampLibelle className={`form-input ${styles.choiceLabel}`} value={m.left||''} onChange={(e) => updateMatrixItem(i,'left',e.target.value)} placeholder="ex: Mauvais" />
                    <ChampLibelle className={`form-input ${styles.choiceLabel}`} value={m.right||''} onChange={(e) => updateMatrixItem(i,'right',e.target.value)} placeholder="ex: Bon" />
                    <button className={styles.removeBtn} onClick={() => removeMatrixItem(i)}>✕</button>
                  </div>
                ))}
                <button className={styles.addBtn} onClick={() => addMatrixItem({left:'',right:''})}>+ Ajouter une paire</button>
              </div>
            </div>
            {/* « En-tête de matrice toujours visible » est désormais dans la section Paramètres en bas */}
          </>
        )}

        {/* ═══════════════════════════════════════════════════════════════════
            SIDE BY SIDE
        ═════════════════════════════════════════════════════════════════════ */}
        {isSideBySide && (
          <>
            <div className={styles.twoCol}>
              <div className="form-group">
                <label className="form-label">Libellé colonne gauche</label>
                <input className="form-input" value={form.settings?.leftLabel||''} onChange={(e) => setSetting('leftLabel',e.target.value)} placeholder="ex: Condition A" />
              </div>
              <div className="form-group">
                <label className="form-label">Libellé colonne droite</label>
                <input className="form-input" value={form.settings?.rightLabel||''} onChange={(e) => setSetting('rightLabel',e.target.value)} placeholder="ex: Condition B" />
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">Points sur l'échelle</label>
              <input className="form-input" type="number" min={2} max={20} value={form.settings?.columns ?? ''} onChange={(e) => setSetting('columns', e.target.value === '' ? null : Number(e.target.value))} onBlur={() => { if (!form.settings?.columns) setSetting('columns', 5) }} style={{width:100}} />
            </div>
            <div className="form-group">
              <label className="form-label">Dimensions à évaluer <Tooltip text="Chaque ligne est une dimension évaluée dans les deux colonnes." /></label>
              <div className={styles.choicesList}>
                <div className={styles.choiceHeader}>
                  <span className={styles.choiceHeaderCode}>Code</span>
                  <span style={{flex:1}}>Libellé de la dimension</span>
                  <span style={{width:24}}/>
                </div>
                {(form.matrixItems||[]).map((m, i) => (
                  <div key={i} className={styles.choiceRow}>
                    <input className={`form-input ${styles.choiceCode}`} value={m.code} onChange={(e) => updateMatrixItem(i,'code',e.target.value)} placeholder="dim1" />
                    <ChampLibelle className={`form-input ${styles.choiceLabel}`} value={m.label} onChange={(e) => updateMatrixItem(i,'label',e.target.value)} placeholder="ex: Crédibilité" />
                    <button className={styles.removeBtn} onClick={() => removeMatrixItem(i)}>✕</button>
                  </div>
                ))}
                <button className={styles.addBtn} onClick={() => addMatrixItem()}>+ Ajouter une dimension</button>
              </div>
            </div>
            {/* « Randomiser l'ordre des dimensions » et « En-tête de matrice toujours visible »
                sont désormais dans la section Paramètres en bas */}
          </>
        )}

        {/* ═══════════════════════════════════════════════════════════════════
            SLIDER
        ═════════════════════════════════════════════════════════════════════ */}
        {isSlider && (
          <>
            <div className={styles.twoCol}>
              <div className="form-group">
                <label className="form-label">Minimum</label>
                <input className="form-input" type="number" value={form.settings?.min??0} onChange={(e) => setSetting('min',Number(e.target.value))} />
              </div>
              <div className="form-group">
                <label className="form-label">Maximum</label>
                <input className="form-input" type="number" value={form.settings?.max??100} onChange={(e) => setSetting('max',Number(e.target.value))} />
              </div>
            </div>
            <div className={styles.twoCol}>
              <div className="form-group">
                <label className="form-label">Label gauche</label>
                <input className="form-input" value={form.settings?.labelLeft||''} onChange={(e) => setSetting('labelLeft',e.target.value)} placeholder="ex: Pas du tout" />
              </div>
              <div className="form-group">
                <label className="form-label">Label droit</label>
                <input className="form-input" value={form.settings?.labelRight||''} onChange={(e) => setSetting('labelRight',e.target.value)} placeholder="ex: Tout à fait" />
              </div>
            </div>
            <div className={styles.toggleRow}>
              <label className={styles.toggleLabel}>Afficher la valeur en temps réel <Tooltip text="Le participant voit le nombre correspondant à la position du curseur." /></label>
              <Toggle value={!!form.settings?.showValue} onChange={(v) => setSetting('showValue',v)} />
            </div>
            <div className={styles.toggleRow}>
              <label className={styles.toggleLabel}>Masquer la position de départ <Tooltip text="Le curseur n'est pas positionné par défaut." /></label>
              <Toggle value={!!form.settings?.hideDefault} onChange={(v) => setSetting('hideDefault',v)} />
            </div>
          </>
        )}

        {/* ═══════════════════════════════════════════════════════════════════
            TEXTE LIBRE
        ═════════════════════════════════════════════════════════════════════ */}
        {isText && (
          <>
            <div className={styles.twoCol}>
              <div className="form-group">
                <label className="form-label">Mots minimum</label>
                <input className="form-input" type="number" min={0} value={form.settings?.minWords??''} onChange={(e) => setSetting('minWords', e.target.value ? Number(e.target.value) : null)} placeholder="Aucun" />
              </div>
              <div className="form-group">
                <label className="form-label">Mots maximum</label>
                <input className="form-input" type="number" min={0} value={form.settings?.maxWords??''} onChange={(e) => setSetting('maxWords', e.target.value ? Number(e.target.value) : null)} placeholder="Aucun" />
              </div>
            </div>
            <div className={styles.toggleRow}>
              <label className={styles.toggleLabel}>Texte long (zone multi-lignes)</label>
              <Toggle value={!!form.settings?.multiline} onChange={(v) => setSetting('multiline',v)} />
            </div>
            <div className="form-group">
              <label className="form-label">Placeholder</label>
              <input className="form-input" value={form.settings?.placeholder||''} onChange={(e) => setSetting('placeholder',e.target.value)} placeholder="ex: Décrivez votre expérience…" />
            </div>
          </>
        )}

        {/* ── Saisie à la demande ───────────────────────────────────────────── */}
        {isInputDemand && (
          <>
            <div className="form-group">
              <label className="form-label">Libellé du déclencheur</label>
              <input className="form-input" value={form.settings?.triggerLabel||'Ajouter un commentaire'} onChange={(e) => setSetting('triggerLabel',e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">Placeholder du champ</label>
              <input className="form-input" value={form.settings?.placeholder||''} onChange={(e) => setSetting('placeholder',e.target.value)} placeholder="ex: Votre commentaire…" />
            </div>
            <div className={styles.toggleRow}>
              <label className={styles.toggleLabel}>Zone multi-lignes</label>
              <Toggle value={!!form.settings?.multiline} onChange={(v) => setSetting('multiline',v)} />
            </div>
          </>
        )}

        {/* ── Texte à trous ─────────────────────────────────────────────────── */}
        {isFillBlank && (
          <div className={styles.infoBox}>
            Utilisez <strong>[BLANK]</strong> dans le texte pour marquer chaque trou. Ex : <em>Le ciel est [BLANK] et la mer est [BLANK].</em>
          </div>
        )}

        {/* ═══════════════════════════════════════════════════════════════════
            NUMÉRIQUE
        ═════════════════════════════════════════════════════════════════════ */}
        {isNumeric && (
          <>
            <div className={styles.twoCol}>
              <div className="form-group">
                <label className="form-label">Valeur minimum</label>
                <input className="form-input" type="number" value={form.settings?.min??''} onChange={(e) => setSetting('min', e.target.value ? Number(e.target.value) : null)} placeholder="ex: 18" />
              </div>
              <div className="form-group">
                <label className="form-label">Valeur maximum</label>
                <input className="form-input" type="number" value={form.settings?.max??''} onChange={(e) => setSetting('max', e.target.value ? Number(e.target.value) : null)} placeholder="ex: 99" />
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">Message d'erreur personnalisé</label>
              <input className="form-input" value={form.settings?.errorMsg||''} onChange={(e) => setSetting('errorMsg',e.target.value)} placeholder="ex: Veuillez entrer un âge valide (18-99)" />
            </div>
          </>
        )}

        {/* ── Équation ──────────────────────────────────────────────────────── */}
        {isEquation && (
          <>
            <div className="form-group">
              <label className="form-label">Description du calcul attendu</label>
              <input className="form-input" value={form.settings?.description||''} onChange={(e) => setSetting('description',e.target.value)} placeholder="ex: Calcul de l'IMC : poids / taille²" />
            </div>
            <div className="form-group">
              <label className="form-label">Unité affichée</label>
              <input className="form-input" style={{width:120}} value={form.settings?.unit||''} onChange={(e) => setSetting('unit',e.target.value)} placeholder="ex: kg/m²" />
            </div>
          </>
        )}

        {/* ── Calcul automatique ──────────────────────────────────────────────────── */}
        {isComputed && (
          <>
            <div className="form-group">
              <label className="form-label">
                Variables d'entrée
                <Tooltip text="Définissez les valeurs que le participant devra saisir. Le code sera utilisé dans la formule." />
              </label>
              {(form.settings?.variables || []).map((v, i) => (
                <div key={i} style={{ border: '1px solid var(--gray-200)', borderRadius: 8, padding: 10, marginBottom: 8, background: 'var(--gray-50)' }}>
                  <div style={{ display: 'flex', gap: 8, marginBottom: 8, alignItems: 'center' }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 11, color: 'var(--gray-400)', marginBottom: 3 }}>Libellé affiché</div>
                      <input
                        className="form-input"
                        value={v.label || ''}
                        onChange={(e) => {
                          const vars = [...(form.settings?.variables || [])]
                          vars[i] = { ...vars[i], label: e.target.value }
                          setSetting('variables', vars)
                        }}
                        placeholder="ex : Distance parcourue"
                      />
                    </div>
                    <button
                      type="button"
                      className={styles.removeBtn}
                      onClick={() => {
                        const vars = (form.settings?.variables || []).filter((_, j) => j !== i)
                        setSetting('variables', vars)
                      }}
                    >✕</button>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 11, color: 'var(--gray-400)', marginBottom: 3 }}>Code (formule)</div>
                      <input
                        className="form-input"
                        value={v.code || ''}
                        onChange={(e) => {
                          const vars = [...(form.settings?.variables || [])]
                          vars[i] = { ...vars[i], code: e.target.value }
                          setSetting('variables', vars)
                        }}
                        placeholder="distance"
                        style={{ fontFamily: 'monospace', fontSize: 13 }}
                      />
                    </div>
                    <div style={{ width: 90 }}>
                      <div style={{ fontSize: 11, color: 'var(--gray-400)', marginBottom: 3 }}>Unité</div>
                      <input
                        className="form-input"
                        value={v.unit || ''}
                        onChange={(e) => {
                          const vars = [...(form.settings?.variables || [])]
                          vars[i] = { ...vars[i], unit: e.target.value }
                          setSetting('variables', vars)
                        }}
                        placeholder="km"
                      />
                    </div>
                    <div style={{ width: 80 }}>
                      <div style={{ fontSize: 11, color: 'var(--gray-400)', marginBottom: 3 }}>Min</div>
                      <input
                        className="form-input"
                        type="number"
                        value={v.min ?? ''}
                        onChange={(e) => {
                          const vars = [...(form.settings?.variables || [])]
                          vars[i] = { ...vars[i], min: e.target.value !== '' ? Number(e.target.value) : undefined }
                          setSetting('variables', vars)
                        }}
                        placeholder="—"
                      />
                    </div>
                    <div style={{ width: 80 }}>
                      <div style={{ fontSize: 11, color: 'var(--gray-400)', marginBottom: 3 }}>Max</div>
                      <input
                        className="form-input"
                        type="number"
                        value={v.max ?? ''}
                        onChange={(e) => {
                          const vars = [...(form.settings?.variables || [])]
                          vars[i] = { ...vars[i], max: e.target.value !== '' ? Number(e.target.value) : undefined }
                          setSetting('variables', vars)
                        }}
                        placeholder="—"
                      />
                    </div>
                  </div>
                </div>
              ))}
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ marginTop: 4 }}
                onClick={() => setSetting('variables', [...(form.settings?.variables || []), { code: '', label: '', unit: '' }])}
              >
                + Ajouter une variable
              </button>
            </div>

            <div className="form-group">
              <label className="form-label">
                Formule de calcul
                <Tooltip text="Écrivez un calcul avec les codes des variables. Exemples : poids / (taille/100)**2 · distance / temps · (a + b + c) / 3" />
              </label>
              <input
                className="form-input"
                value={form.settings?.formula || ''}
                onChange={(e) => setSetting('formula', e.target.value)}
                placeholder="ex : poids / (taille / 100) ** 2"
                style={{ fontFamily: 'monospace', fontSize: 13 }}
              />
              <div style={{ fontSize: 11, color: 'var(--gray-400)', marginTop: 4 }}>
                Opérateurs : + − * / ** (puissance) · Fonctions : Math.sqrt() Math.round() Math.abs() Math.min() Math.max()…
              </div>
              {(() => {
                const codes = (form.settings?.variables || []).map((v) => v.code).filter(Boolean)
                const erreur = erreurFormule(form.settings?.formula, codes)
                return erreur && (
                  <div style={{ fontSize: 12, color: 'var(--error)', marginTop: 4 }}>
                    ⚠ Formule non reconnue ({erreur}) : aucun résultat ne sera calculé.
                  </div>
                )
              })()}
            </div>

            <div className={styles.twoCol}>
              <div className="form-group">
                <label className="form-label">Libellé du résultat</label>
                <input
                  className="form-input"
                  value={form.settings?.resultLabel || ''}
                  onChange={(e) => setSetting('resultLabel', e.target.value)}
                  placeholder="ex : Votre IMC"
                />
              </div>
              <div className="form-group">
                <label className="form-label">Unité du résultat</label>
                <input
                  className="form-input"
                  value={form.settings?.resultUnit || ''}
                  onChange={(e) => setSetting('resultUnit', e.target.value)}
                  placeholder="ex : kg/m²"
                />
              </div>
            </div>

            <div className={styles.twoCol}>
              <div className="form-group">
                <label className="form-label">Décimales affichées</label>
                <input
                  className="form-input"
                  type="number"
                  min={0}
                  max={6}
                  value={form.settings?.decimals ?? 2}
                  onChange={(e) => setSetting('decimals', Number(e.target.value))}
                />
              </div>
              <div className="form-group">
                <label className="form-label">Afficher le résultat</label>
                <div className={styles.toggleRow} style={{ marginTop: 8 }}>
                  <Toggle
                    value={form.settings?.showResult !== false}
                    onChange={(v) => setSetting('showResult', v)}
                  />
                  <span style={{ fontSize: 12, color: 'var(--gray-500)', marginLeft: 8 }}>
                    {form.settings?.showResult !== false ? 'Visible par le participant' : 'Masqué (collecte silencieuse)'}
                  </span>
                </div>
              </div>
            </div>
          </>
        )}

        {/* ── Liste de mots (évocation) ───────────────────────────────────────── */}
        {isWordList && (
          <>
            <div className={styles.twoCol}>
              <div className="form-group">
                <label className="form-label">
                  Minimum de mots
                  <Tooltip text="Nombre de mots que le·la participant·e doit remplir au minimum." />
                </label>
                <input
                  className="form-input"
                  type="number"
                  min={1}
                  value={form.settings?.minWords ?? 3}
                  onChange={(e) => setSetting('minWords', e.target.value === '' ? '' : Number(e.target.value))}
                  style={{ width: 120 }}
                />
              </div>
              <div className="form-group">
                <label className="form-label">
                  Maximum de mots
                  <Tooltip text="Nombre de mots au maximum. Laissez vide pour « autant qu'il veut » (illimité)." />
                </label>
                <input
                  className="form-input"
                  type="number"
                  min={1}
                  value={form.settings?.maxWords ?? ''}
                  onChange={(e) => setSetting('maxWords', e.target.value === '' ? '' : Number(e.target.value))}
                  placeholder="illimité"
                  style={{ width: 120 }}
                />
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">Texte indicatif dans les champs (optionnel)</label>
              <input
                className="form-input"
                value={form.settings?.placeholder || ''}
                onChange={(e) => setSetting('placeholder', e.target.value)}
                placeholder="ex : un mot…"
              />
            </div>
            <div style={{ padding: 10, borderRadius: 8, background: '#EFF6FF', border: '1px solid #BFDBFE', color: '#1E40AF', fontSize: 12.5 }}>
              💡 Les mots saisis pourront être <strong>repris</strong> dans un Classement ou une Matrice
              (option « Source des éléments / lignes ») pour que le·la participant·e classe ou juge ses
              propres mots sans les réécrire.
            </div>
          </>
        )}

        {/* ── Code aléatoire ──────────────────────────────────────────────────── */}
        {isRandomCode && (
          <>
            <div className="form-group">
              <label className="form-label">
                Format du code
                <Tooltip text="Chaque « # » sera remplacé par un chiffre aléatoire. Les autres caractères (lettres, tirets…) sont conservés tels quels. Ex : F##Y#### génère F42Y1387." />
              </label>
              <input
                className="form-input"
                style={{ fontFamily: 'monospace' }}
                value={form.settings?.mask ?? 'F##Y####'}
                onChange={(e) => setSetting('mask', e.target.value)}
                placeholder="F##Y####"
              />
              <span style={{ fontSize: 12, color: 'var(--gray-500)', marginTop: 6, display: 'block' }}>
                <code>#</code> = chiffre aléatoire · le reste est fixe. Aperçu :{' '}
                <strong style={{ fontFamily: 'monospace' }}>{randomCodeExample}</strong>
                {' '}· {(10 ** ((form.settings?.mask ?? 'F##Y####').match(/#/g) || []).length).toLocaleString('fr-FR')} codes possibles
              </span>
              {/* Format trop court : les codes s'épuisent (chaque code n'est donné qu'une fois). */}
              {((form.settings?.mask ?? 'F##Y####').match(/#/g) || []).length < 4 && (
                <span style={{ fontSize: 12, color: '#b45309', marginTop: 4, display: 'block' }}>
                  ⚠ Peu de codes possibles : chaque code n’est donné qu’à un seul participant. Ajoutez des « # » (au moins 6 conseillés).
                </span>
              )}
            </div>
            <div style={{
              padding: 10, borderRadius: 8, background: '#EFF6FF', border: '1px solid #BFDBFE',
              color: '#1E40AF', fontSize: 12.5, marginBottom: 4,
            }}>
              💡 Le code est <strong>affiché au participant</strong> (avec bouton copier) et
              <strong> enregistré dans les données</strong> sous le code de question ci-dessus →
              vous récupérez la liste des codes valides à l'export. Il est <strong>garanti unique</strong> :
              aucun autre participant de l'étude ne reçoit le même. Pour un code de retrait, demandez au
              participant de le noter ou de le photographier (MindCraft research n'envoie pas d'e-mail aux participants).
            </div>
          </>
        )}

        {/* ── Saut de page ────────────────────────────────────────────────────── */}
        {isPageBreak && (
          <div style={{
            padding: 12, borderRadius: 8, background: '#EFF6FF', border: '1px solid #BFDBFE',
            color: '#1E40AF', fontSize: 12.5,
          }}>
            📄 <strong>Saut de page.</strong> Les questions placées <strong>avant</strong> ce
            séparateur s'affichent sur une page ; celles placées <strong>après</strong> sur la
            page suivante (bouton « Suivant »). Rien à configurer, aucune donnée collectée.
            Positionnez-le dans la liste des questions à l'endroit voulu.
          </div>
        )}

        {/* ═══════════════════════════════════════════════════════════════════
            IMAGE
        ═════════════════════════════════════════════════════════════════════ */}
        {isImage && (
          <>
            <div className="form-group">
              <label className="form-label">Image</label>
              <MediaUrlField value={form.settings?.url} onChange={(v) => setSetting('url',v)} accept="image/*" placeholder="https://…/image.png" />
            </div>
            <div className="form-group">
              <label className="form-label">Texte alternatif (accessibilité)</label>
              <input className="form-input" value={form.settings?.alt||''} onChange={(e) => setSetting('alt',e.target.value)} placeholder="Description de l'image" />
            </div>
            <div className="form-group">
              <label className="form-label">Légende (optionnel)</label>
              <input className="form-input" value={form.settings?.caption||''} onChange={(e) => setSetting('caption',e.target.value)} placeholder="Texte sous l'image" />
            </div>
            {/* Texte à côté de l'image (settings.sideText) : sans texte,
                l'image s'affiche seule, comme avant. */}
            <div className="form-group">
              <label className="form-label">
                Texte à côté de l&apos;image (optionnel)
                <Tooltip text="Le texte s'affiche à côté de l'image, sur la même ligne. Sur un écran étroit (téléphone), il passe sous l'image. Laissez vide pour afficher l'image seule." />
              </label>
              <RichEditor value={form.settings?.sideText || ''} onChange={(html) => setSetting('sideText', html)} />
            </div>
            {String(form.settings?.sideText || '').replace(/<[^>]+>/g, '').trim() !== '' && (
              <div className="form-group">
                <label className="form-label">Position du texte</label>
                <select className="form-input" style={{ maxWidth: 280 }} value={form.settings?.textPosition || 'right'} onChange={(e) => setSetting('textPosition', e.target.value)}>
                  <option value="right">À droite de l&apos;image</option>
                  <option value="left">À gauche de l&apos;image</option>
                </select>
              </div>
            )}
            {String(form.settings?.sideText || '').replace(/<[^>]+>/g, '').trim() !== '' && (
              <div className={styles.toggleRow}>
                <label className={styles.toggleLabel}>
                  Garder côte à côte sur téléphone
                  <Tooltip text="Par défaut, sur un écran étroit (téléphone), le texte passe sous l'image pour rester lisible. Activé, l'image et le texte restent côte à côte, chacun sur la moitié de la largeur : utile si la consigne repose sur leur comparaison. Sur téléphone, l'image et le texte sont alors petits." />
                </label>
                <Toggle value={!!form.settings?.keepSideBySide} onChange={(v) => setSetting('keepSideBySide', v)} />
              </div>
            )}
            {/* Taille : sans réglage `imageSize` (questions existantes), largeur
                max en px si renseignée, sinon pleine largeur — d'où la valeur
                affichée par défaut. */}
            <div className={styles.twoCol}>
              <div className="form-group">
                <label className="form-label">
                  Taille de l&apos;image
                  <Tooltip text="Largeur de l'image à l'écran. L'image n'est jamais plus large que l'écran du participant : sur un petit écran, elle est réduite. « Taille réelle » affiche le fichier à sa taille d'origine." />
                </label>
                <select
                  className="form-input"
                  value={form.settings?.imageSize || (form.settings?.maxWidth ? 'custom' : 'full')}
                  onChange={(e) => setSetting('imageSize', e.target.value)}
                >
                  <option value="small">Petite (320 px de large)</option>
                  <option value="medium">Moyenne (560 px)</option>
                  <option value="large">Grande (800 px)</option>
                  <option value="full">Pleine largeur</option>
                  <option value="natural">Taille réelle du fichier</option>
                  <option value="custom">Personnalisée…</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Durée d'affichage (ms)</label>
                <input className="form-input" type="number" min={0} value={form.settings?.duration||''} onChange={(e) => setSetting('duration', e.target.value ? Number(e.target.value) : null)} placeholder="Illimitée" />
              </div>
            </div>
            {(form.settings?.imageSize || (form.settings?.maxWidth ? 'custom' : 'full')) === 'custom' && (
              <div className="form-group">
                <label className="form-label">Largeur max (px)</label>
                <input className="form-input" type="number" min={100} style={{ width: 160 }} value={form.settings?.maxWidth||''} onChange={(e) => setSetting('maxWidth', e.target.value ? Number(e.target.value) : null)} placeholder="ex: 800" />
              </div>
            )}
            <div className={styles.toggleRow}>
              <label className={styles.toggleLabel}>
                Autoriser l&apos;agrandissement (zoom)
                <Tooltip text="Le participant peut cliquer sur l'image pour la voir à sa taille réelle (utile pour lire une capture détaillée). Proposé seulement si l'image est affichée plus petite que sa taille réelle. Désactivez-le si votre protocole impose de voir l'image telle quelle." />
              </label>
              <Toggle value={form.settings?.zoom !== false} onChange={(v) => setSetting('zoom', v)} />
            </div>
          </>
        )}

        {/* ═══════════════════════════════════════════════════════════════════
            AUDIO
        ═════════════════════════════════════════════════════════════════════ */}
        {isAudio && (
          <>
            <div className="form-group">
              <label className="form-label">Fichier audio</label>
              <MediaUrlField value={form.settings?.url} onChange={(v) => setSetting('url',v)} accept="audio/*" placeholder="https://…/audio.mp3" />
            </div>
            <div className="form-group">
              <label className="form-label">Consigne affichée (optionnel)</label>
              <input className="form-input" value={form.text||''} onChange={(e) => setField('text',e.target.value)} placeholder="ex: Écoutez attentivement cet extrait" />
            </div>
            <div className={styles.toggleRow}>
              <label className={styles.toggleLabel}>Afficher les contrôles de lecture</label>
              <Toggle value={form.settings?.showControls !== false} onChange={(v) => setSetting('showControls',v)} />
            </div>
            <div className={styles.toggleRow}>
              <label className={styles.toggleLabel}>Lecture automatique</label>
              <Toggle value={!!form.settings?.autoPlay} onChange={(v) => setSetting('autoPlay',v)} />
            </div>
            <div className={styles.toggleRow}>
              <label className={styles.toggleLabel}>Lecture en boucle</label>
              <Toggle value={!!form.settings?.loop} onChange={(v) => setSetting('loop',v)} />
            </div>
          </>
        )}

        {/* ═══════════════════════════════════════════════════════════════════
            VIDÉO
        ═════════════════════════════════════════════════════════════════════ */}
        {isVideo && (
          <>
            <div className="form-group">
              <label className="form-label">Vidéo</label>
              <MediaUrlField value={form.settings?.url} onChange={(v) => setSetting('url',v)} accept="video/*" placeholder="https://…/video.mp4 ou YouTube" />
            </div>
            <div className="form-group">
              <label className="form-label">Consigne affichée (optionnel)</label>
              <input className="form-input" value={form.text||''} onChange={(e) => setField('text',e.target.value)} placeholder="ex: Regardez attentivement cette vidéo" />
            </div>
            <div className="form-group">
              <label className="form-label">Largeur max (px)</label>
              <input className="form-input" type="number" min={200} value={form.settings?.maxWidth||''} onChange={(e) => setSetting('maxWidth', e.target.value ? Number(e.target.value) : null)} placeholder="ex: 900" />
            </div>
            <div className={styles.toggleRow}>
              <label className={styles.toggleLabel}>Afficher les contrôles</label>
              <Toggle value={form.settings?.showControls !== false} onChange={(v) => setSetting('showControls',v)} />
            </div>
            <div className={styles.toggleRow}>
              <label className={styles.toggleLabel}>Lecture automatique</label>
              <Toggle value={!!form.settings?.autoPlay} onChange={(v) => setSetting('autoPlay',v)} />
            </div>
            {form.settings?.autoPlay && /youtube\.com|youtu\.be/.test(form.settings?.url || '') && (
              <span style={{ fontSize: 12, color: 'var(--gray-500)', marginTop: 6, display: 'block' }}>
                Une vidéo YouTube en lecture automatique démarre sans le son : les navigateurs l'imposent. Si les contrôles sont affichés, le participant peut remettre le son.
              </span>
            )}
            {form.settings?.showControls === false && !form.settings?.autoPlay && (
              <span style={{ fontSize: 12, color: 'var(--gray-500)', marginTop: 6, display: 'block' }}>
                Les contrôles restent affichés tant que la lecture automatique est désactivée : sinon, le participant ne pourrait pas lancer la vidéo.
              </span>
            )}
          </>
        )}

        {/* ═══════════════════════════════════════════════════════════════════
            DATE
        ═════════════════════════════════════════════════════════════════════ */}
        {isDate && (() => {
          const fmt      = form.settings?.format || 'date'
          const hasDate  = fmt === 'date' || fmt === 'datetime' || fmt === 'month'
          const hasTime  = fmt === 'time' || fmt === 'datetime'
          const dateMode = form.settings?.dateMode || 'free'
          const timeMode = form.settings?.timeMode || 'free'
          const dateType = fmt === 'month' ? 'month' : 'date'
          return (
            <>
              {/* ── Format ──────────────────────────────────────────────── */}
              <div className="form-group">
                <label className="form-label">Format</label>
                <select className="form-input" value={fmt} onChange={(e) => setSetting('format', e.target.value)}>
                  <option value="date">Date seulement</option>
                  <option value="datetime">Date + heure</option>
                  <option value="time">Heure seulement</option>
                  <option value="month">Mois et année</option>
                </select>
              </div>

              {/* ── Contraintes de date ──────────────────────────────────── */}
              {hasDate && (
                <div className="form-group">
                  <label className="form-label">Contrainte de date</label>
                  <select className="form-input" style={{marginBottom:10}} value={dateMode} onChange={(e) => setSetting('dateMode', e.target.value)}>
                    <option value="free">Libre (aucune contrainte)</option>
                    <option value="range">Fourchette (min / max)</option>
                    <option value="fixed">Date fixe</option>
                  </select>
                  {dateMode === 'range' && (
                    <div className={styles.twoCol}>
                      <div className="form-group">
                        <label className="form-label">{fmt === 'month' ? 'Mois minimal' : 'Date minimale'}</label>
                        <input className="form-input" type={dateType} value={form.settings?.minDate||''} onChange={(e) => setSetting('minDate', e.target.value)} />
                      </div>
                      <div className="form-group">
                        <label className="form-label">{fmt === 'month' ? 'Mois maximal' : 'Date maximale'}</label>
                        <input className="form-input" type={dateType} value={form.settings?.maxDate||''} onChange={(e) => setSetting('maxDate', e.target.value)} />
                      </div>
                    </div>
                  )}
                  {dateMode === 'fixed' && (
                    <div className="form-group">
                      <label className="form-label">{fmt === 'month' ? 'Mois imposé' : 'Date imposée'}</label>
                      <input className="form-input" type={dateType} value={form.settings?.fixedDate||''} onChange={(e) => setSetting('fixedDate', e.target.value)} style={{maxWidth:200}} />
                    </div>
                  )}
                </div>
              )}

              {/* ── Contraintes d'heure ──────────────────────────────────── */}
              {hasTime && (
                <div className="form-group">
                  <label className="form-label">Contrainte d'heure</label>
                  <select className="form-input" style={{marginBottom:10}} value={timeMode} onChange={(e) => setSetting('timeMode', e.target.value)}>
                    <option value="free">Libre (aucune contrainte)</option>
                    <option value="range">Fourchette (min / max)</option>
                    <option value="fixed">Heure fixe</option>
                  </select>
                  {timeMode === 'range' && (
                    <div className={styles.twoCol}>
                      <div className="form-group">
                        <label className="form-label">Heure minimale</label>
                        <input className="form-input" type="time" value={form.settings?.minTime||''} onChange={(e) => setSetting('minTime', e.target.value)} />
                      </div>
                      <div className="form-group">
                        <label className="form-label">Heure maximale</label>
                        <input className="form-input" type="time" value={form.settings?.maxTime||''} onChange={(e) => setSetting('maxTime', e.target.value)} />
                      </div>
                    </div>
                  )}
                  {timeMode === 'fixed' && (
                    <div className="form-group">
                      <label className="form-label">Heure imposée</label>
                      <input className="form-input" type="time" value={form.settings?.fixedTime||''} onChange={(e) => setSetting('fixedTime', e.target.value)} style={{maxWidth:160}} />
                    </div>
                  )}
                </div>
              )}
            </>
          )
        })()}

        {/* ═══════════════════════════════════════════════════════════════════
            FILE UPLOAD
        ═════════════════════════════════════════════════════════════════════ */}
        {isFileUpload && (
          <>
            <div className="form-group">
              <label className="form-label">Types de fichiers acceptés</label>
              <input className="form-input" value={form.settings?.accept||''} onChange={(e) => setSetting('accept',e.target.value)} placeholder="ex: .pdf, .docx, image/*" />
            </div>
            <div className="form-group">
              <label className="form-label">Taille maximale (Mo)</label>
              <input className="form-input" type="number" min={1} style={{width:120}} value={form.settings?.maxSizeMb ?? ''} onChange={(e) => setSetting('maxSizeMb', e.target.value === '' ? null : Number(e.target.value))} onBlur={() => { if (!form.settings?.maxSizeMb) setSetting('maxSizeMb', 10) }} />
            </div>
            <div className={styles.toggleRow}>
              <label className={styles.toggleLabel}>Autoriser plusieurs fichiers</label>
              <Toggle value={!!form.settings?.multiple} onChange={(v) => setSetting('multiple',v)} />
            </div>
          </>
        )}

        {/* ═══════════════════════════════════════════════════════════════════
            TIMING
        ═════════════════════════════════════════════════════════════════════ */}
        {isTiming && (
          <>
            <div className="form-group">
              <label className="form-label">Code variable</label>
              <input className="form-input" value={form.code||''} onChange={(e) => setField('code',e.target.value)} placeholder="ex: TIME_intro" />
            </div>
            <div className={styles.infoBox}>
              Capture automatiquement le temps passé sur cette page (en millisecondes). Aucune interaction du participant requise.
            </div>
          </>
        )}

        {/* ═══════════════════════════════════════════════════════════════════
            HOT SPOT
        ═════════════════════════════════════════════════════════════════════ */}
        {isHotspot && (
          <>
            <div className="form-group">
              <label className="form-label">Image de fond</label>
              <MediaUrlField value={form.settings?.url} onChange={(v) => setSetting('url', v)} accept="image/*" placeholder="https://…/image.png" />
            </div>
            <div className={styles.twoCol}>
              <div className="form-group">
                <label className="form-label">Largeur max (px)</label>
                <input className="form-input" type="number" value={form.settings?.maxWidth ?? ''} onChange={(e) => setSetting('maxWidth', e.target.value === '' ? null : Number(e.target.value))} onBlur={() => { if (!form.settings?.maxWidth) setSetting('maxWidth', 800) }} />
              </div>
              <div className="form-group">
                <label className="form-label">Clics maximum</label>
                <input className="form-input" type="number" min={1} value={form.settings?.maxClicks ?? ''} onChange={(e) => setSetting('maxClicks', e.target.value === '' ? null : Number(e.target.value))} onBlur={() => { if (!form.settings?.maxClicks) setSetting('maxClicks', 1) }} />
              </div>
            </div>
            <div className={styles.infoBox}>Les coordonnées X/Y (en % de l'image) des clics du participant sont enregistrées.</div>
          </>
        )}

        {/* ═══════════════════════════════════════════════════════════════════
            DROP THE WORD
        ═════════════════════════════════════════════════════════════════════ */}
        {isDropWord && (
          <>
            <div className="form-group">
              <label className="form-label">
                Texte à trous <Tooltip text="Le texte affiché au participant. Utilisez [BLANK] pour chaque emplacement à compléter." />
              </label>
              <textarea
                className="form-input"
                rows={7}
                value={form.settings?.passage || ''}
                onChange={(e) => setSetting('passage', e.target.value)}
                placeholder="ex : Le soleil se lève à l'[BLANK] et se couche à l'[BLANK]."
                style={{ resize: 'vertical', minHeight: 130 }}
              />
              <p style={{ fontSize: 11.5, color: 'var(--gray-400)', marginTop: 4 }}>
                Utilisez <strong>[BLANK]</strong> pour chaque trou — les mots de la banque seront glissés dans ces emplacements.
              </p>
            </div>
            <div className="form-group">
              <label className="form-label">Banque de mots <Tooltip text="Un mot par ligne. Certains mots sont les bonnes réponses, les autres sont des distracteurs." /></label>
              <textarea className="form-input" rows={8} value={form.settings?.wordBank||''} onChange={(e) => setSetting('wordBank',e.target.value)}
                placeholder={"est\nouest\nnord\nsud\nmatin\nsoir"} style={{resize:'vertical',fontFamily:'monospace',fontSize:13,minHeight:140}} />
            </div>
            <div className={styles.toggleRow}>
              <label className={styles.toggleLabel}>Mélanger les mots</label>
              <Toggle value={!!form.settings?.shuffleWords} onChange={(v) => setSetting('shuffleWords',v)} />
            </div>
          </>
        )}

        {/* ═══════════════════════════════════════════════════════════════════
            SURLIGNAGE
        ═════════════════════════════════════════════════════════════════════ */}
        {isHighlight && (
          <>
            <div className={styles.toggleRow}>
              <label className={styles.toggleLabel}>Autoriser plusieurs surlignages</label>
              <Toggle value={form.settings?.multipleSelections !== false} onChange={(v) => setSetting('multipleSelections',v)} />
            </div>
            <div className="form-group">
              <label className="form-label">Couleur de surlignage</label>
              <div className={styles.presetRow}>
                {['#FFEC00','#A8EDAB','#FAB8C4','#A8D4F5'].map((c) => (
                  <button key={c} type="button" onClick={() => setSetting('highlightColor',c)}
                    style={{width:28,height:28,background:c,border: form.settings?.highlightColor===c ? '2px solid #333' : '2px solid #ddd',borderRadius:6,cursor:'pointer'}} />
                ))}
              </div>
            </div>
          </>
        )}

        {/* ═══════════════════════════════════════════════════════════════════
            META INFO
        ═════════════════════════════════════════════════════════════════════ */}
        {isMetaInfo && (
          <>
            <div className="form-group">
              <label className="form-label">Code variable (préfixe)</label>
              <input className="form-input" value={form.code||''} onChange={(e) => setField('code',e.target.value)} placeholder="ex: META" />
            </div>
            <div className={styles.infoBox}>Collecte automatiquement des informations techniques. Aucune interaction du participant requise.</div>
            <div className="form-group">
              <label className="form-label">Informations à collecter</label>
              <div style={{display:'flex',flexDirection:'column',gap:8,marginTop:4}}>
                {[
                  { key:'browser',    label:'Navigateur (nom + version)' },
                  { key:'os',         label:'Système exploitation' },
                  { key:'screen',     label:'Résolution écran' },
                  { key:'language',   label:'Langue du navigateur' },
                  { key:'timezone',   label:'Fuseau horaire' },
                  { key:'deviceType', label:'Type appareil (mobile / desktop)' },
                ].map(({ key, label }) => (
                  <div key={key} className={styles.toggleRow}>
                    <label className={styles.toggleLabel}>{label}</label>
                    <Toggle value={form.settings?.collect?.[key] !== false} onChange={(v) => setSetting('collect', { ...(form.settings?.collect||{}), [key]:v })} />
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        {/* ═══════════════════════════════════════════════════════════════════
            PARAMÈTRES — regroupe les paramètres de comportement de la question
            (obligatoire, randomisation, épinglage, affichage conditionnel)
        ═════════════════════════════════════════════════════════════════════ */}
        <div style={{ borderTop: '1px solid var(--gray-200)', marginTop: 16, paddingTop: 14 }}>
          <h4 style={{ fontSize: 11, fontWeight: 600, color: 'var(--gray-500)', textTransform: 'uppercase', letterSpacing: '0.05em', margin: '0 0 10px' }}>
            Paramètres
          </h4>

          {/* Réponse obligatoire — sauf items d'affichage et items sans interaction */}
          {!isDisplayType && !noInteraction && (
            <div className={styles.toggleRow}>
              <label className={styles.toggleLabel}>
                Réponse obligatoire <Tooltip text="Le participant ne peut pas continuer sans avoir répondu à cette question." />
              </label>
              <Toggle value={form.required} onChange={(v) => setField('required', v)} />
            </div>
          )}

          {/* Permettre d'effacer la réponse : question facultative à choix
              unique, échelle ou tableau. Désactivé par défaut. */}
          {!form.required && TYPES_REPONSE_EFFACABLE.includes(form.type) && (
            <div className={styles.toggleRow}>
              <label className={styles.toggleLabel}>
                Permettre d'effacer la réponse <Tooltip text="Sans cette option, un participant peut changer sa réponse mais pas la retirer. Activée, un lien « Effacer ma réponse » apparaît sous la question une fois une réponse donnée (une croix au bout de chaque ligne pour un tableau). Une réponse effacée n'est pas enregistrée." />
              </label>
              <Toggle value={!!form.settings?.allowClear} onChange={(v) => setSetting('allowClear', v)} />
            </div>
          )}

          {/* Consentement : lien pour imprimer la notice. Activé par défaut. */}
          {isConsent && (
            <div className={styles.toggleRow}>
              <label className={styles.toggleLabel}>
                Proposer d'imprimer la notice et le consentement
                <Tooltip text="Affiche un lien sous les boutons : le participant imprime ou enregistre en PDF les pages d'accueil et de consignes, puis cette page de consentement, pour garder la notice (contacts de l'équipe, droits…). Tout se passe dans son navigateur, rien n'est envoyé." />
              </label>
              <Toggle value={form.settings?.printNotice !== false} onChange={(v) => setSetting('printNotice', v ? null : false)} />
            </div>
          )}

          {/* Randomiser l'ordre des items — pour les types matriciels uniquement */}
          {(isMatrix || isSemanticDiff || isSideBySide) && (
            <div className={styles.toggleRow}>
              <label className={styles.toggleLabel}>
                {isSideBySide ? "Randomiser l'ordre des dimensions" : "Randomiser l'ordre des items"}
                <Tooltip text="L'ordre des lignes est mélangé pour chaque participant." />
              </label>
              <Toggle value={!!form.randomize} onChange={(v) => setField('randomize', v)} />
            </div>
          )}

          {/* En-tête de matrice toujours visible — types matriciels uniquement */}
          {(isMatrix || isSemanticDiff || isSideBySide) && (
            <div className={styles.toggleRow}>
              <label className={styles.toggleLabel}>
                En-tête de matrice toujours visible
                <Tooltip text="Les chiffres et libellés des colonnes restent affichés en haut quand le participant fait défiler dans une matrice longue. Évite que les ancres de l'échelle disparaissent au-delà du 10ᵉ item." />
              </label>
              <Toggle value={!!form.settings?.pinHeader} onChange={(v) => setSetting('pinHeader', v || null)} />
            </div>
          )}

          {/* Moitié de la largeur — textes, images, audio, vidéo */}
          {['DISPLAY', 'IMAGE', 'AUDIO', 'VIDEO'].includes(t) && (() => {
            // Contenus voisins (juste avant et juste après, dans l'ordre du
            // bloc) qui ont aussi l'option : sans eux, rien n'est côte à côte.
            // Une nouvelle question est ajoutée en fin de bloc.
            const autres = blockQuestions.filter((q) => q.id !== question?.id)
            const i = question?.id ? blockQuestions.findIndex((q) => q.id === question.id) : blockQuestions.length
            const voisins = question?.id ? [blockQuestions[i - 1], blockQuestions[i + 1]] : [autres[autres.length - 1]]
            const avecVoisin = voisins.some((q) => q && ['DISPLAY', 'IMAGE', 'AUDIO', 'VIDEO'].includes(q.type) && q.settings?.halfWidth)
            // Bloc tiré au hasard : seuls les éléments ancrés gardent leur
            // place. Les deux contenus ne restent voisins que s'ils sont ancrés.
            const voisinAncre = voisins.some((q) => q && ['DISPLAY', 'IMAGE', 'AUDIO', 'VIDEO'].includes(q.type) && q.settings?.halfWidth && q.settings?.anchored)
            const hasardNonAncre = blockRandomized && avecVoisin && !(form.settings?.anchored && voisinAncre)
            return (
              <>
                <div className={styles.toggleRow}>
                  <label className={styles.toggleLabel}>
                    Côte à côte avec le contenu voisin
                    <Tooltip text="Moitié de la largeur : deux contenus qui se suivent (texte, image, audio ou vidéo) et qui ont tous les deux cette option se placent côte à côte. Sur téléphone, ils passent l'un sous l'autre." />
                  </label>
                  <Toggle value={!!form.settings?.halfWidth} onChange={(v) => setSetting('halfWidth', v || null)} />
                </div>
                {form.settings?.halfWidth && !avecVoisin && (
                  <span style={{ fontSize: 12, color: '#b45309', marginTop: -4, marginBottom: 8, display: 'block' }}>
                    Ce contenu est seul : il gardera toute la largeur. Activez aussi cette option sur le contenu juste avant ou juste après (texte, image, audio ou vidéo, sans saut de page entre les deux).
                  </span>
                )}
                {form.settings?.halfWidth && hasardNonAncre && (
                  <span style={{ fontSize: 12, color: '#b45309', marginTop: -4, marginBottom: 8, display: 'block' }}>
                    L'ordre de ce bloc est tiré au hasard : le tirage peut séparer ces contenus. Pour qu'ils restent côte à côte, ancrez ce contenu et son voisin (bouton « 📌 Ancrer » dans la liste des éléments du bloc).
                  </span>
                )}
              </>
            )
          })()}

          {/* Garder la consigne visible pendant le défilement — toutes questions */}
          <div className={styles.toggleRow}>
            <label className={styles.toggleLabel}>
              Garder la consigne visible pendant le défilement
              <Tooltip text="La consigne de cette question reste affichée en haut de l'écran quand le participant fait défiler la page. Pour une matrice, seule la consigne reste épinglée — les items continuent de défiler normalement en-dessous. À combiner si besoin avec « En-tête de matrice toujours visible » pour aussi garder les chiffres des colonnes affichés." />
            </label>
            <Toggle
              value={!!form.settings?.pinTop}
              onChange={(v) => setSetting('pinTop', v || null)}
            />
          </div>

          {/* Afficher sous condition — toutes questions */}
          <div className={styles.toggleRow}>
            <label className={styles.toggleLabel}>
              Afficher sous condition
              <Tooltip text="Cette question ne s'affichera que si la condition est remplie (ex : si Q1 = oui). Peut référencer n'importe quelle question de l'étude." />
            </label>
            <Toggle
              value={!!form.settings?.displayCondition}
              onChange={(v) => {
                if (v) setSetting('displayCondition', { sourceCode: '', operator: 'EQUALS', value: '' })
                else setSetting('displayCondition', null)
              }}
            />
          </div>
          {form.settings?.displayCondition && (() => {
            // Multi-conditions (issue #143.6) : liste normalisée + combinateur.
            // Sauvegarde au format simple s'il n'y a qu'une condition (rétrocompat),
            // au format { combinator, conditions[] } dès qu'il y en a plusieurs.
            const dc = form.settings.displayCondition
            const list = Array.isArray(dc.conditions)
              ? dc.conditions
              : [{ sourceCode: dc.sourceCode || '', operator: dc.operator || 'EQUALS', value: dc.value || '' }]
            const combinator = dc.combinator || 'AND'
            const persist = (newList, comb = combinator) => {
              if (newList.length <= 1) {
                const c = newList[0] || { sourceCode: '', operator: 'EQUALS', value: '' }
                setSetting('displayCondition', { sourceCode: c.sourceCode, operator: c.operator, value: c.value })
              } else {
                setSetting('displayCondition', { combinator: comb, conditions: newList })
              }
            }
            const upd = (i, patch) => persist(list.map((c, j) => (j === i ? { ...c, ...patch } : c)))
            const add = () => persist([...list, { sourceCode: '', operator: 'EQUALS', value: '' }])
            const rm = (i) => persist(list.filter((_, j) => j !== i))
            return (
              <div style={{ marginTop: 8 }}>
                {list.length > 1 && (
                  <div style={{ marginBottom: 8, fontSize: 12, color: 'var(--gray-600)' }}>
                    Combiner avec{' '}
                    <select className="form-input" style={{ fontSize: 12, width: 70, display: 'inline-block' }}
                      value={combinator} onChange={(e) => persist(list, e.target.value)}>
                      <option value="AND">ET</option>
                      <option value="OR">OU</option>
                    </select>{' '}
                    <span style={{ color: 'var(--gray-400)' }}>(ET = toutes vraies · OU = au moins une)</span>
                  </div>
                )}
                {list.map((cond, i) => (
                  <div key={i} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: i > 0 ? 8 : 0, alignItems: 'flex-start' }}>
                    {i > 0 && <span style={{ fontSize: 12, fontWeight: 600, alignSelf: 'center', minWidth: 22, color: 'var(--brand)' }}>{combinator === 'OR' ? 'OU' : 'ET'}</span>}
                    <div className="form-group" style={{ flex: '1 1 120px' }}>
                      {i === 0 && <label className="form-label" style={{ fontSize: 11 }}>Si la question</label>}
                      <select className="form-input" style={{ fontSize: 12 }} value={cond.sourceCode || ''} onChange={(e) => upd(i, { sourceCode: e.target.value })}>
                        <option value="">Choisir…</option>
                        {questionsByBlock.map((g) => {
                          const codes = g.codes.filter((c) => c !== form.code)
                          if (codes.length === 0) return null
                          return <optgroup key={g.name} label={g.name}>{codes.map((code) => <option key={`${g.name}-${code}`} value={code}>{code}</option>)}</optgroup>
                        })}
                      </select>
                    </div>
                    <div className="form-group" style={{ flex: '0 0 110px' }}>
                      {i === 0 && <label className="form-label" style={{ fontSize: 11 }}>Opérateur</label>}
                      <select className="form-input" style={{ fontSize: 12 }} value={cond.operator || 'EQUALS'} onChange={(e) => upd(i, { operator: e.target.value })}>
                        <option value="EQUALS">=</option>
                        <option value="NOT_EQUALS">≠</option>
                        <option value="GREATER_THAN">&gt;</option>
                        <option value="LESS_THAN">&lt;</option>
                        <option value="CONTAINS">contient</option>
                        <option value="NOT_CONTAINS">ne contient pas</option>
                        <option value="IS_NOT_EMPTY">est renseigné</option>
                      </select>
                    </div>
                    {cond.operator !== 'IS_NOT_EMPTY' && (
                      <div className="form-group" style={{ flex: '1 1 100px' }}>
                        {i === 0 && <label className="form-label" style={{ fontSize: 11 }}>Valeur (code item)</label>}
                        <input className="form-input" style={{ fontSize: 12 }} value={cond.value || ''} onChange={(e) => upd(i, { value: e.target.value })} placeholder="ex: oui" />
                        {i === 0 && <span style={{ fontSize: 10, color: 'var(--gray-400)', marginTop: 2, display: 'block' }}>Indiquez le code du choix, pas le libellé.</span>}
                      </div>
                    )}
                    {list.length > 1 && (
                      <button type="button" className={styles.removeBtn} style={{ alignSelf: 'center' }} title="Retirer cette condition" onClick={() => rm(i)}>✕</button>
                    )}
                  </div>
                ))}
                <button type="button" className="btn btn-secondary btn-sm" style={{ marginTop: 8 }} onClick={add}>+ Ajouter une condition (ET/OU)</button>
              </div>
            )
          })()}
        </div>

      </div>

      <div className={styles.questionFormActions}>
        {(question || modifie) ? <EtatEnregistrement modifie={modifie} style={{ marginRight: 'auto', alignSelf: 'center' }} /> : <span style={{ marginRight: 'auto' }} />}
        <button className="btn btn-secondary btn-sm" onClick={quitter}>Annuler</button>
        <button className="btn btn-primary btn-sm" onClick={handleSubmit} disabled={isDuplicateCode}>
          {question ? 'Enregistrer' : 'Ajouter'}
        </button>
      </div>
    </div>
  )
}

// ─── INSPECTEUR BLOC QUESTION ─────────────────────────────────────────────────

// ── Temps limite d'un bloc Questionnaire ─────────────────────────────────────
// settings.timeLimitSec (0 ou absent : pas de limite) ; settings.timeLimitShow
// (compte à rebours visible, oui par défaut). La limite couvre tout le bloc,
// y compris ses sauts de page.
function TempsLimiteBloc({ settings, onChange }) {
  const total = Number(settings.timeLimitSec) || 0
  const actif = total > 0
  const [min, setMin] = useState(String(Math.floor(total / 60) || ''))
  const [sec, setSec] = useState(String(total % 60 || ''))
  useEffect(() => {
    setMin(String(Math.floor(total / 60) || ''))
    setSec(String(total % 60 || ''))
  }, [total])

  const enregistrer = (m, s) => {
    const secondes = Math.min(Math.max(0, Math.round(Number(m) || 0)), 600) * 60 + Math.min(Math.max(0, Math.round(Number(s) || 0)), 59)
    if (secondes > 0 && secondes !== total) onChange({ timeLimitSec: secondes })
  }

  return (
    <div style={{ marginBottom: 14 }}>
      <div className={styles.toggleRow}>
        <label className={styles.toggleLabel}>
          Temps limite
          <Tooltip text="Durée maximale pour répondre à ce bloc (toutes ses pages). Quand le temps est écoulé, la suite de l'étude s'affiche automatiquement et les réponses déjà saisies sont enregistrées, même si des questions obligatoires sont vides. Exemple : trouver un maximum d'idées en 10 minutes." />
        </label>
        <Toggle
          value={actif}
          onChange={(v) => onChange(v ? { timeLimitSec: 600, timeLimitShow: settings.timeLimitShow !== false } : { timeLimitSec: 0 })}
        />
      </div>
      {actif && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '4px 0 0 2px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
            <input className="form-input" type="number" min={0} max={600} style={{ width: 72 }} value={min}
              onChange={(e) => setMin(e.target.value)} onBlur={() => enregistrer(min, sec)} aria-label="Minutes" />
            min
            <input className="form-input" type="number" min={0} max={59} style={{ width: 64 }} value={sec}
              onChange={(e) => setSec(e.target.value)} onBlur={() => enregistrer(min, sec)} aria-label="Secondes" />
            s
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
            <input type="checkbox" checked={settings.timeLimitShow !== false} onChange={(e) => onChange({ timeLimitShow: e.target.checked })} />
            Afficher le compte à rebours au participant
          </label>
          <span style={{ fontSize: 12, color: 'var(--gray-500)' }}>
            Pensez à annoncer la durée dans la consigne. Le participant peut aussi continuer avant la fin du temps.
          </span>
        </div>
      )}
    </div>
  )
}

function QuestionBlockInspector({ block, studyId, onSaveBlock, onSaveQuestion, onDeleteQuestion, onDuplicateQuestion, pendingSaveRef }) {
  const [addingQuestion, setAddingQuestion] = useState(false)
  const [editingQuestion, setEditingQuestion] = useState(null)
  const [settings, setSettings] = useState(block.settings || {})
  const [dragQId,     setDragQId]     = useState(null)
  const [dragOverQId, setDragOverQId] = useState(null)
  // Édition inline du code d'une question dans la liste (issue #83, point 4)
  // L'utilisateur·rice n'a plus besoin d'ouvrir la modal complète pour
  // modifier juste le code.
  const [editingCodeQId, setEditingCodeQId] = useState(null)
  const [editingCodeValue, setEditingCodeValue] = useState('')

  // Menu « Dupliquer vers... » : id de la question dont le menu est ouvert
  // (un seul menu visible à la fois). Issue #83 point 6.
  const [dupMenuQId, setDupMenuQId] = useState(null)
  // Position du menu à l'écran, relevée à l'ouverture. Le menu est placé en
  // « fixed » pour ne pas être coupé par la carte de la question ni par la
  // zone défilante ; il s'ouvre vers le haut quand la place manque en dessous.
  const [dupMenuPos, setDupMenuPos] = useState(null)

  // Récupère la liste des autres blocs QUESTION de l'étude pour permettre
  // la duplication vers un autre bloc (issue #83 point 6). On utilise le
  // cache TanStack Query : même queryKey que QuestionForm, donc la requête
  // est partagée et l'invalidation après ajout de bloc est automatique.
  const { data: studyData } = useQuery({
    queryKey: ['study', studyId],
    queryFn: async () => { const { data } = await api.get(`/api/studies/${studyId}`); return data },
    enabled: !!studyId,
  })
  const otherQuestionBlocks = useMemo(() => {
    const blocks = studyData?.study?.blocks || []
    return blocks
      .filter((b) => b.type === 'QUESTION' && b.id !== block.id)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
  }, [studyData, block.id])

  // Ferme le menu de duplication quand on clique en dehors. Sans ça, le
  // menu reste ouvert même si l'utilisateur·rice clique ailleurs.
  useEffect(() => {
    if (!dupMenuQId) return
    const handler = () => setDupMenuQId(null)
    document.addEventListener('click', handler)
    // Le menu est fixé à l'écran : si la page défile, on le referme plutôt
    // que de le laisser se détacher de son bouton.
    const surDefilement = (e) => { if (!e.target?.closest?.('[data-menu-dupliquer]')) setDupMenuQId(null) }
    window.addEventListener('scroll', surDefilement, true)
    return () => {
      document.removeEventListener('click', handler)
      window.removeEventListener('scroll', surDefilement, true)
    }
  }, [dupMenuQId])

  // Sauvegarde l'édition inline du code. Vérifie d'abord l'unicité du
  // code dans le bloc, puis renvoie la question complète au backend (qui
  // attend la liste complète des choix/items, sinon ils sont écrasés).
  const saveInlineCode = async (q) => {
    const newCode = editingCodeValue.trim()
    if (!newCode || newCode === q.code) {
      setEditingCodeQId(null)
      setEditingCodeValue('')
      return
    }
    const isDup = (block.questions || []).some(
      (other) => other.id !== q.id && other.code === newCode
    )
    if (isDup) {
      toast.error('Ce code est déjà utilisé dans ce bloc')
      return
    }
    try {
      await onSaveQuestion(block.id, {
        ...q,
        code: newCode,
        choices: q.choices || [],
        matrixItems: q.matrixItems || [],
      }, q.id)
      setEditingCodeQId(null)
      setEditingCodeValue('')
    } catch {
      // toast d'erreur déjà affiché par le parent
    }
  }

  useEffect(() => { setSettings(block.settings || {}) }, [block.id])

  const handleSaveQuestion = async (blockId, data, questionId) => {
    // Si le backend rejette (cas rare où la validation client a laissé
    // passer quelque chose), on garde la modal ouverte au lieu de la fermer
    // en perdant la saisie — cf. issue #83 point 2.
    try {
      await onSaveQuestion(blockId, data, questionId)
      setAddingQuestion(false)
      setEditingQuestion(null)
    } catch {
      // L'erreur est déjà affichée via toast par le parent. On ne ferme
      // pas la modal pour que l'utilisateur·rice puisse corriger.
    }
  }

  const handleDragStart = (e, qId) => {
    setDragQId(qId)
    e.dataTransfer.effectAllowed = 'move'
    const ghost = document.createElement('div')
    ghost.style.cssText = 'width:1px;height:1px;opacity:0;position:fixed;top:-100px'
    document.body.appendChild(ghost)
    e.dataTransfer.setDragImage(ghost, 0, 0)
    setTimeout(() => document.body.removeChild(ghost), 0)
  }

  const handleDragOver = (e, qId) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    if (qId !== dragQId) setDragOverQId(qId)
  }

  const handleDrop = (e, targetId) => {
    e.preventDefault()
    if (!dragQId || dragQId === targetId) { setDragQId(null); setDragOverQId(null); return }
    // Partir de l'ordre actuellement affiché (pas block.questions brut)
    const currentIds = sortedQuestions.map((q) => q.id)
    const fromIdx = currentIds.indexOf(dragQId)
    const toIdx   = currentIds.indexOf(targetId)
    const newOrder = [...currentIds]
    newOrder.splice(fromIdx, 1)
    newOrder.splice(toIdx, 0, dragQId)
    // Persiste via les settings du bloc (pas besoin de nouvel endpoint)
    const newSettings = { ...block.settings, ...settings, _questionOrder: newOrder }
    setSettings(newSettings)
    onSaveBlock(block.id, newSettings)
    setDragQId(null)
    setDragOverQId(null)
  }

  const handleDragEnd = () => { setDragQId(null); setDragOverQId(null) }

  const stripHtml = (html) => (html || '').replace(/<[^>]+>/g, '').trim()

  // Trier les questions selon l'ordre personnalisé stocké dans settings
  const sortedQuestions = useMemo(() => {
    const qs = block.questions || []
    const order = settings._questionOrder
    if (!order?.length) return qs
    return [...qs].sort((a, b) => {
      const ai = order.indexOf(a.id)
      const bi = order.indexOf(b.id)
      if (ai === -1) return 1
      if (bi === -1) return -1
      return ai - bi
    })
  }, [block.questions, settings._questionOrder])

  if (addingQuestion || editingQuestion) {
    return (
      <QuestionForm
        blockId={block.id}
        question={editingQuestion}
        onSave={handleSaveQuestion}
        onCancel={() => { setAddingQuestion(false); setEditingQuestion(null) }}
        blockQuestions={sortedQuestions}
        blockRandomized={!!settings.randomizeOrder}
        studyId={studyId}
        pendingSaveRef={pendingSaveRef}
      />
    )
  }

  return (
    <div className={styles.inspectorBody}>
      <p className={styles.noteAuto}>
        Les réglages de ce bloc s'enregistrent automatiquement. Une question s'enregistre avec son bouton « Enregistrer ».
      </p>
      <div className={styles.toggleRow}>
        <label className={styles.toggleLabel}>
          Randomiser l'ordre des éléments
          <Tooltip text="L'ordre d'affichage des éléments de ce bloc sera mélangé pour chaque participant." />
        </label>
        <Toggle
          value={!!settings.randomizeOrder}
          onChange={(v) => {
            const s = { ...block.settings, ...settings, randomizeOrder: v }
            setSettings(s)
            onSaveBlock(block.id, s)
          }}
        />
      </div>

      {/* Temps limite du bloc (toutes ses pages) : passage automatique à la
          suite quand le temps est écoulé, réponses saisies conservées. */}
      <TempsLimiteBloc
        settings={settings}
        onChange={(patch) => {
          const s = { ...block.settings, ...settings, ...patch }
          setSettings(s)
          onSaveBlock(block.id, s)
        }}
      />

      <div className={styles.sectionLabel}>Éléments ({block.questions?.length || 0})</div>

      <div className={styles.questionsList}>
        {sortedQuestions.map((q) => (
          <div
            key={q.id}
            className={[
              styles.questionItem,
              dragQId     === q.id ? styles.qItemDragging  : '',
              dragOverQId === q.id ? styles.qItemDragOver  : '',
              settings.randomizeOrder ? (q.settings?.anchored ? styles.qItemAnchored : styles.qItemRandom) : '',
            ].filter(Boolean).join(' ')}
            draggable
            onDragStart={(e) => handleDragStart(e, q.id)}
            onDragOver={(e)  => handleDragOver(e, q.id)}
            onDrop={(e)      => handleDrop(e, q.id)}
            onDragEnd={handleDragEnd}
            onDragLeave={() => setDragOverQId(null)}
          >
            {/* Poignée de glissement */}
            <div className={styles.qDragHandle} title="Glisser pour réordonner">
              <svg width="8" height="14" viewBox="0 0 8 14" fill="none">
                <circle cx="2" cy="2"  r="1.2" fill="currentColor"/>
                <circle cx="6" cy="2"  r="1.2" fill="currentColor"/>
                <circle cx="2" cy="7"  r="1.2" fill="currentColor"/>
                <circle cx="6" cy="7"  r="1.2" fill="currentColor"/>
                <circle cx="2" cy="12" r="1.2" fill="currentColor"/>
                <circle cx="6" cy="12" r="1.2" fill="currentColor"/>
              </svg>
            </div>

            {/* Contenu de la question */}
            <div className={styles.questionItemBody}>
              <div className={styles.questionItemInfo}>
                {/* Code de la question — éditable inline au clic (issue #83
                    point 4). Le code vide reste affiché en mode édition
                    pour permettre d'en ajouter un sans rouvrir la modal. */}
                {editingCodeQId === q.id ? (
                  <input
                    autoFocus
                    className={styles.qCode}
                    value={editingCodeValue}
                    onChange={(e) => setEditingCodeValue(e.target.value)}
                    onBlur={() => saveInlineCode(q)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') { e.preventDefault(); saveInlineCode(q) }
                      if (e.key === 'Escape') {
                        setEditingCodeQId(null); setEditingCodeValue('')
                      }
                    }}
                    style={{ minWidth: 60, padding: '1px 6px', fontSize: 11 }}
                    onClick={(e) => e.stopPropagation()}
                  />
                ) : q.code ? (
                  <span
                    className={styles.qCode}
                    onClick={(e) => {
                      e.stopPropagation()
                      setEditingCodeQId(q.id); setEditingCodeValue(q.code || '')
                    }}
                    style={{ cursor: 'pointer' }}
                    title="Cliquer pour modifier le code"
                  >
                    {q.code}
                  </span>
                ) : null}
                <span className={styles.qType}>{QUESTION_TYPES.find((qt) => qt.value === q.type)?.label || q.type}</span>
                {q.required && !NO_CODE_TYPES.includes(q.type) && <span className={styles.qRequired}>obligatoire</span>}
                {settings.randomizeOrder && (
                  q.settings?.anchored
                    ? <span className={styles.qAnchored} title="Position fixe lors de la randomisation de l'ordre des questions du bloc">📌 ancré</span>
                    : <span className={styles.qRandom} title="L'ordre des questions du bloc sera aléatoire pour chaque participant·e">🔀 questions mélangées</span>
                )}
                {/* Tag pour la randomisation INTERNE à la question (issue #83 relance
                    point d) : libellé adapté au type — « items » pour les matrices,
                    « choix » pour les questions à modalités. Distingue clairement
                    du tag « 🔀 questions mélangées » ci-dessus qui concerne l'ordre des
                    questions du bloc. */}
                {q.randomize && (() => {
                  const isMatrixLike = ['MATRIX', 'SEMANTIC_DIFF', 'SIDE_BY_SIDE'].includes(q.type)
                  const labelNoun = q.type === 'SIDE_BY_SIDE' ? 'dimensions' : (isMatrixLike ? 'items' : 'choix')
                  const melange = q.type === 'SIDE_BY_SIDE' ? 'mélangées' : 'mélangés'
                  return (
                    <span
                      className={styles.qRandom}
                      title={`L'ordre des ${labelNoun} de cette question sera aléatoire pour chaque participant·e`}
                    >
                      🔀 {labelNoun} {melange}
                    </span>
                  )
                })()}
                {/* Puce de condition au niveau question : icône « bifurcation »
                    (symbole unique des conditions, identique aux items de
                    matrice #143.10) + support multi-conditions ET/OU (#167). */}
                {(q.settings?.displayCondition?.sourceCode || q.settings?.displayCondition?.conditions?.length > 0) && (
                  Array.isArray(q.settings.displayCondition.conditions) ? (
                    <span className={styles.qCondition} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }} title={`Affiché si ${q.settings.displayCondition.conditions.map((c) => c.sourceCode).filter(Boolean).join(q.settings.displayCondition.combinator === 'OR' ? ' OU ' : ' ET ')}`}>
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M21 17h-8l-3.5 -5h-6.5" /><path d="M21 7h-8l-3.5 5" /><path d="M18 10l3 -3l-3 -3" /><path d="M18 20l3 -3l-3 -3" />
                      </svg>
                      si {q.settings.displayCondition.conditions.map((c) => c.sourceCode).filter(Boolean).join(q.settings.displayCondition.combinator === 'OR' ? ' / ' : ' + ')}
                    </span>
                  ) : (
                    <span className={styles.qCondition} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }} title={`Affiché si ${q.settings.displayCondition.sourceCode} ${q.settings.displayCondition.operator === 'IS_NOT_EMPTY' ? 'est renseigné' : `${q.settings.displayCondition.operator === 'EQUALS' ? '=' : q.settings.displayCondition.operator === 'NOT_EQUALS' ? '≠' : q.settings.displayCondition.operator === 'CONTAINS' ? 'contient' : q.settings.displayCondition.operator === 'NOT_CONTAINS' ? 'ne contient pas' : q.settings.displayCondition.operator} ${q.settings.displayCondition.value || ''}`}`}>
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M21 17h-8l-3.5 -5h-6.5" /><path d="M21 7h-8l-3.5 5" /><path d="M18 10l3 -3l-3 -3" /><path d="M18 20l3 -3l-3 -3" />
                      </svg>
                      si {q.settings.displayCondition.sourceCode}
                    </span>
                  )
                )}
              </div>
              {q.text && <p className={styles.qText}>{stripHtml(q.text)}</p>}
              <div className={styles.questionItemActions}>
                {settings.randomizeOrder && (
                  <button
                    className={`btn btn-sm ${q.settings?.anchored ? styles.anchoredBtnActive : 'btn-secondary'}`}
                    onClick={() => {
                      const newSettings = { ...(q.settings || {}), anchored: !q.settings?.anchored }
                      onSaveQuestion(block.id, { ...q, settings: newSettings, choices: q.choices, matrixItems: q.matrixItems }, q.id)
                    }}
                    title={q.settings?.anchored ? 'Position fixe — cliquer pour randomiser' : 'Cliquer pour fixer la position'}
                  >
                    📌 {q.settings?.anchored ? 'Ancré' : 'Ancrer'}
                  </button>
                )}
                <button className="btn btn-secondary btn-sm" onClick={() => setEditingQuestion(q)}>Modifier</button>
                {/* Bouton « Dupliquer » : clic simple = duplique dans le bloc courant.
                    S'il existe d'autres blocs QUESTION, on affiche un petit menu ▾
                    permettant de dupliquer dans un autre bloc (issue #83 point 6). */}
                <div style={{ position: 'relative', display: 'inline-block' }}>
                  <div style={{ display: 'inline-flex' }}>
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() => onDuplicateQuestion(block.id, q.id)}
                      title="Dupliquer cette question dans ce bloc"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 5, ...(otherQuestionBlocks.length > 0 ? { borderTopRightRadius: 0, borderBottomRightRadius: 0 } : {}) }}
                    >
                      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" style={{verticalAlign:'middle'}}>
                        <rect x="5" y="5" width="9" height="9" rx="1.5" stroke="currentColor" strokeWidth="1.3"/>
                        <path d="M11 5V3.5A1.5 1.5 0 0 0 9.5 2h-6A1.5 1.5 0 0 0 2 3.5v6A1.5 1.5 0 0 0 3.5 11H5" stroke="currentColor" strokeWidth="1.3"/>
                      </svg>
                      Dupliquer
                    </button>
                    {otherQuestionBlocks.length > 0 && (
                      <button
                        className="btn btn-secondary btn-sm"
                        onClick={(e) => {
                          e.stopPropagation()
                          const r = e.currentTarget.getBoundingClientRect()
                          const versLeHaut = window.innerHeight - r.bottom < 300 && r.top > 300
                          setDupMenuPos({ right: window.innerWidth - r.right, ...(versLeHaut ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }) })
                          setDupMenuQId(dupMenuQId === q.id ? null : q.id)
                        }}
                        title="Dupliquer vers un autre bloc Questionnaire"
                        style={{ borderTopLeftRadius: 0, borderBottomLeftRadius: 0, borderLeft: 'none', padding: '0 6px' }}
                      >
                        ▾
                      </button>
                    )}
                  </div>
                  {dupMenuQId === q.id && otherQuestionBlocks.length > 0 && (
                    <div
                      data-menu-dupliquer
                      onClick={(e) => e.stopPropagation()}
                      style={{
                        position: 'fixed', ...(dupMenuPos || { top: 0, right: 0 }), zIndex: 1000,
                        background: 'white', border: '1px solid #d1d5db', borderRadius: 6,
                        boxShadow: '0 4px 12px rgba(0,0,0,0.12)', minWidth: 220, maxHeight: 280,
                        overflowY: 'auto', padding: '4px 0',
                      }}
                    >
                      <div style={{ padding: '6px 12px', fontSize: 11, color: '#6b7280', textTransform: 'uppercase', fontWeight: 600 }}>
                        Dupliquer vers...
                      </div>
                      {otherQuestionBlocks.map((b) => (
                        <button
                          key={b.id}
                          onClick={() => { setDupMenuQId(null); onDuplicateQuestion(block.id, q.id, b.id) }}
                          style={{
                            display: 'block', width: '100%', textAlign: 'left',
                            padding: '8px 12px', background: 'none', border: 'none',
                            cursor: 'pointer', fontSize: 13,
                          }}
                          onMouseEnter={(e) => { e.currentTarget.style.background = '#f3f4f6' }}
                          onMouseLeave={(e) => { e.currentTarget.style.background = 'none' }}
                        >
                          {b.settings?.name || b.label || `Bloc ${(b.order ?? 0) + 1}`}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <button className="btn btn-danger btn-sm" onClick={() => onDeleteQuestion(block.id, q.id)}>Supprimer</button>
              </div>
            </div>
          </div>
        ))}
      </div>

      <button className="btn btn-primary" style={{ width: '100%' }} onClick={() => setAddingQuestion(true)}>
        + Ajouter un élément
      </button>
    </div>
  )
}

// ─── INSPECTEUR PRINCIPAL ─────────────────────────────────────────────────────

export default function BlockInspector({ block, studyId, onSaveBlock, onSaveQuestion, onDeleteQuestion, onDuplicateQuestion, onReorderQuestion }) {
  const BLOCK_LABELS = {
    WELCOME:     "Message d'accueil",
    INSTRUCTION: 'Instruction',
    QUESTION:    'Questionnaire',
    STIMULUS:    'Tâche',
    LOGIC:       'Logique conditionnelle',
    DEBRIEFING:  'Message de fin',
  }

  const [blockName,    setBlockName]    = useState(block?.settings?.name || '')
  const [editingName,  setEditingName]  = useState(false)
  const [randomGroup,  setRandomGroup]  = useState(block?.settings?.randomGroup || '')

  // Ref partagé : un formulaire d'édition (ex : QuestionForm) peut s'y
  // enregistrer pour exposer une fonction de sauvegarde appelable de
  // l'extérieur. Utilisé par le bouton « Prévisualiser le bloc » pour
  // sauvegarder automatiquement les modifications en cours avant
  // d'ouvrir la prévisualisation — sinon le nouvel onglet voit la
  // version stockée en base, qui peut être antérieure à ce que
  // l'utilisateur·ice voit à l'écran.
  const pendingSaveRef = useRef(null)
  const cleApercu = useCleApercu(studyId)
  const urlApercuBloc = cleApercu && block ? lienApercu(studyId, cleApercu, block.id) : undefined

  useEffect(() => {
    setBlockName(block?.settings?.name || '')
    setEditingName(false)
    setRandomGroup(block?.settings?.randomGroup || '')
  }, [block?.id])

  const commitName = () => {
    const trimmed = blockName.trim()
    setEditingName(false)
    onSaveBlock(block.id, { ...block.settings, name: trimmed || null })
  }

  // Clic sur l'œil de prévisualisation : si un formulaire d'édition est
  // ouvert, on déclenche son save AVANT d'ouvrir la prévisualisation.
  // window.open() doit être appelé synchroniquement dans le geste utilisateur
  // (sinon les navigateurs bloquent le popup après un await), d'où l'ouverture
  // immédiate d'un onglet vide qu'on redirige une fois le save terminé.
  const handlePreviewClick = async (e) => {
    const save = pendingSaveRef.current?.save
    if (!save || !urlApercuBloc) return // pas de formulaire ouvert : on laisse le <a> ouvrir naturellement
    e.preventDefault()
    const url = urlApercuBloc
    const w = window.open('about:blank', '_blank')
    try {
      await save()
    } catch (_) { /* ne pas bloquer la prévisualisation si le save échoue */ }
    if (w) w.location.replace(url)
  }

  if (!block) {
    return (
      <div className={styles.inspector}>
        <div className={styles.emptyInspector}>
          <svg width="28" height="28" viewBox="0 0 28 28" fill="none">
            <rect x="3" y="5" width="22" height="18" rx="3" stroke="currentColor" strokeWidth="1.2"/>
            <path d="M8 10h12M8 14h8M8 18h10" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
          </svg>
          <p>Sélectionne un bloc pour le configurer</p>
        </div>
      </div>
    )
  }

  return (
    <div className={styles.inspector}>
      <div className={styles.inspectorHeader}>
        <div className={styles.inspectorNameWrap}>
          <span className={styles.inspectorTypeTag}>{BLOCK_LABELS[block.type] || block.type}</span>
          {editingName ? (
            <input
              className={styles.blockNameInput}
              value={blockName}
              onChange={(e) => setBlockName(e.target.value)}
              onBlur={commitName}
              onKeyDown={(e) => {
                if (e.key === 'Enter')  e.target.blur()
                if (e.key === 'Escape') { setEditingName(false); setBlockName(block?.settings?.name || '') }
              }}
              autoFocus
              placeholder={`Nom du bloc (ex : Bloc intro)`}
            />
          ) : (
            <button className={styles.blockNameBtn} onClick={() => setEditingName(true)} title="Renommer ce bloc">
              {blockName || <span className={styles.blockNamePlaceholder}>Ajouter un nom…</span>}
              <svg width="11" height="11" viewBox="0 0 14 14" fill="none" className={styles.editNameIcon}>
                <path d="M9.5 2.5l2 2L4 12H2v-2L9.5 2.5z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round"/>
              </svg>
            </button>
          )}
        </div>
        <a
          href={urlApercuBloc}
          target="_blank"
          rel="noreferrer"
          className={styles.previewBlockBtn}
          title="Prévisualiser ce bloc"
          onClick={handlePreviewClick}
        >
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
            <path d="M1 8s3-5 7-5 7 5 7 5-3 5-7 5-7-5-7-5z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round"/>
            <circle cx="8" cy="8" r="2" stroke="currentColor" strokeWidth="1.3"/>
          </svg>
        </a>
      </div>
      {/* ── Groupe de randomisation inter-blocs ────────────────────────── */}
      <div className={styles.randomGroupRow}>
        <label className={styles.randomGroupLabel}>
          Groupe de randomisation
          <Tooltip text="Les blocs partageant le même groupe (A, B, C…) verront leur ordre mélangé entre eux pour chaque participant. Laissez vide pour garder ce bloc à sa position fixe." />
        </label>
        <select
          className={`form-input ${styles.randomGroupSelect}`}
          value={randomGroup}
          onChange={(e) => {
            const v = e.target.value
            setRandomGroup(v)
            onSaveBlock(block.id, { ...block.settings, randomGroup: v || null })
          }}
        >
          <option value="">Aucun (position fixe)</option>
          <option value="A">Groupe A</option>
          <option value="B">Groupe B</option>
          <option value="C">Groupe C</option>
          <option value="D">Groupe D</option>
        </select>
        <span className={styles.noteAutoCourte}>enregistré automatiquement</span>
      </div>

      {block.type === 'WELCOME'     && <WelcomeInspector     block={block} onSave={onSaveBlock} />}
      {block.type === 'INSTRUCTION' && <InstructionInspector block={block} onSave={onSaveBlock} />}
      {block.type === 'DEBRIEFING'  && <DebriefingInspector  block={block} onSave={onSaveBlock} />}
      {block.type === 'QUESTION'    && (
        <QuestionBlockInspector
          block={block}
          studyId={studyId}
          onSaveBlock={onSaveBlock}
          onSaveQuestion={onSaveQuestion}
          onDeleteQuestion={onDeleteQuestion}
          onDuplicateQuestion={onDuplicateQuestion}
          pendingSaveRef={pendingSaveRef}
        />
      )}
      {block.type === 'STIMULUS' && <StimulusInspector block={block} onSaveBlock={onSaveBlock} />}
      {block.type === 'LOGIC'    && <LogicInspector    block={block} studyId={studyId} onSave={onSaveBlock} />}
    </div>
  )
}
