/* Entrada para hospedagens Node.js (Hostinger/Passenger).
   O servidor de verdade fica em servidor.mjs. */
import('./servidor.mjs').catch(function (erro) {
  console.error(erro);
  process.exit(1);
});
