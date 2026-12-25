function updateFloatCount(){var n=0;try{var c=JSON.parse(localStorage.getItem("cs_cart_v1")||"[]");if(Array.isArray(c))n=c.reduce(function(s,i){return s+(Number(i&&i.quantity)||0)},0)}catch(e){}var el=document.getElementById("cs-float-count");if(el)el.textContent=n;var el2=document.getElementById("cs-cart-count");if(el2)el2.textContent=n}updateFloatCount();window.addEventListener("storage",updateFloatCount);window.addEventListener("pageshow",updateFloatCount);
(()=>{'use strict';
const root=document.getElementById('content'),toast=document.getElementById('toast');
(function(){const st=document.createElement('style');st.textContent='.btn[disabled]{background:#B8BEC8!important;border-color:#B8BEC8!important;color:#fff!important;cursor:not-allowed;opacity:1;box-shadow:none}.limit-note{margin-top:10px;font:600 14px/1.45 Arial,sans-serif;color:#ff624c;background:#fff1ef;border:1px solid #ff624c;border-radius:12px;padding:9px 14px}.toast{max-width:min(92vw,460px);text-align:center;border-radius:18px}';document.head.appendChild(st)})();
const slug=decodeURIComponent(location.pathname.split('/').filter(Boolean).pop()||'');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>new Intl.NumberFormat('fr-FR').format(Number(n)||0)+' FCFA';
/* Description : puces -> liste, « Libellé : valeur » -> fiche technique, le reste en paragraphes. */
function descHtml(raw){
 const out=[];let type='',buf=[];
 const flush=()=>{if(!buf.length)return;
  if(type==='li')out.push('<ul>'+buf.map(t=>'<li>'+esc(t)+'</li>').join('')+'</ul>');
  else if(type==='dl')out.push('<dl>'+buf.map(([k,v])=>'<div><dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd></div>').join('')+'</dl>');
  else out.push('<p>'+buf.map(esc).join(' ')+'</p>');
  buf=[]};
 const add=(t,v)=>{if(t!==type){flush();type=t}buf.push(v)};
 String(raw||'').split(/\r?\n/).forEach(line=>{
  const t=line.trim();if(!t){flush();return}
  const li=t.match(/^(?:[-–•*▪●✔✓✅]\uFE0F?|\d{1,2}[.)])\s+(.+)$/),kv=t.match(/^([^:.!?]{2,28}?)\s*:\s+(.{1,70})$/);
  if(li)add('li',li[1]);else if(kv)add('dl',[kv[1],kv[2]]);else add('p',t)});
 flush();return out.join('')||'<p>Description bientôt disponible.</p>';
}
function setupDesc(){
 const body=document.getElementById('pd-body'),btn=document.getElementById('pd-more');if(!body||!btn)return;
 const check=()=>{if(body.classList.contains('open'))return;const long=body.scrollHeight>body.clientHeight+4;btn.hidden=!long;body.classList.toggle('cut',long)};
 btn.addEventListener('click',()=>{const open=body.classList.toggle('open');body.classList.toggle('cut',!open);btn.textContent=open?'Réduire':'Lire la suite';btn.setAttribute('aria-expanded',String(open))});
 check();addEventListener('resize',check);if(document.fonts)document.fonts.ready.then(check);
}
function inCartQty(p){try{const c=JSON.parse(localStorage.getItem('cs_cart_v1')||'[]');const it=Array.isArray(c)?c.find(x=>x&&x.name===p.name):null;return it?(Number(it.quantity)||0):0}catch{return 0}}
function limitText(p){return 'Stock limité : vous avez déjà la quantité maximale de « '+p.name+' » dans votre panier.'}
function warn(msg){toast.textContent='⚠ '+msg;toast.classList.add('show');clearTimeout(warn.h);warn.h=setTimeout(()=>toast.classList.remove('show'),4200)}
function refreshAddState(p){const b=document.getElementById('add-cart'),box=document.getElementById('product-actions');if(!b||!box)return;const st=Number(p.stock);const limited=Number.isFinite(st)&&st>0&&inCartQty(p)>=st;let note=document.getElementById('limit-note');if(limited){b.disabled=true;if(!note){note=document.createElement('div');note.id='limit-note';note.className='limit-note';note.setAttribute('role','status');box.insertAdjacentElement('afterend',note)}note.textContent=limitText(p)}else{if(Number.isFinite(st)&&st>0)b.disabled=false;if(note)note.remove()}}
function addToCart(p){
 let cart=[];try{cart=JSON.parse(localStorage.getItem('cs_cart_v1')||'[]')}catch{}
 if(!Array.isArray(cart))cart=[];
 const st=Number(p.stock),have=(cart.find(x=>x&&x.name===p.name)||{}).quantity||0;
 if(Number.isFinite(st)&&have>=st){warn(st<=0?'Rupture de stock : '+p.name+' n’est plus disponible.':limitText(p));refreshAddState(p);return}
 const item=cart.find(x=>x&&x.name===p.name);
 if(item)item.quantity=Math.min(99,(Number(item.quantity)||0)+1);
 else cart.push({name:p.name,sku:p.sku||'',quantity:1});
 try{localStorage.setItem('cs_cart_v1',JSON.stringify(cart))}catch{}
 if(typeof updateFloatCount==='function')updateFloatCount();
 toast.textContent='✓ '+p.name+' ajouté au panier';toast.classList.add('show');
 setTimeout(()=>toast.classList.remove('show'),2600);
}
function card(p){const href='/produit/'+encodeURIComponent(p.slug),out=Number(p.stock)<=0;return `<article class="card rel-card"><a class="card-image" href="${href}">${p.imageUrl?`<img src="${esc(p.imageUrl)}" alt="${esc(p.name)}" loading="lazy">`:`<div class="image-placeholder">Image bientôt disponible</div>`}</a><div class="card-body"><div class="card-category">${esc(p.category||'Boutique')}</div><a class="card-name" href="${href}">${esc(p.name)}</a><div class="card-price">${money(p.price)}</div>${window.nsOffers.promoHtml(p)}<button type="button" class="rel-add" data-rel="${esc(p.id)}"${out?' disabled':''}>${out?'Rupture de stock':'Ajouter au panier'}</button></div></article>`}
fetch('/api/catalogue',{headers:{Accept:'application/json'}})
.then(r=>{if(!r.ok)throw Error('catalogue');return r.json()})
.then(d=>{
 const items=(d.products||[]).filter(p=>p&&p.slug);
 const p=items.find(x=>x.slug===slug);
 if(!p){root.innerHTML='<div class="crumb"><a href="/">Accueil</a> › Boutique</div><section style="padding:50px 0;text-align:center"><h1 class="product-title">Produit introuvable</h1><p>Ce produit n’est plus disponible.</p><a class="btn btn-primary" href="/?go=boutique">Retour à la boutique</a></section>';return}
 document.title=p.name+' à Garoua | '+((window.BRAND&&window.BRAND.name)||'NordShop');
 window.nsProduct={id:p.id,sku:p.sku||'',name:p.name,price:Number(p.price)||0};   // lu par negociation.js : une négociation est toujours liée à ce produit
 const revs=Array.isArray(p.reviews)?p.reviews.slice(0,6):[];
 const reviewsHtml=!revs.length?'':`<section class="reviews"><h2>Ce que disent nos clients</h2><div class="reviews-grid">${revs.map(r=>`<figure class="review"><div class="stars" aria-hidden="true">★★★★★</div><blockquote>“${esc(r.text)}”</blockquote><figcaption>${esc(r.who||'')}</figcaption></figure>`).join('')}</div></section>`;
 const related=items.filter(x=>x.id!==p.id).sort((a,b)=>(b.category===p.category)-(a.category===p.category)).slice(0,10);
 // Un lot plus cher que ses articles achetés séparément (vente flash en cours) n'est pas proposé.
 const lotUtile=o=>{const v=o.products.reduce((s,n)=>s+(Number((items.find(x=>x.name===n)||{}).price)||0)*(Number(o.qty)>0?Math.floor(o.qty):1),0);return !(Number(o.price)>0)||Number(o.price)<v};
 root.innerHTML=`
 <div class="crumb"><a href="/">Accueil</a> › <a href="/?cat=${encodeURIComponent(String(p.category||'').toLowerCase())}">${esc(p.category||'Boutique')}</a> › ${esc(p.name)}</div>
 <article class="product-layout">
  <div class="gallery"><div class="main-photo" style="background:#fff">${p.imageUrl?`<img src="${esc(p.imageUrl)}" alt="${esc(p.name)}">`:'<div class="image-placeholder">Image bientôt disponible</div>'}</div><div class="actions" id="product-actions"><button class="btn btn-primary" id="add-cart" ${Number(p.stock)<=0?'disabled':''}>Ajouter au panier</button></div></div>
  <div class="product-info">
   <div class="eyebrow">${esc(p.category||'Boutique')}${p.isNew?' · Nouveau':''}</div>
   <h1 class="product-title">${esc(p.name)}</h1>
   ${p.sku?`<div class="sku">Référence : ${esc(p.sku)}</div>`:''}
   <div class="price-row"><span class="price">${money(p.price)}</span><span class="price-label">Prix affiché en FCFA</span></div>${window.nsOffers.promoHtml(p)}${(d.offers||[]).filter(o=>o.type==='lot'&&o.products.includes(p.name)&&window.nsOffers.live(o)&&lotUtile(o)).map(o=>{const others=o.products.filter(n=>n!==p.name);return `<button type="button" class="pd-lot" data-lot-names="${esc(JSON.stringify(o.products))}" data-lot-qty="${Number(o.qty)>0?Math.floor(o.qty):1}"><b>Offre lot : ${Number(o.price)>0?money(o.price):esc(o.name)}</b>${others.length?`<span>avec ${others.map(esc).join(' + ')}</span>`:''}<u>Ajouter le lot</u></button>`}).join('')}
   <div class="stock ${Number(p.stock)<=0?'stock-out':(Number(p.stock)<=3?'stock-low':'')}"><span class="stock-dot"></span>${Number(p.stock)<=0?'Rupture de stock':(Number(p.stock)<=3?'Stock limité':'En stock')}</div>
   <section class="pd" aria-labelledby="pd-title"><h2 id="pd-title">Description</h2><div class="pd-body" id="pd-body">${descHtml(p.description)}</div><button type="button" class="pd-more" id="pd-more" aria-expanded="false" aria-controls="pd-body" hidden>Lire la suite</button></section>
      <div class="details-note">Disponibilité et livraison sont confirmées à la commande. <a href="/livraison-retours">Livraison et retours</a></div>
  </div>
 </article>
 ${reviewsHtml}
 ${related.length?`<section class="related"><div class="section-head"><div><h2>Vous aimerez aussi</h2><p>Découvrez d’autres produits de notre boutique.</p></div><div class="carousel-controls"><button type="button" id="prev" aria-label="Précédent">‹</button><button type="button" id="next" aria-label="Suivant">›</button></div></div><div class="carousel-wrap"><div class="cards" id="related-cards">${related.map(card).join('')}</div></div></section>`:''}`;
 
 setupDesc();
 /* ---- Redesign : variantes (pointure / taille), WhatsApp, bloc paiement. Actif seulement si l'API renvoie p.variants. ---- */
 const V=(Array.isArray(p.variants)?p.variants:[]).filter(v=>v&&v.size!=null&&String(v.size).trim()!=='');
 let chosen=null;
 const addBtn=document.getElementById('add-cart'),actions=document.getElementById('product-actions'),infoCol=root.querySelector('.product-info');
 const isShoe=/chauss/i.test(p.category||''),isBracelet=/bracelet|bijou/i.test(p.category||'');
 const sizeLabel=isShoe?'Pointure':(isBracelet?'Tour de poignet':'Taille');
 const vStock=v=>Number(v.stock);
 const waNum=(()=>{const P=(window.BRAND&&window.BRAND.payment)||{},n=String(P.whatsapp||'').replace(/\D/g,'');return n?'https://wa.me/'+n:''})();
 function waText(){const s=chosen?', '+sizeLabel.toLowerCase()+' '+chosen.size:'';return 'Bonjour, je souhaite commander : '+p.name+s+', quantité 1. Total : '+new Intl.NumberFormat('fr-FR').format(Number((chosen&&chosen.price)||p.price)||0)+' FCFA.'+(()=>{try{const d=JSON.parse(localStorage.getItem('cs_last_delivery_v1')||'null');return d&&d.city?' Ville : '+d.city+'.':''}catch{return ''}})()}
 function syncVariantUi(){
  if(!V.length||!addBtn)return;
  const msg=document.getElementById('ns-size-msg'),wa=document.getElementById('ns-wa');
  const out=chosen&&vStock(chosen)<=0;
  addBtn.disabled=!chosen||out;
  if(msg)msg.textContent=chosen?(vStock(chosen)>0&&vStock(chosen)<=3?sizeLabel+' '+chosen.size+' : stock limité':''):'Choisissez une '+(isShoe?'pointure':'taille');
  if(wa)wa.href=(waNum||'/#contact')+(waNum?'?text='+encodeURIComponent(waText()):'');
 }
 if(infoCol&&actions){
  let anchor=infoCol.querySelector('.stock')||infoCol.querySelector('.price-row');
  if(V.length){
   const box=document.createElement('div');box.id='ns-variants';
   box.innerHTML=`<div class="ns-sizes-head"><span>${sizeLabel}</span><button type="button" id="ns-guide">Guide des tailles</button></div><div class="ns-sizes" role="group" aria-label="${sizeLabel}">${V.map((v,i)=>`<button type="button" class="ns-size" data-i="${i}" aria-pressed="false" ${vStock(v)<=0?'disabled aria-label="'+sizeLabel+' '+esc(v.size)+' épuisée"':''}>${esc(v.size)}</button>`).join('')}</div><p class="ns-size-msg" id="ns-size-msg" role="status"></p>`;
   anchor.insertAdjacentElement('afterend',box);anchor=box;
   box.querySelectorAll('.ns-size').forEach(b=>b.addEventListener('click',()=>{chosen=V[Number(b.dataset.i)];box.querySelectorAll('.ns-size').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));syncVariantUi()}));
   const soldOut=V.filter(v=>vStock(v)<=0).map(v=>v.size);
   if(soldOut.length){const m=document.createElement('div');m.className='ns-size-msg';m.textContent=sizeLabel+' '+soldOut.join(', ')+' épuisée'+(soldOut.length>1?'s':'');box.appendChild(m)}
   document.getElementById('ns-guide').addEventListener('click',()=>{
    const bg=document.createElement('div');bg.className='ns-sheet-bg open';
    const rows=isShoe?'<tr><th>Pointure</th><th>Longueur du pied (cm)</th></tr>'+V.filter(v=>v.footCm).map(v=>'<tr><td>'+esc(v.size)+'</td><td>'+esc(v.footCm)+'</td></tr>').join(''):(isBracelet?'<tr><th>Taille</th><th>Tour de poignet (cm)</th></tr>'+V.filter(v=>v.wristCm).map(v=>'<tr><td>'+esc(v.size)+'</td><td>'+esc(v.wristCm)+'</td></tr>').join(''):'');
    const hasRows=/<td>/.test(rows);
    bg.innerHTML='<div class="ns-sheet" role="dialog" aria-modal="true" aria-label="Guide des tailles"><button class="ns-close" type="button" aria-label="Fermer">×</button><h2>Guide des tailles</h2>'+(hasRows?'<table>'+rows+'</table>':'<p>Le guide des tailles sera bientôt disponible. En cas de doute, contactez-nous avant de commander.</p>')+'</div>';
   const closeIt=()=>bg.remove();bg.addEventListener('click',e=>{if(e.target===bg||e.target.closest('.ns-close'))closeIt()});document.body.appendChild(bg)});
  }
  infoCol.insertBefore(actions,anchor.nextSibling);
  const wa=document.createElement('a');wa.id='ns-wa';wa.className='btn btn-wa';wa.target='_blank';wa.rel='noreferrer';wa.textContent='WhatsApp';wa.setAttribute('aria-label','Commander sur WhatsApp');if(waNum){wa.href=waNum+'?text='+encodeURIComponent(waText());actions.appendChild(wa)}
  const pay=document.createElement('div');pay.className='ns-paybox';const ic=d=>'<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+d+'</svg>';pay.innerHTML='<span>'+ic('<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2"/>')+'Paiement Orange Money / MTN MoMo</span><span>'+ic('<path d="M3 6h11v10H3zM14 9h4l3 3v4h-7"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/>')+'Livraison à Garoua en 24 à 48 h</span>';actions.insertAdjacentElement('afterend',pay);
  syncVariantUi();
 }
 addBtn?.addEventListener('click',()=>{
  if(V.length){
   if(!chosen){syncVariantUi();return}
   let cart=[];try{cart=JSON.parse(localStorage.getItem('cs_cart_v1')||'[]')}catch{}if(!Array.isArray(cart))cart=[];
   const st=vStock(chosen),it=cart.find(x=>x&&x.name===p.name&&x.size===String(chosen.size));
   if(Number.isFinite(st)&&(it?it.quantity:0)>=st){warn(st<=0?sizeLabel+' '+chosen.size+' épuisée.':'Stock limité : quantité maximale atteinte pour '+sizeLabel.toLowerCase()+' '+chosen.size+'.');return}
   if(it)it.quantity=Math.min(99,(Number(it.quantity)||0)+1);else cart.push({name:p.name,sku:p.sku||'',quantity:1,size:String(chosen.size)});
   try{localStorage.setItem('cs_cart_v1',JSON.stringify(cart))}catch{}
   if(typeof updateFloatCount==='function')updateFloatCount();
   try{window.dispatchEvent(new Event('cs-cart-changed'))}catch{}
   toast.textContent='✓ '+p.name+' ('+sizeLabel.toLowerCase()+' '+chosen.size+') ajouté au panier';toast.classList.add('show');setTimeout(()=>toast.classList.remove('show'),2600);
   return}
  addToCart(p)});

 const refresh=()=>{if(V.length){syncVariantUi();return}refreshAddState(p)};refresh();window.addEventListener('pageshow',refresh);window.addEventListener('storage',refresh);window.addEventListener('cs-cart-changed',refresh);
 const rail=document.getElementById('related-cards');
 // Ajout d'un lot depuis la fiche produit.
 root.querySelector('.pd-lot')?.addEventListener('click',e=>{
  const b=e.currentTarget,list=JSON.parse(b.dataset.lotNames).map(n=>items.find(x=>x.name===n)),qty=Number(b.dataset.lotQty)||1,u=b.querySelector('u');
  if(list.some(x=>!x||Number(x.stock)<=0)){warn('Ce lot n’est plus disponible.');return}
  list.forEach(x=>{for(let i=0;i<qty;i++)addToCart(x)});
  window.dispatchEvent(new Event('cs-cart-changed'));
  u.textContent='Lot ajouté au panier ✓';setTimeout(()=>{u.textContent='Ajouter le lot'},2500);
 });
 rail?.addEventListener('click',e=>{const b=e.target.closest('[data-rel]');if(!b)return;const r=related.find(x=>x.id===b.dataset.rel);if(r){addToCart(r);window.dispatchEvent(new Event('cs-cart-changed'))}});
 document.getElementById('prev')?.addEventListener('click',()=>rail.scrollBy({left:-rail.clientWidth*.8,behavior:'smooth'}));
 document.getElementById('next')?.addEventListener('click',()=>rail.scrollBy({left:rail.clientWidth*.8,behavior:'smooth'}));
})
.catch(()=>{root.innerHTML='<section style="padding:50px 0;text-align:center"><h1 class="product-title">Impossible de charger ce produit</h1><p>Vérifiez votre connexion puis réessayez.</p><a class="btn btn-primary" href="/">Retour à la boutique</a></section>'});
})();

