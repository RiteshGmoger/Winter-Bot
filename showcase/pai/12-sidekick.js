// The chosen sidekick: the LED matrix dither blob, without the drips, with the agent layer on top.
Companion.register(Companion.ditherKit({
  id: 'sidekick', label: 'Sidekick', matrix: true, pixel: 1.3, glow: 0.55, speed: 80,
  pal: [[16, 16, 16], [73, 73, 73], [155, 155, 155], [217, 217, 217], [248, 248, 248]],
  plugin: (kit) => Companion.agentPlugin?.(kit) ?? null,
}));
