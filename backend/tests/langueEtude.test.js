// SPDX-License-Identifier: AGPL-3.0-or-later
// Langue d'origine d'une étude (« Langue de l'étude ») : une étude rédigée
// directement en anglais est servie en anglais avec le lien simple, sans
// traduction à faire.

import { describe, it, expect } from 'vitest'
import { createRequire } from 'module'

const require = createRequire(import.meta.url)
const { resolveLang, applyTranslations, completeness } = require('../src/lib/i18nCatalog')

const etude = (i18n) => ({
  metadata: { i18n },
  blocks: [{ id: 'b1', type: 'INSTRUCTION', order: 0, settings: { title: 'Welcome', content: '<p>Hello</p>' } }],
})

describe('langue de l’étude', () => {
  it('sans réglage : français', () => {
    expect(resolveLang({ metadata: {} }, '')).toBe('fr')
  })

  it('étude en anglais : lien simple et ?lang=en servis en anglais, textes inchangés', () => {
    const e = etude({ defaultLang: 'en', languages: [], translations: {} })
    expect(resolveLang(e, '')).toBe('en')
    expect(resolveLang(e, 'en')).toBe('en')
    expect(applyTranslations(e, 'en')).toBe(e)
  })

  it('étude en anglais traduite en français : ?lang=fr applique la traduction', () => {
    const e = etude({ defaultLang: 'en', languages: ['fr'], translations: { fr: { 'b:b1:title': 'Bienvenue' } } })
    expect(resolveLang(e, 'fr')).toBe('fr')
    expect(applyTranslations(e, 'fr').blocks[0].settings.title).toBe('Bienvenue')
    expect(completeness(e, 'fr').done).toBe(1)
  })
})
