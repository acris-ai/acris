# @acrisai/cli

## 0.2.0

### Minor Changes

- 3ea5f3d: Every `acris` command now works from any folder, as `docker` does. Acris keeps the list of agents, their versions and its settings in `~/.acris` (or `ACRIS_HOME`), and an agent folder can be anywhere. `acris agent create` creates the agent in the current folder, `acris agent add <folder>` adds existing agents, and `acris agent remove` forgets one. `acris agent ls` shows each agent's folder. A project `acris.yaml` above the agents still sets the team server for them.
  
  Workspaces and `--workspace` are gone. The desktop app no longer asks for a workspace folder.
  
  The desktop app now shows a changed tool within two seconds while an agent runs in watch mode.

### Patch Changes

- Updated dependencies [3ea5f3d]
  - @acrisai/agent@0.2.0

## 0.1.1

### Patch Changes

- e43b54a: A `--workspace` or `ACRIS_WORKSPACE` folder that does not exist now gives a clear error instead of `ENOENT`. `acris new` creates the folder when it does not exist yet.
- @acrisai/agent@0.1.1
