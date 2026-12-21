import { extension_settings, getContext } from '../../../extensions.js';
import { power_user } from '../../../power-user.js';
import { getCharaFilename } from '../../../utils.js';
import {
    loadWorldInfo,
    METADATA_KEY as CHAT_LOREBOOK_METADATA_KEY,
    selected_world_info,
    world_info,
} from '../../../world-info.js';

const MODULE_NAME = 'groupChatLorebooks';
const LOG_PREFIX = '[GroupChatLorebooks]';

const DEFAULT_SETTINGS = Object.freeze({
    enabled: true,
    includeMuted: false,
    includeAuxiliary: true,
    debug: false,
});

function getSettings() {
    if (!extension_settings[MODULE_NAME] || typeof extension_settings[MODULE_NAME] !== 'object') {
        extension_settings[MODULE_NAME] = { ...DEFAULT_SETTINGS };
    }
    const settings = extension_settings[MODULE_NAME];
    for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
        if (typeof settings[key] !== typeof value) {
            settings[key] = value;
        }
    }
    return settings;
}

function collectMemberWorldNames(character, charIndex, includeAuxiliary) {
    const names = [];
    const primary = character?.data?.extensions?.world;
    if (typeof primary === 'string' && primary.trim()) {
        names.push(primary.trim());
    }
    if (includeAuxiliary && Array.isArray(world_info?.charLore)) {
        const fileName = getCharaFilename(charIndex);
        const extra = world_info.charLore.find((entry) => entry?.name === fileName);
        if (extra && Array.isArray(extra.extraBooks)) {
            for (const book of extra.extraBooks) {
                if (typeof book === 'string' && book.trim()) {
                    names.push(book.trim());
                }
            }
        }
    }
    return names;
}

async function onWorldInfoEntriesLoaded(payload) {
    const settings = getSettings();
    if (!settings.enabled || !payload || !Array.isArray(payload.characterLore)) {
        return;
    }

    const context = getContext();
    if (!context.groupId || !Array.isArray(context.groups) || !Array.isArray(context.characters)) {
        return;
    }

    const group = context.groups.find((g) => String(g?.id) === String(context.groupId));
    if (!group || !Array.isArray(group.members) || group.members.length === 0) {
        return;
    }

    const disabledMembers = new Set(Array.isArray(group.disabled_members) ? group.disabled_members : []);

    // Track every world already loaded by SillyTavern (global, chat, persona, active speaker)
    const loadedWorlds = new Set();
    for (const bucket of [payload.globalLore, payload.characterLore, payload.chatLore, payload.personaLore]) {
        if (!Array.isArray(bucket)) continue;
        for (const entry of bucket) {
            if (entry?.world) loadedWorlds.add(entry.world);
        }
    }
    if (Array.isArray(selected_world_info)) {
        for (const w of selected_world_info) {
            if (w) loadedWorlds.add(w);
        }
    }
    const chatWorld = context.chatMetadata?.[CHAT_LOREBOOK_METADATA_KEY];
    if (chatWorld) loadedWorlds.add(chatWorld);
    if (power_user?.persona_description_lorebook) {
        loadedWorlds.add(power_user.persona_description_lorebook);
    }

    const worldsToLoad = [];
    const seenCandidates = new Set();

    for (const memberAvatar of group.members) {
        if (!settings.includeMuted && disabledMembers.has(memberAvatar)) {
            continue;
        }
        const charIndex = context.characters.findIndex((c) => c?.avatar === memberAvatar);
        if (charIndex === -1) continue;

        const character = context.characters[charIndex];
        const memberWorlds = collectMemberWorldNames(character, charIndex, settings.includeAuxiliary);
        for (const worldName of memberWorlds) {
            if (loadedWorlds.has(worldName) || seenCandidates.has(worldName)) {
                continue;
            }
            seenCandidates.add(worldName);
            worldsToLoad.push(worldName);
        }
    }

    if (worldsToLoad.length === 0) {
        return;
    }

    const loadedData = await Promise.all(
        worldsToLoad.map(async (worldName) => {
            try {
                const data = await loadWorldInfo(worldName);
                return { worldName, data };
            } catch (err) {
                console.warn(`${LOG_PREFIX} Failed to load world "${worldName}":`, err);
                return { worldName, data: null };
            }
        }),
    );

    let addedEntries = 0;
    const addedWorlds = [];

    for (const { worldName, data } of loadedData) {
        if (!data || !data.entries || typeof data.entries !== 'object') {
            continue;
        }
        const entries = Object.keys(data.entries).map((key) => {
            const { uid, ...rest } = data.entries[key];
            return { uid, world: worldName, ...rest };
        });
        if (entries.length > 0) {
            payload.characterLore.push(...entries);
            addedEntries += entries.length;
            addedWorlds.push(worldName);
        }
    }

    if (settings.debug && addedEntries > 0) {
        console.debug(
            `${LOG_PREFIX} Injected ${addedEntries} entries from ${addedWorlds.length} group member lorebook(s):`,
            addedWorlds,
        );
    }
}

function renderSettingsUi() {
    const container = document.getElementById('extensions_settings');
    if (!container || document.getElementById('gcl_settings_root')) {
        return;
    }

    const settings = getSettings();
    const { saveSettingsDebounced } = getContext();

    const wrapper = document.createElement('div');
    wrapper.id = 'gcl_settings_root';
    wrapper.className = 'inline-drawer';
    wrapper.innerHTML = `
        <div class="inline-drawer-toggle inline-drawer-header">
            <b>Group Chat Character Lorebooks</b>
            <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
        </div>
        <div class="inline-drawer-content">
            <label class="checkbox_label" for="gcl_enabled">
                <input id="gcl_enabled" type="checkbox" />
                <span>Load group members' character lorebooks in group chats</span>
            </label>
            <label class="checkbox_label" for="gcl_include_auxiliary">
                <input id="gcl_include_auxiliary" type="checkbox" />
                <span>Include auxiliary (additional) character lorebooks</span>
            </label>
            <label class="checkbox_label" for="gcl_include_muted">
                <input id="gcl_include_muted" type="checkbox" />
                <span>Include muted (disabled) group members</span>
            </label>
            <label class="checkbox_label" for="gcl_debug">
                <input id="gcl_debug" type="checkbox" />
                <span>Debug console logging</span>
            </label>
        </div>
    `;

    container.appendChild(wrapper);

    const bindCheckbox = (id, key) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.checked = Boolean(settings[key]);
        el.addEventListener('change', () => {
            settings[key] = el.checked;
            saveSettingsDebounced();
        });
    };

    bindCheckbox('gcl_enabled', 'enabled');
    bindCheckbox('gcl_include_auxiliary', 'includeAuxiliary');
    bindCheckbox('gcl_include_muted', 'includeMuted');
    bindCheckbox('gcl_debug', 'debug');
}

function init() {
    getSettings();
    const context = getContext();

    if (context?.eventSource && context?.eventTypes?.WORLDINFO_ENTRIES_LOADED) {
        context.eventSource.on(context.eventTypes.WORLDINFO_ENTRIES_LOADED, onWorldInfoEntriesLoaded);
    } else {
        console.warn(`${LOG_PREFIX} WORLDINFO_ENTRIES_LOADED event not available in this SillyTavern build.`);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', renderSettingsUi, { once: true });
    } else {
        renderSettingsUi();
    }

    if (context?.eventSource && context?.eventTypes?.APP_READY) {
        context.eventSource.on(context.eventTypes.APP_READY, renderSettingsUi);
    }
}

init();
