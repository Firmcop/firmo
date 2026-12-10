// The four Firmcop Spaces brands: what each one sells, its page address, and the words on its card and page.
// Server-written into the home page (brand cards) and each brand page (/containers, /a-frames, /pods-cabins, /steel),
// so search engines and link previews see the real text. The page's own script adds that brand's designs and projects.
// Only facts Firmcop has confirmed go here: no prices, sizes or lead times.
const MEDIA = 'storage/v1/object/public/media/';
const BRANDS = [
  {
    key: 'containers', path: '/containers', num: '01', name: 'Container Sales & Fabrication', short: 'Containers', tag: 'Containers',
    type: 'containers', works: ['Container'],
    title: 'Firmcop Containers · Container sales and fabrication in Kenya',
    description: 'Buy a 20 ft or 40 ft shipping container, or have Firmcop fit it out as a home, site office, shop or café. Made in our Utawala yard, delivered and installed across Kenya.',
    card: { blurb: 'Buy a container as it is, or have us fit it out as a home, office, shop or café.', chips: ['20 ft & 40 ft sales', 'Site offices', 'Homes & cafés'],
      img: 'imported/mvkwsqst-3ojd-1788288139516-mdr9y8ddmc.webp', label: 'Photo', alt: 'A 20 ft container office built by Firmcop in Nyahururu' },
    hero: { h1: 'Buy a container, or have it built into something.', lede: 'Plain 20 ft and 40 ft units for storage and transport, or fully fitted homes, site offices, shops and cafés made in our Utawala yard.',
      img: 'library/container-homes/1796586472096-whatsapp-image-2026-12-06-at-10.37.37-pm.jpeg', label: 'Photo · 40 ft container home, Nanyuki', alt: 'A 40 ft container home built by Firmcop in Nanyuki', cta: 'Get a container quote' },
    sections: [{ kind: 'panels', title: 'Two ways to buy', items: [
      { eyebrow: 'Sales', stock: true, title: 'Container as it is', text: 'For storage, transport or your own conversion. Delivered to your site.', list: ['20 ft standard', '40 ft standard', '40 ft high cube'], note: 'Ask us for current stock and prices.', link: ['See what is in stock', '#stock'] },
      { dark: true, eyebrow: 'Fabrication', title: 'Built into a space', text: 'Insulated, wired, plumbed and finished, then delivered and installed.', chips: ['Homes', 'Site offices', 'Shops & kiosks', 'Cafés'], link: ['See container designs', '#designs'] },
    ] }],
    designs: 'Container designs', quote: { h: 'Tell us what you need the container for.', p: 'Size, use and site location are enough to start a quote.' },
  },
  {
    key: 'aframes', path: '/a-frames', num: '02', name: 'A-Frames', short: 'A-Frames', tag: 'A-Frames',
    type: 'aframes', works: ['A-frame'],
    title: 'Firmcop A-Frames · A-frame homes and getaways in Kenya',
    description: 'Steep-roofed A-frame homes, getaways and lodges, framed and finished in the Firmcop yard in Utawala and raised on your plot anywhere in Kenya.',
    card: { blurb: 'Steep-roofed A-frame homes and getaways, framed in our yard and raised on your plot.', chips: ['Getaways', 'Family homes', 'Lodges'],
      img: 'library/ai-photos/classic-aframe-40-mwv2z8sj.jpg', label: 'AI illustration', alt: 'AI illustration of a Firmcop A-frame house' },
    hero: { h1: 'A-frame homes and getaways, framed in our yard.', lede: 'Steep-roofed A-frames for holiday plots, lodges and family homes. Framed and finished in Utawala, then raised on your plot.',
      img: 'library/ai-photos/classic-aframe-40-mwv2z8sj.jpg', label: 'AI illustration', alt: 'AI illustration of a Firmcop A-frame house', cta: 'Get an A-frame quote' },
    sections: [{ kind: 'tiles', title: 'What people build them for', items: [
      { title: 'Getaways', text: 'A weekend place on a holiday plot, or a unit to let out.' },
      { title: 'Family homes', text: 'Larger A-frames with a loft for bedrooms.' },
      { dark: true, title: 'Lodges & clusters', text: 'Several units on one site for a camp or lodge.' },
    ] }],
    designs: 'A-frame designs', quote: { h: 'Have a plot in mind?', p: 'Tell us where it is and how many people the A-frame is for.' },
  },
  {
    key: 'cabins', path: '/pods-cabins', num: '03', name: 'Pods & Cabins', short: 'Pods & Cabins', tag: 'Pods & Cabins',
    type: 'cabins', works: ['Cabin'],
    title: 'Firmcop Pods & Cabins · Sleeping pods, garden offices and cabins in Kenya',
    description: 'Compact pods and cabins for guest rooms, rentals, staff housing and garden offices. Made in the Firmcop yard in Utawala and set on your plot.',
    card: { blurb: 'Compact pods and cabins for guest rooms, rentals and garden offices.', chips: ['Sleeping pods', 'Garden offices', 'Rental cabins'],
      img: 'library/ai-photos/concept-veranda-cabin-two-bed-mxc7zqep.jpg', label: 'AI illustration', alt: 'AI illustration of the Firmcop two-bedroom veranda cabin' },
    hero: { h1: 'Pods and cabins for guests, rentals and work.', lede: 'Compact buildings for an extra bedroom, a rental unit or a quiet office in the garden. Made in our yard and set on your plot.',
      img: 'library/ai-photos/concept-veranda-cabin-two-bed-mxc7zqep.jpg', label: 'AI illustration · two-bedroom veranda cabin concept', alt: 'AI illustration of the Firmcop two-bedroom veranda cabin', cta: 'Get a cabin quote' },
    sections: [{ kind: 'panels', title: 'Pod or cabin?', items: [
      { eyebrow: 'Pods', title: 'One room, quick to place', text: 'A single sleeping or working room. Good for glamping sites, guest rooms and backyard offices.', chips: ['Sleeping pods', 'Garden offices', 'Guest rooms'] },
      { dark: true, eyebrow: 'Cabins', title: 'A small home, ready to live in', text: 'One or two bedrooms with a kitchen and bathroom. Good for rentals, staff housing and small homes.', chips: ['Rental cabins', 'Staff housing', 'Starter homes'] },
    ] }],
    designs: 'Pod & cabin designs', quote: { h: 'What will the space be used for?', p: 'Tell us the use, the number of rooms and where it will sit.' },
  },
  {
    key: 'steel', path: '/steel', num: '04', name: 'Steel Structures', short: 'Steel', tag: 'Steel',
    type: 'steel', works: ['Steel'],
    title: 'Firmcop Steel Structures · Warehouses, showrooms and canopies in Kenya',
    description: 'Steel frames for warehouses, showrooms, sheds and canopies, cut and welded in the Firmcop yard in Utawala and erected on your site by the same team.',
    card: { blurb: 'Steel frames for warehouses, showrooms, sheds and canopies, made and put up by us.', chips: ['Warehouses', 'Showrooms', 'Canopies'],
      img: 'library/ai-photos/concept-steel-showroom-mxc7zqta.jpg', label: 'AI illustration', alt: 'AI illustration of a Firmcop double-storey steel showroom' },
    hero: { h1: 'Steel buildings for business, made and put up by us.', lede: 'Warehouses, showrooms, sheds and canopies. The frame is cut and welded in our Utawala yard, then erected on your site by the same team.',
      img: 'library/ai-photos/concept-steel-showroom-mxc7zqta.jpg', label: 'AI illustration · steel showroom concept', alt: 'AI illustration of a Firmcop double-storey steel showroom', cta: 'Get a steel quote' },
    sections: [
      { kind: 'tiles', title: 'What we build', items: [
        { title: 'Warehouses', text: 'Storage and light industry.' }, { title: 'Showrooms', text: 'Glazed fronts for retail and display.' },
        { title: 'Sheds', text: 'Farm, workshop and parking sheds.' }, { dark: true, title: 'Canopies', text: 'Covered walkways, forecourts and parking.' },
      ] },
      { kind: 'checklist', title: 'What we need for a quote', text: 'Steel is priced on size and use. Send these and we will come back with a quote.',
        items: ['What the building is for', 'Rough length, width and height', 'Site location', 'Drawings or photos of the site, if you have them'] },
    ],
    designs: 'Steel designs', quote: { h: 'Planning a steel building?', p: 'Send the use, size and location. Photos of the site help.' },
  },
];

