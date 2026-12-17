import { useState } from 'react'
import StaticLayout from '../components/StaticLayout'
import CitationModal from '../components/CitationModal'
import { CITATION_DATA, VERSIONS, dateLongue } from '../lib/citation'
import styles from './static.module.css'

export default function AboutPage() {
  // Modale de citation (APA / BibTeX / RIS) — utilisée par la nouvelle
  // section « Citer MindCraft » qui a migré depuis /terms section 6.
  const [citationOpen, setCitationOpen] = useState(false)

  return (
    <StaticLayout title="À propos">
      <div className={styles.pageHeader}>
        <h1 className={styles.pageTitle}>À propos de MindCraft research</h1>
        <p className={styles.pageLead}>
          Une plateforme libre, conçue pour les étudiant(e)s et les chercheur(e)s en sciences humaines, sociales et comportementales.
        </p>
      </div>

      <div className={styles.content}>
        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>
            <span className={styles.sectionIcon}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z"/></svg>
            </span>
            Objectif
          </h2>
          <p className={styles.p}>
            MindCraft research est une plateforme dédiée à la conception et à la collecte de données expérimentales en psychologie et en sciences comportementales. Elle a été pensée pour rendre l'expérimentation accessible à toutes et à tous — sans compétences en programmation, sans coût logiciel. L'analyse des données reste à la charge du/de la chercheur(e), qui pourra exploiter les exports (CSV, Excel, codebook PDF) avec les outils statistiques de son choix (R, Python, JASP, SPSS…).
          </p>
          <p className={styles.p}>
            La plateforme s'adresse aux <strong>étudiant(e)s</strong> (licence, master, doctorat), aux <strong>chercheur(e)s</strong> et aux <strong>praticien(ne)s</strong>, qu'ils ou elles travaillent en institution académique ou en structure indépendante. Son utilisation est strictement réservée à des <strong>projets non commerciaux</strong>.
          </p>
        </section>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>
            <span className={styles.sectionIcon}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M9 11.75c-.69 0-1.25.56-1.25 1.25s.56 1.25 1.25 1.25 1.25-.56 1.25-1.25-.56-1.25-1.25-1.25zm6 0c-.69 0-1.25.56-1.25 1.25s.56 1.25 1.25 1.25 1.25-.56 1.25-1.25-.56-1.25-1.25-1.25zM12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8 0-.29.02-.58.05-.86 2.36-1.05 4.23-2.98 5.21-5.37C11.07 8.33 14.05 10 17.42 10c.78 0 1.53-.09 2.25-.26.21.71.33 1.47.33 2.26 0 4.41-3.59 8-8 8z"/></svg>
            </span>
            Public visé
          </h2>
          <ul className={styles.list}>
            <li><strong>Étudiant(e)s en licence, master et doctorat</strong> en psychologie, sciences cognitives, sciences humaines et sociales</li>
            <li><strong>Chercheur(e)s</strong> en structure académique ou indépendante, souhaitant un outil simple pour la collecte de données</li>
            <li><strong>Enseignant(e)s-chercheur(e)s</strong> désirant impliquer leurs étudiants dans des projets de recherche</li>
            <li><strong>Praticien(ne)s</strong> en psychologie, sciences comportementales ou disciplines connexes, dans un cadre non lucratif</li>
          </ul>
          <div className={styles.warnBox}>
            <strong>Usage exclusivement non commercial.</strong> MindCraft research est mise à disposition gratuitement pour des projets de recherche. Toute utilisation à des fins commerciales est interdite.
          </div>
        </section>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>
            <span className={styles.sectionIcon}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-7 3c1.93 0 3.5 1.57 3.5 3.5S13.93 13 12 13s-3.5-1.57-3.5-3.5S10.07 6 12 6zm7 13H5v-.23c0-.62.28-1.2.76-1.58C7.47 15.82 9.64 15 12 15s4.53.82 6.24 2.19c.48.38.76.97.76 1.58V19z"/></svg>
            </span>
            Principes fondateurs
          </h2>
          <ul className={styles.list}>
            <li><strong>Accessibilité</strong> — Aucune compétence en programmation requise. Interface intuitive pour créer des études complexes.</li>
            <li><strong>Reproductibilité</strong> — Support natif des pratiques open science : préenregistrement, DOI, données ouvertes, mots-clés.</li>
            <li><strong>Protection des données</strong> — Conformité RGPD. Données hébergées en France. Aucune donnée d'identification des participants collectée par MindCraft research (identifiant aléatoire, ni nom ni e-mail).</li>
            <li><strong>Collaboration</strong> — Gestion d'équipes avec rôles (propriétaire, éditeur, lecteur) intégrée.</li>
            <li><strong>Transparence</strong> — Projet ouvert, développé sans but commercial.</li>
          </ul>
        </section>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>
            <span className={styles.sectionIcon}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 14.5v-9l6 4.5-6 4.5z"/></svg>
            </span>
            Fonctionnalités
          </h2>
          <ul className={styles.list}>
            <li>Création et gestion de projets de recherche collaboratifs</li>
            <li>Éditeur de blocs (questionnaires, tâches comportementales, logique de branchement)</li>
            <li>30+ types de questions (Likert, matrice, slider, classement par drag-and-drop, etc.)</li>
            <li>Tâches comportementales avec mesure des temps de réaction</li>
            <li>Design expérimental inter, intra et mixte avec contrebalancement automatique</li>
            <li>Intégration Prolific et autres plateformes de recrutement</li>
            <li>Export des données en CSV, Excel et codebook PDF</li>
            <li>Métadonnées Open Science (DOI, préenregistrement, mots-clés)</li>
          </ul>
        </section>

        {/* ── Contributeurs & remerciements ────────────────────────────
          Section qui crédite les personnes qui font avancer MindCraft.
          Deux cartes côte à côte (responsive : empilées sur mobile).

          Pour l'instant, la 2e carte reste générique : aucun nom de
          testeur·euse n'est affiché sans son accord explicite. Quand
          un accord est obtenu, dupliquer la structure .contribPerson
          dans la 2e carte et y ajouter ses pastilles via .contribTags
          / .contribTag (classes déjà définies dans static.module.css).
        ─────────────────────────────────────────────────────────────── */}
        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>
            <span className={styles.sectionIcon}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z"/></svg>
            </span>
            Contributeurs &amp; remerciements
          </h2>
          <p className={styles.p}>
            MindCraft research est un projet ouvert. Il avance grâce aux retours, aux tests et aux idées de sa communauté.
          </p>

          <div className={styles.contribGrid}>
            <div className={styles.contribCard}>
              <p className={styles.contribCardLabel}>Conception &amp; développement</p>
              <div className={styles.contribPerson}>
                <span className={styles.contribAvatar} aria-hidden="true">DD</span>
                <div className={styles.contribPersonText}>
                  <p className={styles.contribName}>Dayle David</p>
                  <p className={styles.contribRole}>Conception, développement et maintenance</p>
                  <p className={styles.contribAffil}>Enseignante-Chercheure (MCF) en psychologie sociale</p>
                </div>
              </div>
            </div>

            <div className={styles.contribCard}>
              <p className={styles.contribCardLabel}>Avec les retours de</p>
              {/* Ordre alphabétique par prénom — facilite l'ajout futur d'un
                  contributeur : on insère au bon rang sans renumérotation. */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                <div className={styles.contribPerson}>
                  <span className={styles.contribAvatar} aria-hidden="true">AV</span>
                  <div className={styles.contribPersonText}>
                    <p className={styles.contribName} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      Arnaud VO
                      <span className={styles.contribTag} title="bugs signalés" style={{ fontSize: 12 }}>🐛</span>
                    </p>
                  </div>
                </div>

                <div className={styles.contribPerson}>
                  <span className={styles.contribAvatar} aria-hidden="true">AD</span>
                  <div className={styles.contribPersonText}>
                    <p className={styles.contribName} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      Arthur Delisle
                      <span className={styles.contribTag} title="bugs signalés" style={{ fontSize: 12 }}>🐛</span>
                      <span className={styles.contribTag} title="suggestions" style={{ fontSize: 12 }}>💡</span>
                    </p>
                  </div>
                </div>

                <div className={styles.contribPerson}>
                  <span className={styles.contribAvatar} aria-hidden="true">CL</span>
                  <div className={styles.contribPersonText}>
                    <p className={styles.contribName} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      Camille Laurent
                      <span className={styles.contribTag} title="bugs signalés" style={{ fontSize: 12 }}>🐛</span>
                    </p>
                  </div>
                </div>

                <div className={styles.contribPerson}>
                  <span className={styles.contribAvatar} aria-hidden="true">CV</span>
                  <div className={styles.contribPersonText}>
                    <p className={styles.contribName} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      Clara Vincendon
                      <span className={styles.contribTag} title="bugs signalés" style={{ fontSize: 12 }}>🐛</span>
                      <span className={styles.contribTag} title="suggestions" style={{ fontSize: 12 }}>💡</span>
                    </p>
                  </div>
                </div>

                <div className={styles.contribPerson}>
                  <span className={styles.contribAvatar} aria-hidden="true">DV</span>
                  <div className={styles.contribPersonText}>
                    <p className={styles.contribName} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      David Vaidis
                      <span className={styles.contribTag} title="bugs signalés" style={{ fontSize: 12 }}>🐛</span>
                      <span className={styles.contribTag} title="suggestions" style={{ fontSize: 12 }}>💡</span>
                    </p>
                  </div>
                </div>

                {/* Suggestion faite à trois : un encadré commun, une seule
                    pastille pour le groupe. Rangé à « F », comme le premier nom. */}
                <div className={styles.contribGroup}>
                  <div className={styles.contribGroupList}>
                    {[['FH', 'Floriane Hanzo'], ['CL', 'Chloé Leclerc'], ['BT', 'Benoit Testé']].map(([initiales, nom]) => (
                      <div key={nom} className={styles.contribPerson} style={{ alignItems: 'center' }}>
                        <span className={styles.contribAvatar} aria-hidden="true">{initiales}</span>
                        <p className={styles.contribName} style={{ margin: 0 }}>{nom}</p>
                      </div>
                    ))}
                  </div>
                  <span className={styles.contribTag} title="suggestion commune" style={{ fontSize: 12 }}>💡</span>
                </div>

                <div className={styles.contribPerson}>
                  <span className={styles.contribAvatar} aria-hidden="true">LB</span>
                  <div className={styles.contribPersonText}>
                    <p className={styles.contribName} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      Lilian Bouton
                      <span className={styles.contribTag} title="bugs signalés" style={{ fontSize: 12 }}>🐛</span>
                      <span className={styles.contribTag} title="suggestions" style={{ fontSize: 12 }}>💡</span>
                    </p>
                  </div>
                </div>

                <div className={styles.contribPerson}>
                  <span className={styles.contribAvatar} aria-hidden="true">MV</span>
                  <div className={styles.contribPersonText}>
                    <p className={styles.contribName} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      Maxime Viala
                      <span className={styles.contribTag} title="bugs signalés" style={{ fontSize: 12 }}>🐛</span>
                      <span className={styles.contribTag} title="suggestions" style={{ fontSize: 12 }}>💡</span>
                    </p>
                  </div>
                </div>

                <div className={styles.contribPerson}>
                  <span className={styles.contribAvatar} aria-hidden="true">NM</span>
                  <div className={styles.contribPersonText}>
                    <p className={styles.contribName} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      Nicolas Michinov
                      <span className={styles.contribTag} title="suggestions" style={{ fontSize: 12 }}>💡</span>
                    </p>
                  </div>
                </div>

                <div className={styles.contribPerson}>
                  <span className={styles.contribAvatar} aria-hidden="true">RV</span>
                  <div className={styles.contribPersonText}>
                    <p className={styles.contribName} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      Romain Veillé
                      <span className={styles.contribTag} title="bugs signalés" style={{ fontSize: 12 }}>🐛</span>
                      <span className={styles.contribTag} title="suggestions" style={{ fontSize: 12 }}>💡</span>
                    </p>
                  </div>
                </div>

                <div className={styles.contribPerson}>
                  <span className={styles.contribAvatar} aria-hidden="true">SB</span>
                  <div className={styles.contribPersonText}>
                    <p className={styles.contribName} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      Sophie Brunot
                      <span className={styles.contribTag} title="suggestions" style={{ fontSize: 12 }}>💡</span>
                    </p>
                  </div>
                </div>

                <div className={styles.contribPerson}>
                  <span className={styles.contribAvatar} aria-hidden="true">SD</span>
                  <div className={styles.contribPersonText}>
                    <p className={styles.contribName} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      Sylvain Delouvée
                      <span className={styles.contribTag} title="bugs signalés" style={{ fontSize: 12 }}>🐛</span>
                      <span className={styles.contribTag} title="suggestions" style={{ fontSize: 12 }}>💡</span>
                    </p>
                  </div>
                </div>

                <div className={styles.contribPerson}>
                  <span className={styles.contribAvatar} aria-hidden="true">WM</span>
                  <div className={styles.contribPersonText}>
                    <p className={styles.contribName} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      William Montes
                      <span className={styles.contribTag} title="bugs signalés" style={{ fontSize: 12 }}>🐛</span>
                      <span className={styles.contribTag} title="suggestions" style={{ fontSize: 12 }}>💡</span>
                    </p>
                  </div>
                </div>

                <div className={styles.contribPerson}>
                  <span className={styles.contribAvatar} aria-hidden="true">ZB</span>
                  <div className={styles.contribPersonText}>
                    <p className={styles.contribName} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      Zoé Battus
                      <span className={styles.contribTag} title="suggestions" style={{ fontSize: 12 }}>💡</span>
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── Citer MindCraft ──────────────────────────────────────────
          Placée AVANT Publications : flux logique pour la lectrice
          ou le lecteur — d'abord apprendre comment citer (section
          ci-dessous), puis voir les exemples concrets de travaux qui
          citent ou utilisent MindCraft (section Publications après).
          L'ancre id="citer-mindcraft" permet le deep-link.
        ──────────────────────────────────────────────────────────────── */}
        <section className={styles.section} id="citer-mindcraft">
          <h2 className={styles.sectionTitle}>
            <span className={styles.sectionIcon}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M6 17h3l2-4V7H5v6h3l-2 4zm8 0h3l2-4V7h-6v6h3l-2 4z"/></svg>
            </span>
            Citer MindCraft research
          </h2>
          <p className={styles.p}>
            Si vous utilisez MindCraft research dans le cadre d'une publication scientifique, d'un mémoire, d'une thèse ou d'un rapport, nous vous remercions de citer la plateforme. La citation est essentielle pour la <strong>reconnaissance scientifique</strong> du logiciel libre et soutient la pérennité du projet.
          </p>

          <h3 className={styles.subsectionTitle} style={{ marginTop: '1.5em' }}>
            Citation au format APA (à copier dans vos articles)
          </h3>
          <p className={styles.p}>
            Citez la version utilisée pendant la collecte de votre étude : chaque version garde sa propre référence.
          </p>
          {VERSIONS.map((v, i) => (
            <div key={v.version} style={{ marginBottom: '1em' }}>
              <p className={styles.p} style={{ margin: '0 0 0.4em' }}>
                <strong>Version {v.version}</strong> — études collectées {VERSIONS[i - 1] ? `avant le ${dateLongue(VERSIONS[i - 1].inUseFrom)}` : `à partir du ${dateLongue(v.inUseFrom)}`}
                {v.nouveautes?.length > 0 && <> (ajoute : {v.nouveautes.join(', ')})</>}
              </p>
              <div className={styles.infoBox} style={{ fontSize: '0.95em', lineHeight: 1.7, margin: 0 }}>
                {v.authorFamily}, {v.authorGiven.charAt(0)}. ({v.year}).{' '}
                <em>{v.title}</em>
                {' '}(Version {v.version}) [Computer software]. {v.publisher}.{' '}
                {v.doi ? (
                  <a href={v.doiUrl} target="_blank" rel="noopener noreferrer" className={styles.link}>
                    https://doi.org/{v.doi}
                  </a>
                ) : (
                  <span>DOI attribué par Zenodo à la publication (à venir).</span>
                )}
              </div>
            </div>
          ))}

          <h3 className={styles.subsectionTitle} style={{ marginTop: '1.5em' }}>
            Identifiants pérennes
          </h3>
          <ul className={styles.list}>
            <li>
              <strong>Version actuelle</strong> : <code>{CITATION_DATA.version}</code> (publiée le {dateLongue(CITATION_DATA.releaseDate)}, utilisée à partir du {dateLongue(CITATION_DATA.inUseFrom)})
            </li>
            {VERSIONS.map((v) => (
              <li key={v.version}>
                <strong>Version {v.version}</strong> — DOI Zenodo :{' '}
                {v.doi ? (
                  <a href={v.doiUrl} target="_blank" rel="noopener noreferrer" className={styles.link}>{v.doi}</a>
                ) : 'à venir'}
                {v.swhUrl && (
                  <>
                    {' '}· Software Heritage :{' '}
                    <a href={v.swhUrl} target="_blank" rel="noopener noreferrer" className={styles.link}>lien vers l'archive</a>
                  </>
                )}
              </li>
            ))}
            <li>
              <strong>ORCID auteure</strong> : <code>{CITATION_DATA.authorOrcid}</code>
            </li>
            <li>
              <strong>Dépôt source</strong> :{' '}
              <a href={CITATION_DATA.repository} target="_blank" rel="noopener noreferrer" className={styles.link}>
                github.com/mindcraft-research/mindcraft
              </a>
            </li>
          </ul>

          <h3 className={styles.subsectionTitle} style={{ marginTop: '1.5em' }}>
            Autres formats de citation
          </h3>
          <p className={styles.p}>
            Les formats <strong>BibTeX</strong> (LaTeX) et <strong>RIS</strong> (Zotero, EndNote, Mendeley) sont également disponibles via le bouton ci-dessous.
          </p>
          <p className={styles.p}>
            <button
              type="button"
              onClick={() => setCitationOpen(true)}
              style={{
                background: '#4f46e5',
                color: 'white',
                border: 0,
                padding: '10px 20px',
                borderRadius: '8px',
                fontSize: '0.95rem',
                fontWeight: 600,
                cursor: 'pointer',
                marginTop: '8px',
              }}
            >
              Obtenir la citation (APA, BibTeX, RIS)
            </button>
          </p>

          <p className={styles.p} style={{ marginTop: '1em' }}>
            Cette citation contribue à la visibilité du projet et à sa pérennité au sein de la communauté scientifique.
          </p>
        </section>

        {/* ── Publications ────────────────────────────────────────────────
          Recense les travaux scientifiques liés à MindCraft, en
          distinguant DEUX catégories :

          1. Productions associées à MindCraft (h3) — travaux PORTANT
             sur la plateforme elle-même : rapports techniques, working
             papers, articles ACL méthodologiques. Typiquement
             produits par l'équipe MindCraft.

          2. Publications utilisant MindCraft (h3) — travaux de recherche
             qui ont UTILISÉ MindCraft pour collecter leurs données.
             Typiquement produits par la communauté de chercheur·euse·s.

          Pour ajouter une nouvelle entrée :
          - Catégorie 1 : ajouter un .publicationItem dans la
            .publicationsList correspondante (Rapport technique /
            Working paper / Article ACL)
          - Catégorie 2 : créer un .publicationItem dans la
            .publicationsList de la 2e sous-section (remplacer
            la mention « À paraître »)

          Migration future vers /publications : déplacer cette section
          dans pages/publications.jsx, les styles sont dans
          static.module.css et réutilisables.
        ──────────────────────────────────────────────────────────────── */}
        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>
            <span className={styles.sectionIcon}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M19 2H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V4c0-1.1-.89-2-2-2zM7 7h10v2H7V7zm0 4h10v2H7v-2zm0 4h7v2H7v-2z"/></svg>
            </span>
            Publications
          </h2>
          <p className={styles.p}>
            Cette section recense les travaux scientifiques liés à MindCraft research, organisés en deux catégories : les productions <em>portant sur</em> la plateforme elle-même, et les publications externes qui l'ont <em>utilisée</em> pour collecter leurs données.
          </p>

          {/* ── 1. Productions associées à MindCraft ────────────────── */}
          <h3 className={styles.subsectionTitle} style={{ marginTop: '1.5em' }}>
            Productions associées à MindCraft research
          </h3>
          <p className={styles.p} style={{ marginTop: 8 }}>
            Travaux scientifiques portant sur la plateforme elle-même (méthodologie, validation technique, comparaison avec d'autres outils, etc.).
          </p>

          <p className={styles.publicationTypeLabel}>Rapport technique</p>
          <ul className={styles.publicationsList}>
            <li className={styles.publicationItem}>
              <p className={styles.publicationTitle}>
                Benchmark de précision temporelle
              </p>
              <p className={styles.publicationMeta}>
                David, D. (2026). <em>Validation de la précision temporelle de MindCraft — Premier rapport de benchmark</em> [Rapport technique].
              </p>
              <p className={styles.publicationLinks}>
                <a
                  href="https://github.com/mindcraft-research/mindcraft/tree/main/docs/timing-validation"
                  target="_blank" rel="noopener noreferrer"
                  className={styles.link}
                >
                  Méthodologie, données brutes, analyses et rapport complet
                </a>
                {' · '}
                <a
                  href="https://github.com/mindcraft-research/mindcraft/blob/main/docs/timing-validation/05-reports/2026-06-05_resume-executif.pdf"
                  target="_blank" rel="noopener noreferrer"
                  className={styles.link}
                >
                  Résumé exécutif (PDF, 2 pages)
                </a>
              </p>
            </li>
          </ul>

          <p className={styles.publicationTypeLabel}>Working paper</p>
          <ul className={styles.publicationsList}>
            <li className={styles.publicationItem}>
              <p className={styles.publicationTitle}>
                Présentation générale de MindCraft research
              </p>
              <p className={styles.publicationMeta}>
                David, D. (2026). <em>MindCraft : une plateforme open-source de conception de questionnaires et d{'’'}expériences comportementales en ligne sans programmation</em> [Working paper]. HAL. ⟨hal-05652853⟩
              </p>
              <p className={styles.publicationLinks}>
                <a
                  href="https://hal.science/hal-05652853"
                  target="_blank" rel="noopener noreferrer"
                  className={styles.link}
                >
                  Consulter sur HAL
                </a>
              </p>
            </li>
          </ul>

          <p className={styles.publicationTypeLabel}>Article ACL (avec comité de lecture)</p>
          <p className={styles.p} style={{ fontStyle: 'italic', color: 'var(--text-muted)', marginLeft: 4 }}>
            À paraître.
          </p>

          {/* ── 2. Publications utilisant MindCraft ─────────────────── */}
          <h3 className={styles.subsectionTitle} style={{ marginTop: '2em' }}>
            Publications utilisant MindCraft research
          </h3>
          <p className={styles.p} style={{ marginTop: 8 }}>
            Travaux de recherche externes qui ont utilisé MindCraft research pour la conception ou la collecte de leurs données expérimentales.
          </p>
          <p className={styles.p} style={{ fontStyle: 'italic', color: 'var(--text-muted)' }}>
            Aucune publication recensée pour l'instant.
          </p>

          <div className={styles.tipBox} style={{ marginTop: '1.5em' }}>
            <strong>Vous avez publié un travail utilisant MindCraft research ?</strong> Écrivez-nous à <a href="mailto:contact@mindcraft-research.fr" className={styles.link}>contact@mindcraft-research.fr</a> pour être listé·e dans cette section.
          </div>
        </section>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>
            <span className={styles.sectionIcon}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 14H4v-6h16v6zm0-10H4V6h16v2z"/></svg>
            </span>
            Contact
          </h2>
          <p className={styles.p}>
            Pour toute question, suggestion ou signalement de problème :{' '}
            <a href="mailto:contact@mindcraft-research.fr" className={styles.link}>contact@mindcraft-research.fr</a>
          </p>
        </section>
      </div>

      <CitationModal
        open={citationOpen}
        onClose={() => setCitationOpen(false)}
      />
    </StaticLayout>
  )
}
