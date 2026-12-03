import Link from 'next/link'
import StaticLayout from '../components/StaticLayout'
import styles from './static.module.css'

// Page « Tutoriel » : la présentation animée du parcours d'un chercheur,
// puis l'étude de démonstration à explorer.

// Contenu de l'étude de démonstration (voir docs, section 1.8).
const DEMO = [
  "un préenregistrement verrouillé",
  "13 blocs, dont deux tâches",
  "32 participants fictifs, à exporter",
  "un cahier de laboratoire déjà tenu",
  "un dossier prêt à déposer",
]

export default function TutorielPage() {
  return (
    <StaticLayout title="Tutoriel">
      <div className={styles.pageHeader}>
        <h1 className={styles.pageTitle}>Tutoriel</h1>
        <p className={styles.pageLead}>
          Le parcours d'une recherche dans MindCraft Research, de la création du compte au dépôt des données.
        </p>
      </div>

      <div className={styles.presentation}>
        <div className={styles.presentationHead}>
          <h2 className={styles.presentationTitle}>Présentation animée</h2>
          <a className="btn btn-secondary btn-sm" href="/docs/presentation/parcours-chercheur.html" target="_blank" rel="noopener">Plein écran</a>
        </div>
        <div className={styles.presentationFrame}>
          <iframe src="/docs/presentation/parcours-chercheur.html" title="Présentation animée de MindCraft Research" allow="fullscreen" />
        </div>
      </div>

      <div className={styles.demo}>
        <div className={styles.demoTexte}>
          <h2 className={styles.presentationTitle}>Explorez l'étude de démonstration</h2>
          <p className={styles.demoLead}>
            Dès la création de votre compte, votre tableau de bord contient le projet «&nbsp;Démo&nbsp;MindCraft&nbsp;». Son étude a fait tout le parcours, avec des données fictives&nbsp;:
          </p>
          <ul className={styles.demoListe}>
            {DEMO.map((d) => <li key={d}>{d}</li>)}
          </ul>
          <p className={styles.demoNote}>
            Ouvrez-la, modifiez-la, prévisualisez-la sans risque&nbsp;: elle est archivée, aucun participant n'y accède.
          </p>
          <Link href="/dashboard" className="btn btn-primary btn-sm">Ouvrir mon tableau de bord</Link>
        </div>
        <img src="/docs/demo-constructeur.webp" alt="L'étude de démonstration dans le constructeur" className={styles.demoImage} />
      </div>

      <p className={styles.p}>
        Pour le détail de chaque réglage, voir la <Link href="/docs" className={styles.link}>documentation</Link>.
      </p>
    </StaticLayout>
  )
}
