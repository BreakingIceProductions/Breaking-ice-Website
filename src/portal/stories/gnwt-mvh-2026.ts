import type { QuoteStoryConfig } from './types'

const img = (name: string) => `/proposals/gnwt-mvh-2026/${name}.jpg`

/** GNWT – Mackenzie Valley Highway · Route Reference Videos, Norman Wells to the Sahtu–Gwich’in border (quote BI-261129, revised Dec 2, 2026). Wording from the approved quote text. */
export const gnwtMvh2026: QuoteStoryConfig = {
  key: 'gnwt-mvh-2026',
  title: 'Route Reference Videos, Norman Wells to the Sahtu–Gwich’in border',
  sections: [
    {
      kind: 'hero',
      eyebrow: 'GNWT · Mackenzie Valley Highway',
      title: 'Route Reference Videos, Norman Wells to the Sahtu–Gwich’in border',
      subtitle: 'The proposed route from the air, recorded in both directions, as working references for the project team.',
      image: { src: img('hero-road-lake-snowy-ridge'), alt: 'A gravel road running beside a long lake below a snow-covered ridge, seen from a helicopter', focus: '60% 55%' },
      opener: 'In 2025 we flew the southern stretch of the proposed Mackenzie Valley Highway, Norman Wells to Wrigley, and turned it into reference video for the project team. This quote covers the next stretch north: Norman Wells to the Sahtu–Gwich’in border. That is the section where the route is settled and follows the winter road, so the line will read clearly from the air, even under snow.',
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
      title: 'One package · $9,850',
      body: 'The route in both directions, north to the border and back, with travel included. Price before tax.',
      kinds: [
        { name: 'Full-route videos', detail: 'Northbound and southbound. The project team can scrub through to see any section of the corridor.', image: { src: img('winding-road-snowy-ridge'), alt: 'A road curving through snowy forest toward a lake and a cloud-topped ridge' } },
        { name: 'Points-of-interest video', detail: 'Takes viewers to each place of note along the route, with a title for each one.', image: { src: img('bridge-over-creek'), alt: 'A bridge crossing a creek between snowy banks, seen from above through the helicopter window' } },
      ],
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
      title: 'Norman Wells to the border, and back',
      paragraphs: [
        'We install the 360 camera on the helicopter in Norman Wells and run a ground test. Then we record the northbound flight along the proposed route to the Sahtu–Gwich’in border, and the southbound return. GNWT’s KMZ route files are loaded so the pilot can fly right on the line. Batteries and media are swapped at fuel stops so the route is covered without gaps.',
        'The helicopter, pilot and fuel are arranged and paid for by GNWT, as on the 2025 flight. The flight needs to be with Canadian Helicopters, the only operator with a mount for our 360 camera. The price includes $2,500 for travel. It covers one flight from Norman Wells to Edmonton, the fee to move an existing flight, and housing.',
        'Long helicopter flights in the North depend on weather and visibility. If the flight is delayed or cut short, we work with the operator and the project team to reschedule the uncovered section. If the day runs short, Fort Good Hope is the turnaround point. The stretch north of the border can be flown later, from Inuvik, once a route is chosen.',
      ],
      image: { src: img('helicopter-on-meadow'), alt: 'A red and white helicopter parked in a brown meadow with patches of snow', focus: '50% 55%' },
      side: 'left',
    },
    {
      kind: 'billing',
      eyebrow: 'How it works from here',
      title: 'Booking, reviews and delivery',
      points: [
        { title: 'To book', detail: 'A 30% deposit is required to proceed.' },
        { title: 'Reviews', detail: 'Two rounds of revisions on each video. Consolidated feedback within 5 business days per round.' },
        { title: 'Delivery', detail: 'Through the Breaking Ice client portal, where your team can watch cuts, leave notes and download files. The photography from your 2025 Norman Wells to Wrigley flight is there too, so both stretches of the route will sit in one place.' },
        { title: 'Files', detail: '1080p H.264 MP4, with a 4K master on request. Captions and subtitles on request.' },
        { title: 'Rights', detail: 'GNWT receives full, unrestricted rights to the final videos. Your team, including communications staff, can share them anywhere, as often as you like, media included. A full buyout of the raw 360 files is 50% of the project cost if committed at signing, or 75% afterward.' },
        { title: 'Travel and payment', detail: 'Travel is included; any other travel the job needs is itemized, approved in advance and billed at cost. Payment other than credit card is preferred; credit card processing adds 3%.' },
      ],
    },
    {
      kind: 'close',
      title: 'A note before you read on',
      note: 'These are working references for people planning a road, so we keep them clear, accurate and easy to find your way around. This flight covers the route from Norman Wells to the Sahtu–Gwich’in border, the stretch where the line is settled. Thank you. We look forward to working together.',
      from: 'Josh',
      cta: 'Read the full quote',
      image: { src: img('river-bend-clouds'), alt: 'A wide river bending through forest under heavy cloud', focus: '50% 60%' },
    },
  ],
}
