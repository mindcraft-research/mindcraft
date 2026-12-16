// SPDX-License-Identifier: AGPL-3.0-or-later
import { Html, Head, Main, NextScript } from 'next/document'

/**
 * Document de base de MindCraft.
 * - lang="fr" : indispensable pour le SEO et l'accessibilité (lecteurs d'écran).
 *   Sur les pages de passation, la langue réelle de l'étude remplace ensuite
 *   « fr » (voir pages/run/[studyId].jsx).
 * - Pages de passation (/run/…) : traduction automatique du navigateur bloquée.
 *   Elle modifie la page en cachette et peut la faire planter (« Application
 *   error: a client-side exception »). Et un·e participant·e doit répondre à la
 *   version de l'étude préparée par le·la chercheur·se, pas à une traduction
 *   automatique.
 * - Métadonnées partagées par toutes les pages : favicon, theme-color, etc.
 *   Les meta spécifiques à chaque page (title, description, OG) sont définies
 *   dans le <Head> de chaque composant page.
 */
export default function Document({ passation }) {
  return (
    <Html lang="fr" {...(passation ? { translate: 'no', className: 'notranslate' } : {})}>
      <Head>
        {/* Favicon (à remplacer par un vrai .ico/.png si besoin) */}
        <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
        {/* Couleur de l'interface du navigateur (mobile) */}
        <meta name="theme-color" content="#0B0C17" />
        {/* Référencement */}
        <meta name="robots" content="index,follow" />
        {passation && <meta name="google" content="notranslate" />}
      </Head>
      <body>
        <Main />
        <NextScript />
      </body>
    </Html>
  )
}

Document.getInitialProps = async (ctx) => {
  const initialProps = await ctx.defaultGetInitialProps(ctx)
  return { ...initialProps, passation: typeof ctx.pathname === 'string' && ctx.pathname.startsWith('/run/') }
}
