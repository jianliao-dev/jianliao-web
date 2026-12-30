export const openComponentRef = (vm, refName, ...args) => {
  const refs = vm && vm.$refs ? vm.$refs : null;
  const target = refs ? refs[refName] : null;
  if (!target || typeof target.open !== 'function') {
    return false;
  }
  target.open(...args);
  return true;
};

export const openComponentRefNextTick = (vm, refName, ...args) => {
  if (!vm || typeof vm.$nextTick !== 'function') {
    return false;
  }
  vm.$nextTick(() => {
    openComponentRef(vm, refName, ...args);
  });
  return true;
};
