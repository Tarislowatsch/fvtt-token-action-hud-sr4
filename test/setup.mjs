import { vi } from 'vitest';

vi.stubGlobal('game', {
  i18n: {
    lang:     'en',
    has:      () => true,
    localize: (key) => key,
    format:   (key, data) => [key, ...Object.values(data ?? {})].join(' '),
  },
  system: { id: 'shadowrun4e' },
  combat: null,
  tokenActionHud: { update: vi.fn() },
});

vi.stubGlobal('ui', {
  notifications: { warn: vi.fn() },
});

vi.stubGlobal('foundry', {
  applications: { api: { DialogV2: { wait: vi.fn() } } },
});

vi.stubGlobal('Hooks', { once: vi.fn(), call: vi.fn() });

vi.stubGlobal('fromUuid', vi.fn().mockResolvedValue(null));
