# AI agents

Claude, Cursor and other AI agents can work in Sticker Foundry over [MCP](https://modelcontextprotocol.io). An agent uses the window you have open: you see every change, and Undo works for both of you.

> Make 30 mm stickers from the PNGs in my Downloads/cats folder, four of each, with a thin white border. Show me the label before we print.

## Connect an agent

1. In the app, open **Help → AI Agents…** (or **AI agents** on the start screen) and tick **Allow AI agents**. It is off until you do.
2. For Claude Code, copy the command shown there and run it once in a terminal. For Claude Desktop, Cursor and others, copy the JSON into that app's MCP settings file.
3. Start a new session in the agent.

If the app is closed, it opens when the agent first uses it. If you move or reinstall the app somewhere else, connect again.

## What an agent can do

| Tool                                                    |                                                                                   |
| ------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `get_state`                                             | Stickers, sizes, warnings, layout, job and printers                               |
| `preview_label`                                         | A picture of a label with its cut lines                                           |
| `list_materials`                                        | The label stocks the app knows                                                    |
| `add_images`                                            | Add image files, or split contact sheets                                          |
| `update_sticker`, `duplicate_sticker`, `remove_sticker` | Size, rim, shape, background removal, quantity and so on                          |
| `set_layout`, `move_copy`                               | Free layout or sheets, spacing, lengths, sheet background, placing a copy by hand |
| `set_job`                                               | Print and/or cut, copies, material, printer. Sends nothing                        |
| `undo`, `redo`                                          |                                                                                   |
| `new_project`, `open_project`, `save_project`           | Work with `.icstudio` files                                                       |
| `request_print`                                         | Ask you to start the job                                                          |

## What stays with you

- **Printing and cutting.** `request_print` opens a dialog with the job, stock and knife settings. Nothing is sent until you press the button there, and exactly the job shown is sent.
- **Knife force, speed and cut alignment.** There is no tool for them. A project file can carry its own material, which is why the dialog shows the knife settings: check them.
- **Unsaved work.** New and Open ask you first, as always. Saving never replaces another existing file.

An agent can open any image or `.icstudio` file you can, by its full path on this computer. Network paths are refused.

## How it works

The agent starts `out/main/mcp.js`, a small stdio server run by the app's own executable (`ELECTRON_RUN_AS_NODE`). It only passes calls on; the work happens in the app.

1. While agents are allowed, the app listens on a local pipe (`main/agentServer.ts`) and writes its name and a random token to `agent.json` in its user-data folder. Both are new on every start. No network port is opened.
2. `mcp.js` reads that file when it connects, so an agent's settings hold no secrets and survive a restart of the app.
3. The main process checks the arguments and reads the files a call names, then hands it to the window.
4. `renderer/src/agent.ts` carries it out through the store actions the buttons use, waits until the stickers are rebuilt, and answers with the new state. One call is one undo step (`set_layout` with a background image is two).

Tools are described once, in `src/shared/agentTools.ts`. To add one, describe it there and carry it out in `agent.ts`; the type checker points out what is missing.
