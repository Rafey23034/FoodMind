const core = require('@foodmind/core');

test('core package resolves', () => {
  expect(core).toBeDefined();
  expect(typeof core).toBe('object');
});
