import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import StaticLayout from '../components/StaticLayout'
import styles from './static.module.css'

// Sommaire, dans l'ordre du cycle d'une recherche, comme « Avancement de
// l'étude » : avant, pendant et après la collecte.
const SOMMAIRE = [
  { groupe: "Commencer", sections: [
    { num: 1, title: "Démarrage rapide" },
  ] },
  { groupe: "Avant la collecte", sections: [
    { num: 2, title: "Préenregistrement" },
  ] },
  { groupe: "Concevoir l'étude", sections: [
    { num: 3, title: "L'éditeur de blocs" },
    { num: 4, title: "Types de questions" },
    { num: 5, title: "Tâche comportementale" },
    { num: 6, title: "Mesures physiologiques" },
    { num: 7, title: "Design expérimental" },
    { num: 8, title: "Randomisation" },
    { num: 9, title: "Logique conditionnelle" },
    { num: 10, title: "Mise en forme" },
    { num: 11, title: "Langues (étude multilingue)" },
    { num: 12, title: "Prévisualisation par bloc" },
  ] },
  { groupe: "Collecter", sections: [
    { num: 13, title: "Collecte et recrutement" },
    { num: 14, title: "Cahier de laboratoire" },
  ] },
  { groupe: "Après la collecte", sections: [
    { num: 15, title: "Export des données" },
    { num: 16, title: "Open Science" },
    { num: 17, title: "Citer MindCraft research" },
  ] },
  { groupe: "Annexes", sections: [
    { num: 18, title: "Collaboration" },
    { num: 19, title: "Repères visuels" },
    { num: 20, title: "Glossaire" },
    { num: 21, title: "Questions fréquentes" },
  ] },
]
const SECTIONS = SOMMAIRE.flatMap((g) => g.sections)

// Un titre de sous-partie qui suit du texte en est détaché, pour que les
// sous-parties ne paraissent pas collées.
const ESPACEMENT = '#docs-content h3:not(:first-child) { margin-top: 24px; } '

// useLayoutEffect n'existe pas côté serveur : on retombe sur useEffect.
const useEffetAvantAffichage = typeof window === 'undefined' ? useEffect : useLayoutEffect

// Minuscules et sans accents, pour que « preenregistrement » trouve
// « Préenregistrement ».
const normaliser = (texte) => texte.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '')
const motsDe = (requete) => normaliser(requete).split(/\s+/).filter((m) => m.length > 1)

// Index de recherche : une entrée par section et par sous-section, lue dans la
// page elle-même. Il n'y a donc rien à tenir à jour quand le texte change.
function construireIndex() {
  const entrees = []
  document.querySelectorAll('#docs-content > section[id]').forEach((section) => {
    const titreSection = section.querySelector('h2')?.innerText.trim() || ''
    // Le texte d'une sous-partie va de son titre jusqu'au titre suivant :
    // plusieurs titres peuvent partager le même bloc parent.
    const sousSections = [...section.querySelectorAll('h3')].map((h3) => {
      let texte = h3.innerText
      for (let n = h3.nextElementSibling; n && n.tagName !== 'H3'; n = n.nextElementSibling) texte += ' ' + n.innerText
      return { el: h3, titre: h3.innerText.trim(), contexte: titreSection, texte }
    })
    entrees.push({ el: section, titre: titreSection, contexte: '', texte: section.innerText, sousSections })
  })
  return entrees
}

function extrait(texte, mot) {
  const propre = texte.replace(/\s+/g, ' ')
  const position = normaliser(propre).indexOf(mot)
  if (position < 0) return ''
  const debut = Math.max(0, position - 50)
  return (debut > 0 ? '… ' : '') + propre.slice(debut, position + 90).trim() + ' …'
}

function chercher(index, mots) {
  if (!index || mots.length === 0) return []
  const contient = (texte) => { const t = normaliser(texte); return mots.every((m) => t.includes(m)) }
  const trouves = []
  for (const section of index) {
    if (!contient(section.texte)) continue
    const sous = section.sousSections.filter((s) => contient(s.texte))
    // La section entière n'est proposée que si aucune de ses sous-parties
    // ne suffit, ou si son titre correspond.
    if (sous.length === 0 || contient(section.titre)) trouves.push(section)
    trouves.push(...sous)
  }
  // Les titres qui correspondent d'abord, puis les passages qui citent le
  // plus souvent le premier mot cherché.
  const poids = (r) => (contient(r.titre) ? 1000 : 0) + Math.min(normaliser(r.texte).split(mots[0]).length - 1, 99)
  trouves.sort((a, b) => poids(b) - poids(a))
  return trouves.slice(0, 12).map((r) => ({ ...r, extrait: contient(r.titre) ? '' : extrait(r.texte, mots[0]) }))
}

