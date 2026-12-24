import { describe, expect, it } from 'vitest';
import { mergeValues, parseUniforms } from '../../preview/uniforms';

describe('uniform names that collide with Object.prototype', () => {
  it('keeps numeric defaults', () => {
    const controls = parseUniforms('uniform float constructor;\nuniform float toString;\nuniform constructor x;\n');
    expect(controls.map((c) => c.name)).toEqual(['constructor', 'toString']);
    expect(mergeValues(controls, {})).toEqual({ constructor: [0.5], toString: [0.5] });
  });
});
