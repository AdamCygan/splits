import { absoluteUrl, site } from '#/config/site'
import {
  BILLING_INTERVALS,
  PRO_PRICES,
  BillingInterval,
  PLAN_NAMES,
} from '#/features/billing/domain/plans'
import type { Locale } from '#/i18n/config'
import { commonMessages } from '#/i18n/messages/common'
import { marketingMessages } from '#/i18n/messages/marketing'
import { promoVideoFiles, promoVideoMeta } from './video'
import { PlanCode } from '#/features/auth/data/dto'

const BILLING_DURATION: Readonly<Record<BillingInterval, string>> = {
  [BillingInterval.Month]: 'P1M',
  [BillingInterval.Year]: 'P1Y',
}

/** Trzy oferty z cennika: Free, Pro miesięczne i Pro roczne. */
function pricingOffers(): Array<Record<string, unknown>> {
  const pro = BILLING_INTERVALS.map((interval) => {
    const isMonth = interval === BillingInterval.Month

    const offerName = isMonth ? 'Pro (monthly)' : 'Pro (yearly)'

    const url = absoluteUrl({ path: `/register?plan=pro&interval=${interval}` })

    return {
      '@type': 'Offer',
      name: offerName,
      price: PRO_PRICES[interval],
      priceCurrency: 'USD',
      priceSpecification: {
        '@type': 'UnitPriceSpecification',
        price: PRO_PRICES[interval],
        priceCurrency: 'USD',
        billingDuration: BILLING_DURATION[interval],
        valueAddedTaxIncluded: true,
      },
      url,
    }
  })

  return [
    {
      '@type': 'Offer',
      name: PLAN_NAMES[PlanCode.Free],
      price: 0,
      priceCurrency: 'USD',
      url: absoluteUrl({ path: '/register' }),
    },
    ...pro,
  ]
}

export interface LandingJsonLdProps {
  locale: Locale
}

/**
 * Dane strukturalne schema.org dla strony głównej. Google używa ich do wyników
 * rozszerzonych (FAQ, wideo, cena aplikacji). Sprawdzisz je w:
 * https://search.google.com/test/rich-results
 */
export function landingJsonLd(
  props: LandingJsonLdProps,
): Array<Record<string, unknown>> {
  const { locale } = props

  const common = commonMessages[locale]
  const marketingMessage = marketingMessages[locale]
  const video = promoVideoFiles({ locale })

  return [
    {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'Organization',
          '@id': absoluteUrl({ path: '/#organization' }),
          name: site.name,
          url: site.url,
          logo: absoluteUrl({ path: '/icon-512.png' }),
          email: site.supportEmail,
        },
        {
          '@type': 'WebSite',
          '@id': absoluteUrl({ path: '/#website' }),
          url: site.url,
          name: site.name,
          inLanguage: locale,
          publisher: { '@id': absoluteUrl({ path: '/#organization' }) },
        },
        {
          '@type': 'SoftwareApplication',
          name: site.name,
          url: site.url,
          description: common.seo.description,
          applicationCategory: 'BusinessApplication',
          applicationSubCategory: 'Time tracking',
          operatingSystem: 'Web',
          inLanguage: locale,
          image: absoluteUrl({ path: site.ogImage }),
          publisher: { '@id': absoluteUrl({ path: '/#organization' }) },
          offers: pricingOffers(),
        },
        {
          '@type': 'VideoObject',
          name: marketingMessage.video.name,
          description: marketingMessage.video.description,
          thumbnailUrl: [absoluteUrl({ path: video.poster.webp })],
          contentUrl: absoluteUrl({ path: video.src }),
          uploadDate: promoVideoMeta.uploadDate,
          duration: promoVideoMeta.durationIso[locale],
          inLanguage: locale,
        },
        {
          '@type': 'FAQPage',
          mainEntity: marketingMessage.faq.items.map(
            ({ question, answer }) => ({
              '@type': 'Question',
              name: question,
              acceptedAnswer: { '@type': 'Answer', text: answer },
            }),
          ),
        },
      ],
    },
  ]
}
