// Landing: comparsa allo scroll (dissolvenza + 20px) e bordo della barra quando si scorre.
(function () {
  var nav = document.getElementById('nav');
  var onScroll = function () { nav.classList.toggle('scrolled', window.scrollY > 4); };
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });

  var items = document.querySelectorAll('.reveal, .reveal-zoom');
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce || !('IntersectionObserver' in window)) {
    items.forEach(function (el) { el.classList.add('in'); });
    return;
  }
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      e.target.classList.add('in');
      io.unobserve(e.target);
    });
  }, { threshold: 0.15, rootMargin: '0px 0px -6% 0px' });
  items.forEach(function (el, i) {
    // Piccolo scaglionamento solo tra elementi vicini della stessa riga
    el.style.transitionDelay = (el.classList.contains('card') ? (i % 3) * 60 : 0) + 'ms';
    io.observe(el);
  });
})();
