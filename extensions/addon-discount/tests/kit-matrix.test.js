import {readFileSync} from 'node:fs';
import {describe, expect, it} from 'vitest';
import {run} from '../src/run.js';

const fixtures = ['addon-deal', 'sf-bundle-existing-lens-deal',
  'sf-bundle-gift-complete', 'sf-bundle-gift-missing-component', 'no-discounts'];

function load(name) {
  const file = new URL('./fixtures/' + name + '.json', import.meta.url);
  const {input, output} = JSON.parse(readFileSync(file, 'utf8')).payload;
  for (const line of input.cart?.lines || []) {
    const product = line.merchandise?.product;
    for (const field of [product?.giftTrigger, product?.addonConfig]) {
      if (typeof field?.value === 'string') field.value = JSON.parse(field.value);
    }
  }
  return {input, output};
}

describe('discounts with native JSON metafields', () => {
  for (const fixture of fixtures) {
    it('preserves the complete output of ' + fixture, () => {
      const {input, output} = load(fixture);
      expect(run(input)).toEqual(output);
    });
  }

  it('does not share eligibility between instances of the same offer', () => {
    const {input} = load('sf-bundle-gift-complete');
    const second = structuredClone(input.cart.lines);
    for (const line of second) {
      line.id += '-second';
      line.cgpGrp.value = 'another-kit';
    }
    const complete = run(input);
    input.cart.lines.push(...second.filter(line => !line.cgpFor || line.cgpFree));
    expect(run(input)).toEqual(complete);
    input.cart.lines.push(...second.filter(line => line.cgpFor && !line.cgpFree));
    expect(run(input).discounts).toHaveLength(complete.discounts.length * 2);
  });
});
