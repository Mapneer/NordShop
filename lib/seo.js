'use strict';
// Référencement : titres, descriptions, aperçus de partage, données structurées, sitemap et robots.
const fs = require('fs');
const path = require('path');

const SITE = String(process.env.SITE_URL || 'https://nordshop-h4db.onrender.com').replace(/\/+$/, '');
const PUBLIC = path.join(__dirname, '..', 'public');
const HOME = {
  path: '/',
  title: 'NordShop Garoua : beauté et maison, livraison',
  description: 'Parfums, soins et objets pratiques à Garoua. Commandez en ligne, payez par Orange Money ou MTN MoMo, suivez votre livraison.'
};
const BLOG = {
  path: '/blog',
  title: 'Conseils beauté et maison à Garoua | NordShop',
  description: 'Saison sèche, parfum, découpe : nos conseils simples et les produits pour les appliquer.'
};
const REGLES = {
  path: '/livraison-retours',
  title: 'Livraison et retours à Garoua | NordShop',
  description: 'Livraison à Garoua sous 24 à 48 h, retours sous 24 h, échange ou remboursement par Mobile Money.'
};
const OFFRES = {
  path: '/offres',
  title: 'Ventes flash, Black Friday et offres à Garoua | NordShop',
  description: 'Comment fonctionnent les ventes flash, le Black Friday et les offres en cours de NordShop : durée, quantités, prix payé.'
};
const STORE = {
  '@context': 'https://schema.org', '@type': 'Store', name: 'NordShop', url: SITE + '/',
  image: SITE + '/icon-512.png',
  address: { '@type': 'PostalAddress', addressLocality: 'Garoua', addressCountry: 'CM' },
  currenciesAccepted: 'XAF', paymentAccepted: 'Orange Money, MTN MoMo'
};

const esc = v => String(v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const json = v => JSON.stringify(v).replace(/</g, '\\u003c');
// Un produit dont la fiche se déclare fictive est un essai : il reste hors de Google.
const isTest = p => /fictif|fictive/i.test(p.description || '');

function summary(text, max) {
  const flat = String(text || '').replace(/[*_#>`]+/g, '').replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  // De préférence, s'arrêter à la fin d'une phrase entière.
  const end = Math.max(...['. ', '! ', '? '].map(m => flat.lastIndexOf(m, max - 1)));
  if (end >= 40) return flat.slice(0, end + 1);
  const cut = flat.slice(0, max - 1);
  return cut.slice(0, cut.lastIndexOf(' ')).replace(/[\s,;:.–-]+$/, '') + '…';
}

function productMeta(p) {
  const price = new Intl.NumberFormat('fr-FR').format(p.price).replace(/\s/g, ' ') + ' FCFA';
  const end = `${price}, livraison à Garoua.`;
  const intro = summary(p.description, 155 - end.length - 1);
  return {
    path: '/produit/' + p.slug,
    title: `${p.name} à Garoua | NordShop`,
    description: `${intro ? intro.replace(/([^.!?…])$/, '$1.') : p.name + '.'} ${end}`,
    image: p.imageUrl ? `${SITE}/image-produit/${p.slug}` : null,
    noindex: isTest(p),
    data: {
      '@context': 'https://schema.org', '@type': 'Product', name: p.name,
      description: summary(p.description, 500) || p.name,
      ...(p.sku ? { sku: p.sku } : {}),
      ...(p.imageUrl ? { image: `${SITE}/image-produit/${p.slug}` } : {}),
      offers: {
        '@type': 'Offer', price: String(p.price), priceCurrency: 'XAF',
        availability: 'https://schema.org/' + (p.stock > 0 ? 'InStock' : 'OutOfStock'),
        url: `${SITE}/produit/${p.slug}`
      }
    }
  };
}

function render(file, meta) {
  const image = meta.image || SITE + '/icon-512.png';
  const tags = [
    `<title>${esc(meta.title)}</title>`,
    `<meta name="description" content="${esc(meta.description)}">`,
    `<link rel="canonical" href="${esc(SITE + meta.path)}">`,
    meta.noindex ? '<meta name="robots" content="noindex">' : '',
    '<meta property="og:type" content="website">',
    '<meta property="og:site_name" content="NordShop">',
    '<meta property="og:locale" content="fr_FR">',
    `<meta property="og:title" content="${esc(meta.title)}">`,
    `<meta property="og:description" content="${esc(meta.description)}">`,
    `<meta property="og:url" content="${esc(SITE + meta.path)}">`,
    `<meta property="og:image" content="${esc(image)}">`,
    meta.data ? `<script type="application/ld+json">${json(meta.data)}</script>` : ''
  ].filter(Boolean).join('\n');
  return require('./pages').lire(file)
    .replace(/\s*<meta name="description"[^>]*>/, '')
    .replace(/<title>[^<]*<\/title>/, () => tags);
}

function sitemap(products) {
  const urls = [HOME.path, BLOG.path, REGLES.path, OFFRES.path, ...products.filter(p => !isTest(p)).map(p => '/produit/' + p.slug)];
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls.map(u => `  <url><loc>${esc(SITE + u)}</loc></url>`).join('\n') + '\n</urlset>\n';
}

const robots = () => `User-agent: *\nDisallow: /api/\nAllow: /api/catalogue\n\nSitemap: ${SITE}/sitemap.xml\n`;

module.exports = { SITE, HOME, BLOG, REGLES, OFFRES, STORE, render, productMeta, sitemap, robots, isTest };
