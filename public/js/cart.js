(function(){
  var f=document.getElementById("cs-cart-float");
  if(!f)return;
  var K="cs_float_pos_v1",M=8,sx=0,sy=0,ox=0,oy=0,moved=false,drag=false,pid=null,suppressClick=false;
  function clamp(x,y){var w=f.offsetWidth,h=f.offsetHeight;return[Math.min(Math.max(M,x),Math.max(M,innerWidth-w-M)),Math.min(Math.max(M,y),Math.max(M,innerHeight-h-M))]}
  function place(x,y){var c=clamp(x,y);f.style.left=c[0]+"px";f.style.top=c[1]+"px";f.style.right="auto";f.style.bottom="auto"}
  function save(){try{var r=f.getBoundingClientRect();localStorage.setItem(K,JSON.stringify({x:r.left/innerWidth,y:r.top/innerHeight}))}catch(e){}}
  function load(){try{var p=JSON.parse(localStorage.getItem(K));if(p&&typeof p.x==="number"&&typeof p.y==="number")place(p.x*innerWidth,p.y*innerHeight)}catch(e){}}
  load();
  f.addEventListener("pointerdown",function(e){if(e.button>0)return;var r=f.getBoundingClientRect();sx=e.clientX;sy=e.clientY;ox=r.left;oy=r.top;drag=true;moved=false;pid=e.pointerId;try{f.setPointerCapture(pid)}catch(x){}});
  f.addEventListener("pointermove",function(e){if(!drag)return;var dx=e.clientX-sx,dy=e.clientY-sy;if(!moved&&Math.hypot(dx,dy)<6)return;moved=true;f.classList.add("cs-dragging");place(ox+dx,oy+dy);e.preventDefault()});
  function end(){if(!drag)return;drag=false;f.classList.remove("cs-dragging");if(moved){save();suppressClick=true;setTimeout(function(){suppressClick=false},500)}try{f.releasePointerCapture(pid)}catch(x){}}
  f.addEventListener("pointerup",function(e){var wasMoved=moved;end();if(wasMoved||f.tagName!=="A"||(e.button>0))return;if(typeof window.csOpenProductCart==="function")return;try{sessionStorage.setItem("cs_open_cart","1")}catch(x){}setTimeout(function(){if(!suppressClick)location.href=f.getAttribute("href")||"/#panier"},350)});f.addEventListener("pointercancel",end);
  document.addEventListener("click",function(e){if(!suppressClick)return;var target=e.target&&e.target.closest?e.target.closest("#cs-cart-float"):null;if(!target)return;e.preventDefault();e.stopImmediatePropagation();suppressClick=false},true);
  f.addEventListener("dragstart",function(e){e.preventDefault()});
  /* Téléphone : empêche le menu d'appui long et le défilement de la page de couper le glissement. */
  f.setAttribute("draggable","false");f.style.touchAction="none";f.style.webkitTouchCallout="none";f.style.userSelect="none";f.style.webkitUserSelect="none";
  f.addEventListener("contextmenu",function(e){e.preventDefault()});
  f.addEventListener("touchmove",function(e){e.preventDefault()},{passive:false});
  function reclamp(){if(f.style.left){var r=f.getBoundingClientRect();place(r.left,r.top)}}window.addEventListener("resize",reclamp);window.addEventListener("orientationchange",function(){setTimeout(reclamp,250)});
})();
(function(){var b=document.getElementById("cs-cart-launch");if(!b)return;function place(){var n=document.querySelector(".cs-navbar");var s=n||document.getElementById("cs-cart-slot");if(!s)return false;if(b.parentNode!==s)s.appendChild(b);return true}if(place())return;var mo=new MutationObserver(function(){if(place())mo.disconnect()});mo.observe(document.documentElement,{childList:true,subtree:true})})();
/* Liens « Mon panier » des pages produit (/#panier) : on mémorise la demande pour que l'accueil ouvre le panier, même si le #panier se perd. */
document.addEventListener("click",function(e){var a=e.target&&e.target.closest?e.target.closest('a[href="/#panier"]'):null;if(a&&typeof window.csOpenProductCart!=="function"){try{sessionStorage.setItem("cs_open_cart","1")}catch(x){}}},true);
/* Accueil : ouvre le panier si on arrive depuis une page produit. */
(function(){if(!document.getElementById("cs-cart-overlay"))return;var flag=false;try{flag=sessionStorage.getItem("cs_open_cart")==="1";sessionStorage.removeItem("cs_open_cart")}catch(e){}if(!flag)return;var n=0;(function t(){if(typeof window.csOpenCart==="function"){window.csOpenCart();return}if(n++<50)setTimeout(t,100)})()})();
