import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const styles = readFileSync('src/ui/styles.css', 'utf8');

describe('sticky primary navigation', () => {
  it('sticks to the viewport without an ancestor scroll container capturing it', () => {
    const stickyHeaderRule = styles.match(/\.topbar\{[^}]*position:\s*sticky[^}]*\}/)?.[0];

    expect(stickyHeaderRule).toBeDefined();
    expect(stickyHeaderRule).toContain('top:0');
    expect(stickyHeaderRule).toContain('env(safe-area-inset-top,0px)');
    expect(styles).toContain('html,body,#root{width:100%;max-width:100%;overflow-x:clip}');
    expect(styles).toContain('.app-shell{width:100%;min-width:0;overflow-x:clip}');
  });
});
