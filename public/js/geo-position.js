/* NordShop — bouton « Utiliser ma position » du formulaire de commande.
   Enregistre la position actuelle du client dans le champ caché #cs-gps ("lat,lng,précision en m").
   Elle est envoyée avec la commande ; le serveur la transforme en lien carte dans l'adresse. */
(function(){
  var btn=document.getElementById('cs-geo'),hid=document.getElementById('cs-gps'),st=document.getElementById('cs-geo-status'),addr=document.getElementById('cs-address'),form=document.getElementById('cs-order-form');
  if(!btn||!hid||!st||!addr)return;
  var label=btn.querySelector('span'),idle=label?label.textContent:'Utiliser ma position',busy=false;
  function setLabel(t){if(label)label.textContent=t}
  function msg(cls,html){st.className='cs-geo-status'+(cls?' '+cls:'');st.innerHTML=html}
  function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
  function clear(){hid.value='';addr.required=true;msg('','');setLabel(idle);btn.classList.remove('cs-geo-on')}
  function ok(p){
    var la=p.coords.latitude,lo=p.coords.longitude,ac=Math.round(p.coords.accuracy||0);
    hid.value=la.toFixed(6)+','+lo.toFixed(6)+(ac?','+ac:'');
    addr.required=false; /* la position suffit si le client n'écrit rien */
    var url='https://www.google.com/maps?q='+la.toFixed(6)+','+lo.toFixed(6);
    msg('cs-geo-ok','✓ Position enregistrée'+(ac?' (précision ≈ '+ac+' m)':'')+' et envoyée avec votre commande. <a href="'+esc(url)+'" target="_blank" rel="noopener">Voir sur la carte</a> · <button type="button" class="cs-geo-clear">Retirer</button>');
    setLabel('Position prise');btn.classList.add('cs-geo-on');
  }
  function ko(e){
    var t={1:'Autorisation refusée : activez la localisation pour ce site dans votre navigateur, ou saisissez votre adresse à la main.',2:'Position introuvable pour le moment. Vérifiez votre GPS ou votre connexion, ou saisissez votre adresse.',3:'La localisation a pris trop de temps. Réessayez, ou saisissez votre adresse.'}[e&&e.code]||'Impossible de récupérer votre position. Saisissez votre adresse à la main.';
    hid.value='';addr.required=true;msg('cs-geo-err',esc(t));setLabel(idle);btn.classList.remove('cs-geo-on');
  }
  btn.addEventListener('click',function(){
    if(busy)return;
    if(!navigator.geolocation){msg('cs-geo-err','Votre navigateur ne permet pas la géolocalisation. Saisissez votre adresse à la main.');return}
    if(window.isSecureContext===false){msg('cs-geo-err','La localisation nécessite une connexion sécurisée (https). Saisissez votre adresse à la main.');return}
    busy=true;btn.disabled=true;setLabel('Localisation…');msg('','Recherche de votre position…');
    navigator.geolocation.getCurrentPosition(function(p){busy=false;btn.disabled=false;ok(p)},function(e){busy=false;btn.disabled=false;ko(e)},{enableHighAccuracy:true,timeout:15000,maximumAge:30000});
  });
  st.addEventListener('click',function(e){if(e.target&&e.target.classList&&e.target.classList.contains('cs-geo-clear'))clear()});
  if(form)form.addEventListener('reset',function(){setTimeout(clear,0)});
})();
