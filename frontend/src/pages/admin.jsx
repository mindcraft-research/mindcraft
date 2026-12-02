import { useState, useEffect } from 'react'
import { useRouter } from 'next/router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import Layout from '../components/Layout'
import api from '../lib/api'
import useAuthStore from '../lib/authStore'
import { confirmDelete } from '../lib/confirm'
import styles from './admin.module.css'

// Hook : état d'ouverture/fermeture d'une section, mémorisé dans localStorage
// pour que l'admin retrouve son layout d'une visite à l'autre.
function useCollapsedSection(key, defaultCollapsed = false) {
  const storageKey = `mc-admin-section-${key}-collapsed`
  const [collapsed, setCollapsed] = useState(defaultCollapsed)
  // Charger l'état persisté au montage (côté client uniquement, sinon SSR
  // se plaint d'incohérence entre serveur et client).
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(storageKey)
      if (stored !== null) setCollapsed(stored === 'true')
    } catch { /* localStorage indispo (mode privé strict) → on garde le défaut */ }
  }, [storageKey])
  const toggle = () => {
    setCollapsed((prev) => {
      const next = !prev
      try { window.localStorage.setItem(storageKey, String(next)) } catch {}
      return next
    })
  }
  return [collapsed, toggle]
}

// Petit chevron SVG qui pivote selon l'état (▼ ouvert / ▶ fermé)
function CollapseChevron({ collapsed }) {
  return (
    <svg
      width="12" height="12" viewBox="0 0 16 16" fill="none"
      style={{
        marginRight: 8,
        transform: collapsed ? 'rotate(-90deg)' : 'none',
        transition: 'transform 0.15s',
        flexShrink: 0,
      }}
      aria-hidden="true"
    >
      <path d="M3 6l5 5 5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  )
}

const STATUS_LABELS = {
  etudiant_l: 'Licence', etudiant_m: 'Master', doctorant: 'Doctorant·e',
  mcf: 'MCF', professeur: 'PU', chercheur: 'Chercheur·se',
  ingenieur: 'IR', postdoc: 'Post-doc', autre: 'Autre',
}
const DISCIPLINE_LABELS = {
  psycho_sociale: 'Psycho. sociale', psycho_cognitive: 'Psycho. cognitive',
  psycho_dev: 'Psycho. développement', psycho_clinique: 'Psycho. clinique',
  psycho_travail: 'Psycho. travail', neuropsycho: 'Neuropsychologie',
  neurosciences: 'Neurosciences', sciences_co: 'Sciences cognitives',
  sociologie: 'Sociologie', sciences_educ: 'Sc. éducation',
  linguistique: 'Linguistique', economie: 'Éco. comportementale',
  marketing: 'Marketing', ergonomie: 'Ergonomie',
  info_comm: 'Info-comm', autre: 'Autre',
}

const FEEDBACK_TYPE_LABELS = { BUG: 'Bug', SUGGESTION: 'Suggestion', FEATURE: 'Fonctionnalité' }
const FEEDBACK_STATUS_LABELS = { OPEN: 'Ouvert', SEEN: 'Lu', RESOLVED: 'Résolu' }

const CHART_COLORS = [
  '#4F46E5', '#0D9488', '#F59E0B', '#EF4444', '#8B5CF6',
  '#EC4899', '#06B6D4', '#84CC16', '#F97316', '#6366F1',
  '#14B8A6', '#A855F7', '#E11D48', '#0EA5E9', '#D97706',
]

// ─── Composant Donut Chart SVG ──────────────────────────────────────────────

function DonutChart({ data, labels, title }) {
  if (!data || data.length === 0) return null
  const total = data.reduce((s, d) => s + d[1], 0)
  if (total === 0) return null

  const size = 140, cx = 70, cy = 70, r = 52, stroke = 20
  let cumulative = 0

  return (
    <div className={styles.chartCard}>
      <h3 className={styles.chartTitle}>{title}</h3>
      <div className={styles.chartBody}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          {data.map(([, count], i) => {
            const pct = count / total
            const dashArray = 2 * Math.PI * r
            const dashOffset = dashArray * (1 - pct)
            const rotation = cumulative * 360 - 90
            cumulative += pct
            return (
              <circle
                key={i} cx={cx} cy={cy} r={r}
                fill="none" stroke={CHART_COLORS[i % CHART_COLORS.length]}
                strokeWidth={stroke} strokeDasharray={dashArray} strokeDashoffset={dashOffset}
                transform={`rotate(${rotation} ${cx} ${cy})`}
              />
            )
          })}
          <text x={cx} y={cy - 4} textAnchor="middle" fontSize="20" fontWeight="700" fill="#101828">{total}</text>
          <text x={cx} y={cy + 12} textAnchor="middle" fontSize="9" fill="#9ca3af">total</text>
        </svg>
        <div className={styles.chartLegend}>
          {data.map(([key, count, variants], i) => (
            <div
              key={key}
              className={styles.legendItem}
              /* Pour les institutions/labos, le backend renvoie aussi le
                 nombre de variantes orthographiques fusionnées (ex. « Rennes 2 »
                 + « Université Rennes 2 » = 2 variantes). On l'affiche au
                 survol pour que l'admin sache que la fusion a eu lieu. */
              title={variants && variants > 1
                ? `${key} — ${variants} orthographes différentes fusionnées dans ce groupe`
                : key}
            >
              <span className={styles.legendDot} style={{ background: CHART_COLORS[i % CHART_COLORS.length] }} />
              <span className={styles.legendLabel}>
                {(labels && labels[key]) || key}
                {variants && variants > 1 ? <span style={{ opacity: 0.55, marginLeft: 4 }}>· {variants} var.</span> : null}
              </span>
              <span className={styles.legendValue}>{count} ({Math.round(count / total * 100)}%)</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

// ─── Page Admin ─────────────────────────────────────────────────────────────

export default function AdminPage() {
  const router = useRouter()
  const user = useAuthStore((s) => s.user)
  const isLoading = useAuthStore((s) => s.isLoading)
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [fbFilter, setFbFilter] = useState('ALL')
  const [onboardingSelected, setOnboardingSelected] = useState([])

  // États d'ouverture des sections (mémorisés en localStorage)
  const [usersCollapsed, toggleUsers] = useCollapsedSection('users')
  const [onboardingCollapsed, toggleOnboarding] = useCollapsedSection('onboarding')
  const [feedbacksCollapsed, toggleFeedbacks] = useCollapsedSection('feedbacks')

  useEffect(() => {
    if (!isLoading && (!user || user.role !== 'ADMIN')) router.push('/dashboard')
  }, [user, isLoading])

  const { data: stats } = useQuery({
    queryKey: ['admin-stats'],
    queryFn: () => api.get('/api/admin/stats').then(r => r.data),
    enabled: user?.role === 'ADMIN',
  })

  const { data: usersData } = useQuery({
    queryKey: ['admin-users'],
    queryFn: () => api.get('/api/admin/users').then(r => r.data),
    enabled: user?.role === 'ADMIN',
  })

  const { data: feedbacks = [] } = useQuery({
    queryKey: ['admin-feedbacks'],
    queryFn: () => api.get('/api/feedback').then(r => r.data),
    enabled: user?.role === 'ADMIN',
  })

  const filteredFeedbacks = fbFilter === 'ALL'
    ? feedbacks
    : feedbacks.filter(f => f.type === fbFilter)

  const handleFeedbackStatus = async (id, status) => {
    try {
      await api.patch(`/api/feedback/${id}/status`, { status })
      queryClient.invalidateQueries({ queryKey: ['admin-feedbacks'] })
      toast.success('Statut mis à jour')
    } catch { toast.error('Erreur') }
  }

  // ── Réponse à un feedback (modal) ─────────────────────────────────────────
  const [replyOpen, setReplyOpen] = useState(false)
  const [replyTarget, setReplyTarget] = useState(null) // feedback en cours de réponse
  const [replyText, setReplyText] = useState('')
  const [replySending, setReplySending] = useState(false)

  const openReplyModal = (fb) => {
    setReplyTarget(fb)
    setReplyText('')
    setReplyOpen(true)
  }

  const closeReplyModal = () => {
    setReplyOpen(false)
    setReplyTarget(null)
    setReplyText('')
  }

  const handleSendReply = async () => {
    if (!replyTarget || replyText.trim().length < 5) return
    setReplySending(true)
    try {
      await api.post(`/api/feedback/${replyTarget.id}/reply`, { message: replyText.trim() })
      queryClient.invalidateQueries({ queryKey: ['admin-feedbacks'] })
      toast.success('Réponse envoyée à l’utilisateur par email')
      closeReplyModal()
    } catch (err) {
      toast.error(err.response?.data?.error || 'Erreur lors de l’envoi')
    } finally {
      setReplySending(false)
    }
  }

  const allUsers = usersData?.users || []
  const filteredUsers = search.trim()
    ? allUsers.filter(u => {
        const q = search.toLowerCase()
        return u.username?.toLowerCase().includes(q) || u.email?.toLowerCase().includes(q)
      })
    : allUsers

  const handleRoleChange = async (userId, role) => {
    try {
      await api.patch(`/api/admin/users/${userId}/role`, { role })
      queryClient.invalidateQueries({ queryKey: ['admin-users'] })
      toast.success('Rôle modifié')
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur') }
  }

  const handleToggleStatus = async (userId, currentStatus) => {
    try {
      await api.patch(`/api/admin/users/${userId}/status`, { emailVerified: !currentStatus })
      queryClient.invalidateQueries({ queryKey: ['admin-users'] })
      toast.success(currentStatus ? 'Compte suspendu' : 'Compte réactivé')
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur') }
  }

  // Relance le mail de vérification pour TOU·TE·S les utilisateur·rice·s
  // dont l'email n'est pas encore vérifié.
  const handleResendAllVerifications = async () => {
    if (!confirm(`Renvoyer un email de vérification à TOUS les utilisateur·rice·s dont l'adresse n'est pas vérifiée ? Le mail leur permet d'activer leur compte.`)) return
    try {
      const { data } = await api.post('/api/admin/resend-verification', { all: true })
      toast.success(data.message)
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur') }
  }

  const handleResetOnboarding = async (userIds) => {
    const isAll = !userIds
    const label = isAll ? 'tous les utilisateurs' : `${userIds.length} utilisateur(s)`
    if (!confirm(`Réinitialiser l'onboarding pour ${label} ? Ils reverront le tour de présentation à leur prochaine connexion.`)) return
    try {
      const { data } = await api.post('/api/admin/reset-onboarding', isAll ? {} : { userIds })
      toast.success(data.message)
      setOnboardingSelected([])
      queryClient.invalidateQueries({ queryKey: ['admin-users'] })
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur') }
  }

  const toggleOnboardingUser = (id) => {
    setOnboardingSelected(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])
  }

  const handleDelete = async (userId, username) => {
    if (!confirm(`Supprimer le compte de "${username}" ? Cette action est irréversible.`)) return
    try {
      await api.delete(`/api/admin/users/${userId}`)
      queryClient.invalidateQueries({ queryKey: ['admin-users'] })
      queryClient.invalidateQueries({ queryKey: ['admin-stats'] })
      toast.success('Utilisateur supprimé')
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur') }
  }

  if (isLoading || !user || user.role !== 'ADMIN') return null

  return (
    <Layout>
      <div className={styles.page}>
        <h1 className={styles.title}>Administration</h1>
        <p className={styles.subtitle}>Gestion des utilisateurs et statistiques de la plateforme.</p>

        {/* ── Stats cards ──────────────────────────── */}
        {stats && (
          <div className={styles.statsGrid}>
            <div className={styles.statCard}>
              <div className={styles.statValue}>{stats.total}</div>
              <div className={styles.statLabel}>Utilisateurs</div>
            </div>
            <div className={styles.statCard}>
              <div className={styles.statValue}>{stats.verified}</div>
              <div className={styles.statLabel}>Vérifiés</div>
            </div>
            <div className={styles.statCard}>
              <div className={styles.statValue}>{stats.admins}</div>
              <div className={styles.statLabel}>Admins</div>
            </div>
            <div
              className={styles.statCard}
              title="Études créées sur la plateforme, hors étude de démonstration créée automatiquement à chaque inscription."
            >
              <div className={styles.statValue}>{stats.studiesCreated ?? 0}</div>
              <div className={styles.statLabel}>Études créées</div>
            </div>
          </div>
        )}

        {/* ── Graphiques ──────────────────────────── */}
        {stats && (
          <div className={styles.chartsRow}>
            <DonutChart data={stats.statuses} labels={STATUS_LABELS} title="Statuts" />
            <DonutChart data={stats.disciplines} labels={DISCIPLINE_LABELS} title="Disciplines" />
            <DonutChart data={stats.institutions} labels={{}} title="Institutions" />
          </div>
        )}

        {/* ── Users table ──────────────────────────── */}
        <div className={styles.section}>
          <div className={styles.sectionHeader}>
            <h2
              className={styles.sectionTitle}
              onClick={toggleUsers}
              style={{ cursor: 'pointer', display: 'flex', alignItems: 'center' }}
              title={usersCollapsed ? 'Afficher la section' : 'Réduire la section'}
            >
              <CollapseChevron collapsed={usersCollapsed} />
              Utilisateurs ({filteredUsers.length}{search ? ` / ${allUsers.length}` : ''})
            </h2>
            {!usersCollapsed && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <button
                  className={styles.resetOnboardingBtnAll}
                  onClick={handleResendAllVerifications}
                  title="Relancer le mail de vérification pour tous les comptes non vérifiés"
                >
                  ✉️ Relancer les non-vérifiés
                </button>
                <div className={styles.searchWrap}>
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" className={styles.searchIcon}>
                    <circle cx="7" cy="7" r="5" stroke="currentColor" strokeWidth="1.5"/>
                    <path d="M11 11l3.5 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                  </svg>
                  <input
                    className={styles.searchInput}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Rechercher par nom ou email..."
                  />
                  {search && (
                    <button className={styles.searchClear} onClick={() => setSearch('')}>✕</button>
                  )}
                </div>
              </div>
            )}
          </div>
          {!usersCollapsed && (
            <div className={`${styles.tableWrap} ${styles.tableUtilisateurs}`}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Utilisateur</th>
                    <th>E-mail</th>
                    <th>Institution</th>
                    <th>Discipline</th>
                    <th>Statut</th>
                    <th>Rôle</th>
                    <th>Vérifié</th>
                    <th>2FA</th>
                    <th title="Projets créés par le compte, sans le projet de démonstration créé à l’inscription.">Projets<br /><span style={{ fontWeight: 400, textTransform: 'none' }}>hors démo</span></th>
                    <th title="Études de ces projets, sans l’étude de démonstration.">Études<br /><span style={{ fontWeight: 400, textTransform: 'none' }}>hors démo</span></th>
                    <th>Inscrit le</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.length === 0 && (
                    <tr><td colSpan={12} style={{ textAlign: 'center', color: 'var(--gray-400)', padding: 24 }}>Aucun utilisateur trouvé.</td></tr>
                  )}
                  {filteredUsers.map((u) => {
                    const p = typeof u.profile === 'string' ? JSON.parse(u.profile) : (u.profile || {})
                    return (
                      <tr key={u.id}>
                        <td className={styles.cellUser}>{u.username}</td>
                        <td>{u.email}</td>
                        <td className={styles.cellLongue}>{p.institution || '—'}</td>
                        <td className={styles.cellLongue}>{DISCIPLINE_LABELS[p.discipline] || p.discipline || '—'}</td>
                        <td>{STATUS_LABELS[p.status] || p.status || '—'}</td>
                        <td>
                          <select value={u.role} onChange={(e) => handleRoleChange(u.id, e.target.value)} className={styles.roleSelect}>
                            <option value="USER">User</option>
                            <option value="ADMIN">Admin</option>
                          </select>
                        </td>
                        <td>{u.emailVerified ? '✓' : '✗'}</td>
                        <td>{u.twoFactorEnabled ? '✓' : '—'}</td>
                        <td>{u.projetsHorsDemo ?? 0}</td>
                        <td>{u.etudesHorsDemo ?? 0}</td>
                        <td>{new Date(u.createdAt).toLocaleDateString('fr-FR')}</td>
                        <td>
                          <div className={styles.actions}>
                            <button className={styles.actionBtn} onClick={() => handleToggleStatus(u.id, u.emailVerified)} title={u.emailVerified ? 'Suspendre' : 'Réactiver'}>
                              {u.emailVerified ? '🔒' : '🔓'}
                            </button>
                            <button className={`${styles.actionBtn} ${styles.actionDanger}`} onClick={() => handleDelete(u.id, u.username)} title="Supprimer">
                              🗑
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
        {/* ── Préenregistrements : retrait ─────────── */}
        <RetraitPrereg />

        {/* ── Onboarding ──────────────────────────── */}
        <div className={styles.section}>
          <div className={styles.sectionHeader}>
            <h2
              className={styles.sectionTitle}
              onClick={toggleOnboarding}
              style={{ cursor: 'pointer', display: 'flex', alignItems: 'center' }}
              title={onboardingCollapsed ? 'Afficher la section' : 'Réduire la section'}
            >
              <CollapseChevron collapsed={onboardingCollapsed} />
              Onboarding
            </h2>
            {!onboardingCollapsed && (
              <div className={styles.onboardingActions}>
                {onboardingSelected.length > 0 && (
                  <button className={styles.resetOnboardingBtn} onClick={() => handleResetOnboarding(onboardingSelected)}>
                    Relancer pour {onboardingSelected.length} sélectionné{onboardingSelected.length > 1 ? 's' : ''}
                  </button>
                )}
                <button className={styles.resetOnboardingBtnAll} onClick={() => handleResetOnboarding()}>
                  Relancer pour tous
                </button>
              </div>
            )}
          </div>
          {!onboardingCollapsed && (
            <div className={styles.onboardingList}>
              {allUsers.map(u => (
                <label key={u.id} className={`${styles.onboardingItem} ${onboardingSelected.includes(u.id) ? styles.onboardingItemSelected : ''}`}>
                  <input
                    type="checkbox"
                    checked={onboardingSelected.includes(u.id)}
                    onChange={() => toggleOnboardingUser(u.id)}
                    className={styles.onboardingCheck}
                  />
                  <span className={styles.onboardingUser}>{u.username}</span>
                  <span className={styles.onboardingEmail}>{u.email}</span>
                  <span className={`${styles.onboardingStatus} ${u.onboardingCompleted ? styles.onboardingDone : styles.onboardingPending}`}>
                    {u.onboardingCompleted ? 'Complété' : 'En attente'}
                  </span>
                </label>
              ))}
            </div>
          )}
        </div>

        {/* ── Feedbacks ──────────────────────────── */}
        <div className={styles.section}>
          <div className={styles.sectionHeader}>
            <h2
              className={styles.sectionTitle}
              onClick={toggleFeedbacks}
              style={{ cursor: 'pointer', display: 'flex', alignItems: 'center' }}
              title={feedbacksCollapsed ? 'Afficher la section' : 'Réduire la section'}
            >
              <CollapseChevron collapsed={feedbacksCollapsed} />
              Feedbacks ({filteredFeedbacks.length}{fbFilter !== 'ALL' ? ` / ${feedbacks.length}` : ''})
            </h2>
            {!feedbacksCollapsed && (
              <div className={styles.fbFilters}>
                {['ALL', 'BUG', 'SUGGESTION', 'FEATURE'].map(f => (
                  <button
                    key={f}
                    className={`${styles.fbFilterBtn} ${fbFilter === f ? styles.fbFilterActive : ''}`}
                    onClick={() => setFbFilter(f)}
                  >
                    {f === 'ALL' ? 'Tous' : FEEDBACK_TYPE_LABELS[f]}
                  </button>
                ))}
                <button
                  className={styles.fbFilterBtn}
                  title="Télécharger les feedbacks à traiter (statut Ouvert ou Lu)"
                  onClick={async () => {
                    try {
                      const res = await api.get('/api/feedback/export?scope=pending', { responseType: 'blob' })
                      const url = window.URL.createObjectURL(res.data)
                      const a = document.createElement('a')
                      a.href = url
                      a.download = `feedbacks-a-traiter-${new Date().toISOString().slice(0, 10)}.csv`
                      document.body.appendChild(a); a.click(); a.remove()
                      window.URL.revokeObjectURL(url)
                    } catch { toast.error('Erreur lors de l\'export') }
                  }}
                >📥 À traiter</button>
                <button
                  className={styles.fbFilterBtn}
                  title="Télécharger tous les feedbacks (y compris résolus)"
                  onClick={async () => {
                    try {
                      const res = await api.get('/api/feedback/export?scope=all', { responseType: 'blob' })
                      const url = window.URL.createObjectURL(res.data)
                      const a = document.createElement('a')
                      a.href = url
                      a.download = `feedbacks-tous-${new Date().toISOString().slice(0, 10)}.csv`
                      document.body.appendChild(a); a.click(); a.remove()
                      window.URL.revokeObjectURL(url)
                    } catch { toast.error('Erreur lors de l\'export') }
                  }}
                >📥 Tous</button>
              </div>
            )}
          </div>

          {!feedbacksCollapsed && (filteredFeedbacks.length === 0 ? (
            <div className={styles.fbEmpty}>Aucun feedback pour le moment.</div>
          ) : (
            <div className={styles.fbList}>
              {filteredFeedbacks.map(fb => (
                <div
                  key={fb.id}
                  className={`${styles.fbCard} ${fb.status === 'RESOLVED' ? styles.fbCardResolved : ''}`}
                >
                  <div className={styles.fbCardHeader}>
                    <span className={`${styles.fbType} ${styles[`fbType${fb.type}`]}`}>
                      {fb.type === 'BUG' ? '🐛' : fb.type === 'SUGGESTION' ? '💡' : '✨'}{' '}
                      {FEEDBACK_TYPE_LABELS[fb.type]}
                    </span>
                    <select
                      className={styles.fbStatusSelect}
                      value={fb.status}
                      onChange={(e) => handleFeedbackStatus(fb.id, e.target.value)}
                    >
                      <option value="OPEN">Ouvert</option>
                      <option value="SEEN">Lu</option>
                      <option value="RESOLVED">Résolu</option>
                    </select>
                  </div>
                  <div className={styles.fbMessage}>{fb.message}</div>
                  <div className={styles.fbMeta}>
                    <span className={styles.fbUser}>{fb.user?.username || '—'}</span>
                    <span className={styles.fbDate}>
                      {new Date(fb.createdAt).toLocaleDateString('fr-FR', {
                        day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
                      })}
                    </span>
                    {fb.page && <span className={styles.fbPage}>{fb.page}</span>}
                  </div>

                  {fb.adminReply && (
                    <div className={styles.fbReply}>
                      <div className={styles.fbReplyLabel}>
                        ✉️ Réponse envoyée le{' '}
                        {new Date(fb.repliedAt).toLocaleDateString('fr-FR', {
                          day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
                        })}
                      </div>
                      <div className={styles.fbReplyMessage}>{fb.adminReply}</div>
                    </div>
                  )}

                  <div className={styles.fbActions}>
                    <button
                      type="button"
                      className={styles.fbReplyBtn}
                      onClick={() => openReplyModal(fb)}
                    >
                      {fb.adminReply ? 'Répondre à nouveau' : '✉️ Répondre par email'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* ── Modal de réponse ─────────────────────────────────────────────── */}
      {replyOpen && replyTarget && (
        <div className={styles.replyBackdrop} onClick={closeReplyModal} role="presentation">
          <div className={styles.replyModal} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className={styles.replyHeader}>
              <h3 className={styles.replyTitle}>Répondre au feedback</h3>
              <button type="button" className={styles.replyClose} onClick={closeReplyModal} aria-label="Fermer">×</button>
            </div>

            <div className={styles.replyOriginal}>
              <div className={styles.replyOriginalLabel}>
                Message de <strong>{replyTarget.user?.username || '—'}</strong>{' '}
                ({replyTarget.user?.email})
                · {FEEDBACK_TYPE_LABELS[replyTarget.type]}
              </div>
              <div className={styles.replyOriginalMessage}>{replyTarget.message}</div>
            </div>

            <label className={styles.replyLabel} htmlFor="admin-reply">
              Votre réponse (envoyée par email à l'utilisateur depuis MindCraft research)
            </label>
            <textarea
              id="admin-reply"
              className={styles.replyTextarea}
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder="Bonjour, merci pour votre retour…"
              rows={8}
              maxLength={5000}
              autoFocus
            />
            <div className={styles.replyCount}>{replyText.length} / 5000 caractères</div>

            <div className={styles.replyActions}>
              <button type="button" className={styles.replyCancel} onClick={closeReplyModal} disabled={replySending}>
                Annuler
              </button>
              <button
                type="button"
                className={styles.replySend}
                onClick={handleSendReply}
                disabled={replySending || replyText.trim().length < 5}
              >
                {replySending ? 'Envoi…' : 'Envoyer la réponse par email'}
              </button>
            </div>

            <p className={styles.replyHint}>
              Le statut du feedback passera automatiquement à <strong>Résolu</strong>.
              L'utilisateur recevra un email depuis l'adresse officielle MindCraft research et pourra y répondre directement.
            </p>
          </div>
        </div>
      )}
    </Layout>
  )
}

// ─── RETRAIT D'UN PRÉENREGISTREMENT ──────────────────────────────────────────
// À la demande de ses auteurs (via le contact des CGU). L'administrateur colle
// le lien, vérifie l'identité des demandeurs (auteurs, propriétaire), indique
// le motif et confirme. Le contenu est effacé ; les liens affichent l'avis de
// retrait, daté et motivé. Définitif.
function RetraitPrereg() {
  const [collapsed, toggle] = useCollapsedSection('prereg', true)
  const [lien, setLien] = useState('')
  const [trouve, setTrouve] = useState(null)
  const [motif, setMotif] = useState('')
  const [envoi, setEnvoi] = useState(false)
  const date = (d) => new Date(d).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' })

  const chercher = async () => {
    setTrouve(null)
    try {
      const { data } = await api.get('/api/admin/prereg', { params: { lien } })
      setTrouve(data.prereg)
    } catch (err) {
      toast.error(err?.response?.data?.error || 'Recherche impossible.')
    }
  }

  const retirer = async () => {
    if (!motif.trim()) { toast.error('Indiquez le motif du retrait.'); return }
    const ok = await confirmDelete({
      title: 'Retirer le préenregistrement ?',
      what: `le contenu du préenregistrement « ${trouve.title || 'sans titre'} »`,
      detail: 'Texte, auteurs et amendements seront effacés définitivement. Les liens resteront actifs et afficheront l’avis de retrait (date et motif).',
      confirmLabel: 'Retirer',
    })
    if (!ok) return
    setEnvoi(true)
    try {
      await api.post(`/api/admin/prereg/${trouve.id}/withdraw`, { reason: motif, confirm: true })
      toast.success('Préenregistrement retiré')
      setMotif('')
      await chercher()
    } catch (err) {
      toast.error(err?.response?.data?.error || 'Retrait impossible.')
    } finally {
      setEnvoi(false)
    }
  }

  return (
    <div className={styles.section}>
      <div className={styles.sectionHeader}>
        <h2
          className={styles.sectionTitle}
          onClick={toggle}
          style={{ cursor: 'pointer', display: 'flex', alignItems: 'center' }}
          title={collapsed ? 'Afficher la section' : 'Réduire la section'}
        >
          <CollapseChevron collapsed={collapsed} />
          Préenregistrements : retrait
        </h2>
      </div>
      {!collapsed && (
        <div style={{ maxWidth: 760 }}>
          <p style={{ margin: '0 0 10px', fontSize: 13.5, color: 'var(--gray-500)' }}>
            À utiliser uniquement sur demande des auteurs. Collez le lien du préenregistrement (relecture anonyme ou public).
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input className="form-input" style={{ flex: 1, minWidth: 260 }} value={lien} onChange={(e) => setLien(e.target.value)} placeholder="https://www.mindcraft-research.fr/prereg/…" aria-label="Lien du préenregistrement" />
            <button type="button" className="btn btn-sm" onClick={chercher} disabled={!lien.trim()}>Chercher</button>
          </div>
          {trouve && (
            <div style={{ marginTop: 14, border: '1px solid var(--gray-200)', borderRadius: 10, padding: '12px 14px', fontSize: 13.5, lineHeight: 1.6 }}>
              <div><strong>{trouve.title || 'Sans titre'}</strong></div>
              <div>Verrouillé le {date(trouve.lockedAt)}{trouve.lockedByName ? ` par ${trouve.lockedByName}` : ''}</div>
              <div>Étude : {trouve.study ? `${trouve.study.name} (propriétaire : ${trouve.study.owner?.username || '?'}, ${trouve.study.owner?.email || '?'})` : 'supprimée'}</div>
              <div>Auteurs : {trouve.authors.length ? trouve.authors.map((a) => `${a.name}${a.email ? ` <${a.email}>` : ''}`).join(', ') : 'aucun'}</div>
              {trouve.withdrawnAt ? (
                <div style={{ marginTop: 8, color: '#991b1b' }}>Déjà retiré le {date(trouve.withdrawnAt)}. Motif : {trouve.withdrawalReason}</div>
              ) : (
                <div style={{ marginTop: 10 }}>
                  <textarea className="form-input" rows={2} style={{ width: '100%' }} maxLength={1000} value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="Motif affiché sur les liens (ex. : erreur dans le protocole, étude abandonnée)" aria-label="Motif du retrait" />
                  <button type="button" className="btn btn-sm" style={{ marginTop: 8, color: '#b91c1c', borderColor: '#fecaca' }} onClick={retirer} disabled={envoi}>{envoi ? 'Retrait…' : 'Retirer définitivement'}</button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