// Champ de recherche et, pendant une recherche, la liste des résultats : le
// reste du guide est alors masqué par la page.
function Recherche({ requete, setRequete, resultats, ouvrir }) {
  const enCours = motsDe(requete).length > 0
  return (
    <div className={styles.actionsBar} style={{ flexDirection: 'column', alignItems: 'stretch', marginTop: -16 }}>
      <input
        type="search"
        className="form-input"
        style={{ maxWidth: 420 }}
        placeholder="Rechercher dans le guide"
        aria-label="Rechercher dans le guide"
        value={requete}
        onChange={(e) => setRequete(e.target.value)}
      />
      {enCours && (
        <div className={styles.toc} role="region" aria-live="polite" aria-label="Résultats de la recherche">
          <h2 className={styles.tocTitle}>
            {resultats.length === 0 ? 'Aucun résultat' : resultats.length === 12 ? '12 premiers résultats' : `${resultats.length} résultat${resultats.length > 1 ? 's' : ''}`}
          </h2>
          {resultats.length === 0 ? (
            <p className={styles.stepDesc}>Essayez un autre mot, ou effacez la recherche pour revenir au sommaire.</p>
          ) : (
            <ol className={styles.tocGroupList}>
              {resultats.map((r, i) => (
                <li key={i} className={styles.tocItem}>
                  <a
                    href={`#${r.el.id || r.el.closest('section').id}`}
                    className={styles.tocLink}
                    style={{ flexDirection: 'column', gap: 2 }}
                    onClick={(e) => { e.preventDefault(); ouvrir(r.el) }}
                  >
                    <span className={styles.tocLabel}>{r.titre}{r.contexte ? ` (${r.contexte})` : ''}</span>
                    {r.extrait && <span className={styles.stepDesc}>{r.extrait}</span>}
                  </a>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  )
}

// Résumé placé en tête de section : à quoi ça sert, et ce qu'il faut retenir,
// sans vocabulaire technique.
function EnBref({ children }) {
  return (
    <div className={styles.infoBox}>
      <strong>En bref.</strong> {children}
    </div>
  )
}

// Capture d'écran légendée. Les images viennent de l'étude de démonstration
// (projet « Démo MindCraft ») et sont rangées dans public/docs.
function Capture({ fichier, alt, hauteur = 950, children }) {
  return (
    <figure style={{ margin: 0, breakInside: 'avoid' }}>
      <img
        src={`/docs/${fichier}.webp`}
        alt={alt}
        loading="lazy"
        width={1600}
        height={hauteur}
        style={{ width: '100%', height: 'auto', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)' }}
      />
      <figcaption style={{ marginTop: 8, padding: '0 24px', fontSize: 12.5, lineHeight: 1.5, fontStyle: 'italic', textAlign: 'center', color: 'var(--text-secondary)' }}>{children}</figcaption>
    </figure>
  )
}

export default function DocsPage() {
  const todayLong = new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })

  // Téléchargement du PDF : on utilise simplement window.print() qui ouvre la
  // boîte de dialogue d'impression du navigateur. L'utilisateur·rice choisit
  // « Enregistrer en PDF » comme destination. Les règles @media print du CSS
  // (cf. static.module.css) prennent le relais : page de garde visible,
  // sommaire et UI chrome masqués, sauts de page respectés. Solution simple,
  // sans lib externe, qui donne un PDF de qualité native navigateur.
  const handleDownloadPDF = () => {
    window.print()
  }

  // Une section à la fois. `active` est l'identifiant de la section affichée,
  // ou null pour le sommaire seul. Tant que `pret` est faux (page servie sans
  // JavaScript, ou pas encore démarrée), toutes les sections restent visibles.
  const [pret, setPret] = useState(false)
  const [active, setActive] = useState(null)
  const [requete, setRequete] = useState('')
  const [saut, setSaut] = useState(0)
  const index = useRef(null)
  const cible = useRef(null)

  // Affiche la section qui contient `el`, puis y fait défiler la page.
  const ouvrir = (el) => {
    const section = el?.closest('#docs-content > section[id]')
    cible.current = section ? el : null
    setActive(section ? section.id : null)
    setRequete('')
    setSaut((n) => n + 1)
    const ancre = section ? `#${el.id || section.id}` : window.location.pathname
    if (window.location.hash !== ancre) window.history.pushState(null, '', ancre)
  }

  useEffetAvantAffichage(() => {
    // L'index se lit pendant que tout le guide est encore affiché.
    index.current = construireIndex()
    const suivreAncre = () => {
      const id = decodeURIComponent(window.location.hash.slice(1))
      const el = id ? document.getElementById(id) : null
      const section = el?.closest('#docs-content > section[id]')
      cible.current = section ? el : null
      setActive(section ? section.id : null)
      setRequete('')
      setSaut((n) => n + 1)
    }
    suivreAncre()
    setPret(true)
    window.addEventListener('hashchange', suivreAncre)
    window.addEventListener('popstate', suivreAncre)
    return () => {
      window.removeEventListener('hashchange', suivreAncre)
      window.removeEventListener('popstate', suivreAncre)
    }
  }, [])

  useEffect(() => {
    if (saut === 0) return
    if (cible.current) cible.current.scrollIntoView({ block: 'start', behavior: 'instant' })
    else document.getElementById('docs-haut')?.scrollIntoView({ block: 'start', behavior: 'instant' })
    cible.current = null
  }, [saut])

  const mots = motsDe(requete)
  const resultats = useMemo(() => chercher(index.current, motsDe(requete)), [requete])
  const rang = SECTIONS.findIndex((x) => `section-${x.num}` === active)
  const precedente = rang > 0 ? SECTIONS[rang - 1] : null
  const suivante = rang >= 0 && rang < SECTIONS.length - 1 ? SECTIONS[rang + 1] : null

  // À l'écran seulement : le PDF (impression) garde toujours le guide entier.
  const masquage = !pret ? '' : mots.length > 0
    ? '@media screen { #docs-content, #docs-navigation { display: none !important; } }'
    : `@media screen { #docs-content > section${active ? `:not(#${active})` : ''} { display: none !important; } }`

  return (
    <StaticLayout title="Documentation">
      <style dangerouslySetInnerHTML={{ __html: ESPACEMENT + masquage }} />
      <div id="docs-haut" className={styles.pageHeader}>
        <h1 className={styles.pageTitle}>Documentation MindCraft research</h1>
        <p className={styles.pageLead}>
          Guide complet de la plateforme, dans l'ordre d'une recherche : préenregistrement, conception, collecte, puis export et science ouverte.
        </p>
      </div>

      <div className={styles.actionsBar}>
        <button className="btn btn-secondary btn-sm" onClick={handleDownloadPDF}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" style={{marginRight:6}}>
            <path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z"/>
          </svg>
          Télécharger le guide (PDF)
        </button>
      </div>

      <Recherche requete={requete} setRequete={setRequete} resultats={resultats} ouvrir={ouvrir} />

      <div id="docs-content" className={styles.content}>

        {/* ─── PAGE DE GARDE (PDF UNIQUEMENT) ───────────────────────────────── */}
        <div className={styles.coverPage}>
          <div className={styles.coverLogo}>
            <svg width="64" height="64" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M6.5 2.5H9.5V6.5L12.8 13.5H3.2L6.5 6.5V2.5Z" stroke="currentColor" strokeWidth="0.9" strokeLinejoin="round" fill="currentColor" fillOpacity="0.08"/>
              <path d="M5.5 2.5H10.5" stroke="currentColor" strokeWidth="0.9" strokeLinecap="round"/>
              <path d="M4.5 10.5L11.5 10.5L12.8 13.5H3.2Z" fill="currentColor" fillOpacity="0.28"/>
              <circle cx="8.5" cy="9" r="1" stroke="currentColor" strokeOpacity="0.65" strokeWidth="0.7"/>
              <circle cx="6.8" cy="12" r="0.55" fill="currentColor" fillOpacity="0.55"/>
            </svg>
          </div>
          <h1 className={styles.coverTitle}>MindCraft research</h1>
          <p className={styles.coverSubtitle}>Guide utilisateur</p>
          <div className={styles.coverDivider} />
          <p className={styles.coverDate}>Version téléchargée le {todayLong}</p>
          <div className={styles.coverFooter}>
            <p><a href="https://www.mindcraft-research.fr">www.mindcraft-research.fr</a></p>
            <p>Code source publié sous licence AGPL-3.0-or-later</p>
          </div>
        </div>

        {/* ─── SOMMAIRE INTERACTIF ─────────────────────────────────────────── */}
        <nav className={styles.toc} aria-label="Sommaire">
          <h2 className={styles.tocTitle}>Sommaire</h2>
          <div className={styles.tocList}>
            {SOMMAIRE.map(({ groupe, sections }) => (
              <div key={groupe} className={styles.tocGroup}>
                <div className={styles.tocGroupTitle}>{groupe}</div>
                <ol className={styles.tocGroupList}>
                  {sections.map(({ num, title }) => (
                    <li key={num} className={styles.tocItem}>
                      <a href={`#section-${num}`} className={styles.tocLink}>
                        <span className={styles.tocNum}>{num}.</span>
                        <span className={styles.tocLabel}>{title}</span>
                      </a>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </nav>

        {/* ─── PRÉSENTATION ANIMÉE (à l'écran, tant qu'aucune section n'est ouverte) ─── */}
        {!active && (
          <div className={styles.presentation}>
            <div className={styles.presentationHead}>
              <h2 className={styles.presentationTitle}>Le parcours d'une recherche, en présentation animée</h2>
              <a className="btn btn-secondary btn-sm" href="/docs/presentation/parcours-chercheur.html" target="_blank" rel="noopener">Plein écran</a>
            </div>
            <div className={styles.presentationFrame}>
              <iframe src="/docs/presentation/parcours-chercheur.html" title="Présentation animée de MindCraft Research" loading="lazy" allow="fullscreen" />
            </div>
          </div>
        )}

        {/* ── 1. DÉMARRAGE ── */}
        <section id="section-1" className={styles.section}>
          <h2 className={styles.sectionTitle}>
            <span className={styles.sectionIcon}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 14.5v-9l6 4.5-6 4.5z"/></svg>
            </span>
            1. Démarrage rapide
          </h2>

          <EnBref>Vous créez un compte, puis un projet (un dossier), puis une étude dans ce projet. Vous construisez l'étude, vous la testez, vous l'ouvrez aux participants, puis vous récupérez les données. Si vous découvrez MindCraft research, suivez la section <a href="#premiere-etude" className={styles.link}>1.7</a>.</EnBref>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>1.1 Créer un compte</h3>
            <div className={styles.steps}>
              <div className={styles.step}>
                <div className={styles.stepNum}>1</div>
                <div className={styles.stepBody}>
                  <p className={styles.stepTitle}>Accéder à la page d'inscription</p>
                  <p className={styles.stepDesc}>Depuis la page de connexion, cliquez sur "Créer un compte". Renseignez votre nom d'utilisateur, adresse email académique et mot de passe.</p>
                </div>
              </div>
              <div className={styles.step}>
                <div className={styles.stepNum}>2</div>
                <div className={styles.stepBody}>
                  <p className={styles.stepTitle}>Valider votre adresse e-mail</p>
                  <p className={styles.stepDesc}>Un e-mail de vérification vous est envoyé. Cliquez sur le lien qu'il contient, valable 24 heures : la connexion est refusée tant que l'adresse n'est pas vérifiée. Pensez à regarder vos courriers indésirables.</p>
                </div>
              </div>
              <div className={styles.step}>
                <div className={styles.stepNum}>3</div>
                <div className={styles.stepBody}>
                  <p className={styles.stepTitle}>Accéder au tableau de bord</p>
                  <p className={styles.stepDesc}>Le tableau de bord liste vos projets (projets dont vous êtes propriétaire et projets partagés). C'est le point d'entrée principal de la plateforme.</p>
                </div>
              </div>
            </div>
          </div>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>1.2 Créer un premier projet</h3>
            <div className={styles.steps}>
              <div className={styles.step}>
                <div className={styles.stepNum}>1</div>
                <div className={styles.stepBody}>
                  <p className={styles.stepTitle}>Nouveau projet</p>
                  <p className={styles.stepDesc}>Depuis le tableau de bord, cliquez sur "Nouveau projet". Donnez-lui un nom (obligatoire, 100 caractères maximum) et optionnellement une description (500 caractères maximum). Un compteur indique le nombre de caractères restants en bas du champ description. Si un champ est invalide, un message explicite apparaît sous le champ concerné — la fenêtre reste ouverte pour permettre la correction.</p>
                </div>
              </div>
              <div className={styles.step}>
                <div className={styles.stepNum}>2</div>
                <div className={styles.stepBody}>
                  <p className={styles.stepTitle}>Page du projet</p>
                  <p className={styles.stepDesc}>Vous arrivez sur la page du projet. Vous pouvez y créer des études, inviter des collaborateurs et consulter l'activité récente.</p>
                </div>
              </div>
              <div className={styles.step}>
                <div className={styles.stepNum}>3</div>
                <div className={styles.stepBody}>
                  <p className={styles.stepTitle}>Créer une étude</p>
                  <p className={styles.stepDesc}>Cliquez sur "Nouvelle étude". Nommez-la. L'éditeur de blocs s'ouvre automatiquement. Pour partir d'une étude existante (MindCraft research) ou d'un questionnaire LimeSurvey ou Qualtrics, cliquez plutôt sur « Importer une étude » (voir <a href="#importer-une-etude" className={styles.link}>1.3</a>).</p>
                </div>
              </div>
            </div>
          </div>

          <div className={styles.subsection} id="importer-une-etude">
            <h3 className={styles.subsectionTitle}>1.3 Importer une étude</h3>
            <p className={styles.p}>
              Dans un projet, le bouton <strong>« Importer une étude »</strong> crée une étude à partir d'un fichier existant plutôt que de partir de zéro : un fichier <code>.json</code> ou <code>.zip</code> exporté de MindCraft research (cette plateforme ou une autre instance), ou un questionnaire LimeSurvey (voir 1.4) ou Qualtrics (voir 1.5). Il faut être propriétaire ou éditeur du projet.
            </p>
            <ol className={styles.list}>
              <li><strong>Choisir le fichier.</strong> MindCraft research le vérifie sans rien créer et affiche un aperçu : nombre de blocs et de questions, plan expérimental, traductions, fichiers repris.</li>
              <li><strong>Lire les avertissements.</strong> Ce qui ne peut pas être repris est listé : type de question inconnu, fichiers ou médias absents (importez le .zip pour les reprendre), liens internes sans cible.</li>
              <li><strong>Importer.</strong> L'étude est créée en <strong>brouillon</strong>, d'un seul coup : en cas d'erreur, rien n'est créé.</li>
            </ol>
            <div className={styles.infoBox}>
              <strong>Ce qui n'est jamais importé :</strong> les participants et leurs réponses, le préenregistrement, le cahier de laboratoire et l'historique de l'étude d'origine. Le cahier de la nouvelle étude commence par une entrée « Étude importée » (fichier, format, avertissements).
            </div>
          </div>

          <div className={styles.subsection} id="importer-limesurvey">
            <h3 className={styles.subsectionTitle}>1.4 Importer un questionnaire LimeSurvey</h3>
            <p className={styles.p}>
              Votre questionnaire est sur <strong>LimeSurvey</strong> ? Dans LimeSurvey, exportez-le (menu Exporter → « Structure de l'enquête (.lss) »), puis choisissez ce fichier dans « Importer une étude ». MindCraft research le transforme en étude, que vous pouvez ensuite modifier comme n'importe quelle autre.
            </p>
            <p className={styles.p}><strong>Ce qui est repris :</strong></p>
            <ul className={styles.list}>
              <li>les questions et leurs réponses, <strong>avec les mêmes codes</strong> que dans LimeSurvey : les données recueillies sur les deux plateformes pourront être rassemblées ;</li>
              <li>les groupes de questions (chacun devient une page de l'étude), le message d'accueil et le message de fin ;</li>
              <li>les conditions simples, par exemple « afficher cette question seulement si la personne a plus de 18 ans » ;</li>
              <li>les traductions, si le questionnaire existe en plusieurs langues ;</li>
              <li>les images, si vous les joignez (voir ci-dessous).</li>
            </ul>
            <p className={styles.p}>
              <strong>Reprendre vos images.</strong> Les images d'un questionnaire LimeSurvey sont stockées sur le serveur LimeSurvey : le fichier <code>.lss</code> ne fait que les appeler. Pour les reprendre, exportez aussi les ressources du questionnaire (dans LimeSurvey : Paramètres de l'enquête → Ressources → exporter en ZIP ; l'intitulé peut varier selon la version), ajoutez votre fichier <code>.lss</code> dans ce zip, puis importez le zip. Chaque image d'un texte devient une question « Image », à sa place dans le texte ; une réponse sous forme d'image devient un choix avec image ; et si vous réaffichez plus loin l'image choisie (<code>{'{voiture.shown}'}</code>), MindCraft research affiche à cet endroit l'image du choix fait. Les images introuvables sont listées dans l'aperçu.
            </p>
            <div className={styles.infoBox}>
              <strong>À vérifier après l'import :</strong> certains éléments n'ont pas d'équivalent dans MindCraft (calculs, conditions compliquées, tableaux de nombres…). La fenêtre d'import les liste avant que vous validiez : il faudra les refaire à la main. Dans les <strong>tableaux</strong>, MindCraft note le numéro de la colonne choisie (1, 2, 3…) au lieu du code LimeSurvey. Les réponses de vos participant·e·s LimeSurvey ne sont jamais importées.
            </div>
          </div>

          <div className={styles.subsection} id="importer-qualtrics">
            <h3 className={styles.subsectionTitle}>1.5 Importer un questionnaire Qualtrics</h3>
            <p className={styles.p}>
              Votre questionnaire est sur <strong>Qualtrics</strong> ? Dans Qualtrics, exportez-le (menu Outils → Importer/Exporter → « Exporter le questionnaire », fichier <code>.qsf</code>), puis choisissez ce fichier dans « Importer une étude ». MindCraft research le transforme en étude, que vous pouvez ensuite modifier comme n'importe quelle autre.
            </p>
            <p className={styles.p}><strong>Ce qui est repris :</strong></p>
            <ul className={styles.list}>
              <li>les questions et leurs réponses, <strong>avec les mêmes codes</strong> que dans les exports Qualtrics : les données recueillies sur les deux plateformes pourront être rassemblées ;</li>
              <li>les blocs, dans l'ordre du déroulé du questionnaire, et les sauts de page ;</li>
              <li>les conditions simples, par exemple « afficher cette question seulement si la personne a répondu Oui » ;</li>
              <li>la fin anticipée (par exemple « si la personne n'est pas majeure, fin du questionnaire ») ;</li>
              <li>le tirage au sort entre blocs : ordre aléatoire, ou un seul bloc par personne (il devient alors une condition expérimentale) ;</li>
              <li>les traductions, si le questionnaire existe en plusieurs langues.</li>
            </ul>
            <div className={styles.infoBox}>
              <strong>À vérifier après l'import :</strong> certains éléments n'ont pas d'équivalent dans MindCraft (tableaux côte à côte, données intégrées, conditions compliquées…). La fenêtre d'import les liste avant que vous validiez : il faudra les refaire à la main. Dans les <strong>matrices</strong>, MindCraft note le numéro de la colonne choisie (1, 2, 3…) au lieu de la valeur Qualtrics.
            </div>
          </div>

          <h3 className={styles.subsectionTitle}>1.6 Les étapes d'une étude</h3>
          <p className={styles.p}>
            MindCraft research suit le cycle d'une recherche, et cette documentation aussi : préenregistrement, conception, collecte, puis science ouverte. Dans la colonne de gauche d'une étude, sous la navigation, « Avancement de l'étude » montre où en est chacune de ces quatre étapes. Un clic sur une étape ouvre l'onglet concerné. Elle informe seulement : elle ne bloque rien.
          </p>
          <table className={styles.table}>
            <thead>
              <tr><th>Étape</th><th>Ce qu'elle indique</th></tr>
            </thead>
            <tbody>
              <tr><td>Préenregistrement</td><td>Non commencé, Brouillon, « Verrouillé le … » (avec le nombre d'amendements), « Fait ailleurs » ou « Sans préenregistrement » selon votre choix en haut de l'onglet Préenregistrement</td></tr>
              <tr><td>Conception</td><td>« En cours · modifiée le … » ; puis « Version enregistrée le … » au premier participant ; ou, signalé par « ! », « Modifiée pendant la collecte » si l'étude a changé depuis (le détail est dans le cahier de labo)</td></tr>
              <tr><td>Collecte</td><td>Pas commencée, « En collecte (23/120) » (participants ayant commencé / objectif), puis « Terminée » avec le nombre de participants ayant terminé</td></tr>
              <tr><td>Science ouverte</td><td>« Dépôt à faire », ou « Dépôt renseigné » dès qu'un lien vers les données ou le matériel est indiqué dans l'onglet Open Science</td></tr>
            </tbody>
          </table>

          <div className={styles.subsection} id="premiere-etude">
            <h3 className={styles.subsectionTitle}>1.7 Votre première étude, pas à pas</h3>
            <p className={styles.p}>
              Exemple simple : un court questionnaire, sans condition expérimentale. Comptez une quinzaine de minutes.
            </p>
            <ol className={styles.list}>
              <li><strong>Créez l'étude.</strong> Dans votre projet, cliquez sur « Nouvelle étude » et donnez-lui un nom. L'étude démarre en <em>Brouillon</em> : aucun participant ne peut y accéder.</li>
              <li><strong>Ajoutez un message d'accueil.</strong> Dans la palette de gauche, cliquez sur « Message d'accueil » et rédigez la présentation de l'étude.</li>
              <li><strong>Ajoutez un questionnaire.</strong> Ajoutez un bloc « Questionnaire », puis une question. Donnez-lui un <strong>code</strong> court (par exemple <code>AGE</code>) : ce sera le nom de sa colonne dans vos données.</li>
              <li><strong>Terminez par un message de fin.</strong> Ajoutez un bloc « Message de fin » pour remercier la personne. Sans lui, la passation se termine au dernier bouton.</li>
              <li><strong>Testez.</strong> Cliquez sur « Prévisualiser » : vous passez l'étude comme un participant, et rien n'est enregistré. Corrigez ce qui doit l'être.</li>
              <li><strong>Ouvrez la collecte.</strong> Cliquez sur le bouton <em>« Ouvrir la collecte »</em>, en haut de l'étude, et confirmez. Cliquez ensuite sur « Lien participation » et copiez le lien à envoyer.</li>
              <li><strong>Suivez et récupérez.</strong> L'onglet Design affiche le nombre de participants. L'onglet Export permet de télécharger les données à tout moment.</li>
            </ol>
            <div className={styles.tipBox}>
              <strong>Un conseil avant d'envoyer le lien :</strong> faites une vraie passation d'essai avec le lien de participation, téléchargez l'export et vérifiez qu'il contient ce dont vous avez besoin. Effacez ensuite ces réponses de test avec « Réinitialiser les données » (voir <a href="#section-13" className={styles.link}>13.2</a>).
            </div>
          </div>

          <div className={styles.subsection} id="etude-demo">
            <h3 className={styles.subsectionTitle}>1.8 Explorer l'étude de démonstration</h3>
            <p className={styles.p}>
              À la création de votre compte, MindCraft ajoute un projet <strong>« Démo MindCraft »</strong> à votre tableau de bord. Il contient une étude complète, l'<strong>« Étude de démonstration (données fictives) »</strong>, que vous pouvez ouvrir, modifier et prévisualiser sans risque : elle est <em>Archivée</em>, donc aucun participant n'y accède. Les captures d'écran de ce guide en sont tirées.
            </p>
            <p className={styles.p}>
              L'étude a déjà fait tout le parcours d'une vraie étude, avec des <strong>données fictives</strong>, pour que vous puissiez tout voir rempli, jusqu'au dossier prêt à déposer :
            </p>
            <ul className={styles.list}>
              <li>un <strong>préenregistrement verrouillé</strong>, avec son PDF et son lien pour relecture anonyme (<a href="#section-2" className={styles.link}>section 2</a>), et un tableau d'écarts rempli ;</li>
              <li>une <strong>collecte terminée</strong> : 32 participants simulés (28 ont terminé, 3 abandons, 1 refus de consentement), répartis entre les deux groupes, avec leurs réponses et les essais de la tâche. Les exports fonctionnent comme pour une vraie étude ;</li>
              <li>un <strong>cahier de labo</strong> : séances de passation, un incident, un écart, une décision, et une correction affichée sous l'entrée corrigée ;</li>
              <li>la <strong>description des données</strong> de l'onglet Open Science, déjà remplie : « Préparer le dépôt » produit une archive complète (données, codebook, préenregistrement, écarts, README).</li>
            </ul>
            <p className={styles.p}>
              Tout est fictif et l'indique : le titre de l'étude, le préenregistrement, le cahier de labo et le README de l'archive. Le préenregistrement de la démo est supprimé avec elle (un vrai préenregistrement verrouillé, lui, reste consultable).
            </p>
            <p className={styles.p}>
              <strong>Compte créé avant cette démo complète ?</strong> Sur la carte du projet « Démo MindCraft » du tableau de bord, cliquez sur <strong>« Remplacer la démo »</strong>. L'ancien projet « Démo MindCraft » est supprimé, avec ce que vous y aviez ajouté, puis recréé avec la démo complète. Vos autres projets ne sont pas touchés.
            </p>
            <Capture fichier="demo-tableau-de-bord" hauteur={625} alt="Tableau de bord avec le projet Démo MindCraft">
              Le tableau de bord : cliquez sur le projet « Démo MindCraft », puis sur l'étude.
            </Capture>
            <p className={styles.p}>L'étude réunit 13 blocs, dans l'ordre où les participants les voient :</p>
            <ul className={styles.list}>
              <li>un <strong>message d'accueil</strong> et une question de <strong>consentement</strong> ;</li>
              <li>sept <strong>questionnaires</strong>, un par famille de questions (choix unique, choix multiple, texte, échelles…) : voir la <a href="#section-4" className={styles.link}>section 4</a> ;</li>
              <li>deux <strong>tâches</strong> avec mesure du temps de réaction : voir la <a href="#section-5" className={styles.link}>section 5</a> ;</li>
              <li>un bloc <strong>Logique</strong> : voir la <a href="#section-9" className={styles.link}>section 9</a> ;</li>
              <li>un <strong>message de fin</strong>.</li>
            </ul>
            <Capture fichier="demo-constructeur" alt="Onglet Constructeur de l'étude de démonstration">
              L'onglet Constructeur : à gauche, la palette pour ajouter un bloc ; au centre, les blocs de l'étude ; en haut, les onglets et le bouton « Prévisualiser ».
            </Capture>
            <p className={styles.p}>
              L'étude a aussi un design à deux groupes (<a href="#section-7" className={styles.link}>section 7</a>) et des mesures physiologiques activées (<a href="#section-6" className={styles.link}>section 6</a>), pour que vous puissiez voir ces réglages remplis. Cliquez sur <strong>« Prévisualiser »</strong> pour la parcourir comme un participant : un bandeau orange rappelle que rien n'est enregistré.
            </p>
            <Capture fichier="demo-apercu-participant" hauteur={713} alt="Prévisualisation de l'étude de démonstration, question de consentement">
              La prévisualisation : ce que voit le participant, ici la question de consentement.
            </Capture>
            <div className={styles.tipBox}>
              <strong>Pour apprendre :</strong> modifiez un bloc de la démonstration, puis prévisualisez. Vous pouvez supprimer le projet quand vous n'en avez plus besoin.
            </div>
          </div>
        </section>

        {/* ── 2. PRÉENREGISTREMENT ── */}
        <section id="section-2" className={styles.section}>
          <h2 className={styles.sectionTitle}>
            <span className={styles.sectionIcon}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>
            </span>
            2. Préenregistrement
          </h2>

          <EnBref>Préenregistrer, c'est écrire vos hypothèses et votre plan d'analyse <em>avant</em> de collecter, puis figer ce texte avec une date. Cela montre que vos choix n'ont pas été faits après avoir vu les résultats. C'est facultatif, et le verrouillage est définitif : relisez bien avant de verrouiller.</EnBref>

          <Capture fichier="demo-preenregistrement" alt="Onglet Préenregistrement de l'étude de démonstration">
            L'onglet Préenregistrement, ici dans l'<a href="#etude-demo" className={styles.link}>étude de démonstration</a> : un préenregistrement verrouillé, avec sa date, son empreinte et le lien pour relecture anonyme, puis le tableau des écarts.
          </Capture>

          <p className={styles.p}>
            L'onglet <strong>« Préenregistrement »</strong>, le premier de chaque étude, sert à décrire vos hypothèses, votre plan et vos analyses <strong>avant la collecte</strong>, puis à les verrouiller. Le modèle utilisé est adapté de celui d'OSF (<em>OSF Preregistration</em>) : 25 questions en 6 parties (informations sur l'étude, plan, échantillonnage, variables, analyses, autre). Chaque question est affichée en français, avec l'intitulé anglais d'origine.
          </p>
          <p className={styles.p} style={{ fontSize: 13, color: 'var(--gray-500)' }}>
            Source du modèle : Bowman, S. D., DeHaven, A. C., Errington, T. M., Hardwicke, T. E., Mellor, D. T., Nosek, B. A., &amp; Soderberg, C. K. (2020). <em>OSF Prereg Template</em>. MetaArXiv. <a href="https://doi.org/10.31219/osf.io/epgjd" target="_blank" rel="noopener noreferrer">doi.org/10.31219/osf.io/epgjd</a> — licence CC0 (domaine public). Les libellés et aides en français sont propres à MindCraft research. MindCraft research n'est pas affiliée au Center for Open Science : les préenregistrements sont datés et conservés par MindCraft research, pas par OSF.
          </p>

          <p className={styles.p}>
            <strong>Où se fait le préenregistrement ?</strong> En haut de l'onglet, choisissez <em>Sur MindCraft research</em> (par défaut), <em>Fait ailleurs</em> (AsPredicted, OSF… : indiquez le lien : il est repris dans l'onglet Open Science et dans le codebook) ou <em>Pas de préenregistrement</em> (étude pilote, exploratoire…). Dans les deux derniers cas, le formulaire est masqué, la colonne d'avancement l'indique et MindCraft research ne signale plus l'absence de préenregistrement au passage « En collecte ». Le choix se modifie à tout moment tant que rien n'est verrouillé ; un brouillon commencé est conservé.
          </p>

          <h3 className={styles.subsectionTitle}>Rédiger</h3>
          <ul style={{ margin: '6px 0 12px 0', paddingLeft: 18, fontSize: 14, lineHeight: 1.8 }}>
            <li><strong>Brouillon enregistré automatiquement</strong>, ou tout de suite avec le bouton <em>« Enregistrer le brouillon »</em> en bas de la page ; modifiable à volonté tant qu'il n'est pas verrouillé.</li>
            <li><strong>Langue :</strong> français ou anglais. Elle fixe les titres du PDF et la langue des textes pré-remplis ; rédigez vos réponses dans cette langue.</li>
            <li><strong>Pré-remplir depuis la conception :</strong> MindCraft research propose un texte pour les questions qu'elle peut déduire de l'étude (titre, plan expérimental, randomisation, taille d'échantillon, règle d'arrêt, variables manipulées et mesurées avec leurs codes). Ce ne sont que des propositions : relisez-les et complétez-les. Sous chaque question concernée, le bouton <em>« Proposition MindCraft research »</em> affiche la proposition, que vous pouvez utiliser ou ignorer.</li>
            <li><strong>Mise en forme :</strong> au-dessus de chaque paragraphe, les boutons <em>G</em> (gras), <em>I</em> (italique), <em>S</em> (souligné) et <em>« • Liste »</em>. Ils ajoutent des marques autour du texte sélectionné (<code>**gras**</code>, <code>*italique*</code>, <code>__souligné__</code>, <code>- </code> en début de ligne pour une liste), que vous pouvez aussi taper vous-même. <em>« Aperçu »</em> montre le résultat ; le PDF et les liens de consultation l'affichent aussi.</li>
            <li><strong>Obligatoires</strong> pour verrouiller : le titre et les hypothèses. Les autres questions vides sont signalées au moment du verrouillage.</li>
          </ul>

          <h3 className={styles.subsectionTitle}>Verrouiller</h3>
          <p className={styles.p}>
            Seul le <strong>propriétaire</strong> de l'étude peut verrouiller, de préférence avant le premier participant. Le verrouillage est <strong>définitif</strong> :
          </p>
          <ul style={{ margin: '6px 0 12px 0', paddingLeft: 18, fontSize: 14, lineHeight: 1.8 }}>
            <li>MindCraft research enregistre la <strong>date et l'heure du serveur</strong> et calcule une <strong>empreinte</strong> du texte (SHA-256) : toute modification du texte changerait l'empreinte ;</li>
            <li>le texte ne peut <strong>plus jamais être modifié</strong> ; une entrée automatique est ajoutée au cahier de labo ;</li>
            <li>si des participants avaient déjà commencé l'étude, c'est indiqué dans le cahier de labo ;</li>
            <li>le texte verrouillé est replié dans l'onglet (bouton <em>« Afficher le texte »</em>) : les liens, les écarts et les amendements restent visibles ; son lien figure dans l'onglet Open Science et dans le codebook ;</li>
            <li><strong>sur demande</strong> (case <em>« Envoyer le PDF par e-mail »</em>, décochée par défaut, dans la fenêtre de verrouillage), le PDF est envoyé au propriétaire de l'étude et aux auteurs dont l'e-mail est indiqué, en un seul message, les auteurs étant en copie cachée : aucun ne voit l'adresse des autres. Les auteurs n'ont pas besoin de compte MindCraft research et ne reçoivent aucun autre message. Le résultat de l'envoi s'affiche dans l'onglet ; en cas d'échec, téléchargez le PDF et transmettez-le vous-même.</li>
          </ul>

          <h3 className={styles.subsectionTitle}>Partager</h3>
          <table className={styles.table}>
            <thead>
              <tr><th>Moyen</th><th>Contenu</th><th>Usage</th></tr>
            </thead>
            <tbody>
              <tr><td>Onglet de l'étude</td><td>Complet</td><td>Vous et vos collaborateurs</td></tr>
              <tr><td>Lien pour relecture anonyme</td><td>Sans les noms des auteurs ; toujours actif</td><td>À donner à une revue pour une relecture en double aveugle</td></tr>
              <tr><td>Lien public</td><td>Complet ; désactivé par défaut, activable et désactivable par le propriétaire</td><td>À mettre dans l'article une fois publié</td></tr>
              <tr><td>PDF et PDF anonyme</td><td>Texte, date et heure du verrouillage, empreinte, lien de vérification, amendements</td><td>À joindre à une soumission, à conserver, ou à déposer dans un entrepôt de données sécurisé (par exemple Recherche Data Gouv) avec le matériel, les données et les scripts</td></tr>
            </tbody>
          </table>
          <p className={styles.p}>
            Les liens s'ouvrent sans compte MindCraft research. Ils ne s'appliquent qu'à un préenregistrement verrouillé : un brouillon n'est jamais visible hors de l'étude. Pensez à ne pas citer de nom d'auteur dans le texte lui-même si vous utilisez le lien anonyme.
          </p>
          <div className={styles.infoBox}>
            <strong>Un lien, pas un DOI.</strong> Le modèle se base sur celui d'OSF, mais MindCraft research fonctionne comme AsPredicted : elle ne crée pas de DOI. Le préenregistrement est identifié par son <strong>lien</strong>, sa <strong>date de verrouillage</strong> et son <strong>empreinte</strong>, comme un préenregistrement AsPredicted, largement utilisé en psychologie. Le lien reste valide tant que MindCraft research existe, <strong>même si l'étude, le projet ou le compte de l'auteur est supprimé</strong> (voir « Conservation » ci-dessous). Si une revue exige un DOI, ou pour un archivage à long terme, déposez aussi le PDF dans un entrepôt de données sécurisé qui attribue un DOI (par exemple Recherche Data Gouv), avec le matériel, les données et les scripts de l'étude : l'empreinte imprimée dans le PDF permet de vérifier qu'il s'agit du même texte.
          </div>

          <h3 className={styles.subsectionTitle}>Amendements</h3>
          <p className={styles.p}>
            Après verrouillage, un complément ou un changement s'ajoute par un <strong>amendement</strong>, daté et lui aussi définitif, classé en <em>Précision</em> (clarifie sans rien changer au protocole), <em>Écart mineur</em> ou <em>Écart majeur</em> (touche les hypothèses, les conditions, les mesures principales ou les analyses). Les amendements figurent sous le texte d'origine, dans le PDF et sur les liens, et sont notés dans le cahier de labo. Le propriétaire et les éditeurs peuvent en ajouter.
          </p>

          <h3 className={styles.subsectionTitle}>Écarts au préenregistrement</h3>
          <p className={styles.p}>
            Une fois le préenregistrement verrouillé, l'encart <strong>« Écarts au préenregistrement »</strong> compare l'étude à ce qui a été préenregistré et propose, pour chaque écart, une catégorie et un moment. Le tableau suit le format attendu par les revues : <strong>écart, catégorie, moment, raison, impact</strong>.
          </p>
          <table className={styles.table}>
            <thead>
              <tr><th>Écart repéré par MindCraft research</th><th>Catégorie proposée</th></tr>
            </thead>
            <tbody>
              <tr><td>Des participants avaient commencé l'étude avant le verrouillage</td><td>Majeur</td></tr>
              <tr><td>Type de plan, facteur ou condition ajouté ou retiré</td><td>Majeur</td></tr>
              <tr><td>Mesure ou tâche préenregistrée supprimée de l'étude</td><td>Majeur</td></tr>
              <tr><td>Mesure ou tâche ajoutée, non préenregistrée (à déclarer comme exploratoire)</td><td>Mineur</td></tr>
              <tr><td>Effectif final (participants ayant terminé) différent de l'effectif prévu</td><td>Majeur au-delà de 10 %, sinon mineur</td></tr>
              <tr><td>Objectif de participants modifié pendant la collecte</td><td>Majeur au-delà de 10 %, sinon mineur</td></tr>
              <tr><td>Matériel modifié après le verrouillage (consigne, item, paramètre)</td><td>Mineur</td></tr>
              <tr><td>Amendement au préenregistrement</td><td>Sa catégorie</td></tr>
              <tr><td>Entrée « Écart » du cahier de labo, ajoutée après le verrouillage</td><td>Mineur, à classer</td></tr>
            </tbody>
          </table>
          <ul style={{ margin: '6px 0 12px 0', paddingLeft: 18, fontSize: 14, lineHeight: 1.8 }}>
            <li><strong>Catégories :</strong> majeur, mineur, précision, ou <em>sans objet</em> (par exemple un changement de matériel déjà couvert par un autre écart ; la raison est alors obligatoire). Vous pouvez toujours changer la catégorie proposée.</li>
            <li><strong>Moment :</strong> proposé d'après les dates : avant ou après le verrouillage, avant le premier participant, pendant ou après la collecte, et surtout <strong>avant ou après un premier accès aux données</strong>, c'est-à-dire le premier export des données après le verrouillage. Un écart décidé avant d'avoir vu les données est peu suspect ; après, il doit être justifié. Le moment reste modifiable.</li>
            <li><strong>Raison et impact :</strong> à écrire par les auteurs. L'impact dit ce que l'écart change pour l'interprétation des résultats.</li>
            <li><strong>Ce que MindCraft research ne voit pas</strong> (analyse différente de celle prévue, hypothèse reformulée, critère d'exclusion modifié) : ajoutez-le avec <em>« Déclarer un écart »</em>.</li>
            <li><strong>Export :</strong> <em>ODT</em> (document texte ouvert, qui s'ouvre aussi dans Word et Google Docs), à joindre à l'article ou au dépôt des données, ou <em>CSV</em>. La langue du tableau est celle du préenregistrement.</li>
          </ul>
          <p className={styles.p}>
            Le tableau reste modifiable jusqu'à la publication ; seuls le propriétaire et les éditeurs peuvent le compléter. Les écarts détectés évoluent avec l'étude : un écart corrigé (mesure remise, par exemple) disparaît du tableau. L'écart d'effectif apparaît une fois la collecte terminée.
          </p>

          <h3 className={styles.subsectionTitle}>Conservation</h3>
          <p className={styles.p}>
            Un préenregistrement verrouillé est <strong>conservé même si l'étude ou votre compte est supprimé</strong>, pour que les revues, les relecteurs et les lecteurs puissent toujours le vérifier par ses liens. Un brouillon, lui, est supprimé avec l'étude.
          </p>
          <p className={styles.p}>
            <strong>Retrait.</strong> Les auteurs peuvent demander le retrait d'un préenregistrement verrouillé via le contact indiqué dans les conditions d'utilisation. Le contenu (texte, auteurs, amendements) est alors effacé ; les liens restent actifs et affichent un avis de retrait, avec sa date et son motif, la date du verrouillage d'origine et l'empreinte. Ainsi, un lecteur qui suit un lien cité dans un article comprend que le document a été retiré. Le retrait est noté dans le cahier de labo de l'étude.
          </p>

          <div className={styles.infoBox}>
            <strong>Collecte sans préenregistrement.</strong> Elle reste possible : au passage « En collecte », MindCraft research signale simplement qu'aucun préenregistrement n'est verrouillé. Les études déjà en collecte ne sont pas modifiées.
          </div>
        </section>

        {/* ── 3. ÉDITEUR DE BLOCS ── */}
        <section id="section-3" className={styles.section}>
          <h2 className={styles.sectionTitle}>
            <span className={styles.sectionIcon}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-7 3c1.93 0 3.5 1.57 3.5 3.5S13.93 13 12 13s-3.5-1.57-3.5-3.5S10.07 6 12 6zm7 13H5v-.23c0-.62.28-1.2.76-1.58C7.47 15.82 9.64 15 12 15s4.53.82 6.24 2.19c.48.38.76.97.76 1.58V19z"/></svg>
            </span>
            3. L'éditeur de blocs
          </h2>

          <EnBref>Une étude est une suite de <strong>blocs</strong>, comme les pages d'un livret : accueil, questionnaire, tâche, logique, message de fin. Les participants les parcourent de haut en bas. L'éditeur sert à ajouter, ranger et régler ces blocs.</EnBref>

          <p className={styles.p}>
            L'éditeur de blocs (ou "builder") est l'interface principale de création d'une étude. Il se compose de trois zones :
          </p>
          <ul className={styles.list}>
            <li><strong>Palette de blocs (gauche)</strong> — Cliquez sur un type de bloc pour l'ajouter à la fin de votre étude.</li>
            <li><strong>Zone centrale</strong> — Affiche la structure de votre étude (onglet "Structure") ou la configuration du bloc sélectionné (onglet "Configurer").</li>
            <li><strong>Barre d'onglets supérieure</strong> — Naviguez entre Préenregistrement, Constructeur, Design, Mise en forme et langues, Mesures physio, Cahier de labo, Export et Open Science.</li>
          </ul>

          <div className={styles.infoBox}>
            <strong>Deux façons d'ajouter un bloc :</strong>
            <ul style={{ marginTop: 6, marginBottom: 0 }}>
              <li>Cliquer sur un type dans la <strong>palette de gauche</strong> → le bloc s'ajoute <strong>à la fin</strong> de la liste.</li>
              <li>Cliquer sur le bouton <strong>« + Insérer ici »</strong> qui apparaît au survol entre deux blocs → le bloc s'insère <strong>directement à la position choisie</strong>.</li>
            </ul>
          </div>

          <div className={styles.infoBox}>
            <strong>Réordonner les blocs :</strong> saisissez la poignée à gauche d'un bloc (six points) et glissez-la vers la position souhaitée. Une <strong>ligne bleue</strong> apparaît pendant le déplacement pour indiquer où le bloc va être inséré. Les blocs s'exécutent dans l'ordre défini.
          </div>

          <div className={styles.infoBox}>
            <strong>Ce qui s'enregistre seul, et ce qui demande un clic.</strong>
            <ul style={{ marginTop: 6, marginBottom: 0 }}>
              <li><strong>Ce que vous cochez ou choisissez</strong> (un interrupteur, une liste déroulante, le nom d'un bloc, les réglages de l'onglet Design) s'enregistre <strong>automatiquement</strong>. Une mention « enregistré automatiquement » le rappelle.</li>
              <li><strong>Ce que vous écrivez dans un formulaire</strong> (une question, un message d'accueil, une tâche, une règle de logique, la mise en forme, les traductions, les mesures physio, l'Open Science) s'enregistre avec le bouton <strong>« Enregistrer »</strong>.</li>
              <li>Tant que vous n'avez pas enregistré, la mention <em>« ● Modifications non enregistrées »</em> s'affiche près du bouton. Si vous changez d'onglet ou de bloc, ou si vous fermez la page, MindCraft research vous demande d'abord confirmation.</li>
              <li>Le préenregistrement fait exception : son brouillon s'enregistre automatiquement pendant que vous écrivez (voir la <a href="#section-2" className={styles.link}>section 2</a>).</li>
            </ul>
          </div>

          <p className={styles.p}>
            <strong>Gagner de la place.</strong> Le bouton <em>« Réduire »</em>, en bas de la colonne sombre de gauche, la replie en une bande étroite : la zone de travail s'élargit, et votre choix est conservé. Quand vous modifiez une question, son formulaire prend toute la hauteur de la page ; seule la barre <em>Annuler / Enregistrer</em> reste visible en bas.
          </p>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>3.1 Types de blocs disponibles</h3>
            <div className={styles.blockGrid}>
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'#DDD6FE',color:'#4F46E5'}}>ACCUEIL</span>
                <p className={styles.blockCardTitle}>Message d'accueil</p>
                <p className={styles.blockCardDesc}>Page d'introduction ou consignes. Titre, texte libre (HTML) et bouton de démarrage personnalisable.</p>
              </div>
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'#A7F3D0',color:'#059669'}}>QUESTIONNAIRE</span>
                <p className={styles.blockCardTitle}>Questionnaire</p>
                <p className={styles.blockCardDesc}>Bloc de questions. 30+ types disponibles. Ordre aléatoire configurable.</p>
              </div>
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'#BFDBFE',color:'#2563EB'}}>TÂCHE</span>
                <p className={styles.blockCardTitle}>Tâche comportementale</p>
                <p className={styles.blockCardDesc}>Présentation de stimuli avec mesure de temps de réaction. Phases entraînement / test.</p>
              </div>
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'#FDE68A',color:'#D97706'}}>LOGIQUE</span>
                <p className={styles.blockCardTitle}>Logique</p>
                <p className={styles.blockCardDesc}>Branchement conditionnel basé sur les réponses précédentes. Routage dynamique.</p>
              </div>
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'#F1F5F9',color:'#64748B'}}>DEBRIEFING</span>
                <p className={styles.blockCardTitle}>Message de fin</p>
                <p className={styles.blockCardDesc}>Page de conclusion. Redirection automatique vers la plateforme de recrutement ou une URL personnalisée. Un lien permet au participant d'imprimer ou d'enregistrer en PDF la notice d'information, le consentement et ce message (option activée par défaut).</p>
              </div>
            </div>
          </div>

          <h3 className={styles.subsectionTitle}>3.2 Astuces de l'éditeur</h3>
          <div className={styles.tipBox}>
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              <li>
                <strong>Édition rapide du code.</strong> Dans la liste des questions d'un bloc, le code est cliquable : on le modifie directement (<kbd>Entrée</kbd> pour valider, <kbd>Échap</kbd> pour annuler), sans ouvrir la fenêtre complète. Un code déjà utilisé dans le bloc est refusé.
              </li>
              <li>
                <strong>Étiquettes visuelles.</strong> Chaque question affiche ses options actives : <em>obligatoire</em>, <em>📌 ancré</em>, <em>🔀 questions mélangées</em>, <em>🔀 choix / items mélangés</em> (mélangé par participant·e), <em><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ verticalAlign: '-1px', marginRight: 3 }}><path d="M21 17h-8l-3.5 -5h-6.5"/><path d="M21 7h-8l-3.5 5"/><path d="M18 10l3 -3l-3 -3"/><path d="M18 20l3 -3l-3 -3"/></svg>si X</em> (condition d'affichage). <a href="#section-19" className={styles.link}>Voir tous les repères visuels →</a>
              </li>
              <li>
                <strong>Coller plusieurs items d'un coup.</strong> Pour les questions à choix et les matrices, le bouton <em>📋 Coller plusieurs modalités / items</em> (à côté de <em>+ Ajouter</em>) transforme <strong>chaque ligne collée</strong> (depuis Word, Excel…) en un item, avec codes auto-générés.
              </li>
              <li>
                <strong>Réorganiser par glisser-déposer.</strong> Une poignée <em>⠿</em> à gauche de chaque modalité / item permet de la déplacer ; l'ordre est enregistré à la sauvegarde.
              </li>
              <li>
                <strong>Découper un bloc en plusieurs pages.</strong> Ajoutez un <em>📄 Saut de page</em> entre deux questions d'un bloc Questionnaire : la personne verra les questions suivantes sur une nouvelle page. Pratique pour éviter une très longue page.
              </li>
              <li>
                <strong>Dupliquer vers un autre bloc.</strong> Le bouton <em>Dupliquer</em> copie la question dans le bloc courant ; la flèche <em>▾</em> à côté permet de choisir un autre bloc <em>Questionnaire</em> (utile pour pré-test / post-test).
              </li>
            </ul>
          </div>

          <h3 className={styles.subsectionTitle}>3.3 Temps limite d'un bloc Questionnaire</h3>
          <p className={styles.p}>
            Dans les réglages d'un bloc <em>Questionnaire</em>, l'option <strong>« Temps limite »</strong> fixe une durée maximale (minutes et secondes) pour tout le bloc, sauts de page compris. Exemple : <em>« Trouvez un maximum d'idées sur ce thème en 10 minutes »</em>, avec une question texte long.
          </p>
          <ul style={{ margin: '6px 0 12px 0', paddingLeft: 18, fontSize: 14, lineHeight: 1.8 }}>
            <li><strong>Compte à rebours :</strong> affiché en haut de la page (orange la dernière minute, rouge les 10 dernières secondes). Il peut être masqué.</li>
            <li><strong>À l'échéance :</strong> les réponses déjà saisies sont enregistrées, même si des questions obligatoires sont vides, et la suite de l'étude s'affiche automatiquement.</li>
            <li>Le participant peut <strong>continuer avant la fin du temps</strong> (bouton habituel, avec les règles d'obligation habituelles).</li>
            <li>Recharger la page <strong>ne remet pas le compteur à zéro</strong> (sauf en prévisualisation, pour pouvoir retester).</li>
            <li>Pour savoir qui est allé jusqu'au bout du temps, cochez <em>« Inclure le temps par page »</em> à l'export : une durée égale au temps limite indique que le temps a été écoulé.</li>
          </ul>
          <p className={styles.p}>
            Annoncez la durée dans la consigne. Le bloc porte l'étiquette <em>⏱ 10 min</em> dans la structure de l'étude.
          </p>
        </section>

        {/* ── 4. TYPES DE QUESTIONS ── */}
        <section id="section-4" className={styles.section}>
          <h2 className={styles.sectionTitle}>
            <span className={styles.sectionIcon}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 17h-2v-2h2v2zm2.07-7.75l-.9.92C13.45 12.9 13 13.5 13 15h-2v-.5c0-1.1.45-2.1 1.17-2.83l1.24-1.26c.37-.36.59-.86.59-1.41 0-1.1-.9-2-2-2s-2 .9-2 2H8c0-2.21 1.79-4 4-4s4 1.79 4 4c0 .88-.36 1.68-.93 2.25z"/></svg>
            </span>
            4. Types de questions
          </h2>

          <EnBref>Le type de question fixe la façon de répondre : cocher, écrire, déplacer un curseur… Chaque question a un <strong>code</strong> (par exemple <code>AGE</code>) qui devient le nom de sa colonne dans vos données : choisissez-le court et parlant. Les codes servent aussi aux conditions d'affichage (section 9). <a href="/docs/presentation/types-de-questions.html" target="_blank" rel="noopener" className={styles.link}>Voir le rendu de chaque type côté participant</a>.</EnBref>

          <p className={styles.p}>
            Les types de questions sont organisés en cinq catégories : choix, texte, numérique, échelles &amp; matrices, et spécial. Chaque question peut être marquée comme obligatoire et ses choix peuvent être randomisés (sauf les choix ancrés).
          </p>

          <div className={styles.infoBox}>
            <strong>Une image avec un texte à côté.</strong> Dans une question <em>Image</em>, le champ <em>« Texte à côté de l'image »</em> place un texte sur la même ligne que l'image, à droite ou à gauche selon <em>« Position du texte »</em>. Sur un écran étroit (téléphone), le texte passe sous l'image pour rester lisible ; activez <em>« Garder côte à côte sur téléphone »</em> si la consigne repose sur leur comparaison : chacun prend alors la moitié de la largeur, même sur téléphone. Sans texte, l'image s'affiche seule.
          </div>

          <div className={styles.infoBox}>
            <strong>Une échelle en images.</strong> Dans une question <em>Choix avec image / audio / vidéo</em>, activez <em>« Afficher les choix sur une seule ligne »</em> : les choix sont placés côte à côte, chaque image au-dessus de son bouton, et le participant voit toute l'échelle d'un coup. Pour une échelle sans texte, laissez les libellés vides. La réponse s'enregistre comme un choix unique ordinaire, avec le code du choix. Avec beaucoup de choix, les images sont petites sur téléphone. Si le zoom est activé, la loupe se place sous chaque image, pour ne pas la cacher. Pour des images plus grandes sur ordinateur, élargissez la page avec <em>« Largeur du contenu »</em>, dans l'onglet Design.
          </div>

          <div className={styles.infoBox}>
            <strong>Deux contenus côte à côte.</strong> Pour placer deux vidéos, deux images, un texte et une image, ou un audio et un texte sur la même ligne, activez <em>« Côte à côte avec le contenu voisin »</em> dans les paramètres <strong>de chacun des deux</strong>. Chacun prend alors la moitié de la largeur. Ils doivent se suivre, sur la même page (sans saut de page entre les deux). Sur téléphone, ils passent l'un sous l'autre. Un contenu réglé ainsi mais seul garde toute la largeur : l'éditeur vous prévient dans ce cas. Si l'ordre du bloc est tiré au hasard, le tirage peut les séparer : ancrez les deux contenus (bouton <em>« 📌 Ancrer »</em> dans la liste des éléments) pour qu'ils gardent leur place, l'un à côté de l'autre.
          </div>

          <div className={styles.infoBox}>
            <strong>Vidéo : largeur et contrôles.</strong> <em>« Largeur max (px) »</em> fixe la largeur de la vidéo, YouTube compris ; sans valeur, la vidéo garde sa taille habituelle. Les contrôles de lecture (lecture, pause, avance) sont affichés par défaut. Pour les masquer, désactivez <em>« Afficher les contrôles »</em> et activez <em>« Lecture automatique »</em> : sans lecture automatique, le participant ne pourrait pas lancer la vidéo, les contrôles restent donc visibles. Si le navigateur bloque la lecture automatique, les contrôles réapparaissent. Les mêmes réglages existent pour l'audio.
            <br /><br />
            <strong>Attention, vidéos YouTube :</strong> en lecture automatique, elles démarrent <strong>sans le son</strong>. Ce sont les navigateurs qui l'imposent, MindCraft research ne peut pas l'éviter. Si le son compte pour votre étude, laissez les contrôles affichés pour que le participant le remette, ou déposez la vidéo comme fichier (MP4, WebM) plutôt que par un lien YouTube.
          </div>

          <div className={styles.infoBox}>
            <strong>Permettre d'effacer une réponse.</strong> Dans une question facultative à choix unique (boutons radio, boutons côte à côte, choix avec média, choix en cascade), une échelle (Likert, curseur) ou un tableau (matrice, différentiel sémantique, deux échelles côte à côte), le participant peut changer sa réponse mais pas la retirer. Pour le lui permettre, décochez <em>« Réponse obligatoire »</em> puis activez <em>« Permettre d'effacer la réponse »</em> dans les paramètres de la question : un lien <em>« Effacer ma réponse »</em> apparaît sous la question une fois une réponse donnée, ou une croix au bout de chaque ligne pour un tableau. Une réponse effacée n'est pas enregistrée : la case reste vide dans l'export. L'option est désactivée par défaut, donc rien ne change dans les études existantes. Autre possibilité, qui distingue un refus d'une question sautée : ajouter vous-même un choix <em>« Je ne souhaite pas répondre »</em>.
          </div>

          <div className={styles.infoBox}>
            <strong>Validation des champs obligatoires.</strong> Lors de la création ou modification d'une question, les champs obligatoires (code, texte, au moins un choix avec libellé) sont vérifiés <em>avant</em> la sauvegarde. Si un champ manque, la fenêtre reste ouverte, les champs concernés sont encadrés en rouge avec un message d'aide, et toute saisie déjà entrée est conservée.
          </div>

          {/* 3.1 Choix */}
          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>4.1 Choix</h3>
            <div className={styles.blockGrid} style={{gridTemplateColumns:'repeat(auto-fill, minmax(200px, 1fr))'}}>

              {/* Radio */}
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'var(--gray-100)',color:'var(--gray-600)'}}>RADIO</span>
                <p className={styles.blockCardTitle}>Radio (choix unique)</p>
                <p className={styles.blockCardDesc}>Une seule réponse parmi plusieurs options. Idéal : genre, condition.</p>
                <div style={{marginTop:8, padding:'8px 10px', background:'var(--gray-50)', borderRadius:6, border:'1px solid var(--border)', fontSize:11, color:'var(--text-secondary)'}}>
                  <div style={{display:'flex', gap:8, alignItems:'center'}}>
                    <span style={{width:10,height:10,borderRadius:'50%',border:'1.5px solid var(--gray-300)',display:'inline-block',flexShrink:0}}></span>
                    <span style={{fontSize:10}}>Option A</span>
                    <span style={{width:10,height:10,borderRadius:'50%',border:'1.5px solid var(--brand)',background:'var(--brand)',display:'inline-block',flexShrink:0}}></span>
                    <span style={{fontSize:10}}>Option B</span>
                    <span style={{width:10,height:10,borderRadius:'50%',border:'1.5px solid var(--gray-300)',display:'inline-block',flexShrink:0}}></span>
                    <span style={{fontSize:10}}>Option C</span>
                  </div>
                </div>
              </div>

              {/* Case à cocher */}
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'var(--gray-100)',color:'var(--gray-600)'}}>CHECKBOX</span>
                <p className={styles.blockCardTitle}>Case à cocher</p>
                <p className={styles.blockCardDesc}>Plusieurs réponses possibles. Idéal : connaissances préalables, symptômes. Option : <strong>minimum et maximum de réponses</strong> (au maximum, les autres cases sont grisées ; sous le minimum, la personne ne peut pas continuer). Aussi pour les cases à cocher avec médias et avec commentaire.</p>
                <div style={{marginTop:8, padding:'8px 10px', background:'var(--gray-50)', borderRadius:6, border:'1px solid var(--border)', fontSize:11, color:'var(--text-secondary)'}}>
                  <div style={{display:'flex', flexDirection:'column', gap:4}}>
                    {[['Option A',false],['Option B',true],['Option C',false]].map(([label,checked],i)=>(
                      <div key={i} style={{display:'flex',alignItems:'center',gap:5}}>
                        <span style={{width:10,height:10,borderRadius:2,border:`1.5px solid ${checked?'var(--brand)':'var(--gray-300)'}`,background:checked?'var(--brand)':'transparent',display:'inline-flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
                          {checked && <svg width="7" height="7" viewBox="0 0 10 10" fill="white"><path d="M1 5l3 3 5-5" strokeWidth="1.5" stroke="white" fill="none"/></svg>}
                        </span>
                        <span style={{fontSize:10}}>{label}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Likert */}
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'var(--gray-100)',color:'var(--gray-600)'}}>LIKERT</span>
                <p className={styles.blockCardTitle}>Likert</p>
                <p className={styles.blockCardDesc}>N points avec labels extrêmes. Idéal : accord, intensité émotionnelle.</p>
                <div style={{marginTop:8, padding:'8px 10px', background:'var(--gray-50)', borderRadius:6, border:'1px solid var(--border)', fontSize:11, color:'var(--text-secondary)'}}>
                  <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', gap:2, marginBottom:3}}>
                    {[1,2,3,4,5].map(n=>(
                      <span key={n} style={{width:14,height:14,borderRadius:'50%',border:`1.5px solid var(--brand)`,background:n===3?'var(--brand)':'transparent',display:'inline-block',flexShrink:0}}></span>
                    ))}
                  </div>
                  <div style={{display:'flex', justifyContent:'space-between'}}>
                    <span style={{fontSize:9}}>Pas du tout d'accord</span>
                    <span style={{fontSize:9}}>Tout à fait d'accord</span>
                  </div>
                </div>
              </div>

              {/* Consentement */}
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'var(--gray-100)',color:'var(--gray-600)'}}>CONSENTEMENT</span>
                <p className={styles.blockCardTitle}>Consentement</p>
                <p className={styles.blockCardDesc}>Boutons Accepter / Refuser distincts. Idéal : formulaire RGPD. Un lien sous les boutons permet au participant d'imprimer la notice d'information et le formulaire de consentement, ou de les enregistrer en PDF (option activée par défaut).</p>
                <div style={{marginTop:8, padding:'8px 10px', background:'var(--gray-50)', borderRadius:6, border:'1px solid var(--border)', fontSize:11, color:'var(--text-secondary)'}}>
                  <div style={{display:'flex', gap:6}}>
                    <div style={{padding:'4px 10px', background:'#16a34a', color:'white', borderRadius:5, fontSize:10, fontWeight:600}}>J'accepte</div>
                    <div style={{padding:'4px 10px', background:'#dc2626', color:'white', borderRadius:5, fontSize:10, fontWeight:600}}>Je refuse</div>
                  </div>
                </div>
              </div>

              {/* Select */}
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'var(--gray-100)',color:'var(--gray-600)'}}>SELECT</span>
                <p className={styles.blockCardTitle}>Liste déroulante</p>
                <p className={styles.blockCardDesc}>Menu déroulant au lieu de boutons radio. Idéal : quand beaucoup d'options (pays, langues).</p>
                <div style={{marginTop:8, padding:'8px 10px', background:'var(--gray-50)', borderRadius:6, border:'1px solid var(--border)', fontSize:11, color:'var(--text-secondary)'}}>
                  <div style={{border:'1px solid var(--border)', borderRadius:4, padding:'4px 8px', background:'white', display:'flex', alignItems:'center', justifyContent:'space-between', fontSize:10}}>
                    <span style={{color:'var(--text-secondary)'}}>Sélectionnez...</span>
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="var(--text-secondary)"><path d="M7 10l5 5 5-5z"/></svg>
                  </div>
                </div>
              </div>

              {/* Button Group */}
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'var(--gray-100)',color:'var(--gray-600)'}}>BUTTON_GROUP</span>
                <p className={styles.blockCardTitle}>Boutons côte à côte</p>
                <p className={styles.blockCardDesc}>Choix unique sous forme de boutons stylés côte à côte. Idéal : réponses rapides.</p>
                <div style={{marginTop:8, padding:'8px 10px', background:'var(--gray-50)', borderRadius:6, border:'1px solid var(--border)', fontSize:11, color:'var(--text-secondary)'}}>
                  <div style={{display:'flex', gap:4}}>
                    {['Oui','Non','NSP'].map((l,i)=>(
                      <div key={i} style={{padding:'4px 10px', background:i===0?'var(--brand)':'white', color:i===0?'white':'var(--text-primary)', borderRadius:5, fontSize:10, fontWeight:600, border:'1px solid var(--border)'}}>{l}</div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Media Radio */}
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'var(--gray-100)',color:'var(--gray-600)'}}>MEDIA_RADIO</span>
                <p className={styles.blockCardTitle}>Choix unique avec médias</p>
                <p className={styles.blockCardDesc}>Chaque option peut avoir une image, un audio ou une vidéo. Idéal : choix visuels. Réglages : <strong>taille des images</strong> (petite 120 px, moyenne 200 px par défaut, grande 360 px de haut, ou taille réelle) et <strong>zoom</strong> optionnel (désactivé par défaut) : une loupe dans le coin de l{"'"}image l{"'"}agrandit, cliquer sur l{"'"}image sélectionne toujours le choix.</p>
                <div style={{marginTop:8, padding:'8px 10px', background:'var(--gray-50)', borderRadius:6, border:'1px solid var(--border)', fontSize:11, color:'var(--text-secondary)'}}>
                  <div style={{display:'flex', gap:6}}>
                    {[true,false].map((sel,i)=>(
                      <div key={i} style={{flex:1, border:`1.5px solid ${sel?'var(--brand)':'var(--border)'}`, borderRadius:5, padding:4, textAlign:'center'}}>
                        <div style={{height:18, background:'var(--gray-100)', borderRadius:3, marginBottom:3, display:'flex', alignItems:'center', justifyContent:'center'}}>
                          <svg width="10" height="10" viewBox="0 0 24 24" fill="var(--text-secondary)"><path d="M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z"/></svg>
                        </div>
                        <span style={{fontSize:8}}>{sel?'● ':''} Option {i+1}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Media Checkbox */}
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'var(--gray-100)',color:'var(--gray-600)'}}>MEDIA_CHECKBOX</span>
                <p className={styles.blockCardTitle}>Choix multiple avec médias</p>
                <p className={styles.blockCardDesc}>Sélection multiple avec médias (image, audio, vidéo). Idéal : classement visuel. Mêmes réglages de taille des images et de zoom que le choix unique avec médias.</p>
                <div style={{marginTop:8, padding:'8px 10px', background:'var(--gray-50)', borderRadius:6, border:'1px solid var(--border)', fontSize:11, color:'var(--text-secondary)'}}>
                  <div style={{display:'flex', gap:6}}>
                    {[true,true,false].map((sel,i)=>(
                      <div key={i} style={{flex:1, border:`1.5px solid ${sel?'var(--brand)':'var(--border)'}`, borderRadius:5, padding:4, textAlign:'center'}}>
                        <div style={{height:16, background:'var(--gray-100)', borderRadius:3, marginBottom:2}}></div>
                        <span style={{fontSize:8}}>{sel?'☑ ':'☐ '}{String.fromCharCode(65+i)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Radio Comment */}
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'var(--gray-100)',color:'var(--gray-600)'}}>RADIO_COMMENT</span>
                <p className={styles.blockCardTitle}>Choix unique + commentaire</p>
                <p className={styles.blockCardDesc}>Radio classique avec zone de texte libre. Idéal : avis avec justification.</p>
                <div style={{marginTop:8, padding:'8px 10px', background:'var(--gray-50)', borderRadius:6, border:'1px solid var(--border)', fontSize:11, color:'var(--text-secondary)'}}>
                  <div style={{display:'flex', alignItems:'center', gap:5, marginBottom:4}}>
                    <span style={{width:9,height:9,borderRadius:'50%',border:'1.5px solid var(--brand)',background:'var(--brand)',display:'inline-block'}}></span>
                    <span style={{fontSize:9}}>Option A</span>
                  </div>
                  <div style={{border:'1px solid var(--border)', borderRadius:3, padding:'3px 5px', background:'white', fontSize:9, color:'var(--text-secondary)'}}>Commentaire...</div>
                </div>
              </div>

              {/* Checkbox Comment */}
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'var(--gray-100)',color:'var(--gray-600)'}}>CHECKBOX_COMMENT</span>
                <p className={styles.blockCardTitle}>Choix multiple + commentaire</p>
                <p className={styles.blockCardDesc}>Cases à cocher avec zone de texte libre. Idéal : sélection + précisions.</p>
                <div style={{marginTop:8, padding:'8px 10px', background:'var(--gray-50)', borderRadius:6, border:'1px solid var(--border)', fontSize:11, color:'var(--text-secondary)'}}>
                  <div style={{display:'flex', alignItems:'center', gap:5, marginBottom:4}}>
                    <span style={{width:9,height:9,borderRadius:2,border:'1.5px solid var(--brand)',background:'var(--brand)',display:'inline-block'}}></span>
                    <span style={{fontSize:9}}>Option B</span>
                  </div>
                  <div style={{border:'1px solid var(--border)', borderRadius:3, padding:'3px 5px', background:'white', fontSize:9, color:'var(--text-secondary)'}}>Commentaire...</div>
                </div>
              </div>

              {/* Drill Down */}
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'var(--gray-100)',color:'var(--gray-600)'}}>DRILL_DOWN</span>
                <p className={styles.blockCardTitle}>Choix en cascade</p>
                <p className={styles.blockCardDesc}>Choix hiérarchique (niveau 1 puis niveau 2). Idéal : Pays puis Ville.</p>
                <div style={{marginTop:8, padding:'8px 10px', background:'var(--gray-50)', borderRadius:6, border:'1px solid var(--border)', fontSize:11, color:'var(--text-secondary)'}}>
                  <div style={{display:'flex', flexDirection:'column', gap:3}}>
                    <div style={{border:'1px solid var(--border)', borderRadius:4, padding:'3px 7px', background:'white', fontSize:9, display:'flex', justifyContent:'space-between', alignItems:'center'}}>
                      <span>France</span>
                      <svg width="8" height="8" viewBox="0 0 24 24" fill="var(--text-secondary)"><path d="M7 10l5 5 5-5z"/></svg>
                    </div>
                    <div style={{border:'1px solid var(--brand)', borderRadius:4, padding:'3px 7px', background:'white', fontSize:9, display:'flex', justifyContent:'space-between', alignItems:'center'}}>
                      <span>Paris</span>
                      <svg width="8" height="8" viewBox="0 0 24 24" fill="var(--text-secondary)"><path d="M7 10l5 5 5-5z"/></svg>
                    </div>
                  </div>
                </div>
              </div>

            </div>
          </div>

          {/* 3.2 Texte */}
          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>4.2 Texte</h3>
            <div className={styles.blockGrid} style={{gridTemplateColumns:'repeat(auto-fill, minmax(200px, 1fr))'}}>

              {/* Texte libre */}
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'var(--gray-100)',color:'var(--gray-600)'}}>TEXTE</span>
                <p className={styles.blockCardTitle}>Texte libre</p>
                <p className={styles.blockCardDesc}>Zone de saisie ouverte. Idéal : justification, réponse qualitative.</p>
                <div style={{marginTop:8, padding:'8px 10px', background:'var(--gray-50)', borderRadius:6, border:'1px solid var(--border)', fontSize:11, color:'var(--text-secondary)'}}>
                  <div style={{border:'1px solid var(--border)', borderRadius:4, padding:'5px 7px', background:'white', color:'var(--text-secondary)', minHeight:32, fontSize:10}}>Votre réponse...</div>
                </div>
              </div>

              {/* Fill Blank */}
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'var(--gray-100)',color:'var(--gray-600)'}}>FILL_BLANK</span>
                <p className={styles.blockCardTitle}>Texte à trous</p>
                <p className={styles.blockCardDesc}>Le participant remplit des champs dans un passage. Idéal : tests de compréhension.</p>
                <div style={{marginTop:8, padding:'8px 10px', background:'var(--gray-50)', borderRadius:6, border:'1px solid var(--border)', fontSize:11, color:'var(--text-secondary)'}}>
                  <span style={{fontSize:10}}>Le chat est un </span>
                  <span style={{borderBottom:'1.5px solid var(--brand)', padding:'0 8px', fontSize:10, color:'var(--brand)'}}>______</span>
                  <span style={{fontSize:10}}> domestique.</span>
                </div>
              </div>

              {/* Input Demand */}
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'var(--gray-100)',color:'var(--gray-600)'}}>INPUT_DEMAND</span>
                <p className={styles.blockCardTitle}>Saisie demandée</p>
                <p className={styles.blockCardDesc}>Champ de texte court avec validation. Idéal : code participant, identifiant.</p>
                <div style={{marginTop:8, padding:'8px 10px', background:'var(--gray-50)', borderRadius:6, border:'1px solid var(--border)', fontSize:11, color:'var(--text-secondary)'}}>
                  <div style={{border:'1px solid var(--brand)', borderRadius:4, padding:'4px 8px', background:'white', fontSize:10, display:'flex', alignItems:'center', gap:5}}>
                    <span style={{color:'var(--text-secondary)'}}>Entrez votre code...</span>
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="var(--brand)"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>
                  </div>
                </div>
              </div>

              {/* Drop Word */}
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'var(--gray-100)',color:'var(--gray-600)'}}>DROP_WORD</span>
                <p className={styles.blockCardTitle}>Texte à trous (glisser les mots)</p>
                <p className={styles.blockCardDesc}>Glisser-déposer des mots depuis une banque vers les blancs. Idéal : vocabulaire, compréhension.</p>
                <div style={{marginTop:8, padding:'8px 10px', background:'var(--gray-50)', borderRadius:6, border:'1px solid var(--border)', fontSize:11, color:'var(--text-secondary)'}}>
                  <div style={{fontSize:10, marginBottom:4}}>
                    <span>Le </span>
                    <span style={{border:'1px dashed var(--brand)', borderRadius:3, padding:'1px 6px', background:'#BFDBFE', fontSize:9}}>soleil</span>
                    <span> brille.</span>
                  </div>
                  <div style={{display:'flex', gap:3}}>
                    {['lune','soleil','vent'].map((w,i)=>(
                      <span key={i} style={{padding:'2px 6px', background:'white', border:'1px solid var(--border)', borderRadius:3, fontSize:8, cursor:'grab'}}>{w}</span>
                    ))}
                  </div>
                </div>
              </div>

              {/* Display */}
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'var(--gray-100)',color:'var(--gray-600)'}}>DISPLAY</span>
                <p className={styles.blockCardTitle}>Texte à afficher</p>
                <p className={styles.blockCardDesc}>Contenu riche sans collecte de données. Idéal : consignes, stimuli textuels.</p>
                <div style={{marginTop:8, padding:'8px 10px', background:'var(--gray-50)', borderRadius:6, border:'1px solid var(--border)', fontSize:11, color:'var(--text-secondary)'}}>
                  <div style={{padding:'4px 6px', background:'white', border:'1px solid var(--border)', borderRadius:4}}>
                    <div style={{fontSize:10, fontWeight:600}}>Consigne</div>
                    <div style={{fontSize:9, color:'var(--text-secondary)'}}>Lisez attentivement le texte suivant...</div>
                  </div>
                </div>
              </div>

            </div>
          </div>

          {/* 3.3 Numérique */}
          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>4.3 Numérique</h3>
            <div className={styles.blockGrid} style={{gridTemplateColumns:'repeat(auto-fill, minmax(200px, 1fr))'}}>

              {/* Numérique */}
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'var(--gray-100)',color:'var(--gray-600)'}}>NUMÉRIQUE</span>
                <p className={styles.blockCardTitle}>Numérique</p>
                <p className={styles.blockCardDesc}>Entier ou décimal avec min/max. Idéal : âge, fréquence, score.</p>
                <div style={{marginTop:8, padding:'8px 10px', background:'var(--gray-50)', borderRadius:6, border:'1px solid var(--border)', fontSize:11, color:'var(--text-secondary)'}}>
                  <div style={{display:'flex', alignItems:'center', gap:6}}>
                    <div style={{border:'1px solid var(--border)', borderRadius:4, padding:'4px 8px', background:'white', color:'var(--text-primary)', fontSize:11, minWidth:32, textAlign:'center'}}>25</div>
                    <span style={{fontSize:9}}>Min: 0 — Max: 100</span>
                  </div>
                </div>
              </div>

              {/* Equation */}
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'var(--gray-100)',color:'var(--gray-600)'}}>EQUATION</span>
                <p className={styles.blockCardTitle}>Calcul / Équation</p>
                <p className={styles.blockCardDesc}>Le participant entre le résultat d'un calcul. Idéal : tests numériques, arithmétique.</p>
                <div style={{marginTop:8, padding:'8px 10px', background:'var(--gray-50)', borderRadius:6, border:'1px solid var(--border)', fontSize:11, color:'var(--text-secondary)'}}>
                  <div style={{display:'flex', alignItems:'center', gap:6}}>
                    <span style={{fontSize:11, fontWeight:600}}>12 + 7 =</span>
                    <div style={{border:'1px solid var(--border)', borderRadius:4, padding:'3px 8px', background:'white', fontSize:11, minWidth:32, textAlign:'center'}}>?</div>
                  </div>
                </div>
              </div>

              {/* Computed */}
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'var(--gray-100)',color:'var(--gray-600)'}}>COMPUTED</span>
                <p className={styles.blockCardTitle}>Calcul automatique</p>
                <p className={styles.blockCardDesc}>Variables d'entrée + formule = résultat calculé en temps réel. Idéal : scores composites.</p>
                <div style={{marginTop:8, padding:'8px 10px', background:'var(--gray-50)', borderRadius:6, border:'1px solid var(--border)', fontSize:11, color:'var(--text-secondary)'}}>
                  <div style={{display:'flex', alignItems:'center', gap:5}}>
                    <span style={{fontSize:9, fontFamily:'monospace'}}>Q1 + Q2</span>
                    <span style={{fontSize:9}}>=</span>
                    <span style={{fontSize:11, fontWeight:700, color:'var(--brand)'}}>42</span>
                  </div>
                </div>
              </div>

              {/* Date */}
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'var(--gray-100)',color:'var(--gray-600)'}}>DATE</span>
                <p className={styles.blockCardTitle}>Date</p>
                <p className={styles.blockCardDesc}>Calendrier natif. Idéal : date de naissance, dernier contact.</p>
                <div style={{marginTop:8, padding:'8px 10px', background:'var(--gray-50)', borderRadius:6, border:'1px solid var(--border)', fontSize:11, color:'var(--text-secondary)'}}>
                  <div style={{border:'1px solid var(--border)', borderRadius:4, padding:'4px 8px', background:'white', color:'var(--text-secondary)', fontSize:10, display:'flex', alignItems:'center', gap:5}}>
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor"><path d="M19 4h-1V2h-2v2H8V2H6v2H5c-1.11 0-1.99.9-1.99 2L3 20c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 16H5V9h14v11zM7 11h5v5H7z"/></svg>
                    <span>JJ/MM/AAAA</span>
                  </div>
                </div>
              </div>

            </div>
          </div>

          {/* 3.4 Échelles & Matrices */}
          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>4.4 Échelles &amp; Matrices</h3>
            <div className={styles.blockGrid} style={{gridTemplateColumns:'repeat(auto-fill, minmax(200px, 1fr))'}}>

              {/* Slider */}
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'var(--gray-100)',color:'var(--gray-600)'}}>SLIDER</span>
                <p className={styles.blockCardTitle}>Curseur</p>
                <p className={styles.blockCardDesc}>Échelle continue avec curseur. Idéal : certitude subjective.</p>
                <div style={{marginTop:8, padding:'8px 10px', background:'var(--gray-50)', borderRadius:6, border:'1px solid var(--border)', fontSize:11, color:'var(--text-secondary)'}}>
                  <div style={{position:'relative', height:4, background:'var(--border)', borderRadius:2, margin:'6px 0'}}>
                    <div style={{position:'absolute', left:0, width:'60%', height:'100%', background:'var(--brand)', borderRadius:2}}></div>
                    <div style={{position:'absolute', left:'60%', top:'50%', transform:'translate(-50%,-50%)', width:12, height:12, borderRadius:'50%', background:'var(--brand)', border:'2px solid white', boxShadow:'0 1px 2px rgba(0,0,0,.2)'}}></div>
                  </div>
                  <div style={{display:'flex', justifyContent:'space-between'}}>
                    <span style={{fontSize:9}}>0</span>
                    <span style={{fontSize:9}}>100</span>
                  </div>
                </div>
              </div>

              {/* Matrice */}
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'var(--gray-100)',color:'var(--gray-600)'}}>MATRICE</span>
                <p className={styles.blockCardTitle}>Matrice</p>
                <p className={styles.blockCardDesc}>Plusieurs items sur la même échelle. Idéal : BFI, STAI, PHQ-9.</p>
                <div style={{marginTop:8, padding:'8px 10px', background:'var(--gray-50)', borderRadius:6, border:'1px solid var(--border)', fontSize:11, color:'var(--text-secondary)', overflowX:'auto'}}>
                  <table style={{width:'100%', borderCollapse:'collapse', fontSize:9}}>
                    <thead>
                      <tr>
                        <th style={{textAlign:'left', color:'var(--text-secondary)', fontWeight:400, paddingBottom:3}}></th>
                        {['1','2','3','4','5'].map(n=><th key={n} style={{color:'var(--text-secondary)', fontWeight:400, textAlign:'center', width:16, paddingBottom:3}}>{n}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {['Item 1','Item 2'].map((item,i)=>(
                        <tr key={i}>
                          <td style={{color:'var(--text-secondary)', paddingRight:4, paddingBottom:3}}>{item}</td>
                          {[1,2,3,4,5].map(n=>(
                            <td key={n} style={{textAlign:'center', paddingBottom:3}}>
                              <span style={{width:9,height:9,borderRadius:'50%',border:'1.5px solid var(--brand)',background:(i===0&&n===4)||(i===1&&n===2)?'var(--brand)':'transparent',display:'inline-block'}}></span>
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Différentiel sémantique */}
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'var(--gray-100)',color:'var(--gray-600)'}}>SÉMANTIQUE</span>
                <p className={styles.blockCardTitle}>Différentiel sémantique</p>
                <p className={styles.blockCardDesc}>Bipôles adjectivaux sur une échelle. Idéal : perception d'un objet.</p>
                <div style={{marginTop:8, padding:'8px 10px', background:'var(--gray-50)', borderRadius:6, border:'1px solid var(--border)', fontSize:11, color:'var(--text-secondary)'}}>
                  <div style={{display:'flex', alignItems:'center', gap:4}}>
                    <span style={{fontSize:9, flexShrink:0}}>Mauvais</span>
                    <div style={{display:'flex', gap:3, alignItems:'center'}}>
                      {[1,2,3,4,5,6,7].map(n=>(
                        <span key={n} style={{width:8,height:8,borderRadius:'50%',border:'1.5px solid var(--brand)',background:n===4?'var(--brand)':'transparent',display:'inline-block',flexShrink:0}}></span>
                      ))}
                    </div>
                    <span style={{fontSize:9, flexShrink:0}}>Bon</span>
                  </div>
                </div>
              </div>

              {/* Somme constante */}
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'var(--gray-100)',color:'var(--gray-600)'}}>SOMME</span>
                <p className={styles.blockCardTitle}>Somme constante</p>
                <p className={styles.blockCardDesc}>Répartition de N points entre items. Idéal : allocation de ressources.</p>
                <div style={{marginTop:8, padding:'8px 10px', background:'var(--gray-50)', borderRadius:6, border:'1px solid var(--border)', fontSize:11, color:'var(--text-secondary)'}}>
                  {[['Item A',60],['Item B',40]].map(([label,val],i)=>(
                    <div key={i} style={{display:'flex', alignItems:'center', gap:5, marginBottom:4}}>
                      <span style={{fontSize:9, width:36, flexShrink:0}}>{label}</span>
                      <div style={{flex:1, height:5, background:'var(--border)', borderRadius:2}}>
                        <div style={{width:`${val}%`, height:'100%', background:'var(--brand)', borderRadius:2}}></div>
                      </div>
                      <span style={{fontSize:9, width:16, textAlign:'right', flexShrink:0}}>{val}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Side by Side */}
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'var(--gray-100)',color:'var(--gray-600)'}}>SIDE_BY_SIDE</span>
                <p className={styles.blockCardTitle}>Deux échelles côte à côte</p>
                <p className={styles.blockCardDesc}>Même items évalués sur deux conditions (avant/après, gauche/droite). Idéal : comparaisons.</p>
                <div style={{marginTop:8, padding:'8px 10px', background:'var(--gray-50)', borderRadius:6, border:'1px solid var(--border)', fontSize:11, color:'var(--text-secondary)'}}>
                  <div style={{display:'flex', gap:6}}>
                    <div style={{flex:1, textAlign:'center'}}>
                      <div style={{fontSize:8, fontWeight:600, marginBottom:3}}>Avant</div>
                      {[1,2,3,4,5].map(n=>(
                        <span key={n} style={{width:7,height:7,borderRadius:'50%',border:'1px solid var(--brand)',background:n===2?'var(--brand)':'transparent',display:'inline-block',margin:'0 1px'}}></span>
                      ))}
                    </div>
                    <div style={{width:1, background:'var(--border)'}}></div>
                    <div style={{flex:1, textAlign:'center'}}>
                      <div style={{fontSize:8, fontWeight:600, marginBottom:3}}>Après</div>
                      {[1,2,3,4,5].map(n=>(
                        <span key={n} style={{width:7,height:7,borderRadius:'50%',border:'1px solid var(--brand)',background:n===4?'var(--brand)':'transparent',display:'inline-block',margin:'0 1px'}}></span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

            </div>
          </div>

          {/* 3.5 Spécial */}
          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>4.5 Spécial</h3>
            <div className={styles.blockGrid} style={{gridTemplateColumns:'repeat(auto-fill, minmax(200px, 1fr))'}}>

              {/* Classement */}
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'var(--gray-100)',color:'var(--gray-600)'}}>CLASSEMENT</span>
                <p className={styles.blockCardTitle}>Classement</p>
                <p className={styles.blockCardDesc}>Ordonnancement par glisser-déposer. Idéal : préférences, priorités.</p>
                <div style={{marginTop:8, padding:'8px 10px', background:'var(--gray-50)', borderRadius:6, border:'1px solid var(--border)', fontSize:11, color:'var(--text-secondary)'}}>
                  {['Premier choix','Deuxième choix','Troisième choix'].map((item,i)=>(
                    <div key={i} style={{display:'flex', alignItems:'center', gap:5, padding:'3px 5px', background:'white', border:'1px solid var(--border)', borderRadius:4, marginBottom:3}}>
                      <span style={{fontSize:10, color:'var(--text-secondary)', letterSpacing:1}}>&#8801;</span>
                      <span style={{fontSize:9}}>{item}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Timing */}
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'var(--gray-100)',color:'var(--gray-600)'}}>TIMING</span>
                <p className={styles.blockCardTitle}>Temps passé sur la page</p>
                <p className={styles.blockCardDesc}>Mesure automatique de la durée de réponse. Invisible pour le participant.</p>
                <div style={{marginTop:8, padding:'8px 10px', background:'var(--gray-50)', borderRadius:6, border:'1px solid var(--border)', fontSize:11, color:'var(--text-secondary)'}}>
                  <div style={{display:'flex', alignItems:'center', gap:6}}>
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="var(--brand)"><path d="M15 1H9v2h6V1zm-4 13h2V8h-2v6zm8.03-6.61l1.42-1.42c-.43-.51-.9-.99-1.41-1.41l-1.42 1.42C16.07 4.74 14.12 4 12 4c-4.97 0-9 4.03-9 9s4.02 9 9 9 9-4.03 9-9c0-2.12-.74-4.07-1.97-5.61zM12 20c-3.87 0-7-3.13-7-7s3.13-7 7-7 7 3.13 7 7-3.13 7-7 7z"/></svg>
                    <span style={{fontSize:9}}>Durée mesurée automatiquement</span>
                  </div>
                </div>
              </div>

              {/* Image */}
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'var(--gray-100)',color:'var(--gray-600)'}}>IMAGE</span>
                <p className={styles.blockCardTitle}>Image</p>
                <p className={styles.blockCardDesc}>Affiche une image comme stimulus ou support de question. Réglages : <strong>taille</strong> (petite 320 px, moyenne 560 px, grande 800 px de large, pleine largeur, taille réelle ou largeur personnalisée) et <strong>zoom</strong> (clic sur l{"'"}image pour la voir à sa taille réelle). Le zoom est désactivé par défaut sur les nouvelles questions ; les questions créées avant cette option le gardent.</p>
                <div style={{marginTop:8, padding:'8px 10px', background:'var(--gray-50)', borderRadius:6, border:'1px solid var(--border)', fontSize:11, color:'var(--text-secondary)'}}>
                  <div style={{display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', gap:4, padding:'8px 0', border:'1px dashed var(--border)', borderRadius:4, background:'white'}}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="var(--text-secondary)"><path d="M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z"/></svg>
                    <span style={{fontSize:9}}>Sélectionner une image</span>
                  </div>
                </div>
              </div>

              {/* Audio */}
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'var(--gray-100)',color:'var(--gray-600)'}}>AUDIO</span>
                <p className={styles.blockCardTitle}>Audio</p>
                <p className={styles.blockCardDesc}>Lecture d'un fichier audio. Idéal : stimuli sonores, amorçage auditif.</p>
                <div style={{marginTop:8, padding:'8px 10px', background:'var(--gray-50)', borderRadius:6, border:'1px solid var(--border)', fontSize:11, color:'var(--text-secondary)'}}>
                  <div style={{display:'flex', alignItems:'center', gap:6, padding:'4px 6px', background:'white', border:'1px solid var(--border)', borderRadius:4}}>
                    <span style={{width:16,height:16,borderRadius:'50%',background:'var(--brand)',display:'inline-flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
                      <svg width="8" height="8" viewBox="0 0 10 10" fill="white"><polygon points="2,1 9,5 2,9"/></svg>
                    </span>
                    <span style={{fontSize:9}}>audio.mp3</span>
                  </div>
                </div>
              </div>

              {/* Vidéo */}
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'var(--gray-100)',color:'var(--gray-600)'}}>VIDÉO</span>
                <p className={styles.blockCardTitle}>Vidéo</p>
                <p className={styles.blockCardDesc}>Lecture d'une vidéo (fichier ou YouTube). Idéal : stimuli vidéo, scénarios comportementaux. Réglages : largeur maximale, contrôles, lecture automatique, côte à côte avec le contenu voisin. Une vidéo YouTube en lecture automatique démarre sans le son.</p>
                <div style={{marginTop:8, padding:'8px 10px', background:'var(--gray-50)', borderRadius:6, border:'1px solid var(--border)', fontSize:11, color:'var(--text-secondary)'}}>
                  <div style={{position:'relative', height:36, background:'#1f2937', borderRadius:4, display:'flex', alignItems:'center', justifyContent:'center'}}>
                    <span style={{width:18,height:18,borderRadius:'50%',background:'rgba(255,255,255,0.2)',display:'inline-flex',alignItems:'center',justifyContent:'center'}}>
                      <svg width="9" height="9" viewBox="0 0 10 10" fill="white"><polygon points="2,1 9,5 2,9"/></svg>
                    </span>
                  </div>
                </div>
              </div>

              {/* Drag Drop */}
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'var(--gray-100)',color:'var(--gray-600)'}}>DRAG_DROP</span>
                <p className={styles.blockCardTitle}>Catégorisation (glisser-déposer)</p>
                <p className={styles.blockCardDesc}>Classer des éléments dans des catégories par drag and drop. Idéal : tri, catégorisation.</p>
                <div style={{marginTop:8, padding:'8px 10px', background:'var(--gray-50)', borderRadius:6, border:'1px solid var(--border)', fontSize:11, color:'var(--text-secondary)'}}>
                  <div style={{display:'flex', gap:6}}>
                    {['Cat. A','Cat. B'].map((cat,i)=>(
                      <div key={i} style={{flex:1, border:'1px dashed var(--border)', borderRadius:4, padding:4, textAlign:'center'}}>
                        <div style={{fontSize:8, fontWeight:600, marginBottom:3}}>{cat}</div>
                        {i===0 && <span style={{padding:'2px 5px', background:'#BFDBFE', borderRadius:3, fontSize:8}}>Item 1</span>}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Highlight */}
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'var(--gray-100)',color:'var(--gray-600)'}}>HIGHLIGHT</span>
                <p className={styles.blockCardTitle}>Surlignage</p>
                <p className={styles.blockCardDesc}>Sélectionner des mots/passages dans un texte. Idéal : analyse de texte, repérage.</p>
                <div style={{marginTop:8, padding:'8px 10px', background:'var(--gray-50)', borderRadius:6, border:'1px solid var(--border)', fontSize:11, color:'var(--text-secondary)'}}>
                  <span style={{fontSize:10}}>Voici un </span>
                  <span style={{fontSize:10, background:'#fef08a', padding:'1px 2px', borderRadius:2}}>passage important</span>
                  <span style={{fontSize:10}}> dans le texte.</span>
                </div>
              </div>

              {/* Hotspot */}
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'var(--gray-100)',color:'var(--gray-600)'}}>HOTSPOT</span>
                <p className={styles.blockCardTitle}>Clic sur une image</p>
                <p className={styles.blockCardDesc}>Cliquer sur une ou plusieurs zones d{'’'}une image (selon le réglage <em>Clics maximum</em>), coordonnées X/Y de chaque clic enregistrées en % de l{'’'}image. Idéal : détection visuelle, cartes de chaleur. En mode multi-clics, une croix sur chaque marqueur permet de le retirer.</p>
                <div style={{marginTop:8, padding:'8px 10px', background:'var(--gray-50)', borderRadius:6, border:'1px solid var(--border)', fontSize:11, color:'var(--text-secondary)'}}>
                  <div style={{position:'relative', height:32, background:'var(--gray-100)', borderRadius:4, display:'flex', alignItems:'center', justifyContent:'center'}}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="var(--text-secondary)"><path d="M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z"/></svg>
                    <div style={{position:'absolute', top:6, right:14, width:8, height:8, borderRadius:'50%', background:'#ef4444', border:'2px solid white', boxShadow:'0 0 0 1px #ef4444'}}></div>
                  </div>
                </div>
              </div>

              {/* File Upload */}
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'var(--gray-100)',color:'var(--gray-600)'}}>FILE_UPLOAD</span>
                <p className={styles.blockCardTitle}>Dépôt de fichier</p>
                <p className={styles.blockCardDesc}>Le participant uploade un fichier. Idéal : recueil de documents, dessins.</p>
                <div style={{marginTop:8, padding:'8px 10px', background:'var(--gray-50)', borderRadius:6, border:'1px solid var(--border)', fontSize:11, color:'var(--text-secondary)'}}>
                  <div style={{border:'1px dashed var(--border)', borderRadius:4, padding:'8px 0', textAlign:'center', background:'white'}}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="var(--text-secondary)"><path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z"/></svg>
                    <div style={{fontSize:8, marginTop:2}}>Déposer un fichier</div>
                  </div>
                </div>
              </div>

              {/* Code aléatoire */}
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'var(--gray-100)',color:'var(--gray-600)'}}>RANDOM_CODE</span>
                <p className={styles.blockCardTitle}>Code aléatoire</p>
                <p className={styles.blockCardDesc}>Génère un code par participant selon un format que vous choisissez ({'«'} <code>#</code> {'»'} = chiffre aléatoire, ex&nbsp;: <code>F##Y####</code> → <code>F42Y1387</code>). Affiché avec un bouton copier et enregistré dans les données. <strong>Unicité garantie</strong>&nbsp;: le code est tiré par le serveur, qui vérifie qu{'’'}aucun autre participant de l{'’'}étude ne l{'’'}a reçu (même en cas d{'’'}arrivées simultanées)&nbsp;; une page rechargée garde le même code. Chaque «&nbsp;#&nbsp;» multiplie par 10 le nombre de codes possibles&nbsp;: prévoyez-en au moins 6. Idéal&nbsp;: code de retrait sans lien avec l{'’'}identité (demandez au participant de le noter&nbsp;: MindCraft research n{'’'}envoie pas d{'’'}e-mail aux participants), redirection vers un formulaire séparé, ou tirage au sort vérifiable (le code doit respecter le format ET figurer dans la liste exportée).</p>
                <div style={{marginTop:8, padding:'8px 10px', background:'var(--gray-50)', borderRadius:6, border:'1px solid var(--border)', fontSize:11, color:'var(--text-secondary)', textAlign:'center'}}>
                  <span style={{fontFamily:'monospace', fontWeight:700, letterSpacing:2, color:'var(--text)'}}>F42Y1387</span>
                </div>
              </div>

              {/* Liste de mots */}
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'var(--gray-100)',color:'var(--gray-600)'}}>WORD_LIST</span>
                <p className={styles.blockCardTitle}>Liste de mots</p>
                <p className={styles.blockCardDesc}>Le participant saisit une liste de mots (tâche d{'’'}évocation / représentations sociales). Minimum et maximum réglables (max vide = illimité). Ces mots peuvent être <strong>repris</strong> dans un Classement ou une Matrice (option {'«'} Source des éléments / lignes {'»'})&nbsp;: le participant classe ou juge <strong>ses propres mots</strong> sans les réécrire. À l{'’'}export, une colonne par mot (<code>EVOC1</code>, <code>EVOC2</code>…).</p>
                <div style={{marginTop:8, padding:'8px 10px', background:'var(--gray-50)', borderRadius:6, border:'1px solid var(--border)', fontSize:11, color:'var(--text-secondary)'}}>
                  <div style={{border:'1px solid var(--border)', borderRadius:4, padding:'4px 8px', background:'white', marginBottom:3}}>mer</div>
                  <div style={{border:'1px solid var(--border)', borderRadius:4, padding:'4px 8px', background:'white', marginBottom:3}}>bateau</div>
                  <div style={{fontSize:9, color:'var(--text-secondary)'}}>+ ajouter un mot</div>
                </div>
              </div>

              {/* Meta Info */}
              <div className={styles.blockCard}>
                <span className={styles.blockCardBadge} style={{background:'var(--gray-100)',color:'var(--gray-600)'}}>META_INFO</span>
                <p className={styles.blockCardTitle}>Informations techniques</p>
                <p className={styles.blockCardDesc}>Collecte automatique (navigateur, OS, résolution). Invisible pour le participant.</p>
                <div style={{marginTop:8, padding:'8px 10px', background:'var(--gray-50)', borderRadius:6, border:'1px solid var(--border)', fontSize:11, color:'var(--text-secondary)'}}>
                  <div style={{display:'flex', alignItems:'center', gap:5}}>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="var(--text-secondary)"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z"/></svg>
                    <span style={{fontSize:9}}>Navigateur, OS, résolution...</span>
                  </div>
                </div>
              </div>

            </div>
          </div>

          <div className={styles.tipBox}>
            <strong>Bon {'\u00e0'} savoir :</strong> Pour les {'\u00e9'}chelles valid{'\u00e9'}es (BFI, STAI, PHQ-9, etc.), utilisez le type Matrice et cochez l'{'\u2019'}option {'\u00ab'}{'\u00a0'}Invers{'\u00e9'} (R){'\u00a0'}{'\u00bb'} sur les items {'\u00e0'} scorer en sens inverse. {'\u00c0'} l'export, deux colonnes seront produites pour chaque item invers{'\u00e9'} : une avec la valeur brute (sans suffixe) et une avec la valeur recod{'\u00e9'}e (suffixe <code>_R</code>). Le type TIMING est cumulable avec n'{'\u2019'}importe quel autre type de question.
          </div>
          <div className={styles.tipBox}>
            <strong>Valeur de d{'\u00e9'}part :</strong> Les {'\u00e9'}chelles de Likert, Matrice et Diff{'\u00e9'}rentiel s{'\u00e9'}mantique peuvent commencer {'\u00e0'} <strong>0</strong> ou {'\u00e0'} <strong>1</strong>. S{'\u00e9'}lectionnez la valeur de d{'\u00e9'}part souhait{'\u00e9'}e dans le formulaire de la question (option {'\u00ab'}{'\u00a0'}Valeur de d{'\u00e9'}part{'\u00a0'}{'\u00bb'}).
          </div>
          <div className={styles.tipBox}>
            <strong>Confort de passation pour les questionnaires longs :</strong> deux options compl{'\u00e9'}mentaires sont disponibles dans les param{'\u00e8'}tres de chaque question.
            <ul style={{ marginTop: 6, marginBottom: 0 }}>
              <li>
                <em>{'\u00ab\u00a0'}Garder la consigne visible pendant le d{'\u00e9'}filement{'\u00a0\u00bb'}</em> {'\u2014'} la consigne (le texte de la question) reste {'\u00e9'}pingl{'\u00e9'}e en haut de l'{'\u00e9'}cran ; le corps de la question (la matrice et ses items) continue de d{'\u00e9'}filer normalement en-dessous.
              </li>
              <li>
                <em>{'\u00ab\u00a0'}En-t{'\u00ea'}te de matrice toujours visible{'\u00a0\u00bb'}</em> (matrices uniquement) {'\u2014'} la ligne des chiffres et libell{'\u00e9'}s de colonnes (ex. 1 {'\u2013'} 2 {'\u2013'} 3 {'\u2013'} 4 {'\u2013'} 5, {'\u00ab\u00a0'}Pas du tout d'accord{'\u00a0\u00bb\u2026'}) reste affich{'\u00e9'}e en haut. {'\u00c9'}vite que les ancres de l'{'\u00e9'}chelle disparaissent au-del{'\u00e0'} du 10{'\u1d49'} item.
              </li>
            </ul>
            Vous pouvez activer les deux options ensemble : la consigne se positionne au-dessus, puis l'en-t{'\u00ea'}te de matrice juste en-dessous, et les items d{'\u00e9'}filent en-dessous.
          </div>
          <h3 className={styles.subsectionTitle}>4.6 Tâche de représentations sociales (reprise des réponses)</h3>
          <p className={styles.p}>
            Dans les tâches d{'’'}évocation / associations libres, le·la participant·e écrit d{'’'}abord des mots, puis les classe et les juge — <strong>sans jamais les réécrire</strong> (ce qui fausserait la tâche). MindCraft research réaffiche automatiquement ses propres mots. Trois étapes&nbsp;:
          </p>
          <ol className={styles.p} style={{ paddingLeft: 20 }}>
            <li>
              <strong>Phase 1 — les mots.</strong> Ajoutez une question de type <strong>{'«'} Liste de mots {'»'}</strong> (catégorie <em>Texte libre</em>). Réglez le <strong>minimum</strong> et le <strong>maximum</strong> de mots (max vide = illimité, {'«'} autant qu{'’'}il veut {'»'}). Donnez-lui un code (ex. <code>MotsAssocies</code>).
            </li>
            <li>
              <strong>Phase 2 — classer.</strong> Dans un bloc suivant, ajoutez une question <strong>{'«'} Classement {'»'}</strong>, puis activez <strong>{'«'} Reprendre une réponse précédente {'»'}</strong> et choisissez votre question Liste de mots. Le·la participant·e classe <strong>ses propres mots</strong> par glisser-déposer.
            </li>
            <li>
              <strong>Phase 3 — juger.</strong> Ajoutez une <strong>{'«'} Matrice {'»'}</strong> et activez la même option <strong>{'«'} Reprendre une réponse précédente {'»'}</strong> : chaque <strong>ligne</strong> devient un de ses mots. Placez vos échelles de jugement en colonnes.
            </li>
          </ol>
          <div className={styles.tipBox}>
            <strong>Réafficher les mots dans une consigne (piping).</strong> Écrivez <code>{'${code}'}</code> dans un intitulé pour y insérer une réponse précédente. Exemple : <code>{'Que signifie pour vous « ${MotsAssocies} » ?'}</code>.
          </div>
          <div className={styles.infoBox}>
            <strong>Format d{'’'}export (type EVOC).</strong> Une colonne par mot. Pour une Liste de mots de code <code>EVOC</code> : <code>EVOC1</code>, <code>EVOC2</code>, … = les mots saisis. Pour un Classement de code <code>CLASSEMENT</code> : <code>CLASSEMENT1</code>, <code>CLASSEMENT2</code>, … = le code du mot placé à ce rang (ex. <code>EVOC3</code>). Pour une Matrice de code <code>JUGEMENT</code> : <code>JUGEMENTEVOC1</code>, <code>JUGEMENTEVOC2</code>, … = la valeur donnée à chaque mot. Le nombre de colonnes suit le maximum de mots observé (vide au-delà).
          </div>

          <h3 className={styles.subsectionTitle}>4.7 Reprendre des choix ou une catégorie</h3>
          <p className={styles.p}>
            La même option <strong>{'«'} Reprendre les réponses d{'’'}une question précédente {'»'}</strong> d{'’'}un Classement ou d{'’'}une Matrice fonctionne aussi avec une liste de mots <strong>que vous avez définie</strong> :
          </p>
          <ul className={styles.list}>
            <li><strong>Cases à cocher</strong> : seuls les choix cochés par la personne sont repris.</li>
            <li><strong>Glisser-déposer</strong> : choisissez aussi une <strong>catégorie</strong> ; seuls les éléments que la personne y a rangés sont repris. Exemple : elle trie des mots en catégories A, B et C, puis classe uniquement ceux de la catégorie A.</li>
          </ul>
          <div className={styles.infoBox}>
            <strong>Export.</strong> Les éléments gardent leur code d{'’'}origine. Classement de code <code>CLASSEMENT</code> : <code>CLASSEMENT1</code>, <code>CLASSEMENT2</code>, … = le code de l{'’'}élément placé à ce rang. Matrice de code <code>JUGEMENT</code> : <code>JUGEMENT_code</code> pour chaque élément de la question source (vide s{'’'}il n{'’'}a pas été présenté). Si aucun élément n{'’'}est repris (rien coché, catégorie vide), la question est passée.
          </div>
        </section>

        {/* ── 5. TÂCHE COMPORTEMENTALE ── */}
        <section id="section-5" className={styles.section}>
          <h2 className={styles.sectionTitle}>
            <span className={styles.sectionIcon}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 14H9V8h2v8zm4 0h-2V8h2v8z"/></svg>
            </span>
            5. Tâche comportementale
          </h2>

          <EnBref>Une tâche présente des images, des sons ou des mots les uns après les autres et enregistre la touche pressée et le <strong>temps de réaction</strong>. Chaque présentation s'appelle un <em>essai</em>. Pour un simple questionnaire, vous n'en avez pas besoin. <a href="/docs/presentation/etapes-de-tache.html" target="_blank" rel="noopener" className={styles.link}>Voir chaque étape côté participant</a>.</EnBref>

          <p className={styles.p}>
            Le bloc Tâche permet de créer des paradigmes comportementaux (amorçage, catégorisation, temps de réaction). Il se configure via 4 onglets dans l'inspecteur de droite.
          </p>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>5.1 Onglet Structure — phases de la tâche</h3>
            <p className={styles.p}>
              Une tâche se compose de phases successives. Définissez-les dans l'onglet Structure. Chaque phase a un rôle distinct dans le déroulement du paradigme :
            </p>
            <ul className={styles.list}>
              <li><strong>Instruction</strong> — Texte de consignes affiché avant les essais. Peut contenir des images, du texte mis en forme et un bouton de démarrage.</li>
              <li><strong>Bloc d'entraînement</strong> — Essais de pratique permettant au participant de se familiariser avec la tâche. Le feedback est généralement activé. Les données sont identifiées comme « entraînement » dans l'export, pour que vous puissiez les écarter facilement. Indiquez le nombre d'essais et si les stimuli doivent être randomisés.</li>
              <li><strong>Bloc de test</strong> — Essais expérimentaux dont les données sont enregistrées et exportables. Le feedback peut être désactivé selon le protocole. Configurez le nombre d'essais et la randomisation.</li>
              <li><strong>Pause</strong> — Écran de pause inter-blocs avec durée configurable.</li>
            </ul>
          </div>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>5.2 Onglet Essai — séquence temporelle d'un essai</h3>
            <p className={styles.p}>
              Construisez la séquence temporelle d'un essai en ajoutant des étapes. Le diagramme ci-dessous illustre un essai typique d'amorçage :
            </p>

            {/* Diagramme séquence d'essai */}
            <div style={{overflowX:'auto', paddingBottom:4}}>
              <div style={{display:'flex', alignItems:'center', gap:0, minWidth:600, padding:'16px 0'}}>
                {[
                  {label:'IEI', sub:'500 ms', bg:'#F1F5F9', border:'#CBD5E1', color:'#64748B'},
                  {label:'Fixation', sub:'200–500 ms', bg:'#F1F5F9', border:'#CBD5E1', color:'#64748B'},
                  {label:'Stimulus', sub:'jusqu\'à réponse', bg:'#A7F3D0', border:'#6EE7B7', color:'#059669'},
                  {label:'Masque', sub:'250 ms', bg:'#F1F5F9', border:'#CBD5E1', color:'#64748B'},
                  {label:'Feedback', sub:'600 ms', bg:'#FDE68A', border:'#FCD34D', color:'#D97706'},
                ].map((step, i, arr) => (
                  <div key={i} style={{display:'flex', alignItems:'center', flex: step.label==='Stimulus'?1.5:1}}>
                    <div style={{
                      flex:1,
                      background:step.bg,
                      border:`1.5px solid ${step.border}`,
                      borderRadius:8,
                      padding:'10px 8px',
                      textAlign:'center',
                      minWidth:80,
                    }}>
                      <div style={{fontSize:12, fontWeight:700, color:step.color}}>{step.label}</div>
                      <div style={{fontSize:10, color:'#9ca3af', marginTop:2}}>{step.sub}</div>
                    </div>
                    {i < arr.length-1 && (
                      <div style={{display:'flex', alignItems:'center', flexShrink:0, width:28}}>
                        <div style={{flex:1, height:1.5, background:'#cbd5e1'}}></div>
                        <svg width="10" height="10" viewBox="0 0 10 10" fill="#94a3b8"><path d="M0 4h8v2H0zm5-4l5 5-5 5V0z"/></svg>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Tableau des étapes */}
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Étape</th>
                  <th>Durée typique</th>
                  <th>Options clés</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><strong>Intervalle inter-essai (IEI)</strong></td>
                  <td>400–1000 ms</td>
                  <td>Durée fixe, ou variable (plage min/max tirée aléatoirement, continue ou par paliers)</td>
                </tr>
                <tr>
                  <td><strong>Point de fixation</strong></td>
                  <td>200–600 ms</td>
                  <td>Croix ou point central ; durée variable configurable</td>
                </tr>
                <tr>
                  <td><strong>Stimulus</strong></td>
                  <td>Variable (réponse) ou fixe</td>
                  <td>Image / son / vidéo / texte ; réponse clavier ou souris ; durée max</td>
                </tr>
                <tr>
                  <td><strong>Masque</strong></td>
                  <td>50–300 ms</td>
                  <td>Image de masque ; durée fixe</td>
                </tr>
                <tr>
                  <td><strong>Feedback</strong></td>
                  <td>400–800 ms</td>
                  <td>Texte correct/incorrect ; couleur configurable</td>
                </tr>
                <tr>
                  <td><strong>Question post-essai</strong></td>
                  <td>Variable</td>
                  <td>Jugement de confiance, awareness check</td>
                </tr>
              </tbody>
            </table>

            <div className={styles.infoBox}>
              <strong>Réponse attendue et feedback par catégorie :</strong> par défaut, une réponse est comptée correcte quand le libellé de la touche pressée est identique à la catégorie du stimulus, et le feedback affiche les textes génériques de l'étape Feedback. Dans les réglages du bloc Tâche, la table <em>« Réponse attendue et feedback »</em> permet de préciser, pour chaque catégorie, la touche attendue et les textes de feedback (correct / incorrect), avec des exceptions par stimulus si besoin. Tout champ laissé vide conserve le comportement par défaut. L'export des essais ajoute deux colonnes, <code>expected</code> (réponse attendue) et <code>feedbackShown</code> (feedback réellement affiché), pour vérifier après coup la correspondance stimulus → réponse → feedback.
            </div>

            <div className={styles.infoBox}>
              <strong>Durées aléatoires :</strong> Pour les étapes de type fixation ou IEI, activez <em>« Durée variable »</em> pour définir une plage min/max. À chaque essai, une durée est tirée dans cette plage.
              <ul style={{margin:'8px 0 0', paddingLeft:18}}>
                <li><strong>Tirage continu</strong> — laissez le champ <em>Pas</em> vide : la durée peut prendre n'importe quelle valeur entière entre min et max (par ex. 300–800 ms → 456 ms, 712 ms, 389 ms…).</li>
                <li><strong>Tirage par paliers</strong> — renseignez un <em>Pas</em> (ex. 100) : la durée est choisie parmi les multiples du pas dans l'intervalle (par ex. 300–800 ms avec pas 100 → 300, 400, 500, 600, 700 ou 800 ms).</li>
              </ul>
            </div>
          </div>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>5.3 Exemple — configuration IAT (Implicit Association Test)</h3>
            <p className={styles.p}>
              Voici comment structurer les 7 blocs classiques d'un IAT dans MindCraft research :
            </p>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Bloc</th>
                  <th>Type</th>
                  <th>Catégories</th>
                  <th>Essais</th>
                  <th>Touches</th>
                </tr>
              </thead>
              <tbody>
                <tr><td><strong>1</strong></td><td>Entraînement</td><td>Cible A vs B</td><td>20</td><td>E / I</td></tr>
                <tr><td><strong>2</strong></td><td>Entraînement</td><td>Attribut + vs −</td><td>20</td><td>E / I</td></tr>
                <tr><td><strong>3</strong></td><td>Entraînement</td><td>Cible A + Attribut + / Cible B + Attribut −</td><td>20</td><td>E / I</td></tr>
                <tr><td><strong>4</strong></td><td>Test</td><td>Compatible (A+) / (B−)</td><td>40</td><td>E / I</td></tr>
                <tr><td><strong>5</strong></td><td>Entraînement</td><td>Cible inversée B vs A</td><td>20</td><td>E / I</td></tr>
                <tr><td><strong>6</strong></td><td>Entraînement</td><td>Cible B + Attribut + / Cible A + Attribut −</td><td>20</td><td>E / I</td></tr>
                <tr><td><strong>7</strong></td><td>Test</td><td>Incompatible (B+) / (A−)</td><td>40</td><td>E / I</td></tr>
              </tbody>
            </table>
            <div className={styles.tipBox}>
              <strong>Conseil IAT :</strong> Dans l'onglet Design, créez un facteur intra-sujets "Ordre" avec deux niveaux (Compatible en premier / Incompatible en premier) et utilisez le contrebalancement Williams pour contrôler les effets d'ordre.
            </div>
          </div>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>5.4 Onglet Stimuli — gestion des fichiers</h3>
            <p className={styles.p}>
              Uploadez vos fichiers stimulus (images, sons, vidéos). Vous pouvez les organiser par catégories. Les catégories sont utilisées pour l'assignation dans le design expérimental.
            </p>
            <table className={styles.table}>
              <thead>
                <tr><th>Type</th><th>Formats acceptés</th><th>Options</th></tr>
              </thead>
              <tbody>
                <tr><td><strong>Images</strong></td><td>JPEG, PNG, GIF, WebP</td><td>Taille, position, durée d'affichage</td></tr>
                <tr><td><strong>Audio</strong></td><td>MP3, WAV, OGG, M4A</td><td>Volume, lecture automatique, nombre de répétitions</td></tr>
                <tr><td><strong>Vidéo</strong></td><td>MP4, WebM, OGG</td><td>Dimensions, lecture automatique, masquage des contrôles</td></tr>
                <tr><td><strong>Texte (mots)</strong></td><td>Chaînes de caractères</td><td>Police, taille, couleur, position à l'écran</td></tr>
              </tbody>
            </table>
          </div>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>5.5 Paramètres d'apparence</h3>
            <p className={styles.p}>
              L'apparence de la tâche est configurable pour correspondre aux standards de votre protocole :
            </p>
            <ul className={styles.list}>
              <li><strong>Couleur de fond</strong> — Couleur d'arrière-plan de l'écran de tâche (blanc, gris, noir ou couleur personnalisée).</li>
              <li><strong>Couleur du texte</strong> — Couleur des labels, feedback et consignes.</li>
              <li><strong>Taille des stimuli</strong> — En pixels ou en pourcentage de l'écran.</li>
              <li><strong>Point de fixation</strong> — Croix (+), point ou personnalisé. Taille et couleur configurables.</li>
            </ul>
          </div>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>5.6 Réponses par touches clavier</h3>
            <p className={styles.p}>
              Configurez les touches de réponse dans l'onglet Essai. Pour chaque catégorie de stimulus, associez une touche clavier (ex : "E" pour gauche, "I" pour droite).
              Les touches sont affichées au participant pendant la tâche sous forme de labels configurables.
            </p>
          </div>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>5.7 Intégrer une tâche externe</h3>
            <p className={styles.p}>
              Si vous avez déjà une tâche développée sur jsPsych, PsychoPy, PsyToolkit, OpenSesame ou en HTML, vous pouvez l'intégrer sans la recréer via l'onglet Tâche externe :
            </p>
            <ul className={styles.list}>
              <li><strong>Mode iFrame</strong> — La tâche s'affiche dans la page MindCraft research. Compatible avec les tâches web hébergées (GitHub Pages, serveur personnel).</li>
              <li><strong>Mode Redirection</strong> — Le participant est redirigé vers la tâche externe, puis revient automatiquement sur MindCraft research pour la suite de l'étude.</li>
            </ul>
            <p className={styles.p}>
              La détection de fin de tâche peut se faire via un bouton "Continuer", un message JavaScript (<code>postMessage('mindcraft:complete')</code>), ou une durée maximale.
            </p>
            <p className={styles.p}>
              <strong>Option « Tâche immersive (plein écran) »</strong> — En mode iFrame, la tâche occupe par défaut la page MindCraft research sous l'en-tête. Avec cette option, elle occupe <em>tout l'écran</em> : l'en-tête et la barre de progression sont masqués, et la page ne peut plus défiler. À cocher pour toute passation avec eye-tracking ou EEG : un simple coup de molette qui ferait glisser la page déplacerait le stimulus par rapport aux zones d'intérêt. Le participant doit être en plein écran (touche F11). L'option est désactivée par défaut : vos études en cours ne changent pas.
            </p>

            <p className={styles.p}><strong>Exemple : une tâche jsPsych</strong></p>
            <ol className={styles.list}>
              <li>Dans votre fichier .html jsPsych, ajoutez les deux lignes <code>on_data_update</code> et <code>on_finish</code> ci-dessous à <code>initJsPsych</code>. MindCraft research reçoit ainsi les données après chaque essai, puis le signal de fin.</li>
              <li>Dans l'onglet Tâche externe, cliquez sur « Uploader un fichier .html » (ou collez l'adresse de la tâche si elle est hébergée ailleurs).</li>
              <li>Choisissez « Message postMessage depuis la tâche » comme fin de tâche.</li>
            </ol>
            <div style={{background:'#1e293b', borderRadius:8, padding:'14px 16px', marginBottom:16, overflowX:'auto'}}>
              <pre style={{margin:0, fontFamily:'monospace', fontSize:13, lineHeight:1.6, color:'#e2e8f0'}}>
{`const jsPsych = initJsPsych({
  // Après chaque essai : MindCraft garde les données, même si la tâche est interrompue
  on_data_update: () => window.parent.postMessage(
    { type: "mindcraft:partial", results: jsPsych.data.get().values() }, "*"),
  // À la fin : les données complètes, et le participant passe à la suite de l'étude
  on_finish: () => window.parent.postMessage(
    { type: "mindcraft:complete", results: jsPsych.data.get().values() }, "*"),
});`}
              </pre>
            </div>
            <p className={styles.p}>
              Les données de jsPsych (une ligne par essai) se retrouvent dans l'export « Tâches externes ». Hors de MindCraft research, ces lignes ne font rien : la tâche marche toujours seule.
            </p>
            <div className={styles.infoBox}>
              <strong>Un seul fichier.</strong> MindCraft research héberge un seul fichier .html par tâche. jsPsych et ses plugins se chargent depuis Internet (balises <code>&lt;script src="https://unpkg.com/…"&gt;</code>), mais les images et les sons de votre tâche doivent être en ligne ou intégrés au fichier. Si votre tâche a beaucoup de fichiers, hébergez-la ailleurs (GitHub Pages, serveur de votre labo) et collez son adresse.
            </div>
          </div>
        </section>

        {/* ── 6. MESURES PHYSIOLOGIQUES ── */}
        <section id="section-6" className={styles.section}>
          <h2 className={styles.sectionTitle}>
            <span className={styles.sectionIcon}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M16.5 3c-1.74 0-3.41.81-4.5 2.09C10.91 3.81 9.24 3 7.5 3 4.42 3 2 5.42 2 8.5c0 3.78 3.4 6.86 8.55 11.54L12 21.35l1.45-1.32C18.6 15.36 22 12.28 22 8.5 22 5.42 19.58 3 16.5 3z"/></svg>
            </span>
            6. Mesures physiologiques
          </h2>

          <EnBref>Cette section ne concerne que les études enregistrées avec un capteur (eye-tracker, EEG, ECG…). MindCraft research n'enregistre pas le signal du capteur : elle envoie des repères datés, appelés <strong>marqueurs</strong>, à votre logiciel d'acquisition, pour savoir ce qui était à l'écran à chaque instant. Avant une passation, suivez la <a href="#checklist-capteurs" className={styles.link}>liste de vérification 6.9</a>.</EnBref>

          <Capture fichier="demo-mesures-physio" alt="Onglet Mesures physio de l'étude de démonstration">
            L'onglet Mesures physio, ici dans l'<a href="#etude-demo" className={styles.link}>étude de démonstration</a> : l'interrupteur d'activation, puis le type de capteur et le logiciel d'acquisition.
          </Capture>

          <p className={styles.p}>
            MindCraft research permet de synchroniser vos enregistrements physiologiques (EEG, ECG, EDA/GSR, eye-tracking) avec chaque {'\u00e9'}v{'\u00e9'}nement de votre {'\u00e9'}tude gr{'\u00e2'}ce au protocole <strong>Lab Streaming Layer (LSL)</strong>. Cette section explique le concept, le fonctionnement et la configuration.
          </p>
          <p className={styles.p} style={{ fontSize: '0.92em', color: 'var(--text-muted)', fontStyle: 'italic' }}>
            Note : la prise en charge actuelle se limite aux capteurs les plus couramment utilis{'\u00e9'}s en recherche comportementale. D'autres modalit{'\u00e9'}s (EMG, fNIRS, respiration, etc.) seront ajout{'\u00e9'}es progressivement, une fois la synchronisation test{'\u00e9'}e et valid{'\u00e9'}e pour chacune. Cette limite est document{'\u00e9'}e dans le working paper de validation temporelle.
          </p>

          {/* ── 5.1 Qu'est-ce qu'un marqueur LSL ? ── */}
          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>6.1 {"Qu'est-ce qu'un"} marqueur LSL ?</h3>
            <p className={styles.p}>
              Imaginez que vous filmez une sc{'\u00e8'}ne de cin{'\u00e9'}ma tout en enregistrant le son s{'\u00e9'}par{'\u00e9'}ment. Pour pouvoir synchroniser l{"'"}image et le son au montage, on utilise un <strong>clap</strong> : un signal bref, visible sur la vid{'\u00e9'}o et audible sur la piste son, qui sert de point de rep{'\u00e8'}re commun.
            </p>
            <p className={styles.p}>
              Un <strong>marqueur LSL</strong> fonctionne exactement de la m{'\u00ea'}me fa{'\u00e7'}on. C{"'"}est un signal bref envoy{'\u00e9'} {'\u00e0'} un instant pr{'\u00e9'}cis de l{"'"}exp{'\u00e9'}rience (par exemple : {'\u00ab'}{'\u00a0'}un stimulus vient d{"'"}appara{'\u00ee'}tre{'\u00a0'}{'\u00bb'} ou {'\u00ab'}{'\u00a0'}le participant a r{'\u00e9'}pondu{'\u00a0'}{'\u00bb'}) qui est enregistr{'\u00e9'} <strong>en m{'\u00ea'}me temps</strong> dans votre flux de donn{'\u00e9'}es physiologiques (EEG, eye-tracking, etc.).
            </p>
            <p className={styles.p}>
              Apr{'\u00e8'}s l{"'"}exp{'\u00e9'}rience, ces marqueurs vous permettent, dans vos outils d{"'"}analyse externes, de d{'\u00e9'}couper vos donn{'\u00e9'}es physiologiques pour isoler pr{'\u00e9'}cis{'\u00e9'}ment ce qui se passe dans le cerveau ou les yeux du participant {'\u00e0'} chaque {'\u00e9'}tape de votre t{'\u00e2'}che.
            </p>
            <div className={styles.infoBox}>
              <strong>LSL (Lab Streaming Layer)</strong> est un protocole standard en neurosciences utilis{'\u00e9'} par BrainVision, BIOPAC, Tobii, OpenBCI et bien d{"'"}autres logiciels d{"'"}acquisition. MindCraft research envoie les marqueurs via WebSocket vers un petit script relay Python qui les injecte dans le r{'\u00e9'}seau LSL.
            </div>
          </div>

          {/* ── 5.2 Architecture à deux niveaux ── */}
          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>6.2 Architecture : deux niveaux de marqueurs</h3>
            <p className={styles.p}>
              MindCraft research envoie des marqueurs {'\u00e0'} deux niveaux compl{'\u00e9'}mentaires :
            </p>
            <ul className={styles.list}>
              <li>
                <strong>Marqueurs globaux (niveau {'\u00e9'}tude)</strong> — Envoy{'\u00e9'}s automatiquement par MindCraft research pour <em>tous</em> les types de blocs : d{'\u00e9'}but/fin d{"'\u00e9"}tude, d{'\u00e9'}but/fin de bloc, affichage de question, r{'\u00e9'}ponse du participant. Codes par d{'\u00e9'}faut : <code>STUDY_START</code>, <code>STUDY_END</code>, <code>BLOCK_START</code>, <code>BLOCK_END</code>, <code>PAGE_START</code>, <code>PAGE_END</code>, <code>Q_SHOW</code>, <code>Q_RESP</code>. Configurables dans l{"'\u00e9"}tude, onglet {'\u00ab'}{'\u00a0'}Mesures physio{'\u00a0'}{'\u00bb'}.
                Les marqueurs de bloc et de page disent <em>quel</em> bloc et <em>quelle</em> page (les sauts de page d{"'"}un bloc de questions cr{'\u00e9'}ent plusieurs pages), sous forme <code>cl{'\u00e9'}=valeur</code> apr{'\u00e8'}s le nom : <code>BLOCK_START idx=3 id=… nom=Induction type=QUESTION</code>, <code>PAGE_START bloc=Induction bloc_idx=3 bloc_id=… page=1 pages=2 page_id=… nom=…</code>. <code>idx</code> est la position du bloc dans l{"'"}ordre de passation du·de la participant·e ; un bloc saut{'\u00e9'} par la logique n{"'"}envoie aucun marqueur. Ordre garanti : <code>PAGE_END</code> puis <code>BLOCK_END</code> avant le bloc suivant et avant <code>STUDY_END</code>.
              </li>
              <li>
                <strong>Marqueurs fins (niveau t{'\u00e2'}che)</strong> — Sp{'\u00e9'}cifiques aux blocs de type <em>T{'\u00e2'}che</em>. Ils marquent chaque micro-{'\u00e9'}v{'\u00e9'}nement {'\u00e0'} l{"'"}int{'\u00e9'}rieur d{"'"}un essai (fixation, stimulus, r{'\u00e9'}ponse, feedback). Le fonctionnement de ces marqueurs d{'\u00e9'}pend du type de t{'\u00e2'}che : <strong>interne</strong> ou <strong>externe</strong>.
              </li>
            </ul>
            <p className={styles.p}>
              Les deux niveaux coexistent et se compl{'\u00e8'}tent. Les marqueurs globaux vous donnent la structure g{'\u00e9'}n{'\u00e9'}rale ({'\u00ab'}{'\u00a0'}on est dans le bloc 3{'\u00a0'}{'\u00bb'}), les marqueurs fins vous donnent le d{'\u00e9'}tail ({'\u00ab'}{'\u00a0'}le stimulus n{'\u00b0'}12 vient d{"'"}appara{'\u00ee'}tre{'\u00a0'}{'\u00bb'}).
            </p>
          </div>

          {/* ── 5.3 Tâche interne (trial-based) ── */}
          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>6.3 T{'\u00e2'}che interne (construite dans MindCraft research)</h3>
            <p className={styles.p}>
              Lorsque vous construisez votre t{'\u00e2'}che directement dans MindCraft research (onglets Structure, Essai, Stimuli), les marqueurs fins sont envoy{'\u00e9'}s <strong>automatiquement</strong> {'\u00e0'} chaque {'\u00e9'}tape de chaque essai. Vous n{"'"}avez rien {'\u00e0'} coder.
            </p>

            {/* Diagramme séquence d'essai avec marqueurs */}
            <div style={{overflowX:'auto', paddingBottom:4}}>
              <div style={{display:'flex', alignItems:'center', gap:0, minWidth:520, padding:'16px 0'}}>
                {[
                  {label:'Fixation', marker:'F', bg:'#F1F5F9', border:'#CBD5E1', color:'#64748B'},
                  {label:'Stimulus', marker:'S', bg:'#A7F3D0', border:'#6EE7B7', color:'#059669'},
                  {label:'R\u00e9ponse', marker:'R', bg:'#A7F3D0', border:'#6EE7B7', color:'#059669'},
                  {label:'Feedback', marker:'FB', bg:'#FDE68A', border:'#FCD34D', color:'#D97706'},
                ].map((step, i, arr) => (
                  <div key={i} style={{display:'flex', alignItems:'center', flex:1}}>
                    <div style={{
                      flex:1,
                      background:step.bg,
                      border:`1.5px solid ${step.border}`,
                      borderRadius:8,
                      padding:'10px 8px',
                      textAlign:'center',
                      minWidth:80,
                    }}>
                      <div style={{fontSize:12, fontWeight:700, color:step.color}}>{step.label}</div>
                      <div style={{fontSize:10, color:'#6b7280', marginTop:4, fontFamily:'monospace', fontWeight:600}}>marqueur : {step.marker}</div>
                    </div>
                    {i < arr.length-1 && (
                      <div style={{display:'flex', alignItems:'center', flexShrink:0, width:28}}>
                        <div style={{flex:1, height:1.5, background:'#cbd5e1'}}></div>
                        <svg width="10" height="10" viewBox="0 0 10 10" fill="#94a3b8"><path d="M0 4h8v2H0zm5-4l5 5-5 5V0z"/></svg>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <p className={styles.p}>
              Les codes marqueurs (<code>F</code>, <code>S</code>, <code>R</code>, <code>FB</code>) sont personnalisables dans les param{'\u00e8'}tres de chaque bloc T{'\u00e2'}che. Vous pouvez les renommer (par exemple <code>FIXATION</code>, <code>STIM</code>, <code>RESP</code>, <code>FEED</code>) selon les conventions de votre laboratoire.
            </p>
            <div className={styles.tipBox}>
              <strong>Id{'\u00e9'}al pour :</strong> les paradigmes classiques (amor{'\u00e7'}age, Stroop, IAT, Go/No-Go, flanker, etc.) o{'\u00f9'} chaque essai suit une s{'\u00e9'}quence r{'\u00e9'}guli{'\u00e8'}re d{"'\u00e9"}tapes. MindCraft research g{'\u00e8'}re tout automatiquement.
            </div>
          </div>

          {/* ── 5.4 Tâche externe en iframe ── */}
          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>6.4 T{'\u00e2'}che externe en iframe (marqueurs personnalis{'\u00e9'}s)</h3>
            <p className={styles.p}>
              Certaines t{'\u00e2'}ches sont trop complexes ou trop {'\u00e9'}cologiques pour {'\u00ea'}tre construites avec l{"'\u00e9"}diteur trial-based de MindCraft research (par exemple : un client email r{'\u00e9'}aliste, un jeu vid{'\u00e9'}o, une simulation de r{'\u00e9'}seau social). Dans ce cas, vous h{'\u00e9'}bergez votre t{'\u00e2'}che en HTML et MindCraft research l{"'"}affiche <strong>dans une iframe</strong>.
            </p>
            <p className={styles.p}>
              Le probl{'\u00e8'}me : MindCraft research ne contr{'\u00f4'}le pas votre t{'\u00e2'}che, donc elle ne peut pas savoir quand un stimulus appara{'\u00ee'}t ou quand le participant r{'\u00e9'}pond. C{"'"}est votre t{'\u00e2'}che qui doit <strong>envoyer ses propres marqueurs</strong> via la fonction JavaScript <code>postMessage</code>.
            </p>
            <p className={styles.p}>
              MindCraft research {'\u00e9'}coute ces messages et les relaie automatiquement vers le flux LSL, exactement comme si elle les avait envoy{'\u00e9'}s elle-m{'\u00ea'}me.
            </p>

            {/* Diagramme flux postMessage */}
            <div style={{overflowX:'auto', paddingBottom:4}}>
              <div style={{display:'flex', alignItems:'center', gap:0, minWidth:580, padding:'16px 0'}}>
                {[
                  {label:'Votre t\u00e2che\n(iframe)', bg:'#BFDBFE', border:'#60A5FA', color:'#2563EB'},
                  {label:'postMessage', bg:'#f1f5f9', border:'#cbd5e1', color:'#475569'},
                  {label:'MindCraft research', bg:'#A7F3D0', border:'#6EE7B7', color:'#059669'},
                  {label:'WebSocket', bg:'#f1f5f9', border:'#cbd5e1', color:'#475569'},
                  {label:'LSL Relay\n\u2192 EEG / Eye-tracker', bg:'#DDD6FE', border:'#A78BFA', color:'#4F46E5'},
                ].map((step, i, arr) => (
                  <div key={i} style={{display:'flex', alignItems:'center', flex: i === 4 ? 1.5 : 1}}>
                    <div style={{
                      flex:1,
                      background:step.bg,
                      border:`1.5px solid ${step.border}`,
                      borderRadius:8,
                      padding:'10px 6px',
                      textAlign:'center',
                      minWidth: i === 4 ? 120 : 80,
                    }}>
                      <div style={{fontSize:11, fontWeight:700, color:step.color, whiteSpace:'pre-line'}}>{step.label}</div>
                    </div>
                    {i < arr.length-1 && (
                      <div style={{display:'flex', alignItems:'center', flexShrink:0, width:24}}>
                        <div style={{flex:1, height:1.5, background:'#cbd5e1'}}></div>
                        <svg width="10" height="10" viewBox="0 0 10 10" fill="#94a3b8"><path d="M0 4h8v2H0zm5-4l5 5-5 5V0z"/></svg>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <p className={styles.p}>
              Pour envoyer un marqueur depuis votre t{'\u00e2'}che, ajoutez cette fonction {'\u00e0'} votre code HTML :
            </p>
            <div style={{background:'#1e293b', borderRadius:8, padding:'14px 16px', marginBottom:16, overflowX:'auto'}}>
              <pre style={{margin:0, fontFamily:'monospace', fontSize:13, lineHeight:1.6, color:'#e2e8f0'}}>
{`function mc(marker, data) {
  try {
    window.parent.postMessage(
      { type: "mindcraft:marker", marker, data }, "*"
    );
  } catch {}
}`}
              </pre>
            </div>
            <p className={styles.p}>
              Ensuite, appelez <code>mc()</code> aux moments cl{'\u00e9'}s de votre t{'\u00e2'}che. Les noms de marqueurs et les donn{'\u00e9'}es sont enti{'\u00e8'}rement libres — vous les adaptez {'\u00e0'} votre paradigme :
            </p>
            <div style={{background:'#1e293b', borderRadius:8, padding:'14px 16px', marginBottom:16, overflowX:'auto'}}>
              <pre style={{margin:0, fontFamily:'monospace', fontSize:13, lineHeight:1.6, color:'#e2e8f0'}}>
{`// Quand un stimulus apparaît
mc("STIMULUS_ONSET", { trial: 5, type: "phishing", code: "EM_12" });

// Quand le participant répond
mc("RESPONSE", { trial: 5, key: "Q", rt_ms: 3200, correct: true });

// Quand la tâche est terminée (signal de fin)
window.parent.postMessage("mindcraft:complete", "*");`}
              </pre>
            </div>

            <p className={styles.p}>
              <strong>Enregistrement en cours de t{'â'}che.</strong> MindCraft research enregistre aussi, au fil de la t{'â'}che, les marqueurs re{'ç'}us (horodat{'é'}s, avec leurs donn{'é'}es) : m{'ê'}me si la t{'â'}che est interrompue, ils restent exportables (onglet Export, « Marqueurs des t{'â'}ches externes »). Votre t{'â'}che peut aussi publier ses r{'é'}sultats apr{'è'}s chaque essai, sous le m{'ê'}me format qu{"'"}{'à'} la fin : <code>{'window.parent.postMessage({ type: "mindcraft:partial", results }, "*")'}</code> (tableau cumulatif). Une t{'â'}che interrompue appara{'î'}t alors dans l{"'"}export « T{'â'}ches externes » avec la colonne <code>partial</code> = 1 ; {'à'} la fin, <code>{'{ type: "mindcraft:complete", results }'}</code> remplace ces r{'é'}sultats partiels.
            </p>

            <p className={styles.p}>
              <strong>Ce qui arrive dans le flux LSL.</strong> Le nom du marqueur est suivi des données que vous avez jointes, sous la forme <code>clé=valeur</code>. C{"'"}est ce qui permet, à l{"'"}analyse, de rattacher chaque marqueur à son essai et à son stimulus sans croiser avec un autre fichier :
            </p>
            <div style={{background:'#1e293b', borderRadius:8, padding:'14px 16px', marginBottom:16, overflowX:'auto'}}>
              <pre style={{margin:0, fontFamily:'monospace', fontSize:13, lineHeight:1.6, color:'#e2e8f0'}}>
{`STIMULUS_ONSET trial=5 type=phishing code=EM_12
RESPONSE trial=5 key=Q rt_ms=3200 correct=true`}
              </pre>
            </div>
            <p className={styles.p}>
              Les tâches construites dans MindCraft research font de même automatiquement : chaque marqueur (fixation, stimulus, réponse, feedback) emporte le numéro d{"'"}essai, le fichier stimulus et sa catégorie — et, pour la réponse, la touche, l{"'"}exactitude et le temps de réaction. Un espace ou un signe « = » dans une valeur est remplacé par « _ » pour que la chaîne reste découpable.
            </p>

            <div className={styles.tipBox}>
              <strong>Exemples d{"'"}adaptation :</strong> Pour un Stroop : <code>mc("STIMULUS", {'{'} color, word, congruent {'}'})</code>. Pour un IAT : <code>mc("TRIAL_START", {'{'} block, category {'}'})</code>. Pour une t{'\u00e2'}che de recherche visuelle : <code>mc("TARGET_ONSET", {'{'} setSize, targetPresent {'}'})</code>. Les noms et donn{'\u00e9'}es sont enti{'\u00e8'}rement libres.
            </div>
            <div className={styles.infoBox}>
              <strong>Compatibilit{'\u00e9'} :</strong> si votre t{'\u00e2'}che est utilis{'\u00e9'}e hors de MindCraft research (en standalone), les appels <code>postMessage</code> sont silencieusement ignor{'\u00e9'}s par le navigateur. Aucun risque d{"'"}erreur.
            </div>
          </div>

          {/* ── 5.5 Tâche externe en redirection ── */}
          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>6.5 T{'\u00e2'}che externe en redirection</h3>
            <p className={styles.p}>
              En mode <strong>Redirection</strong>, le participant quitte MindCraft research pour aller sur un site externe (PsyToolkit, Qualtrics, Gorilla, etc.) puis revient automatiquement. Comme la t{'\u00e2'}che s{"'"}ex{'\u00e9'}cute sur un autre site, il n{"'"}y a <strong>aucune communication possible</strong> entre la t{'\u00e2'}che et MindCraft research pendant l{"'"}ex{'\u00e9'}cution.
            </p>
            <p className={styles.p}>
              Dans ce mode, MindCraft research envoie uniquement deux marqueurs : <code>TASK_START</code> (au moment de la redirection) et <code>TASK_END</code> (au retour du participant). Aucun marqueur fin (stimulus, r{'\u00e9'}ponse) n{"'"}est possible.
            </p>
            <div className={styles.warnBox}>
              <strong>Limitation :</strong> Si vous avez besoin de marqueurs fins pour la synchronisation physiologique (eye-tracking, EEG), utilisez le mode <strong>iFrame</strong> plut{'\u00f4'}t que le mode Redirection. Le mode Redirection ne convient que si vous n{"'"}avez pas besoin de synchroniser les micro-{'\u00e9'}v{'\u00e9'}nements de la t{'\u00e2'}che.
            </div>
          </div>

          {/* ── 5.6 Tableau comparatif ── */}
          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>6.6 Tableau comparatif</h3>
            <p className={styles.p}>
              R{'\u00e9'}sum{'\u00e9'} des marqueurs disponibles selon le type de t{'\u00e2'}che :
            </p>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th></th>
                  <th>T{'\u00e2'}che interne</th>
                  <th>Externe (iframe)</th>
                  <th>Externe (redirection)</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><strong>Marqueurs globaux</strong></td>
                  <td>Automatiques</td>
                  <td>Automatiques</td>
                  <td>TASK_START / TASK_END uniquement</td>
                </tr>
                <tr>
                  <td><strong>Marqueurs fins</strong></td>
                  <td>Automatiques (F, S, R, FB)</td>
                  <td>Envoy{'\u00e9'}s par la t{'\u00e2'}che via <code>postMessage</code></td>
                  <td>Impossible</td>
                </tr>
                <tr>
                  <td><strong>Noms des marqueurs</strong></td>
                  <td>Personnalisables dans MindCraft research</td>
                  <td>Libres (d{'\u00e9'}finis par le d{'\u00e9'}veloppeur)</td>
                  <td>—</td>
                </tr>
                <tr>
                  <td><strong>Donn{'\u00e9'}es embarqu{'\u00e9'}es</strong></td>
                  <td>trial, phase, rt</td>
                  <td>Libres (n{"'"}importe quel objet JSON)</td>
                  <td>—</td>
                </tr>
                <tr>
                  <td><strong>Code n{'\u00e9'}cessaire</strong></td>
                  <td>Aucun</td>
                  <td>1 fonction + appels aux moments cl{'\u00e9'}s</td>
                  <td>Aucun</td>
                </tr>
                <tr>
                  <td><strong>Synchronisation physio</strong></td>
                  <td>Pr{'\u00e9'}cise (par essai)</td>
                  <td>Pr{'\u00e9'}cise (selon vos marqueurs)</td>
                  <td>Grossi{'\u00e8'}re (d{'\u00e9'}but/fin seulement)</td>
                </tr>
                <tr>
                  <td><strong>Id{'\u00e9'}al pour</strong></td>
                  <td>Paradigmes classiques</td>
                  <td>T{'\u00e2'}ches {'\u00e9'}cologiques complexes</td>
                  <td>Questionnaires externes</td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* ── 5.7 Horodatage automatique ── */}
          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>6.7 Horodatage automatique (m{'\u00ea'}me sans LSL)</h3>
            <p className={styles.p}>
              M{'\u00ea'}me si vous n{"'"}utilisez pas de marqueurs LSL, MindCraft research horodate automatiquement chaque {'\u00e9'}v{'\u00e9'}nement via <code>performance.now()</code> avec une r{'\u00e9'}solution sub-milliseconde d{'\u00e8'}s que les mesures physiologiques sont activ{'\u00e9'}es. Ces timestamps apparaissent dans le CSV export{'\u00e9'} et permettent un alignement post-hoc avec vos enregistrements.
            </p>
            <div className={styles.infoBox}>
              <strong>Concr{'\u00e8'}tement :</strong> si vous enregistrez avec un {'\u00e9'}quipement qui a sa propre horloge (par exemple un eye-tracker Tobii ou un EEG BrainVision), vous pouvez utiliser les marqueurs LSL pour la synchronisation en temps r{'\u00e9'}el, OU les timestamps du CSV pour un alignement post-hoc. Les deux approches sont compatibles.
            </div>
          </div>

          {/* ── 5.8 Workflow recommandé ── */}
          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>6.8 Workflow recommand{'\u00e9'}</h3>
            <div className={styles.steps}>
              <div className={styles.step}>
                <div className={styles.stepNum}>1</div>
                <div className={styles.stepBody}>
                  <p className={styles.stepTitle}>Configurer l{"'"}outil physiologique</p>
                  <p className={styles.stepDesc}>Dans l{"'"}onglet {'\u00ab'}{'\u00a0'}Mesures physio{'\u00a0'}{'\u00bb'} de l{"'\u00e9"}tude, s{'\u00e9'}lectionnez votre {'\u00e9'}quipement (EEG, ECG, eye-tracking, etc.), renseignez le logiciel et la fr{'\u00e9'}quence d{"'\u00e9"}chantillonnage.</p>
                </div>
              </div>
              <div className={styles.step}>
                <div className={styles.stepNum}>2</div>
                <div className={styles.stepBody}>
                  <p className={styles.stepTitle}>Activer LSL et configurer le port</p>
                  <p className={styles.stepDesc}>Activez les marqueurs LSL et configurez le port WebSocket du relay (par d{'\u00e9'}faut : 12345). Personnalisez les codes marqueurs globaux si n{'\u00e9'}cessaire.</p>
                </div>
              </div>
              <div className={styles.step}>
                <div className={styles.stepNum}>3</div>
                <div className={styles.stepBody}>
                  <p className={styles.stepTitle}>Configurer les marqueurs fins</p>
                  <p className={styles.stepDesc}>Pour une <strong>t{'\u00e2'}che interne</strong> : personnalisez les codes (F, S, R, FB) dans les param{'\u00e8'}tres du bloc T{'\u00e2'}che. Pour une <strong>t{'\u00e2'}che externe en iframe</strong> : ajoutez la fonction <code>mc()</code> {'\u00e0'} votre code HTML et activez {'\u00ab'}{'\u00a0'}Marqueurs LSL{'\u00a0'}{'\u00bb'} dans la section Synchronisation de l{"'"}onglet T{'\u00e2'}che externe.</p>
                </div>
              </div>
              <div className={styles.step}>
                <div className={styles.stepNum}>4</div>
                <div className={styles.stepBody}>
                  <p className={styles.stepTitle}>Lancer le script relay Python</p>
                  <p className={styles.stepDesc}>Ex{'\u00e9'}cutez le script relay (<code>pip install pylsl websockets && python lsl-relay.py</code>) sur la machine du participant. Il fait le pont entre le WebSocket du navigateur et le r{'\u00e9'}seau LSL.</p>
                </div>
              </div>
              <div className={styles.step}>
                <div className={styles.stepNum}>5</div>
                <div className={styles.stepBody}>
                  <p className={styles.stepTitle}>Lancer l{"'"}enregistrement physiologique</p>
                  <p className={styles.stepDesc}>D{'\u00e9'}marrez l{"'"}enregistrement dans votre logiciel d{"'"}acquisition (BrainVision, BIOPAC, Tobii, etc.). V{'\u00e9'}rifiez que le flux LSL {'\u00ab'}{'\u00a0'}MindCraft-Markers{'\u00a0'}{'\u00bb'} est d{'\u00e9'}tect{'\u00e9'}.</p>
                </div>
              </div>
              <div className={styles.step}>
                <div className={styles.stepNum}>6</div>
                <div className={styles.stepBody}>
                  <p className={styles.stepTitle}>Le participant compl{'\u00e8'}te l{"'\u00e9"}tude</p>
                  <p className={styles.stepDesc}>Les marqueurs sont envoy{'\u00e9'}s automatiquement en temps r{'\u00e9'}el. Pour les t{'\u00e2'}ches externes en iframe, chaque appel <code>mc()</code> dans votre code est relay{'\u00e9'} vers LSL.</p>
                </div>
              </div>
              <div className={styles.step}>
                <div className={styles.stepNum}>7</div>
                <div className={styles.stepBody}>
                  <p className={styles.stepTitle}>Aligner les donn{'\u00e9'}es</p>
                  <p className={styles.stepDesc}>Utilisez les timestamps haute pr{'\u00e9'}cision dans le CSV export{'\u00e9'} et les marqueurs LSL enregistr{'\u00e9'}s pour aligner les donn{'\u00e9'}es comportementales et physiologiques.</p>
                </div>
              </div>
            </div>
          </div>

          <div className={styles.subsection} id="checklist-capteurs">
            <h3 className={styles.subsectionTitle}>6.9 Liste de vérification avant une passation</h3>
            <p className={styles.p}>À parcourir avant chaque séance, surtout en laboratoire avec un eye-tracker ou un EEG :</p>
            <ul className={styles.list}>
              <li><strong>Le bon lien.</strong> Si plusieurs personnes passent sur le même ordinateur, utilisez le lien « Passation en présentiel » (<a href="#section-13" className={styles.link}>13.9</a>).</li>
              <li><strong>L'étude est <em>En collecte</em>.</strong> Sinon, le lien de participation affiche un message d'indisponibilité.</li>
              <li><strong>Le relais est lancé</strong> sur l'ordinateur du participant (<code>python lsl-relay.py</code>, port 12345 par défaut).</li>
              <li><strong>Le flux est visible.</strong> Votre logiciel d'acquisition détecte « MindCraft-Markers », et son enregistrement est démarré avant le début de l'étude.</li>
              <li><strong>L'écran est figé.</strong> Pour une tâche externe en iFrame, cochez « Tâche immersive (plein écran) » et passez en plein écran (touche F11) : un défilement de la page décalerait le stimulus par rapport aux zones d'intérêt (<a href="#section-5" className={styles.link}>5.7</a>).</li>
              <li><strong>Un essai complet a été fait.</strong> Lancez une passation d'essai, puis vérifiez dans le fichier d'acquisition que les marqueurs arrivent, et dans l'onglet Export que les données sont là. Effacez ensuite cette passation avec « Réinitialiser les données ».</li>
            </ul>
            <div className={styles.warnBox}>
              <strong>Pas de mise à jour pendant une passation.</strong> Si vous administrez votre propre instance de MindCraft research, évitez toute mise à jour pendant une séance : le redémarrage du service pourrait la perturber.
            </div>
          </div>
        </section>

        {/* ── 7. DESIGN EXPÉRIMENTAL ── */}
        <section id="section-7" className={styles.section}>
          <h2 className={styles.sectionTitle}>
            <span className={styles.sectionIcon}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zM9 17H7v-7h2v7zm4 0h-2V7h2v10zm4 0h-2v-4h2v4z"/></svg>
            </span>
            7. Design expérimental
          </h2>

          <EnBref>Le design sert à comparer des conditions. <strong>Inter-sujets</strong> : chaque personne voit une seule condition. <strong>Intra-sujets</strong> : chaque personne les voit toutes, dans un ordre contrôlé. Pour une étude sans manipulation, choisissez « Pas expérimental » : vous gardez le suivi du recrutement.</EnBref>

          <Capture fichier="demo-design" alt="Onglet Design de l'étude de démonstration">
            L'onglet Design, ici dans l'<a href="#etude-demo" className={styles.link}>étude de démonstration</a> : l'objectif de participants, puis le type de design.
          </Capture>

          <p className={styles.p}>
            L'onglet "Design" permet de configurer un plan factoriel avec contrebalancement automatique des conditions. Il regroupe également la définition de l'objectif d'échantillon et le suivi en temps réel du recrutement.
          </p>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>7.1 Organisation de l'onglet</h3>
            <p className={styles.p}>
              L'onglet est structuré en sections, de haut en bas :
            </p>
            <ul className={styles.list}>
              <li><strong>Taille d'échantillon</strong> — Saisissez l'objectif de participants prévus pour l'étude (ex : 250), et si besoin un délai d'abandon (voir §13.3). Dès qu'au moins un participant a démarré l'étude, une barre de progression et les compteurs (commencé, terminé, encore en cours, abandonnés, taux de complétion) s'affichent ici.</li>
              <li><strong>Type de design</strong> — Quatre options : <em>Pas expérimental</em> (questionnaire ou étude sans manipulation), <em>Inter-sujet</em>, <em>Intra-sujet</em>, <em>Mixte</em>.</li>
              <li><strong>Facteurs et niveaux</strong> — Visible uniquement si le type est expérimental. Permet de définir les variables manipulées et leurs modalités.</li>
              <li><strong>Contrebalancement</strong> — Visible si au moins un facteur intra-sujet est défini. Choix de la méthode (carré latin, Williams, aléatoire).</li>
              <li><strong>Aperçu de la matrice</strong> — Récapitule la séquence de blocs vue par chaque participant selon son groupe.</li>
            </ul>
            <div className={styles.infoBox}>
              <strong>Études non expérimentales</strong> — Sélectionnez « Pas expérimental » pour les études sans manipulation. Vous bénéficiez quand même de l'objectif d'échantillon et du suivi de recrutement, sans avoir à définir de facteurs.
            </div>
          </div>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>7.2 Suivi du recrutement</h3>
            <p className={styles.p}>
              Le suivi est mis à jour en temps réel à mesure que les participants démarrent et terminent l'étude. Trois indicateurs sont calculés :
            </p>
            <ul className={styles.list}>
              <li><strong>Participants ayant commencé l'étude</strong> — Compte toutes les sessions allouées (lien de participation ouvert), qu'elles soient en cours, terminées ou abandonnées.</li>
              <li><strong>Participants ayant terminé l'étude</strong> — Compte uniquement les sessions allées jusqu'au bout (statut COMPLETED). Une session est terminée dès que le participant <strong>arrive sur le Message de fin</strong>, même s'il ferme la page sans cliquer sur son bouton ; sans Message de fin, au clic sur le dernier bouton. Un refus du consentement est enregistré comme abandon (statut ABANDONED), jamais comme terminé.</li>
              <li><strong>Taux de complétion</strong> — Rapport entre les deux : indicateur d'attrition.</li>
            </ul>
            <p className={styles.p}>
              Sur la page d'un projet, à côté du tag de statut de chaque étude, un indicateur condensé <code>n / N (%)</code> permet de voir l'avancement du recrutement en un coup d'œil sans avoir à ouvrir l'étude.
            </p>
          </div>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>7.3 Facteurs inter-sujets (between-subjects)</h3>
            <p className={styles.p}>
              Chaque participant est assigné à une seule condition. MindCraft research répartit automatiquement et équitablement les participants entre les niveaux du facteur.
              Utile pour manipuler des variables comme le type de consigne, la version d'un stimulus ou le cadrage d'un message.
            </p>
          </div>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>7.4 Facteurs intra-sujets (within-subjects)</h3>
            <p className={styles.p}>
              Chaque participant passe par toutes les conditions. L'ordre de présentation est contrôlé par le contrebalancement :
            </p>
            <ul className={styles.list}>
              <li><strong>Carré latin</strong> — Chaque condition apparaît une fois à chaque position ordinale.</li>
              <li><strong>Séquence de Williams</strong> — Contrôle à la fois les effets de position et les effets de report (carry-over).</li>
              <li><strong>Aléatoire</strong> — Ordre tiré au hasard pour chaque participant.</li>
            </ul>
          </div>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>7.5 Plans mixtes et conditions</h3>
            <p className={styles.p}>
              Combinez des facteurs inter et intra-sujets. MindCraft research génère automatiquement la matrice complète des conditions et assigne chaque participant à la combinaison appropriée.
              Le nombre de conditions totales est le produit des niveaux de tous les facteurs.
            </p>
          </div>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>7.6 Types de plans</h3>
            <table className={styles.table}>
              <thead>
                <tr><th>Type</th><th>Description</th><th>Contrebalancement</th></tr>
              </thead>
              <tbody>
                <tr><td><strong>Inter-sujets</strong></td><td>Chaque participant est exposé à une seule condition</td><td>Répartition aléatoire et égale entre les groupes</td></tr>
                <tr><td><strong>Intra-sujets</strong></td><td>Chaque participant passe par toutes les conditions</td><td>Carré Latin, Williams ou aléatoire</td></tr>
                <tr><td><strong>Mixte</strong></td><td>Certains facteurs sont inter, d'autres intra</td><td>Combinaison selon le type de chaque facteur</td></tr>
              </tbody>
            </table>
          </div>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>7.7 Configurer un facteur</h3>
            <div className={styles.steps}>
              <div className={styles.step}>
                <div className={styles.stepNum}>1</div>
                <div className={styles.stepBody}>
                  <p className={styles.stepTitle}>Ajouter un facteur</p>
                  <p className={styles.stepDesc}>Cliquez sur "Ajouter un facteur". Nommez-le (ex : "Type d'amorce") et choisissez son type (inter ou intra-sujets).</p>
                </div>
              </div>
              <div className={styles.step}>
                <div className={styles.stepNum}>2</div>
                <div className={styles.stepBody}>
                  <p className={styles.stepTitle}>Définir les niveaux</p>
                  <p className={styles.stepDesc}>Ajoutez les niveaux du facteur (ex : "Compatible", "Incompatible", "Neutre"). Chaque niveau reçoit un code court utilisé dans les exports.</p>
                </div>
              </div>
              <div className={styles.step}>
                <div className={styles.stepNum}>3</div>
                <div className={styles.stepBody}>
                  <p className={styles.stepTitle}>Assigner les blocs de stimuli</p>
                  <p className={styles.stepDesc}>Pour chaque niveau, sélectionnez les blocs Tâche correspondants. MindCraft research présentera ces blocs aux participants assignés à ce niveau.</p>
                </div>
              </div>
            </div>
          </div>

          {/* L'ancienne sous-section 6.6 « Taille d'échantillon » a été
              fusionnée dans la nouvelle 6.1 « Organisation de l'onglet »
              et 6.2 « Suivi du recrutement ». */}
        </section>

        {/* ── 8. RANDOMISATION ── */}
        <section id="section-8" className={styles.section}>
          <h2 className={styles.sectionTitle}>
            <span className={styles.sectionIcon}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M10.59 9.17L5.41 4 4 5.41l5.17 5.17 1.42-1.41zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41l-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z"/></svg>
            </span>
            8. Randomisation
          </h2>

          <EnBref>La randomisation mélange l'ordre des blocs ou des questions pour chaque personne, afin que l'ordre de présentation n'influence pas vos résultats. Ce que vous voulez garder à sa place (le consentement, par exemple) peut être fixé.</EnBref>

          <p className={styles.p}>
            MindCraft research offre deux niveaux de randomisation : au niveau des blocs (ordre de passage) et au niveau des questions (ordre d'affichage dans un bloc).
          </p>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>8.1 Randomisation inter-blocs (groupes)</h3>
            <p className={styles.p}>
              Vous pouvez assigner des blocs au <strong>même groupe de randomisation</strong> (A, B, C ou D) pour que leur ordre de passage soit permut{'\u00e9'} al{'\u00e9'}atoirement pour chaque participant. Les blocs sans groupe conservent leur position fixe.
            </p>
            <div className={styles.steps}>
              <div className={styles.step}>
                <div className={styles.stepNum}>1</div>
                <div className={styles.stepBody}>
                  <p className={styles.stepTitle}>S{'\u00e9'}lectionner un bloc</p>
                  <p className={styles.stepDesc}>Cliquez sur un bloc dans le constructeur, puis passez en mode "Configurer".</p>
                </div>
              </div>
              <div className={styles.step}>
                <div className={styles.stepNum}>2</div>
                <div className={styles.stepBody}>
                  <p className={styles.stepTitle}>Assigner un groupe</p>
                  <p className={styles.stepDesc}>Dans le s{'\u00e9'}lecteur "Groupe de randomisation", choisissez un groupe (A, B, C, D). Assignez le m{'\u00ea'}me groupe aux blocs dont vous souhaitez permuter l'ordre.</p>
                </div>
              </div>
              <div className={styles.step}>
                <div className={styles.stepNum}>3</div>
                <div className={styles.stepBody}>
                  <p className={styles.stepTitle}>V{'\u00e9'}rifier visuellement</p>
                  <p className={styles.stepDesc}>Un badge color{'\u00e9'} (ex : "{'\ud83d\udd00'} A") appara{'\u00ee'}t sur les cartes de blocs concern{'\u00e9'}s dans le canvas.</p>
                </div>
              </div>
            </div>
            <p className={styles.p}>
              <strong>Exemple :</strong> Bloc "Attitudes" et bloc "Comportements" dans le groupe A. Pour le participant 1 : Attitudes puis Comportements. Pour le participant 2 : Comportements puis Attitudes. Les blocs "Accueil" et "Fin" restent en premi{'\u00e8'}re et derni{'\u00e8'}re position.
            </p>
          </div>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>8.2 Randomisation intra-bloc (questions)</h3>
            <p className={styles.p}>
              Dans un bloc Questionnaire, vous pouvez m{'\u00e9'}langer l'ordre des questions pour chaque participant. Un syst{'\u00e8'}me d'ancrage permet de fixer certaines questions {'\u00e0'} leur position.
            </p>
            <div className={styles.steps}>
              <div className={styles.step}>
                <div className={styles.stepNum}>1</div>
                <div className={styles.stepBody}>
                  <p className={styles.stepTitle}>Activer la randomisation</p>
                  <p className={styles.stepDesc}>Dans la configuration du bloc, activez "Randomiser l'ordre des {'\u00e9'}l{'\u00e9'}ments". Toutes les questions sont alors marqu{'\u00e9'}es "{'\ud83d\udd00'} random" (fond jaune).</p>
                </div>
              </div>
              <div className={styles.step}>
                <div className={styles.stepNum}>2</div>
                <div className={styles.stepBody}>
                  <p className={styles.stepTitle}>Ancrer des questions (optionnel)</p>
                  <p className={styles.stepDesc}>Cliquez sur "{'\ud83d\udccc'} Ancrer" pour fixer une question {'\u00e0'} sa position. Elle appara{'\u00ee'}t en bleu ("{'\ud83d\udccc'} ancr{'\u00e9'}") et ne sera pas d{'\u00e9'}plac{'\u00e9'}e.</p>
                </div>
              </div>
              <div className={styles.step}>
                <div className={styles.stepNum}>3</div>
                <div className={styles.stepBody}>
                  <p className={styles.stepTitle}>R{'\u00e9'}sultat</p>
                  <p className={styles.stepDesc}>Les questions ancr{'\u00e9'}es restent {'\u00e0'} leur position fixe. Les autres sont m{'\u00e9'}lang{'\u00e9'}es entre elles dans les positions restantes.</p>
                </div>
              </div>
            </div>
            <p className={styles.p}>
              <strong>Exemple :</strong> 5 questions, Q1 ancr{'\u00e9'}e en position 1. Pour chaque participant, Q1 reste en premier, puis Q2 {'\u00e0'} Q5 apparaissent dans un ordre al{'\u00e9'}atoire.
            </p>
          </div>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>8.3 Indicateurs visuels</h3>
            <table className={styles.table}>
              <thead>
                <tr><th>Indicateur</th><th>Signification</th></tr>
              </thead>
              <tbody>
                <tr><td><strong>{'\ud83d\udd00'} A</strong> (badge jaune sur le bloc)</td><td>Ce bloc fait partie du groupe de randomisation A</td></tr>
                <tr><td><strong>{'\ud83d\udd00'} random</strong> (fond jaune, bordure gauche orange)</td><td>Cette question sera m{'\u00e9'}lang{'\u00e9'}e avec les autres questions random</td></tr>
                <tr><td><strong>{'\ud83d\udccc'} ancr{'\u00e9'}</strong> (fond bleu, bordure gauche bleue)</td><td>Cette question reste {'\u00e0'} sa position fixe</td></tr>
              </tbody>
            </table>

            <p className={styles.p} style={{ marginTop: '1em' }}>
              <strong>Aper{'\u00e7'}u visuel</strong> dans le constructeur :
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxWidth: '420px' }}>
              {/* Badge groupe A sur un bloc */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 14px', background: '#fff', border: '1px solid #e5e7eb', borderRadius: '8px' }}>
                <span style={{ fontSize: '13px', color: '#374151', flex: 1 }}>Bloc {'\u00ab'} {'\u00c9'}motions {'\u00bb'}</span>
                <span style={{ background: '#FEF3C7', color: '#92400E', fontSize: '11px', fontWeight: 600, padding: '3px 8px', borderRadius: '4px', border: '1px solid #FDE68A' }}>
                  {'\ud83d\udd00'} A
                </span>
              </div>

              {/* Question random */}
              <div style={{ padding: '10px 14px', background: '#FFFBEB', borderLeft: '3px solid #F59E0B', borderTop: '1px solid #FDE68A', borderRight: '1px solid #FDE68A', borderBottom: '1px solid #FDE68A', borderRadius: '4px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '13px', color: '#374151', flex: 1 }}>Q3 {'\u2014'} {'\u00ab'} Quelle est votre humeur ? {'\u00bb'}</span>
                <span style={{ fontSize: '11px', color: '#92400E', fontWeight: 600 }}>{'\ud83d\udd00'} random</span>
              </div>

              {/* Question ancree */}
              <div style={{ padding: '10px 14px', background: '#EFF6FF', borderLeft: '3px solid #3B82F6', borderTop: '1px solid #BFDBFE', borderRight: '1px solid #BFDBFE', borderBottom: '1px solid #BFDBFE', borderRadius: '4px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '13px', color: '#374151', flex: 1 }}>Q1 {'\u2014'} {'\u00ab'} Consentement {'\u00bb'}</span>
                <span style={{ fontSize: '11px', color: '#1E40AF', fontWeight: 600 }}>{'\ud83d\udccc'} ancr{'\u00e9'}</span>
              </div>
            </div>
          </div>
        </section>

        {/* ── 9. LOGIQUE CONDITIONNELLE ── */}
        <section id="section-9" className={styles.section}>
          <h2 className={styles.sectionTitle}>
            <span className={styles.sectionIcon}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/></svg>
            </span>
            9. Logique conditionnelle
          </h2>

          <EnBref>La logique adapte le parcours aux réponses. Un <strong>bloc Logique</strong> fait sauter des pages (« si la personne est mineure, fin de l'étude »). Une <strong>condition d'affichage</strong> fait apparaître une question (« si Oui, demander pourquoi »). Indiquez toujours le <em>code</em> du choix, pas le texte affiché.</EnBref>

          <p className={styles.p}>
            MindCraft research propose deux niveaux de logique conditionnelle pour adapter le parcours du participant en fonction de ses r{'\u00e9'}ponses.
          </p>

          <h3 className={styles.subsectionTitle}>9.1 Blocs Logique (flux inter-blocs)</h3>
          <p className={styles.p}>
            Les blocs de type <strong>Logique</strong> permettent de contr{'\u00f4'}ler le flux entre les blocs de l'{'\u00e9'}tude. Ils sont {'\u00e9'}valu{'\u00e9'}s automatiquement et ne sont jamais affich{'\u00e9'}s au participant.
          </p>
          <table className={styles.table}>
            <thead>
              <tr><th>Action</th><th>Description</th></tr>
            </thead>
            <tbody>
              <tr><td><strong>Continuer</strong></td><td>Passer au bloc suivant normalement</td></tr>
              <tr><td><strong>Sauter le bloc suivant</strong></td><td>Ignorer le prochain bloc</td></tr>
              <tr><td><strong>Aller au bloc…</strong></td><td>Sauter directement {'\u00e0'} un bloc sp{'\u00e9'}cifique</td></tr>
              <tr><td><strong>Terminer l'{'\u2019'}{'\u00e9'}tude</strong></td><td>Rediriger vers le message de fin</td></tr>
            </tbody>
          </table>
          <p className={styles.p}>
            Chaque r{'\u00e8'}gle peut {'\u00ea'}tre bas{'\u00e9'}e sur la <strong>r{'\u00e9'}ponse du participant</strong> {'\u00e0'} une question pr{'\u00e9'}c{'\u00e9'}dente (code question + op{'\u00e9'}rateur + valeur) ou sur la <strong>condition exp{'\u00e9'}rimentale</strong> assign{'\u00e9'}e.
          </p>

          <div className={styles.tipBox}>
            <strong>R{'\u00e9'}organiser les r{'\u00e8'}gles par glisser-d{'\u00e9'}poser.</strong> Une poign{'\u00e9'}e <em>{'\u2bff'}</em> est affich{'\u00e9'}e {'\u00e0'} c{'\u00f4'}t{'\u00e9'} du titre de chaque r{'\u00e8'}gle. Cliquer-glisser cette poign{'\u00e9'}e pour modifier l'ordre d'{'\u00e9'}valuation. <strong>L'ordre est important</strong> : les r{'\u00e8'}gles sont {'\u00e9'}valu{'\u00e9'}es du haut vers le bas et la premi{'\u00e8'}re qui correspond est appliqu{'\u00e9'}e.
          </div>

          <div className={styles.tipBox}>
            <strong>Copier les r{'\u00e8'}gles depuis un autre bloc Logique.</strong> Si l'{'\u00e9'}tude contient d{'\u00e9'}j{'\u00e0'} un autre bloc <em>Logique</em> avec des r{'\u00e8'}gles configur{'\u00e9'}es, un bouton <em>{'\ud83d\udccb'} Copier depuis…</em> s'affiche {'\u00e0'} c{'\u00f4'}t{'\u00e9'} de <em>+ Ajouter une r{'\u00e8'}gle</em>. Il ouvre un menu listant les blocs Logique disponibles ; un clic recopie toutes leurs r{'\u00e8'}gles {'\u00e0'} la fin du bloc courant (avec des identifiants neufs, pour {'\u00e9'}viter qu'une modification ult{'\u00e9'}rieure affecte les deux blocs). Pratique pour appliquer la m{'\u00ea'}me logique de filtrage {'\u00e0'} plusieurs {'\u00e9'}tapes de l'{'\u00e9'}tude.
          </div>

          <h3 className={styles.subsectionTitle}>9.2 Conditions d{'\u2019'}affichage (questions individuelles)</h3>
          <p className={styles.p}>
            Chaque question peut avoir une <strong>condition d{'\u2019'}affichage</strong> : elle ne s{'\u2019'}affichera que si la condition est remplie. Cela permet de poser des questions de suivi sans cr{'\u00e9'}er de blocs s{'\u00e9'}par{'\u00e9'}s.
          </p>
          <div className={styles.steps}>
            <div className={styles.step}>
              <div className={styles.stepNum}>1</div>
              <div className={styles.stepBody}>
                <p className={styles.stepDesc}><strong>Modifier la question</strong> concern{'\u00e9'}e dans le constructeur.</p>
              </div>
            </div>
            <div className={styles.step}>
              <div className={styles.stepNum}>2</div>
              <div className={styles.stepBody}>
                <p className={styles.stepDesc}>Activer <strong>Afficher sous condition</strong> en bas du formulaire.</p>
              </div>
            </div>
            <div className={styles.step}>
              <div className={styles.stepNum}>3</div>
              <div className={styles.stepBody}>
                <p className={styles.stepDesc}>Choisir la <strong>question source</strong> (son code), l{'\u2019'}<strong>op{'\u00e9'}rateur</strong> et la <strong>valeur attendue</strong>.</p>
              </div>
            </div>
          </div>

          <p className={styles.p}>
            Plusieurs conditions peuvent se combiner avec <strong>ET</strong> (toutes doivent être vraies) ou <strong>OU</strong> (une seule suffit). Une condition peut aussi s'appliquer à une <strong>ligne de matrice</strong>.
          </p>

          <div className={styles.infoBox}>
            <strong>Important :</strong> dans le champ {'\u00ab'}{'\u00a0'}Valeur{'\u00a0'}{'\u00bb'}, indiquez le <strong>code du choix</strong> (ex{'\u00a0'}: <code>oui</code>), pas le libell{'\u00e9'} affich{'\u00e9'} au participant (ex{'\u00a0'}: {'\u00ab'}{'\u00a0'}Oui{'\u00a0'}{'\u00bb'}).
          </div>

          <table className={styles.table}>
            <thead>
              <tr><th>Op{'\u00e9'}rateur</th><th>Description</th><th>Exemple</th></tr>
            </thead>
            <tbody>
              <tr><td><strong>=</strong></td><td>{'\u00c9'}galit{'\u00e9'} exacte</td><td>Q1 = oui</td></tr>
              <tr><td><strong>{'\u2260'}</strong></td><td>Diff{'\u00e9'}rent de</td><td>Q1 {'\u2260'} non</td></tr>
              <tr><td><strong>&gt;</strong></td><td>Sup{'\u00e9'}rieur {'\u00e0'} (num{'\u00e9'}rique)</td><td>AGE &gt; 18</td></tr>
              <tr><td><strong>&lt;</strong></td><td>Inf{'\u00e9'}rieur {'\u00e0'} (num{'\u00e9'}rique)</td><td>SCORE &lt; 5</td></tr>
              <tr><td><strong>contient</strong></td><td>Contient le texte</td><td>COMM contient stress</td></tr>
              <tr><td><strong>ne contient pas</strong></td><td>Ne contient pas le texte</td><td>COMM ne contient pas stress</td></tr>
              <tr><td><strong>est renseign{'\u00e9'}</strong></td><td>La question a {'\u00e9'}t{'\u00e9'} r{'\u00e9'}pondue</td><td>Q1 est renseign{'\u00e9'}</td></tr>
            </tbody>
          </table>

          <h3 className={styles.subsectionTitle}>9.3 Indicateur visuel</h3>
          <p className={styles.p}>
            Les questions ayant une condition d{'\u2019'}affichage sont signal{'\u00e9'}es dans le constructeur par une {'\u00e9'}tiquette {'\u00ab'} si {'\u2026'} {'\u00bb'}. Au survol, le d{'\u00e9'}tail de la condition appara{'\u00ee'}t.
          </p>

          <p className={styles.p} style={{ marginTop: '1em' }}>
            <strong>Aper{'\u00e7'}u visuel</strong> :
          </p>
          <div style={{ maxWidth: '420px', padding: '10px 14px', background: '#fff', border: '1px solid #e5e7eb', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '13px', color: '#374151', flex: 1 }}>Q5 {'\u2014'} {'\u00ab'} Pouvez-vous pr{'\u00e9'}ciser ? {'\u00bb'}</span>
            <span style={{ background: '#D1FAE5', color: '#065F46', fontSize: '11px', fontWeight: 600, padding: '3px 8px', borderRadius: '4px', border: '1px solid #6EE7B7' }} title="Affichee si Q1 = oui">
              si Q1
            </span>
          </div>
        </section>

        {/* ── 10. MISE EN FORME ── */}
        <section id="section-10" className={styles.section}>
          <h2 className={styles.sectionTitle}>
            <span className={styles.sectionIcon}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 6h11M4 12h7M4 18h13"/><circle cx="18" cy="6" r="2"/><circle cx="14" cy="12" r="2"/><circle cx="20" cy="18" r="2"/></svg>
            </span>
            10. Mise en forme
          </h2>

          <EnBref>Ces réglages changent l'apparence de l'étude (tailles, couleurs, police, libellés des boutons), jamais vos données. Vous pouvez donc les ajuster à tout moment.</EnBref>

          <p className={styles.p}>
            L'onglet <strong>« Mise en forme et langues »</strong> (partie haute) règle
            l'<strong>apparence de toute l'étude</strong> pour les participant·es. Tous les réglages sont
            facultatifs : par défaut, le rendu est identique à aujourd'hui. Les modifications sont visuelles —
            elles ne changent ni les données ni les codes de question.
          </p>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>10.1 Réglages disponibles</h3>
            <ul className={styles.list}>
              <li><strong>Taille des énoncés</strong> — taille du texte des questions, en pourcentage (proportionnel, pour un rendu cohérent sur tous les écrans).</li>
              <li><strong>Espace entre les questions</strong> — écart vertical entre deux questions d'un même bloc, en pourcentage.</li>
              <li><strong>Taille des textes d'accueil et de fin</strong> — pour les blocs « Message d'accueil » et « Message de fin », en pourcentage.</li>
              <li><strong>Largeur du contenu</strong> — Étroite, Standard ou Large ; une colonne plus étroite améliore la lisibilité.</li>
              <li><strong>Couleur d'accent</strong> — couleur de la sélection des réponses, de la barre de progression et des liens (teal par défaut).</li>
              <li><strong>Couleur de fond de la page</strong> — arrière-plan de la page de passation. Sans choix, le fond reste gris clair par défaut.</li>
              <li><strong>Police du texte</strong> — police des énoncés, réponses et messages (les titres et l'en-tête MindCraft research gardent leur police).</li>
              <li><strong>Barre de progression</strong> — l'afficher ou la masquer pendant la passation.</li>
              <li><strong>Numérotation des questions</strong> — option pour afficher un numéro devant chaque question. La numérotation est <em>continue</em> sur toute l'étude (pour ne pas révéler la structure) et ne compte que les vraies questions réellement affichées ; purement visuel.</li>
              <li><strong>Libellés des boutons</strong> — personnaliser « Suivant », « Continuer » et « Terminer » (utile pour une étude en anglais ou un ton particulier).</li>
            </ul>
          </div>

          <div className={styles.tipBox}>
            Un <strong>aperçu en direct</strong>, à droite du panneau, montre l'effet des réglages (tailles, couleurs, largeur…) au fur et à mesure. Pensez à cliquer sur <strong>Enregistrer</strong>.
          </div>

          <div className={styles.infoBox}>
            <strong>Études en cours.</strong> Toutes les valeurs par défaut reproduisent le rendu actuel : une étude qui ne touche pas à ces réglages n'est pas modifiée. Comme il s'agit uniquement de présentation, ces réglages peuvent être ajustés même pendant une collecte, sans risque pour les données déjà recueillies.
          </div>
        </section>

        {/* ── 11. LANGUES ── */}
        <section id="section-11" className={styles.section}>
          <h2 className={styles.sectionTitle}>
            <span className={styles.sectionIcon}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 4 10 15 15 0 0 1-4 10 15 15 0 0 1-4-10 15 15 0 0 1 4-10z"/></svg>
            </span>
            11. Langues (étude multilingue)
          </h2>

          <EnBref>Une même étude peut exister en plusieurs langues, avec un seul fichier de données à la fin. Vous diffusez un lien par langue, et tous les textes doivent être traduits avant d'ouvrir la collecte. Terminez la structure avant de traduire.</EnBref>

          <p className={styles.p}>
            La partie basse de l'onglet <strong>« Mise en forme et langues »</strong> permet de proposer <strong>une même étude en plusieurs langues</strong>,
            sur le modèle de Qualtrics : une seule structure, un seul jeu de données, et une colonne de traduction
            par langue. La langue d'origine est celle dans laquelle vous rédigez l'étude (le français).
          </p>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>11.1 Traduire une étude</h3>
            <ol className={styles.list}>
              <li><strong>Terminez d'abord la structure</strong> (blocs, questions, choix) dans la langue d'origine — chaque texte ajouté ensuite devra être traduit.</li>
              <li>Dans l'onglet <strong>Mise en forme et langues</strong> (partie « Langues »), choisissez <em>« + Ajouter une langue »</em> (anglais, allemand, espagnol, italien, néerlandais, portugais).</li>
              <li>La table liste <strong>tous les textes que verra le participant</strong>, bloc par bloc : énoncés, choix, lignes de matrice, ancrages d'échelle, messages d'accueil et de fin, consignes de tâche, feedbacks, libellés de boutons. Saisissez la traduction en face de chaque texte.</li>
              <li>Le compteur <em>« 47 / 52 textes traduits »</em> et le filtre <em>« Seulement les manquants »</em> montrent ce qui reste à faire. Cliquez sur <strong>Enregistrer</strong>.</li>
            </ol>
            <p className={styles.p}>
              Les textes marqués <strong>HTML</strong> contiennent de la mise en forme (gras, liens, listes) : conservez les balises dans la traduction. Les énoncés simples sont affichés sans balise, et la traduction est remise en forme automatiquement.
            </p>
          </div>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>11.2 Confier la traduction à quelqu'un d'autre</h3>
            <p className={styles.p}>
              <strong>« Exporter les textes »</strong> produit un fichier CSV (ouvrable dans Excel ou LibreOffice) avec une ligne par texte et une colonne par langue : <code>cle · bloc · element · fr · en</code>. Envoyez-le à un·e traducteur·rice — ou passez la colonne dans un outil de traduction — puis <strong>« Importer… »</strong> le fichier rempli : les colonnes de langue sont relues d'un coup, les lignes vides ignorées. Pensez à enregistrer après l'import.
            </p>
            <div className={styles.tipBox}>
              Ne modifiez pas la colonne <code>cle</code> : c'est elle qui relie chaque ligne au bon texte de l'étude. Si la structure change entre l'export et l'import (question supprimée), les lignes orphelines sont simplement ignorées.
            </div>
          </div>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>11.3 Diffuser et collecter</h3>
            <ul className={styles.list}>
              <li><strong>La langue est fixée par le lien</strong>, jamais choisie par le participant : le panneau « Lien participation » propose un lien par langue (<code>…/run/ID?lang=en</code>). Pour un poste partagé, ajoutez <code>&amp;lang=en</code> à l'URL présentiel. Un lien sans <code>lang</code>, ou avec une langue non configurée, affiche l'étude dans la langue d'origine.</li>
              <li><strong>La mise en collecte est refusée</strong> tant qu'une langue ajoutée n'est pas complète : un participant ne doit jamais tomber sur un texte dans la mauvaise langue. Le message indique le nombre de textes manquants par langue.</li>
              <li>Les boutons et messages système de MindCraft research (« Suivant », « Je participe », « Merci pour votre participation ! »…) sont traduits automatiquement en anglais ; les autres langues gardent, pour ces seuls textes fixes, le français — ou les libellés que vous avez définis dans la partie « Mise en forme », que vous pouvez aussi traduire.</li>
              <li><strong>Données</strong> : les codes de questions sont identiques dans toutes les langues, donc toutes les passations arrivent dans le même export. Une colonne <code>lang</code> (CSV questionnaire, onglet Sessions de l'Excel) indique la langue de chaque participant — elle n'apparaît que pour les études multilingues.</li>
            </ul>
          </div>

          <div className={styles.infoBox}>
            <strong>Études en cours.</strong> Une étude sans langue ajoutée n'est pas modifiée. Pour <strong>retirer une langue</strong>, sélectionnez-la dans la partie « Langues » puis cliquez sur le bouton rouge <em>« Retirer … »</em> : après confirmation, la langue et ses traductions sont supprimées aussitôt, et ses liens affichent la langue d'origine.
          </div>
        </section>

        {/* ── 12. PRÉVISUALISATION PAR BLOC ── */}
        <section id="section-12" className={styles.section}>
          <h2 className={styles.sectionTitle}>
            <span className={styles.sectionIcon}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z"/></svg>
            </span>
            12. Prévisualisation par bloc
          </h2>

          <EnBref>Testez un seul bloc sans parcourir toute l'étude, et sans rien enregistrer. Pratique pour vérifier une modification en quelques secondes.</EnBref>

          <p className={styles.p}>
            MindCraft research permet de prévisualiser un bloc individuel sans lancer l'étude complète. Cette fonctionnalité est accessible directement depuis l'éditeur de blocs.
          </p>

          <div className={styles.steps}>
            <div className={styles.step}>
              <div className={styles.stepNum}>1</div>
              <div className={styles.stepBody}>
                <p className={styles.stepTitle}>
                  Repérer l{'’'}icône de prévisualisation{' '}
                  <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '22px', height: '22px', background: '#EDE9FE', borderRadius: '4px', verticalAlign: 'middle', marginLeft: '4px' }}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="#4F46E5">
                      <path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z" />
                    </svg>
                  </span>
                </p>
                <p className={styles.stepDesc}>
                  Dans la liste des blocs (onglet « Structure »), chaque bloc possède une icône en forme d{'’'}œil à côté de son nom.
                </p>
              </div>
            </div>
            <div className={styles.step}>
              <div className={styles.stepNum}>2</div>
              <div className={styles.stepBody}>
                <p className={styles.stepTitle}>
                  Cliquer sur l{'’'}icône{' '}
                  <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '22px', height: '22px', background: '#EDE9FE', borderRadius: '4px', verticalAlign: 'middle', marginLeft: '4px' }}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="#4F46E5">
                      <path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z" />
                    </svg>
                  </span>
                </p>
                <p className={styles.stepDesc}>
                  Un nouvel onglet s{'’'}ouvre avec la prévisualisation du bloc sélectionné uniquement, sans les autres blocs de l{'’'}étude.
                </p>
              </div>
            </div>
            <div className={styles.step}>
              <div className={styles.stepNum}>3</div>
              <div className={styles.stepBody}>
                <p className={styles.stepTitle}>Tester et ajuster</p>
                <p className={styles.stepDesc}>
                  Interagissez avec le bloc comme le ferait un participant. Fermez l{'’'}onglet pour revenir à l{'’'}éditeur et ajuster la configuration si nécessaire.
                </p>
              </div>
            </div>
          </div>

          <div className={styles.tipBox}>
            <strong>Astuce :</strong> Utilisez la prévisualisation par bloc pour tester rapidement les modifications sur un questionnaire ou une tâche sans parcourir l'étude entière.
          </div>
        </section>

        {/* ── 13. COLLECTE ET RECRUTEMENT ── */}
        <section id="section-13" className={styles.section}>
          <h2 className={styles.sectionTitle}>
            <span className={styles.sectionIcon}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92s2.92-1.31 2.92-2.92-1.31-2.92-2.92-2.92z"/></svg>
            </span>
            13. Collecte et recrutement
          </h2>

          <EnBref>Les participants n'accèdent à l'étude que si elle est <em>En collecte</em>. Vous envoyez alors un lien. Attention : l'objectif de participants compte ceux qui ont <em>commencé</em>, pas ceux qui ont terminé. Prévoyez donc une marge pour les abandons.</EnBref>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>13.1 Les liens de participation</h3>
            <p className={styles.p}>
              Une fois l'étude <em>En collecte</em>, le bouton <strong>« Lien participation »</strong> (en haut de la page de l'étude) ouvre un panneau proposant <strong>deux liens</strong> selon votre mode de passation :
            </p>
            <table className={styles.table}>
              <thead>
                <tr><th>Lien</th><th>Usage</th><th>Principe</th></tr>
              </thead>
              <tbody>
                <tr>
                  <td><strong>🌐 URL passation en ligne</strong></td>
                  <td>Recrutement à distance (Prolific, email, réseaux sociaux…)</td>
                  <td><strong>1 poste = 1 participant·e.</strong> C'est aussi cette URL à fournir à Prolific, qui y ajoute automatiquement l'identifiant.</td>
                </tr>
                <tr>
                  <td><strong>🖥️ URL passation en présentiel</strong> (poste partagé)</td>
                  <td>Laboratoire / salle de test, plusieurs personnes sur un même ordinateur</td>
                  <td><strong>1 poste = N participant·e·s.</strong> Ajoute <code>?kiosk=1</code> (voir plus bas).</td>
                </tr>
              </tbody>
            </table>
            <div className={styles.tipBox}>
              La <strong>prévisualisation</strong> (test sans enregistrement) n'est plus dans ce panneau : elle se fait via le bouton <em>« Prévisualiser »</em> dédié, en haut de la page. Il n'y a pas non plus de « lien Prolific » distinct — Prolific construit lui-même son URL à partir de l'URL de passation en ligne.
            </div>
          </div>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>13.2 Cycle de vie d'une étude</h3>
            <table className={styles.table}>
              <thead>
                <tr><th>Statut</th><th>Description</th><th>Participants peuvent accéder</th></tr>
              </thead>
              <tbody>
                <tr><td><strong>Brouillon</strong></td><td>En cours de construction</td><td>Non</td></tr>
                <tr><td><strong>En révision</strong></td><td>En attente de validation</td><td>Non</td></tr>
                <tr><td><strong>Validée</strong></td><td>Approuvée, prête à diffuser</td><td>Non</td></tr>
                <tr><td><strong>En collecte</strong></td><td>Ouverte aux participants</td><td><strong>Oui</strong></td></tr>
                <tr><td><strong>Archivée</strong></td><td>Collecte terminée</td><td>Non</td></tr>
              </tbody>
            </table>
            <p className={styles.p}>
              En haut de l'étude, le bouton <strong>« Ouvrir la collecte »</strong> passe l'étude <em>En collecte</em>, après confirmation. Il devient alors <strong>« Terminer la collecte »</strong>, qui la passe à <em>Archivée</em> : le lien de participation ne fonctionne plus, et les données sont conservées. Les autres statuts restent accessibles par le menu de statut, juste à côté.
            </p>

            <div className={styles.tipBox}>
              <strong>Tester sans polluer vos données.</strong> Deux options selon ce que vous souhaitez tester :
              <ul style={{ marginTop: 6, marginBottom: 6 }}>
                <li>
                  Pour parcourir l'étude <em>sans</em> enregistrer la moindre donnée, utilisez le bouton <em>Prévisualiser</em> en haut de la page de l'étude (ou la prévisualisation par bloc — voir section 12) : l'étude s'exécute sans aucune écriture en base. Pour la faire relire par des collègues, même sans compte MindCraft research, copiez le <em>Lien d'aperçu</em> dans « Lien participation ». Toute personne qui a ce lien peut voir l'étude, même en brouillon ; vous pouvez le remplacer à tout moment (l'ancien ne fonctionne alors plus).
                </li>
                <li>
                  Pour tester via le <em>vrai</em> lien de participation (statut <em>En collecte</em> requis), les sessions de test seront enregistrées comme de vraies sessions. Pour les supprimer avant la vraie collecte, utilisez le bouton <em>🧹 Réinitialiser les données</em> présent en haut de la page de l'étude et en bas de l'onglet <em>Export</em>. Cette action supprime toutes les sessions et leurs réponses ; la structure de l'étude (blocs, questions, design) est conservée.
                </li>
              </ul>
              Le bouton de réinitialisation reste accessible dans tous les statuts (y compris <em>En collecte</em> et <em>Archivée</em>, pour répondre à une demande RGPD de droit à l'effacement) ; dans ces deux statuts, une confirmation renforcée est demandée (saisir le nom exact de l'étude).
            </div>
            <div className={styles.infoBox}>
              <strong>Un participant demande l'effacement de ses données ?</strong> Inutile de tout supprimer. Dans « Réinitialiser les données », choisissez <em>« Un seul participant »</em> et saisissez son identifiant (colonne <code>participantId</code> de l'export) : seules ses données sont effacées dans cette étude, et le cahier de labo en garde la trace.
            </div>
          </div>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>13.3 Quota et taille d'échantillon</h3>
            <p className={styles.p}>
              Dans l'onglet <strong>Design</strong>, le champ <em>« Nombre de participants prévus (objectif) »</em> définit le quota de l'étude : l'accès est <strong>bloqué</strong> dès que ce nombre est atteint.
            </p>
            <div className={styles.warnBox}>
              <strong>Important : le quota compte les participant·e·s ayant DÉMARRÉ l'étude, pas celles et ceux ayant terminé.</strong> Une passation interrompue, ou même une simple ouverture du lien sans aller au bout, consomme donc une place — sauf si elle est marquée <em>abandonnée</em> (voir ci-dessous). Pour obtenir N réponses <em>complètes</em>, indiquez un objectif <strong>supérieur</strong> à N afin d'absorber les abandons.
            </div>
            <p className={styles.p}>
              <strong>Délai d'abandon (optionnel).</strong> Sous l'objectif, le champ <em>« Considérer une passation non terminée comme abandonnée après … heures sans activité »</em> fixe un délai. Une passation sans aucune activité (changement de page, réponse, essai) depuis ce délai passe au statut <strong>abandonnée</strong> (<code>ABANDONED</code>) : elle ne compte plus dans les quotas et sa place — dans sa condition expérimentale — revient à un nouveau participant. <strong>Rien n'est supprimé</strong> : ses réponses restent dans l'export, sauf si vous cochez <em>« Uniquement les participants ayant terminé »</em> (onglet Export). Si la personne revient et termine, elle est comptée comme ayant terminé (le quota peut alors être dépassé d'une unité). Le délai part de la <em>dernière activité</em>, pas du début : un participant lent n'est pas pénalisé. Prévoyez un délai large (par ex. 24 h). Laissé vide, aucune passation n'est jamais marquée abandonnée. Un refus du consentement est, lui, marqué abandonné immédiatement.
            </p>
            <p className={styles.p}>
              <strong>Arrivées simultanées.</strong> Quand beaucoup de participants ouvrent le lien en même temps (une promotion en amphi, par exemple), MindCraft research les traite l'un après l'autre : chacun attend son tour une fraction de seconde, sans message d'erreur. Les conditions restent équilibrées et l'objectif n'est jamais dépassé. Une fois l'objectif atteint, les suivants voient le message « étude complète ».
            </p>
            <p className={styles.p}>
              Deux indicateurs sont affichés dans l'onglet Design : <strong>« Participants ayant commencé »</strong> (= ce qui est comparé au quota) et <strong>« Participants ayant terminé »</strong> (vos réponses exploitables). Bonne pratique :
            </p>
            <ul style={{ margin: '6px 0 0 0', paddingLeft: 18, fontSize: 14, lineHeight: 1.8 }}>
              <li>Fixez un objectif avec une marge (par ex. <strong>+20 à 30 %</strong> pour une étude longue, où les abandons sont plus fréquents), ou un délai d'abandon pour récupérer les places des passations interrompues.</li>
              <li>Surveillez le compteur <em>« Participants ayant terminé »</em> et <strong>fermez la collecte manuellement</strong> une fois votre cible de complétions atteinte.</li>
              <li>Avec <strong>Prolific</strong>, c'est Prolific qui gère le nombre de participant·e·s payé·e·s : réglez l'objectif MindCraft research un peu au-dessus de votre quota Prolific pour ne jamais bloquer un·e participant·e légitime.</li>
            </ul>
          </div>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>13.4 Comparaison des plateformes de recrutement</h3>
            <p className={styles.p}>
              MindCraft research fonctionne avec les plateformes de recrutement en ligne. Seul l'identifiant <code>PROLIFIC_PID</code> de Prolific est reconnu et enregistré automatiquement. Pour les autres plateformes, vous utilisez le lien de participation classique. Dans tous les cas, la plateforme vous donne un <strong>code de complétion</strong> (ou une adresse de complétion qui le contient) : à la fin de l'étude, le Message de fin redirige le participant vers cette adresse, ou lui affiche le code à reporter sur la plateforme.
            </p>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Plateforme</th>
                  <th>Identifiant repris automatiquement</th>
                  <th>Méthode de complétion</th>
                  <th>Public typique</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><strong>Prolific</strong></td>
                  <td><code>PROLIFIC_PID</code></td>
                  <td>Redirection vers l'URL de complétion Prolific</td>
                  <td>Chercheurs (Europe / US)</td>
                </tr>
                <tr>
                  <td><strong>Amazon MTurk</strong></td>
                  <td>Aucun</td>
                  <td>Code de complétion de MTurk, affiché dans le Message de fin, à saisir dans le HIT</td>
                  <td>Turkers (US majoritaire)</td>
                </tr>
                <tr>
                  <td><strong>Foule Factory</strong></td>
                  <td>Aucun</td>
                  <td>Code de complétion de Foule Factory, affiché dans le Message de fin, à reporter sur la plateforme</td>
                  <td>Panels francophones</td>
                </tr>
                <tr>
                  <td><strong>Recrutement direct</strong></td>
                  <td>Aucun</td>
                  <td>Page de fin personnalisée, redirection libre</td>
                  <td>Étudiants, réseaux sociaux</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>13.5 Intégration Prolific</h3>
            <p className={styles.p}>
              Prolific identifie chaque participant via le paramètre <code>PROLIFIC_PID</code> passé dans l'URL. La complétion se fait par redirection automatique.
            </p>
            <div className={styles.infoBox} style={{marginBottom:12}}>
              <strong>URL à configurer dans Prolific :</strong><br/>
              <code style={{display:'block',marginTop:4,fontSize:12,wordBreak:'break-all'}}>
                {'https://www.mindcraft-research.fr/run/[studyId]?PROLIFIC_PID={{%PROLIFIC_PID%}}'}
              </code>
            </div>
            <div className={styles.steps}>
              <div className={styles.step}>
                <div className={styles.stepNum}>1</div>
                <div className={styles.stepBody}>
                  <p className={styles.stepTitle}>Créer l'étude sur Prolific</p>
                  <p className={styles.stepDesc}>Dans Prolific, créez une nouvelle étude, choisissez "I'll redirect participants" et collez l'URL ci-dessus dans le champ "Study URL".</p>
                </div>
              </div>
              <div className={styles.step}>
                <div className={styles.stepNum}>2</div>
                <div className={styles.stepBody}>
                  <p className={styles.stepTitle}>Configurer la redirection de fin</p>
                  <p className={styles.stepDesc}>Dans votre bloc Debriefing sur MindCraft research, entrez l'URL de complétion Prolific (ex : <code>https://app.prolific.com/submissions/complete?cc=XXXXXXXX</code>) dans le champ "URL de redirection".</p>
                </div>
              </div>
              <div className={styles.step}>
                <div className={styles.stepNum}>3</div>
                <div className={styles.stepBody}>
                  <p className={styles.stepTitle}>Tester le flux</p>
                  <p className={styles.stepDesc}>Utilisez la fonction "Prévisualiser" (bouton en haut du builder) pour tester le parcours complet avant de lancer la collecte.</p>
                </div>
              </div>
            </div>
          </div>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>13.6 Intégration Amazon Mechanical Turk (MTurk)</h3>
            <p className={styles.p}>
              MTurk vérifie les participations grâce à un <strong>code de complétion</strong> que vous définissez pour le HIT et que la personne y reporte à la fin. Le <code>workerId</code> de MTurk n'est pas repris automatiquement.
            </p>
            <div className={styles.infoBox} style={{marginBottom:12}}>
              <strong>URL à indiquer dans votre HIT MTurk :</strong> votre lien de participation en ligne.<br/>
              <code style={{display:'block',marginTop:4,fontSize:12,wordBreak:'break-all'}}>
                {'https://www.mindcraft-research.fr/run/[studyId]'}
              </code>
            </div>
            <div className={styles.steps}>
              <div className={styles.step}>
                <div className={styles.stepNum}>1</div>
                <div className={styles.stepBody}>
                  <p className={styles.stepTitle}>Créer le HIT sur MTurk</p>
                  <p className={styles.stepDesc}>Dans Requester UI, créez un HIT de type "Survey Link" et collez l'URL ci-dessus.</p>
                </div>
              </div>
              <div className={styles.step}>
                <div className={styles.stepNum}>2</div>
                <div className={styles.stepBody}>
                  <p className={styles.stepTitle}>Afficher le code de complétion dans MindCraft research</p>
                  <p className={styles.stepDesc}>Dans le bloc <em>Message de fin</em>, écrivez le code de complétion du HIT dans le contenu, avec la consigne de le recopier. Par exemple : <em>« Merci ! Votre code de complétion est <strong>MC-4821</strong> : recopiez-le sur MTurk pour valider votre participation. »</em></p>
                </div>
              </div>
              <div className={styles.step}>
                <div className={styles.stepNum}>3</div>
                <div className={styles.stepBody}>
                  <p className={styles.stepTitle}>Vérification et approbation</p>
                  <p className={styles.stepDesc}>Les participants saisissent le code dans le HIT : approuvez les soumissions qui portent le bon code.</p>
                </div>
              </div>
            </div>
            <div className={styles.warnBox}>
              <strong>Attention :</strong> MTurk ne redirige pas automatiquement les participants à la fin de la tâche. Assurez-vous que le message de debriefing MindCraft research indique clairement au participant de retourner sur MTurk pour saisir son code.
            </div>
          </div>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>13.7 Intégration Foule Factory</h3>
            <p className={styles.p}>
              Foule Factory est un panel francophone (France / Belgique). La participation se vérifie avec le code de complétion fourni par Foule Factory. L'identifiant de la plateforme n'est pas repris automatiquement.
            </p>
            <div className={styles.infoBox} style={{marginBottom:12}}>
              <strong>URL à indiquer dans Foule Factory :</strong> votre lien de participation en ligne.<br/>
              <code style={{display:'block',marginTop:4,fontSize:12,wordBreak:'break-all'}}>
                {'https://www.mindcraft-research.fr/run/[studyId]'}
              </code>
            </div>
            <div className={styles.steps}>
              <div className={styles.step}>
                <div className={styles.stepNum}>1</div>
                <div className={styles.stepBody}>
                  <p className={styles.stepTitle}>Créer la mission sur Foule Factory</p>
                  <p className={styles.stepDesc}>Dans l'interface Foule Factory, créez une tâche de type "Sondage externe" et renseignez l'URL ci-dessus.</p>
                </div>
              </div>
              <div className={styles.step}>
                <div className={styles.stepNum}>2</div>
                <div className={styles.stepBody}>
                  <p className={styles.stepTitle}>Afficher le code de complétion</p>
                  <p className={styles.stepDesc}>Dans le bloc <em>Message de fin</em>, écrivez le code de complétion donné par Foule Factory. Si Foule Factory vous donne plutôt une adresse de complétion, collez-la dans le champ <em>« URL de redirection »</em> du Message de fin. Le participant valide ainsi sa participation et sa rémunération.</p>
                </div>
              </div>
            </div>
          </div>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>13.8 Recrutement direct</h3>
            <p className={styles.p}>
              Pour le recrutement par email, réseaux sociaux ou SONA (crédit-cours), utilisez le lien de participation en ligne de l'étude.
            </p>
            <div className={styles.infoBox}>
              <strong>Savoir d'où viennent vos participants.</strong> MindCraft research n'enregistre pas de source à partir du lien : un paramètre ajouté à l'URL (<code>?ref=email</code>, par exemple) est ignoré. Pour le savoir, ajoutez une question « Comment avez-vous connu cette étude ? ». Vous pourrez ensuite adapter la suite du parcours à cette réponse avec un bloc Logique.
            </div>
          </div>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>13.9 Passation en présentiel (poste partagé)</h3>
            <p className={styles.p}>
              Pour faire passer plusieurs participant·e·s <strong>à tour de rôle sur le même ordinateur</strong> (laboratoire, salle de test), utilisez le lien <em>« Passation en présentiel »</em> disponible dans le panneau <em>Lien participation</em>. Il ajoute le paramètre <code>?kiosk=1</code> à l'URL.
            </p>
            <div className={styles.infoBox}>
              <strong>Pourquoi un lien dédié ?</strong> Avec le lien de participation classique, l'identité du·de la participant·e est mémorisée dans le navigateur. Sur un poste partagé, la deuxième personne récupérerait alors la session de la première (même ordre de blocs, réponses déjà saisies). Le mode présentiel évite ce problème : <strong>chaque passation démarre avec une identité neuve</strong> — ordre des blocs randomisé et session indépendants.
            </div>
            <div className={styles.steps}>
              <div className={styles.step}>
                <div className={styles.stepNum}>1</div>
                <div className={styles.stepBody}><p className={styles.stepDesc}>Sur chaque poste, ouvrez le lien <em>« Passation en présentiel »</em> (l'étude doit être <em>En collecte</em>).</p></div>
              </div>
              <div className={styles.step}>
                <div className={styles.stepNum}>2</div>
                <div className={styles.stepBody}><p className={styles.stepDesc}>La personne réalise l'étude normalement.</p></div>
              </div>
              <div className={styles.step}>
                <div className={styles.stepNum}>3</div>
                <div className={styles.stepBody}><p className={styles.stepDesc}>À l'écran de fin, cliquez sur <strong>« Démarrer nouvelle passation »</strong> (une confirmation est demandée) pour préparer le poste pour la personne suivante.</p></div>
              </div>
            </div>
            <p className={styles.p}>
              Plusieurs postes peuvent être utilisés <strong>en parallèle</strong> sans interférence : chaque ordinateur génère ses propres identités, et l'allocation des conditions reste cohérente entre tous les postes.
            </p>
          </div>
        </section>

        {/* ── 14. CAHIER DE LABORATOIRE ── */}
        <section id="section-14" className={styles.section}>
          <h2 className={styles.sectionTitle}>
            <span className={styles.sectionIcon}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 4h12a2 2 0 0 1 2 2v14H6a2 2 0 0 1-2-2z"/><path d="M8 8h6M8 12h6M8 16h4"/></svg>
            </span>
            14. Cahier de laboratoire
          </h2>

          <EnBref>C'est le journal de bord de l'étude : vous y notez ce qui se passe, et MindCraft research y ajoute seule les événements importants. Comme sur un cahier papier, rien ne s'efface : une erreur se corrige par une nouvelle note. C'est utile pour un article, un comité d'éthique ou un DPO.</EnBref>

          <Capture fichier="demo-cahier-de-labo" alt="Onglet Cahier de labo de l'étude de démonstration">
            L'onglet Cahier de labo, ici dans l'<a href="#etude-demo" className={styles.link}>étude de démonstration</a> : la zone pour écrire une entrée, les filtres par type, puis les entrées datées et signées.
          </Capture>

          <p className={styles.p}>
            L'onglet <strong>« Cahier de labo »</strong> de chaque étude sert à consigner tout ce qui se passe pendant l'étude : le déroulé des passations, les incidents, les décisions, les écarts au protocole. Chaque entrée est <strong>datée et signée</strong> (nom de l'auteur, date et heure du serveur).
          </p>

          <table className={styles.table}>
            <thead>
              <tr><th>Type</th><th>À quoi il sert</th><th>Exemple</th></tr>
            </thead>
            <tbody>
              <tr><td><strong>Passation</strong></td><td>Déroulé d'une séance</td><td>TD groupe 2, salle B12 : 28 étudiants, aucun incident.</td></tr>
              <tr><td><strong>Écart</strong></td><td>Écart au protocole ou au préenregistrement, et sa raison</td><td>Collecte prolongée d'une semaine faute de participants.</td></tr>
              <tr><td><strong>Décision</strong></td><td>Décision prise en cours d'étude</td><td>Exclusion de P12 : a répondu au hasard (signalé par l'étudiant).</td></tr>
              <tr><td><strong>Incident</strong></td><td>Problème rencontré</td><td>Coupure wifi en amphi, 6 passations interrompues.</td></tr>
              <tr><td><strong>Note</strong></td><td>Toute autre remarque</td><td>Pilote : consigne de la tâche jugée ambiguë, reformulée.</td></tr>
            </tbody>
          </table>
          <p className={styles.p}>
            Le champ <em>« Participants concernés »</em> (facultatif) rattache une entrée à un ou plusieurs identifiants de participants, tels qu'ils apparaissent dans l'export (<code>participantId</code>).
          </p>

          <h3 className={styles.subsectionTitle}>Entrées automatiques</h3>
          <p className={styles.p}>MindCraft research ajoute elle-même une entrée, signée par la personne qui a fait l'action, quand :</p>
          <ul style={{ margin: '6px 0 12px', paddingLeft: 18, fontSize: 14, lineHeight: 1.8 }}>
            <li>le <strong>statut</strong> de l'étude change (par ex. Brouillon → En collecte) ;</li>
            <li>la <strong>structure de l'étude est modifiée pendant la collecte</strong> (blocs, questions) — une entrée au plus par demi-heure, la version de l'étude étant indiquée ; les participants déjà passés ont vu la version précédente ;</li>
            <li>les <strong>données sont réinitialisées</strong>, avec le nombre de sessions supprimées, ou les <strong>données d'un participant</strong> sont effacées ;</li>
            <li>l'étude a été créée par un <strong>import</strong>, ou son <strong>lien d'aperçu</strong> est remplacé ;</li>
            <li>la <strong>vérification des réponses libres</strong> est déclarée terminée, avec le nombre de réponses, de passages masqués et de passages encore signalés, sans citer aucun passage (voir <a href="#verifier-reponses-libres" className={styles.link}>section 15</a>) ;</li>
            <li>les <strong>réponses d'origine</strong> sont exportées sans les masques ;</li>
            <li>l'<strong>objectif</strong> de participants ou le <strong>délai d'abandon</strong> est modifié (onglet Design) ;</li>
            <li>la <strong>collecte démarre</strong> : la version de l'étude vue par le premier participant est enregistrée (voir ci-dessous) ;</li>
            <li>le <strong>préenregistrement est verrouillé</strong> (avec un bouton pour télécharger son PDF), reçoit un <strong>amendement</strong> ou est <strong>retiré</strong> (voir section 2) ;</li>
            <li>un <strong>paquet de dépôt</strong> est téléchargé (onglet Open Science) : fichiers, identifiants remplacés ou non, participants exclus et leurs raisons (voir section 16).</li>
          </ul>

          <h3 className={styles.subsectionTitle}>Version de l'étude enregistrée au premier participant</h3>
          <p className={styles.p}>
            À l'arrivée du <strong>premier participant</strong> de la collecte, MindCraft research conserve automatiquement une <strong>copie complète de l'étude</strong> (blocs, questions, consignes, choix, conditions) avec son <strong>empreinte</strong>, un code unique calculé à partir du matériel : si un seul mot change, l'empreinte change. Le cahier l'indique (« Collecte lancée : version de l'étude enregistrée au premier participant… ») avec deux boutons : <em>Codebook de cette version (PDF)</em> et <em>Structure de cette version (JSON)</em>. Cette version reste téléchargeable même si l'étude est modifiée ensuite : c'est la preuve du matériel vu par les participants au lancement.
          </p>
          <p className={styles.p}>
            <strong>Tester en conditions réelles avant de lancer.</strong> Vous pouvez passer l'étude « En collecte » pour la tester avec le vrai lien : vos sessions de test enregistrent une première version. Réinitialisez ensuite les données (bouton <em>« Réinitialiser les données »</em>) : le prochain participant — le premier vrai — enregistre une nouvelle version, qui devient la référence. Les versions enregistrées pendant les tests restent visibles dans le cahier, avant l'entrée de réinitialisation.
          </p>
          <p className={styles.p}>
            L'empreinte est aussi imprimée dans chaque codebook : deux codebooks de même empreinte décrivent exactement le même matériel. Elle ne dépend ni du nom de l'étude, ni de son statut, ni de l'objectif de participants ou du délai d'abandon.
          </p>
          <p className={styles.p}>
            <strong>Étude déjà en collecte avant cette fonctionnalité.</strong> La version est enregistrée à l'arrivée du prochain participant, et indiquée comme telle : « Version de l'étude enregistrée en cours de collecte, après N participants… ». Il reflète le matériel à ce moment-là, pas forcément celui vu par les premiers participants.
          </p>

          <h3 className={styles.subsectionTitle}>Une entrée ne se modifie pas</h3>
          <p className={styles.p}>
            Comme dans un cahier de laboratoire papier, une entrée ne peut <strong>ni être modifiée ni être supprimée</strong>. En cas d'erreur, cliquez sur <em>« Corriger »</em> : votre correction, datée et signée, s'affiche dans le même bloc, sous l'entrée d'origine ; celle-ci reste visible, marquée « Corrigée ». Sur une entrée automatique, le bouton s'appelle <em>« Commenter »</em>. Le PDF présente les corrections de la même façon.
          </p>

          <h3 className={styles.subsectionTitle}>Qui peut écrire, export</h3>
          <p className={styles.p}>
            Le cahier est visible par tous les collaborateurs du projet ; seuls le <strong>propriétaire</strong> et les <strong>éditeurs</strong> peuvent y écrire. Le bouton <em>« Exporter en PDF »</em> produit le cahier complet, dans l'ordre chronologique, chaque correction sous l'entrée qu'elle corrige — à joindre à un article, au dépôt des données ou à un dossier de comité d'éthique. Dans le PDF, quelques symboles absents de la police (flèches, ≥, emoji) sont remplacés par un équivalent (<code>-&gt;</code>, <code>&gt;=</code>, <code>?</code>).
          </p>

          <div className={styles.infoBox}>
            <strong>Études en cours.</strong> Le cahier démarre vide : les événements antérieurs à son arrivée ne sont pas reconstitués. Les entrées automatiques ne bloquent jamais l'action qui les déclenche.
          </div>
        </section>

        {/* ── 15. EXPORT DE DONNÉES ── */}
        <section id="section-15" className={styles.section}>
          <h2 className={styles.sectionTitle}>
            <span className={styles.sectionIcon}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z"/></svg>
            </span>
            15. Export des données
          </h2>

          <EnBref>L'onglet Export permet de télécharger vos données à tout moment. Le plus souvent, il vous faut le <strong>CSV Questionnaires</strong> ou le fichier <strong>Excel</strong>. Avant de partager un fichier, <a href="#verifier-reponses-libres" className={styles.link}>vérifiez les réponses libres</a> : un participant a pu y écrire un nom.</EnBref>

          <Capture fichier="demo-export" alt="Onglet Export de l'étude de démonstration">
            L'onglet Export, ici dans l'<a href="#etude-demo" className={styles.link}>étude de démonstration</a> : les options en haut, la vérification des réponses libres, puis un encadré par format de fichier.
          </Capture>

          <p className={styles.p}>
            Les données collectées sont accessibles depuis l'onglet "Export" du builder. Neuf exports sont proposés, couvrant à la fois les <strong>données collectées</strong> et la <strong>structure de l'étude</strong> (data portability).
          </p>
          <p className={styles.p}>L'onglet range ces fichiers selon ce que vous voulez obtenir :</p>
          <ul className={styles.list}>
            <li><strong>Les réponses aux questionnaires</strong> : le CSV Questionnaires.</li>
            <li><strong>Les résultats des tâches</strong> : les temps de réaction des tâches MindCraft research, les tâches externes et leurs marqueurs.</li>
            <li><strong>Tout dans un seul fichier</strong> : le classeur Excel ou son équivalent au format ouvert (ODS).</li>
            <li><strong>Pour documenter, archiver ou réutiliser l'étude</strong> : le codebook et la structure de l'étude.</li>
          </ul>
          <p className={styles.p}>
            La case « Uniquement les participants ayant terminé » est toujours visible. Les trois autres options décrites ci-dessous se trouvent sous <em>« Options avancées »</em>.
          </p>
          <p className={styles.p}>
            <strong>Uniquement les participants ayant terminé.</strong> En haut de l'onglet, cette case s'applique à tous les exports de données (CSV, Excel, ODS, codebook) : les participants en cours ou abandonnés en sont exclus, avec toutes leurs réponses. Décochée par défaut (tout le monde est exporté, avec la colonne <code>status</code>). À côté, un compteur indique combien de participants sont terminés, en cours et abandonnés.
          </p>
          <p className={styles.p}>
            <strong>Inclure la version de l'étude.</strong> Case décochée par défaut. Cochée, elle ajoute une colonne <code>version_etude</code> aux mêmes exports : le numéro de version de l'étude que chaque participant a passée. Utile si l'étude a été modifiée pendant la collecte, pour savoir qui a vu quelle version (le cahier de laboratoire indique quand l'étude a été modifiée).
          </p>
          <p className={styles.p}>
            <strong>Inclure le type d'appareil.</strong> Case décochée par défaut. Cochée, elle ajoute une colonne <code>appareil</code> (<code>ordinateur</code>, <code>mobile</code> ou <code>tablette</code>) au CSV questionnaires et à l'onglet Sessions des exports Excel / ODS — utile pour repérer les passations sur téléphone d'une étude prévue sur ordinateur. Le type est déduit du navigateur du participant ; la détection n'est <strong>pas fiable à 100 %</strong> (certains iPad se présentent comme des ordinateurs, un navigateur peut déclarer un autre appareil) : à utiliser comme indication. Seul ce type est conservé, pas le texte complet d'identification du navigateur.
          </p>
          <p className={styles.p}>
            <strong>Protéger les CSV pour Excel.</strong> Case décochée par défaut. Excel peut lire comme une formule une réponse qui commence par <code>=</code>, <code>+</code>, <code>-</code> ou <code>@</code>. Cochée, l'option ajoute une apostrophe devant ces réponses pour qu'elles restent du texte. Laissez-la décochée si vous analysez le fichier dans R ou Python.
          </p>
          <div className={styles.tipBox}>
            <strong>Quel fichier choisir ?</strong> Pour ouvrir vos réponses dans un tableur : <em>Excel</em> ou <em>ODS</em>. Pour R, Python, SPSS ou jamovi : <em>CSV Questionnaires</em>, et <em>CSV Temps de réaction</em> si vous avez une tâche. Pour décrire vos variables : le <em>Codebook</em>. Pour sauvegarder ou partager le protocole, sans aucune réponse : <em>Structure + fichiers</em>.
          </div>

          <table className={styles.table}>
            <thead>
              <tr><th>Format</th><th>Contenu</th><th>Compatible avec</th></tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>CSV — Questionnaires</strong></td>
                <td>Format <em>wide</em> : un participant par ligne, une colonne par question. Inclut les conditions expérimentales. Deux options au téléchargement : <strong>le temps par page</strong> (heure d'arrivée sur chaque bloc) et <strong>le temps de réponse par question</strong> (colonnes <code>rt_&lt;code&gt;</code> : délai en ms entre l'affichage de la page et la dernière modification de la réponse — vide pour les données antérieures à cette mesure).</td>
                <td>Excel, R, Python (pandas), SPSS, jamovi</td>
              </tr>
              <tr>
                <td><strong>CSV — Temps de réaction</strong></td>
                <td>Un essai par ligne : stimulus, touche, TR (ms), correct, <strong>phase</strong> (TRAINING / TEST), nom de phase. Inclut les conditions. La colonne <code>phase</code> permet de filtrer ou exclure les essais d'entraînement (par exemple pour identifier des participants n'ayant pas compris la consigne).</td>
                <td>R, Python, SPSS pour calculs de D-scores, d', RT moyens</td>
              </tr>
              <tr>
                <td><strong>CSV — Tâches externes</strong></td>
                <td>Résultats des tâches externes embarquées : un essai par ligne avec toutes les colonnes spécifiques de la tâche.</td>
                <td>R, Python, Excel</td>
              </tr>
              <tr>
                <td><strong>CSV — Marqueurs des tâches externes</strong></td>
                <td>Marqueurs envoyés par les tâches externes, enregistrés au fil de la tâche : un marqueur par ligne, horodaté, avec ses données d'essai. Disponible aussi pour une tâche interrompue (colonne <code>partial</code> = 1).</td>
                <td>R, Python, Excel</td>
              </tr>
              <tr>
                <td><strong>Excel (.xlsx)</strong></td>
                <td>Classeur complet avec onglets : Sessions, Questions, Essais RT et, s'il y en a, Tâches externes et Marqueurs des tâches externes. Format Microsoft.</td>
                <td>Microsoft Excel, LibreOffice Calc</td>
              </tr>
              <tr>
                <td><strong>Tableur ouvert (.ods)</strong></td>
                <td>Mêmes données qu'Excel, au format ouvert OpenDocument (ISO 26300). À privilégier pour l'archivage et la science ouverte.</td>
                <td>LibreOffice Calc, OnlyOffice, Excel récent, Google Sheets</td>
              </tr>
              <tr>
                <td><strong>Codebook (PDF)</strong></td>
                <td>Dictionnaire de toutes les variables : codes, libellés, types, modalités, design expérimental.</td>
                <td>Documentation de l'étude, dépôt open data</td>
              </tr>
              <tr>
                <td><strong>Structure JSON</strong></td>
                <td>Sauvegarde complète du design (blocs, questions, séquences, métadonnées Open Science). <strong>Aucune donnée participant</strong>. Réimportable dans MindCraft research ; format documenté, réutilisable pour migrer vers une autre plateforme.</td>
                <td>Archivage, migration, partage de protocole, dépôt dans un entrepôt de données (Recherche Data Gouv, Zenodo…)</td>
              </tr>
              <tr>
                <td><strong>Structure + fichiers (.zip)</strong></td>
                <td>La structure JSON, avec les images, sons et vidéos des tâches et des questions. <strong>Aucune donnée participant</strong>. Réimportable tel quel.</td>
                <td>Recréer l'étude à l'identique (autre projet, autre instance MindCraft research), partage complet du matériel</td>
              </tr>
            </tbody>
          </table>

          <div className={styles.subsection} id="verifier-reponses-libres">
            <h3 className={styles.subsectionTitle}>Vérifier les réponses libres (anonymisation)</h3>
            <p className={styles.p}>
              Un participant peut écrire un nom, une adresse e-mail ou le nom de son employeur dans une réponse libre. Avant de partager vos données, le bouton <strong>« Vérifier les réponses »</strong> de l'onglet Export vous aide à les relire et à masquer ces passages : <em>« Paul Durand »</em> devient <em>« [NOM] »</em> dans les fichiers exportés.
            </p>
            <ol className={styles.list}>
              <li><strong>Relisez.</strong> Toutes les réponses libres s'affichent. Les passages qui pourraient identifier quelqu'un (e-mail, téléphone, date, numéro, nom propre) sont surlignés en jaune.</li>
              <li><strong>Masquez.</strong> Cliquez sur un passage surligné, ou sélectionnez n'importe quel passage à la souris. Choisissez une étiquette (<code>[NOM]</code>, <code>[LIEU]</code>, <code>[EMAIL]</code>…), puis <em>Masquer</em> pour cette réponse ou <em>Masquer partout</em> pour toutes les réponses déjà reçues qui le contiennent comme mot entier (« Marie » ne touche pas « Mariette »), quelle que soit l'écriture (<em>« paul durand »</em> compris).</li>
              <li><strong>Annulez si besoin.</strong> Un clic sur une étiquette retire le masque.</li>
              <li><strong>Terminez.</strong> <em>« J'ai terminé la vérification »</em> note dans le cahier de labo le nombre de réponses, de passages masqués et de passages encore signalés, sans citer aucun passage.</li>
            </ol>
            <div className={styles.warnBox}>
              <strong>Ce que l'outil ne fait pas :</strong>
              <ul style={{ marginTop: 6, marginBottom: 0 }}>
                <li><strong>Il ne repère pas tout.</strong> Un nom écrit en minuscules, ou un prénom seul en début de phrase, n'est pas surligné. Il ne remplace pas votre relecture.</li>
                <li><strong>Il ne couvre pas les réponses à venir.</strong> Si la collecte continue, revenez vérifier les nouvelles réponses avant d'exporter.</li>
                <li><strong>Il ne masque que les réponses aux questions.</strong> Les résultats de tâches externes et les essais ne sont pas masqués : vérifiez-les s'ils contiennent du texte libre.</li>
              </ul>
            </div>
            <p className={styles.p}>
              <strong>La réponse d'origine reste sur le serveur.</strong> Les masques s'appliquent aux réponses aux questions dans le CSV Questionnaires, Excel, ODS et le paquet de dépôt. Le propriétaire du projet peut exporter les réponses d'origine en cochant <em>« Exporter les réponses d'origine (non masquées) »</em> : chaque export de ce type est noté dans le cahier de labo. Les éditeurs peuvent relire les réponses, masquer et retirer des masques.
            </p>
          </div>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>Structure du fichier CSV questionnaires</h3>
            <p className={styles.p}>
              Format <em>wide</em> : <strong>une ligne par participant</strong>, y compris les passations en cours ou abandonnées sans aucune réponse enregistrée (sauf si la case « Uniquement les participants ayant terminé » est cochée), colonnes dans l'ordre ci-dessous. Les colonnes marquées « option » n'apparaissent que si la case correspondante est cochée dans l'onglet Export ; les colonnes marquées « si » n'apparaissent que si l'étude s'y prête.
            </p>
            <table className={styles.table}>
              <thead>
                <tr><th>Colonne</th><th>Description</th><th>Exemple</th></tr>
              </thead>
              <tbody>
                <tr><td><code>participantId</code></td><td>Identifiant aléatoire du participant (ou identifiant de la plateforme de recrutement)</td><td>3f2a…-…, ID Prolific</td></tr>
                <tr><td><code>status</code></td><td>Statut de la passation (voir ci-dessous)</td><td>COMPLETED</td></tr>
                <tr><td><code>allocatedAt</code></td><td>Ouverture de la page MindCraft research par le participant : création de la session et attribution de la condition</td><td>2026-04-05T14:19:58Z</td></tr>
                <tr><td><code>startedAt</code></td><td>Affichage de la première page du questionnaire, juste après <code>allocatedAt</code>. Enregistré une seule fois : si le participant quitte la page puis revient, il retrouve la même session (même identifiant) et <code>startedAt</code> ne change pas</td><td>2026-04-05T14:19:58Z</td></tr>
                <tr><td><code>completedAt</code></td><td>Arrivée sur le Message de fin, ou fin du dernier bloc s'il n'y en a pas (vide si non terminée)</td><td>2026-04-05T14:38:47Z</td></tr>
                <tr><td><code>duration_sec</code></td><td><code>completedAt</code> − <code>startedAt</code>, en secondes : temps écoulé sur le questionnaire, pauses comprises (vide si non terminée)</td><td>1129</td></tr>
                <tr><td><code>lang</code></td><td><em>Si étude multilingue</em> — langue de passation</td><td>fr, en</td></tr>
                <tr><td><code>appareil</code></td><td><em>Option « Inclure le type d'appareil »</em> — ordinateur, mobile ou tablette (indicatif)</td><td>ordinateur</td></tr>
                <tr><td><code>version_etude</code></td><td><em>Option « Inclure la version de l'étude »</em> — version de l'étude vue par le participant (vide pour les participants antérieurs à cette mesure)</td><td>12</td></tr>
                <tr><td><code>condition_&lt;facteur&gt;</code></td><td><em>Si design expérimental</em> — une colonne par facteur, code du niveau attribué</td><td>condition_cadrage = GAIN</td></tr>
                <tr><td><code>ordre_blocs</code>, <code>pos_&lt;bloc&gt;</code></td><td><em>Si l'ordre des blocs varie</em> — voir l'encadré « Ordre de présentation » ci-dessous</td><td>Bloc A &gt; Bloc B</td></tr>
                <tr><td><code>&lt;code question&gt;</code></td><td>Une colonne par question, dans l'ordre de l'étude ; matrices éclatées par item (<code>BFI_item1</code>…). Si un même code existe dans plusieurs blocs, il est préfixé par le nom du bloc</td><td>Q1 = 3</td></tr>
                <tr><td><code>time_block_&lt;n&gt;_&lt;bloc&gt;</code></td><td><em>Option « Inclure le temps par page »</em> — heure d'arrivée sur chaque bloc</td><td>2026-04-05T14:22:41Z</td></tr>
                <tr><td><code>rt_&lt;code question&gt;</code></td><td><em>Option « Inclure le temps de réponse par question »</em> — délai en ms entre l'affichage de la page et la dernière modification de la réponse</td><td>4210</td></tr>
                <tr><td><code>redemarrages</code></td><td>Toujours présente, en avant-dernière colonne — nombre de fois où le participant a recommencé l'étude depuis le début (page rechargée, lien rouvert dans le même navigateur). 0 = passation d'une traite ; vide si aucune page n'a été affichée. Voir l'encadré « Redémarrages » ci-dessous</td><td>0</td></tr>
                <tr><td><code>redemarrage_blocs</code></td><td>Toujours présente, après <code>redemarrages</code> — bloc où a eu lieu chaque redémarrage : le dernier bloc affiché avant le retour au début (plusieurs blocs séparés par « | »). Vide pour une passation d'une traite. Utile pour garder les redémarrages faits dès le début et repérer ceux faits en cours d'étude</td><td>Consentement</td></tr>
              </tbody>
            </table>
            <p className={styles.p}>
              <strong>Valeurs de <code>status</code> :</strong>
            </p>
            <ul style={{ margin: '0 0 12px 0', paddingLeft: 18, fontSize: 14, lineHeight: 1.8 }}>
              <li><code>ALLOCATED</code> — lien ouvert, passation pas encore commencée.</li>
              <li><code>IN_PROGRESS</code> — passation commencée, pas encore terminée.</li>
              <li><code>COMPLETED</code> — passation terminée : arrivée sur le Message de fin (même sans cliquer sur son bouton), ou dernier bloc passé s'il n'y a pas de Message de fin.</li>
              <li><code>ABANDONED</code> — refus du consentement, ou délai d'abandon dépassé (onglet Design, §13.3). Les réponses déjà données restent dans l'export.</li>
            </ul>
            <p className={styles.p}>
              L'onglet <em>Sessions</em> des exports Excel / ODS reprend les mêmes colonnes de participant (jusqu'à <code>pos_&lt;bloc&gt;</code>, puis <code>redemarrages</code> et <code>redemarrage_blocs</code>), avec une ligne par session — y compris les participants n'ayant répondu à aucune question. Les réponses figurent dans l'onglet <em>Questions</em>.
            </p>
            <p className={styles.p}>
              <strong>Redémarrages :</strong> un participant qui recharge la page (ou rouvre le lien dans le même navigateur) garde son identifiant et sa condition, mais recommence l'étude depuis le début. Ses premières réponses sont conservées : ce sont elles qui figurent dans le fichier. Les questions qu'il n'a atteintes qu'après le redémarrage ont été vues après un premier passage partiel, et une tâche refaite figure deux fois dans le fichier des essais. La colonne <code>redemarrages</code> permet de repérer ces passations : signalez-les dans votre article, ou faites l'analyse avec et sans elles.
            </p>
            <div className={styles.tipBox}>
              <strong>Temps passé par page (optionnel) :</strong> dans l'onglet Export, la case <em>« Inclure le temps par page »</em> ajoute une colonne <code>time_block_&lt;n&gt;_&lt;nom du bloc&gt;</code> par bloc, contenant l'<strong>heure d'arrivée</strong> du participant sur ce bloc. Le temps passé sur un bloc est la différence entre l'arrivée sur ce bloc et l'arrivée sur le bloc suivant (ou <code>completedAt</code> pour le dernier). Utile pour repérer les abandons silencieux, les participants qui « speed-runnent », ou calculer un temps médian par section.
            </div>

            <div className={styles.tipBox}>
              <strong>Durées MindCraft research et durées de la plateforme de recrutement :</strong> si vous recrutez via un panel en ligne (Prolific, CloudResearch, Foule Factory…), sa durée de passation ne mesure pas la même chose que celle de MindCraft research. Par exemple, Prolific compte à partir du clic sur « Start » sur Prolific, jusqu'au retour du participant avec son code de complétion. MindCraft research compte à partir de l'affichage de la première page du questionnaire (<code>startedAt</code>), jusqu'à l'arrivée sur le Message de fin (<code>completedAt</code>). Le temps passé avant d'ouvrir le lien, ou après la fin du questionnaire, est donc compté par le panel mais pas par MindCraft research : la durée du panel est souvent plus longue de quelques minutes. Pour un critère d'exclusion sur la vitesse de réponse, utilisez <code>duration_sec</code> ou les colonnes <code>time_block_…</code> : elles ne comptent que le temps écoulé dans MindCraft research. Elles incluent les pauses : un participant qui quitte la page puis revient aura une durée plus longue.
            </div>

            <div className={styles.tipBox}>
              <strong>Ordre de présentation des blocs (effets d'ordre) :</strong> quand des blocs voient leur ordre <em>varier d'un·e participant·e à l'autre</em> — blocs en groupe de randomisation, ou blocs rattachés à un facteur <em>intra-sujet</em> (within, contrebalancé) — l'export ajoute automatiquement :
              <ul style={{ marginTop: 6, marginBottom: 6 }}>
                <li><code>ordre_blocs</code> : la séquence vue par le·la participant·e, sous forme lisible (ex&nbsp;: <code>Robot AMR &gt; Quadrupède &gt; Bras</code>).</li>
                <li><code>pos_&lt;nom_du_bloc&gt;</code> : une colonne par bloc concerné, donnant sa <strong>position</strong> (1, 2, 3…) dans le parcours. Directement utilisable comme covariable pour tester un effet d'ordre dans R, SPSS, jamovi, etc.</li>
              </ul>
              Les blocs rattachés à un facteur <em>inter-sujets</em> (between) ne génèrent pas de colonne de position&nbsp;: l'information pertinente y est «&nbsp;quelle condition&nbsp;», déjà fournie par les colonnes <code>condition_&lt;facteur&gt;</code>. Pour un bloc non présenté à un·e participant·e (condition non assignée), la colonne de position reste vide.
            </div>
          </div>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>CSV / Excel Questionnaire</h3>
            <p className={styles.p}>
              Format <em>wide</em>{'\u00a0'}: une ligne par participant, une colonne par question. Les questions de type <strong>Matrice</strong>, <strong>Diff{'\u00e9'}rentiel s{'\u00e9'}mantique</strong> et <strong>Side-by-side</strong> sont automatiquement {'\u00e9'}clat{'\u00e9'}es en colonnes individuelles par item (ex{'\u00a0'}: <code>BFI_item1</code>, <code>BFI_item2</code>).
            </p>
            <div className={styles.infoBox}>
              <strong>Items invers{'\u00e9'}s :</strong> les items marqu{'\u00e9'}s {'\u00ab'}{'\u00a0'}Invers{'\u00e9'} (R){'\u00a0'}{'\u00bb'} dans la matrice donnent lieu {'\u00e0'} <strong>deux colonnes</strong> dans l'export :
              <ul style={{ marginTop: 6, marginBottom: 0 }}>
                <li><code>BFI_item3</code> : la <strong>valeur brute</strong> (telle que cliqu{'\u00e9'}e par le participant)</li>
                <li><code>BFI_item3_R</code> : la <strong>valeur recod{'\u00e9'}e</strong> (1{'\u2194'}5, 2{'\u2194'}4, 3=3, etc. selon l'{'\u00e9'}chelle)</li>
              </ul>
              Cela permet de v{'\u00e9'}rifier la donn{'\u00e9'}e brute tout en utilisant directement la valeur recod{'\u00e9'}e dans les analyses, sans avoir {'\u00e0'} la calculer manuellement.
            </div>
          </div>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>CSV Essais (tâche comportementale)</h3>
            <p className={styles.p}>
              Exporte les données des blocs de type Tâche. Une ligne par essai, avec les colonnes : participantId, conditions, blockId, phase, phaseName, trialIndex, stimulusFile, stimulusCategory, keyPressed (touche), correct, rtMs (temps de réaction en ms), response, expected (réponse attendue), feedbackShown (feedback affiché).
              Ce format est directement exploitable pour le calcul de D-scores (IAT), d' (détection de signal) ou d'autres métriques comportementales.
            </p>
          </div>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>Codebook PDF</h3>
            <p className={styles.p}>
              Le codebook est un document PDF généré automatiquement qui décrit chaque variable de l'étude : code de la question, libellé, type, modalités de réponse et valeurs possibles.
              Ce document est utile pour accompagner un dépôt de données ouvertes dans un entrepôt de données (par exemple Recherche Data Gouv) ou pour la documentation interne du projet.
            </p>
          </div>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>Structure JSON (data portability)</h3>
            <p className={styles.p}>
              L'export JSON sauvegarde la <strong>structure complète</strong> de votre étude : tous les blocs (welcome, instruction, question, stimulus, logique, debriefing), les questions avec leurs options et conditions, les séquences d'essais expérimentaux, le design factoriel, et les métadonnées Open Science. <strong>Aucune donnée participant</strong> n'est incluse — c'est uniquement le « plan » de l'étude.
            </p>
            <p className={styles.p}>
              Ce format permet trois usages clés :
            </p>
            <ul className={styles.list}>
              <li><strong>Archivage scientifique</strong> — joindre le JSON au dépôt de votre projet dans un entrepôt de données (par exemple Recherche Data Gouv) pour que toute personne puisse reconstituer l'étude exactement comme vous l'avez conçue.</li>
              <li><strong>Migration</strong> — réimporter l'étude dans MindCraft research (autre projet, autre instance), ou la reconstruire sur une autre plateforme (PsychoPy, jsPsych, lab.js…) à partir d'une description exacte et documentée.</li>
              <li><strong>Partage de protocole</strong> — envoyer un fichier JSON à un collaborateur ou un reviewer, plus précis qu'une description textuelle.</li>
            </ul>
            <div className={styles.tipBox}>
              <strong>Reproductibilité :</strong> le JSON est versionné (champ <code>schemaVersion</code>) et documenté dans le dépôt source du projet (<code>docs/json-export-format.md</code>). Un exemple complet est fourni dans <code>examples/</code>.
            </div>
            <p className={styles.p}>
              Le JSON ne contient pas les fichiers eux-mêmes (images, sons, vidéos). Pour les emporter, utilisez <strong>Structure + fichiers (.zip)</strong> : la même structure, plus un dossier <code>stimulus/</code> (fichiers des tâches) et un dossier <code>medias/</code> (médias des questions et des textes).
            </p>
            <p className={styles.p}>
              Pour recréer une étude à partir de ces fichiers (ou d'un questionnaire LimeSurvey) : <a href="#importer-une-etude" className={styles.link}>« Importer une étude », section 1.3</a>.
            </p>
          </div>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>Citer MindCraft research après l'export</h3>
            <p className={styles.p}>
              En bas de l'onglet Export, un <strong>bandeau « Pensez à citer MindCraft research »</strong> rappelle qu'il convient de citer la plateforme dans toute publication, mémoire ou rapport exploitant les données collectées. Le bouton « Obtenir la citation » ouvre une fenêtre proposant trois formats : <strong>APA</strong> (texte courant), <strong>BibTeX</strong> (LaTeX), <strong>RIS</strong> (Zotero / EndNote / Mendeley). Voir la section 17 ci-dessous pour le détail.
            </p>
          </div>
        </section>

        {/* ── 16. OPEN SCIENCE ── */}
        <section id="section-16" className={styles.section}>
          <h2 className={styles.sectionTitle}>
            <span className={styles.sectionIcon}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 14.5v-9l6 4.5-6 4.5z"/></svg>
            </span>
            16. Open Science
          </h2>

          <EnBref>Cet onglet sert à décrire votre étude et à préparer le dépôt de vos données dans un entrepôt, pour que d'autres puissent les comprendre et les réutiliser. MindCraft research prépare une archive, mais ne dépose rien à votre place. Des données ouvertes doivent être anonymes.</EnBref>

          <p className={styles.p}>
            L'onglet « Open Science » décrit l'étude et ses données. Ces informations figurent dans le codebook et servent à préparer le dépôt dans un entrepôt de données : elles correspondent à ce que demandent Recherche Data Gouv, Nakala ou Zenodo, et à ce dont un autre chercheur a besoin pour comprendre et réutiliser vos données. Tous les champs sont facultatifs ; chacun a une courte aide.
          </p>
          <p className={styles.p}>
            <strong>Propositions de MindCraft research.</strong> Quand une valeur peut être déduite de l'étude, MindCraft research la propose sous le champ : auteurs (ceux du préenregistrement, s'il y en a), e-mail de contact (celui de votre compte ; le nom est à saisir), discipline (d'après votre profil), licence CC-BY 4.0, période de collecte (premier participant ; la fin seulement une fois l'étude archivée), effectif (ayant terminé, ayant commencé, exclus), recrutement (part des participants venus de Prolific, langues de passation) et anonymisation (ce que MindCraft research enregistre réellement sur les participants). Rien n'est rempli sans votre accord : cliquez sur « Utiliser » sous un champ, ou sur « Utiliser les propositions dans les champs vides », puis modifiez librement.
          </p>

          <table className={styles.table}>
            <thead>
              <tr><th>Champ</th><th>Description</th><th>Exemple</th></tr>
            </thead>
            <tbody>
              <tr><td><strong>Titre du projet</strong></td><td>Nom du projet de recherche global</td><td>Attitudes implicites et comportement prosocial</td></tr>
              <tr><td><strong>Description du projet</strong></td><td>Résumé du projet</td><td>Série d'études sur les biais implicites...</td></tr>
              <tr><td><strong>DOI du projet</strong></td><td>Identifiant numérique (DOI) du dépôt du projet dans un entrepôt de données</td><td>https://doi.org/10.57745/ABC123</td></tr>
              <tr><td><strong>N° d'avis éthique</strong></td><td>Avis du comité d'éthique (CER / CPP), pour le projet et, s'il diffère, pour l'étude</td><td>CER-2024-001</td></tr>
              <tr><td><strong>Auteurs</strong></td><td>Personnes à créditer pour le jeu de données, dans l'ordre de citation : nom, affiliation, ORCID (facultatif)</td><td>Dupont Marie (Université de Rennes)</td></tr>
              <tr><td><strong>Contact</strong></td><td>Personne à contacter pour toute question sur les données (demandé par Recherche Data Gouv)</td><td>Marie Dupont, marie.dupont@univ.fr</td></tr>
              <tr><td><strong>Discipline</strong></td><td>En toutes lettres</td><td>Psychologie sociale</td></tr>
              <tr><td><strong>Licence des données</strong></td><td>Ce que les autres ont le droit de faire des données. CC-BY 4.0 (citer les auteurs) est la plus courante ; Licence Ouverte 2.0 (Etalab), CC0, CC-BY-SA et CC-BY-NC sont aussi proposées</td><td>CC-BY 4.0</td></tr>
              <tr><td><strong>Accès aux fichiers</strong></td><td>Ouvert, sous embargo jusqu'à une date, ou sur demande (avec les conditions)</td><td>Embargo jusqu'au 01/06/2027</td></tr>
              <tr><td><strong>Période de collecte</strong></td><td>Du premier au dernier participant</td><td>03/10/2026 – 28/11/2026</td></tr>
              <tr><td><strong>Participants</strong></td><td>Effectif des données, et exclusions avec leur raison</td><td>120 participants ; 4 exclus (consignes non respectées)</td></tr>
              <tr><td><strong>Population et recrutement</strong></td><td>Qui sont les participants et comment ils ont été recrutés</td><td>Étudiants de L1, recrutés en TD et via Prolific</td></tr>
              <tr><td><strong>Anonymisation</strong></td><td>Comment les données ont été rendues anonymes avant le dépôt</td><td>Identifiants remplacés par des numéros ; réponses libres relues</td></tr>
              <tr><td><strong>Financement</strong></td><td>Organisme et numéro du contrat</td><td>Agence nationale de la recherche, ANR-24-CE28-0001</td></tr>
              <tr><td><strong>Publication associée</strong></td><td>DOI de l'article ou de la prépublication qui utilise les données (à ajouter plus tard)</td><td>https://doi.org/10.31234/…</td></tr>
              <tr><td><strong>Matériel en ligne</strong></td><td>Lien vers le matériel partagé (entrepôt de données, GitHub)</td><td>https://github.com/user/repo</td></tr>
              <tr><td><strong>Données en ligne</strong></td><td>Lien (DOI) des données déposées dans un entrepôt de données (Recherche Data Gouv, Nakala, Zenodo…). Une fois renseigné, l'étape « Science ouverte » passe à « fait »</td><td>https://doi.org/10.57745/ABC123</td></tr>
              <tr><td><strong>Mots-clés</strong></td><td>Tags pour l'indexation</td><td>biais implicite, IAT, amorçage</td></tr>
            </tbody>
          </table>

          <p className={styles.p}>
            <strong>Préenregistrement.</strong> En haut de l'onglet, une ligne rappelle le préenregistrement tel qu'indiqué dans l'onglet « Préenregistrement » : lien MindCraft research une fois verrouillé (le lien public s'il est activé, sinon le lien pour relecture anonyme), lien d'une autre plateforme, ou « Pas de préenregistrement ». Il se modifie dans l'onglet « Préenregistrement ». Le titre et la description de l'étude sont ceux de l'étude elle-même ; d'anciennes valeurs saisies ici restent dans le codebook.
          </p>

          <div className={styles.infoBox}>
            <strong>Anonymat.</strong> Des données déposées en accès ouvert doivent être anonymes, et pas seulement pseudonymisées. Pour les participants recrutés sur Prolific, l'identifiant de participant est leur identifiant Prolific : remplacez-le par un numéro avant le dépôt. Relisez aussi les réponses libres, qui peuvent contenir un nom, une ville ou un détail identifiant : l'outil <a href="#verifier-reponses-libres" className={styles.link}>« Vérifier les réponses »</a> de l'onglet Export permet de les masquer.
          </div>

          <h3 className={styles.subsectionTitle}>Préparer le dépôt</h3>
          <p className={styles.p}>
            En bas de l'onglet, <strong>« Préparer le dépôt »</strong> rassemble dans une archive (.zip) ce qu'il faut déposer dans un entrepôt de données. L'archive est fabriquée dans votre navigateur : les fichiers que vous ajoutez restent sur votre ordinateur, et MindCraft research ne dépose rien elle-même.
          </p>
          <ol style={{ margin: '6px 0 12px 0', paddingLeft: 20, fontSize: 14, lineHeight: 1.8 }}>
            <li><strong>Fichiers</strong> : données (questionnaires, essais, tâches externes), codebook, structure de l'étude (JSON), préenregistrement verrouillé et tableau des écarts, cahier de labo (décoché au départ : relisez-le, il peut citer des participants). « Aperçu » montre chaque fichier tel qu'il sera dans l'archive ; « Remplacer » met votre propre version à la place (par exemple des données déjà nettoyées). Ajoutez vos fichiers (scripts R ou Python, résultats, matériel) avec une phrase de description.</li>
            <li><strong>Données</strong> : uniquement les participants ayant terminé ; identifiants remplacés par des numéros (P001, P002…), les mêmes dans tous les fichiers — recommandé, car l'identifiant peut être l'identifiant Prolific —, avec une table de correspondance à garder pour vous ; choix des colonnes (les colonnes sensibles sont signalées : réponses libres, dates et heures exactes, dates, codes aléatoires, fichiers envoyés, informations du navigateur) ; exclusion de participants, avec leur raison. Rien n'est supprimé dans MindCraft research.</li>
            <li><strong>README</strong> : produit à partir des métadonnées de l'onglet et de la liste des fichiers (auteurs, citation, méthode, fichiers, données, anonymisation, licence, logiciel), puis modifiable librement. Complétez la citation une fois le DOI obtenu.</li>
            <li><strong>Vérifier et télécharger</strong> : trois cases à cocher sur l'anonymat et le droit de déposer, puis téléchargement de l'archive. Une entrée automatique du cahier de labo garde la trace du paquet : fichiers, identifiants remplacés, participants exclus et raisons.</li>
          </ol>
          <p className={styles.p}>
            <strong>Déposer.</strong> Déposez ensuite l'archive vous-même sur un entrepôt, qui lui attribue un DOI : <a href="https://entrepot.recherche.data.gouv.fr" target="_blank" rel="noopener noreferrer">Recherche Data Gouv</a> (entrepôt national, le choix par défaut en France), <a href="https://nakala.fr" target="_blank" rel="noopener noreferrer">Nakala</a> (Huma-Num, sciences humaines et sociales) ou <a href="https://zenodo.org" target="_blank" rel="noopener noreferrer">Zenodo</a> (international). Collez ensuite le lien du dépôt dans « Données en ligne » : l'étape « Science ouverte » passe à « fait ».
          </p>

          <div className={styles.tipBox}>
            <strong>Bonne pratique :</strong> Renseignez ces métadonnées avant de lancer la collecte. Le préenregistrement (onglet « Préenregistrement » de MindCraft research, AsPredicted ou OSF) est une pratique fortement recommandée en psychologie expérimentale pour distinguer les analyses confirmatoires des exploratoires.
          </div>
        </section>

        {/* ── 17. CITER MINDCRAFT ── */}
        <section id="section-17" className={styles.section}>
          <h2 className={styles.sectionTitle}>
            <span className={styles.sectionIcon}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M14 17H4v-2h10v2zm6-4H4v-2h16v2zm0-4H4V7h16v2zM6 19h12v2H6v-2z"/></svg>
            </span>
            17. Citer MindCraft research
          </h2>

          <EnBref>Citez la version de MindCraft research utilisée pendant votre collecte. La fenêtre de citation fournit une référence prête à coller, et le codebook indique déjà la bonne version.</EnBref>

          <p className={styles.p}>
            Si MindCraft research a contribué à vos travaux de recherche, d'enseignement ou de pratique, merci de citer la plateforme. La citation est essentielle pour la <strong>reconnaissance scientifique</strong> du logiciel libre, et elle aide à pérenniser le projet auprès des financeurs académiques.
          </p>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>Quelle version citer ?</h3>
            <p className={styles.p}>
              Citez la version de MindCraft research <strong>utilisée pendant la collecte</strong> de votre étude. Chaque version garde sa propre référence et reste citable.
            </p>
            <table className={styles.table}>
              <thead>
                <tr><th>Collecte de l'étude</th><th>Version à citer</th><th>Ce qu'elle apporte</th></tr>
              </thead>
              <tbody>
                <tr><td>Avant le 19 octobre 2026</td><td><strong>v0.1.0</strong> (DOI <code>10.5281/zenodo.19864887</code>)</td><td>Première version publique : questionnaires, tâches, design expérimental, mesures physiologiques, export, codebook.</td></tr>
                <tr><td>À partir du 19 octobre 2026</td><td><strong>v0.2.0</strong> (DOI <code>10.5281/zenodo.23466120</code>)</td><td>Ajoute le préenregistrement, le cahier de laboratoire et la préparation du dépôt des données (ainsi que les études multilingues, la mise en forme, le temps limite par bloc).</td></tr>
                <tr><td>À cheval sur cette date</td><td>Les deux versions</td><td>Précisez la date du changement de version.</td></tr>
              </tbody>
            </table>
            <p className={styles.p}>
              <strong>Automatique.</strong> Le codebook (ligne « Logiciel ») et le README du paquet de dépôt citent la ou les versions correspondant aux dates de collecte de l'étude (période des passations pour le codebook, période de collecte de l'onglet Open Science pour le README).
            </p>
          </div>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>Identifiants pérennes</h3>
            <p className={styles.p}>
              Chaque version publiée de MindCraft research est associée à plusieurs identifiants permanents, indépendants de l'URL d'hébergement actuel :
            </p>
            <table className={styles.table}>
              <thead>
                <tr><th>Type</th><th>Valeur</th><th>Usage</th></tr>
              </thead>
              <tbody>
                <tr>
                  <td><strong>DOI Zenodo</strong></td>
                  <td>v0.2.0 : <code>10.5281/zenodo.23466120</code><br />v0.1.0 : <code>10.5281/zenodo.19864887</code></td>
                  <td>Identifiant standard pour la citation académique. Un DOI par version.</td>
                </tr>
                <tr>
                  <td><strong>SWHID Software Heritage</strong></td>
                  <td>v0.1.0 : <code>swh:1:rev:df8a8b127…</code></td>
                  <td>Archive pérenne du code source. Garantit la reproductibilité même si GitHub disparaît.</td>
                </tr>
                <tr>
                  <td><strong>ORCID auteure</strong></td>
                  <td><code>0000-0002-4315-1058</code></td>
                  <td>Identifiant chercheur de l'auteure principale (Dayle DAVID).</td>
                </tr>
                <tr>
                  <td><strong>Dépôt source</strong></td>
                  <td><code>github.com/mindcraft-research/mindcraft</code></td>
                  <td>Code source ouvert sous licence AGPL-3.0-or-later.</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>Bouton de citation automatique</h3>
            <p className={styles.p}>
              Deux points d'accès dans l'application proposent un bouton <em>Citer cette plateforme</em> qui ouvre une fenêtre avec trois formats prêts à coller :
            </p>
            <ul className={styles.list}>
              <li>
                <strong>Page « À propos »</strong>, section « Citer MindCraft research » — citation APA en clair (avec titre en italique) accompagnée du bouton pour obtenir aussi BibTeX et RIS.
              </li>
              <li>
                <strong>Onglet « Export »</strong> de chaque étude — bandeau de rappel « Pensez à citer MindCraft research » avec le bouton de citation, affiché juste après la grille des exports de données.
              </li>
            </ul>
            <p className={styles.p}>
              Les trois formats disponibles dans la fenêtre :
            </p>
            <ul className={styles.list}>
              <li><strong>APA</strong> (7e édition) — pour articles, mémoires et thèses en sciences humaines.</li>
              <li><strong>BibTeX</strong> — pour LaTeX (entrée <code>@software</code> avec author, version, doi, url, orcid, license).</li>
              <li><strong>RIS</strong> — pour Zotero, EndNote et Mendeley (type <code>COMP</code> = computer program).</li>
            </ul>
            <p className={styles.p}>
              La fenêtre propose les deux versions (v0.2.0 et v0.1.0), avec pour chacune la période de collecte concernée. Chaque format inclut la <strong>version</strong>, son <strong>DOI Zenodo</strong>, son <strong>SWHID</strong> quand il existe et l'<strong>URL du dépôt</strong>.
            </p>
          </div>

          <div className={styles.subsection}>
            <h3 className={styles.subsectionTitle}>Quand citer la plateforme ?</h3>
            <ul className={styles.list}>
              <li>Dans la section <em>Méthode</em> ou <em>Matériel</em> de tout article publié à partir de données collectées via MindCraft research</li>
              <li>Dans les annexes ou le matériel supplémentaire d'un mémoire ou d'une thèse</li>
              <li>Dans le README d'un dépôt (Recherche Data Gouv, Zenodo, GitHub…) où vous partagez les données ou le protocole</li>
              <li>Dans tout rapport, présentation ou poster scientifique exploitant les fonctionnalités de la plateforme</li>
            </ul>
          </div>

          <div className={styles.tipBox}>
            <strong>Bonne pratique Open Science :</strong> citer un logiciel de recherche revient à reconnaître le travail scientifique et technique qui le sous-tend, exactement comme on cite un article ou un livre. Les principes <strong>FAIR</strong> (Findable, Accessible, Interoperable, Reusable) recommandent d'utiliser les identifiants pérennes (DOI, SWHID) plutôt que les URL volatiles.
          </div>
        </section>

        {/* ── 18. COLLABORATION ── */}
        <section id="section-18" className={styles.section}>
          <h2 className={styles.sectionTitle}>
            <span className={styles.sectionIcon}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z"/></svg>
            </span>
            18. Collaboration
          </h2>

          <EnBref>Vous pouvez partager un projet avec des collègues. Le rôle de chacun fixe ce qu'il peut faire : le <strong>lecteur</strong> consulte, l'<strong>éditeur</strong> travaille sur les études et exporte, le <strong>propriétaire</strong> garde les décisions les plus engageantes.</EnBref>

          <p className={styles.p}>
            Chaque projet peut être partagé avec des collaborateurs. Trois rôles sont disponibles :
          </p>

          <table className={styles.table}>
            <thead>
              <tr><th>Rôle</th><th>Droits</th></tr>
            </thead>
            <tbody>
              <tr><td><strong>Propriétaire</strong></td><td>Tous les droits : modifier et supprimer le projet, inviter ou retirer des collaborateurs. Lui seul peut verrouiller un préenregistrement ou le rendre public, et exporter les réponses d'origine sans les masques</td></tr>
              <tr><td><strong>Éditeur</strong></td><td>Créer et modifier des études, configurer les blocs, exporter les données, relire et masquer les réponses libres, écrire dans le cahier de labo, rédiger le préenregistrement</td></tr>
              <tr><td><strong>Lecteur</strong></td><td>Consulter les études et le cahier de labo. Ne peut ni modifier ni exporter</td></tr>
            </tbody>
          </table>

          <div className={styles.steps}>
            <div className={styles.step}>
              <div className={styles.stepNum}>1</div>
              <div className={styles.stepBody}>
                <p className={styles.stepTitle}>Inviter un collaborateur</p>
                <p className={styles.stepDesc}>Depuis la page du projet, cliquez sur « Inviter » dans la section Équipe. Entrez l'email et le rôle. L'invitation est valable 48h. <strong>La personne invitée n'a pas besoin d'avoir déjà un compte MindCraft research</strong> : si l'email ne correspond à aucun compte, elle pourra en créer un depuis le lien d'invitation.</p>
              </div>
            </div>
            <div className={styles.step}>
              <div className={styles.stepNum}>2</div>
              <div className={styles.stepBody}>
                <p className={styles.stepTitle}>Accepter une invitation</p>
                <p className={styles.stepDesc}>Le collaborateur reçoit un lien par email. La page d'invitation s'adapte automatiquement :</p>
                <ul className={styles.list}>
                  <li><strong>Si la personne a déjà un compte</strong> mais n'est pas connectée → bouton « Se connecter pour accepter ».</li>
                  <li><strong>Si la personne n'a pas de compte</strong> → bouton « Créer un compte » (email pré-rempli) ou « J'ai déjà un compte ».</li>
                  <li><strong>Si la personne est connectée avec la bonne adresse</strong> → boutons « Accepter » et « Refuser ».</li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* ── 19. REPÈRES VISUELS (aide-mémoire) ── */}
        <section id="section-19" className={styles.section}>
          <h2 className={styles.sectionTitle}>
            <span className={styles.sectionIcon}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"/><path d="M14.8 9.2l-2 5.6-5.6 2 2-5.6z"/></svg>
            </span>
            19. Repères visuels
          </h2>

          <EnBref>Un aide-mémoire : ce que veut dire chaque symbole dans MindCraft research, et à quel niveau il apparaît.</EnBref>

          <p className={styles.p}>
            Chaque symbole a <strong>un seul sens</strong>, quel que soit l'endroit où il apparaît — d'une étude entière jusqu'à une simple ligne de matrice. Apprenez-le une fois : il veut toujours dire la même chose. Le tableau indique à quels niveaux on retrouve chaque symbole (<span style={{ display: 'inline-block', width: 11, height: 11, borderRadius: '50%', background: 'var(--brand, #4F46E5)', verticalAlign: 'middle' }} /> = s'applique à ce niveau).
          </p>

          <div style={{ overflowX: 'auto' }}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th style={{ textAlign: 'left' }}>Symbole &amp; signification</th>
                  <th>Projet</th><th>Étude</th><th>Bloc</th><th>Question</th><th>Item</th>
                </tr>
              </thead>
              <tbody>
                <tr><td colSpan={6} style={{ background: 'var(--brand-pale, #EEF2FF)', fontWeight: 600 }}>Étiquettes — un état visible, rien à cliquer</td></tr>

                <tr>
                  <td style={{ textAlign: 'left' }}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}><span style={{ width: 30, height: 30, borderRadius: 8, background: '#F3F3FB', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, fontSize: 16 }}>🔀</span><span><strong>Ordre aléatoire</strong><br /><span style={{ fontSize: 12, color: 'var(--gray-500, #667085)' }}>L'ordre est mélangé pour chaque participant·e.</span></span></span></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--gray-400, #C6C9D2)', opacity: .55 }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--gray-400, #C6C9D2)', opacity: .55 }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 11, height: 11, borderRadius: '50%', background: 'var(--brand, #4F46E5)' }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 11, height: 11, borderRadius: '50%', background: 'var(--brand, #4F46E5)' }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 11, height: 11, borderRadius: '50%', background: 'var(--brand, #4F46E5)' }} /></td>
                </tr>

                <tr>
                  <td style={{ textAlign: 'left' }}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}><span style={{ width: 30, height: 30, borderRadius: 8, background: '#F3F3FB', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, fontSize: 16 }}>📌</span><span><strong>Position fixe</strong><br /><span style={{ fontSize: 12, color: 'var(--gray-500, #667085)' }}>Reste à sa place malgré la randomisation.</span></span></span></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--gray-400, #C6C9D2)', opacity: .55 }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--gray-400, #C6C9D2)', opacity: .55 }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--gray-400, #C6C9D2)', opacity: .55 }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 11, height: 11, borderRadius: '50%', background: 'var(--brand, #4F46E5)' }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 11, height: 11, borderRadius: '50%', background: 'var(--brand, #4F46E5)' }} /></td>
                </tr>

                <tr>
                  <td style={{ textAlign: 'left' }}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}><span style={{ width: 30, height: 30, borderRadius: 8, background: '#F3F3FB', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: 'var(--brand, #4F46E5)' }}><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 17h-8l-3.5 -5h-6.5"/><path d="M21 7h-8l-3.5 5"/><path d="M18 10l3 -3l-3 -3"/><path d="M18 20l3 -3l-3 -3"/></svg></span><span><strong>Affichage conditionnel</strong><br /><span style={{ fontSize: 12, color: 'var(--gray-500, #667085)' }}>Ne s'affiche que si une réponse précédente remplit une condition.</span></span></span></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--gray-400, #C6C9D2)', opacity: .55 }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--gray-400, #C6C9D2)', opacity: .55 }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--gray-400, #C6C9D2)', opacity: .55 }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 11, height: 11, borderRadius: '50%', background: 'var(--brand, #4F46E5)' }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 11, height: 11, borderRadius: '50%', background: 'var(--brand, #4F46E5)' }} /></td>
                </tr>

                <tr>
                  <td style={{ textAlign: 'left' }}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}><span style={{ width: 30, height: 30, borderRadius: 8, background: '#F3F3FB', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: 'var(--brand, #4F46E5)' }}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12h4l3-9 3 18 3-9h4"/></svg></span><span><strong>Mesure physiologique</strong><br /><span style={{ fontSize: 12, color: 'var(--gray-500, #667085)' }}>Marqueurs de synchro (LSL) pour les capteurs.</span></span></span></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--gray-400, #C6C9D2)', opacity: .55 }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--gray-400, #C6C9D2)', opacity: .55 }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 11, height: 11, borderRadius: '50%', background: 'var(--brand, #4F46E5)' }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--gray-400, #C6C9D2)', opacity: .55 }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--gray-400, #C6C9D2)', opacity: .55 }} /></td>
                </tr>

                <tr>
                  <td style={{ textAlign: 'left' }}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}><span style={{ width: 30, height: 30, borderRadius: 8, background: '#F3F3FB', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, fontSize: 16 }}>📄</span><span><strong>Saut de page</strong><br /><span style={{ fontSize: 12, color: 'var(--gray-500, #667085)' }}>Découpe la passation en plusieurs pages.</span></span></span></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--gray-400, #C6C9D2)', opacity: .55 }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--gray-400, #C6C9D2)', opacity: .55 }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--gray-400, #C6C9D2)', opacity: .55 }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 11, height: 11, borderRadius: '50%', background: 'var(--brand, #4F46E5)' }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--gray-400, #C6C9D2)', opacity: .55 }} /></td>
                </tr>

                <tr><td colSpan={6} style={{ background: 'var(--brand-pale, #EEF2FF)', fontWeight: 600 }}>Actions — des boutons, ils font quelque chose</td></tr>

                <tr>
                  <td style={{ textAlign: 'left' }}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}><span style={{ width: 30, height: 30, borderRadius: 8, background: '#F3F3FB', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: 'var(--brand, #4F46E5)' }}><svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3"><rect x="5" y="5" width="9" height="9" rx="1.5"/><path d="M11 5V3.5A1.5 1.5 0 009.5 2h-6A1.5 1.5 0 002 3.5v6A1.5 1.5 0 003.5 11H5"/></svg></span><span><strong>Dupliquer</strong><br /><span style={{ fontSize: 12, color: 'var(--gray-500, #667085)' }}>Créer une copie à l'identique, au même endroit.</span></span></span></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--gray-400, #C6C9D2)', opacity: .55 }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 11, height: 11, borderRadius: '50%', background: 'var(--brand, #4F46E5)' }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 11, height: 11, borderRadius: '50%', background: 'var(--brand, #4F46E5)' }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 11, height: 11, borderRadius: '50%', background: 'var(--brand, #4F46E5)' }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--gray-400, #C6C9D2)', opacity: .55 }} /></td>
                </tr>

                <tr>
                  <td style={{ textAlign: 'left' }}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}><span style={{ width: 30, height: 30, borderRadius: 8, background: '#F3F3FB', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: 'var(--brand, #4F46E5)' }}><svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3"><rect x="5" y="5" width="9" height="9" rx="1.5"/><path d="M11 5V3.5A1.5 1.5 0 009.5 2h-6A1.5 1.5 0 002 3.5v6A1.5 1.5 0 003.5 11H5"/><path d="M9.5 8v3M8 9.5h3" strokeLinecap="round"/></svg></span><span><strong>Copier ailleurs</strong><br /><span style={{ fontSize: 12, color: 'var(--gray-500, #667085)' }}>Vers une autre étude (bloc) ou un autre bloc (question).</span></span></span></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--gray-400, #C6C9D2)', opacity: .55 }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--gray-400, #C6C9D2)', opacity: .55 }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 11, height: 11, borderRadius: '50%', background: 'var(--brand, #4F46E5)' }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 11, height: 11, borderRadius: '50%', background: 'var(--brand, #4F46E5)' }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--gray-400, #C6C9D2)', opacity: .55 }} /></td>
                </tr>

                <tr>
                  <td style={{ textAlign: 'left' }}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}><span style={{ width: 30, height: 30, borderRadius: 8, background: '#F3F3FB', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, fontSize: 16 }}>📋</span><span><strong>Coller plusieurs</strong><br /><span style={{ fontSize: 12, color: 'var(--gray-500, #667085)' }}>Une liste collée → une modalité / un item par ligne.</span></span></span></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--gray-400, #C6C9D2)', opacity: .55 }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--gray-400, #C6C9D2)', opacity: .55 }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--gray-400, #C6C9D2)', opacity: .55 }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--gray-400, #C6C9D2)', opacity: .55 }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 11, height: 11, borderRadius: '50%', background: 'var(--brand, #4F46E5)' }} /></td>
                </tr>

                <tr>
                  <td style={{ textAlign: 'left' }}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}><span style={{ width: 30, height: 30, borderRadius: 8, background: '#F3F3FB', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: 'var(--brand, #4F46E5)' }}><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round"><path d="M11.5 2.5l2 2-9 9-2.5.5.5-2.5 9-9z"/></svg></span><span><strong>Renommer</strong><br /><span style={{ fontSize: 12, color: 'var(--gray-500, #667085)' }}>Modifier le titre ou la description.</span></span></span></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 11, height: 11, borderRadius: '50%', background: 'var(--brand, #4F46E5)' }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 11, height: 11, borderRadius: '50%', background: 'var(--brand, #4F46E5)' }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--gray-400, #C6C9D2)', opacity: .55 }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--gray-400, #C6C9D2)', opacity: .55 }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--gray-400, #C6C9D2)', opacity: .55 }} /></td>
                </tr>

                <tr>
                  <td style={{ textAlign: 'left' }}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}><span style={{ width: 30, height: 30, borderRadius: 8, background: '#F3F3FB', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: 'var(--error, #DC2626)' }}><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"><path d="M3 4h10M6 4V2.5a.5.5 0 01.5-.5h3a.5.5 0 01.5.5V4M5 4l.5 8.5h5L11 4"/></svg></span><span><strong>Supprimer</strong><br /><span style={{ fontSize: 12, color: 'var(--gray-500, #667085)' }}>Suppression définitive, avec confirmation.</span></span></span></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 11, height: 11, borderRadius: '50%', background: 'var(--brand, #4F46E5)' }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 11, height: 11, borderRadius: '50%', background: 'var(--brand, #4F46E5)' }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 11, height: 11, borderRadius: '50%', background: 'var(--brand, #4F46E5)' }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 11, height: 11, borderRadius: '50%', background: 'var(--brand, #4F46E5)' }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--gray-400, #C6C9D2)', opacity: .55 }} /></td>
                </tr>

                <tr>
                  <td style={{ textAlign: 'left' }}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}><span style={{ width: 30, height: 30, borderRadius: 8, background: '#F3F3FB', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, fontSize: 16 }}>🧹</span><span><strong>Réinitialiser les données</strong><br /><span style={{ fontSize: 12, color: 'var(--gray-500, #667085)' }}>Vide les sessions ; la structure est conservée.</span></span></span></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--gray-400, #C6C9D2)', opacity: .55 }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 11, height: 11, borderRadius: '50%', background: 'var(--brand, #4F46E5)' }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--gray-400, #C6C9D2)', opacity: .55 }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--gray-400, #C6C9D2)', opacity: .55 }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--gray-400, #C6C9D2)', opacity: .55 }} /></td>
                </tr>

                <tr>
                  <td style={{ textAlign: 'left' }}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}><span style={{ width: 30, height: 30, borderRadius: 8, background: '#F3F3FB', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, fontSize: 16 }}>🌐</span><span><strong>Liens de participation</strong><br /><span style={{ fontSize: 12, color: 'var(--gray-500, #667085)' }}>🌐 en ligne · 🖥️ présentiel (poste partagé).</span></span></span></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--gray-400, #C6C9D2)', opacity: .55 }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 11, height: 11, borderRadius: '50%', background: 'var(--brand, #4F46E5)' }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--gray-400, #C6C9D2)', opacity: .55 }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--gray-400, #C6C9D2)', opacity: .55 }} /></td>
                  <td style={{ textAlign: 'center' }}><span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--gray-400, #C6C9D2)', opacity: .55 }} /></td>
                </tr>

              </tbody>
            </table>
          </div>

          <div className={styles.tipBox}>
            <strong>Bon à savoir.</strong> « Item » désigne un <strong>choix de réponse</strong> ou une <strong>ligne de matrice</strong> (l'affichage conditionnel ne concerne que les lignes de matrice). Deux repères de lecture ne dépendent d'aucun niveau : <em>💡 astuce</em> (conseil d'utilisation à cet endroit) et <em>⚠ avertissement</em> (un point à vérifier — champ manquant, code en double…).
          </div>

          <div className={styles.infoBox}>
            <strong>Deux familles d'icônes.</strong> Les <strong>emoji</strong> (🔀 📌 📄 🧹…) sont des caractères standard, en couleur fixe. Les <strong>icônes dessinées</strong> (bifurcation, pouls, copie, corbeille…) sont des tracés fins qui prennent la couleur du thème et restent nets à toute taille.
          </div>
        </section>

        {/* ── 20. GLOSSAIRE ── */}
        <section id="section-20" className={styles.section}>
          <h2 className={styles.sectionTitle}>20. Glossaire</h2>
          <EnBref>Les mots de MindCraft research et de la recherche expérimentale, expliqués simplement.</EnBref>
          <table className={styles.table}>
            <thead>
              <tr><th>Mot</th><th>Ce que ça veut dire</th></tr>
            </thead>
            <tbody>
              <tr><td><strong>Amendement</strong></td><td>Complément daté ajouté à un préenregistrement déjà verrouillé.</td></tr>
              <tr><td><strong>Anonyme / pseudonyme</strong></td><td>Anonyme : plus personne ne peut retrouver la personne. Pseudonyme : elle est remplacée par un identifiant, mais un lien reste possible (un identifiant Prolific, par exemple).</td></tr>
              <tr><td><strong>Bloc</strong></td><td>Une étape de l'étude : accueil, questionnaire, tâche, logique ou message de fin.</td></tr>
              <tr><td><strong>Code d'une question</strong></td><td>Son nom court (<code>AGE</code>). C'est le nom de sa colonne dans vos données.</td></tr>
              <tr><td><strong>Codebook</strong></td><td>Le dictionnaire de vos données : que veut dire chaque colonne et chaque valeur.</td></tr>
              <tr><td><strong>Condition</strong></td><td>Une version de l'étude présentée à certains participants (par exemple « message positif » ou « message négatif »).</td></tr>
              <tr><td><strong>Contrebalancement</strong></td><td>Varier l'ordre des conditions entre participants pour que cet ordre n'influence pas les résultats. Le carré latin et la séquence de Williams sont deux façons de le faire.</td></tr>
              <tr><td><strong>CSV</strong></td><td>Un fichier de tableau en texte simple, lisible par presque tous les logiciels.</td></tr>
              <tr><td><strong>DOI</strong></td><td>Un identifiant permanent pour citer un article, un logiciel ou un jeu de données.</td></tr>
              <tr><td><strong>Écart</strong></td><td>Une différence entre ce qui a été préenregistré et ce qui a été réellement fait.</td></tr>
              <tr><td><strong>Empreinte (SHA-256)</strong></td><td>Un code calculé à partir d'un texte. Si un seul mot change, le code change : cela prouve que le texte n'a pas été modifié.</td></tr>
              <tr><td><strong>Entrepôt de données</strong></td><td>Un site où déposer durablement des données de recherche (Recherche Data Gouv, Nakala, Zenodo…).</td></tr>
              <tr><td><strong>Essai</strong></td><td>Une présentation de stimulus dans une tâche, avec sa réponse.</td></tr>
              <tr><td><strong>Facteur, niveau</strong></td><td>Le facteur est la variable que vous manipulez (type de message). Les niveaux sont ses valeurs (positif, négatif).</td></tr>
              <tr><td><strong>Format <em>wide</em></strong></td><td>Un tableau avec une ligne par participant et une colonne par question.</td></tr>
              <tr><td><strong>Inter-sujets / intra-sujets</strong></td><td>Inter : chaque personne voit une seule condition. Intra : chaque personne les voit toutes.</td></tr>
              <tr><td><strong>Item</strong></td><td>Un choix de réponse, ou une ligne de matrice.</td></tr>
              <tr><td><strong>LSL, marqueur</strong></td><td>LSL est un protocole standard pour synchroniser des enregistrements. Un marqueur est un repère daté, comme le clap au cinéma.</td></tr>
              <tr><td><strong>Masque</strong></td><td>Le remplacement d'un passage par une étiquette (<code>[NOM]</code>) dans les exports. La réponse d'origine reste sur le serveur.</td></tr>
              <tr><td><strong>Piping</strong></td><td>Réafficher une réponse précédente dans un texte, en écrivant <code>{'${code}'}</code>.</td></tr>
              <tr><td><strong>Préenregistrement</strong></td><td>Hypothèses et plan d'analyse écrits et figés avant la collecte.</td></tr>
              <tr><td><strong>Prévisualisation</strong></td><td>Passer l'étude pour la tester, sans rien enregistrer.</td></tr>
              <tr><td><strong>Quota, objectif</strong></td><td>Le nombre de participants prévus. L'accès se ferme quand ce nombre de personnes a commencé.</td></tr>
              <tr><td><strong>Relais</strong></td><td>Le petit programme (<code>lsl-relay.py</code>) qui transmet les marqueurs de MindCraft research à votre logiciel d'acquisition.</td></tr>
              <tr><td><strong>Session, passation</strong></td><td>Le passage d'un participant dans l'étude, identifié par son <code>participantId</code>.</td></tr>
              <tr><td><strong>Stimulus</strong></td><td>Ce qui est présenté au participant dans une tâche : image, son, vidéo ou mot.</td></tr>
              <tr><td><strong>Tâche interne / externe</strong></td><td>Interne : construite dans MindCraft research. Externe : développée ailleurs et affichée ou appelée par MindCraft research.</td></tr>
              <tr><td><strong>Temps de réaction (TR, RT)</strong></td><td>Le délai, en millisecondes, entre l'apparition du stimulus et la réponse.</td></tr>
            </tbody>
          </table>
        </section>

        {/* ── 21. QUESTIONS FRÉQUENTES ── */}
        <section id="section-21" className={styles.section}>
          <h2 className={styles.sectionTitle}>21. Questions fréquentes</h2>
          <div className={styles.subsection}>
            <p className={styles.p}><strong>Je ne peux pas me connecter après mon inscription.</strong> Vérifiez votre adresse e-mail avec le lien reçu, en regardant aussi dans vos courriers indésirables. La connexion est refusée tant que l'adresse n'est pas vérifiée.</p>
            <p className={styles.p}><strong>Mes participants voient « Cette étude n'est pas disponible ».</strong> L'étude n'est sans doute pas <em>En collecte</em>. Changez son statut en haut de la page de l'étude.</p>
            <p className={styles.p}><strong>Mes participants voient « étude complète ».</strong> L'objectif est atteint : il compte ceux qui ont commencé, pas ceux qui ont terminé. Augmentez-le dans l'onglet Design, ou fixez un délai d'abandon (<a href="#section-13" className={styles.link}>13.3</a>).</p>
            <p className={styles.p}><strong>Comment tester sans polluer mes données ?</strong> « Prévisualiser » n'enregistre rien. Si vous testez avec le vrai lien, effacez ensuite les réponses avec « Réinitialiser les données » (<a href="#section-13" className={styles.link}>13.2</a>).</p>
            <p className={styles.p}><strong>Plusieurs personnes passent sur le même ordinateur.</strong> Utilisez le lien « Passation en présentiel ». Avec le lien classique, la deuxième personne reprendrait la session de la première (<a href="#section-13" className={styles.link}>13.9</a>).</p>
            <p className={styles.p}><strong>Un participant demande l'effacement de ses données.</strong> « Réinitialiser les données » › « Un seul participant », avec son identifiant (<a href="#section-13" className={styles.link}>13.2</a>).</p>
            <p className={styles.p}><strong>Un participant a écrit un nom dans une réponse.</strong> Masquez-le avec « Vérifier les réponses », dans l'onglet Export (<a href="#verifier-reponses-libres" className={styles.link}>section 15</a>).</p>
            <p className={styles.p}><strong>Un participant ne peut pas retirer sa réponse à une question facultative.</strong> Dans la question, activez « Permettre d'effacer la réponse » : un lien « Effacer ma réponse » apparaît sous la question (<a href="#section-4" className={styles.link}>section 4</a>). Vous pouvez aussi ajouter un choix « Je ne souhaite pas répondre ».</p>
            <p className={styles.p}><strong>Comment mettre un texte à côté d'une image ?</strong> Dans une question « Image », remplissez « Texte à côté de l'image », puis choisissez sa position, à droite ou à gauche. Sur téléphone, le texte passe sous l'image, sauf si vous activez « Garder côte à côte sur téléphone » (<a href="#section-4" className={styles.link}>section 4</a>).</p>
            <p className={styles.p}><strong>Comment faire une échelle dont chaque échelon est une image ?</strong> Créez une question « Choix avec image / audio / vidéo », ajoutez une image par choix, laissez les libellés vides et activez « Afficher les choix sur une seule ligne » (<a href="#section-4" className={styles.link}>section 4</a>).</p>
            <p className={styles.p}><strong>Comment mettre deux vidéos (ou deux images) côte à côte ?</strong> Activez « Côte à côte avec le contenu voisin » dans chacune des deux, placées l'une après l'autre sur la même page. Sur téléphone, elles passent l'une sous l'autre (<a href="#section-4" className={styles.link}>section 4</a>).</p>
            <p className={styles.p}><strong>Comment empêcher le participant de mettre la vidéo en pause ?</strong> Désactivez « Afficher les contrôles » et activez « Lecture automatique » (<a href="#section-4" className={styles.link}>section 4</a>).</p>
            <p className={styles.p}><strong>Ma vidéo YouTube démarre sans le son.</strong> C'est normal en lecture automatique : les navigateurs l'imposent. Laissez les contrôles affichés pour que le participant remette le son, ou déposez la vidéo comme fichier (<a href="#section-4" className={styles.link}>section 4</a>).</p>
            <p className={styles.p}><strong>Ma condition d'affichage ne marche pas.</strong> Dans le champ « Valeur », indiquez le <em>code</em> du choix, pas le texte affiché (<a href="#section-9" className={styles.link}>9.2</a>).</p>
            <p className={styles.p}><strong>Mes marqueurs n'arrivent pas dans mon logiciel d'acquisition.</strong> Vérifiez que le relais tourne sur l'ordinateur du participant, puis que le flux « MindCraft-Markers » est détecté (<a href="#checklist-capteurs" className={styles.link}>6.9</a>).</p>
            <p className={styles.p}><strong>Une réponse commençant par « = » s'affiche mal dans Excel.</strong> Cochez « Protéger les CSV pour Excel » avant de télécharger (<a href="#section-15" className={styles.link}>section 15</a>).</p>
            <p className={styles.p}><strong>Quelle version de MindCraft research citer ?</strong> Celle utilisée pendant votre collecte (<a href="#section-17" className={styles.link}>section 17</a>).</p>
          </div>
        </section>

      </div>

      {active && (
        <nav id="docs-navigation" className={styles.actionsBar} style={{ marginTop: 48, marginBottom: 88, flexWrap: 'wrap' }} aria-label="Navigation entre les sections">
          <a href="#" className="btn btn-secondary btn-sm" onClick={(e) => { e.preventDefault(); ouvrir(null) }}>Sommaire</a>
          {precedente && <a href={`#section-${precedente.num}`} className="btn btn-secondary btn-sm">← {precedente.num}. {precedente.title}</a>}
          {suivante && <a href={`#section-${suivante.num}`} className="btn btn-secondary btn-sm" style={{ marginLeft: 'auto' }}>{suivante.num}. {suivante.title} →</a>}
        </nav>
      )}
    </StaticLayout>
  )
}
