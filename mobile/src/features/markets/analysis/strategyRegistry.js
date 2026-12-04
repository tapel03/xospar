// Strategy registry.
// New analysis strategies can be registered here without changing
// the core analysis runner.

const strategies = new Map();

export function registerStrategy(name, strategy) {
  if (!name || !strategy || typeof strategy.analyse !== 'function') {
    throw new Error('A strategy requires a name and an analyse function.');
  }

  strategies.set(name, strategy);
}

export function getStrategy(name) {
  return strategies.get(name) || null;
}

export function getStrategyNames() {
  return [...strategies.keys()];
}

export function removeStrategy(name) {
  return strategies.delete(name);
}

export function clearStrategies() {
  strategies.clear();
}