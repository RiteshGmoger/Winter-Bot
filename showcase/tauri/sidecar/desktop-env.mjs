import os from 'node:os';

export function desktopEnv(env = process.env, home = os.userInfo().homedir) {
  const child = { ...env };
  delete child.WINTER_BOT_AWS_KEY;
  if (!env.PAI_WORKSTATION_LAUNCHER) return child;
  child.HOME = home;
  for (const key of ['XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_CACHE_HOME', 'XDG_STATE_HOME']) {
    const saved = env[`PAI_DESKTOP_${key}`];
    if (saved) child[key] = saved; else delete child[key];
    delete child[`PAI_DESKTOP_${key}`];
  }
  delete child.PAI_DESKTOP_HOME;
  delete child.PAI_DATA_DIR;
  delete child.PAI_WORKSTATION_LAUNCHER;
  return child;
}
