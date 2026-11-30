import { useState } from 'react'
import toast from 'react-hot-toast'
import api from '../../lib/api'
import { useCleApercu, useChangerCleApercu, lienApercu } from '../../lib/apercu'
import styles from './ParticipationLinkPanel.module.css'

const FRONTEND_URL = typeof window !== 'undefined'
  ? window.location.origin
  : (process.env.NEXT_PUBLIC_FRONTEND_URL || 'http://localhost:3000')

export default function ParticipationLinkPanel({ study, onStatusChange }) {
  const [open, setOpen] = useState(false)
  const [publishing, setPublishing] = useState(false)

  const studyUrl = `${FRONTEND_URL}/run/${study.id}`
  const kioskUrl = `${studyUrl}?kiosk=1`
  const cleApercu = useCleApercu(study.id)
  const changerCleApercu = useChangerCleApercu(study.id)
  const apercuUrl = cleApercu ? `${FRONTEND_URL}${lienApercu(study.id, cleApercu)}` : ''

  const copy = (text) => {
    navigator.clipboard.writeText(text).then(() => toast.success('Copié !'))
  }

  const handleNouveauLienApercu = async () => {
    if (!window.confirm('Créer un nouveau lien d\'aperçu ?\n\nL\'ancien lien ne fonctionnera plus : les personnes qui l\'ont reçu devront recevoir le nouveau.')) return
    try {
      await changerCleApercu()
      toast.success('Nouveau lien d\'aperçu créé.')
    } catch (err) {
      toast.error(err?.response?.data?.error || 'Erreur lors du changement de lien.')
    }
  }

  const handlePublish = async () => {
    setPublishing(true)
    try {
      await api.patch(`/api/studies/${study.id}/status`, { status: 'COLLECTING' })
      toast.success('Étude publiée — les participants peuvent maintenant y accéder.')
      onStatusChange?.()
    } catch (err) {
      // Le serveur explique un refus (ex. traductions incomplètes) : on le montre.
      toast.error(err?.response?.data?.error || 'Erreur lors de la publication.', { duration: 8000 })
    } finally {
      setPublishing(false)
    }
  }

  const handleClose = async () => {
    setPublishing(true)
    try {
      await api.patch(`/api/studies/${study.id}/status`, { status: 'ARCHIVED' })
      toast.success('Collecte terminée.')
      onStatusChange?.()
    } catch {
      toast.error('Erreur.')
    } finally {
      setPublishing(false)
    }
  }

  const isCollecting = study.status === 'COLLECTING'
  // Étude multilingue : un lien par langue (la langue est imposée par le lien).
  const i18n = study.metadata?.i18n
  const languages = Array.isArray(i18n?.languages) ? i18n.languages : []
  const defaultLang = i18n?.defaultLang || 'fr'

  return (
    <div className={styles.wrap}>
      <button className={`btn btn-secondary btn-sm ${styles.triggerBtn}`} onClick={() => setOpen(!open)}>
        Lien participation
      </button>

      {open && (
        <>
          <div className={styles.overlay} onClick={() => setOpen(false)} />
          <div className={styles.panel}>
            <div className={styles.panelHeader}>
              <span className={styles.panelTitle}>Portail participant</span>
              <button className={styles.closeBtn} onClick={() => setOpen(false)}>✕</button>
            </div>

            <div className={styles.panelBody}>

              {/* Statut & publication */}
              <div className={styles.statusRow}>
                <span className={`badge badge-${STATUS_COLOR[study.status]}`}>
                  {STATUS_LABEL[study.status]}
                </span>
                {!isCollecting && (
                  <button
                    className="btn btn-primary btn-sm"
                    onClick={handlePublish}
                    disabled={publishing}
                  >
                    Publier (passer en COLLECTING)
                  </button>
                )}
                {isCollecting && (
                  <button
                    className="btn btn-danger btn-sm"
                    onClick={handleClose}
                    disabled={publishing}
                  >
                    Fermer la collecte
                  </button>
                )}
              </div>

              {!isCollecting && (
                <div className={styles.warningBox}>
                  L'étude doit être en statut <strong>COLLECTING</strong> pour que les participants puissent y accéder.
                </div>
              )}

              {/* URL standard — participation en ligne */}
              <div className={styles.linkGroup}>
                <div className={styles.linkLabel}>🌐 URL passation en ligne</div>
                <div className={styles.linkRow}>
                  <input className={`form-input ${styles.linkInput}`} readOnly value={studyUrl} />
                  <button className="btn btn-secondary btn-sm" onClick={() => copy(studyUrl)}>Copier</button>
                  <a href={studyUrl} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm">Ouvrir</a>
                </div>
                <div className={styles.linkNote}>
                  <strong>1 poste = 1 participant·e.</strong> C'est aussi cette URL à fournir
                  aux plateformes de recrutement comme Prolific, qui y ajoutent automatiquement
                  l'identifiant du·de la participant·e.
                </div>
              </div>

              {/* Étude monolingue : signaler que l'option existe */}
              {languages.length === 0 && (
                <div className={styles.linkGroup}>
                  <div className={styles.linkLabel}>🌍 Liens par langue</div>
                  <div className={styles.linkNote}>
                    Cette étude est en une seule langue. Pour la proposer aussi en anglais
                    (ou dans une autre langue), ajoutez la langue dans l'onglet
                    <strong> « Mise en forme et langues »</strong> : un lien par langue apparaîtra ici.
                  </div>
                </div>
              )}

              {/* Liens par langue (étude multilingue) */}
              {languages.length > 0 && (
                <div className={styles.linkGroup}>
                  <div className={styles.linkLabel}>🌍 Liens par langue</div>
                  {[defaultLang, ...languages].map((l) => {
                    const url = `${studyUrl}?lang=${l}`
                    return (
                      <div key={l} className={styles.linkRow} style={{ marginBottom: 6 }}>
                        <span style={{ minWidth: 86, fontSize: 12, fontWeight: 600, color: 'var(--gray-600)' }}>{LANG_NAMES[l] || l}</span>
                        <input className={`form-input ${styles.linkInput}`} readOnly value={url} />
                        <button className="btn btn-secondary btn-sm" onClick={() => copy(url)}>Copier</button>
                        <a href={url} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm">Ouvrir</a>
                      </div>
                    )
                  })}
                  <div className={styles.linkNote}>
                    La langue est <strong>fixée par le lien</strong> : le·la participant·e ne la choisit pas.
                    Pour le présentiel, ajoutez <code>&amp;lang=…</code> à l'URL poste partagé. Les données
                    de toutes les langues arrivent dans le même export, avec une colonne <code>lang</code>.
                  </div>
                </div>
              )}

              {/* URL passation en présentiel (poste partagé) */}
              <div className={styles.linkGroup}>
                <div className={styles.linkLabel}>🖥️ URL passation en présentiel (poste partagé)</div>
                <div className={styles.linkRow}>
                  <input className={`form-input ${styles.linkInput}`} readOnly value={kioskUrl} />
                  <button className="btn btn-secondary btn-sm" onClick={() => copy(kioskUrl)}>Copier</button>
                  <a href={kioskUrl} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm">Ouvrir</a>
                </div>
                <div className={styles.linkNote}>
                  <strong>1 poste = N participant·e·s.</strong> Plusieurs participant·e·s à
                  tour de rôle sur le même ordinateur. Chaque passation démarre avec une
                  identité neuve : ordre des blocs et session indépendants. À la fin, un
                  bouton <strong>« Démarrer nouvelle passation »</strong> permet d'enchaîner
                  avec la personne suivante. Plusieurs postes peuvent l'utiliser en parallèle.
                </div>
              </div>

              {/* Lien d'aperçu à partager (collègues sans compte) */}
              <div className={styles.linkGroup}>
                <div className={styles.linkLabel}>👀 Lien d'aperçu (pour relire l'étude)</div>
                <div className={styles.linkRow}>
                  <input className={`form-input ${styles.linkInput}`} readOnly value={apercuUrl || 'Chargement…'} />
                  <button className="btn btn-secondary btn-sm" onClick={() => copy(apercuUrl)} disabled={!apercuUrl}>Copier</button>
                  <a href={apercuUrl || undefined} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm">Ouvrir</a>
                </div>
                <div className={styles.linkNote}>
                  Montre l'étude, <strong>même en brouillon</strong>, sans enregistrer de réponses.
                  À envoyer à des collègues, même sans compte MindCraft research. Toute personne qui a
                  ce lien peut voir l'étude : en cas de doute,{' '}
                  <button type="button" className={styles.inlineLinkBtn} onClick={handleNouveauLienApercu}>
                    créez un nouveau lien
                  </button>{' '}(l'ancien ne fonctionnera plus).
                </div>
              </div>

            </div>
          </div>
        </>
      )}
    </div>
  )
}

const LANG_NAMES = {
  fr: 'Français', en: 'English', de: 'Deutsch', es: 'Español', it: 'Italiano', nl: 'Nederlands', pt: 'Português',
}
const STATUS_LABEL = {
  DRAFT: 'Brouillon', REVIEW: 'En révision',
  VALIDATED: 'Validée', COLLECTING: 'En collecte', ARCHIVED: 'Archivée',
}
const STATUS_COLOR = {
  DRAFT: 'gray', REVIEW: 'amber', VALIDATED: 'teal', COLLECTING: 'blue', ARCHIVED: 'coral',
}