const steelArt = '<svg viewBox="0 0 240 160" class="steelart" role="img" aria-label="Drawing of a steel portal frame"><g fill="none" stroke="#181A1D" stroke-width="5" stroke-linejoin="round"><path d="M30 140 V70 L120 30 L210 70 V140"/><path d="M75 140 V52 M165 140 V52 M30 70 H210" stroke-width="2.5" stroke-dasharray="5 4"/></g><path d="M14 140 H226" stroke="#F26419" stroke-width="6"/></svg>';

function pic(L, rel, w, alt, sizes, eager) {
  if (!rel) return steelArt;
  const u = L.CFG.url + '/' + MEDIA + rel, a = L.img(u, w), b = L.img(u, Math.min(w * 2, 2000));
  return `<img src="${L.esc(a)}" srcset="${L.esc(a)} ${w}w, ${L.esc(b)} ${Math.min(w * 2, 2000)}w" sizes="${L.esc(sizes)}" alt="${L.esc(alt || '')}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">`;
}
const quoteHref = (b) => '/quote?brand=' + b.key;

// the four brand cards on the home page
function cardsHtml(L) {
  const e = L.esc;
  return BRANDS.map((b) => `<a class="bcard" href="${b.path}">
      <div class="ph">${pic(L, b.card.img, 560, b.card.alt, '(max-width:560px) 100vw, (max-width:1100px) 50vw, 320px')}<span class="num" aria-hidden="true">${b.num}</span><span class="badge">${e(b.card.label)}</span></div>
      <div class="bd"><span class="pre">Firmcop</span><h3>${e(b.name)}</h3><p>${e(b.card.blurb)}</p>
        <ul class="chips">${b.card.chips.map((c) => `<li>${e(c)}</li>`).join('')}</ul>
        <span class="go">Explore ${e(b.short)} <span aria-hidden="true">→</span></span></div></a>`).join('\n');
}

