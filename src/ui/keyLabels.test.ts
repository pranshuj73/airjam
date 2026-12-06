import { describe, expect, it } from 'vitest';
import { keyName, stripItems } from './keyLabels';

describe('keyName', () => {
  it('prints arrows, shift and plain keys', () => {
    expect(keyName('ArrowLeft')).toBe('←');
    expect(keyName('shift+ArrowRight')).toBe('⇧→');
    expect(keyName('Enter')).toBe('⏎');
    expect(keyName('H')).toBe('H');
  });
});

describe('stripItems', () => {
  it('merges keys that share a label and skips hidden ones', () => {
    expect(stripItems([
      { key: 'h', label: 'left' },
      { key: 'ArrowLeft', label: 'left' },
      { key: 'q', label: 'tap', hidden: true },
      { key: 'x', label: 'delete' },
    ])).toEqual([{ keys: 'h/←', label: 'left' }, { keys: 'x', label: 'delete' }]);
  });
});
