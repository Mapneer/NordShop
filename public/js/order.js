(()=>{
 const overlay=document.getElementById('cs-order-overlay'),form=document.getElementById('cs-order-form'),closeBtn=document.getElementById('cs-close'),submitBtn=document.getElementById('cs-submit'),notice=document.getElementById('cs-order-notice');
 const cartOverlay=document.getElementById('cs-cart-overlay'),cartContent=document.getElementById('cs-cart-content'),cartCount=document.getElementById('cs-cart-count'),cartIndicative=document.getElementById('cs-cart-indicative'),summary=document.getElementById('cs-checkout-summary');
 const ordersOverlay=document.getElementById('cs-orders-overlay'),ordersContent=document.getElementById('cs-orders-content');
 let products=[];
 const DELIVERY_FEE=500; // doit rester identique à DELIVERY_FEE_FCFA dans netlify/functions/orders.js
 let feesOrder=null; // commande qui vient d'être créée : sert à envoyer la preuve de paiement
 let cart=loadCart();let submitting=false;
 const skuByName={}; // nom affiché -> SKU Airtable (rempli depuis /api/catalogue et /api/products)
 function loadCart(){try{const x=JSON.parse(localStorage.getItem('cs_cart_v1')||'[]');return Array.isArray(x)?x.filter(i=>i&&typeof i.name==='string'&&i.name.trim()&&Number.isInteger(i.quantity)&&i.quantity>0&&i.quantity<=99):[]}catch{return []}}
 // Historique local : les références restent privées et servent uniquement à ouvrir le bon suivi.
 // Compteur du panier : met à jour le badge du bouton panier ET celui du panier flottant (cs-float-count).
 function syncCount(){const n=cart.reduce((t,i)=>t+i.quantity,0);cartCount.textContent=n;const fc=document.getElementById('cs-float-count');if(fc)fc.textContent=n}
 syncCount();
 const ORDERS_KEY='cs_orders_v1';
 // Échappement HTML utilisé par l'historique et le panier.
 function escapeHtml(value){return String(value==null?'':value).replace(/[&<>\"']/g,function(ch){return {'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',"'":'&#39;'}[ch]})}
 function loadOrders(){try{const a=JSON.parse(localStorage.getItem(ORDERS_KEY)||'[]');return Array.isArray(a)?a.filter(o=>o&&/^[A-Za-z0-9-]{6,60}$/.test(o.ref||'')):[]}catch(e){return[]}}
 function rememberOrder(ref,phone,items,amount){
  if(!/^[A-Za-z0-9-]{6,60}$/.test(ref||''))return;
  const last4=String(phone||'').replace(/\D/g,'').slice(-4);
  const list=loadOrders().filter(o=>o.ref!==ref);
  list.unshift({ref,last4,at:Date.now(),items:(Array.isArray(items)?items:[]).map(i=>({name:String(i.name||'').slice(0,120),quantity:Math.max(1,Math.min(99,Number(i.quantity)||1)),unitPrice:Number(indicative[i.name])||0,imageUrl:productImages[i.name]||''})),amount:Number.isFinite(Number(amount))?Number(amount):null});
  try{localStorage.setItem(ORDERS_KEY,JSON.stringify(list.slice(0,10)))}catch(e){}
 }
 function renderOrderHistory(limit){
  const all=loadOrders();
  const past=Number.isInteger(limit)&&limit>0?all.slice(0,limit):all;
  if(!past.length)return '<div class="cs-orders-empty">Aucune commande enregistrée sur cet appareil pour le moment.</div>';
  return past.map((o,index)=>{
   const date=new Date(Number(o.at)||Date.now()).toLocaleDateString('fr-FR',{day:'numeric',month:'long',year:'numeric'});
   const items=Array.isArray(o.items)&&o.items.length?o.items.map(i=>'<div class="cs-history-product">'+(i.imageUrl?'<img src="'+escapeHtml(i.imageUrl)+'" alt="" loading="lazy">':'')+'<span class="cs-history-name">'+escapeHtml(i.name)+(Number(i.unitPrice)>0?'<small class="cs-history-meta">'+money(i.unitPrice)+' l’unité · Sous-total : '+money(Number(i.unitPrice)*Number(i.quantity||0))+'</small>':'')+'</span><b>× '+i.quantity+'</b></div>').join(''):'<div class="cs-history-product">Détails de cette ancienne commande non disponibles</div>';
   return '<article class="cs-history-card"><div class="cs-history-head"><strong>Commande '+(past.length-index)+'</strong><span>'+escapeHtml(date)+'</span></div><div class="cs-history-items">'+items+'</div>'+(o.amount!==null&&o.amount!==undefined&&Number.isFinite(Number(o.amount))?'<div class="cs-history-total">Montant indicatif (livraison incluse) : '+money(o.amount)+'</div>':'')+'<a class="cs-track-btn" href="/suivi?ref='+encodeURIComponent(o.ref)+'"><span>Voir le suivi de cette commande</span><b>Consulter son avancement</b></a></article>';
  }).join('');
 }
 window.csRenderOrderHistory=renderOrderHistory;
 function showOrders(){if(!ordersOverlay||!ordersContent)return;ordersContent.innerHTML=renderOrderHistory();closeCart();ordersOverlay.classList.add('open');ordersOverlay.setAttribute('aria-hidden','false');document.body.classList.add('cs-drawer-open')}
 function closeOrders(){if(!ordersOverlay)return;ordersOverlay.classList.remove('open');ordersOverlay.setAttribute('aria-hidden','true');document.body.classList.remove('cs-drawer-open')}
 window.csOpenOrders=showOrders;
 window.csCloseOrders=closeOrders;

 function save(){try{localStorage.setItem('cs_cart_v1',JSON.stringify(cart))}catch(e){console.warn('Panier non sauvegardé localement :',e)}renderCart()}
 function money(n){return new Intl.NumberFormat('fr-FR').format(n||0)+' FCFA'}
 function getRequestKey(){let k=sessionStorage.getItem('cs_checkout_key');if(!k){k=(window.crypto&&crypto.randomUUID)?crypto.randomUUID():'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0;return(c==='x'?r:(r&3|8)).toString(16)});sessionStorage.setItem('cs_checkout_key',k)}return k}
 // Les prix affichés sont indicatifs; le serveur les recalcule depuis Airtable.
 const indicative={};
 let shopOffers=[];const promoInfo={}; // offres en cours (js/offres.js) ; les prix reçus incluent déjà les prix promo
 function negoLive(i){return !!(i&&i.offer&&Number(i.offerPrice)>0&&(!i.offerUntil||Number(i.offerUntil)>Date.now()))}
 function priced(){return window.nsOffers.compute(cart.map(i=>({key:i.name,qty:i.quantity,price:Number(indicative[i.name])||0,negotiated:negoLive(i)?Number(i.offerPrice):0})),shopOffers.filter(o=>o.type!=='promo'))}
 function shipping(){const b=basketOffer();return window.nsOffers.delivery(cart.map(i=>i.name),b?Number(b.price):priced().subtotal,shopOffers)}
 function fee(){return cart.length&&shipping().free?0:DELIVERY_FEE}
 function offerRows(cls){if(basketOffer())return '';return priced().lots.map(l=>'<div class="'+cls+' of-win"><span>'+escapeHtml(l.name)+(l.times>1?' × '+l.times:'')+'</span><strong>− '+money(l.saving)+'</strong></div>').join('')}
 function shipNote(){const s=shipping();return s.free?'<span class="of-win">Livraison offerte</span>':'Frais de livraison : '+money(DELIVERY_FEE)+', à régler avant la livraison.'+(s.missing>0?' <b>Ajoutez '+money(s.missing)+' d’articles pour la livraison offerte.</b>':'')}
 // Les prix de secours permettent de garder le total visible même si /api/products
 // est momentanément indisponible. Les prix renvoyés par Airtable restent prioritaires.
 // Dernier stock reçu d'Airtable, réappliqué si React redessine la page.
 const STOCK_LOW_MAX=3; // « Stock limité » à partir de 3 unités ou moins
 const liveNew={}; // produits « Nouveau » (créés il y a 14 jours ou moins)
 const liveStock={};
 function applyStock(){
  Object.keys(liveStock).forEach(name=>{
   const qty=liveStock[name];
   const level=qty<=0?'out':(qty<=STOCK_LOW_MAX?'low':'ok');
   const txt=level==='out'?`Rupture de stock`:(level==='low'?`Stock limité`:`En stock`);
   document.querySelectorAll('[data-stock-for]').forEach(el=>{
    if(el.getAttribute('data-stock-for')!==name)return;
    if(el.textContent!==txt)el.textContent=txt;
    if(el.getAttribute('data-stock-level')!==level)el.setAttribute('data-stock-level',level);
    const prev=el.previousElementSibling,has=prev&&prev.classList&&prev.classList.contains('cs-new-badge');
    if(liveNew[name]&&!has&&el.parentElement){const b=document.createElement('span');b.className='cs-new-badge';b.textContent='Nouveau';el.parentElement.insertBefore(b,el)}
    else if(!liveNew[name]&&has)prev.remove();
   });
  });
 }
 new MutationObserver(()=>{applyStock();applyLimits()}).observe(document.body,{childList:true,subtree:true});
 let lastRefresh=0;
 // Prix en cours de chargement : le récapitulatif affiche « calcul... » et la commande reste bloquée tant qu'un prix manque.
 let priceLoads=0;
 const CALC='calcul...';
 function hasPrice(i){return Number(indicative[i.name])>0}
 function pricesMissing(){return cart.some(i=>!hasPrice(i))}
 function trackPrices(load){priceLoads++;return Promise.race([load,new Promise(r=>setTimeout(r,15000))]).then(()=>{priceLoads--;refreshSummary()})}
 function retryPrices(){trackPrices(loadShop(true).then(refreshCatalog));refreshSummary()}
 // Verrou : sans capture du paiement des frais, la commande ne part pas (le serveur le vérifie aussi). Livraison offerte : rien à prouver.
 let proofImage='';
 function proofMissing(){return fee()>0&&!proofImage}
 function syncSubmit(){const m=proofMissing();submitBtn.disabled=submitting||pricesMissing()||m;const v=document.getElementById('cs-verrou');if(v)v.hidden=!m||submitting||pricesMissing()}
 function renderSummary(){
  const missing=pricesMissing();
  summary.innerHTML=cart.map(i=>{const ok=hasPrice(i);return `<div class="cs-summary-row cs-summary-product"><span><b>${escapeHtml(i.name)}${i.size?' — taille '+escapeHtml(i.size):''}</b><small>${!ok?'Quantité : '+i.quantity:offerOn(i)?'Prix négocié '+money(i.offerPrice)+(i.quantity>1?' + '+money(indicative[i.name])+' × '+(i.quantity-1):''):money(indicative[i.name])+' × '+i.quantity}</small></span><strong>${ok?money(lineTotal(i)):CALC}</strong></div>`}).join('')
   +(missing?'':basketSummaryRow()+offerRows('cs-summary-row'))
   +`<div class="cs-summary-row"><span>Frais de livraison</span><strong${missing||fee()?'':' class="of-win"'}>${missing?CALC:fee()?money(fee()):'Offerte'}</strong></div><div class="cs-summary-row cs-summary-total"><span>Total indicatif</span><strong>${missing?CALC:money(total()+fee())}</strong></div>`
   +(missing&&!priceLoads?'<p class="cs-cart-sub cs-cart-limit" role="alert">Le prix d’un article n’a pas pu être chargé. Réessayez, ou retirez cet article du panier. <button type="button" class="ng-link" data-retry-prices>Réessayer</button></p>':'');
  if(payDetails)payDetails.style.display=missing||fee()?'':'none';
  syncSubmit();
 }
 // Ne touche qu'au récapitulatif : les champs déjà remplis par le client sont conservés.
 function refreshSummary(){if(cart.length&&!submitting&&overlay.classList.contains('cs-open'))renderSummary()}
 summary.addEventListener('click',e=>{if(e.target.closest('[data-retry-prices]'))retryPrices()});
 function refreshCatalog(){
  lastRefresh=Date.now();return fetch('/api/products',{headers:{Accept:'application/json'}}).then(r=>r.ok?r.json():Promise.reject(new Error('HTTP '+r.status))).then(d=>{
   (d.products||[]).forEach(p=>{
    const name=p.name;
    if(p.sku)skuByName[name]=p.sku;
    if(products.includes(name)&&Number.isFinite(Number(p.price)))indicative[name]=Number(p.price);
    const stock=p.stock??p['Stock disponible'];
    if(stock!==null&&stock!==undefined&&Number.isFinite(Number(stock)))liveStock[name]=Number(stock);
    liveNew[name]=p.isNew===true;
   });
   applyStock();
   renderCart();
  }).catch(err=>{console.warn('Stock Airtable non chargé :',err);renderCart()});
 }
 trackPrices(refreshCatalog());
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&Date.now()-lastRefresh>300000)refreshCatalog()});
 // ---- Limite de stock : impossible de commander plus que le stock disponible ----
 (function(){const st=document.createElement('style');st.textContent='.cs-limit{background:#B8BEC8!important;color:#fff!important;border-color:#B8BEC8!important;box-shadow:none!important;cursor:not-allowed!important}.cs-limit-note{display:block;margin-top:6px;font:600 12.5px/1.4 Arial,sans-serif;color:#ff624c;background:#fff1ef;border:1px solid #ff624c;border-radius:10px;padding:6px 10px;text-align:center}.cs-cart-limit{color:#ff624c!important;background:#fff1ef;border-radius:8px;padding:5px 8px!important}.cs-cart-controls button.cs-plus-off{opacity:.4;cursor:not-allowed}#cs-limit-toast{position:fixed;left:50%;bottom:92px;transform:translate(-50%,20px);z-index:100001;max-width:min(92vw,460px);background:#ff624c;color:#fff;border:1px solid #ff624c;padding:12px 18px;border-radius:14px;font:600 14px/1.45 Arial,sans-serif;text-align:center;opacity:0;pointer-events:none;transition:.2s}#cs-limit-toast.cs-show{opacity:1;transform:translate(-50%,0)}';document.head.appendChild(st)})();
 function stockOf(name){const q=liveStock[name];return(q===undefined||q===null||!Number.isFinite(Number(q)))?null:Number(q)}
 function inCart(name){const it=cart.find(i=>i.name===name);return it?it.quantity:0}
 function canAdd(name){const s=stockOf(name);return s===null||inCart(name)<s}
 function limitMsg(name){const s=stockOf(name);if(s!==null&&s<=0)return 'Rupture de stock : « '+name+' » n’est plus disponible.';return 'Stock limité : vous avez déjà la quantité maximale de « '+name+' » dans votre panier.'}
 function limitShort(name){const s=stockOf(name);return(s!==null&&s<=0)?'Rupture de stock':'Stock limité : quantité maximale atteinte dans votre panier.'}
 function limitLine(name){return canAdd(name)?'':'<div class="cs-cart-sub cs-cart-limit">'+escapeHtml(limitShort(name))+'</div>'}
 function showLimitToast(msg){let t=document.getElementById('cs-limit-toast');if(!t){t=document.createElement('div');t.id='cs-limit-toast';t.setAttribute('role','alert');document.body.appendChild(t)}t.textContent=msg;t.classList.add('cs-show');clearTimeout(t._h);t._h=setTimeout(()=>t.classList.remove('cs-show'),4200)}
 // Grise les boutons « Acheter / Ajouter » d'un produit dont la quantité demandée atteint le stock, et affiche une petite note dessous.
 function applyLimits(){
  document.querySelectorAll('[data-stock-for]').forEach(el=>{
   const name=el.getAttribute('data-stock-for');
   let box=el.parentElement;
   while(box&&box!==document.body&&!box.querySelector('a[href="#commande"]'))box=box.parentElement;
   if(!box||box===document.body)return;
   const names=new Set();box.querySelectorAll('[data-stock-for]').forEach(x=>names.add(x.getAttribute('data-stock-for')));
   if(names.size!==1)return;
   const limited=!canAdd(name),txt=limitShort(name);
   box.querySelectorAll('a[href="#commande"]').forEach(a=>{
    const on=a.classList.contains('cs-limit');
    if(limited&&!on){a.classList.add('cs-limit');a.setAttribute('aria-disabled','true')}
    if(!limited&&on){a.classList.remove('cs-limit');a.removeAttribute('aria-disabled')}
    let note=a.nextElementSibling;if(note&&!note.classList.contains('cs-limit-note'))note=null;
    if(limited){if(!note){note=document.createElement('small');note.className='cs-limit-note';note.setAttribute('role','status');a.insertAdjacentElement('afterend',note)}if(note.textContent!==txt)note.textContent=txt}
    else if(note)note.remove();
   });
  });
 }
 window.addEventListener('pageshow',e=>{if(e.persisted){cart=loadCart();renderCart()}});
 window.addEventListener('storage',e=>{if(e.key==='cs_cart_v1'){cart=loadCart();renderCart()}});
 // Prix négocié pour TOUT le panier (js/basket-offer.js) : valable tant que le panier est identique à celui négocié ; il remplace alors les prix par article.
 // Le prix global négocié ne sert que s'il est plus avantageux que les offres en cours.
 function basketOffer(){const b=window.nsBasket?window.nsBasket.active(cart):null;return b&&Number(b.price)<priced().subtotal?b:null}
 function offerOn(i){return !basketOffer()&&negoLive(i)&&Number(i.offerPrice)<(Number(indicative[i.name])||Infinity)} // prix négocié par article (1 unité), s'il bat le prix affiché
 function lineTotal(i){const p=Number(indicative[i.name])||0;return offerOn(i)?Math.min(Number(i.offerPrice),p||Number(i.offerPrice))+(i.quantity-1)*p:p*i.quantity}
 function normalTotal(){return cart.reduce((s,i)=>s+(Number(indicative[i.name])||0)*i.quantity,0)}
 function total(){const b=basketOffer();return b?Number(b.price):priced().subtotal}
 window.csSetCart=function(items){cart=Array.isArray(items)?items:[];save()}
 const productImages={};
 function loadShop(fresh){return fetch('/api/catalogue',{headers:{Accept:'application/json'},cache:fresh?'reload':'default'}).then(r=>r.ok?r.json():Promise.reject()).then(d=>{shopOffers=d.offers||[];(d.products||[]).forEach(p=>{if(p.sku)skuByName[p.name]=p.sku;if(!products.includes(p.name))products.push(p.name);indicative[p.name]=Number(p.price)||0;promoInfo[p.name]=p;if(p.imageUrl)productImages[p.name]=p.imageUrl});renderCart()}).catch(()=>{})}
 trackPrices(loadShop());
 // ---- Prix négocié dans le panier : badge, compte à rebours, lien vers la discussion, « Offre expirée » + Renégocier ----
 function leftTxt(ts){const m=Math.max(1,Math.round((ts-Date.now())/60000));return m>=60?Math.floor(m/60)+' h '+('0'+(m%60)).slice(-2):m+' min'}
 function negoLink(i,label){return '<button type="button" class="ng-link" data-nego-pid="'+escapeHtml(i.offerPid||'')+'" data-nego-name="'+escapeHtml(i.name)+'">'+label+'</button>'}
 function offerLines(i){return window.nsOffers.promoHtml(promoInfo[i.name])+negoLines(i)}
 function negoLines(i){
  const price=Number(indicative[i.name])||0;
  if(basketOffer())return '<div class="cs-cart-sub">Prix unitaire : '+money(price)+' · inclus dans le prix global négocié</div>';
  if(!(i.offer&&Number(i.offerPrice)>0))return '<div class="cs-cart-sub">Prix unitaire : '+money(price)+'</div>';
  if(negoLive(i)&&!offerOn(i))return '<div class="cs-cart-sub">Prix unitaire : '+money(price)+' · offre plus avantageuse que le prix négocié</div>';
  if(offerOn(i))return '<div class="cs-cart-sub"><span class="ng-badge">Négocié</span> '+money(i.offerPrice)+' pour 1 unité · les autres unités sont au prix normal ('+money(price)+')</div><div class="cs-cart-sub ng-cd">'+(Number(i.offerUntil)>0?'⏳ encore <b class="ng-left" data-until="'+Number(i.offerUntil)+'">'+leftTxt(Number(i.offerUntil))+'</b> · ':'')+negoLink(i,'Voir la discussion')+'</div>';
  return '<div class="cs-cart-sub"><span class="ng-badge ng-badge--off">Offre expirée</span> Prix normal : '+money(price)+'</div><div class="cs-cart-sub ng-cd">'+negoLink(i,'Renégocier')+'</div>';
 }
 // Encart « prix global » sous la liste du panier : offre valable (avec compte à rebours), panier modifié depuis la négociation, ou offre expirée.
 function basketNotice(){
  const st=window.nsBasket?window.nsBasket.state(cart):'none',o=window.nsBasket?window.nsBasket.read():null;
  if(st==='none'||!o)return '';
  const again='<button type="button" class="ng-link" data-nego-basket="1">Renégocier le panier</button>';
  if(st==='live')return '<div class="cs-cart-sub ng-basket"><span class="ng-badge">Prix global négocié</span> '+money(o.price)+' au lieu de '+money(normalTotal())+'</div><div class="cs-cart-sub ng-cd">'+(Number(o.until)>0?'⏳ encore <b class="ng-left" data-until="'+Number(o.until)+'">'+leftTxt(Number(o.until))+'</b> · ':'')+'<button type="button" class="ng-link" data-nego-pid="'+escapeHtml(o.pid||'')+'" data-nego-name="">Voir la discussion</button></div>';
  return '<div class="cs-cart-sub ng-basket"><span class="ng-badge ng-badge--off">'+(st==='expired'?'Offre expirée':'Panier modifié')+'</span> '+(st==='expired'?'Le prix global négocié a expiré.':'Le prix global ne s’applique plus : le panier n’est plus celui qui a été négocié.')+'</div><div class="cs-cart-sub ng-cd">'+again+'</div>';
 }
 function basketSummaryRow(){const b=basketOffer();return b?'<div class="cs-summary-row"><span>Prix global négocié</span><strong>− '+money(Math.max(0,normalTotal()-total()))+'</strong></div>':''}
 let cdTimer=null;
 function stopCd(){clearInterval(cdTimer);cdTimer=null}
 function startCd(){stopCd();cdTimer=setInterval(function(){
  if(!cartOverlay.classList.contains('open')){stopCd();return}
  let expired=false;
  document.querySelectorAll('#cs-cart-content .ng-left[data-until]').forEach(function(n){const u=Number(n.getAttribute('data-until'));if(u<=Date.now())expired=true;else n.textContent=leftTxt(u)});
  if(expired)renderCart();
 },30000)}
 // Panier : propose de compléter un lot en cours quand il manque un seul produit et que cela fait gagner de l'argent.
 function duoHtml(){
  if(basketOffer())return '';
  const have=cart.map(i=>i.name);
  for(const o of shopOffers){
   if(o.type!=='lot'||!window.nsOffers.live(o)||(Number(o.qty)||1)>1)continue;
   const miss=o.products.filter(n=>!have.includes(n));
   if(miss.length!==1||o.products.length<2||!canAdd(miss[0])||!indicative[miss[0]])continue;
   const present=o.products.filter(n=>n!==miss[0]).reduce((s,n)=>s+(Number(indicative[n])||0),0);
   const full=present+Number(indicative[miss[0]]);
   const price=Number(o.price)>0?Number(o.price):Math.round(full*(1-Number(o.pct||0)/100));
   const extra=price-present;
   if(!(price<full)||!(extra>0))continue;
   return '<div class="ux-duo"><span>Ajoutez '+escapeHtml(miss[0])+' pour <b>'+money(extra)+' de plus</b> au lieu de '+money(indicative[miss[0]])+'.</span><button type="button" data-add-product="'+escapeHtml(miss[0])+'">Ajouter</button></div>';
  }
  return '';
 }
 function renderCart(){
  syncCount();applyLimits();refreshSummary();
  cartIndicative.textContent='Total : '+money(total()+fee());
  if(!cart.length){cartContent.innerHTML='<div class="cs-cart-empty"><p>Votre panier est vide.</p><span>Ajoutez des produits depuis la boutique pour commencer.</span></div><div class="cs-cart-total"><span>Total indicatif</span><span>0 FCFA</span></div>';return}
  cartContent.innerHTML=cart.map((i,n)=>`<div class="cs-cart-row"><img class="cs-cart-thumb" loading="lazy" decoding="async" src="${productImages[i.name]||''}" alt="${escapeHtml(i.name)}"><div class="cs-cart-info"><div class="cs-cart-name">${escapeHtml(i.name)}</div>${i.size?`<div class="cs-cart-sub">Taille : ${escapeHtml(i.size)}</div>`:''}${offerLines(i)}<div class="cs-cart-sub">Quantité : ${i.quantity} · Sous-total : ${money(lineTotal(i))}</div>${limitLine(i.name)}</div><div class="cs-cart-controls"><span class="cs-qty"><button data-action="minus" data-index="${n}" aria-label="Diminuer">−</button><strong>${i.quantity}</strong><button data-action="plus" data-index="${n}" aria-label="Augmenter"${canAdd(i.name)?'':' disabled aria-disabled="true" class="cs-plus-off"'}>+</button></span><button class="cs-cart-remove" data-action="remove" data-index="${n}" aria-label="Retirer du panier">×</button></div></div>`).join('')+basketNotice()+offerRows('cs-cart-sub of-row')+`${duoHtml()}<div class="ux-sum"><div><span>Articles</span><span>${money(total())}</span></div><div><span>Livraison</span><span>${fee()?money(fee()):'Offerte'}</span></div></div><div class="cs-cart-total"><span>Total</span><span>${money(total()+fee())}</span></div><p class="cs-cart-sub">${shipNote()}</p>`;
 }
 function showCart(){renderCart();cartOverlay.classList.add('open');cartOverlay.setAttribute('aria-hidden','false');startCd()}
 window.csOpenCart=showCart;
 function closeCart(){stopCd();cartOverlay.classList.remove('open');cartOverlay.setAttribute('aria-hidden','true');document.body.classList.remove('cs-drawer-open')}
 function openCheckout(){if(!cart.length){showCart();return}const over=cart.find(i=>{const s=stockOf(i.name);return s!==null&&i.quantity>s});if(over){showCart();showLimitToast('Stock insuffisant pour « '+over.name+' ». Diminuez la quantité pour continuer.');return}trackPrices(pricesMissing()?loadShop(true).then(refreshCatalog):refreshCatalog());closeCart();notice.className='cs-notice';notice.textContent='';refreshPayBody();renderSummary();overlay.classList.add('cs-open');overlay.setAttribute('aria-hidden','false');document.body.style.overflow='hidden';allerA(1)}
 function showOrderToast(msg,ms){let t=document.getElementById('cs-order-toast');if(!t){t=document.createElement('div');t.id='cs-order-toast';t.setAttribute('role','status');t.setAttribute('aria-live','polite');document.body.appendChild(t)}t.textContent='✓ '+msg;t.classList.add('cs-show');clearTimeout(t._h);t._h=setTimeout(()=>t.classList.remove('cs-show'),ms||5000)}
 function closeForm(){overlay.classList.remove('cs-open');overlay.setAttribute('aria-hidden','true');document.body.style.overflow='';document.getElementById('cs-cart-launch').focus()}
 function addFromAnchor(a){let found=null,el=a;for(let i=0;el&&i<10;i++,el=el.parentElement){const context=(el.innerText||'').toLowerCase();const matches=products.filter(p=>context.includes(p.toLowerCase()));if(matches.length){found=matches.sort((x,y)=>x.length-y.length)[0];break}}if(!found){alert('Produit non reconnu. Contactez la boutique pour cette référence.');return}if(!canAdd(found)){showLimitToast(limitMsg(found));return}const item=cart.find(i=>i.name===found);if(item){if(item.quantity>=99)return alert('Quantité maximale atteinte.');item.quantity++}else cart.push({name:found,sku:skuByName[found]||'',quantity:1});save();const old=a.textContent;a.textContent='Ajouté au panier ✓';setTimeout(()=>{a.textContent=old},1300)}
 function addNamedProduct(name){name=String(name||'').trim();if(!name)return;if(!canAdd(name)){showLimitToast(limitMsg(name));return}const item=cart.find(i=>i.name===name);if(item){if(item.quantity>=99)return alert('Quantité maximale atteinte.');item.quantity++}else cart.push({name:name,sku:skuByName[name]||'',quantity:1});save();}
 // Négociation : ajoute l'article au prix accepté (code d'offre vérifié par le serveur à la commande).
 window.csAddNegotiated=function(o,silent){try{if(window.nsBasket)window.nsBasket.clear();const name=String(o&&(o.product||o.name)||'').trim();const price=Math.round(Number(o&&o.price));if(!name||!o.code||!(price>0))return false;let item=cart.find(i=>i.name===name);if(!item){item={name:name,sku:String(o.sku||skuByName[name]||''),quantity:1};cart.push(item)}item.offer=String(o.code).slice(0,40);item.offerPrice=price;item.offerUntil=Number(o.until)||0;if(o.pid)item.offerPid=String(o.pid).slice(0,40);save();if(!silent)showCart();return true}catch(e){return false}};
 document.addEventListener('click',e=>{const b=e.target.closest('[data-add-product]');if(b){e.preventDefault();if(!canAdd(b.getAttribute('data-add-product'))){showLimitToast(limitMsg(b.getAttribute('data-add-product')));return}addNamedProduct(b.getAttribute('data-add-product'));const old=b.textContent;b.textContent='Ajouté au panier ✓';setTimeout(()=>{b.textContent=old},1300)}});
 document.addEventListener('click',e=>{const a=e.target.closest('a[href="#commande"]');if(a){e.preventDefault();addFromAnchor(a)}});
 document.getElementById('cs-cart-launch').addEventListener('click',showCart);if(location.hash==='#panier'){showCart();try{history.replaceState(null,'',location.pathname+location.search)}catch(e){}let goCheckout=false;try{goCheckout=sessionStorage.getItem('cs_open_checkout')==='1';sessionStorage.removeItem('cs_open_checkout')}catch(e){}if(goCheckout&&cart.length)setTimeout(openCheckout,0)}document.getElementById('cs-cart-close').addEventListener('click',closeCart);document.getElementById('cs-cart-checkout').addEventListener('click',openCheckout);cartOverlay.addEventListener('click',e=>{if(e.target===cartOverlay)closeCart()});
 cartContent.addEventListener('click',e=>{const b=e.target.closest('button[data-action]');if(!b)return;const i=cart[Number(b.dataset.index)];if(!i)return;if(b.dataset.action==='plus'&&i.quantity<99){if(!canAdd(i.name)){showLimitToast(limitMsg(i.name));return}i.quantity++}if(b.dataset.action==='minus')i.quantity--;if(b.dataset.action==='remove'||i.quantity<=0)cart.splice(Number(b.dataset.index),1);save()});
 cartContent.addEventListener('click',e=>{const nb=e.target.closest('[data-nego-basket]');if(nb){e.preventDefault();closeCart();if(typeof window.csNegotiateBasket==='function')window.csNegotiateBasket();return}const b=e.target.closest('[data-nego-pid]');if(!b)return;e.preventDefault();closeCart();if(typeof window.nsOpenNegotiation==='function')window.nsOpenNegotiation(b.getAttribute('data-nego-pid')||'',b.getAttribute('data-nego-name')||'')});
 closeBtn.addEventListener('click',closeForm);overlay.addEventListener('click',e=>{if(e.target===overlay)closeForm()});document.addEventListener('keydown',e=>{if(e.key==='Escape'){const fp=document.getElementById('cs-fees');if(fp&&fp.classList.contains('cs-open')){closeFees();return}closeCart();closeOrders();if(overlay.classList.contains('cs-open'))closeForm()}});
 function momoBlock(canProof,inline){const P=(window.BRAND&&window.BRAND.payment)||{};
  const prov=[{k:'orangeMoney',label:'Orange Money',ussd:'#150#',cls:'cs-om'},{k:'mtnMomo',label:'MTN Mobile Money',ussd:'*126#',cls:'cs-mtn'}].filter(x=>P[x.k]);
  let h='<div class="cs-pay"><h4>'+(canProof||inline?'1. ':'')+(inline?'Réglez les frais de livraison : '+money(DELIVERY_FEE):'Régler maintenant par paiement mobile')+'</h4>';
  prov.forEach(x=>{const num=String(P[x.k]).replace(/[^\d+]/g,'');
   h+='<div class="cs-pay-row '+x.cls+'"><div class="cs-pay-info"><b>'+x.label+'</b><span>'+escapeHtml(P[x.k])+(P.holder?' · '+escapeHtml(P.holder):'')+'</span></div>'
    +'<div class="cs-pay-btns"><button type="button" class="cs-pay-copy" data-copy="'+num+'">Copier le numéro</button>'
    +'<a class="cs-pay-dial" href="tel:'+encodeURIComponent(x.ussd)+'">Ouvrir '+x.label.split(' ')[0]+'</a></div></div>'});
  if(inline)h+='</div>';else h+='<p class="cs-pay-note">Frais de livraison à régler : <b>'+money(DELIVERY_FEE)+'</b>.</p></div>';
  if(inline)h+='<div class="cs-pay"><h4>2. Ajoutez la capture du paiement (obligatoire)</h4>'
   +'<p class="cs-pay-note" style="margin:0 0 8px">La capture doit montrer l’identifiant (ID) de la transaction. Elle part avec votre commande.</p>'
   +'<label class="cs-capture" for="cs-inline-proof"><img id="cs-inline-vue" alt="" hidden><span id="cs-inline-texte">Choisir la capture</span></label><input type="file" id="cs-inline-proof" class="cs-capture-champ" accept="image/*">'
   +'<p id="cs-inline-proof-status" role="status" aria-live="polite" style="margin:8px 0 0;font-size:13.5px"></p></div>';
  else if(canProof)h+='<div class="cs-pay"><h4>2. Envoyer la capture d’écran du paiement</h4>'
   +'<p class="cs-pay-note" style="margin:0 0 8px">La capture doit montrer l’identifiant (ID) de la transaction.</p>'
   +'<input type="file" id="cs-proof-file" accept="image/*" style="display:block;width:100%;margin:0 0 10px;font-size:14px">'
   +'<button type="button" class="cs-pay-dial" id="cs-proof-send" style="display:block;width:100%;border:0">Envoyer la preuve</button>'
   +'<p id="cs-proof-status" role="status" aria-live="polite" style="margin:8px 0 0;font-size:13.5px"></p></div>';
  return h}
 // Section déroulante du formulaire : numéros de paiement + capture à joindre (visible quel que soit le mode de paiement).
 const payBody=document.getElementById('cs-pay-body'),payDetails=document.getElementById('cs-pay-details');
 function refreshPayBody(){if(!payBody)return;if(payDetails)payDetails.style.display=fee()?'':'none';if(proofImage&&document.getElementById('cs-inline-proof'))return;payBody.innerHTML=momoBlock(false,true)}
 if(payBody){refreshPayBody();
  payBody.addEventListener('click',e=>{const c=e.target.closest&&e.target.closest('.cs-pay-copy');if(!c)return;const v=c.getAttribute('data-copy');const ok=()=>{c.textContent='Numéro copié ✓'};try{navigator.clipboard.writeText(v).then(ok,ok)}catch{ok()}});
  payBody.addEventListener('change',e=>{const pf=e.target;if(!pf||pf.id!=='cs-inline-proof')return;choisirCapture(pf)})}
 async function choisirCapture(pf){const st=document.getElementById('cs-inline-proof-status'),vue=document.getElementById('cs-inline-vue'),txt=document.getElementById('cs-inline-texte'),file=pf.files&&pf.files[0];proofImage='';vue.hidden=true;txt.textContent='Choisir la capture';st.textContent='';syncSubmit();if(!file)return;
  st.textContent='Lecture de la capture…';st.className='';
  try{const img=await readProof(file);if(!pf.files||pf.files[0]!==file)return;proofImage=img;vue.src='data:image/jpeg;base64,'+img;vue.hidden=false;txt.textContent='Changer la capture';st.textContent='✓ Capture ajoutée. Vous pouvez envoyer votre commande.';st.className='ok'}
  catch(err){pf.value='';st.textContent=err.message;st.className='ko'}syncSubmit()}
 function closeFees(){const f=document.getElementById('cs-fees');if(f){f.classList.remove('cs-open');f.setAttribute('aria-hidden','true')}}
 // Réduit la capture (1600 px max, JPEG) avant l'envoi : léger sur mobile et lisible pour lire l'ID de la transaction.
 function readProof(file){return new Promise((resolve,reject)=>{const url=URL.createObjectURL(file);const img=new Image();
  img.onload=()=>{try{const r=Math.min(1,1600/Math.max(img.naturalWidth,img.naturalHeight));const w=Math.max(1,Math.round(img.naturalWidth*r)),h=Math.max(1,Math.round(img.naturalHeight*r));const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,w,h);x.drawImage(img,0,0,w,h);URL.revokeObjectURL(url);resolve(c.toDataURL('image/jpeg',0.82).split(',')[1])}catch(e){reject(e)}};
  img.onerror=()=>{URL.revokeObjectURL(url);reject(new Error('Image illisible. Envoyez une capture d’écran au format JPG ou PNG.'))};
  img.src=url})}
 async function sendProof(){const input=document.getElementById('cs-proof-file'),btn=document.getElementById('cs-proof-send'),st=document.getElementById('cs-proof-status');if(!input||!btn||!st)return;
  const setStatus=(t,ok)=>{st.textContent=t;st.style.color=ok?'#1F8A5B':'#B3261E'};
  const file=input.files&&input.files[0];
  if(!file){setStatus('Choisissez d’abord la capture d’écran de votre paiement.',false);return}
  if(!feesOrder){setStatus('Envoi impossible ici : réessayez dans un instant.',false);return}
  btn.disabled=true;setStatus('Envoi en cours…',true);st.style.color='#ff624c';
  try{const image=await readProof(file);
   const res=await fetch('/api/payment-proof',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({orderId:feesOrder.orderId,proofToken:feesOrder.proofToken,image})});
   const data=await res.json().catch(()=>({}));
   if(!res.ok||data.ok!==true)throw new Error(data.error||'Envoi impossible. Réessayez dans un instant.');
   setStatus(data.message||'Preuve reçue, merci !',true);input.disabled=true;btn.style.display='none';feesOrder=null}
  catch(err){setStatus(err.message||'Erreur de connexion. Réessayez.',false);btn.disabled=false}}
 function orderRefHtml(ref){
  if(!/^[A-Za-z0-9-]{6,60}$/.test(ref||''))return '';
  return '<div class="cs-fees-ref"><span>Référence de votre commande</span><strong id="cs-fees-ref">'+escapeHtml(ref)+'</strong>'
   +'<div class="cs-fees-ref-btns"><button type="button" id="cs-fees-ref-copy">Copier</button><a href="/suivi?ref='+encodeURIComponent(ref)+'" target="_blank" rel="noopener">Suivre ma commande</a></div></div>'}
 async function copyOrderRef(ref){const b=document.getElementById('cs-fees-ref-copy');
  try{await navigator.clipboard.writeText(ref);b.textContent='Copié ✓'}
  catch(e){const r=document.createRange();r.selectNodeContents(document.getElementById('cs-fees-ref'));const s=getSelection();s.removeAllRanges();s.addRange(r);b.textContent='Référence sélectionnée : copiez-la'}}
 function showFeesStep(order){feesOrder=order&&order.orderId&&order.proofToken?{orderId:order.orderId,proofToken:order.proofToken}:null;
  const old=document.getElementById('cs-fees');if(old)old.remove();
  const f=document.createElement('div');f.id='cs-fees';f.setAttribute('role','dialog');f.setAttribute('aria-modal','true');f.setAttribute('aria-labelledby','cs-fees-title');
  f.innerHTML='<div class="cs-fees-card">'
   +'<div class="cs-fees-icon"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg></div>'
   +'<h3 id="cs-fees-title">Merci pour votre commande !</h3>'
   +orderRefHtml(order&&order.orderReference)
   +'<p>Elle est bien enregistrée, mais votre capture ne nous est pas parvenue. Renvoyez-la ci-dessous pour que la commande soit traitée.</p>'
   +'<ul class="cs-fees-conds">'
   +'<li class="cs-todo"><span class="cs-cond-dot">!</span><div><b>Règlement à l’avance, avant la livraison</b><small>Afin de garantir la bonne préparation de votre commande, nous vous prions de bien vouloir régler, avant la livraison, les <strong>frais de livraison de '+money(DELIVERY_FEE)+'</strong> par Orange Money ou MTN Mobile Money. Vous pouvez aussi régler une partie du montant de votre commande si vous le souhaitez : le solde restera à payer à la livraison.</small></div></li></ul>'
   +'<p class="cs-fees-foot">Dès réception et vérification de votre preuve de paiement, votre commande sera confirmée et traitée. Nous vous remercions sincèrement de votre confiance.</p>'
   +momoBlock(!!feesOrder)
   +'<div class="cs-fees-actions"><button type="button" class="cs-fees-ok" id="cs-fees-ok">J’ai bien compris, merci</button></div></div>';
  document.body.appendChild(f);
  f.addEventListener('click',e=>{if(e.target===f)closeFees()});
  document.getElementById('cs-fees-ok').addEventListener('click',closeFees);
  const refCopy=document.getElementById('cs-fees-ref-copy');if(refCopy)refCopy.addEventListener('click',()=>copyOrderRef(order.orderReference));
  f.addEventListener('click',e=>{const c=e.target.closest&&e.target.closest('.cs-pay-copy');if(!c)return;const v=c.getAttribute('data-copy');const ok=()=>{c.textContent='Numéro copié ✓'};try{navigator.clipboard.writeText(v).then(ok,ok)}catch{ok()}});
  const send=document.getElementById('cs-proof-send');if(send)send.addEventListener('click',sendProof);
  f.classList.add('cs-open');f.setAttribute('aria-hidden','false');setTimeout(()=>{const b=document.getElementById('cs-fees-ok');if(b)b.focus({preventScroll:true})},60)}
 let turnstileToken='';let turnstileWidget=null;
 const turnstileKey=(document.querySelector('meta[name="turnstile-site-key"]')||{}).content||'';
 function resetTurnstile(){turnstileToken='';try{if(window.turnstile&&turnstileWidget!==null)window.turnstile.reset(turnstileWidget)}catch{}}
 if(turnstileKey){const box=document.getElementById('cs-turnstile');if(box){window.csTurnstileReady=()=>{turnstileWidget=window.turnstile.render(box,{sitekey:turnstileKey,callback:t=>{turnstileToken=t},'expired-callback':()=>{turnstileToken=''},'error-callback':()=>{turnstileToken=''}})};const s=document.createElement('script');s.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=csTurnstileReady';s.async=true;s.defer=true;document.head.appendChild(s)}}
 // Commande en trois volets : panier, livraison, paiement. Chaque bouton « Continuer » ouvre le suivant.
 const volets=[...form.querySelectorAll('.cs-volet')],dialogue=document.getElementById('cs-order-dialog');let etape=1;
 function allerA(n){if(n===0){closeForm();showCart();return}etape=n;volets.forEach((v,i)=>{v.hidden=i!==n-1});
  document.getElementById('cs-order-title').textContent=n===1?'Livraison':'Paiement';
  document.getElementById('cs-order-intro').textContent=n===1?'Où et à qui devons-nous livrer ?':fee()?'Vérifiez votre commande, réglez les frais de livraison, puis ajoutez la capture.':'Vérifiez votre commande, puis envoyez-la.';
  form.querySelectorAll('.ux-steps li').forEach((li,i)=>{li.classList.toggle('fait',i<n);if(i===n)li.setAttribute('aria-current','step');else li.removeAttribute('aria-current')});
  if(n===2){const v=id=>escapeHtml(document.getElementById(id).value.trim());document.getElementById('cs-recap').innerHTML='<div><b>'+v('cs-name')+'</b><span>'+v('cs-phone')+'</span><span>'+v('cs-city')+' · '+v('cs-address')+'</span><span>'+v('cs-reception')+' · '+v('cs-payment')+'</span></div><button type="button" class="ng-link" data-etape="1">Modifier</button>';renderSummary()}
  dialogue.scrollTop=0;const t=document.getElementById('cs-order-title');t.tabIndex=-1;t.focus({preventScroll:true})}
 form.addEventListener('click',e=>{const b=e.target.closest('[data-etape]');if(b&&!submitting&&Number(b.dataset.etape)<etape)allerA(Number(b.dataset.etape))});
 // Erreurs en français, sous chaque champ (pas de bulle du navigateur).
 function champsValides(zone){let premier=null;zone.querySelectorAll('[required]').forEach(el=>{const box=el.closest('.cs-field'),vide=!String(el.value||'').trim();box.querySelector('.cs-err')?.remove();el.classList.toggle('cs-invalid',vide);if(vide){const m=document.createElement('small');m.className='cs-err';m.setAttribute('role','alert');m.textContent=el.tagName==='SELECT'?'Choisissez une option.':'Ce champ est obligatoire.';box.appendChild(m);premier=premier||el}});if(premier){premier.focus({preventScroll:true});premier.closest('.cs-field').scrollIntoView({block:'center',behavior:'smooth'})}return !premier}
 form.addEventListener('input',e=>{if(e.target.classList.contains('cs-invalid')&&String(e.target.value).trim()){e.target.classList.remove('cs-invalid');e.target.closest('.cs-field').querySelector('.cs-err')?.remove()}});
 form.addEventListener('submit',async e=>{e.preventDefault();notice.className='cs-notice';notice.textContent='';if(submitting)return;if(etape===1){if(champsValides(volets[0]))allerA(2);return}if(!champsValides(volets[0])){allerA(1);champsValides(volets[0]);return}if(!champsValides(volets[1]))return;if(!cart.length){notice.className='cs-notice cs-error';notice.textContent='Votre panier est vide.';return}if(pricesMissing()){renderSummary();return}if(turnstileKey&&!turnstileToken){notice.className='cs-notice cs-error';notice.textContent='Vérification anti-robot en cours, réessayez dans un instant.';return}const fd=new FormData(form);const payload={name:fd.get('name'),phone:fd.get('phone'),city:fd.get('city'),items:cart.map(i=>({name:i.name,sku:i.sku||skuByName[i.name]||'',quantity:i.quantity,size:i.size||'',offer:offerOn(i)?i.offer:''})),basketOffer:(basketOffer()||{}).code||'',requestKey:getRequestKey(),source:fd.get('source'),reception:fd.get('reception'),payment:fd.get('payment'),address:fd.get('address'),gps:fd.get('gps')||'',website:fd.get('website'),turnstileToken:turnstileToken,expectedSubtotal:total()};if(proofMissing()){syncSubmit();document.getElementById('cs-pay-details').scrollIntoView({block:'center',behavior:'smooth'});return}if(fee())payload.proof=proofImage;submitting=true;syncSubmit();submitBtn.textContent='Envoi en cours…';
 try{const res=await fetch('/api/orders',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});const data=await res.json().catch(()=>({}));if(data.offersChanged)loadShop(true);if(!res.ok||data.ok!==true)throw new Error(data.error||'Impossible de confirmer l’enregistrement de la commande.');rememberOrder(data.orderReference,payload.phone,payload.items,total()+(data.deliveryFee===0?0:DELIVERY_FEE));try{const bo=basketOffer(),np=cart.filter(i=>offerOn(i)&&i.offerPid).map(i=>i.offerPid);if(bo){np.push(bo.pid);window.nsBasket.clear()}if(np.length&&typeof window.nsNegoOrdered==='function')window.nsNegoOrdered(np)}catch(e){}if(window.csSaveLastDelivery)window.csSaveLastDelivery(payload);cart=[];save();sessionStorage.removeItem('cs_checkout_key');form.reset();proofImage='';refreshPayBody();notice.className='cs-notice';notice.textContent='';submitBtn.textContent='Envoyer ma commande';closeCart();closeForm();(data.proofReceived?showOrderToast('Commande envoyée et preuve de paiement reçue. Merci !',6000):data.deliveryFee===0?showOrderToast('Commande envoyée, livraison offerte. Nous la confirmons très vite.',7000):showFeesStep(data))}catch(err){notice.className='cs-notice cs-error';notice.textContent=err.message||'Erreur de connexion. Réessayez après vérification.';submitBtn.textContent='Réessayer'}finally{submitting=false;syncSubmit();resetTurnstile()}
 });renderCart();
})();
