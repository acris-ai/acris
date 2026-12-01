---
"@acrisai/cli": minor
---

Every `acris` command now works from any folder, as `docker` does. Acris keeps the list of agents, their versions and its settings in `~/.acris` (or `ACRIS_HOME`), and an agent folder can be anywhere. `acris agent create` creates the agent in the current folder, `acris agent add <folder>` adds existing agents, and `acris agent remove` forgets one. `acris agent ls` shows each agent's folder. A project `acris.yaml` above the agents still sets the team server for them.

Workspaces and `--workspace` are gone. The desktop app no longer asks for a workspace folder.

The desktop app now shows a changed tool within two seconds while an agent runs in watch mode.
