// El álbum se mudó a puebloapueblo.com.co: se borra el service worker viejo y se lleva al usuario a la dirección nueva.
(function () {
  var destino = 'https://puebloapueblo.com.co/' + location.search + location.hash;
  var ir = function () { location.replace(destino); };
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.getRegistrations().then(function (rs) {
      return Promise.all(rs.map(function (r) { return r.unregister(); }));
    }).then(function () { return window.caches ? caches.keys().then(function (ks) { return Promise.all(ks.map(function (k) { return caches.delete(k); })); }) : 0; })
      .then(ir, ir);
  } else { ir(); }
})();