// one brand page, below the shared header
function pageHtml(L, b) {
  const e = L.esc;
  const tabs = `<nav class="btabs" aria-label="Firmcop brands"><div class="in">${BRANDS.map((x) => `<a href="${x.path}"${x.key === b.key ? ' aria-current="page"' : ''}><span>${x.num}</span> ${e(x.name === 'Container Sales & Fabrication' ? 'Containers' : x.name)}</a>`).join('')}</div></nav>`;
  const hero = `<section class="bhero" aria-labelledby="h1"><div class="wrap">
    <div class="txt"><p class="eyebrow">Firmcop ${e(b.name)}</p><h1 id="h1">${e(b.hero.h1)}</h1><p class="lede">${e(b.hero.lede)}</p>
      <div class="ctas"><a class="btn" href="${quoteHref(b)}">${e(b.hero.cta)}</a><a class="btn dark" href="#" data-fc-wa>WhatsApp us</a></div></div>
    <figure class="ph">${pic(L, b.hero.img, 900, b.hero.alt, '(max-width:900px) 100vw, 50vw', true)}<figcaption>${e(b.hero.label)}</figcaption></figure>
  </div></section>`;
  const section = (s) => {
    if (s.kind === 'checklist') return `<section class="sx" aria-labelledby="h-${b.key}-check"><div class="wrap bcheck">
      <div><h2 id="h-${b.key}-check" class="big">${e(s.title)}</h2><p>${e(s.text)}</p></div>
      <ol>${s.items.map((t, i) => `<li><b>${i + 1}</b>${e(t)}</li>`).join('')}</ol></div></section>`;
    const cls = s.kind === 'panels' ? 'bpanels' : 'btiles';
    return `<section class="sx mist" aria-labelledby="h-${b.key}-${cls}"><div class="wrap"><h2 id="h-${b.key}-${cls}" class="big" style="margin:0 0 24px">${e(s.title)}</h2>
      <div class="${cls}">${s.items.map((it, i) => `<div class="bp${it.dark ? ' dark' : ''}">
        ${it.eyebrow ? `<p class="ey">${e(it.eyebrow)}</p>` : `<b class="n">0${i + 1}</b>`}<h3>${e(it.title)}</h3><p>${e(it.text)}</p>
        ${it.list ? `<ul class="rows"${it.stock ? ' id="bstock-fallback"' : ''}>${it.list.map((t) => `<li>${e(t)}</li>`).join('')}</ul>` : ''}
        ${it.stock ? '<div class="stock" id="bstock" hidden></div>' : ''}
        ${it.chips ? `<ul class="chips">${it.chips.map((t) => `<li>${e(t)}</li>`).join('')}</ul>` : ''}
        ${it.note ? `<p class="note"${it.stock ? ' id="bstock-note"' : ''}>${e(it.note)}</p>` : ''}
        ${it.link ? `<a class="go" href="${e(it.link[1])}">${e(it.link[0])} <span aria-hidden="true">→</span></a>` : ''}
        ${it.stock ? '<p class="leasel">Only need it for a few months? <a href="#" data-fc-lease>Lease a container</a></p>' : ''}</div>`).join('')}</div></div></section>`;
  };
  // every brand page has the shop; on brands other than Containers it lists only the ready-made units staff chose to show there, and stays hidden when there are none
  const C = b.key === 'containers';
  const shop = `<section class="sx shop" id="stock" aria-labelledby="h-stock"${C ? '' : ' hidden'}><div class="wrap">
      <div class="headrow"><div><p class="eyebrow">${C ? 'In stock at the yard' : 'Ready to go'}</p><h2 id="h-stock" class="big">${C ? 'Containers for sale' : 'Ready-made units for sale'}</h2></div>
        <div class="sfilter" id="sfilter" role="group" aria-label="Filter stock"></div></div>
      <p class="shopnote">Prices exclude VAT. Reserve with a deposit to hold a unit for 24 hours, or buy now. You get a proforma invoice straight away.</p>
      <div class="sgrid" id="sgrid"><div class="skel" style="height:340px"></div><div class="skel" style="height:340px"></div><div class="skel" style="height:340px"></div></div></div></section>`;
  const lists = `<section class="sx" id="designs" aria-labelledby="h-bd"><div class="wrap">
      <div class="headrow"><div><h2 id="h-bd" class="big">${e(b.designs)}</h2></div><a class="btn line" href="/designs?type=${b.type}">All ${e(b.designs.toLowerCase())}</a></div>
      <div class="dgrid" id="bdesigns"><div class="skel" style="height:360px"></div><div class="skel" style="height:360px"></div><div class="skel" style="height:360px"></div></div></div></section>
    <section class="sx" id="projects" aria-labelledby="h-bp" hidden><div class="wrap">
      <div class="headrow"><div><h2 id="h-bp" class="big">Built and delivered</h2></div><a class="btn line" href="/projects">All projects</a></div>
      <div class="dgrid" id="bprojects"></div></div></section>`;
  const quote = `<section class="bquote" aria-labelledby="h-bq"><div class="wrap">
      <div><h2 id="h-bq">${e(b.quote.h)}</h2><p>${e(b.quote.p)}</p></div>
      <div class="ctas"><a class="btn" href="${quoteHref(b)}">${e(b.hero.cta)}</a><a class="btn white" href="#" data-fc-wa>WhatsApp us</a></div>
      <p class="brochure-l"><a href="#" data-fc-brochure="${e(b.key)}">Download the ${e(b.short)} brochure (PDF)</a> · <a href="/catalogues">All catalogues</a></p></div></section>`;
  const others = `<section class="sx" aria-labelledby="h-bo"><div class="wrap"><p class="eyebrow" id="h-bo">Also from Firmcop Spaces</p>
      <div class="bothers">${BRANDS.filter((x) => x.key !== b.key).map((x) => `<a href="${x.path}"><span class="th">${pic(L, x.card.img, 160, '', '80px')}</span><b>${e(x.name)}</b><span aria-hidden="true">→</span></a>`).join('')}</div></div></section>`;
  // Containers: the stock comes straight after the hero; the ways-to-buy panels follow it
  // clients tagged with this brand (filled in the browser from Admin › Clients; stays hidden when there are none)
  const trust = `<section data-fc-clients="${b.key}" aria-label="Our clients" hidden></section>`;
  return tabs + hero + trust + (C ? shop + b.sections.map(section).join('') : b.sections.map(section).join('') + shop) + lists + quote + others;
}

module.exports = { BRANDS, cardsHtml, pageHtml, byKey: (k) => BRANDS.find((b) => b.key === k), imgUrl: (L, rel) => L.CFG.url + '/' + MEDIA + rel };
