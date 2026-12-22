/* Correctif de secours pour les volets Panier et Mes commandes.
   Il centralise les clics en phase de capture afin qu'ils fonctionnent
   même si un ancien gestionnaire de clic est resté attaché au bouton. */
(function () {
  'use strict';

  function closeMenu() {
    const menu = document.getElementById('cs-menu-overlay');
    if (menu) {
      menu.classList.remove('open');
      menu.setAttribute('aria-hidden', 'true');
    }
  }

  function openCart() {
    closeMenu();
    if (typeof window.csOpenCart === 'function') {
      window.csOpenCart();
      return;
    }
    const overlay = document.getElementById('cs-cart-overlay');
    if (overlay) {
      overlay.classList.add('open');
      overlay.setAttribute('aria-hidden', 'false');
      document.body.classList.add('cs-drawer-open');
    }
  }

  function openOrders() {
    closeMenu();
    if (typeof window.csOpenOrders === 'function') {
      window.csOpenOrders();
      return;
    }
    const overlay = document.getElementById('cs-orders-overlay');
    if (overlay) {
      overlay.classList.add('open');
      overlay.setAttribute('aria-hidden', 'false');
      document.body.classList.add('cs-drawer-open');
    }
  }

  document.addEventListener('click', function (event) {
    const target = event.target && event.target.closest
      ? event.target.closest('#cs-cart-launch, #cs-cart-float, #cs-track-shortcut')
      : null;
    if (!target) return;

    event.preventDefault();
    event.stopImmediatePropagation();

    if (target.matches('#cs-cart-launch, #cs-cart-float')) {
      openCart();
    } else {
      openOrders();
    }
  }, true);
})();
