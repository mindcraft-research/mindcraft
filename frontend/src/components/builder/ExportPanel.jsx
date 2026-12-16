import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import api from '../../lib/api'
import CitationModal from '../CitationModal'
import ResetStudyDataModal from './ResetStudyDataModal'
import AnonymisationPanel from './AnonymisationPanel'
import { VERSIONS, dateLongue } from '../../lib/citation'
import styles from './ExportPanel.module.css'

export default function ExportPanel({ studyId, studyName, studyStatus }) {
  const queryClient = useQueryClient()
  const [resetOpen, setResetOpen] = useState(false)
  const [loading, setLoading] = useState(null) // 'csv' | 'csv-trials' | 'excel' | 'codebook'
  const [citationOpen, setCitationOpen] = useState(false)
  // Inclure l'heure d'arrivée sur chaque bloc (1 colonne par bloc). Utile
  // pour détecter les passations bâclées (temps anormalement court par page).
  // Décoché par défaut : la majorité des analyses se basent sur le temps
  // total (déjà fourni dans les colonnes start/end/duration).
  const [includePageTimings, setIncludePageTimings] = useState(false)
  // Temps de réponse par question (ms). Décoché par défaut : garde le format
  // habituel du CSV pour les scripts d'analyse existants.
  const [includeRt, setIncludeRt] = useState(false)
  // N'exporter que les participants ayant terminé (statut COMPLETED). Décoché
  // par défaut : les exports restent identiques à ce qu'ils étaient.
  const [completedOnly, setCompletedOnly] = useState(false)
  // Colonne `appareil` (ordinateur / mobile / tablette) dans les exports par
  // participant. Décoché par défaut : colonne absente, exports inchangés.
  const [includeDevice, setIncludeDevice] = useState(false)
  // Colonne `version_etude` : version de l'étude vue par chaque participant.
  const [includeVersion, setIncludeVersion] = useState(false)
  // CSV : apostrophe devant une réponse qui commence par = + - @ (Excel la
  // lirait comme une formule). Décoché par défaut : CSV inchangés.
  const [protegerExcel, setProtegerExcel] = useState(false)
  // Section « Vérifier les réponses libres » (anonymisation) dépliée ou non.
  const [anonymOuvert, setAnonymOuvert] = useState(false)
  // Exporter les réponses d'origine, sans les masques (propriétaire seulement).
  const [exportBrut, setExportBrut] = useState(false)
  // Dernier fichier généré : { type, url, filename } (lien de secours).
  const [lastFile, setLastFile] = useState(null)

  // Compteur par statut (même calcul que le suivi du recrutement).
  const { data: recruitment } = useQuery({
    queryKey: ['recruitment', studyId],
    queryFn: async () => (await api.get(`/api/studies/${studyId}/recruitment`)).data,
    enabled: !!studyId,
  })
  const parStatut = recruitment?.byStatus

  const download = async (type, filename, mime) => {
    if (loading) return
    setLoading(type)
    try {
      // Les options « temps par page » et « temps de réponse » ne s'appliquent
      // qu'au CSV Questionnaire ; « uniquement terminés » à tous les exports
      // de données (pas à la structure JSON, qui n'en contient aucune).
      const opts = []
      if (type === 'csv' && includePageTimings) opts.push('pageTimings=1')
      if (type === 'csv' && includeRt) opts.push('rt=1')
      if (completedOnly && type !== 'json' && type !== 'structure-zip') opts.push('completed=1')
      // Type d'appareil : exports avec une ligne par participant uniquement.
      if (includeDevice && ['csv', 'excel', 'ods'].includes(type)) opts.push('device=1')
      if (includeVersion && ['csv', 'excel', 'ods'].includes(type)) opts.push('studyVersion=1')
      if (protegerExcel && type.startsWith('csv')) opts.push('excel=1')
      if (exportBrut && ['csv', 'excel', 'ods'].includes(type)) opts.push('brut=1')
      const params = opts.length ? `?${opts.join('&')}` : ''
      const res = await api.get(`/api/studies/${studyId}/export/${type}${params}`, { responseType: 'blob' })
      const url = URL.createObjectURL(new Blob([res.data], { type: mime }))
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      document.body.appendChild(a)
      a.click()
      a.remove()
      // Lien de secours : le fichier arrive après la requête, une fois le
      // geste du clic « consommé » ; Edge et Chrome peuvent alors bloquer le
      // téléchargement sans rien afficher (« téléchargements automatiques »).
      // Un clic sur ce lien est un vrai geste : il n'est jamais bloqué.
      // L'URL n'est pas révoquée tout de suite (révoquée juste après le clic,
      // certains navigateurs annulent le téléchargement).
      if (lastFile?.url) URL.revokeObjectURL(lastFile.url)
      setLastFile({ type, url, filename })
    } catch (err) {
      console.error(err)
      // Avant, l'erreur n'allait qu'à la console : le clic semblait sans effet.
      let detail = ''
      try {
        const body = err?.response?.data
        const txt = body instanceof Blob ? await body.text() : ''
        detail = (txt && JSON.parse(txt).error) || ''
      } catch { /* corps non JSON */ }
      const status = err?.response?.status
      toast.error(
        status
          ? `Export impossible (erreur ${status})${detail ? ` : ${detail}` : ''}.`
          : 'Export impossible : le serveur ne répond pas. Réessayez dans un instant.',
        { duration: 8000 }
      )
    } finally {
      setLoading(null)
    }
  }

  const safeName = studyName?.replace(/[^\w]/g, '_') || studyId

  const exports = [
    {
      id: 'csv',
      label: 'Réponses aux questionnaires (CSV)',
      desc: 'Format large : un participant par ligne, une colonne par code de question. Inclut les conditions expérimentales. Colonne « redemarrages » : nombre de fois où le participant a recommencé l\'étude depuis le début (0 = d\'une traite), puis « redemarrage_blocs » : le bloc où chaque redémarrage a eu lieu.',
      icon: '⬛',
      ext: '.csv',
      mime: 'text/csv',
      filename: `questions_${safeName}.csv`,
    },
    {
      id: 'csv-trials',
      label: 'Tâches MindCraft research : temps de réaction (CSV)',
      desc: 'Un essai par ligne : fichier stimulus, touche, TR (ms), correct. Inclut les conditions.',
      icon: '⬛',
      ext: '.csv',
      mime: 'text/csv',
      filename: `trials_${safeName}.csv`,
    },
    {
      id: 'csv-external',
      label: 'Tâches externes (CSV)',
      desc: 'Résultats des tâches externes embarquées : un essai par ligne avec toutes les colonnes spécifiques de la tâche.',
      icon: '⬛',
      ext: '.csv',
      mime: 'text/csv',
      filename: `external_${safeName}.csv`,
    },
    {
      id: 'csv-external-markers',
      label: 'Marqueurs des tâches externes (CSV)',
      desc: 'Marqueurs envoyés par les tâches externes (mindcraft:marker), enregistrés au fil de la tâche : un marqueur par ligne, horodaté, avec ses données d\'essai. Disponible aussi pour une tâche interrompue (colonne partial = 1).',
      icon: '⬛',
      ext: '.csv',
      mime: 'text/csv',
      filename: `external_markers_${safeName}.csv`,
    },
    {
      id: 'excel',
      label: 'Classeur Excel (.xlsx)',
      desc: 'Classeur Excel avec tous les onglets : Sessions, Questions, Stimulus RT, Tâches externes. L\'onglet Sessions indique les redémarrages (colonne « redemarrages »). Format Microsoft (.xlsx).',
      icon: '⬛',
      ext: '.xlsx',
      mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      filename: `export_${safeName}.xlsx`,
    },
    {
      id: 'ods',
      label: 'Classeur au format ouvert (.ods)',
      desc: 'Mêmes données que l\'export Excel, au format ouvert OpenDocument (.ods, ISO 26300). Compatible LibreOffice, OnlyOffice, Excel récent.',
      icon: '⬛',
      ext: '.ods',
      mime: 'application/vnd.oasis.opendocument.spreadsheet',
      filename: `export_${safeName}.ods`,
    },
    {
      id: 'codebook',
      label: 'Codebook (PDF)',
      desc: 'Documentation de toutes les variables : codes, libellés, échelles, modalités, design.',
      icon: '⬛',
      ext: '.pdf',
      mime: 'application/pdf',
      filename: `codebook_${safeName}.pdf`,
    },
    {
      id: 'json',
      label: "Structure de l'étude (JSON)",
      desc: "Sauvegarde complète du design (blocs, questions, séquences, métadonnées Open Science). Aucune donnée participant. Réimportable (Importer une étude, dans un projet), sans les fichiers des tâches. Format documenté, réutilisable pour migrer vers une autre plateforme.",
      icon: '⬛',
      ext: '.json',
      mime: 'application/json',
      filename: `mindcraft_structure_${safeName}.json`,
    },
    {
      id: 'structure-zip',
      label: 'Structure + fichiers (ZIP)',
      desc: "La même structure, avec les images, sons et vidéos des tâches et des questions. Pour recréer l'étude à l'identique, sur cette plateforme ou une autre instance (Importer une étude, dans un projet). Aucune donnée participant.",
      icon: '⬛',
      ext: '.zip',
      mime: 'application/zip',
      filename: `mindcraft_structure_${safeName}.zip`,
    },
  ]

  // Les fichiers sont rangés par intention : on choisit d'abord ce que l'on
  // veut obtenir, puis le fichier.
  const GROUPES = [
    {
      titre: 'Les réponses aux questionnaires',
      quand: 'À utiliser quand vous analysez les réponses dans R, Python, SPSS, jamovi ou Excel. Un participant par ligne, une colonne par question.',
      ids: ['csv'],
    },
    {
      titre: 'Les résultats des tâches',
      quand: 'À utiliser quand votre étude contient une tâche : temps de réaction, touches pressées, essais. Un essai par ligne.',
      ids: ['csv-trials', 'csv-external', 'csv-external-markers'],
    },
    {
      titre: 'Tout dans un seul fichier',
      quand: 'À utiliser quand vous voulez tout regarder d’un coup dans un tableur : un onglet par type de données.',
      ids: ['excel', 'ods'],
    },
    {
      titre: 'Pour documenter, archiver ou réutiliser l’étude',
      quand: 'À utiliser quand vous déposez vos données, rédigez un article ou voulez recréer l’étude ailleurs. La structure ne contient aucune donnée de participant.',
      ids: ['codebook', 'json', 'structure-zip'],
    },
  ]

  return (
    <div className={styles.wrap}>
      <div className={styles.intro}>
        <h2 className={styles.title}>Export des données</h2>
        <p className={styles.subtitle}>
          Choisissez ci-dessous ce que vous voulez obtenir. Vous pouvez télécharger à tout
          moment, même pendant la collecte. La condition attribuée à chaque participant
          figure dans tous les fichiers de données.
        </p>
      </div>

      {/* Filtre commun à tous les exports de données + compteur par statut. */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap',
        padding: '12px 16px', marginBottom: 16, border: '1px solid var(--gray-200)',
        borderRadius: 10, background: 'var(--gray-50)',
      }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, color: 'var(--gray-700)', cursor: 'pointer' }}>
          <input type="checkbox" checked={completedOnly} onChange={(ev) => setCompletedOnly(ev.target.checked)} style={{ cursor: 'pointer' }} />
          <span>
            Uniquement les participants ayant terminé
            <span style={{ color: 'var(--gray-500)' }}> (exclut les passations en cours ou abandonnées)</span>
            <span style={{ marginLeft: 6, color: 'var(--gray-400)' }} title="S'applique à tous les exports de données (questionnaires, essais, tâches externes, Excel, ODS, codebook). Les participants en cours ou abandonnés sont alors exclus, avec toutes leurs réponses. Un participant est « terminé » dès qu'il arrive sur le Message de fin (ou passe le dernier bloc s'il n'y en a pas).">
              ⓘ
            </span>
          </span>
        </label>
        <details style={{ flexBasis: '100%', order: 3 }}>
          <summary style={{ fontSize: 13, color: 'var(--gray-600)', cursor: 'pointer' }}>Options avancées</summary>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10 }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, color: 'var(--gray-700)', cursor: 'pointer' }}>
          <input type="checkbox" checked={includeDevice} onChange={(ev) => setIncludeDevice(ev.target.checked)} style={{ cursor: 'pointer' }} />
          <span>
            Inclure le type d&apos;appareil
            <span style={{ color: 'var(--gray-500)' }}> : ajoute une colonne ordinateur, mobile ou tablette</span>
            <span style={{ marginLeft: 6, color: 'var(--gray-400)' }} title="Ajoute une colonne « appareil » (ordinateur, mobile ou tablette) aux exports par participant : CSV questionnaires et onglet Sessions des exports Excel / ODS. Le type est déduit du navigateur du participant ; la détection n'est pas fiable à 100 % : certaines tablettes (iPad récents) peuvent se présenter comme des ordinateurs, et un navigateur peut déclarer un autre appareil. À utiliser comme indication, pas comme critère d'exclusion certain. Vide si le type n'a pas pu être déterminé.">
              ⓘ
            </span>
          </span>
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, color: 'var(--gray-700)', cursor: 'pointer' }}>
          <input type="checkbox" checked={includeVersion} onChange={(ev) => setIncludeVersion(ev.target.checked)} style={{ cursor: 'pointer' }} />
          <span>
            Inclure la version de l&apos;étude
            <span style={{ color: 'var(--gray-500)' }}> : utile si l&apos;étude a changé pendant la collecte</span>
            <span style={{ marginLeft: 6, color: 'var(--gray-400)' }} title="Ajoute une colonne « version_etude » aux exports par participant (CSV questionnaires, onglet Sessions Excel / ODS) : le numéro de version de l'étude que le participant a passée. Utile si l'étude a été modifiée pendant la collecte, pour savoir qui a vu quelle version. Vide pour les participants passés avant l'ajout de cette mesure.">
              ⓘ
            </span>
          </span>
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, color: 'var(--gray-700)', cursor: 'pointer' }}>
          <input type="checkbox" checked={protegerExcel} onChange={(ev) => setProtegerExcel(ev.target.checked)} style={{ cursor: 'pointer' }} />
          <span>
            Protéger les CSV pour Excel
            <span style={{ color: 'var(--gray-500)' }}> : à cocher seulement si vous ouvrez les CSV dans Excel</span>
            <span style={{ marginLeft: 6, color: 'var(--gray-400)' }} title="Pour les fichiers CSV seulement. Une réponse qui commence par = + - ou @ (par exemple « =LIEN_HYPERTEXTE(…) ») serait lue par Excel comme une formule : avec cette option, une apostrophe est ajoutée devant pour qu'elle reste du texte. Les nombres (-3, +2.5) ne sont jamais modifiés. Les exports Excel et ODS sont déjà protégés. Laissez décoché si vous analysez les CSV avec R, Python ou SPSS : l'apostrophe apparaîtrait dans les données.">
              ⓘ
            </span>
          </span>
        </label>
          </div>
        </details>
        {parStatut && (
          <span style={{ fontSize: 12.5, color: 'var(--gray-500)' }}>
            {parStatut.COMPLETED || 0} terminé{(parStatut.COMPLETED || 0) > 1 ? 's' : ''}
            {' · '}{(parStatut.ALLOCATED || 0) + (parStatut.IN_PROGRESS || 0)} en cours
            {' · '}{parStatut.ABANDONED || 0} abandonné{(parStatut.ABANDONED || 0) > 1 ? 's' : ''}
          </span>
        )}
      </div>

      {/* Anonymisation : masquer les passages identifiants des réponses
          libres AVANT l'export. Les masques s'appliquent à tous les exports. */}
      <div style={{ padding: '12px 16px', marginBottom: 16, border: '1px solid var(--gray-200)', borderRadius: 10, background: 'var(--gray-50)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <strong style={{ fontSize: 14, color: 'var(--gray-800)' }}>Vérifier les réponses libres avant l’export</strong>
            <div style={{ fontSize: 12.5, color: 'var(--gray-500)', marginTop: 2 }}>
              Masquez les noms, e-mails, lieux… que les participants ont pu écrire : « Paul Durand » devient « [NOM] » dans les réponses exportées.
            </div>
          </div>
          <button type="button" className="btn btn-sm" onClick={() => setAnonymOuvert((o) => !o)}>
            {anonymOuvert ? 'Fermer' : 'Vérifier les réponses'}
          </button>
        </div>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: 'var(--gray-600)', marginTop: 8, cursor: 'pointer' }}>
          <input type="checkbox" checked={exportBrut} onChange={(ev) => setExportBrut(ev.target.checked)} style={{ cursor: 'pointer' }} />
          <span>
            Exporter les réponses d&apos;origine (non masquées)
            <span style={{ marginLeft: 6, color: 'var(--gray-400)' }} title="Pour les exports CSV questionnaires, Excel et ODS : les passages masqués apparaissent tels que les participants les ont écrits. Réservé au propriétaire du projet. Chaque export de ce type est noté dans le cahier de labo.">ⓘ</span>
          </span>
        </label>
        {anonymOuvert && <div style={{ marginTop: 12 }}><AnonymisationPanel studyId={studyId} studyStatus={studyStatus} /></div>}
      </div>

      {GROUPES.map((g) => (
      <section key={g.titre} style={{ marginBottom: 28 }}>
        <h3 style={{ margin: '0 0 4px', fontSize: 16, fontFamily: 'var(--font-heading)', color: 'var(--text-primary)' }}>{g.titre}</h3>
        <p style={{ margin: '0 0 12px', fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>{g.quand}</p>
      <div className={styles.grid}>
        {exports.filter((e) => g.ids.includes(e.id)).map((e) => (
          <div key={e.id} className={styles.card}>
            <div className={styles.cardHeader}>
              <span className={styles.cardExt}>{e.ext.toUpperCase()}</span>
              <span className={styles.cardLabel}>{e.label}</span>
            </div>
            <p className={styles.cardDesc}>{e.desc}</p>

            {/* Option exclusive au CSV Questionnaire : inclure une colonne
                par bloc avec l'heure d'arrivée. */}
            {e.id === 'csv' && (
              <label style={{
                display: 'flex', alignItems: 'center', gap: 8,
                fontSize: 12, color: 'var(--gray-600)', marginTop: 4, marginBottom: 8, cursor: 'pointer',
              }}>
                <input
                  type="checkbox"
                  checked={includePageTimings}
                  onChange={(ev) => setIncludePageTimings(ev.target.checked)}
                  style={{ cursor: 'pointer' }}
                />
                <span>
                  Inclure le temps par page
                  <span style={{ marginLeft: 6, color: 'var(--gray-400)' }} title="Ajoute une colonne par bloc avec l'heure d'arrivée. Utile pour détecter les passations bâclées (temps anormalement court par page).">
                    ⓘ
                  </span>
                </span>
              </label>
            )}
            {e.id === 'csv' && (
              <label style={{
                display: 'flex', alignItems: 'center', gap: 8,
                fontSize: 12, color: 'var(--gray-600)', marginTop: 0, marginBottom: 8, cursor: 'pointer',
              }}>
                <input
                  type="checkbox"
                  checked={includeRt}
                  onChange={(ev) => setIncludeRt(ev.target.checked)}
                  style={{ cursor: 'pointer' }}
                />
                <span>
                  Inclure le temps de réponse par question
                  <span style={{ marginLeft: 6, color: 'var(--gray-400)' }} title="Ajoute une colonne rt_<code> par question : délai en millisecondes entre l'affichage de la page et la dernière modification de la réponse. Vide pour les réponses enregistrées avant l'ajout de cette mesure.">
                    ⓘ
                  </span>
                </span>
              </label>
            )}

            {/* Un export à la fois : les autres boutons sont désactivés
                pendant la génération (avant, leurs clics étaient ignorés
                sans rien montrer). */}
            <button
              className={`btn btn-primary btn-sm ${styles.dlBtn}`}
              onClick={() => download(e.id, e.filename, e.mime)}
              disabled={!!loading}
            >
              {loading === e.id ? 'Génération…' : 'Télécharger'}
            </button>
            {lastFile?.type === e.id && loading !== e.id && (
              <a
                href={lastFile.url}
                download={lastFile.filename}
                style={{ display: 'block', marginTop: 8, fontSize: 12, color: 'var(--gray-600)', textAlign: 'center' }}
              >
                Le téléchargement n&apos;a pas démarré ? Cliquez ici.
              </a>
            )}
          </div>
        ))}
      </div>
      </section>
      ))}

      <div className={styles.citeBanner}>
        <div className={styles.citeBannerText}>
          <h3 className={styles.citeBannerTitle}>
            📚 Pensez à citer MindCraft research
          </h3>
          <p className={styles.citeBannerDesc}>
            Si vous publiez ou partagez les données collectées avec
            MindCraft research, merci de citer la plateforme dans vos articles,
            mémoires ou rapports. Citation disponible aux formats APA,
            BibTeX et RIS. Citez la version utilisée pendant votre collecte :
            {' '}v{VERSIONS[1].version} pour une étude collectée avant le {dateLongue(VERSIONS[0].inUseFrom)},
            {' '}v{VERSIONS[0].version} à partir de cette date.
          </p>
        </div>
        <button
          type="button"
          className={`btn btn-primary btn-sm ${styles.citeBannerBtn}`}
          onClick={() => setCitationOpen(true)}
        >
          Obtenir la citation
        </button>
      </div>

      {/* Zone de réinitialisation des données. Volontairement placée en bas
          de l'onglet Export car c'est là que l'utilisateur·rice voit ses
          données suspectes (sessions de test parasites avant la vraie
          collecte, doublons, etc.). Issue #83 relance. */}
      <div style={{
        marginTop: 32, padding: 20, border: '1px solid #FECACA',
        borderRadius: 12, background: '#FEF2F2',
      }}>
        <h3 style={{ margin: 0, marginBottom: 6, fontSize: 16, color: '#991B1B' }}>
          🧹 Réinitialiser les données collectées
        </h3>
        <p style={{ margin: 0, marginBottom: 12, fontSize: 13.5, color: '#7F1D1D', lineHeight: 1.55 }}>
          Supprime toutes les sessions de participation et leurs réponses pour cette
          étude. La structure (blocs, questions, design) est conservée. Utile pour
          repartir d'une base propre après une phase de tests, avant le lancement de
          la vraie collecte. Action <strong>irréversible</strong>.
        </p>
        <button
          type="button"
          className="btn btn-danger btn-sm"
          onClick={() => setResetOpen(true)}
        >
          Réinitialiser les données…
        </button>
      </div>

      <CitationModal
        open={citationOpen}
        onClose={() => setCitationOpen(false)}
      />

      <ResetStudyDataModal
        studyId={studyId}
        studyName={studyName}
        studyStatus={studyStatus}
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        onDone={() => {
          // Invalide les caches susceptibles d'afficher le nombre de sessions
          // ou les données collectées (page étude, dashboard projet, etc.).
          queryClient.invalidateQueries({ queryKey: ['study', studyId] })
        }}
      />
    </div>
  )
}
