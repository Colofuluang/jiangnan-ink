import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ logLevel: 'silent', server: { middlewareMode: true }, appType: 'custom' });
let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log(`PASS ${name}`); };
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
try {
  const { createLazyModal } = await server.ssrLoadModule('/src/ui/lazyModal.ts');
  let theme = 'day', loads = 0, mounts = 0, errors = 0, preparations = 0;
  const first = deferred();
  const modal = createLazyModal({
    load: () => { loads++; return first.promise; },
    beforeOpen: () => { preparations++; },
    onError: () => { errors++; },
  });
  const factory = () => {
    mounts++;
    let visible = false;
    return { theme, disposed: false, option: null,
      open(id) { visible = true; this.option = id; },
      close() { visible = false; }, isOpen: () => visible,
      dispose() { this.disposed = true; visible = false; },
    };
  };
  check('no eager load or mount before first request', () => { assert.equal(loads, 0); assert.equal(modal.get(), null); });
  const opening = modal.open('latest-scene');
  const duplicate = modal.open();
  check('opening immediately blocks interactions and prepares pickup cancellation once', () => {
    assert.equal(modal.isOpen(), true); assert.equal(modal.isLoading(), true); assert.equal(preparations, 1); assert.equal(loads, 1);
  });
  theme = 'night'; first.resolve(factory); await Promise.all([opening, duplicate]);
  check('rapid clicks mount once with current state and preserve initial selection', () => {
    assert.equal(mounts, 1); assert.equal(modal.get().theme, 'night'); assert.equal(modal.get().option, 'latest-scene');
  });
  modal.close(); await modal.open();
  check('reopen reuses instance and import promise', () => { assert.equal(loads, 1); assert.equal(mounts, 1); });
  const instance = modal.get(); modal.dispose(); modal.dispose(); await modal.open();
  check('dispose removes existing instance and permanently rejects reopen', () => { assert.equal(instance.disposed, true); assert.equal(modal.get(), null); assert.equal(modal.isOpen(), false); });

  const cancelled = deferred();
  const cancelModal = createLazyModal({ load: () => cancelled.promise, beforeOpen() {}, onError() { errors++; } });
  const late = cancelModal.open(); cancelModal.close(); cancelled.resolve(factory); await late;
  check('Escape-style cancellation prevents late mount and ghost open', () => { assert.equal(cancelModal.isOpen(), false); assert.equal(cancelModal.get(), null); assert.equal(mounts, 1); });
  await cancelModal.open();
  check('cancelled successful load can be opened explicitly later', () => assert.equal(cancelModal.get().isOpen(), true));
  cancelModal.dispose();

  const unloaded = deferred();
  const unloadModal = createLazyModal({ load: () => unloaded.promise, beforeOpen() {}, onError() { errors++; } });
  const unloading = unloadModal.open(); unloadModal.dispose(); unloaded.resolve(factory); await unloading;
  check('unload during import never mounts a late dialog', () => assert.equal(unloadModal.get(), null));

  let attempts = 0;
  const retryModal = createLazyModal({
    load: () => ++attempts === 1 ? Promise.reject(new Error('offline')) : Promise.resolve(factory),
    beforeOpen() {}, onError() { errors++; },
  });
  await retryModal.open();
  check('failed import is handled and unblocks the UI', () => { assert.equal(errors, 1); assert.equal(retryModal.isOpen(), false); });
  await retryModal.open();
  check('failure clears rejected promise and next explicit click retries successfully', () => { assert.equal(attempts, 2); assert.equal(retryModal.get().isOpen(), true); });
  retryModal.dispose();
  let blockedLoads = 0;
  const blockedModal = createLazyModal({
    load: () => { blockedLoads++; return Promise.resolve(factory); },
    beforeOpen() {}, onError() {}, isBlocked: () => true,
  });
  await blockedModal.open();
  check('another active dialog prevents a second import and mount', () => { assert.equal(blockedLoads, 0); assert.equal(blockedModal.isOpen(), false); });
  console.log(`Step 29: ${passed} checks passed`);
} finally { await server.close(); }
