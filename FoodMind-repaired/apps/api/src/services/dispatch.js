const dispatch = require('../repos/dispatch');

// Optional timer so an offer that nobody reads still expires and moves to the next rider, and ready orders reach
// riders who came online after them. Correctness does not depend on it: the same sweep runs lazily on every offer read.
const INTERVAL_MS = 20000;
let worker = null;

function startOfferWorker() {
  if (worker) return worker;
  worker = setInterval(async () => {
    try {
      await dispatch.sweepExpiredOffers();
      await dispatch.dispatchOpenOrders();
    } catch (error) {
      console.error('Offer worker:', error.message);
    }
  }, INTERVAL_MS);
  worker.unref();
  return worker;
}

function stopOfferWorker() {
  if (worker) clearInterval(worker);
  worker = null;
}

module.exports = { offerToRiders: dispatch.offerToRiders, sweepExpiredOffers: dispatch.sweepExpiredOffers, startOfferWorker, stopOfferWorker };
