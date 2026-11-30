import type { QuoteStoryConfig } from './types'

const img = (name: string) => `/proposals/prosper-nwt-2026/${name}.jpg`

/** Prosper NWT · Workshop Recording, Clean Books, Better Cash Flow, Norman Wells (quote BI-261130). Wording from the quote text. */
export const prosperNwt2026: QuoteStoryConfig = {
  key: 'prosper-nwt-2026',
  title: 'Workshop Recording, Clean Books, Better Cash Flow',
  sections: [
    {
      kind: 'hero',
      eyebrow: 'Prosper NWT · Norman Wells',
      title: 'Workshop Recording',
      subtitle: 'Clean Books, Better Cash Flow, recorded on December 4 so business owners across the NWT can watch it when they’re ready.',
      image: { src: img('hero-norman-wells-autumn'), alt: 'Norman Wells from the air in autumn, with yellow trees and the Mackenzie River beyond', focus: '50% 60%' },
      opener: 'Before you read on: to make this happen, I need to move some things around with a current client, and that conversation will tell me whether December 4 is possible. I wanted to send the quote first to see if you’re interested. If you are, please don’t sign or pay a deposit yet. Just tell me which package you’d like, and I’ll confirm either way.',
      from: 'Josh Ferguson',
    },
    {
      kind: 'text-image',
      eyebrow: 'How it works',
      title: 'Clear to hear, easy to read',
      paragraphs: [
        'A wireless mic on the presenter and a room mic for questions. The slides are recorded straight from the presenter’s computer, so every number stays readable.',
        'Two cameras cover the day: a wide shot of the room and a close shot of the presenter. Then we edit it into video people can follow at their own pace, with the slides shown alongside.',
      ],
      quote: 'A working session about money. Keep it plain, practical and easy to find your way around.',
      image: { src: img('studio-mic'), alt: 'A woman in headphones speaking into a studio microphone' },
      side: 'right',
    },
    {
      kind: 'kinds',
      eyebrow: 'Investment',
      title: 'Three packages',
      body: 'Each package builds on the one before. A $1,500 travel surcharge is added to whichever package you choose. All prices before tax.',
      kinds: [
        { name: 'Base · $7,500', detail: 'The full day recorded on two cameras, edited into the full workshop with the slides and chapter markers, so people can jump to the part they need.', image: { src: img('on-camera-at-desk'), alt: 'A man seated at a desk with two flags, speaking to camera' } },
        { name: 'Standard · $9,000', detail: 'Adds topic videos: one short video for each topic on the agenda, each with its own title, so a business owner can watch just the part they need.', image: { src: img('papers-on-desk'), alt: 'Three people at a desk covered in papers and binders, seen from above' } },
        { name: 'Premium · $11,500', detail: 'Adds highlight videos for social media to promote the recording, and 40 edited photographs of the day.', image: { src: img('camera-by-river'), alt: 'A smiling photographer holding a camera beside a river' } },
      ],
      footnote: 'At checkout you can also add the media buyout: the raw footage from the day, at 50% of the package price.',
    },
    {
      kind: 'billing',
      eyebrow: 'How it works from here',
      title: 'Booking, reviews and delivery',
      points: [
        { title: 'First, a check on our side', detail: 'To make December 4 work, I need to move some things around with a current client. Tell me which package you’d like, and please don’t sign or pay a deposit yet. Once I’ve had that conversation, I’ll confirm whether it’s possible.' },
        { title: 'To book', detail: 'Once I confirm, you sign here and pay the 30% deposit to hold the date.' },
        { title: 'Media buyout', detail: 'Normally 75% of the project cost if added later. Added at booking, it’s 50% of the package price. Tick it at checkout if you want it.' },
        { title: 'Turnaround', detail: 'First cuts within 15 business days of the workshop. The holiday break may add a week.' },
        { title: 'Reviews', detail: 'Two rounds of revisions on each edit. Consolidated feedback within 5 business days per round.' },
        { title: 'Delivery', detail: 'Through the Breaking Ice client portal, where your team can watch cuts, leave notes and download files. 1080p MP4, with captions and subtitles on request.' },
        { title: 'Payment', detail: 'Payment other than credit card is preferred; credit card processing adds 3%.' },
      ],
    },
    {
      kind: 'close',
      title: 'A note before you read on',
      note: 'The job is simple: keep the presenter easy to hear, the slides easy to read and the day easy to find your way around. Thank you. We look forward to working together.',
      from: 'Josh',
      cta: 'Read the full quote',
      image: { src: img('town-from-above'), alt: 'Norman Wells from above, with streets of houses and hills on the horizon', focus: '50% 55%' },
    },
  ],
}
