// Journal des nouveautés affichées dans le pop-up « Nouveautés » du tableau
// de bord (composant WhatsNewPopup).
//
// - L'entrée la plus récente est EN TÊTE de la liste.
// - Chaque entrée a un `id` unique. Le pop-up se ré-affiche automatiquement
//   dès que l'`id` de la première entrée change (on mémorise le dernier `id`
//   vu dans le navigateur), et montre TOUTES les entrées pas encore vues
//   (3 au plus), pas seulement la dernière.
// - Écrire des phrases simples et courtes, sans jargon : le public est varié.
//   Le détail va dans la documentation.
//
// Pour annoncer une nouveauté : ajouter une entrée en haut avec un nouvel `id`.

export const CHANGELOG = [
  {
    id: '2026-12-07-export-redemarrages',
    date: 'Décembre 2026',
    items: [
      'Export : le fichier des questionnaires contient maintenant toutes les passations, y compris celles en cours ou abandonnées sans réponse enregistrée. Cochez « Uniquement les participants ayant terminé » pour ne garder que les passations terminées.',
      'Export : nouvelle dernière colonne « redemarrages ». Elle indique combien de fois un participant a recommencé l’étude depuis le début, par exemple en rechargeant la page (0 = d’une traite). Ses premières réponses sont celles gardées dans le fichier. Signalez ces passations dans votre article, ou faites l’analyse avec et sans elles.',
    ],
  },
  {
    id: '2026-12-02-prereg-mise-en-forme',
    date: 'Décembre 2026',
    items: [
      'Préenregistrement : mettez vos réponses en forme (gras, italique, souligné, listes) avec les boutons au-dessus de chaque paragraphe. Le style apparaît dans l’aperçu, le PDF et les liens de consultation.',
      'Préenregistrement : les aides rappellent de préciser le rôle des variables (modérateur, médiateur, covariable), les contrôles de manipulation et d’attention, et les dates de collecte prévues.',
    ],
  },
  {
    id: '2026-11-30-demo-complete',
    date: 'Novembre 2026',
    items: [
      'Étude de démonstration : elle fait maintenant tout le parcours d’une étude, avec des données fictives. Préenregistrement verrouillé, 32 participants simulés, cahier de labo, écarts et description des données sont remplis : « Préparer le dépôt » produit une archive complète.',
      'Votre compte a l’ancienne démo ? Sur la carte « Démo MindCraft » du tableau de bord, cliquez sur « Remplacer la démo ». L’ancien projet de démo est supprimé, avec ce que vous y aviez ajouté ; vos autres projets ne sont pas touchés.',
    ],
  },
  {
    id: '2026-11-19-notice-jspsych',
    date: 'Novembre 2026',
    items: [
      'Consentement : un lien sous les boutons permet au participant d’imprimer la notice d’information et le formulaire de consentement, ou de les enregistrer en PDF, pour garder les contacts de l’équipe. Le même lien est proposé sur le message de fin. Activé par défaut ; désactivable dans la question Consentement et dans le message de fin.',
      'Documentation : un exemple pour intégrer une tâche jsPsych comme tâche externe (section 5.7).',
    ],
  },
  {
    id: '2026-11-17-videos-cote-a-cote',
    date: 'Novembre 2026',
    items: [
      'Vidéo : la « Largeur max » est maintenant appliquée, YouTube compris. Si vous l’aviez renseignée, vérifiez l’affichage de vos vidéos dans l’aperçu.',
      'Vidéo et audio : « Afficher les contrôles » fonctionne. Les contrôles sont masqués seulement si la lecture automatique est activée, sinon le participant ne pourrait pas lancer le média.',
      'Vidéo YouTube : la lecture automatique fonctionne, mais la vidéo démarre sans le son (les navigateurs l’imposent). Si le son compte, laissez les contrôles affichés ou déposez la vidéo comme fichier.',
      'Nouveau réglage « Côte à côte avec le contenu voisin » (texte, image, audio, vidéo) : activé sur deux contenus qui se suivent, il les place côte à côte, chacun sur la moitié de la largeur. Sur téléphone, ils passent l’un sous l’autre.',
      'Échelle en images : la loupe du zoom est placée sous l’image, pour ne plus la cacher.',
    ],
  },
  {
    id: '2026-11-09-masquage-mots-entiers',
    date: 'Novembre 2026',
    items: [
      'Vérifier les réponses libres : un masque ne s’applique plus à l’intérieur d’un autre mot. Masquer « Marie » ne touche plus « Mariette ». Si vous avez déjà exporté des réponses masquées, refaites l’export.',
    ],
  },
  {
    id: '2026-11-06-anonymisation',
    date: 'Novembre 2026',
    items: [
      'Export : nouveau bouton « Vérifier les réponses libres ». MindCraft research surligne ce qui pourrait identifier quelqu’un (nom, e-mail, téléphone, date…) ; vous choisissez ce qui est masqué. « Paul Durand » devient « [NOM] » dans les réponses aux questions de tous les exports (pas dans les résultats de tâches externes), et la vérification est notée dans le cahier de labo.',
    ],
  },
  {
    id: '2026-11-05-cahier-prereg',
    date: 'Novembre 2026',
    items: [
      'Cahier de labo : une correction s’affiche maintenant dans le même bloc que l’entrée corrigée, juste en dessous, à l’écran comme dans le PDF.',
      'Préenregistrement : nouveau bouton « Enregistrer le brouillon », à côté de « Verrouiller définitivement ».',
    ],
  },
  {
    id: '2026-11-02-sous-traitance',
    date: 'Novembre 2026',
    items: [
      'Conditions d’utilisation : nouvelle section 5.3 « Accord de sous-traitance (article 28 du RGPD) », à transmettre au DPO de votre établissement s’il vous la demande.',
    ],
  },
  {
    id: '2026-11-02-cgu',
    date: 'Novembre 2026',
    items: [
      'Conditions d’utilisation mises à jour (section 5, RGPD) : précisions sur l’hébergement, la notification d’une violation de données et le contact. Les prochaines modifications seront annoncées ici.',
    ],
  },
  {
    id: '2026-11-02-suppression-participant',
    date: 'Novembre 2026',
    items: [
      'Un participant vous demande d’effacer ses données ? « Réinitialiser les données » › « Un seul participant » : saisissez son identifiant (colonne participantId de l’export) et toutes ses données dans l’étude sont supprimées.',
    ],
  },
  {
    id: '2026-11-01-csv-excel',
    date: 'Novembre 2026',
    items: [
      'Onglet Export : option « Protéger les CSV pour Excel » (décochée par défaut). Une réponse qui commence par =, +, - ou @ reste du texte dans Excel au lieu d’être lue comme une formule.',
    ],
  },
  {
    id: '2026-11-01-comptes',
    date: 'Novembre 2026',
    items: [
      'Compte : changer d’adresse e-mail demande votre mot de passe, puis une confirmation par un lien envoyé à la nouvelle adresse.',
      '« Se déconnecter » et le changement de mot de passe déconnectent aussi vos autres appareils.',
    ],
  },
  {
    id: '2026-11-01-apercu',
    date: 'Novembre 2026',
    items: [
      'Faire relire une étude : « Lien participation » donne un lien d’aperçu à envoyer à des collègues, même sans compte MindCraft research. Les anciens liens « ?preview=1 » ne fonctionnent plus : utilisez le bouton « Prévisualiser » ou ce nouveau lien.',
    ],
  },
  {
    id: '2026-11-01-formule',
    date: 'Novembre 2026',
    items: [
      'Question « Calcul automatique » : un message signale tout de suite une formule mal écrite ou un code de variable inconnu.',
    ],
  },
  {
    id: '2026-10-27-import-limesurvey',
    date: 'Octobre 2026',
    items: [
      'Import LimeSurvey : la mise en forme des textes est mieux conservée (couleurs, surlignage, gras, tailles, tableaux), plus de conditions sont reprises, et une image choisie peut être réaffichée plus loin.',
    ],
  },
  {
    id: '2026-10-26-cases-min-max',
    date: 'Octobre 2026',
    items: [
      'Cases à cocher : vous pouvez fixer un nombre minimum et maximum de réponses (facultatif).',
    ],
  },
  {
    id: '2026-10-26-reprise-choix',
    date: 'Octobre 2026',
    items: [
      'Classement et Matrice peuvent reprendre les choix cochés d’une question à cases à cocher, ou les mots rangés dans une catégorie d’un glisser-déposer (en plus des listes de mots).',
    ],
  },
  {
    id: '2026-10-26-images-limesurvey',
    date: 'Octobre 2026',
    items: [
      'Import LimeSurvey : vos images sont reprises si vous importez un .zip contenant le .lss et les images (export des ressources du questionnaire). Chaque image devient une question « Image », à sa place dans le texte.',
    ],
  },
  {
    id: '2026-10-23-qualtrics',
    date: 'Octobre 2026',
    items: [
      'Importer une étude accepte aussi un questionnaire Qualtrics (.qsf) : questions, codes, sauts de page, conditions simples, fin anticipée, tirage au sort entre blocs et traductions sont repris.',
      'Le « Saut de page » d’un bloc de questions s’enregistre désormais correctement.',
    ],
  },
  {
    id: '2026-10-23-limesurvey',
    date: 'Octobre 2026',
    items: [
      'Importer une étude accepte aussi un questionnaire LimeSurvey (.lss ou .lsa) : questions, codes, conditions simples et traductions sont repris ; l’aperçu signale ce qui reste à refaire.',
    ],
  },
  {
    id: '2026-10-23',
    date: 'Octobre 2026',
    items: [
      'Importer une étude : dans un projet, créez une étude à partir d’un fichier .json ou .zip exporté de MindCraft research (ou écrit selon le format documenté). Un aperçu montre ce qui sera créé avant de valider ; l’étude arrive en brouillon.',
      'Onglet Export : « Structure + fichiers (ZIP) » emporte aussi les images, sons et vidéos de l’étude, pour la recréer à l’identique.',
    ],
  },
  {
    id: '2026-10-20',
    date: 'Octobre 2026',
    items: [
      'MindCraft research passe en v0.2.0, version de référence à partir du 19 octobre 2026 : préenregistrement, cahier de laboratoire et préparation du dépôt des données.',
      'Citer MindCraft research : citez la version utilisée pendant votre collecte (v0.1.0 avant le 19 octobre 2026, v0.2.0 ensuite). Le codebook et le README de dépôt l’indiquent automatiquement.',
    ],
  },
  {
    id: '2026-10-18',
    date: 'Octobre 2026',
    items: [
      'Onglet Open Science : « Préparer le dépôt » rassemble en une archive (.zip) vos données, le codebook, le préenregistrement, un README et vos scripts. Vous vérifiez chaque fichier, remplacez les identifiants par des numéros, excluez des participants, puis déposez l’archive sur Recherche Data Gouv, Nakala ou Zenodo.',
    ],
  },
  {
    id: '2026-10-17',
    date: 'Octobre 2026',
    items: [
      'Onglet Open Science : décrivez aussi vos données (auteurs, contact, licence, accès, période de collecte, recrutement, anonymisation…), comme le demandent les entrepôts de données. MindCraft research propose ce qu’elle peut déduire de l’étude ; vous validez et modifiez.',
    ],
  },
  {
    // Regroupe les annonces 2026-10-9 à 2026-10-15 (préenregistrement,
    // écarts, code aléatoire, temps limite, e-mail du PDF, avancement,
    // simplifications), réécrites plus court. Garde l'id de la dernière
    // annonce : qui l'a déjà vue ne revoit pas le pop-up.
    id: '2026-10-15',
    date: 'Octobre 2026',
    items: [
      'Nouvel onglet « Préenregistrement » : rédigez, puis verrouillez. Vous obtenez un PDF et des liens à partager. Fait ailleurs, ou pas de préenregistrement ? Indiquez-le.',
      'Les écarts au préenregistrement sont repérés automatiquement, dans un tableau à joindre à l’article.',
      '« Avancement de l’étude », dans la colonne de gauche : où en est chaque étape.',
      'Questionnaire : temps limite par bloc, avec ou sans compte à rebours.',
      'Code aléatoire : chaque code est unique dans l’étude.',
      'Plus simple : « Mise en forme » et « Langues » réunis en un onglet ; les info-bulles ⓘ s’ouvrent aussi au clic.',
    ],
  },
  {
    // Regroupe les annonces 2026-10-1 à 2026-10-8.
    id: '2026-10-8',
    date: 'Octobre 2026',
    items: [
      'Nouvel onglet « Cahier de labo » : notez passations, incidents et décisions. Chaque note est datée et ne se modifie plus.',
      'Dès le premier participant, MindCraft research garde une copie de l’étude telle que vue par les participants.',
      'Plus d’erreur quand beaucoup de participants arrivent en même temps (en amphi, par exemple).',
      'Export : option « Uniquement les participants ayant terminé », et type d’appareil en option.',
      'Design : délai après lequel une passation inachevée est comptée comme abandonnée.',
      'Images : taille au choix, zoom en option.',
      'Conditions d’utilisation mises à jour : seul le type d’appareil des participants est enregistré.',
    ],
  },
  {
    // Regroupe les annonces 2026-09-2 et 2026-09-4.
    id: '2026-09-4',
    date: 'Septembre 2026',
    items: [
      'Étude en plusieurs langues : traduisez les textes et diffusez un lien par langue.',
      'Mise en forme de l’étude : taille du texte, couleurs, police, libellés des boutons…',
      'Nouvelles questions « Liste de mots » et « Code aléatoire » ; matrices avec curseur.',
      'Conditions d’affichage combinables (ET / OU).',
      'Tâches : réponse attendue et feedback par catégorie ; mode plein écran pour l’eye-tracking et l’EEG.',
      'Chaque suppression demande une confirmation.',
    ],
  },
]
