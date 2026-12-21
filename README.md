# sillytavern-groupchat-lorebooks

Minimal SillyTavern third-party extension that loads character-bound lorebooks (World Info) for all active members of a group chat into the prompt.

## Why

In SillyTavern's native World Info pipeline (`public/scripts/world-info.js`), `getCharacterLore()` loads only `characters[this_chid]` (the currently speaking member). Even when a group uses **Join** card mode, non-speaking members' character-bound lorebooks are not scanned or injected unless manually attached as Global or Chat Lore.

## How It Works

Hooks SillyTavern's native `WORLDINFO_ENTRIES_LOADED` event right before World Info sorting, keyword scanning, token budgeting, and prompt injection:

1. Checks whether a group chat (`context.groupId`) is active.
2. Iterates over `group.members`, skipping muted members (`group.disabled_members`) by default.
3. Collects each member's primary character lorebook (`data.extensions.world`) and optional auxiliary books (`world_info.charLore`).
4. Deduplicates against already-loaded Global, Chat, Persona, and active-speaker lorebooks.
5. Loads missing lorebooks via `loadWorldInfo()` and appends their entries into `characterLore` so SillyTavern's normal insertion strategy, keyword triggers, constant entries, recursion, and token budget handle them natively.

## Settings (`Extensions` → `Group Chat Character Lorebooks`)

- **Load group members' character lorebooks in group chats** *(default: on)* — master toggle.
- **Include auxiliary (additional) character lorebooks** *(default: on)* — also include extra books linked to characters via `More... → Link to World Info`.
- **Include muted (disabled) group members** *(default: off)* — keep muted members' lorebooks excluded unless enabled.
- **Debug console logging** *(default: off)* — logs injected lorebook names and entry counts to browser DevTools (`[GroupChatLorebooks]`).

## Install

In SillyTavern: **Extensions** (stacked cubes) → **Install Extension** → paste:

```text
https://github.com/cepunkt/sillytavern-groupchat-lorebooks
```

Reload the page after installing.

## License

Apache License 2.0 ([LICENSE](LICENSE)).
