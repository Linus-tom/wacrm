import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AGENDA_TOOLS } from './mcp-tools';

// The Hermes plugin bundles the tool definitions so the agent starts without
// the network; they must stay identical to what the CRM serves (tools/list).
const dir = join(process.cwd(), 'integrations', 'hermes', 'tomcrm-agenda');

describe('Hermes plugin tomcrm-agenda', () => {
  it('tools.json é igual às ferramentas que o CRM serve', () => {
    const bundled = JSON.parse(readFileSync(join(dir, 'tools.json'), 'utf8'));
    expect(bundled).toEqual(JSON.parse(JSON.stringify(AGENDA_TOOLS)));
  });

  it('plugin.yaml declara as mesmas ferramentas', () => {
    const yaml = readFileSync(join(dir, 'plugin.yaml'), 'utf8');
    const declared = [...yaml.matchAll(/^\s+- (\w+)$/gm)].map((m) => m[1]);
    expect(declared).toEqual(AGENDA_TOOLS.map((t) => t.name));
  });
});
