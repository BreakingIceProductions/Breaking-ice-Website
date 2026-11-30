import type { QuoteStoryConfig } from './types'

const img = (name: string) => `/proposals/gnwt-mvh-2026/${name}.jpg`

/** GNWT – Mackenzie Valley Highway · Route Reference Videos, Norman Wells to Inuvik (quote BI-261129). Wording from the approved quote text. */
export const gnwtMvh2026: QuoteStoryConfig = {
  key: 'gnwt-mvh-2026',
  title: 'Route Reference Videos, Norman Wells to Inuvik',
  sections: [
    {
      kind: 'hero',
      eyebrow: 'GNWT · Mackenzie Valley Highway',
      title: 'Route Reference Videos, Norman Wells to Inuvik',
      subtitle: 'The proposed route from the air, recorded in both directions, as working references for the project team.',
      image: { src: img('hero-road-lake-snowy-ridge'), alt: 'A gravel road running beside a long lake below a snow-covered ridge, seen from a helicopter', focus: '60% 55%' },
      opener: 'In 2025 we flew the southern stretch of the proposed Mackenzie Valley Highway, Norman Wells to Wrigley, and turned it into reference video for the project team. This quote covers the northern stretch: Norman Wells to Inuvik.',
      from: 'Josh Ferguson',
    },
    {
      kind: 'text-image',
      eyebrow: 'How it works',
      title: 'A camera on the nose, the whole route on video',
      paragraphs: [
        'A 360 camera mounted on the nose of the helicopter records the flight along the proposed route.',
        'From that footage we make a full-route video, start to finish, so anyone on the project can see any section of the corridor from the air, and a points-of-interest video that stops at each place of note.',
      ],
      quote: 'Plain and useful: clear, accurate and easy to find your way around.',
      image: { src: img('escarpment-cut-line'), alt: 'A straight cut line through spruce forest beside a rocky escarpment, under a cloudy sky' },
      side: 'right',
    },
    {
      kind: 'kinds',
      eyebrow: 'Investment',
      title: 'Three packages',
      body: 'Every package covers the route in both directions, plus a flat $2,500 travel fee. All prices before tax.',
      kinds: [
        { name: 'Base · $9,000', detail: 'Full-route videos, northbound and southbound. The project team can scrub through to see any section of the corridor.', image: { src: img('winding-road-snowy-ridge'), alt: 'A road curving through snowy forest toward a lake and a cloud-topped ridge' } },
        { name: 'Standard · $11,000', detail: 'Adds the points-of-interest video. It takes viewers to each place of note along the route, with a title for each one.', image: { src: img('bridge-over-creek'), alt: 'A bridge crossing a creek between snowy banks, seen from above through the helicopter window' } },
        { name: 'Premium · $13,000', detail: 'Adds aerial photographs: still photographs of the places of note, selected, edited and coloured.', image: { src: img('snowy-cliff-over-water'), alt: 'A snow-covered hillside with a rocky cliff at the top, rising above dark water' } },
      ],
      footnote: 'Everything is colour-matched to the 2025 Norman Wells to Wrigley videos, so the two halves of the route read as one record.',
    },
    {
      kind: 'gallery',
      images: [
        { src: img('road-toward-ridge'), alt: 'A straight gravel road through spruce forest, heading toward a long ridge on the horizon' },
        { src: img('riverside-community'), alt: 'A small community along a wide river, with a snow-capped ridge beyond' },
        { src: img('river-bend-clouds'), alt: 'A wide river bending through forest under heavy cloud' },
        { src: img('lake-snowy-shoreline'), alt: 'A calm lake reflecting clouds, its shoreline edged with snowy spruce' },
      ],
      caption: 'From the 2025 flight, Norman Wells to Wrigley.',
    },
    {
      kind: 'text-image',
      eyebrow: 'The flight',
      title: 'Norman Wells to Inuvik, and back',
      paragraphs: [
        'We install the 360 camera on the helicopter in Norman Wells and run a ground test. Then we record the northbound flight along the proposed route, and the southbound return. Batteries and media are swapped at fuel stops so the route is covered without gaps.',
        'The helicopter, pilot and fuel are arranged and paid for by GNWT, as on the 2025 flight. A flat travel fee of $2,500 applies to every package. It covers one flight from Norman Wells to Edmonton, the fee to move an existing flight, and housing.',
        'Long helicopter flights in the North depend on weather and visibility. If the flight is delayed or cut short, we work with the operator and the project team to reschedule the uncovered section.',
      ],
      image: { src: img('helicopter-on-meadow'), alt: 'A red and white helicopter parked in a brown meadow with patches of snow', focus: '50% 55%' },
      side: 'left',
    },
    {
      kind: 'text-image',
      eyebrow: 'Optional add-on · any package',
      title: 'Raw footage buyout',
      paragraphs: [
        'All raw 360 footage on a hard drive, shipped.',
        'It’s 50% of the package price when added at booking, and 75% if added later.',
        'GNWT receives full, unrestricted rights to the final videos and photographs either way. The raw 360 footage stays with Breaking Ice Productions unless the buyout is selected.',
      ],
      image: { src: img('lake-snowy-shoreline'), alt: 'A calm lake reflecting clouds, its shoreline edged with snowy spruce' },
      side: 'right',
    },
    {
      kind: 'billing',
      eyebrow: 'How it works from here',
      title: 'Booking, reviews and delivery',
      points: [
        { title: 'To book', detail: 'A 30% deposit for the chosen package is required to proceed.' },
        { title: 'Reviews', detail: 'Two rounds of revisions on each video. Consolidated feedback within 5 business days per round.' },
        { title: 'Delivery', detail: 'Through the Breaking Ice client portal, where your team can watch cuts, leave notes and download files. Your 2025 Norman Wells to Wrigley videos and photography are there too, so both halves of the route sit in one place.' },
        { title: 'Files', detail: '1080p H.264 MP4, with a 4K master on request. Captions and subtitles on request.' },
        { title: 'Travel and payment', detail: 'The flat $2,500 travel fee applies to every package; any other travel the job needs is itemized, approved in advance and billed at cost. Payment other than credit card is preferred; credit card processing adds 3%.' },
      ],
    },
    {
      kind: 'close',
      title: 'A note before you read on',
      note: 'These are working references for people planning a road, so we keep them clear, accurate and easy to find your way around. With this flight, the two halves of the route read as one record. Thank you. We look forward to working together.',
      from: 'Josh',
      cta: 'Read the full quote',
      image: { src: img('river-bend-clouds'), alt: 'A wide river bending through forest under heavy cloud', focus: '50% 60%' },
    },
  ],
}
