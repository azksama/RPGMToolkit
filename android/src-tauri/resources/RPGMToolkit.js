/*:
 * @target MZ
 * @plugindesc v1.12.0 (MV/MZ) — Variables, inventaire, acteurs et traductions anglaises.
 * @author RPGM Toolkit
 *
 * @param Hotkey
 * @text Touche d'ouverture
 * @type select
 * @option F6
 * @option F7
 * @option F10
 * @default F6
 *
 * @param ShowButton
 * @text Afficher le bouton Toolkit
 * @type boolean
 * @default true
 *
 * @param PlaytestOnly
 * @text Uniquement en test
 * @type boolean
 * @default false
 *
 * @param PageSize
 * @text Entrées par page (20–80)
 * @type number
 * @min 20
 * @max 80
 * @default 60
 *
 * @command Open
 * @text Ouvrir le Toolkit
 * @command Close
 * @text Fermer le Toolkit
 *
 * @help
 * RPGM Toolkit 1.12.0 — RPG Maker MV 1.x / MZ
 * Copiez ce fichier dans js/plugins, puis activez RPGMToolkit en dernier
 * dans le gestionnaire de plugins. Chargez une partie et appuyez sur F6.
 * Toolbox ouvre le menu global. Choisissez Éditeurs ou un outil de jeu.
 * Disponible sur la carte et en combat ; le jeu est mis en pause pendant l'édition.
 *
 * Variables : noms, ID, value:42, id:10-50, favoris, repère de comparaison.
 * Interrupteurs globaux et locaux de la carte courante.
 * Objets / armes / armures : recherche, quantité, ajout, retrait.
 * Acteurs : HP, MP, TP, niveau, EXP, compétences, états, équipement.
 * Annuler/rétablir : variables, interrupteurs, inventaire et or (80 actions).
 * Les actions acteurs vident la pile d'annulation ; elles restent au journal.
 *
 * Les noms anglais sont des alias d'affichage stockés localement par jeu.
 * Les données d'origine ne sont jamais renommées. Les alias peuvent être
 * saisis ou importés hors ligne. MyMemory traduit sur clic explicite ;
 * seuls les noms choisis sont envoyés, avec trois requêtes simultanées.
 * Tout traduire couvre les noms du catalogue, déjà traduits exclus.
 * Internet et quota disponible requis. Résultats conservés localement.
 *
 * MV : commande de plugin RPGMToolkit Open / RPGMToolkit Close
 * MZ : commandes Ouvrir / Fermer le Toolkit
 * Script : RPGMToolkit.open() / close() / toggle()
 * Les changements de partie deviennent permanents via la sauvegarde du jeu.
 * Aucun autosave ajouté. Voir LIRE-MOI.md pour les limites et l'installation.
 */

(function(g) {
"use strict";
if (g.RPGMToolkit) return;
/* Keep Toolkit preferences with the game's own storage across player launches. */
function createToolkitPreferenceStore(g) {
    if (g.ToolkitHost) return null;
    var config = g.ConfigManager, saves = g.DataManager, engine = g.StorageManager;
    var entries = {}, loadedSlot = null, key, current, restore, file, fs, pendingConfig, queuedConfig;
    var field = 'rpgmToolkitPreferences';
    function hook(object, method, after) {
        if (!object || typeof object[method] !== 'function') return;
        var original = object[method];
        object[method] = function(data) {
            var result = original.apply(this, arguments);
            after(data, result);
            return result;
        };
    }
    hook(config, 'applyData', function(data) {
        if (data && data[field] && typeof data[field] === 'object') entries = data[field];
        if (restore && entries[key]) restore(entries[key], 'config');
    });
    hook(config, 'makeData', function(_, data) {
        if (current) entries[key] = current;
        if (data && Object.keys(entries).length) {
            data[field] = {};
            Object.keys(entries).forEach(function(id) {
                if (/^[a-f0-9]{1,8}$/.test(id)) data[field][id] = entries[id];
            });
        }
    });
    hook(saves, 'extractSaveContents', function(data) {
        loadedSlot = data && data[field];
        if (restore && loadedSlot && loadedSlot.key === key) restore(loadedSlot.json, 'slot');
    });
    hook(saves, 'makeSaveContents', function(_, data) {
        if (data && current) data[field] = {key:key, json:current};
    });
    // MZ's ConfigManager.save does not return its asynchronous write. Order config
    // writes so an older translation or a concurrent options save cannot win.
    if (config && engine && typeof engine.saveObject === 'function') {
        var originalSave = engine.saveObject;
        engine.saveObject = function(name, data) {
            if (name !== 'config') return originalSave.apply(this, arguments);
            var self = this, args = arguments;
            function write() { return originalSave.apply(self, args); }
            var operation = pendingConfig ? pendingConfig.then(write, write) : write();
            var tail = Promise.resolve(operation);
            pendingConfig = tail;
            function done() { if (pendingConfig === tail) pendingConfig = null; }
            tail.then(done, done);
            return operation;
        };
    }
    var canSaveConfig = config && typeof config.save === 'function' &&
        typeof config.makeData === 'function' && typeof config.applyData === 'function';
    function saveConfig() {
        queuedConfig = null;
        var result = config.save();
        return pendingConfig || result || true;
    }
    return {
        connect:function(id, receive) {
            key = id;
            restore = receive;
            var dir = engine && (engine.fileDirectoryPath || engine.localFileDirectoryPath);
            var modules = g.require || (typeof require === 'function' && require);
            if (dir && modules) {
                try {
                    var directory = dir.call(engine);
                    if (directory) {
                        fs = modules('fs');
                        file = modules('path').join(directory, 'RPGMToolkit-' + key + '.json');
                        if (fs.existsSync(file)) receive(fs.readFileSync(file, 'utf8'), 'file');
                    }
                } catch (e) { /* An alternate save backend may still be available. */ }
            }
            if (entries[key]) receive(entries[key], 'config');
            if (loadedSlot && loadedSlot.key === key) receive(loadedSlot.json, 'slot');
        },
        remember:function(json) { current = json; },
        writable:function() { return !!file || !!canSaveConfig; },
        write:function(json) {
            current = json;
            if (file) {
                try {
                    var directory = (engine.fileDirectoryPath || engine.localFileDirectoryPath).call(engine);
                    if (!fs.existsSync(directory)) fs.mkdirSync(directory);
                    fs.writeFileSync(file + '.tmp', json, 'utf8');
                    fs.renameSync(file + '.tmp', file);
                    return true;
                } catch (e) { if (!canSaveConfig) throw e; }
            }
            if (!canSaveConfig) return false;
            if (!pendingConfig) return saveConfig();
            if (!queuedConfig) queuedConfig = pendingConfig.then(saveConfig, saveConfig);
            return queuedConfig;
        }
    };
}

/* Runtime adapter. ES5 syntax for RPG Maker MV and MZ. */
function createToolkitRuntime(g, storage, store, onStorageError) {
    'use strict';
    var host = g.ToolkitHost;
    var kinds = host ? host.kinds : ['variables', 'switches', 'items', 'weapons', 'armors', 'actors', 'skills', 'states', 'selfSwitches'];
    var cache = {}, history = [], redo = [], log = [], baseline = {}, session = null;
    var prefs = { english: true, source: 'ja', favorites: {}, aliases: {}, settings: { language:'fr', fontSize:13, scrollbarWidth:24, pageSize:0, hotkey:'', showButton:true, shortcuts:[], safeTeleport:true, buttonX:0, buttonY:0, bottomClose:false, portrait:false, portraitPictures:true } };
    prefs.travel = { places:[], last:null };
    var storageWarning = false, frozen = {}, hooks = [], writing = false;
    function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
    function normal(value) {
        var text = String(value == null ? '' : value).toLowerCase();
        return text.normalize ? text.normalize('NFD').replace(/[\u0300-\u036f]/g, '') : text;
    }
    function hash(text) {
        var h = 2166136261, i;
        for (i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = (h + (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24)) >>> 0; }
        return h.toString(16);
    }
    var project = hash(host ? host.projectId : String(g.location && g.location.pathname || '') + '|' + (g.$dataSystem && g.$dataSystem.gameTitle || ''));
    var storageKey = 'rpgm-toolkit-v1:' + project;
    var system = g.$dataSystem || {}, revision = -1, latestJson = null, durableRevision = -1;
    var gameKey = hash(JSON.stringify([g.Utils && g.Utils.RPGMAKER_NAME || '', system.gameTitle || '', system.advanced && system.advanced.gameId || '']));
    function writeGame(json) {
        if (!store || !store.writable()) return;
        var stamp = revision;
        try {
            var result = store.write(json);
            storageWarning = !result;
            if (result && typeof result.then === 'function') result.then(function() {
                if (stamp === revision) storageWarning = false;
            }, function() {
                if (stamp === revision) {
                    storageWarning = true;
                    if (onStorageError) onStorageError();
                }
            });
        } catch (error) { storageWarning = true; }
    }
    function savePrefs() {
        revision = Math.max(Date.now(), revision + 1);
        prefs.revision = revision;
        var json = JSON.stringify(prefs);
        if (store) store.remember(json);
        try { storage.setItem(storageKey, json); storageWarning = false; }
        catch (e) { storageWarning = true; }
        writeGame(json);
    }
    function validAlias(a) { return a && typeof a.original === 'string' && typeof a.english === 'string' && a.original.length <= 2000 && a.english.length <= 2000; }
    function restore(json, fromGame) {
        if (typeof json !== 'string' || !json) return;
        var saved;
        try { saved = JSON.parse(json); } catch (e) { return; }
        if (!saved || typeof saved !== 'object' || !(saved.aliases || saved.settings || saved.favorites || saved.travel || typeof saved.english === 'boolean')) return;
        var stamp = saved.revision || 0;
        if (typeof stamp !== 'number' || !isFinite(stamp) || stamp < 0 || stamp > 9007199254740990) return;
        if (fromGame && fromGame !== 'slot') durableRevision = Math.max(durableRevision, stamp);
        if (stamp <= revision) return;
        revision = stamp;
        latestJson = json;
        prefs.revision = stamp;
        var settings = saved.settings || {};
        if (['fr','en'].indexOf(settings.language) >= 0) prefs.settings.language = settings.language;
        if ([12,13,15,17].indexOf(settings.fontSize) >= 0) prefs.settings.fontSize = settings.fontSize;
        if ([18,24,32].indexOf(settings.scrollbarWidth) >= 0) prefs.settings.scrollbarWidth = settings.scrollbarWidth;
        if ([20,40,60,80].indexOf(settings.pageSize) >= 0) prefs.settings.pageSize = settings.pageSize;
        if (['F6','F7','F10'].indexOf(settings.hotkey) >= 0) prefs.settings.hotkey = settings.hotkey;
        prefs.settings.shortcuts = (Array.isArray(settings.shortcuts) ? settings.shortcuts : []).filter(function(id,i,ids) {
            return typeof id === 'string' && /^(editors|equipment|translations|resources|stats|teleport|party|history|settings|wolf-profile)$/.test(id) && ids.indexOf(id) === i;
        });
        if (typeof settings.showButton === 'boolean') prefs.settings.showButton = settings.showButton;
        ['safeTeleport','bottomClose','portrait','portraitPictures'].forEach(function(k) { if (typeof settings[k] === 'boolean') prefs.settings[k] = settings[k]; });
        ['buttonX','buttonY'].forEach(function(k) { if (typeof settings[k] === 'number' && isFinite(settings[k])) prefs.settings[k] = Math.max(0, Math.min(100, settings[k])); });
        function place(p) { return p && typeof p.name === 'string' && p.name.length <= 80 && [p.mapId,p.x,p.y,p.direction].every(function(n) { return typeof n === 'number' && isFinite(n) && Math.floor(n) === n; }) && p.mapId > 0 && p.x >= 0 && p.y >= 0 && [2,4,6,8].indexOf(p.direction) >= 0; }
        if (saved.travel) { prefs.travel.places = (Array.isArray(saved.travel.places) ? saved.travel.places : []).filter(place).slice(0,100); prefs.travel.last = place(saved.travel.last) ? saved.travel.last : null; }
        if (typeof saved.english === 'boolean') prefs.english = saved.english;
        if (/^[a-z]{2}(-[A-Za-z]{2,4})?$/.test(saved.source || '')) prefs.source = saved.source;
        prefs.favorites = {}; prefs.aliases = {};
        Object.keys(saved.favorites || {}).slice(0, 50000).forEach(function(k) { if (/^[a-zA-Z]+:[0-9]+(?:\.[0-9]+\.[A-D])?$/.test(k)) prefs.favorites[k] = !!saved.favorites[k]; });
        Object.keys(saved.aliases || {}).forEach(function(k) { if (/^[a-zA-Z]+:[0-9]+(?:\.[0-9]+\.[A-D])?$/.test(k) && validAlias(saved.aliases[k])) prefs.aliases[k] = saved.aliases[k]; });
        if (store) store.remember(json);
        if (fromGame) {
            storageWarning = false;
            try { storage.setItem(storageKey, json); } catch (e) { /* The game holds this copy. */ }
        }
    }
    try { restore(storage.getItem(storageKey), false); }
    catch (e) { storageWarning = true; }
    if (store) {
        var connected = false;
        store.connect(gameKey, function(json, source) {
            var previous = revision;
            restore(json, source);
            if (connected && source === 'slot' && revision > previous) writeGame(json);
        });
        connected = true;
        if (latestJson && revision > durableRevision && store.writable()) {
            if (revision === 0) savePrefs();
            else writeGame(latestJson);
        }
    }
    function ensureSession() {
        var current = host ? host.session : g.$gameVariables;
        if (session !== current) { removeHooks(); frozen = {}; session = current; history = []; redo = []; log = []; baseline = {}; cache = {}; }
    }
    function db(kind) {
        return { items: g.$dataItems, weapons: g.$dataWeapons, armors: g.$dataArmors, actors: g.$dataActors, skills: g.$dataSkills, states: g.$dataStates }[kind];
    }
    function makeRecord(kind, id, name, data) {
        return { kind: kind, id: id, key: kind + ':' + id, original: String(name || ''), data: data || null, search: normal(name) };
    }
    function list(kind) {
        ensureSession();
        if (kind === 'favorites') {
            var all = [];
            kinds.forEach(function(k) { all = all.concat(list(k).filter(function(r) { return !!prefs.favorites[r.key]; })); });
            return all;
        }
        if (kind === 'selfSwitches') {
            var mapId = g.$gameMap.mapId();
            if (cache.selfSwitchMap !== mapId) { delete cache.selfSwitches; cache.selfSwitchMap = mapId; }
        }
        if (cache[kind]) return cache[kind];
        var result = [], source, i;
        if (host) {
            (host.entries[kind] || []).forEach(function(entry) { result.push(makeRecord(kind, entry.reference, entry.name, entry)); });
        } else if (kind === 'variables' || kind === 'switches') {
            source = g.$dataSystem[kind] || [];
            for (i = 1; i < source.length; i++) result.push(makeRecord(kind, i, source[i]));
        } else if (kind === 'selfSwitches') {
            (g.$dataMap && g.$dataMap.events || []).forEach(function(event) {
                if (!event) return;
                ['A', 'B', 'C', 'D'].forEach(function(letter) {
                    var key = [g.$gameMap.mapId(), event.id, letter];
                    result.push(makeRecord(kind, key.join('.'), event.name + ' / ' + letter, key));
                });
            });
        } else {
            source = db(kind) || [];
            for (i = 1; i < source.length; i++) if (source[i]) result.push(makeRecord(kind, i, source[i].name, source[i]));
        }
        cache[kind] = result;
        if (host) {
            var index = Object.create(null);
            result.forEach(function(r) { index[r.id] = r; });
            cache[kind + 'Index'] = index;
        }
        return result;
    }
    function record(kind, id) {
        var records = list(kind);
        return host ? cache[kind + 'Index'] && cache[kind + 'Index'][id] : records.filter(function(r) { return r.id === id; })[0];
    }
    function alias(r) { var a = prefs.aliases[r.key]; return a && a.original === r.original ? a.english : ''; }
    function title(r) { return (prefs.english && alias(r)) || r.original || '(sans nom)'; }
    function value(r) {
        if (host) return host.value(r);
        if (r.kind === 'variables') { var raw = g.$gameVariables._data && g.$gameVariables._data[r.id]; return typeof raw === 'boolean' ? raw : g.$gameVariables.value(r.id); }
        if (r.kind === 'switches') return g.$gameSwitches.value(r.id);
        if (r.kind === 'selfSwitches') return g.$gameSelfSwitches.value(r.data);
        if (/^(items|weapons|armors)$/.test(r.kind)) return g.$gameParty.numItems(r.data);
        if (r.kind === 'actors') { var a = g.$gameActors._data[r.id]; return a ? a.level : r.data.initialLevel; }
        return r.kind === 'skills' ? r.data.mpCost : r.data.priority;
    }
    function printable(v) {
        if (typeof v === 'boolean') return v ? 'ON' : 'OFF';
        if (typeof v === 'object') { try { return JSON.stringify(v).slice(0, 300); } catch (e) { return '[Objet complexe]'; } }
        return String(v);
    }
    function capture() {
        baseline = {};
        (host ? kinds : ['variables', 'switches', 'selfSwitches']).forEach(function(kind) { list(kind).forEach(function(r) { if (!host || host.known(r)) baseline[r.key] = printable(value(r)); }); });
        return Object.keys(baseline).length;
    }
    function changed(r) { return own(baseline, r.key) && baseline[r.key] !== printable(value(r)); }
    function search(kind, query, filter) {
        var tokens = normal(query).trim().split(/\s+/).filter(Boolean);
        return list(kind).filter(function(r) {
            if (filter === 'int' && (host ? r.data.string : (typeof value(r) !== 'number' || !isFinite(value(r)) || Math.floor(value(r)) !== value(r)))) return false;
            if (filter === 'bool' && typeof value(r) !== 'boolean') return false;
            if (filter === 'text' && (host ? !r.data.string : typeof value(r) !== 'string')) return false;
            if (filter === 'frozen' && !(host ? host.frozen(r) : frozen[r.key])) return false;
            if (filter === 'favorites' && !prefs.favorites[r.key]) return false;
            if (filter === 'named' && !r.original.trim()) return false;
            if (filter === 'active' && !value(r)) return false;
            if (filter === 'changed' && !changed(r)) return false;
            var text = r.search + ' ' + normal(alias(r)) + ' ' + r.id;
            return tokens.every(function(token) {
                var m = /^(?:id:|#)(\d+)(?:-(\d+))?$/.exec(token);
                if (m) return Number(r.id) >= Number(m[1]) && Number(r.id) <= Number(m[2] || m[1]);
                if (token.indexOf('value:') === 0) return normal(printable(value(r))) === token.slice(6);
                return text.indexOf(token) >= 0;
            });
        });
    }
    function integer(input, min, max) {
        if (typeof input !== 'string' && typeof input !== 'number') throw new Error('Saisissez un nombre entier.');
        if (typeof input === 'string' && !/^-?\d+$/.test(input.trim())) throw new Error('Saisissez un nombre entier.');
        var n = Number(input);
        if (!isFinite(n) || Math.floor(n) !== n || n < min || n > max) throw new Error('Valeur attendue entre ' + min + ' et ' + max + '.');
        return n;
    }
    function note(label, before, after, reversible) {
        log.unshift({ label: label, before: printable(before), after: printable(after), reversible: reversible, time: new Date().toLocaleTimeString() });
        if (log.length > 100) log.pop();
    }
    function commit(label, read, write, next) {
        ensureSession();
        var before = read();
        if (before === next) return before;
        write(next);
        var after = read();
        if (after !== before) {
            history.push({ label: label, read: read, write: write, before: before, after: after });
            if (history.length > 80) history.shift();
            redo = [];
            note(label, before, after, true);
        }
        return after;
    }
    function assertRecord(r) {
        if (!r || list(r.kind).indexOf(r) < 0) throw new Error('Entrée périmée. Actualisez la liste.');
    }
    function editable(r) { return host ? host.editable(r) : /^(variables|switches|selfSwitches|items|weapons|armors)$/.test(r.kind) && /^(number|string|boolean)$/.test(typeof value(r)); }
    function validateValue(r, next) {
        assertRecord(r);
        if (host) return host.validate(r, next);
        if (!editable(r)) throw new Error('Cette entrée est en consultation : utilisez ses commandes spécifiques.');
        if (r.kind === 'variables') {
            if (typeof next === 'number') return integer(next, -9007199254740991, 9007199254740991);
            if (typeof next === 'boolean') return next;
            if (typeof next === 'string' && next.length <= 10000) return next;
            throw new Error('Nombre entier, booléen ou texte de 10 000 caractères maximum attendu.');
        }
        if (r.kind === 'switches' || r.kind === 'selfSwitches') {
            if (typeof next !== 'boolean') throw new Error('true ou false attendu pour tous les interrupteurs sélectionnés.');
            return next;
        }
        return integer(next, 0, g.$gameParty.maxItems(r.data));
    }
    function writeValue(r, next) {
        var previous = writing; writing = true;
        try {
            if (host) host.write(r, next);
            else if (r.kind === 'variables') g.$gameVariables.setValue(r.id, next);
            else if (r.kind === 'switches') g.$gameSwitches.setValue(r.id, next);
            else if (r.kind === 'selfSwitches') g.$gameSelfSwitches.setValue(r.data, next);
            else g.$gameParty.gainItem(r.data, next - value(r), false);
            if (frozen[r.key]) frozen[r.key].value = value(r);
        } finally { writing = previous; }
    }
    function setValue(r, next) {
        next = validateValue(r, next);
        return commit(title(r), function() { return value(r); }, function(x) { writeValue(r, x); }, next);
    }
    function uniqueRecords(records) {
        ensureSession();
        if (!records.length || records.length > 500) throw new Error('Sélectionnez entre 1 et 500 entrées.');
        var seen = {};
        return records.filter(function(r) { assertRecord(r); if (seen[r.key]) return false; seen[r.key] = true; return true; });
    }
    function setMany(records, next) {
        records = uniqueRecords(records);
        var target = records.map(function(r) { return validateValue(r, next); });
        function read() { return JSON.stringify(records.map(value)); }
        function write(payload) {
            var values = JSON.parse(payload), before = records.map(value), applied = 0;
            records.forEach(function(r, i) { validateValue(r, values[i]); });
            try {
                records.forEach(function(r, i) { applied = i + 1; writeValue(r, values[i]); if (value(r) !== values[i]) throw new Error('Le moteur a refusé une valeur du groupe.'); });
            } catch (e) {
                var failed = false;
                records.slice(0, applied).forEach(function(r, i) { try { writeValue(r, before[i]); if (value(r) !== before[i]) failed = true; } catch (_) { failed = true; } });
                if (failed) { history = []; redo = []; throw new Error('Restauration incomplète : contrôlez les valeurs du groupe avant de sauvegarder.'); }
                throw e;
            }
        }
        commit(records.length + ' entrées', read, write, JSON.stringify(target));
        return records.length;
    }
    function removeHooks() {
        hooks.forEach(function(h) { if (h.object[h.name] === h.wrapper) { if (h.own) h.object[h.name] = h.original; else delete h.object[h.name]; } });
        hooks = [];
    }
    function hook(object, name, key) {
        if (!object || typeof object[name] !== 'function') return;
        var original = object[name], hadOwn = own(object, name);
        var wrapper = function() { var lock = frozen[key.apply(null, arguments)]; if (!writing && lock) return; return original.apply(this, arguments); };
        // Non-enumerable: temporary guards must not be serialized in a save file.
        Object.defineProperty(object, name, { value: wrapper, configurable: true, writable: true, enumerable: false });
        hooks.push({ object: object, name: name, original: original, wrapper: wrapper, own: hadOwn });
    }
    function installHooks() {
        if (hooks.length) return;
        hook(g.$gameVariables, 'setValue', function(id) { return 'variables:' + id; });
        hook(g.$gameSwitches, 'setValue', function(id) { return 'switches:' + id; });
        hook(g.$gameSelfSwitches, 'setValue', function(key) { return 'selfSwitches:' + key.join('.'); });
        hook(g.$gameParty, 'gainItem', function(item) {
            if (!item) return '';
            var kind = g.$dataItems[item.id] === item ? 'items' : g.$dataWeapons[item.id] === item ? 'weapons' : 'armors';
            return kind + ':' + item.id;
        });
    }
    function freezeMany(records, active) {
        records = uniqueRecords(records);
        if (active) records.forEach(function(r) { validateValue(r, value(r)); });
        var added = records.filter(function(r) { return !(host ? host.frozen(r) : frozen[r.key]); }).length;
        if (active && (host ? host.frozenCount() : Object.keys(frozen).length) + added > 500) throw new Error('Maximum : 500 valeurs figées simultanément.');
        records.forEach(function(r) { if (active) frozen[r.key] = { record:r, value:value(r) }; else delete frozen[r.key]; });
        if (host) host.freeze(records, active);
        else if (Object.keys(frozen).length) installHooks(); else removeHooks();
        return records.length;
    }
    function enforceFrozen() {
        ensureSession();
        if (host) return;
        Object.keys(frozen).forEach(function(key) {
            var lock = frozen[key];
            if (value(lock.record) !== lock.value) {
                var target = lock.value;
                try { writeValue(lock.record, target); if (value(lock.record) !== target) delete frozen[key]; }
                catch (e) { delete frozen[key]; }
            }
        });
        if (hooks.length && !Object.keys(frozen).length) removeHooks();
    }
    function gold(next) {
        next = integer(next, 0, g.$gameParty.maxGold());
        return commit('Or', function() { return g.$gameParty.gold(); }, function(n) { g.$gameParty.gainGold(n - g.$gameParty.gold()); }, next);
    }
    function undoAction(isRedo) {
        ensureSession();
        var from = isRedo ? redo : history, to = isRedo ? history : redo, action = from[from.length - 1];
        if (!action) throw new Error('Aucune modification à ' + (isRedo ? 'rétablir.' : 'annuler.'));
        var expected = isRedo ? action.before : action.after, target = isRedo ? action.after : action.before;
        if (action.read() !== expected) throw new Error('Le jeu a changé cette valeur depuis. Annulation refusée pour préserver son état actuel.');
        action.write(target);
        if (action.read() !== target) { history = []; redo = []; throw new Error('Le moteur a limité la restauration. Historique réinitialisé.'); }
        from.pop(); to.push(action); note((isRedo ? 'Rétablir · ' : 'Annuler · ') + action.label, expected, target, false);
    }
    function actor(id) {
        if (!g.$dataActors[id]) throw new Error('Acteur introuvable.');
        return g.$gameActors.actor(id);
    }
    function actorAction(id, action, input) {
        ensureSession();
        if (g.$gameParty.inBattle()) throw new Error('Les modifications des acteurs sont disponibles hors combat.');
        var a = actor(id), n, old, label;
        if (/^(hp|mp|tp|level|exp)$/.test(action)) {
            var max = { hp: a.mhp, mp: a.mmp, tp: a.maxTp(), level: a.maxLevel(), exp: 999999999 }[action];
            n = integer(input, action === 'level' ? 1 : 0, max);
            old = action === 'exp' ? a.currentExp() : a[action]; label = action;
            if (action === 'hp') a.setHp(n);
            if (action === 'mp') a.setMp(n);
            if (action === 'tp') a.setTp(n);
            if (action === 'level') a.changeLevel(n, false);
            if (action === 'exp') a.changeExp(n, false);
        } else if (action === 'recover') { old = a.hp + ' HP'; a.recoverAll(); n = a.hp + ' HP'; label = 'Soins'; }
        else if (action === 'learn' || action === 'forget') {
            n = integer(input, 1, (g.$dataSkills || []).length - 1);
            if (!g.$dataSkills[n]) throw new Error('Compétence introuvable.');
            old = a.isLearnedSkill(n); a[action === 'learn' ? 'learnSkill' : 'forgetSkill'](n); label = action + ' #' + n; n = a.isLearnedSkill(n);
        } else if (action === 'addState' || action === 'removeState') {
            n = integer(input, 1, (g.$dataStates || []).length - 1);
            if (!g.$dataStates[n]) throw new Error('État introuvable.');
            old = a.isStateAffected(n); a[action](n); label = action + ' #' + n; n = a.isStateAffected(n);
        } else { throw new Error('Commande inconnue.'); }
        history = []; redo = [];
        note(a.name() + ' · ' + label, old, n, false);
        return a;
    }
    function gearRecord(item) {
        if (!item) return null;
        if (g.$dataWeapons[item.id] === item) return record('weapons', item.id);
        if (g.$dataArmors[item.id] === item) return record('armors', item.id);
        return null;
    }
    function gearFits(a, type, r) {
        return (r.kind === 'weapons' || r.kind === 'armors') && r.data.etypeId === type && a.canEquip(r.data);
    }
    function checkGearReturns(a, before, slot, item) {
        var planned = before.slice(), preview = Object.create(a);
        planned[slot] = item;
        if (a.releaseUnequippableItems) {
            preview.equips = function() { return planned.slice(); };
            var changed;
            do {
                changed = false;
                var types = preview.equipSlots();
                planned.forEach(function(piece, i) {
                    if (piece && (piece.etypeId !== types[i] || !preview.canEquip(piece))) {
                        planned[i] = null;
                        changed = true;
                    }
                });
            } while (changed);
            if (planned[slot] !== item) throw new Error('Le moteur a refusé cet équipement.');
        }
        var returned = [];
        before.forEach(function(piece, i) {
            if (!piece || piece === planned[i]) return;
            var record = gearRecord(piece);
            if (record && frozen[record.key]) throw new Error('Libérez la quantité figée avant cet échange.');
            returned.push(piece);
            var copies = returned.filter(function(o) { return o === piece; }).length;
            var count = g.$gameParty.numItems(piece);
            if (piece === item) count = Math.max(0, count - 1);
            if (count + copies > g.$gameParty.maxItems(piece)) throw new Error('Le sac est plein pour l’équipement à retirer.');
        });
    }
    function forceUnequip(id, slot) {
        ensureSession();
        var party = g.$gameParty, a = actor(id);
        if (party.inBattle()) throw new Error('Équipement disponible hors combat.');
        slot = integer(slot, 0, a.equipSlots().length - 1);
        var before = a.equips().slice(), old = before[slot];
        if (!old) return false;
        checkGearReturns(a, before, slot, null);
        var stock = [];
        before.forEach(function(piece, i) {
            if (piece && before.indexOf(piece) === i) stock.push({piece:piece, count:party.numItems(piece)});
        });
        function setSlot(i, piece) {
            var handle = a._equips && a._equips[i];
            if (handle && typeof handle.setObject === 'function') handle.setObject(piece);
            else if (typeof a.forceChangeEquip === 'function') a.forceChangeEquip(i, piece);
            else a.changeEquip(i, piece);
        }
        function setStock(entry, count) {
            var delta = count - party.numItems(entry.piece);
            if (delta) party.gainItem(entry.piece, delta, false);
            if (party.numItems(entry.piece) !== count) throw new Error('Le moteur a refusé l’ajout au sac.');
        }
        try {
            setSlot(slot, null);
            if (a.refresh) a.refresh();
            var after = a.equips();
            if (after[slot] || after.some(function(piece, i) { return piece && piece !== before[i]; }))
                throw new Error('Le moteur a refusé cet équipement.');
            stock.forEach(function(entry) {
                var net = before.filter(function(piece) { return piece === entry.piece; }).length -
                    after.filter(function(piece) { return piece === entry.piece; }).length;
                if (net) {
                    var rec = gearRecord(entry.piece);
                    if (rec && frozen[rec.key]) throw new Error('Libérez la quantité figée avant cet échange.');
                    if (entry.count + net > party.maxItems(entry.piece)) throw new Error('Le sac est plein pour l’équipement à retirer.');
                    setStock(entry, entry.count + net);
                }
            });
        } catch (error) {
            before.forEach(function(piece, i) { if (a.equips()[i] !== piece) setSlot(i, piece); });
            if (a.refresh) a.refresh();
            stock.forEach(function(entry) { setStock(entry, entry.count); });
            throw error;
        }
        history = []; redo = []; note(a.name() + ' · équipement', old.name, '—', false);
        return true;
    }
    function equip(id, slot, entry, grantMissing) {
        ensureSession();
        if (g.$gameParty.inBattle()) throw new Error('Équipement disponible hors combat.');
        var party = g.$gameParty, a = actor(id), slots = a.equipSlots();
        slot = integer(slot, 0, slots.length - 1);
        var before = a.equips().slice(), old = before[slot] || null;
        var item = entry ? entry.data : null;
        if (!a.isEquipChangeOk(slot)) throw new Error('Cet emplacement est verrouillé par le jeu.');
        if (entry) {
            assertRecord(entry);
            if (!gearFits(a, slots[slot], entry)) throw new Error('Cet équipement ne convient pas à cet acteur ou à cet emplacement.');
        }
        if (old === item) return false;
        if (entry && frozen[entry.key]) throw new Error('Libérez la quantité figée avant cet échange.');
        checkGearReturns(a, before, slot, item);
        var oldCount = old ? party.numItems(old) : 0, itemCount = item ? party.numItems(item) : 0;
        if (item && !itemCount && !grantMissing) throw new Error('Ajoutez cet équipement à l’inventaire avant de l’équiper.');
        try {
            if (item && !itemCount) {
                party.gainItem(item, 1, false);
                if (party.numItems(item) !== 1) throw new Error('Le moteur a refusé l’ajout au sac.');
            }
            a.changeEquip(slot, item);
            if ((a.equips()[slot] || null) !== item) throw new Error('Le moteur a refusé cet équipement.');
        } catch (error) {
            var now = a.equips();
            if (now.length === before.length && before.every(function(e, i) { return e === now[i]; })) {
                [[item, itemCount], [old, oldCount]].forEach(function(pair) {
                    if (!pair[0]) return;
                    var delta = pair[1] - party.numItems(pair[0]);
                    if (delta) party.gainItem(pair[0], delta, false);
                    if (party.numItems(pair[0]) !== pair[1]) throw new Error('Vérifiez le sac : le moteur a refusé la restauration.');
                });
            }
            throw error;
        }
        history = []; redo = []; note(a.name() + ' · équipement', old && old.name || '—', item && item.name || '—', false);
        return true;
    }
    function setAliases(records, text) {
        records.forEach(assertRecord);
        if (typeof text !== 'string' || text.length > 2000) throw new Error('Traduction invalide.');
        records.forEach(function(r) {
            if (text.trim()) prefs.aliases[r.key] = { original: r.original, english: text.trim() };
            else delete prefs.aliases[r.key];
        });
        savePrefs();
    }
    function setAlias(r, text) { setAliases([r], text); }
    function clearAliases() {
        prefs.aliases = {};
        savePrefs();
        return !storageWarning;
    }
    function importAliases(payload) {
        if (!payload || payload.format !== 'rpgm-toolkit-translations-v1' || !Array.isArray(payload.entries) || payload.entries.length > 50000) throw new Error('Dictionnaire JSON non reconnu.');
        var lookup = {}, staged = [], skipped = 0;
        kinds.forEach(function(kind) { list(kind).forEach(function(r) { lookup[r.key] = r; }); });
        payload.entries.forEach(function(entry) {
            if (!entry || typeof entry.key !== 'string' || !validAlias(entry)) throw new Error('Entrée de traduction invalide. Aucune traduction importée.');
            var r = lookup[entry.key];
            if (!r || r.original !== entry.original || !entry.english.trim()) { skipped++; return; }
            staged.push({ record: r, text: entry.english });
        });
        staged.forEach(function(e) { prefs.aliases[e.record.key] = { original: e.record.original, english: e.text }; });
        savePrefs(); return { imported: staged.length, skipped: skipped };
    }
    return {
        kinds: kinds, prefs: prefs, project: project, list: list, record: record, db: db, value: value, title: title, alias: alias,
        editable: editable, setMany: setMany, freezeMany: freezeMany, enforceFrozen: enforceFrozen,
        isFrozen: function(r) { ensureSession(); return host ? host.frozen(r) : !!frozen[r.key]; }, frozenCount: function() { ensureSession(); return host ? host.frozenCount() : Object.keys(frozen).length; },
        search: search, printable: printable, integer: integer, setValue: setValue, gold: gold, actor: actor, actorAction: actorAction, equip: equip,
        gearRecord: gearRecord, gearFits: gearFits, forceUnequip: forceUnequip,
        undo: function() { undoAction(false); }, redo: function() { undoAction(true); },
        canUndo: function() { ensureSession(); return history.length > 0; }, canRedo: function() { ensureSession(); return redo.length > 0; },
        log: function() { ensureSession(); return log; }, capture: capture, changed: changed,
        refresh: function() { ensureSession(); cache = {}; }, savePrefs: savePrefs, storageWarning: function() { return storageWarning; },
        clearHistory: function() { history = []; redo = []; },
        acceptBaseline: function(records) { records.forEach(function(r) { if (!own(baseline,r.key)) baseline[r.key]=printable(value(r)); }); },
        setAlias: setAlias, setAliases: setAliases, clearAliases: clearAliases, importAliases: importAliases,
        exportAliases: function() {
            return { format: 'rpgm-toolkit-translations-v1', project: project, entries: Object.keys(prefs.aliases).map(function(k) { return { key: k, original: prefs.aliases[k].original, english: prefs.aliases[k].english }; }) };
        }
    };
}

function createToolkitTravel(g, runtime) {
    'use strict';
    var prefs = runtime ? runtime.prefs : { settings:{ safeTeleport:true }, travel:{ places:[], last:null } }, pending = null;
    function save() { if (runtime) runtime.savePrefs(); }
    function position(name) {
        var p = g.$gamePlayer, direction = p.direction ? p.direction() : 2;
        return { name:String(name || '').trim().slice(0,80), mapId:g.$gameMap.mapId(), x:p.x, y:p.y, direction:direction };
    }
    function remember(name) {
        if (!String(name || '').trim()) throw new Error('Nom requis.');
        if (prefs.travel.places.length >= 100) throw new Error('100 emplacements maximum.');
        var p = position(name);
        if (!isFinite(p.x) || !isFinite(p.y) || p.mapId <= 0) throw new Error('Position indisponible.');
        prefs.travel.places.push(p); save(); return p;
    }
    function activePage(event, mapId) {
        var pages = event.pages || [];
        for (var i = pages.length - 1; i >= 0; i--) {
            var page = pages[i], c = page.conditions || {};
            if (c.switch1Valid && !g.$gameSwitches.value(c.switch1Id)) continue;
            if (c.switch2Valid && !g.$gameSwitches.value(c.switch2Id)) continue;
            if (c.variableValid && g.$gameVariables.value(c.variableId) < c.variableValue) continue;
            if (c.selfSwitchValid && !g.$gameSelfSwitches.value([mapId,event.id,c.selfSwitchCh])) continue;
            if (c.itemValid && !g.$gameParty.hasItem(g.$dataItems[c.itemId])) continue;
            if (c.actorValid && g.$gameParty.members().indexOf(g.$gameActors.actor(c.actorId)) < 0) continue;
            return page;
        }
        return null;
    }
    function nearest(map, x, y) {
        var data = map.data, live = map.id === g.$gameMap.mapId(), flags = g.$dataTilesets && data && g.$dataTilesets[data.tilesetId], blocked = {};
        flags = flags && flags.flags;
        if (!live && (!data || !Array.isArray(data.data) || !flags)) throw new Error('Passages de la carte indisponibles.');
        if (live && typeof g.$gameMap.isPassable !== 'function') throw new Error('Passages de la carte indisponibles.');
        if (live && g.$gameMap.events) {
            g.$gameMap.events().forEach(function(e) { if (!e._erased && (!e.page || e.page())) blocked[e.x+','+e.y] = true; });
            ['boat','ship','airship'].forEach(function(k) { var v = g.$gameMap[k] && g.$gameMap[k](); if (v && v._mapId === map.id) blocked[v.x+','+v.y] = true; });
        } else (data.events || []).forEach(function(e) { if (e && activePage(e,map.id)) blocked[e.x+','+e.y] = true; });
        function valid(a,b) { return a>=0 && b>=0 && a<map.width && b<map.height; }
        function tileFlag(a,b,z) { return flags[data.data[(z*map.height+b)*map.width+a]]; }
        function free(a,b) {
            if (!valid(a,b) || blocked[a+','+b]) return false;
            if (live) return !g.$gameMap.isDamageFloor || !g.$gameMap.isDamageFloor(a,b);
            for (var z=0;z<4;z++) { var f=tileFlag(a,b,z); if (typeof f !== 'number' || (f & 256)) return false; }
            return true;
        }
        function pass(a,b,d) {
            if (live) return g.$gameMap.isPassable(a,b,d);
            var bit = 1 << (d/2-1);
            for (var z=3;z>=0;z--) { var f=tileFlag(a,b,z); if (f & 16) continue; return (f & bit) === 0; }
            return false;
        }
        function safe(a,b) {
            if (!free(a,b)) return false;
            var directions = [[0,1,2],[-1,0,4],[1,0,6],[0,-1,8]];
            return directions.some(function(step) {
                var nx=a+step[0], ny=b+step[1], d=step[2];
                if (data && (data.scrollType===2 || data.scrollType===3)) nx=(nx+map.width)%map.width;
                if (data && (data.scrollType===1 || data.scrollType===3)) ny=(ny+map.height)%map.height;
                return (nx!==a || ny!==b) && free(nx,ny) && pass(a,b,d) && pass(nx,ny,10-d);
            });
        }
        var count=0;
        for (var radius=0;radius<=map.width+map.height;radius++) {
            for (var b=Math.max(0,y-radius);b<=Math.min(map.height-1,y+radius);b++) {
                var dy=radius-Math.max(x,map.width-1-x);
                if (dy>0 && b>y-dy && b<y+dy) { b=y+dy-1; continue; }
                var dx=radius-Math.abs(b-y), candidates=dx ? [x-dx,x+dx] : [x];
                for (var i=0;i<candidates.length;i++) {
                    var a=candidates[i]; if (!valid(a,b)) continue;
                    if (++count>250000) throw new Error('Recherche sûre trop étendue. Choisissez une autre position.');
                    if (safe(a,b)) return { x:a, y:b };
                }
            }
        }
        throw new Error('Aucune position sûre sur cette carte.');
    }
    function teleport(map,x,y,direction) {
        if (pending) throw new Error('Téléportation en cours.');
        if (g.$gamePlayer.isInVehicle && g.$gamePlayer.isInVehicle()) throw new Error('Descendez du véhicule avant de vous téléporter.');
        var target = prefs.settings.safeTeleport ? nearest(map,x,y) : { x:x, y:y }, from=position('Dernier emplacement');
        g.$gamePlayer.reserveTransfer(map.id,target.x,target.y,direction,0);
        pending = { from:from, mapId:map.id, x:target.x, y:target.y, session:g.$gameVariables };
        return target;
    }
    function tick() {
        if (!pending) return;
        if (pending.session !== g.$gameVariables) { pending=null; return; }
        if (g.$gamePlayer.isTransferring()) return;
        var p=pending; pending=null;
        if (g.$gameMap.mapId()===p.mapId && g.$gamePlayer.x===p.x && g.$gamePlayer.y===p.y) { prefs.travel.last=p.from; save(); }
    }
    return { nearest:nearest, teleport:teleport, tick:tick, remember:remember, position:position,
        places:function() { return prefs.travel.places; }, last:function() { return prefs.travel.last; },
        forget:function(index) { if (index>=0 && index<prefs.travel.places.length) { prefs.travel.places.splice(index,1); save(); } },
        reset:function() { pending=null; } };
}

/* Session-scoped game tools. Wrappers are removed when disabled or on save load. */
function createToolkitTools(g, runtime) {
    'use strict';
    var travel = createToolkitTravel(g, runtime);
    var session = g.$gameVariables, god = false, noclip = false, hooks = [], epoch = 0;
    function integer(n, min, max) {
        if (!/^-?\d+$/.test(String(n).trim()) || !isFinite(Number(n)) || Number(n) < min || Number(n) > max) throw new Error('Entier attendu entre ' + min + ' et ' + max + '.');
        return Number(n);
    }
    function members() { return g.$gameParty.allMembers ? g.$gameParty.allMembers() : g.$gameParty.members(); }
    function partyActor(a) { return typeof a.actorId === 'function' && (g.$gameParty._actors ? g.$gameParty._actors.indexOf(a.actorId()) >= 0 : members().indexOf(a) >= 0); }
    function wrap(object, name, group, factory) {
        if (!object || typeof object[name] !== 'function') return;
        var descriptor = Object.getOwnPropertyDescriptor(object, name), original = object[name], wrapped = factory(original);
        Object.defineProperty(object, name, { configurable: true, writable: true, enumerable: false, value: wrapped });
        hooks.push({ object: object, name: name, descriptor: descriptor, original: original, wrapped: wrapped, group: group });
    }
    function remove(group) {
        hooks = hooks.filter(function(h) {
            if (group && h.group !== group) return true;
            if (h.object[h.name] === h.wrapped) {
                if (h.descriptor) Object.defineProperty(h.object, h.name, h.descriptor); else delete h.object[h.name];
            }
            return false;
        });
    }
    function sync() {
        if (session !== g.$gameVariables) { god = false; noclip = false; remove(); session = g.$gameVariables; epoch++; travel.reset(); }
    }
    function ensureMap() {
        sync();
        if (g.$gameParty.inBattle() || g.$gamePlayer.isTransferring() || g.$gameMap.isEventRunning() || g.$gameMessage.isBusy()) throw new Error('Attendez la fin du combat, du dialogue ou de l’événement.');
    }
    function setGod(active) {
        sync(); if (god === active) return;
        if (!active) { god = false; remove('god'); return; }
        if (!g.Game_BattlerBase || !g.Game_Battler) throw new Error('API des combattants indisponible dans ce jeu.');
        god = true;
        try {
            wrap(g.Game_BattlerBase.prototype, 'setHp', 'god', function(original) { return function(value) { return original.call(this, god && partyActor(this) ? this.mhp : value); }; });
            wrap(g.Game_Battler.prototype, 'addState', 'god', function(original) { return function(id) { if (god && partyActor(this) && id === this.deathStateId()) return; return original.apply(this, arguments); }; });
            wrap(g.Game_BattlerBase.prototype, 'refresh', 'god', function(original) { return function() {
                if (god && partyActor(this)) { this._hp = this.mhp; this.eraseState(this.deathStateId()); }
                var result = original.apply(this, arguments);
                if (god && partyActor(this)) { this._hp = this.mhp; this.eraseState(this.deathStateId()); }
                return result;
            }; });
            members().forEach(function(a) { a.setHp(a.mhp); a.removeState(a.deathStateId()); });
        } catch (e) { god = false; remove('god'); throw e; }
    }
    function setNoclip(active) {
        sync(); if (noclip === active) return;
        if (!active) { noclip = false; remove('noclip'); return; }
        if (typeof g.$gamePlayer.isThrough !== 'function') throw new Error('API de déplacement indisponible.');
        noclip = true;
        try { wrap(g.$gamePlayer, 'isThrough', 'noclip', function(original) { return function() { return noclip || original.apply(this, arguments); }; }); }
        catch (e) { noclip = false; remove('noclip'); throw e; }
    }
    function tick() {
        sync(); travel.tick();
        if (god) members().forEach(function(a) { if (a.hp < a.mhp || a.isStateAffected(a.deathStateId())) { a.setHp(a.mhp); a.removeState(a.deathStateId()); } });
    }
    function enemies() { return g.$gameParty.inBattle() && g.$gameTroop ? g.$gameTroop.members() : []; }
    function resourceTargets(id) {
        sync();
        if (String(id).indexOf('enemy:') !== 0 && id !== 'enemies') return targets(id);
        var list = enemies();
        if (!list.length) throw new Error('Aucun ennemi en combat.');
        if (id === 'enemies') return list;
        var index = integer(String(id).slice(6), 0, list.length - 1);
        return [list[index]];
    }
    function ensureResources() {
        sync();
        if (g.$gamePlayer.isTransferring() || g.$gameMessage.isBusy() || (!g.$gameParty.inBattle() && g.$gameMap.isEventRunning())) throw new Error('Action indisponible.');
    }
    function adjustResource(id, param, action) {
        ensureResources();
        if (['hp','mp','tp'].indexOf(param) < 0 || ['zero','add','subtract'].indexOf(action) < 0) throw new Error('Action invalide.');
        resourceTargets(id).forEach(function(a) {
            var max = param === 'hp' ? a.mhp : param === 'mp' ? a.mmp : a.maxTp();
            var next = action === 'zero' ? 0 : a[param] + (action === 'add' ? 1000 : -1000);
            a[param === 'hp' ? 'setHp' : param === 'mp' ? 'setMp' : 'setTp'](Math.max(0,Math.min(max,next)));
        });
    }
    function targets(id) {
        var list = members();
        if (String(id) === 'all') return list;
        id = integer(id, 1, 999999);
        list = list.filter(function(a) { return a.actorId() === id; });
        if (!list.length) throw new Error('Acteur absent de l’équipe.');
        return list;
    }
    function resources(id, hp, mp, tp, full) {
        ensureResources();
        var list = resourceTargets(id);
        list.forEach(function(a) { if (!full) { integer(hp, 0, a.mhp); integer(mp, 0, a.mmp); integer(tp, 0, a.maxTp()); } });
        list.forEach(function(a) { a.setHp(full ? a.mhp : Number(hp)); a.setMp(full ? a.mmp : Number(mp)); a.setTp(full ? a.maxTp() : Number(tp)); });
        return list.length;
    }
    function stat(id, param, next) {
        ensureResources(); var a = targets(id)[0];
        if (param === 'level') a.changeLevel(integer(next, 1, a.maxLevel()), false);
        else if (param === 'exp') a.changeExp(integer(next, 0, 999999999), false);
        else { param = integer(param, 0, 7); next = integer(next, -999999, 999999); a.addParam(param, next - (a._paramPlus[param] || 0)); }
        return a;
    }
    function adjustStat(id, param, action) {
        if (['zero','add','subtract'].indexOf(action) < 0) throw new Error('Action invalide.');
        var a = targets(id)[0], current, min, max;
        if (param === 'level') { current = a.level; min = 1; max = a.maxLevel(); }
        else if (param === 'exp') { current = a.currentExp(); min = 0; max = 999999999; }
        else { param = integer(param,0,7); current = a._paramPlus[param] || 0; min = -999999; max = 999999; }
        var next = action === 'zero' ? 0 : current + (action === 'add' ? 1000 : -1000);
        return stat(id,param,Math.max(min,Math.min(max,next)));
    }
    function maps(query) {
        query = String(query || '').toLowerCase();
        return (g.$dataMapInfos || []).filter(function(m) { return m && (String(m.id) + ' ' + m.name).toLowerCase().indexOf(query) >= 0; }).slice(0, 200);
    }
    function loadMap(id) {
        sync(); id = integer(id, 1, 999999);
        if (!g.$dataMapInfos || !g.$dataMapInfos[id]) return Promise.reject(new Error('Carte inconnue.'));
        var token = epoch;
        function metadata(data) {
            sync(); if (token !== epoch) throw new Error('La partie a changé.');
            return { id:id, width:integer(data.width,1,10000), height:integer(data.height,1,10000), epoch:token, data:data };
        }
        if (id === g.$gameMap.mapId() && g.$dataMap && g.$dataMap.width) return Promise.resolve(metadata(g.$dataMap));
        return new Promise(function(resolve,reject) {
            var xhr = new g.XMLHttpRequest();
            xhr.open('GET', 'data/Map' + ('000' + id).slice(-Math.max(3,String(id).length)) + '.json'); xhr.timeout = 15000;
            xhr.onload = function() { try { if (xhr.status !== 200 && !(xhr.status === 0 && xhr.responseText)) throw new Error('Impossible de lire la carte.'); resolve(metadata(JSON.parse(xhr.responseText))); } catch(e) { reject(e); } };
            xhr.onerror = function() { reject(new Error('La carte est inaccessible.')); };
            xhr.ontimeout = function() { reject(new Error('Le chargement de la carte a expiré.')); };
            xhr.send();
        });
    }
    function teleport(map, x, y, direction) {
        ensureMap();
        if (!map || map.epoch !== epoch || !g.$dataMapInfos[map.id]) throw new Error('Chargez d’abord la carte de destination.');
        x = integer(x,0,map.width-1); y = integer(y,0,map.height-1); direction = integer(direction,0,8);
        if ([0,2,4,6,8].indexOf(direction) < 0) throw new Error('Direction invalide.');
        return travel.teleport(map,x,y,direction);
    }
    return { travel:travel, sync:sync, tick:tick, setGod:setGod, setNoclip:setNoclip, members:members, enemies:enemies, resourceTargets:resourceTargets, resources:resources, adjustResource:adjustResource, stat:stat, adjustStat:adjustStat, maps:maps, loadMap:loadMap, teleport:teleport,
        state:function() { sync(); return { god:god, noclip:noclip }; } };
}

/* Explicit translation of names only. Three bounded workers, no artificial delay. */
function createToolkitTranslator(runtime, g) {
    'use strict';
    var active = null;
    function stopped() { return new Error('Traduction arrêtée.'); }
    function finish(run, error) {
        if (run.finished) return;
        run.finished = true;
        if (active === run) active = null;
        run.requests.slice().forEach(function(xhr) { xhr.abort(); });
        run.requests = [];
        if (error) run.reject(error); else run.resolve(run.completed);
    }
    function cancel() { if (active) finish(active, stopped()); }
    function check(run) {
        if (run.finished || active !== run || run.session !== g.$gameVariables) throw stopped();
    }
    function request(run, name, source) {
        return new Promise(function(resolve, reject) {
            var xhr = new g.XMLHttpRequest(); run.requests.push(xhr);
            function release() { var i = run.requests.indexOf(xhr); if (i >= 0) run.requests.splice(i, 1); }
            xhr.open('GET', 'https://api.mymemory.translated.net/get?q=' + encodeURIComponent(name) + '&langpair=' + encodeURIComponent(source + '|en'), true);
            xhr.timeout = 15000;
            xhr.onload = function() {
                release();
                try {
                    if (xhr.status !== 200) throw new Error('Service indisponible (HTTP ' + xhr.status + ').');
                    var response = JSON.parse(xhr.responseText);
                    if (Number(response.responseStatus) !== 200 || response.quotaFinished) throw new Error('Traduction refusée ou quota MyMemory épuisé. Réessayez plus tard.');
                    var translated = response.responseData && response.responseData.translatedText;
                    if (typeof translated !== 'string' || !translated.trim() || translated.length > 2000) throw new Error('Réponse de traduction invalide.');
                    resolve(translated);
                } catch (e) { reject(e); }
            };
            xhr.onerror = function() { release(); reject(new Error('Connexion impossible. Vérifiez le réseau ou les restrictions CORS du jeu.')); };
            xhr.ontimeout = function() { release(); reject(new Error('Le service met trop de temps à répondre.')); };
            xhr.onabort = function() { release(); reject(stopped()); };
            xhr.send();
        });
    }
    function translate(records, source, progress) {
        if (active) return Promise.reject(new Error('Une traduction est déjà en cours.'));
        if (!/^[a-z]{2}(-[A-Za-z]{2,4})?$/.test(source)) return Promise.reject(new Error('Choisissez la langue d’origine.'));
        var run = { session: g.$gameVariables, requests: [], finished: false, completed: 0 };
        active = run;
        return new Promise(function(resolve, reject) {
            run.resolve = resolve; run.reject = reject;
            Promise.resolve().then(function() {
                check(run);
                var groups = [], byName = Object.create(null), seen = Object.create(null), total = 0, index = 0, workers = 0;
                records.forEach(function(r) {
                    if (seen[r.key] || !r.original.trim() || runtime.alias(r)) return;
                    seen[r.key] = true;
                    if (source !== 'en' && new Blob([r.original]).size > 500) throw new Error('Un nom dépasse la limite de 500 octets du service. Utilisez un alias manuel.');
                    if (!byName[r.original]) { byName[r.original] = []; groups.push(byName[r.original]); }
                    byName[r.original].push(r); total++;
                });
                function worker() {
                    try {
                        check(run);
                        if (index >= groups.length) { if (--workers === 0) finish(run); return; }
                        var group = groups[index++], original = group[0].original;
                        var result = source === 'en' ? Promise.resolve(original) : request(run, original, source);
                        result.then(function(english) {
                            check(run);
                            var missing = group.map(function(r) {
                                if (!runtime.list) return r;
                                return runtime.list(r.kind).filter(function(current) { return current.key === r.key && current.original === r.original; })[0];
                            }).filter(function(r) { return r && !runtime.alias(r); });
                            if (missing.length) runtime.setAliases(missing, english);
                            run.completed += group.length;
                            if (progress) progress(run.completed, total);
                            worker();
                        }).catch(function(e) { finish(run, e); });
                    } catch (e) { finish(run, e); }
                }
                if (!groups.length) { finish(run); return; }
                workers = Math.min(3, groups.length);
                var count = workers;
                for (var i = 0; i < count; i++) worker();
            }).catch(function(e) { finish(run, e); });
        });
    }
    return { translate: translate, cancel: cancel, busy: function() { return !!active; } };
}

var TOOLKIT_CSS = "/* Compact full-screen editor. No width-dependent sidebar or oversized touch theme. */\n.rt,.rt-launch { box-sizing:border-box; font:13px/1.4 system-ui,'Segoe UI',Arial,sans-serif; color:#eef0f4; text-align:left; letter-spacing:normal; }\n.rt *,.rt *::before,.rt *::after { box-sizing:border-box; }\n.rt { position:fixed; z-index:2147483001; inset:0; display:flex; padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px); background:#181a1f; user-select:text; }\n.rt[hidden],.rt [hidden],.rt-launch[hidden] { display:none !important; }\n.rt header,.rt main,.rt footer,.rt section,.rt aside,.rt nav { position:static; top:auto; right:auto; bottom:auto; left:auto; float:none; margin:0; }\n.rt button,.rt input,.rt select,.rt textarea { font:inherit; color:inherit; margin:0; touch-action:manipulation; }\n.rt button { cursor:pointer; border:1px solid #4f5663; border-radius:4px; background:#292d35; padding:4px 8px; min-height:30px; line-height:1.2; white-space:nowrap; }\n.rt button:hover { background:#363d49; }\n.rt button:disabled { opacity:.38; cursor:default; }\n.rt button:focus-visible,.rt input:focus-visible,.rt select:focus-visible,.rt textarea:focus-visible,.rt-launch:focus-visible { outline:2px solid #a9cafa; outline-offset:-2px; }\n.rt button[aria-pressed=true] { color:#b7d3fb; border-color:#799dcd; background:#2a3b53; }\n.rt .rt-primary { background:#91b8ee; color:#10223a; border-color:#91b8ee; font-weight:600; }\n.rt .rt-primary:hover { background:#b2cff7; color:#10223a; }\n.rt input:not([type=checkbox]),.rt select,.rt textarea { width:100%; min-width:0; border:1px solid #535c6c; border-radius:4px; background:#15171c; padding:4px 7px; min-height:30px; }\n.rt input::placeholder { color:#a9b2c1; opacity:1; }\n.rt input[type=checkbox] { width:16px; height:16px; accent-color:#91b8ee; flex-shrink:0; cursor:pointer; }\n.rt .rt-panel { display:flex; flex-direction:column; width:100%; height:100%; min-height:0; min-width:0; overflow:hidden; background:#1e2127; }\n.rt .rt-header { flex-shrink:0; padding:5px 8px; border-bottom:1px solid #505764; background:#191c22; }\n.rt .rt-search-line { display:flex; gap:6px; align-items:center; }\n.rt .rt-search { flex:1; min-width:0; }\n.rt .rt-close { min-width:32px; width:32px; padding:0; flex-shrink:0; }\n.rt .rt-filter-line { display:flex; gap:6px; margin-top:5px; }\n.rt .rt-filter-line label { flex:1; min-width:0; }\n.rt .rt-filter-line select { padding-right:2px; }\n.rt .rt-main { display:flex; flex-direction:column; min-height:0; min-width:0; flex:1; overflow:hidden; }\n.rt .rt-bulkbar { display:flex; justify-content:space-between; gap:6px; align-items:center; min-height:30px; padding:0 6px; border-bottom:1px solid #444c59; background:#252932; font-size:11px; flex-shrink:0; }\n.rt .rt-page-check { display:flex; align-items:center; gap:6px; min-height:30px; cursor:pointer; }\n.rt #rt-bulk-actions { display:flex; gap:3px; }\n.rt #rt-bulk-actions button { min-height:26px; padding:3px 6px; font-size:11px; }\n.rt .rt-list { flex:1; min-height:0; overflow-y:auto; overflow-x:hidden; overscroll-behavior:contain; -webkit-overflow-scrolling:touch; touch-action:pan-y; list-style:none; margin:0; padding:0; scrollbar-width:thin; }\n.rt .rt-row { display:flex; align-items:center; gap:4px; height:36px; min-height:36px; padding:2px 6px; border-bottom:1px solid #383f4b; }\n.rt .rt-row:nth-child(even) { background:#23272f; }\n.rt .rt-row.rt-frozen { box-shadow:inset 2px 0 #91b8ee; }\n.rt .rt-row-check { display:flex; align-items:center; justify-content:center; width:24px; height:32px; flex-shrink:0; cursor:pointer; }\n.rt .rt-select { display:flex; align-items:center; gap:6px; flex:1; min-width:0; text-align:left; border:0; background:transparent; padding:0 3px; height:30px; }\n.rt .rt-select:hover { background:transparent; }\n.rt .rt-row-id { color:#a8b3c4; font-size:10px; flex-shrink:0; max-width:64px; overflow:hidden; text-overflow:ellipsis; }\n.rt .rt-row-title { overflow:hidden; white-space:nowrap; text-overflow:ellipsis; }\n.rt .rt-row-value { font:12px/1.4 Consolas,monospace; flex-shrink:0; width:72px; padding:2px 4px; border:1px solid #4b5565; border-radius:3px; background:#161b23; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; text-align:right; }\n.rt .rt-row-actions { display:flex; align-items:center; gap:3px; flex-shrink:0; }\n.rt .rt-quick { min-width:28px; min-height:28px; height:28px; padding:2px 4px; font-size:12px; }\n.rt .rt-pagination { display:flex; align-items:center; justify-content:space-between; gap:8px; height:30px; padding:2px 8px; border-top:1px solid #4c5462; background:#191d24; font-size:11px; flex-shrink:0; }\n.rt .rt-pagination > div { display:flex; align-items:center; gap:4px; }\n.rt .rt-pagination button { min-height:24px; height:24px; min-width:28px; padding:0 5px; font-size:17px; }\n.rt .rt-pagination input { width:42px; min-height:24px; height:24px; padding:1px 2px; text-align:center; font-size:11px; -moz-appearance:textfield; }\n.rt .rt-pagination input::-webkit-inner-spin-button { -webkit-appearance:none; }\n.rt .rt-footer { display:flex; align-items:center; gap:8px; padding:4px 8px; min-height:38px; background:#16191f; border-top:1px solid #505867; flex-shrink:0; }\n.rt .rt-footer button { font-size:12px; }\n.rt .rt-status { flex:1; min-width:0; font-size:11px; color:#bdcce1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }\n.rt .rt-error { color:#ffbda9; }\n.rt .rt-modal { position:absolute; inset:0; z-index:2; display:flex; align-items:center; justify-content:center; padding:12px; background:#080b10c9; }\n.rt .rt-modal-dialog { width:480px; max-width:100%; max-height:100%; min-height:0; display:flex; flex-direction:column; border:1px solid #73839d; border-radius:8px; background:#242932; box-shadow:0 16px 48px #0009; overflow:hidden; }\n.rt .rt-modal-dialog > header { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:8px 12px; border-bottom:1px solid #505c70; background:#1b2029; }\n.rt .rt-modal-dialog > header h2 { margin:0; font-size:15px; font-weight:600; }\n.rt .rt-modal-content { overflow-y:auto; min-height:0; padding:12px; overscroll-behavior:contain; -webkit-overflow-scrolling:touch; overflow-wrap:anywhere; }\n.rt .rt-modal-status { padding:0 12px 8px; font-size:12px; color:#bad4f9; }\n.rt .rt-modal-status:empty { display:none; }\n.rt .rt-modal-content p { margin:0 0 10px; }\n.rt h2 { font-size:18px; margin:0 0 12px; }\n.rt h3 { font-size:17px; margin:0 0 8px; }\n.rt h4 { margin:12px 0 6px; }\n.rt .rt-id { display:block; color:#b1c9eb; font:11px Consolas,monospace; margin-bottom:8px; }\n.rt .rt-field { display:block; margin:0 0 12px; }\n.rt .rt-field > span { display:block; color:#becada; margin-bottom:4px; font-size:12px; }\n.rt .rt-modal-content input:not([type=checkbox]),.rt .rt-modal-content select,.rt .rt-modal-content textarea { font-size:16px; min-height:34px; }\n.rt textarea { min-height:64px; resize:vertical; }\n.rt .rt-full { width:100%; }\n.rt .rt-actions { display:flex; flex-wrap:wrap; gap:6px; }\n.rt .rt-divider { height:1px; background:#4b5566; margin:14px 0; }\n.rt .rt-muted { color:#b7c2d2; }\n.rt .rt-small { font-size:12px; }\n.rt .rt-note { background:#222f42; color:#c4d8f5; border:1px solid #576c8b; border-radius:4px; padding:8px; margin:10px 0; font-size:12px; }\n.rt .rt-empty { padding:24px 12px; text-align:center; color:#b9c4d4; }\n.rt pre { white-space:pre-wrap; overflow-wrap:anywhere; }\n.rt .rt-checkbox { display:flex; align-items:center; gap:8px; padding:6px 0; }\n.rt .rt-stats { display:flex; flex-wrap:wrap; gap:12px; margin:12px 0; }\n.rt .rt-stat strong { display:block; font-size:20px; }\n.rt .rt-log-entry { border-bottom:1px solid #505867; padding:10px 0; }\n.rt .rt-log-entry strong { display:block; }\n.rt code { word-break:break-word; }\n.rt .rt-sr { position:absolute; width:1px; height:1px; padding:0; margin:-1px; overflow:hidden; clip:rect(0,0,0,0); white-space:nowrap; border:0; }\n.rt-launch { position:fixed; top:12px; right:12px; z-index:2147483000; background:#26374e; border:1px solid #8daedb; border-radius:5px; padding:6px 10px; cursor:pointer; }\n@media(max-width:500px) {\n .rt .rt-row { gap:2px; padding:2px 3px; }\n .rt .rt-row-check { width:20px; }\n .rt .rt-row-id { display:none; }\n .rt .rt-row-value { width:48px; }\n .rt .rt-row-actions { gap:2px; }\n .rt .rt-quick { min-width:24px; padding:2px 3px; font-size:11px; }\n .rt .rt-select { font-size:12px; }\n .rt .rt-footer { gap:4px; }\n .rt .rt-status { font-size:10px; }\n .rt .rt-modal { padding:8px; }\n}\n@media(prefers-reduced-motion:reduce) { .rt * { scroll-behavior:auto !important; transition:none !important; } }\n/* Toolbox navigation and reliable constrained scroll areas, including old WebViews. */\n.rt .rt-home { display:none; flex-direction:column; min-height:0; height:100%; }\n.rt.rt-home-open .rt-home { display:flex; }\n.rt.rt-home-open .rt-panel > .rt-header,.rt.rt-home-open .rt-main,.rt.rt-home-open .rt-footer { display:none; }\n.rt .rt-home-header { display:flex; align-items:center; gap:10px; padding:6px 8px; border-bottom:1px solid #505764; flex-shrink:0; }\n.rt .rt-home-header h1 { font-size:16px; margin:0; }\n.rt .rt-home-header > span { margin-left:auto; font-size:11px; }\n.rt .rt-home-content { display:block; flex:1 1 auto; min-height:0; overflow-y:auto; padding:8px; }\n.rt .rt-home-content button { display:block; position:relative; width:100%; padding:9px 34px 9px 10px; text-align:left; margin-bottom:6px; white-space:normal; }\n.rt .rt-home-content strong { display:block; font-size:14px; font-weight:600; }\n.rt .rt-home-content span { display:block; font-size:12px; color:#bdc8d9; margin-top:2px; }\n.rt .rt-home-content b { position:absolute; right:12px; top:14px; font-size:18px; }\n.rt .rt-icon { width:20px; height:20px; flex:none; image-rendering:pixelated; }\n.rt .rt-modal-dialog > header,.rt .rt-modal-status { flex-shrink:0; }\n.rt .rt-modal-dialog > header { justify-content:flex-start; gap:6px; }\n.rt .rt-modal-content { flex:1 1 auto; }\n.rt .rt-list,.rt .rt-modal-content,.rt .rt-home-content { touch-action:none; overscroll-behavior:contain; }\n.rt .rt-list { user-select:none; }\n.rt .rt-coordinate-fields { display:flex; gap:8px; }\n.rt .rt-coordinate-fields > label { flex:1; min-width:0; }\n.rt-launch { right:auto; left:12px; left:max(12px,env(safe-area-inset-left,0px)); top:max(12px,env(safe-area-inset-top,0px)); }\n.rt { --rt-scrollbar-width:24px; --rt-font-size:13px; font-size:var(--rt-font-size); }\n.rt .rt-select { font-size:var(--rt-font-size); }\n.rt .rt-list,.rt .rt-home-content,.rt .rt-modal-content { padding-right:calc(var(--rt-scrollbar-width) + 8px); scrollbar-width:none; }\n.rt .rt-list::-webkit-scrollbar,.rt .rt-home-content::-webkit-scrollbar,.rt .rt-modal-content::-webkit-scrollbar { display:none; }\n.rt textarea::-webkit-scrollbar { width:18px; height:18px; }\n.rt textarea::-webkit-scrollbar-track { background:#181d25; }\n.rt textarea::-webkit-scrollbar-thumb { background:#9eb3ce; border:3px solid #181d25; border-radius:8px; }\n.rt .rt-scrollbar { position:fixed; z-index:4; background:#11161e; border-left:1px solid #64748b; touch-action:none; user-select:none; cursor:pointer; }\n.rt .rt-scroll-thumb { width:100%; min-height:24px; border:4px solid #11161e; border-radius:9px; background:#9eb3ce; cursor:grab; }\n.rt .rt-scrollbar[aria-disabled=true] .rt-scroll-thumb { background:#394353; }\n.rt .rt-scrollbar:focus-visible { outline:2px solid #bdd8ff; outline-offset:-2px; }\n.rt .rt-toggle { display:flex; align-items:center; gap:12px; min-height:40px; cursor:pointer; position:relative; }\n.rt .rt-toggle > span:first-child { flex:1; }\n.rt .rt-toggle input { position:absolute; right:0; width:48px; height:30px; opacity:0; margin:0; z-index:1; cursor:pointer; }\n.rt .rt-toggle-track { display:block; width:48px; height:28px; flex:none; border-radius:20px; background:#495363; border:1px solid #7a879c; padding:3px; }\n.rt .rt-toggle-track::after { content:''; display:block; width:20px; height:20px; border-radius:50%; background:#f0f3f9; }\n.rt .rt-toggle input:checked + .rt-toggle-track { background:#4272ac; border-color:#a0c5f4; }\n.rt .rt-toggle input:checked + .rt-toggle-track::after { transform:translateX(19px); }\n.rt .rt-toggle input:focus-visible + .rt-toggle-track { outline:2px solid #bdd8ff; outline-offset:3px; }\n.rt .rt-stat-quick { margin:-5px 0 14px; }\n.rt .rt-stat-quick button { flex:1; }\n.rt .rt-import { margin-top:12px; }\n\n.rt .rt-home-content button[role=\"switch\"] { padding-right:72px; }\n.rt .rt-home-content .rt-toggle-track { top:50%; margin-top:-14px; }\n.rt .rt-home-content [aria-checked=\"true\"] .rt-toggle-track { background:#4272ac; border-color:#a0c5f4; }\n.rt .rt-home-content [aria-checked=\"true\"] .rt-toggle-track::after { transform:translateX(19px); }\n\n.rt .rt-bottom-close { position:absolute; bottom:4px; left:4px; z-index:6; width:32px; height:30px; min-height:30px; text-align:center; padding:0; background:#26374e; }\n.rt .rt-place-row { display:flex; gap:6px; margin:6px 0; }\n.rt .rt-place-row > button:first-child { flex:1; min-width:0; }\n.rt .rt-place-row small { display:block; color:#bdc8d8; }\n.rt #rt-places { margin:12px 0; }\n\n.rt .rt-gear-fields { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); gap:8px; }\n.rt .rt-gear-fields select { width:100%; min-width:0; }\n.rt .rt-gear-worn, .rt .rt-gear-name, .rt .rt-gear-controls, .rt .rt-gear-owned { display:flex; align-items:center; gap:8px; }\n.rt .rt-gear-worn { justify-content:space-between; flex-wrap:wrap; margin:0 0 12px; }\n.rt .rt-gear-worn strong, .rt .rt-gear-list strong { display:block; overflow-wrap:anywhere; }\n.rt .rt-gear-list { padding:0; margin:8px 0; list-style:none; }\n.rt .rt-gear-list li { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:6px 12px; padding:7px 0; border-top:1px solid #414651; }\n.rt .rt-gear-controls { flex-wrap:wrap; gap:4px; }\n.rt .rt-gear-list small, .rt .rt-gear-worn small, .rt .rt-gear-count { color:#bdc8d8; }\n.rt .rt-gear-pages { justify-content:center; align-items:center; }\n.rt .rt-gear-pages:empty { display:none; }\n\n.rt.rt-close-recall .rt-footer { padding-left:42px; }\n.rt.rt-close-recall .rt-modal { padding-bottom:42px; }\n.rt.rt-close-recall .rt-home-content { padding-bottom:42px; }\n\n@media (orientation:portrait) and (max-width:600px) {\n .rt .rt-home-header { min-height:44px; }\n .rt .rt-home-content strong { font-size:15px; }\n .rt .rt-home-content span { font-size:12px; }\n .rt .rt-home-content button { min-height:54px; }\n .rt .rt-modal { padding:6px; }\n .rt .rt-modal-dialog { width:100%; }\n .rt .rt-filter-line { flex-wrap:wrap; }\n .rt #rt-exact-wrap { flex-basis:100%; }\n .rt .rt-row-value { width:42px; }\n .rt .rt-row-check { width:18px; }\n .rt .rt-icon { width:16px; height:16px; }\n .rt .rt-select { gap:3px; }\n .rt .rt-bulkbar { flex-wrap:wrap; }\n}\n\n.rt-launch-stack { position:fixed; z-index:2147483000; top:8px; left:8px; display:flex; flex-direction:column; align-items:stretch; max-width:calc(100vw - 16px); pointer-events:none; }\n.rt-launch-stack .rt-launch { position:static; flex:none; pointer-events:auto; text-align:center; }\n.rt-launch-shortcuts { display:flex; flex-direction:column; gap:3px; margin-top:3px; overflow-y:auto; overscroll-behavior:contain; touch-action:pan-y; pointer-events:auto; min-height:0; }\n.rt-launch-shortcuts:empty,.rt-launch[hidden]+.rt-launch-shortcuts { display:none; }\n.rt-launch-shortcuts button { font:12px/1.3 system-ui,sans-serif; flex:none; color:#f0f3f8; background:#283044; border:1px solid #71829f; border-radius:5px; padding:5px 8px; cursor:pointer; }\n.rt-shortcut-settings { min-width:0; margin:14px 0 0; border:0; padding:0; }\n.rt-shortcut-settings legend { font-weight:650; }\n";
function createToolkitPortrait(g, runtime) {
    'use strict';
    var original=null, active=false, dirty=true, locked=false, error='';
    var graphics=g.Graphics, manager=g.SceneManager, viewport=null;
    function setViewport(enabled) {
        var doc=g.document;if(!doc || !doc.head)return;
        if(enabled && !viewport){
            var node=doc.querySelector('meta[name=viewport]');
            viewport={node:node,content:node && node.getAttribute('content'),created:!node};
            if(!node){node=doc.createElement('meta');node.name='viewport';doc.head.appendChild(node);viewport.node=node;}
            node.setAttribute('content','width=device-width, initial-scale=1, viewport-fit=cover');
        } else if(!enabled && viewport){
            if(viewport.created)viewport.node.remove();
            else if(viewport.content===null)viewport.node.removeAttribute('content');
            else viewport.node.setAttribute('content',viewport.content);
            viewport=null;
        }
    }
    function supported() {
        return !!(graphics && manager && g.Scene_Map && /^(MV|MZ)$/.test(g.Utils && g.Utils.RPGMAKER_NAME));
    }
    function safe() {
        var scene=manager && manager._scene;
        if (!supported() || !(scene instanceof g.Scene_Map) || manager.isSceneChanging()) return false;
        var started=typeof manager.isCurrentSceneStarted==='function' ? manager.isCurrentSceneStarted() :
            typeof scene.isStarted==='function' && scene.isStarted();
        if (!started || (typeof scene.isActive==='function' && !scene.isActive())) return false;
        return (!scene.isBusy || !scene.isBusy()) &&
            g.$gamePlayer && g.$gameMap && g.$gameMessage && !g.$gamePlayer.isTransferring() &&
            (!g.$gameMap.isEventRunning || !g.$gameMap.isEventRunning()) && !g.$gameMessage.isBusy();
    }
    function desiredSize() {
        var ratio=g.innerWidth>0 && g.innerHeight>g.innerWidth ? g.innerHeight/g.innerWidth : 16/9;
        return { width:720, height:Math.round(720*Math.min(4,ratio)) };
    }
    function resize(w,h,bw,bh,stretch) {
        graphics._stretchEnabled=stretch;
        graphics.boxWidth=bw; graphics.boxHeight=bh;
        if (typeof graphics.resize==='function') graphics.resize(w,h);
        else { graphics.width=w; graphics.height=h; }
        if (graphics._updateAllElements) graphics._updateAllElements();
        manager._screenWidth=w; manager._screenHeight=h; manager._boxWidth=bw; manager._boxHeight=bh;
    }
    function restore() {
        if (!original) return;
        resize(original.width,original.height,original.boxWidth,original.boxHeight,original.stretch);
        ['_screenWidth','_screenHeight','_boxWidth','_boxHeight'].forEach(function(k) {
            if (original.manager[k]===undefined) delete manager[k]; else manager[k]=original.manager[k];
        });
    }
    function request(value) {
        if (!supported()) throw new Error('Mode portrait disponible sur MV/MZ.');
        if (!safe()) throw new Error('Activez ce mode depuis la carte, hors événement.');
        runtime.prefs.settings.portrait=!!value; runtime.savePrefs(); dirty=true; error='';
        var orientation=g.screen && g.screen.orientation;
        if (value && orientation && orientation.lock) {
            try { var promise=orientation.lock('portrait'); if(promise && promise.then)promise.then(function(){if(runtime.prefs.settings.portrait)locked=true;else if(orientation.unlock)orientation.unlock();},function(){}); } catch(e) {}
        } else if (!value && locked && orientation && orientation.unlock) { orientation.unlock(); locked=false; }
    }
    function tick(opened) {
        if (!supported() || opened) return false;
        var wanted=!!runtime.prefs.settings.portrait;
        if (!wanted && !active) { dirty=false; return false; }
        var size=desiredSize();
        if (wanted===active && (!dirty || (graphics.width===size.width && graphics.height===size.height))) { dirty=false; return false; }
        if (!safe()) return false;
        setViewport(wanted);
        if (!original) original={width:graphics.width,height:graphics.height,boxWidth:graphics.boxWidth,boxHeight:graphics.boxHeight,stretch:graphics._stretchEnabled,manager:{
            _screenWidth:manager._screenWidth,_screenHeight:manager._screenHeight,_boxWidth:manager._boxWidth,_boxHeight:manager._boxHeight
        }};
        try {
            if (wanted) resize(size.width,size.height,size.width,size.height,true); else restore();
            active=wanted; dirty=false;
            if (g.$gamePlayer.center) g.$gamePlayer.center(g.$gamePlayer.x,g.$gamePlayer.y);
            manager.goto(g.Scene_Map);
            return true;
        } catch(e) {
            setViewport(false); active=false; dirty=false; runtime.prefs.settings.portrait=false; runtime.savePrefs();
            try { restore(); if(locked && g.screen && g.screen.orientation && g.screen.orientation.unlock){g.screen.orientation.unlock();locked=false;} } catch(ignored) {}
            error=e.message || String(e); return false;
        }
    }
    function hook(type,name,callback) {
        var proto=g[type] && g[type].prototype, previous=proto && proto[name];
        if(typeof previous!=='function')return;
        proto[name]=function(){return callback.call(this,previous,arguments);};
    }
    function cover(sprite) {
        if(!sprite || !sprite.bitmap || !sprite.scale)return;
        function fit() {
            if(!active || !sprite.bitmap || !sprite.bitmap.width || sprite.destroyed)return;
            var scale=Math.max(graphics.width/sprite.bitmap.width,graphics.height/sprite.bitmap.height);
            sprite.scale.x=scale;sprite.scale.y=scale;
            var ax=sprite.anchor ? sprite.anchor.x : 0, ay=sprite.anchor ? sprite.anchor.y : 0;
            sprite.x=(graphics.width-sprite.bitmap.width*scale)/2+ax*sprite.bitmap.width*scale;
            sprite.y=(graphics.height-sprite.bitmap.height*scale)/2+ay*sprite.bitmap.height*scale;
        }
        if(sprite.bitmap.addLoadListener)sprite.bitmap.addLoadListener(fit);else fit();
    }
    hook('Sprite_Picture','update',function(previous,args){
        var result=previous.apply(this,args);
        if(!active || !original || runtime.prefs.settings.portraitPictures===false || !this.bitmap || !this.scale)return result;
        var w=this.bitmap.width*Math.abs(this.scale.x), h=this.bitmap.height*Math.abs(this.scale.y);
        if(h<original.height*0.4 || w>=h*0.9 || w>original.width*0.65)return result;
        var ay=this.anchor?this.anchor.y:0, ax=this.anchor?this.anchor.x:0;
        this.y=graphics.height-h*(1-ay);
        this.x=Math.max(w*ax,Math.min(graphics.width-w*(1-ax),this.x));
        return result;
    });
    hook('Scene_Base','start',function(previous,args){
        var result=previous.apply(this,args);if(!active)return result;
        var layer=this._windowLayer, windows=layer && layer.children || [];
        windows.forEach(function(w){
            if(!w.move || !w.createContents || w.width<=0 || w.height<=0)return;
            var width=Math.min(w.width,graphics.boxWidth),height=Math.min(w.height,graphics.boxHeight);
            var x=Math.max(0,Math.min(w.x,graphics.boxWidth-width)),y=Math.max(0,Math.min(w.y,graphics.boxHeight-height));
            if(w.width!==width || w.height!==height){w.move(x,y,width,height);w.createContents();if(w.refresh)w.refresh();}
            else if(w.x!==x || w.y!==y)w.move(x,y,width,height);
        });
        cover(this._backgroundSprite);cover(this._backSprite1);cover(this._backSprite2);
        return result;
    });
    hook('Window_Message','processCharacter',function(previous,args){
        var state=args[0];
        if(active && state && !state.rtl && this.contents && this.textWidth && this.processNewLine){
            var ch=state.text.charAt(state.index), left=typeof this.newLineX==='function'?this.newLineX(state):state.left || 0;
            var buffered=state.buffer?this.textWidth(state.buffer):0;
            if(ch && ch.charCodeAt(0)>=32 && state.x+buffered>left && state.x+buffered+this.textWidth(ch)>this.contents.width){
                if(this.flushTextState)this.flushTextState(state);
                var index=state.index;this.processNewLine(state);state.index=index;
                if(this.needsNewPage && this.needsNewPage(state))return;
            }
        }
        return previous.apply(this,args);
    });
    hook('Window_MenuStatus','maxCols',function(previous,args){return active?1:previous.apply(this,args);});
    hook('Window_MenuStatus','numVisibleRows',function(previous,args){return active?4:previous.apply(this,args);});
    hook('Sprite_Actor','setActorHome',function(previous,args){
        var result=previous.apply(this,args);
        if(active && this.setHome){var i=Number(args[0])||0;this.setHome(graphics.boxWidth*(0.68+Math.min(i,3)*0.045),graphics.boxHeight*0.45+i*48);}
        return result;
    });
    hook('Sprite_Enemy','setBattler',function(previous,args){
        var result=previous.apply(this,args), battler=args[0];
        if(active && original && battler && this.setHome && battler.screenX){
            var x=battler.screenX()/original.boxWidth, y=battler.screenY()/original.boxHeight;
            this.setHome(Math.max(48,Math.min(graphics.boxWidth-80,x*graphics.boxWidth)),graphics.boxHeight*0.10+y*Math.min(original.boxHeight,graphics.boxHeight*0.52));
        }
        return result;
    });
    if(g.addEventListener)g.addEventListener('resize',function(){dirty=true;});
    return {supported:supported,request:request,tick:tick,active:function(){return active;},error:function(){return error;}};
}

var toolkitEnglish = {
    'Raccourcis sous Toolbox':'Shortcuts below Toolbox',
    'Forcer le retrait':'Force unequip','Échec de l’enregistrement des préférences du jeu.':'Could not save Toolkit preferences for this game.',
    'Équipements':'Equipment','Armes et armures par personnage':'Weapons and armor by party member',
    'Emplacements équipés':'Equipment slots','Emplacement d’arme':'Weapon slot','Emplacement d’armure':'Armor slot',
    'Valeur de l’emplacement vide':'Empty slot value','ID d’équipement dans le jeu (facultatif)':'In-game equipment ID (optional)',
    'ID d’équipement':'Equipment ID','Aucun équipement associé au profil.':'No equipment mapped in this profile.',
    'ID d’équipement invalide.':'Invalid equipment ID.','Renseignez la valeur de l’emplacement vide.':'Enter the empty slot value.',
    '‹ Équipements':'‹ Equipment',
    'Emplacement':'Slot','Équipement porté':'Equipped','Gérer l’équipement':'Manage equipment','Déséquiper':'Unequip',
    'Rechercher un équipement':'Search equipment','Nom ou #ID':'Name or #ID','En stock uniquement':'In inventory only',
    'Sac':'Inventory','Équiper':'Equip','Équipé':'Equipped','Créer et équiper':'Create and equip',
    'Ajouter un exemplaire au sac':'Add one to inventory','Retirer un exemplaire du sac':'Remove one from inventory',
    'Aucun équipement compatible.':'No matching equipment.','Aucun emplacement.':'No slots.',
    'Quantité mise à jour.':'Quantity updated.','Équipement remis dans le sac.':'Equipment returned to inventory.',
    'Équipement appliqué.':'Equipment changed.','Libérez la quantité figée avant cet échange.':'Unfreeze the quantity before changing equipment.',
    'Le sac est plein pour l’équipement à retirer.':'Inventory is full for the equipped item.',
    'Le moteur a refusé l’ajout au sac.':'The game refused the inventory change.',
    'Le moteur a refusé cet équipement.':'The game refused the equipment change.',
    'Équipement disponible hors combat.':'Equipment can be changed outside battle.',
    'Cet emplacement est verrouillé par le jeu.':'This slot is locked by the game.',
    'Sauvegardes Toolkit':'Toolkit saves','Charger la sauvegarde':'Load save','Sauvegarde chargée.':'Save loaded.',
    'Base variable':'Mutable database','Textes':'Strings','Profil':'Profile','Actualisation':'Refresh interval','Rôle':'Role','Interrupteur':'Switch','Objet':'Item','Arme':'Weapon','Armure':'Armor','Argent':'Gold','Nom':'Name','Équipe':'Team','Alliés':'Allies','ID du maximum':'Maximum field ID','Icône':'Icon','HP figés suivant le profil':'Freeze HP using the profile','Champs associés au profil':'Profile fields','Sauvegarde Toolkit':'Toolkit save','Objets, ressources et stats du jeu':'Game items, resources and stats','Aucun champ associé.':'No mapped fields.','Lecture des HP en cours.':'Reading HP.','Attendez la lecture du jeu.':'Wait for game values.','WOLF ne répond pas.':'WOLF is not responding.','Profil enregistré.':'Profile saved.','Profil importé.':'Profile imported.','En cours…':'Working…','Appliqué.':'Applied.',
    'Portraits en bas':'Portraits at the bottom',
    'Portrait plein écran':'Full-screen portrait','Activez ce mode depuis la carte, hors événement.':'Enable this mode on the map, outside an event.','Mode portrait disponible sur MV/MZ.':'Portrait mode is available on MV/MZ.',
    'Nom de l’emplacement':'Location name','Enregistrer l’emplacement actuel':'Save current location','Dernier emplacement':'Last location','Emplacement enregistré.':'Location saved.',
    'Position horizontale':'Horizontal position','Position verticale':'Vertical position','Fermeture en bas à gauche':'Close button at bottom left',
    'Aucune position sûre sur cette carte.':'No safe position on this map.','Passages de la carte indisponibles.':'Map passage data unavailable.',
    'Descendez du véhicule avant de vous téléporter.':'Leave the vehicle before teleporting.','Téléportation en cours.':'Teleport in progress.',
    'Nom requis.':'Name required.','100 emplacements maximum.':'100 saved locations maximum.',
    'Recherche sûre trop étendue. Choisissez une autre position.':'Safe search limit reached. Choose another position.',
    'Défilement':'Scroll','Paramètres':'Settings','Langue, affichage et raccourcis':'Language, display and shortcuts','Langue':'Language','Français':'French','Anglais':'English',
    'Taille du texte':'Text size','Barre de défilement':'Scrollbar width','Lignes par page':'Rows per page','Raccourci':'Shortcut','Bouton Toolbox':'Toolbox button',
    'Éditeurs':'Editors','Variables, objets, armes, armures…':'Variables, items, weapons, armor…','Traductions':'Translations','Noms anglais · tout traduire et reprendre':'English names · translate all and resume',
    'Jeu en pause':'Game paused','Activé · équipe protégée':'Enabled · party protected','HP au maximum · protection contre K.O.':'Maximum HP · knockout protection',
    'Activé · obstacles traversables':'Enabled · walk through obstacles','Traverser les obstacles de la carte':'Walk through map obstacles','Alliés et ennemis':'Allies and enemies',
    'Niveau, expérience et bonus permanents':'Level, experience and permanent bonuses','Téléportation':'Teleport','Choisir une carte et une position':'Choose a map and position',
    'Partie':'Game','Argent et sauvegarde':'Gold and saving','Historique':'History','Annuler ou rétablir une modification':'Undo or redo a change',
    'Cible':'Target','Toute l’équipe':'Entire party','Tous les ennemis':'All enemies','Ennemis':'Enemies','Appliquer':'Apply','Tout restaurer':'Restore all',
    'Statistique':'Stat','Niveau':'Level','Expérience totale':'Total experience','HP max':'Max HP','MP max':'Max MP','Attaque':'Attack','Défense':'Defense',
    'Attaque magique':'Magic attack','Défense magique':'Magic defense','Agilité':'Agility','Chance':'Luck','Valeur':'Value','Nouvelle valeur':'New value',
    'Rechercher une carte · nom ou ID':'Search maps · name or ID','Carte':'Map','Direction':'Direction','Conserver':'Keep','Bas':'Down','Gauche':'Left','Droite':'Right','Haut':'Up','Se téléporter':'Teleport',
    'Favoris':'Favorites','Interrupteurs':'Switches','Interr. locaux':'Self switches','Objets':'Items','Armes':'Weapons','Armures':'Armor','Acteurs':'Actors','Compétences':'Skills','États':'States',
    'Rechercher par nom, ID ou valeur':'Search by name, ID or value','Rechercher · nom, #ID, value:42':'Search · name, #ID, value:42','Catégorie':'Category','Filtrer les entrées':'Filter entries',
    'Tous les types':'All types','Int · entiers':'Int · integers','Bool · true/false':'Bool · true/false','Texte':'Text','Valeur exacte…':'Exact value…','Valeur exacte':'Exact value','Figés':'Frozen',
    'Avec un nom':'Named','Non nul / possédé':'Nonzero / owned','Modifiés':'Changed','Sélection':'Selection','Sélectionner cette page':'Select this page','Figer':'Freeze','Libérer':'Unfreeze',
    'Entrées':'Entries','Numéro de page':'Page number','Traduction':'Translation','Enregistrer':'Save','Effacer la sélection':'Clear selection','Page précédente':'Previous page','Page suivante':'Next page',
    'Fermer le Toolkit':'Close Toolkit','Fermer la fenêtre':'Close window','Retour au menu précédent':'Back to previous menu','Retour à Toolbox':'Back to Toolbox',
    'Aucun résultat. Changez la recherche ou le filtre.':'No results.','Choisissez une entrée':'Select an entry','Type complexe, en lecture seule.':'Complex type · read only',
    'État actuel :':'Current state:','ON · activé':'ON · enabled','OFF · désactivé':'OFF · disabled','Activer ON':'Turn ON','Désactiver OFF':'Turn OFF',
    'Définir la quantité':'Set quantity','Équiper depuis le sac':'Equip from inventory','Emplacement (1 = premier emplacement)':'Slot','Nom anglais · affichage uniquement':'English name',
    'Saisir une traduction…':'Enter translation…','Enregistrer le nom':'Save name','Traduire en ligne':'Translate online','Type':'Type','Int · nombre entier':'Int · integer',
    'Appliquer à la sélection':'Apply to selection','Appliquer la valeur':'Apply value','Apprendre':'Learn','Ajouter l’état':'Add state','Oublier':'Forget','Retirer l’état':'Remove state',
    'Statistique à modifier':'Stat','Appliquer à cet acteur':'Apply to actor','Soigner complètement':'Full recovery','Équipement porté':'Equipment','Retirer':'Remove','Vide':'Empty',
    'Acteur':'Actor','Compétence déjà apprise.':'Skill learned.','Compétence non apprise.':'Skill not learned.','État actuellement actif.':'State active.','État actuellement absent.':'State inactive.',
    'OR':'GOLD','CARTE':'MAP','POSITION':'POSITION','Argent de la partie':'Gold','Définir le total':'Set total','Sauvegarde':'Save','Ouvrir le menu de sauvegarde':'Open save menu',
    'Langue des noms d’origine':'Source language','Japonais':'Japanese','Chinois simplifié':'Simplified Chinese','Chinois traditionnel':'Traditional Chinese','Coréen':'Korean','Russe':'Russian',
    'Espagnol':'Spanish','Allemand':'German','Italien':'Italian','Portugais':'Portuguese','Noms à traduire':'Names to translate','Sélection / page':'Selection / page','Tout le jeu':'Entire game',
    'Noms anglais':'English names','Tout traduire':'Translate all','Traduire':'Translate','Arrêter':'Stop','Exporter':'Export','Exporter les noms':'Export names','Supprimer':'Delete','Importer JSON':'Import JSON',
    'Annuler':'Undo','Rétablir':'Redo','Créer un repère':'Set baseline','Historique de cette session':'Session history','Modification simple':'Edit','Opération':'Operation','Aucune modification':'No changes',
    'Traductions supprimées.':'Translations deleted.','Suppression non enregistrée.':'Deletion could not be saved.','Traduction arrêtée.':'Translation stopped.','Exporté.':'Exported.',
    'HP, MP et TP restaurés.':'HP, MP and TP restored.','Ressources mises à jour.':'Resources updated.','Statistique mise à jour.':'Stat updated.',
    'Aucun ennemi en combat.':'No enemies in battle.','Aucun acteur dans l’équipe.':'No party members.','Action indisponible.':'Action unavailable.',
    'Lecture de la carte…':'Loading map…','Aucune carte. Affinez la recherche (200 résultats maximum).':'No maps found.',
    'La sauvegarde est indisponible pendant cet événement ou désactivée par le jeu.':'Saving is unavailable.',
    'Stockage local indisponible : exportez vos traductions pour les conserver.':'Local storage unavailable.',
    'Sélectionnez une entrée.':'Select an entry.','Aucun nom restant à traduire.':'No untranslated names.',
    'Attendez la fin du combat, du dialogue ou de l’événement.':'Action unavailable during battle or an event.',
    'Carte inconnue.':'Unknown map.','La partie a changé.':'Game session changed.','Impossible de lire la carte.':'Cannot read map.','La carte est inaccessible.':'Map unavailable.',
    'Le chargement de la carte a expiré.':'Map request timed out.','Chargez d’abord la carte de destination.':'Select a destination map.','Direction invalide.':'Invalid direction.',
    'Connexion impossible. Vérifiez le réseau ou les restrictions CORS du jeu.':'Connection failed.','Le service met trop de temps à répondre.':'Translation request timed out.',
    'Traduction refusée ou quota MyMemory épuisé. Réessayez plus tard.':'Translation rejected or MyMemory quota reached.',
    'Réponse de traduction invalide.':'Invalid translation response.','Une traduction est déjà en cours.':'Translation already running.','Choisissez la langue d’origine.':'Select a source language.'
};
function translateToolkitText(text) {
    if (toolkitEnglish[text]) return toolkitEnglish[text];
    var prefixes = {'Nom d’origine : ':'Original: ','Nom en partie : ':'Actor name: ','Prix : ':'Price: ','Niveau · ':'Level · ','Bonus · ':'Bonus · ','Toute la catégorie · ':'Entire category · ','Dictionnaire · ':'Dictionary · ','Total : ':'Total: ','Éditer · #':'Edit · #','Modifier ':'Edit ','Sélectionner : ':'Select: ','Éditer : ':'Edit: ','Favori : ':'Favorite: ','Figer : ':'Freeze: ','Libérer : ':'Unfreeze: ','Ajouter 99 : ':'Add 99: ','Retirer 99 : ':'Remove 99: ','Basculer : ':'Toggle: ','Nouveau total (':'New total (','Quantité dans le sac / maximum ':'Quantity / max '};
    var keys=Object.keys(prefixes);
    for(var i=0;i<keys.length;i++)if(text.indexOf(keys[i])===0)return prefixes[keys[i]]+(['Bonus · ','Toute la catégorie · '].indexOf(keys[i])>=0?translateToolkitText(text.slice(keys[i].length)):text.slice(keys[i].length));
    return text.replace(/nom\(s\) restant\(s\)/g,'name(s) remaining').replace(/noms traduits/g,'names translated').replace(/nom\(s\) traduit\(s\)/g,'name(s) translated').replace(/Enregistrés localement\./g,'Saved locally.').replace(/sélectionné\(s\)/g,'selected').replace(/cibles/g,'targets').replace(/résultat/g,'results').replace(/cases/g,'tiles');
}
function localizeToolkit() {
    if (!runtime || !root) return;
    var english = runtime.prefs.settings.language === 'en';
    function set(node, attr, value) {
        var key=attr||'text', cache=node._rtLocale||(node._rtLocale={}), entry=cache[key];
        if (!entry || value !== entry.output) entry={source:value,output:value};
        var next=english ? translateToolkitText(entry.source) : entry.source;
        if(next!==value){if(attr)node.setAttribute(attr,next);else node.nodeValue=next;}
        entry.output=next;cache[key]=entry;
    }
    var walker=document.createTreeWalker(root,4,null,false), node;
    while((node=walker.nextNode())) {
        if(node.parentElement.closest('.rt-row-title,.rt-row-value,.rt-row-id,.rt-detail h3,[data-game-text],#rt-tool-map option,#rt-tool-actor option:not([value="all"]):not([value="enemies"]),pre,code'))continue;
        if(node.nodeValue.trim())set(node,null,node.nodeValue);
    }
    Array.prototype.forEach.call(root.querySelectorAll('[aria-label],[placeholder],[title],optgroup[label]'),function(el){
        if(el.matches('.rt-select,.rt-row-value'))return;
        ['aria-label','placeholder','title','label'].forEach(function(attr){if(el.hasAttribute(attr))set(el,attr,el.getAttribute(attr));});
    });
}
function settingsSelect(label,key,options) {
    return '<label class="rt-field"><span>'+label+'</span><select data-setting="'+key+'">'+options.map(function(option){return '<option value="'+option[0]+'">'+option[1]+'</option>';}).join('')+'</select></label>';
}
function renderSettings() {
    openModal('settings','Paramètres');
    $('.rt-modal-content').innerHTML = settingsSelect('Langue','language',[['fr','Français'],['en','English']])+settingsSelect('Taille du texte','fontSize',[[12,'12 px'],[13,'13 px'],[15,'15 px'],[17,'17 px']])+settingsSelect('Barre de défilement','scrollbarWidth',[[18,'18 px'],[24,'24 px'],[32,'32 px']])+settingsSelect('Lignes par page','pageSize',[[20,20],[40,40],[60,60],[80,80]])+settingsSelect('Raccourci','hotkey',[['F6','F6'],['F7','F7'],['F10','F10']])+'<label class="rt-toggle"><span>Bouton Toolbox</span><input type="checkbox" role="switch" data-setting="showButton"><span class="rt-toggle-track" aria-hidden="true"></span></label>';
    $('.rt-modal-content').innerHTML += '<label class="rt-field"><span>Position horizontale</span><input type="range" min="0" max="100" step="1" data-setting="buttonX"></label><label class="rt-field"><span>Position verticale</span><input type="range" min="0" max="100" step="1" data-setting="buttonY"></label><label class="rt-toggle"><span>Fermeture en bas à gauche</span><input type="checkbox" role="switch" data-setting="bottomClose"><span class="rt-toggle-track" aria-hidden="true"></span></label>';
    if(portraitMode && portraitMode.supported())$('.rt-modal-content').innerHTML='<label class="rt-toggle"><span>Portrait plein écran</span><input type="checkbox" role="switch" data-setting="portrait"><span class="rt-toggle-track" aria-hidden="true"></span></label><label class="rt-toggle"><span>Portraits en bas</span><input type="checkbox" role="switch" data-setting="portraitPictures"><span class="rt-toggle-track" aria-hidden="true"></span></label>'+$('.rt-modal-content').innerHTML;
    $('.rt-modal-content').insertAdjacentHTML('beforeend','<fieldset class="rt-shortcut-settings"><legend>Raccourcis sous Toolbox</legend>'+shortcutModes().map(function(mode){
        return '<label class="rt-toggle"><span>'+esc(mode[1])+'</span><input type="checkbox" data-shortcut="'+mode[0]+'"'+(runtime.prefs.settings.shortcuts.indexOf(mode[0])>=0?' checked':'')+'><span class="rt-toggle-track" aria-hidden="true"></span></label>';
    }).join('')+'</fieldset>');
    var settings=runtime.prefs.settings;
    Array.prototype.forEach.call(root.querySelectorAll('[data-setting]'),function(el){var key=el.getAttribute('data-setting');if(el.type==='checkbox')el.checked=!!settings[key];else el.value=(key==='buttonX'||key==='buttonY')?settings[key]:settings[key]||(key==='pageSize'?pageSize:hotkey);});
}
function applySettings() {
    var settings=runtime.prefs.settings;
    hotkey=settings.hotkey||hotkey;pageSize=settings.pageSize||pageSize;
    root.lang=settings.language;
    root.style.setProperty('--rt-font-size',settings.fontSize+'px');root.style.setProperty('--rt-scrollbar-width',settings.scrollbarWidth+'px');
    if(launch){launch.setAttribute('aria-label',(settings.language==='en'?'Open Toolbox':'Ouvrir Toolbox')+' ('+hotkey+')');launch.textContent='Toolbox · '+hotkey;launch.hidden=opened||!settings.showButton||!allowed();}
    root.classList.toggle('rt-close-recall',settings.bottomClose);
    refreshLauncherShortcuts();positionLauncher(); var recall=$('.rt-bottom-close'); if(recall)recall.hidden=!settings.bottomClose;
    if (toolkitHost) toolkitHost.settings(settings);
    localizeToolkit();fitToolboxModal();if(typeof refreshToolkitScroll==='function')refreshToolkitScroll();
}
function installSettings() {
    root.addEventListener('change',function(event){
        var shortcut=event.target.getAttribute('data-shortcut');
        if(shortcut && shortcutModes().some(function(m){return m[0]===shortcut;})){
            var ids=runtime.prefs.settings.shortcuts.filter(function(id){return id!==shortcut;});
            if(event.target.checked)ids.push(shortcut);
            runtime.prefs.settings.shortcuts=ids;runtime.savePrefs();applySettings();return;
        }
        var key=event.target.getAttribute('data-setting');if(!key)return;
        if(key==='portrait'){try{portraitMode.request(event.target.checked);closeToolkit();}catch(e){event.target.checked=runtime.prefs.settings.portrait;say(e.message,true);}return;}
        var value=event.target.type==='checkbox'?event.target.checked:event.target.value;
        if(['fontSize','scrollbarWidth','pageSize','buttonX','buttonY'].indexOf(key)>=0)value=Number(value);
        runtime.prefs.settings[key]=value;runtime.savePrefs();if(key==='showButton'&&value&&!launch)mountLauncher(true);applySettings();
        if(key==='pageSize')renderList();
        if(runtime.storageWarning())say('Stockage local indisponible : exportez vos traductions pour les conserver.',true);
    });
    if(g.MutationObserver)new g.MutationObserver(localizeToolkit).observe(root,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['aria-label','placeholder','title','label']});
}

function positionLauncher() {
    if(!launch||!runtime)return;
    var s=runtime.prefs.settings, v=g.visualViewport, w=v?v.width:g.innerWidth, h=v?v.height:g.innerHeight;
    var stack=launch.parentElement;
    stack.style.maxHeight=Math.max(32,h-16)+'px';
    stack.style.left=((v?v.offsetLeft:0)+8+Math.max(0,w-(stack.offsetWidth||140)-16)*s.buttonX/100)+'px';
    stack.style.top=((v?v.offsetTop:0)+8+Math.max(0,h-(stack.offsetHeight||34)-16)*s.buttonY/100)+'px';
}
function refreshLauncherShortcuts() {
    if(!launch||!runtime)return;
    var list=launch.nextElementSibling, settings=runtime.prefs.settings;
    var signature=settings.language+'|'+settings.shortcuts.join('|');
    if(list._rtSignature===signature)return;
    list._rtSignature=signature;
    list.innerHTML=selectedShortcuts(settings).map(function(mode){
        var label=settings.language==='en'?translateToolkitText(mode[1]):mode[1];
        return '<button type="button" data-launch-mode="'+mode[0]+'">'+esc(label)+'</button>';
    }).join('');
}

/* Manual pan survives RPG Maker/JoiPlay cancelling the browser's native gesture. */
function installToolkitScroll() {
    installToolkitScrollbars();
    var gesture = null, suppressClickUntil = 0, ignoreMouseUntil = 0;
    function area(node) {
        while (node && node !== root) {
            if (node.matches && node.matches('.rt-list,.rt-modal-content,.rt-home-content')) return node;
            node = node.parentElement;
        }
        return null;
    }
    function start(event, touch) {
        if (!opened || (!touch && event.button !== 0)) return;
        var realMouse = !touch && event.sourceCapabilities && !event.sourceCapabilities.firesTouchEvents;
        if (touch || realMouse) suppressClickUntil = 0;
        if (!touch && !realMouse && Date.now() < ignoreMouseUntil) return;
        if (touch) ignoreMouseUntil = Date.now() + 1000;
        if (event.touches && event.touches.length !== 1) { gesture = null; return; }
        var target = area(event.target), point = touch ? event.touches[0] : event;
        if (!target || target.scrollHeight <= target.clientHeight) return;
        gesture = { node:target, touch:touch, x:point.clientX, y:point.clientY, top:target.scrollTop, dragged:false };
    }
    function move(event, touch) {
        if (!gesture || gesture.touch !== touch || !opened) return;
        var point = touch ? event.touches[0] : event;
        if (!point || (touch && event.touches.length !== 1)) { gesture = null; return; }
        var dy = point.clientY - gesture.y;
        if (!gesture.dragged && Math.abs(dy) > 6 && Math.abs(dy) >= Math.abs(point.clientX-gesture.x)) gesture.dragged = true;
        if (!gesture.dragged) return;
        gesture.node.scrollTop = gesture.top - dy;
        if (event.cancelable) event.preventDefault(); event.stopPropagation();
    }
    function end(event, touch) {
        if (!gesture || gesture.touch !== touch) return;
        if (gesture.dragged) { suppressClickUntil = Date.now()+450; if (event.cancelable) event.preventDefault(); event.stopPropagation(); }
        gesture = null;
    }
    root.addEventListener('touchstart',function(e){start(e,true);},{capture:true,passive:true});
    root.addEventListener('mousedown',function(e){start(e,false);},true);
    g.addEventListener('touchmove',function(e){move(e,true);},{capture:true,passive:false});
    g.addEventListener('mousemove',function(e){move(e,false);},true);
    g.addEventListener('touchend',function(e){end(e,true);},{capture:true,passive:false});
    g.addEventListener('mouseup',function(e){end(e,false);},true);
    g.addEventListener('touchcancel',function(){gesture=null;},true);
    g.addEventListener('blur',function(){gesture=null;});
    root.addEventListener('click',function(e){if(Date.now()<suppressClickUntil){e.preventDefault();e.stopImmediatePropagation();}},true);
    root.addEventListener('wheel',function(e){
        var target = area(e.target); if (!target || !opened) return;
        target.scrollTop += e.deltaY * (e.deltaMode === 1 ? 20 : e.deltaMode === 2 ? target.clientHeight : 1);
        if(e.cancelable)e.preventDefault();e.stopPropagation();
    },{capture:true,passive:false});
}
var refreshToolkitScroll;
function installToolkitScrollbars() {
    var bars=[],drag=null,lastTouch=0;
    ['.rt-home-content','.rt-list','.rt-modal-content'].forEach(function(selector,index){
        var target=$(selector),track=document.createElement('div'),thumb=document.createElement('div');
        if(!target.id)target.id='rt-scroll-area-'+index;
        track.className='rt-scrollbar';track.setAttribute('role','scrollbar');track.setAttribute('aria-label','Défilement');track.setAttribute('aria-controls',target.id);track.setAttribute('aria-orientation','vertical');track.tabIndex=0;
        thumb.className='rt-scroll-thumb';thumb.setAttribute('aria-hidden','true');track.appendChild(thumb);target.parentElement.appendChild(track);
        var bar={target:target,track:track,thumb:thumb};track._rtBar=bar;bars.push(bar);
        target.addEventListener('scroll',function(){update(bar);},{passive:true});
    });
    function update(bar) {
        var target=bar.target,rect=target.getBoundingClientRect(),visible=opened&&rect.height>0&&rect.width>0&&(!modalMode||target.classList.contains('rt-modal-content'));
        bar.track.hidden=!visible;if(!visible)return;
        var width=runtime?runtime.prefs.settings.scrollbarWidth:24,max=Math.max(0,target.scrollHeight-target.clientHeight),height=rect.height;
        bar.track.style.top=rect.top+'px';bar.track.style.left=(rect.right-width)+'px';bar.track.style.height=height+'px';bar.track.style.width=width+'px';
        bar.thumbHeight=max?Math.max(32,height*target.clientHeight/target.scrollHeight):height;bar.travel=Math.max(0,height-bar.thumbHeight);bar.max=max;
        bar.thumb.style.height=bar.thumbHeight+'px';bar.thumb.style.transform='translateY('+(max?bar.travel*target.scrollTop/max:0)+'px)';
        bar.track.setAttribute('aria-valuemin','0');bar.track.setAttribute('aria-valuemax',String(max));bar.track.setAttribute('aria-valuenow',String(Math.round(target.scrollTop)));bar.track.setAttribute('aria-disabled',String(!max));bar.track.tabIndex=max?0:-1;
    }
    refreshToolkitScroll=function(){bars.forEach(update);};
    function start(event,touch) {
        var track=event.target.closest&&event.target.closest('.rt-scrollbar');if(!track||!opened||(!touch&&event.button!==0))return;
        if(!touch&&Date.now()<lastTouch&&(!event.sourceCapabilities||event.sourceCapabilities.firesTouchEvents))return;if(touch)lastTouch=Date.now()+800;
        var bar=track._rtBar,p=touch?event.touches[0]:event;update(bar);if(!bar.max)return;
        var rect=track.getBoundingClientRect(),offset=p.clientY-rect.top;
        if(event.target!==bar.thumb){bar.target.scrollTop=Math.max(0,Math.min(bar.travel,offset-bar.thumbHeight/2))*bar.max/bar.travel;update(bar);}
        drag={bar:bar,touch:touch,y:p.clientY,top:bar.target.scrollTop};
        event.preventDefault();event.stopImmediatePropagation();track.focus({preventScroll:true});
    }
    function move(event,touch) {
        if(!drag||drag.touch!==touch||!opened)return;
        var p=touch?event.touches[0]:event;if(!p)return;
        drag.bar.target.scrollTop=drag.top+(p.clientY-drag.y)*drag.bar.max/(drag.bar.travel||1);
        update(drag.bar);event.preventDefault();event.stopImmediatePropagation();
    }
    function end(event,touch){if(drag&&drag.touch===touch){drag=null;event.preventDefault();event.stopImmediatePropagation();}}
    root.addEventListener('mousedown',function(e){start(e,false);},true);
    root.addEventListener('touchstart',function(e){start(e,true);},{capture:true,passive:false});
    g.addEventListener('mousemove',function(e){move(e,false);},true);
    g.addEventListener('touchmove',function(e){move(e,true);},{capture:true,passive:false});
    g.addEventListener('mouseup',function(e){end(e,false);},true);
    g.addEventListener('touchend',function(e){end(e,true);},{capture:true,passive:false});
    g.addEventListener('touchcancel',function(){drag=null;});g.addEventListener('blur',function(){drag=null;});
    root.addEventListener('keydown',function(e){
        var bar=e.target._rtBar;if(!bar)return;
        var delta={ArrowDown:40,ArrowUp:-40,PageDown:bar.target.clientHeight,PageUp:-bar.target.clientHeight};
        if(e.key==='Home')bar.target.scrollTop=0;else if(e.key==='End')bar.target.scrollTop=bar.max;else if(delta[e.key])bar.target.scrollTop+=delta[e.key];else return;
        e.preventDefault();e.stopImmediatePropagation();update(bar);
    },true);
    root.addEventListener('wheel',function(e){var track=e.target.closest&&e.target.closest('.rt-scrollbar');if(!track)return;track._rtBar.target.scrollTop+=e.deltaY*(e.deltaMode===1?20:e.deltaMode===2?track._rtBar.target.clientHeight:1);e.preventDefault();e.stopImmediatePropagation();},{capture:true,passive:false});
    root.addEventListener('click',function(e){if(e.target.closest&&e.target.closest('.rt-scrollbar')){e.preventDefault();e.stopImmediatePropagation();}},true);
    if(g.ResizeObserver){var resize=new g.ResizeObserver(refreshToolkitScroll);bars.forEach(function(bar){resize.observe(bar.target);});}
    if(g.MutationObserver)new g.MutationObserver(refreshToolkitScroll).observe($('.rt-panel'),{childList:true,subtree:true,characterData:true});
    if(g.MutationObserver)new g.MutationObserver(refreshToolkitScroll).observe($('.rt-modal-content'),{childList:true,subtree:true,characterData:true});
    g.addEventListener('resize',refreshToolkitScroll);
}

var gearView = null, gearTimer = null;

function gearItemName(item) {
    var record = runtime.gearRecord(item);
    return record ? runtime.title(record) : item ? item.name : '';
}

function openGear(actorId, preferred) {
    var fromEditor = modalMode === 'edit';
    var members = gameTools.members().slice();
    if (actorId && !members.some(function(a) { return a.actorId() === actorId; })) members.push(runtime.actor(actorId));
    openModal('equipment', 'Équipements');
    gearView = { fromEditor:fromEditor, page:0, rows:[] };
    if (!members.length) {
        $('.rt-modal-content').innerHTML = empty('Aucun acteur dans l’équipe.', '');
        return;
    }
    $('.rt-modal-content').innerHTML =
        '<div class="rt-gear-fields"><label class="rt-field"><span>Acteur</span><select id="rt-gear-actor" data-game-text></select></label>' +
        '<label class="rt-field"><span>Emplacement</span><select id="rt-gear-slot" data-game-text></select></label></div>' +
        '<div class="rt-gear-worn"><div><small>Équipement porté</small><strong id="rt-gear-current"></strong></div>' +
        '<div class="rt-gear-controls">' + button('Déséquiper','gear-remove') + button('Forcer le retrait','gear-force-remove') + '</div></div>' +
        field('Rechercher un équipement','rt-gear-query','','search','autocomplete="off" placeholder="Nom ou #ID"') +
        '<label class="rt-gear-owned"><input type="checkbox" id="rt-gear-owned"> <span>En stock uniquement</span></label>' +
        '<ul class="rt-gear-list" id="rt-gear-list"></ul><div class="rt-actions rt-gear-pages" id="rt-gear-pages"></div>';
    var actors = $('#rt-gear-actor');
    actors.innerHTML = members.map(function(a) {
        return '<option value="' + a.actorId() + '">' + esc(a.name()) + '</option>';
    }).join('');
    if (actorId) actors.value = String(actorId);
    renderGearSlots(preferred);
    if (preferred) $('#rt-gear-query').value = '#' + preferred.id;
    renderGearList();
}

function renderGearSlots(preferred) {
    var a = runtime.actor(Number($('#rt-gear-actor').value)), slots = a.equipSlots(), worn = a.equips();
    var select = $('#rt-gear-slot'), previous = select.selectedIndex;
    select.innerHTML = slots.map(function(type, i) {
        var name = (g.$dataSystem.equipTypes || [])[type] || '#' + type;
        return '<option value="' + i + '">' + (i+1) + ' · ' + esc(name) + '</option>';
    }).join('');
    if (!slots.length) return;
    var index = Math.max(0, Math.min(previous, slots.length - 1));
    if (preferred) {
        var best = -1, score = -1;
        slots.forEach(function(type, i) {
            if (!runtime.gearFits(a, type, preferred)) return;
            var rank = (a.isEquipChangeOk(i) ? 4 : 0) + (worn[i] === preferred.data ? 2 : !worn[i] ? 1 : 0);
            if (rank > score) { best = i; score = rank; }
        });
        if (best >= 0) index = best;
    }
    select.selectedIndex = index;
}

function gearDifference(item, worn) {
    var labels = ['HP','MP','ATK','DEF','MAT','MDF','AGI','LUK'];
    return (item.params || []).map(function(value, i) {
        var delta = value - (worn && worn.params && worn.params[i] || 0);
        return delta ? labels[i] + ' ' + (delta > 0 ? '+' : '') + delta : '';
    }).filter(Boolean).join(' · ');
}

function renderGearList() {
    if (modalMode !== 'equipment' || !$('#rt-gear-slot')) return;
    var a = runtime.actor(Number($('#rt-gear-actor').value)), slot = $('#rt-gear-slot').selectedIndex;
    var type = a.equipSlots()[slot], worn = a.equips()[slot], current = $('#rt-gear-current');
    var unlocked = slot >= 0 && !g.$gameParty.inBattle() && a.isEquipChangeOk(slot);
    var old = runtime.gearRecord(worn);
    var canReturn = !worn || ((!old || !runtime.isFrozen(old)) && g.$gameParty.numItems(worn) < g.$gameParty.maxItems(worn));
    current.textContent = worn ? gearItemName(worn) : 'Vide';
    if (worn) current.setAttribute('data-game-text',''); else current.removeAttribute('data-game-text');
    $('[data-action="gear-remove"]').disabled = !worn || !unlocked || !canReturn;
    $('[data-action="gear-force-remove"]').disabled = !worn || slot < 0 || g.$gameParty.inBattle() || !canReturn;
    var query = $('#rt-gear-query').value, owned = $('#rt-gear-owned').checked;
    var candidates = [];
    if (slot >= 0) ['weapons','armors'].forEach(function(kind) {
        runtime.search(kind, query, owned ? 'active' : 'all').forEach(function(r) {
            if (runtime.gearFits(a, type, r)) candidates.push(r);
        });
    });
    var perPage = 20, pages = Math.max(1, Math.ceil(candidates.length / perPage));
    gearView.page = Math.min(Math.max(gearView.page, 0), pages - 1);
    gearView.rows = candidates.slice(gearView.page * perPage, (gearView.page + 1) * perPage);
    var list = $('#rt-gear-list');
    list.innerHTML = gearView.rows.map(function(r, i) {
        var count = runtime.value(r), max = g.$gameParty.maxItems(r.data), same = r.data === worn;
        var diff = gearDifference(r.data, worn);
        var canWear = unlocked && canReturn && !same && !runtime.isFrozen(r) && (count > 0 || max > 0);
        function action(label, command, disabled, accessible) {
            return '<button type="button" data-action="gear-' + command + '" data-index="' + i + '"' +
                (disabled ? ' disabled' : '') + (accessible ? ' aria-label="' + accessible + '"' : '') + '>' + label + '</button>';
        }
        var icon = typeof r.data.iconIndex === 'number' ? '<canvas class="rt-icon" width="32" height="32" data-icon="'+Number(r.data.iconIndex)+'" aria-hidden="true"></canvas>' : '';
        return '<li><div class="rt-gear-name">' + icon + '<div><strong data-game-text>' + esc(runtime.title(r)) +
            '</strong><small>#' + r.id + (diff ? ' · ' + esc(diff) : '') + '</small></div></div><div class="rt-gear-controls">' +
            '<span class="rt-gear-count"><span>Sac</span> ×' + count + '</span>' +
            action('−1','take',count <= 0,'Retirer un exemplaire du sac') + action('+1','give',count >= max,'Ajouter un exemplaire au sac') +
            action(same ? 'Équipé' : count ? 'Équiper' : 'Créer et équiper', count ? 'wear' : 'create', !canWear) + '</div></li>';
    }).join('') || '<li class="rt-muted">Aucun équipement compatible.</li>';
    var pager = $('#rt-gear-pages');
    pager.innerHTML = pages <= 1 ? '' : '<button type="button" data-action="gear-prev" aria-label="Page précédente"' +
        (!gearView.page ? ' disabled' : '') + '>‹</button><span>' + (gearView.page+1) + ' / ' + pages +
        '</span><button type="button" data-action="gear-next" aria-label="Page suivante"' + (gearView.page+1 === pages ? ' disabled' : '') + '>›</button>';
    var reason = g.$gameParty.inBattle() ? 'Équipement disponible hors combat.' : slot < 0 ? 'Aucun emplacement.' :
        !canReturn ? (old && runtime.isFrozen(old) ? 'Libérez la quantité figée avant cet échange.' : 'Le sac est plein pour l’équipement à retirer.') : worn && !unlocked ? 'Cet emplacement est verrouillé par le jeu.' : '';
    if (reason) say(reason);
    paintIcons(list);
}

function gearAction(action, node) {
    if (modalMode !== 'equipment' || !gearView) return;
    var actorId = Number($('#rt-gear-actor').value), slot = $('#rt-gear-slot').selectedIndex;
    var r = gearView.rows[Number(node.getAttribute('data-index'))];
    if (action === 'prev' || action === 'next') {
        gearView.page += action === 'next' ? 1 : -1;
        renderGearList();
        $('#rt-gear-list').scrollIntoView({block:'start'});
        return;
    }
    if (action === 'give' || action === 'take') {
        runtime.setValue(r, runtime.value(r) + (action === 'give' ? 1 : -1));
        say('Quantité mise à jour.');
    } else {
        var removing = action === 'remove' || action === 'force-remove';
        if (action === 'force-remove') runtime.forceUnequip(actorId, slot);
        else runtime.equip(actorId, slot, removing ? null : r, action === 'create');
        renderGearSlots();
        say(removing ? 'Équipement remis dans le sac.' : 'Équipement appliqué.');
    }
    dirty = true;
    renderGearList();
}

function gearInput(event) {
    if (modalMode !== 'equipment') return;
    var id = event.target.id;
    if (['rt-gear-actor','rt-gear-slot','rt-gear-owned','rt-gear-query'].indexOf(id) < 0) return;
    if (event.type !== (id === 'rt-gear-query' ? 'input' : 'change')) return;
    if (id === 'rt-gear-actor') renderGearSlots();
    gearView.page = 0;
    say('');
    clearTimeout(gearTimer);
    if (id === 'rt-gear-query') gearTimer = setTimeout(function() { guarded(renderGearList); }, 100);
    else renderGearList();
}

/* DOM overlay; no engine assets, dependencies or timers while closed. */
var toolkitHost = g.ToolkitHost;
var preferenceStore = createToolkitPreferenceStore(g);
var toolkitParams = g.PluginManager && g.PluginManager.parameters('RPGMToolkit') || {};
var hotkey = /^(F6|F7|F10)$/.test(toolkitParams.Hotkey || '') ? toolkitParams.Hotkey : 'F6';
var pageSize = Math.max(20, Math.min(80, Number(toolkitParams.PageSize) || 60));
var portraitMode, gameTools, runtime, translator, root, launch, previousFocus, openScene, openVariables, searchTimer;
var opened = false, dirty = false, tab = 'variables', query = '', filter = 'all', page = 0, selected = null, found = [];
var chosenActor = '', checked = {}, modalMode = '', modalFocus = null, exactValue = '';
function picked() { return Object.keys(checked).map(function(k) { return checked[k]; }); }
var labels = { favorites: 'Favoris', variables: 'Variables', switches: 'Interrupteurs', selfSwitches: 'Interr. locaux', items: 'Objets', weapons: 'Armes', armors: 'Armures', actors: 'Acteurs', skills: 'Compétences', states: 'États', strings: 'Textes', database: 'Base variable', gearSlots: 'Emplacements équipés', resources: 'HP / MP', stats: 'Stats', party: 'Partie', translations: 'Traductions', history: 'Historique' };
function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function(c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function $(selector) { return root.querySelector(selector); }
function button(text, action, cls) { return '<button type="button" data-action="' + action + '" class="' + (cls || '') + '">' + text + '</button>'; }
function field(label, id, value, type, attrs) { return '<label class="rt-field"><span>' + esc(label) + '</span><input id="' + id + '" type="' + (type || 'text') + '" value="' + esc(value) + '" ' + (attrs || '') + '></label>'; }
function empty(title, description) { return '<div class="rt-empty"><span class="rt-empty-symbol" aria-hidden="true">◇</span><strong>' + esc(title) + '</strong>' + esc(description) + '</div>'; }
function say(message, error) { if (root) { if (modalMode) { $('.rt-modal-status').textContent = message; $('.rt-modal-status').className = 'rt-modal-status' + (error ? ' rt-error' : ''); } $('.rt-status').textContent = message; $('.rt-status').className = 'rt-status' + (error ? ' rt-error' : ''); } }
function guarded(fn) { try { return fn(); } catch (e) { say(e.message || String(e), true); return undefined; } }
function clearInput() { if (g.Input) g.Input.clear(); if (g.TouchInput) g.TouchInput.clear(); if (g.$gameTemp && g.$gameTemp.clearDestination) g.$gameTemp.clearDestination(); }
function allowed() {
    if (toolkitHost) return toolkitHost.isConnected();
    var manager = g.SceneManager, scene = manager && manager._scene;
    if (!(g.$dataSystem && g.$gameVariables && g.$gameParty && scene && ((g.Scene_Map && scene instanceof g.Scene_Map) || (g.Scene_Battle && scene instanceof g.Scene_Battle)))) return false;
    if (manager.isSceneChanging()) return false;
    // isBusy requires initialized scene windows.
    var started = typeof manager.isCurrentSceneStarted === 'function' ? manager.isCurrentSceneStarted() :
        typeof scene.isStarted === 'function' && scene.isStarted();
    if (!started || (typeof scene.isActive === 'function' && !scene.isActive())) return false;
    return !scene.isBusy() && !(g.$gamePlayer && g.$gamePlayer.isTransferring()) &&
        (toolkitParams.PlaytestOnly !== 'true' || g.Utils.isOptionValid('test'));
}
function mobileLayout() { return g.matchMedia && g.matchMedia('(max-width: 800px), (max-width: 950px) and (max-height: 500px)').matches; }
function touchInput() { return g.matchMedia && g.matchMedia('(pointer: coarse)').matches; }
function syncViewport() {
    positionLauncher();
    if (!opened || !root) return;
    var v = g.visualViewport || { height:g.innerHeight, width:g.innerWidth, offsetTop:0, offsetLeft:0 };
    root.style.height = v.height + 'px'; root.style.width = v.width + 'px';
    root.style.top = v.offsetTop + 'px'; root.style.left = v.offsetLeft + 'px';
    root.style.bottom = 'auto'; root.style.right = 'auto';
    fitToolboxModal(); if (refreshToolkitScroll) refreshToolkitScroll();
}
if (g.visualViewport) { g.visualViewport.addEventListener('resize', syncViewport); g.visualViewport.addEventListener('scroll', syncViewport); }
g.addEventListener('resize', syncViewport);
function buildRoot() {
    if (root) return;
    var style = document.createElement('style'); style.id = 'rpgm-toolkit-style'; style.textContent = TOOLKIT_CSS; document.head.appendChild(style);
    root = document.createElement('div'); root.className = 'rt'; root.id = 'rpgm-toolkit'; root.hidden = true;
    root.setAttribute('lang', 'fr');
    root.innerHTML = '<section class="rt-panel" role="dialog" aria-modal="true" aria-label="RPGM Toolkit" tabindex="-1"><header class="rt-header"><div class="rt-search-line"><label class="rt-search"><span class="rt-sr">Rechercher par nom, ID ou valeur</span><input id="rt-search" type="search" placeholder="Rechercher · nom, #ID, value:42" autocomplete="off"></label>' + button('✕', 'close', 'rt-close') + '</div><div class="rt-filter-line"><label><span class="rt-sr">Catégorie</span><select id="rt-category"></select></label><label><span class="rt-sr">Filtrer les entrées</span><select id="rt-filter"><option value="all">Tous les types</option><option value="int">Int · entiers</option><option value="bool">Bool · true/false</option><option value="text">Texte</option><option value="value">Valeur exacte…</option><option value="favorites">Favoris</option><option value="frozen">Figés</option><option value="named">Avec un nom</option><option value="active">Non nul / possédé</option><option value="changed">Modifiés</option></select></label><label id="rt-exact-wrap" hidden><span class="rt-sr">Valeur exacte</span><input id="rt-exact" placeholder="Valeur" type="text"></label></div></header><main class="rt-main"><div class="rt-bulkbar"><label class="rt-page-check"><input id="rt-select-page" type="checkbox" aria-label="Sélectionner cette page"><span id="rt-selection-count">Sélection</span></label><div id="rt-bulk-actions" hidden>' + button('Valeur', 'bulk-edit') + button('Figer', 'bulk-freeze') + button('Libérer', 'bulk-unfreeze') + button('×', 'clear-selection') + '</div></div><ul class="rt-list" aria-label="Entrées"></ul><div class="rt-pagination"><span id="rt-count" aria-live="polite"></span><div>' + button('‹', 'prev') + '<label><span class="rt-sr">Numéro de page</span><input id="rt-page-number" type="number" min="1" step="1" inputmode="numeric"></label><span id="rt-page-total"></span>' + button('›', 'next') + '</div></div></main><footer class="rt-footer">' + button('Traduction', 'translate-selection') + '<span class="rt-status" role="status" aria-live="polite"></span>' + button('Enregistrer', 'save-menu', 'rt-primary') + '</footer></section><div class="rt-modal" hidden><section class="rt-modal-dialog" role="dialog" aria-modal="true" aria-labelledby="rt-modal-title" tabindex="-1"><header><h2 id="rt-modal-title">Édition</h2>' + button('✕', 'modal-close', 'rt-close') + '</header><div class="rt-modal-content"></div><div class="rt-modal-status" role="status" aria-live="polite"></div></section></div>';
    $('[data-action="close"]').setAttribute('aria-label', 'Fermer le Toolkit');
    $('[data-action="modal-close"]').setAttribute('aria-label', 'Fermer la fenêtre');
    $('[data-action="clear-selection"]').setAttribute('aria-label', 'Effacer la sélection');
    $('[data-action="prev"]').setAttribute('aria-label', 'Page précédente');
    $('[data-action="next"]').setAttribute('aria-label', 'Page suivante');
    var recall=document.createElement('button');recall.type='button';recall.className='rt-bottom-close';recall.textContent='✕';recall.setAttribute('aria-label','Fermer le Toolkit');recall.hidden=true;recall.addEventListener('click',function(event){event.stopPropagation();closeToolkit();});root.appendChild(recall);
    document.body.appendChild(root);
    installToolboxUI();
    installToolkitScroll();
    installSettings();
    ['keydown', 'keyup', 'keypress', 'mousedown', 'mouseup', 'mousemove', 'click', 'dblclick', 'contextmenu', 'touchstart', 'touchmove', 'touchend', 'wheel', 'pointerdown', 'pointerup'].forEach(function(type) {
        root.addEventListener(type, function(event) { event.stopPropagation(); }, { passive: type.indexOf('touch') === 0 || type === 'wheel' });
    });
    root.addEventListener('click', function(event) {
        var node = event.target;
        while (node && node !== root && !node.getAttribute('data-action')) node = node.parentElement;
        if (node && node !== root) guarded(function() { act(node.getAttribute('data-action'), node); });
    });
    root.addEventListener('submit', function(event) { event.preventDefault(); guarded(function() { submit(event.target.getAttribute('data-form')); }); });
    root.addEventListener('input', function(event) {
        if (event.target.id === 'rt-exact') { exactValue = event.target.value; page = 0; clearTimeout(searchTimer); searchTimer = setTimeout(renderList,120); }
        if (event.target.id === 'rt-search') { query = event.target.value; clearTimeout(searchTimer); searchTimer = setTimeout(function() { page = 0; renderList(); }, 120); }
    });
    root.addEventListener('keydown', function(event) {
        if (!/^(ArrowDown|ArrowUp|Home|End)$/.test(event.key) || !event.target.classList.contains('rt-select')) return;
        var rows = Array.prototype.slice.call(root.querySelectorAll('.rt-select')), index = rows.indexOf(event.target);
        if (event.key === 'Home') index = 0;
        else if (event.key === 'End') index = rows.length - 1;
        else index = Math.max(0, Math.min(rows.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)));
        event.preventDefault(); rows[index].focus();
    });
    root.addEventListener('change', function(event) {
        guarded(function() {
            if (event.target.id === 'rt-filter') { filter = event.target.value; $('#rt-exact-wrap').hidden = filter !== 'value'; page = 0; renderList(); }
            if (event.target.id === 'rt-category') {
                var category = event.target.value;
                if (/^(party|translations|history)$/.test(category)) { $('#rt-category').value = tab; openModal(category, labels[category]); if (category === 'party') renderParty(); else if (category === 'history') renderHistory(); else { translationScope = 'selection'; pendingTranslations = picked(); renderTranslations(); } }
                else { tab = category; checked = {}; selected = null; page = 0; render(); }
            }
            if (event.target.id === 'rt-page-number') { page = runtime.integer(event.target.value,1,Math.max(1,Math.ceil(found.length/pageSize))) - 1; renderList(); $('.rt-list').scrollTop = 0; }
            if (event.target.id === 'rt-select-page') {
                var rows = found.slice(page*pageSize,(page+1)*pageSize), active = event.target.checked;
                if (active && picked().length + rows.filter(function(r) { return !checked[r.key]; }).length > 500) throw new Error('Maximum : 500 entrées sélectionnées.');
                rows.forEach(function(r) { if (active) checked[r.key] = r; else delete checked[r.key]; }); renderList();
            }
            if (event.target.hasAttribute('data-check-index')) { var record = found[Number(event.target.getAttribute('data-check-index'))]; if (event.target.checked) { if (picked().length >= 500) { event.target.checked = false; throw new Error('Maximum : 500 entrées sélectionnées.'); } checked[record.key] = record; } else delete checked[record.key]; updateSelection(); }
            if (event.target.id === 'rt-value-type') updateValueInput();
            if (event.target.id === 'rt-english') { runtime.prefs.english = event.target.checked; runtime.savePrefs(); renderList(); renderDetail(); }
            if (event.target.id === 'rt-translation-scope') { translationScope = event.target.value; renderTranslations(); $('#rt-translation-scope').focus(); }
            if (event.target.id === 'rt-source') { runtime.prefs.source = event.target.value; runtime.savePrefs(); }
            if (event.target.id === 'rt-import') importFile(event.target.files[0]);
            if (event.target.id === 'rt-actor-target') { chosenActor = event.target.value; renderActorContext(); }
            if (event.target.id === 'rt-stat' && selected) { var a = runtime.actor(selected.id); $('#rt-stat-value').value = event.target.value === 'exp' ? a.currentExp() : a[event.target.value]; }
        });
    });
}
function renderNav() {
    var tabs = toolkitHost ? ['favorites'].concat(runtime.kinds) : ['favorites','variables','switches','selfSwitches','items','weapons','armors','actors','skills','states','party','history'];
    $('#rt-category').innerHTML = tabs.map(function(k) { return '<option value="' + k + '">' + esc(labels[k]) + '</option>'; }).join('');
    $('#rt-category').value = tab;
}
function render() {
    clearTimeout(searchTimer); renderNav(); $('#rt-search').value = query; $('#rt-filter').value = filter; renderList();
}
function openModal(mode, title) {
    if (!modalMode) modalFocus = document.activeElement;
    modalMode = mode; $('.rt-modal-content').scrollTop = 0; $('.rt-modal').hidden = false; $('.rt-modal-content').innerHTML = ''; $('.rt-modal-status').textContent = '';
    $('#rt-modal-title').textContent = title; $('.rt-panel').setAttribute('aria-hidden','true'); $('.rt-panel').inert = true;
    $('.rt-modal-dialog').focus(); fitToolboxModal();
}
function closeModal() {
    if (!modalMode) return;
    var backToGearEntry = opened && modalMode === 'equipment' && gearView && gearView.fromEditor && selected;
    clearTimeout(gearTimer);
    gearView = null;
    if (backToGearEntry) {
        openModal('edit', 'Éditer · #' + selected.id);
        $('.rt-modal-content').innerHTML = '<div class="rt-detail"></div>';
        renderDetail();
        return;
    }
    toolboxMapToken++; modalMode = ''; $('.rt-modal').hidden = true; $('.rt-panel').removeAttribute('aria-hidden'); $('.rt-panel').inert = false;
    if (opened) { if (toolboxHome) showToolboxHome(); else renderList(); }
    if (modalFocus && document.contains(modalFocus)) modalFocus.focus(); else $('.rt-panel').focus();
}
function updateSelection() {
    var n = picked().length, rows = found.slice(page*pageSize,(page+1)*pageSize);
    $('#rt-selection-count').textContent = n ? n + ' sélectionné(s)' : 'Sélection';
    $('#rt-bulk-actions').hidden = !n;
    $('#rt-select-page').checked = !!rows.length && rows.every(function(r) { return !!checked[r.key]; });
    $('#rt-select-page').indeterminate = rows.some(function(r) { return !!checked[r.key]; }) && !$('#rt-select-page').checked;
    $('#rt-select-page').disabled = !rows.length;
}
function rowAction(text, action, index, label, pressed, disabled) {
    return '<button type="button" class="rt-quick" data-action="' + action + '" data-index="' + index + '" aria-label="' + esc(label) + '" title="' + esc(label) + '"' + (typeof pressed === 'boolean' ? ' aria-pressed="' + pressed + '"' : '') + (disabled ? ' disabled' : '') + '>' + text + '</button>';
}
function lockIcon(locked) {
    return '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="3" y="7" width="10" height="7" rx="1.5"/>' + (locked ? '<path d="M5 7V5a3 3 0 016 0v2"/>' : '<path d="M5 7V5a3 3 0 015-2"/>') + '<path d="M8 10v2"/></svg>';
}
function rowValue(r) {
    if (toolkitHost && !toolkitHost.known(r)) return '…';
    var v = runtime.printable(runtime.value(r));
    if (r.kind === 'actors') return 'Niv. ' + v;
    if (r.kind === 'skills') return v + ' MP';
    if (r.kind === 'states') return 'P. ' + v;
    return v;
}
function renderList() {
    if (!$('.rt-list')) return;
    found = runtime.search(tab, query, filter);
    if (filter === 'value') found = found.filter(function(r) { return String(runtime.value(r)) === exactValue; });
    page = Math.max(0, Math.min(page, Math.ceil(found.length/pageSize)-1));
    var start = page*pageSize, rows = found.slice(start,start+pageSize);
    $('.rt-list').innerHTML = rows.length ? rows.map(function(r,i) {
        var index = start+i, v = runtime.value(r), edit = runtime.editable(r), frozen = runtime.isFrozen(r), name = runtime.title(r), quick = '';
        if (edit && typeof v === 'number') quick = rowAction('−99','minus99',index,'Retirer 99 : '+name) + rowAction('+99','plus99',index,'Ajouter 99 : '+name);
        else if (edit && typeof v === 'boolean') quick = rowAction(v ? 'false' : 'true','toggle-bool',index,'Basculer : '+name);
        return '<li class="rt-row' + (frozen ? ' rt-frozen' : '') + '"><label class="rt-row-check"><input type="checkbox" data-check-index="' + index + '" aria-label="Sélectionner : ' + esc(name) + '"' + (checked[r.key] ? ' checked' : '') + '></label><button type="button" class="rt-select" data-action="select" data-index="' + index + '" title="' + esc(name+' · #'+r.id) + '">' + (toolkitHost && toolkitHost.icon(r) ? '<img class="rt-icon" width="24" height="24" src="'+esc(toolkitHost.icon(r))+'" alt="">' : r.data && typeof r.data.iconIndex === 'number' ? '<canvas class="rt-icon" width="32" height="32" data-icon="' + r.data.iconIndex + '" aria-hidden="true"></canvas>' : '') + '<span class="rt-row-id">#' + esc(r.id) + '</span><span class="rt-row-title">' + esc(name) + '</span></button><span class="rt-row-value" title="' + esc(String(v)) + '">' + esc(typeof v === 'boolean' ? String(v) : rowValue(r)) + '</span><div class="rt-row-actions">' + quick + rowAction(runtime.prefs.favorites[r.key] ? '★' : '☆','star',index,'Favori : '+name,!!runtime.prefs.favorites[r.key]) + rowAction(lockIcon(frozen),'freeze',index,(frozen?'Libérer : ':'Figer : ')+name,frozen,!edit) + rowAction('✎','select',index,'Éditer : '+name) + '</div></li>';
    }).join('') : '<li class="rt-empty">Aucun résultat. Changez la recherche ou le filtre.</li>';
    $('#rt-count').textContent = found.length ? (start+1)+'–'+(start+rows.length)+' / '+found.length.toLocaleString() : '0 résultat';
    $('#rt-page-number').value = page+1; $('#rt-page-number').max = Math.max(1,Math.ceil(found.length/pageSize));
    $('#rt-page-total').textContent = '/ '+Math.max(1,Math.ceil(found.length/pageSize));
    $('[data-action="prev"]').disabled = page===0; $('[data-action="next"]').disabled = start+pageSize>=found.length;
    updateSelection(); paintIcons();
    if (toolkitHost) toolkitHost.visible(rows);
}
function paintIcons(container) {
    if (!g.ImageManager || !g.ImageManager.loadSystem) return;
    var bitmap = g.ImageManager.loadSystem('IconSet');
    var canvases = Array.prototype.slice.call((container || root).querySelectorAll('canvas[data-icon]'));
    bitmap.addLoadListener(function() {
        var size = g.ImageManager.iconWidth || (g.Window_Base && g.Window_Base._iconWidth) || 32;
        canvases.forEach(function(canvas) {
            if (!root.contains(canvas)) return;
            var index = Number(canvas.getAttribute('data-icon'));
            try { canvas.getContext('2d').drawImage(bitmap.canvas || bitmap._canvas || bitmap._image, (index % 16) * size, Math.floor(index / 16) * size, size, size, 0, 0, 32, 32); } catch (e) { /* An unavailable icon must not block editing. */ }
        });
    });
}
function actorOptions() {
    return runtime.list('actors').map(function(r) { return '<option value="' + r.id + '"' + (String(r.id) === chosenActor ? ' selected' : '') + '>#' + r.id + ' · ' + esc(runtime.title(r)) + '</option>'; }).join('');
}
function actorTarget() { return '<label class="rt-field"><span>Acteur</span><select id="rt-actor-target">' + actorOptions() + '</select></label><p class="rt-muted rt-small" id="rt-actor-context"></p>'; }
function renderDetail() {
    var detail = $('.rt-detail'); if (!detail || modalMode !== 'edit') return;
    if (!selected) { detail.innerHTML = empty('Choisissez une entrée', ''); return; }
    var r = selected, kind = r.kind, v = runtime.value(r);
    var html = '<span class="rt-id">' + esc(labels[kind]) + ' · #' + esc(r.id) + '</span><h3>' + esc(runtime.title(r)) + '</h3><p class="rt-muted rt-small">Nom d’origine : ' + esc(r.original || '(sans nom)') + '</p>';
    if (r.data && r.data.description) html += '<p class="rt-small" data-game-text>' + esc(r.data.description) + '</p>';
    html += '<div class="rt-divider"></div>';
    if (toolkitHost) {
        html += runtime.editable(r) ? valueForm(v, 'variable') : '<div data-wolf-pending-value class="rt-muted">…</div>';
        html += button('Profil', 'wolf-profile');
    } else if (kind === 'variables') {
        if (runtime.editable(r)) html += valueForm(v, 'variable');
        else html += '<p>Type complexe, en lecture seule.</p><pre>' + esc(runtime.printable(v)) + '</pre>';
    } else if (kind === 'switches' || kind === 'selfSwitches') {
        html += '<p>État actuel : <strong>' + (v ? 'ON · activé' : 'OFF · désactivé') + '</strong></p><div class="rt-actions">' + button('Activer ON', 'switch-on', v ? '' : 'rt-primary') + button('Désactiver OFF', 'switch-off', v ? 'rt-primary' : '') + '</div>';
    } else if (/^(items|weapons|armors)$/.test(kind)) {
        html += '<p class="rt-muted rt-small">Prix : ' + esc(r.data.price) + ' ' + esc(g.$dataSystem.currencyUnit) + (r.data.itypeId === 2 ? ' · Objet clé' : '') + '</p>';
        if (r.data.params) html += '<p class="rt-small">' + ['HP', 'MP', 'ATK', 'DEF', 'MAT', 'MDF', 'AGI', 'LUK'].map(function(name, i) { return r.data.params[i] ? name + ' ' + (r.data.params[i] > 0 ? '+' : '') + r.data.params[i] : ''; }).filter(Boolean).join(' · ') + '</p>';
        html += '<form data-form="quantity">' + field('Quantité dans le sac / maximum ' + g.$gameParty.maxItems(r.data), 'rt-quantity', v, 'number', 'min="0" max="' + g.$gameParty.maxItems(r.data) + '" step="1" required') + '<button class="rt-primary rt-full" type="submit">Définir la quantité</button></form><div class="rt-actions" style="margin-top:10px">' + button('+1', 'give-one') + button('+10', 'give-ten') + button('−1', 'take-one') + '</div>';
        if (kind !== 'items') html += '<div class="rt-divider"></div>' + actorTarget() + button('Gérer l’équipement', 'open-gear', 'rt-full');
    } else if (kind === 'actors') html += actorEditor(r);
    else if (kind === 'skills' || kind === 'states') html += actorTarget() + '<div class="rt-actions">' + button(kind === 'skills' ? 'Apprendre' : 'Ajouter l’état', kind === 'skills' ? 'learn' : 'add-state', 'rt-primary') + button(kind === 'skills' ? 'Oublier' : 'Retirer l’état', kind === 'skills' ? 'forget' : 'remove-state') + '</div>';
    html += '<div class="rt-divider"></div><form data-form="alias">' + field('Nom anglais · affichage uniquement', 'rt-alias', runtime.alias(r), 'text', 'maxlength="2000" placeholder="Saisir une traduction…"') + '<div class="rt-actions"><button type="submit">Enregistrer le nom</button>' + button('Traduire en ligne', 'translate-one') + '</div></form>';
    detail.innerHTML = html;
    if (toolkitHost) restrictWolfValueType(r);
    updateValueInput(); renderActorContext();
}
function restrictWolfValueType(r) {
    var type = $('#rt-value-type');
    if (type) Array.prototype.forEach.call(type.options,function(option){option.disabled=r.data.string ? option.value!=='string' : option.value==='string';});
}

function valueForm(value, form) {
    var type = typeof value === 'boolean' ? 'boolean' : typeof value === 'string' && form !== 'bulk' ? 'string' : 'number';
    return '<form data-form="' + form + '"><label class="rt-field"><span>Type</span><select id="rt-value-type"><option value="number"' + (type==='number'?' selected':'') + '>Int · nombre entier</option><option value="boolean"' + (type==='boolean'?' selected':'') + '>Bool · true / false</option><option value="string"' + (type==='string'?' selected':'') + '>Texte</option></select></label><label class="rt-field" id="rt-value-wrap"><span>Nouvelle valeur</span><textarea id="rt-value" maxlength="10000">' + esc(value) + '</textarea></label><label class="rt-field" id="rt-bool-wrap" hidden><span>Nouvelle valeur</span><select id="rt-bool"><option value="true"' + (value===true?' selected':'') + '>true</option><option value="false"' + (value!==true?' selected':'') + '>false</option></select></label><button class="rt-primary rt-full" type="submit">' + (form==='bulk'?'Appliquer à la sélection':'Appliquer la valeur') + '</button></form>';
}
function updateValueInput() {
    if (!$('#rt-value-type')) return;
    var bool = $('#rt-value-type').value === 'boolean'; $('#rt-value-wrap').hidden = bool; $('#rt-bool-wrap').hidden = !bool;
    $('#rt-value').setAttribute('inputmode',$('#rt-value-type').value==='number'?'numeric':'text');
}
function readValueInput() {
    var type = $('#rt-value-type').value;
    return type === 'boolean' ? $('#rt-bool').value === 'true' : type === 'number' ? runtime.integer($('#rt-value').value,-9007199254740991,9007199254740991) : $('#rt-value').value;
}

function actorEditor(r) {
    var a = runtime.actor(r.id), html = '<p class="rt-muted rt-small">Nom en partie : ' + esc(a.name()) + '</p>';
    html += '<form data-form="actor-stat"><label class="rt-field"><span>Statistique à modifier</span><select id="rt-stat"><option value="hp">HP · ' + a.hp + '/' + a.mhp + '</option><option value="mp">MP · ' + a.mp + '/' + a.mmp + '</option><option value="tp">TP · ' + a.tp + '/' + a.maxTp() + '</option><option value="level">Niveau · ' + a.level + '/' + a.maxLevel() + '</option><option value="exp">EXP · ' + a.currentExp() + '</option></select></label>' + field('Nouvelle valeur', 'rt-stat-value', a.hp, 'number', 'min="0" step="1" required') + '<button type="submit" class="rt-primary rt-full">Appliquer à cet acteur</button></form>' + button('Soigner complètement', 'recover', 'rt-full') + '<h4>Équipement porté</h4>';
    a.equips().forEach(function(item, i) { html += '<p class="rt-small">' + (i + 1) + '. ' + esc(item && item.name || 'Vide') + (item ? ' <button type="button" data-action="unequip" data-slot="' + i + '">Retirer</button>' : '') + '</p>'; });
    html += button('Gérer l’équipement', 'open-gear', 'rt-full');
    return html;
}
function renderActorContext() {
    if (!$('#rt-actor-target') || !selected || !$('#rt-actor-target').value) return;
    var a = runtime.actor(Number($('#rt-actor-target').value)), text;
    if (selected.kind === 'skills') text = a.isLearnedSkill(selected.id) ? 'Compétence déjà apprise.' : 'Compétence non apprise.';
    else if (selected.kind === 'states') text = a.isStateAffected(selected.id) ? 'État actuellement actif.' : 'État actuellement absent.';
    else text = a.equips().filter(function(item) { return item === selected.data; }).length ? 'Équipé' : '';
    $('#rt-actor-context').textContent = text;
}
function renderParty() {
    $('.rt-modal-content').innerHTML = '<div class="rt-page"><h2>Partie</h2><p class="rt-muted">' + esc(g.$dataSystem.gameTitle) + ' · ' + esc(g.Utils.RPGMAKER_NAME) + ' ' + esc(g.Utils.RPGMAKER_VERSION) + '</p><div class="rt-stats"><div class="rt-stat"><span class="rt-muted rt-small">OR</span><strong>' + g.$gameParty.gold().toLocaleString() + '</strong></div><div class="rt-stat"><span class="rt-muted rt-small">CARTE</span><strong>#' + g.$gameMap.mapId() + '</strong></div><div class="rt-stat"><span class="rt-muted rt-small">POSITION</span><strong>' + g.$gamePlayer.x + ', ' + g.$gamePlayer.y + '</strong></div></div><form data-form="gold"><h3>Argent de la partie</h3>' + field('Nouveau total (' + g.$dataSystem.currencyUnit + ')', 'rt-gold', g.$gameParty.gold(), 'number', 'min="0" max="' + g.$gameParty.maxGold() + '" step="1" required') + '<button class="rt-primary" type="submit">Définir le total</button></form><div class="rt-divider"></div><section><h3>Sauvegarde</h3>' + button('Ouvrir le menu de sauvegarde', 'save-menu') + '</section></div>';
}
function sourceSelector() {
    var languages = { ja: 'Japonais', fr: 'Français', 'zh-CN': 'Chinois simplifié', 'zh-TW': 'Chinois traditionnel', ko: 'Coréen', ru: 'Russe', es: 'Espagnol', de: 'Allemand', it: 'Italien', pt: 'Portugais', en: 'Anglais' };
    return '<label class="rt-field"><span>Langue des noms d’origine</span><select id="rt-source">' + Object.keys(languages).map(function(code) { return '<option value="' + code + '"' + (runtime.prefs.source === code ? ' selected' : '') + '>' + languages[code] + '</option>'; }).join('') + '</select></label>';
}
var pendingTranslations = [], translationScope = 'selection', translationRun = 0, translationProgress = '';
function translationRecords() {
    var records = pendingTranslations;
    if (translationScope === 'category') records = runtime.list(tab);
    if (translationScope === 'all') { records = []; runtime.kinds.forEach(function(kind) { records = records.concat(runtime.list(kind)); }); }
    return records.filter(function(r) { return r.original.trim() && !runtime.alias(r); });
}
function renderTranslations() {
    var remaining = translationRecords().length;
    var scope = '<label class="rt-field"><span>Noms à traduire</span><select id="rt-translation-scope"><option value="selection">Sélection / page</option><option value="category">Toute la catégorie · ' + esc(labels[tab]) + '</option><option value="all">Tout le jeu</option></select></label>';
    $('.rt-modal-content').innerHTML = '<div class="rt-page"><label class="rt-checkbox"><input id="rt-english" type="checkbox"' + (runtime.prefs.english ? ' checked' : '') + '>Noms anglais</label>' + scope + sourceSelector() + '<p id="rt-translation-count">' + remaining + ' nom(s) restant(s)</p><div class="rt-actions">' + button(translationScope === 'all' ? 'Tout traduire' : 'Traduire', 'translate-start', 'rt-primary') + button('Arrêter', 'translate-stop') + '</div><p id="rt-translation-progress" role="status">' + esc(translationProgress) + '</p><div class="rt-divider"></div><h3>Dictionnaire · ' + Object.keys(runtime.prefs.aliases).length + '</h3><div class="rt-actions">' + button('Exporter', 'export-aliases') + button('Exporter les noms', 'export-names') + button('Supprimer', 'delete-aliases') + '</div><label class="rt-field rt-import"><span>Importer JSON</span><input id="rt-import" type="file" accept=".json,application/json"></label></div>';
    $('#rt-translation-scope').value = translationScope;
    $('#rt-translation-scope').disabled = translator.busy(); $('#rt-source').disabled = translator.busy();
    $('[data-action="translate-start"]').disabled = !remaining || translator.busy();
    $('[data-action="translate-stop"]').disabled = !translator.busy();
}
function renderHistory() {
    $('.rt-modal-content').innerHTML = '<div class="rt-page">' + button('Annuler', 'undo') + button('Rétablir', 'redo') + button('Créer un repère', 'baseline') + '<h2>Historique de cette session</h2>' + (runtime.log().length ? runtime.log().map(function(entry) { return '<div class="rt-log-entry"><span class="rt-muted rt-small">' + esc(entry.time) + ' · ' + (entry.reversible ? 'Modification simple' : 'Opération') + '</span><strong>' + esc(entry.label) + '</strong><code>' + esc(entry.before) + ' → ' + esc(entry.after) + '</code></div>'; }).join('') : empty('Aucune modification', '')) + '</div>';
}
function updateHistoryButtons() { if ($('[data-action="undo"]')) $('[data-action="undo"]').disabled = !runtime.canUndo(); if ($('[data-action="redo"]')) $('[data-action="redo"]').disabled = !runtime.canRedo(); }
function changed(message, actorChange) {
    dirty = true; updateHistoryButtons(); renderList(); renderDetail(); if (modalMode === 'party') renderParty();
    say(message + (actorChange ? ' · Pile d’annulation réinitialisée.' : ''));
}
function translateChoice(records) {
    if (!translator.busy()) {
        translationScope = 'selection'; translationProgress = '';
        pendingTranslations = records.filter(function(r) { return r.original.trim() && !runtime.alias(r); });
    }
    openModal('translations', 'Traduction'); renderTranslations();
}
function startTranslation() {
    if (translator.busy()) return;
    var batch = translationRecords();
    if (!batch.length) { say('Aucun nom restant à traduire.'); return; }
    var run = ++translationRun;
    translationProgress = '0 / ' + batch.length + ' noms traduits';
    translator.translate(batch, runtime.prefs.source, function(done, total) {
        if (run !== translationRun) return;
        translationProgress = done + ' / ' + total + ' noms traduits';
        if (opened && modalMode === 'translations') {
            $('#rt-translation-progress').textContent = translationProgress;
            say(translationProgress + (runtime.storageWarning() ? ' · Stockage indisponible : exportez le dictionnaire.' : ' · Enregistrés localement'));
        }
    }).then(function(count) {
        if (run !== translationRun) return;
        if (opened && modalMode === 'translations') { renderTranslations(); say(count + ' nom(s) traduit(s).' + (runtime.storageWarning() ? ' Stockage indisponible : exportez le dictionnaire.' : ' Enregistrés localement.')); }
    }).catch(function(e) {
        if (run !== translationRun) return;
        translationProgress = e.message;
        if (opened && modalMode === 'translations') { renderTranslations(); say(e.message, true); }
    });
    renderTranslations();
}
function download(name, data) {
    if (toolkitHost) { toolkitHost.exportJson(name,data);return; }
    var url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' }));
    var link = document.createElement('a'); link.href = url; link.download = name; document.body.appendChild(link); link.click(); link.remove();
    setTimeout(function() { URL.revokeObjectURL(url); }, 30000);
}
function importFile(file) {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) throw new Error('Fichier trop volumineux (5 Mo maximum).');
    var reader = new FileReader(), session = g.$gameVariables;
    reader.onload = function() { guarded(function() {
        if (g.$gameVariables !== session) throw new Error('La partie a changé. Relancez l’import.');
        var result = runtime.importAliases(JSON.parse(reader.result.replace(/^\uFEFF/, '')));
        if (opened && modalMode === 'translations') renderTranslations();
        say(result.imported + ' traduction(s) importée(s), ' + result.skipped + ' ignorée(s).' + (runtime.storageWarning() ? ' Exportez le dictionnaire : le stockage local est indisponible.' : ''));
    }); };
    reader.onerror = function() { say('Impossible de lire ce fichier.', true); };
    reader.readAsText(file);
}
function act(action, node) {
    if (toolboxAction(action, node)) return;
    if (action.indexOf('gear-') === 0) { gearAction(action.slice(5), node); return; }
    if (action === 'open-gear') {
        if (selected.kind === 'actors') openGear(selected.id, null);
        else openGear(Number($('#rt-actor-target').value), selected);
        return;
    }
    var r, id;
    if (action === 'modal-close' || action === 'modal-dismiss' || action === 'back-results') { closeModal(); return; }
    if (action === 'select') { selected = found[Number(node.getAttribute('data-index'))]; openModal('edit', 'Éditer · #' + selected.id); $('.rt-modal-content').innerHTML = '<div class="rt-detail"></div>'; renderDetail(); return; }
    if (action === 'clear-selection') { checked = {}; renderList(); return; }
    if (action === 'translate-selection') { translateChoice(picked().length ? picked() : found.slice(page*pageSize,(page+1)*pageSize)); return; }
    if (action === 'bulk-edit') { openModal('bulk', 'Modifier ' + picked().length + ' entrées'); $('.rt-modal-content').innerHTML = valueForm('', 'bulk'); updateValueInput(); return; }
    if (action === 'bulk-freeze' || action === 'bulk-unfreeze') { var count = runtime.freezeMany(picked(),action === 'bulk-freeze'); renderList(); say(count + (action === 'bulk-freeze' ? ' valeurs figées pour cette session.' : ' valeurs libérées.')); return; }
    if (/^(minus99|plus99|toggle-bool|freeze)$/.test(action)) {
        r = found[Number(node.getAttribute('data-index'))];
        if (action === 'freeze') { runtime.freezeMany([r],!runtime.isFrozen(r)); renderList(); say(runtime.isFrozen(r) ? 'Valeur figée pendant cette session.' : 'Valeur libérée.'); return; }
        var v = runtime.value(r), next;
        if (action === 'toggle-bool') next = !v;
        else { next = v + (action === 'minus99' ? -99 : 99); if (/^(items|weapons|armors)$/.test(r.kind)) next = Math.max(0,Math.min(toolkitHost ? 2000000000 : g.$gameParty.maxItems(r.data),next)); }
        runtime.setValue(r,next); changed('Valeur : ' + String(runtime.value(r))); return;
    }
    if (action === 'close') { closeToolkit(); return; }
    if (action === 'tab') { tab = node.getAttribute('data-tab'); page = 0; query = ''; filter = 'all'; selected = null; render(); return; }
    if (action === 'star') { r = found[Number(node.getAttribute('data-index'))]; runtime.prefs.favorites[r.key] = !runtime.prefs.favorites[r.key]; runtime.savePrefs(); renderNav(); renderList(); if (runtime.storageWarning()) say('Favori conservé en mémoire seulement : stockage local indisponible.', true); return; }
    if (action === 'prev' || action === 'next') { page += action === 'next' ? 1 : -1; renderList(); $('.rt-list').scrollTop = 0; $('[data-action="' + action + '"]').focus(); return; }
    if (action === 'baseline') { say(runtime.capture() + ' valeurs mémorisées. Reprenez le jeu, puis utilisez le filtre « Changé depuis le repère ».'); renderList(); return; }
    if (action === 'refresh') { var key = selected && selected.key; runtime.refresh(); selected = key ? runtime.list(selected.kind).filter(function(x) { return x.key === key; })[0] || null : null; render(); say('Données actualisées.'); return; }
    if (action === 'undo' || action === 'redo') { runtime[action](); changed(action === 'undo' ? 'Modification annulée.' : 'Modification rétablie.'); if (modalMode === 'history') renderHistory(); return; }
    if (action === 'translate-page') { translateChoice(found.slice(page * pageSize, (page + 1) * pageSize)); return; }
    if (action === 'translate-one') { translateChoice([selected]); return; }
    if (action === 'translate-start') { startTranslation(); return; }
    if (action === 'delete-aliases') { translationRun++; translator.cancel(); translationProgress = ''; var saved = runtime.clearAliases(); renderTranslations(); renderList(); say(saved ? 'Traductions supprimées.' : 'Suppression non enregistrée.', !saved); return; }
    if (action === 'translate-stop') { translationRun++; translator.cancel(); renderTranslations(); say('Traduction arrêtée.'); return; }
    if (action === 'export-aliases') { download('RPGMToolkit-translations-' + runtime.project + '.json', runtime.exportAliases()); say('Exporté.'); return; }
    if (action === 'export-names') {
        var entries = []; runtime.kinds.forEach(function(k) { runtime.list(k).forEach(function(x) { if (x.original) entries.push({ key: x.key, original: x.original, english: runtime.alias(x) }); }); });
        download('RPGMToolkit-names-' + runtime.project + '.json', { format: 'rpgm-toolkit-translations-v1', project: runtime.project, entries: entries }); say('Exporté.'); return;
    }
    if (toolkitHost && toolkitHost.action(action, node)) return;
    if (action === 'save-menu') {
        if (g.$gameParty.inBattle() || g.$gameMap.isEventRunning() || g.$gameMessage.isBusy() || !g.$gameSystem.isSaveEnabled()) throw new Error('La sauvegarde est indisponible pendant cet événement ou désactivée par le jeu.');
        closeToolkit(); g.SceneManager.push(g.Scene_Save); return;
    }
    if (!selected) throw new Error('Sélectionnez une entrée.');
    if (action === 'switch-on' || action === 'switch-off') { runtime.setValue(selected, action === 'switch-on'); changed('Interrupteur : ' + runtime.printable(runtime.value(selected)) + '.'); return; }
    if (/^(give-one|give-ten|take-one)$/.test(action)) { var delta = action === 'give-ten' ? 10 : (action === 'give-one' ? 1 : -1); runtime.setValue(selected, Math.max(0, Math.min(g.$gameParty.maxItems(selected.data), runtime.value(selected) + delta))); changed('Quantité actuelle : ' + runtime.value(selected) + '.'); return; }
    if (action === 'recover') { runtime.actorAction(selected.id, 'recover'); changed('Acteur soigné.', true); return; }
    if (action === 'unequip') { runtime.equip(selected.id, Number(node.getAttribute('data-slot')), null); changed('Équipement retiré.', true); return; }
    if (/^(learn|forget|add-state|remove-state)$/.test(action)) {
        id = Number($('#rt-actor-target').value);
        runtime.actorAction(id, { learn: 'learn', forget: 'forget', 'add-state': 'addState', 'remove-state': 'removeState' }[action], selected.id);
        changed('Commande appliquée. Consultez l’état actuel de l’acteur.', true);
    }
}
function submit(form) {
    if (toolboxSubmit(form)) return;
    if (form === 'bulk') { var count = runtime.setMany(picked(),readValueInput()); changed(count + ' entrées modifiées.'); closeModal(); return; }
    if (form === 'variable') {
        var next = readValueInput();
        runtime.setValue(selected, next); changed('Valeur actuelle : ' + runtime.printable(runtime.value(selected)) + '.');
    }
    if (form === 'quantity') { runtime.setValue(selected, $('#rt-quantity').value); changed('Quantité actuelle : ' + runtime.value(selected) + '.'); }
    if (form === 'gold') { runtime.gold($('#rt-gold').value); changed('Total actuel : ' + g.$gameParty.gold() + ' ' + g.$dataSystem.currencyUnit + '.'); }
    if (form === 'actor-stat') { runtime.actorAction(selected.id, $('#rt-stat').value, $('#rt-stat-value').value); changed('Statistique mise à jour.', true); }
    if (form === 'alias') { runtime.setAlias(selected, $('#rt-alias').value); renderList(); renderDetail(); $('#rt-alias').focus(); say(runtime.storageWarning() ? 'Nom gardé en mémoire. Exportez le dictionnaire pour le conserver.' : 'Nom anglais enregistré. Le nom d’origine est conservé.'); }
}
function initializeRuntime() {
    if (runtime) return;
    var storage;
    try { storage = toolkitHost && toolkitHost.preferenceStorage || g.localStorage; }
    catch (e) { storage = { getItem:function(){return null;}, setItem:function(){throw new Error('Stockage indisponible');} }; }
    runtime = createToolkitRuntime(g,storage,preferenceStore,function() { say('Échec de l’enregistrement des préférences du jeu.',true); });
    translator = createToolkitTranslator(runtime,g); portraitMode=createToolkitPortrait(g,runtime);
    hotkey = runtime.prefs.settings.hotkey || hotkey;
    pageSize = runtime.prefs.settings.pageSize || pageSize;
    if (root) applySettings();
}
function openToolkit(section) {
    if (opened) return true;
    if (!allowed()) return false;
    try {
        initializeRuntime();
        if (!gameTools) gameTools = toolkitHost ? toolkitHost.tools(runtime) : createToolkitTools(g, runtime);
        runtime.refresh(); selected = null; checked = {};
        buildRoot(); previousFocus = document.activeElement; openScene = g.SceneManager && g.SceneManager._scene;
        openVariables = toolkitHost ? toolkitHost.session : g.$gameVariables; opened = true; root.hidden = false; if (launch) launch.hidden = true;
        clearInput(); applySettings(); render(); showToolboxHome();
        say(runtime.storageWarning() ? 'Stockage local indisponible : exportez vos traductions pour les conserver.' : '');
        syncViewport(); $('.rt-panel').focus();
        if (section && shortcutModes().some(function(m){return m[0]===section;})) guarded(function(){toolboxAction('tool-'+section);});
        return true;
    } catch (e) { opened = false; if (root) root.hidden = true; clearInput(); if (g.console) g.console.error('RPGMToolkit: ' + e.message); return false; }
}
function refreshSceneWindows() {
    if (!dirty || !openScene) return;
    if (g.$gameMap) g.$gameMap.requestRefresh();
    if (g.$gamePlayer) g.$gamePlayer.refresh();
    if (g.$gameTemp && g.$gameTemp.requestBattleRefresh) g.$gameTemp.requestBattleRefresh();
    dirty = false;
}
function closeToolkit() {
    if (!opened) return;
    opened = false; closeModal(); clearTimeout(searchTimer); root.hidden = true;
    if (toolkitHost) toolkitHost.close();
    clearInput(); refreshSceneWindows();
    if (previousFocus && document.contains(previousFocus)) previousFocus.focus();
}
function toggleToolkit() { return opened ? closeToolkit() : openToolkit(); }
g.RPGMToolkit = { version: '1.12.0', open: openToolkit, close: closeToolkit, toggle: toggleToolkit, isOpen: function() { return opened; } };
var heldCloseKey = null;
g.addEventListener('keydown', function(event) {
    var key = event.key || ({ 117: 'F6', 118: 'F7', 121: 'F10', 27: 'Escape' }[event.keyCode]);
    if (heldCloseKey === key && event.repeat) { event.preventDefault(); event.stopImmediatePropagation(); return; }
    if (key === hotkey && !event.altKey && !event.ctrlKey && !event.metaKey) {
        if (opened || allowed()) { event.preventDefault(); event.stopImmediatePropagation(); heldCloseKey = key; if (!event.repeat) toggleToolkit(); } return;
    }
    if (!opened) return;
    if (key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); heldCloseKey = key; if (modalMode) closeModal(); else closeToolkit(); return; }
    if ((event.ctrlKey || event.metaKey) && (key === 'f' || key === 'F')) { event.preventDefault(); event.stopImmediatePropagation(); if (!modalMode && $('#rt-search')) $('#rt-search').focus(); return; }
    if (key === 'Tab') {
        var focusables = Array.prototype.slice.call((modalMode ? $('.rt-modal') : $('.rt-panel')).querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href],[role=scrollbar]')).filter(function(el) { return el.offsetWidth || el.offsetHeight; });
        var recall=$('.rt-bottom-close');if(recall&&!recall.hidden)focusables.push(recall);
        if (!focusables.length) return;
        var first = focusables[0], last = focusables[focusables.length - 1];
        if (event.shiftKey && (document.activeElement === first || focusables.indexOf(document.activeElement) < 0)) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && (document.activeElement === last || focusables.indexOf(document.activeElement) < 0)) { event.preventDefault(); first.focus(); }
    }
    if (!root.contains(event.target)) { event.stopImmediatePropagation(); event.preventDefault(); (modalMode ? $('.rt-modal-dialog') : $('.rt-panel')).focus(); }
}, true);
g.addEventListener('keyup', function(event) {
    if (heldCloseKey && event.key === heldCloseKey) { event.stopImmediatePropagation(); heldCloseKey = null; }
}, true);
g.addEventListener('focus', function() { if (opened) clearInput(); });
function mountLauncher(force) {
    if (toolkitHost) return;
    if ((force !== true && toolkitParams.ShowButton === 'false') || launch) return;
    buildRoot(); launch = document.createElement('button'); launch.className = 'rt-launch'; launch.type = 'button'; launch.textContent = 'Toolbox · ' + hotkey; launch.hidden = true;
    launch.setAttribute('aria-label', 'Ouvrir RPGM Toolkit (' + hotkey + ')');
    var stack=document.createElement('div'), list=document.createElement('div');
    stack.className='rt-launch-stack';list.className='rt-launch-shortcuts';
    stack.appendChild(launch);stack.appendChild(list);
    ['mousedown','mouseup','touchstart','touchend','pointerdown','pointerup'].forEach(function(type){stack.addEventListener(type,function(e){e.stopPropagation();},{passive:true});});
    stack.addEventListener('click',function(e){e.stopPropagation();var button=e.target.closest('button');if(button)openToolkit(button.getAttribute('data-launch-mode'));});
    document.body.appendChild(stack);
    if(runtime){refreshLauncherShortcuts();positionLauncher();}
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountLauncher); else mountLauncher();
if (g.SceneManager) {
var originalUpdateScene = g.SceneManager.updateScene;
g.SceneManager.updateScene = function() {
    if (!runtime && allowed()) initializeRuntime();
    if (opened && (this._scene !== openScene || g.$gameVariables !== openVariables || this.isSceneChanging())) closeToolkit();
    if (launch && runtime && launch._rtRevision !== runtime.prefs.revision) {
        launch._rtRevision=runtime.prefs.revision;refreshLauncherShortcuts();positionLauncher();
    }
    if (launch) { var hidden = opened || (runtime && !runtime.prefs.settings.showButton) || !allowed(); if (launch.hidden !== hidden) { launch.hidden = hidden; if(!hidden)positionLauncher(); } }
    if (portraitMode && portraitMode.tick(opened)) return;
    if (gameTools) gameTools.tick();
    if (runtime) runtime.enforceFrozen();
    if (!opened) { var result = originalUpdateScene.apply(this, arguments); if (gameTools) gameTools.tick(); if (runtime) runtime.enforceFrozen(); return result; }
};
}
if (toolkitHost) {
    toolkitHost.attach({ initialize:function(){initializeRuntime();toolkitHost.settings(runtime.prefs.settings);}, shortcutButtons:function(){return selectedShortcuts(runtime.prefs.settings).map(function(m){return {id:m[0],label:runtime.prefs.settings.language==='en'?translateToolkitText(m[1]):m[1]};});}, open:openToolkit, refresh:refreshWolfView, status:say, modal:openModal, content:function(html){$('.rt-modal-content').innerHTML=html;}, record:function(){return selected;}, edit:function(record){selected=record;openModal('edit','Édition');$('.rt-modal-content').innerHTML='<section class="rt-detail"></section>';renderDetail();}, runtime:function(){return runtime;}, history:function(){runtime.clearHistory();}, home:showToolboxHome, render:function(){runtime.refresh();renderNav();renderList();}, settings:renderSettings });
}
function refreshWolfView() {
    if (!opened) return;
    var list = $('.rt-list'), scroll = list.scrollTop;
    renderList(); list.scrollTop = scroll;
    if (modalMode !== 'edit' || !selected) return;
    var pending = $('[data-wolf-pending-value]');
    if (pending && runtime.editable(selected)) {
        pending.outerHTML = valueForm(runtime.value(selected), 'variable');
        restrictWolfValueType(selected); updateValueInput();
    } else if (!$('.rt-modal').contains(document.activeElement)) renderDetail();
}
function openFromInterpreter() { if (openToolkit() && this && this.setWaitMode) this.setWaitMode('rpgmToolkit'); }
if (g.PluginManager && g.PluginManager.registerCommand) { g.PluginManager.registerCommand('RPGMToolkit', 'Open', openFromInterpreter); g.PluginManager.registerCommand('RPGMToolkit', 'Close', closeToolkit); }
if (g.Game_Interpreter) {
    var previousPluginCommand = g.Game_Interpreter.prototype.pluginCommand;
    var previousUpdateWaitMode = g.Game_Interpreter.prototype.updateWaitMode;
    g.Game_Interpreter.prototype.updateWaitMode = function() {
        if (this._waitMode === 'rpgmToolkit') { if (opened) return true; this._waitMode = ''; return false; }
        return previousUpdateWaitMode ? previousUpdateWaitMode.apply(this, arguments) : false;
    };
    g.Game_Interpreter.prototype.pluginCommand = function(command, args) {
        if (previousPluginCommand) previousPluginCommand.apply(this, arguments);
        if (String(command).toLowerCase() === 'rpgmtoolkit') { if (String((args || [])[0]).toLowerCase() === 'close') closeToolkit(); else openFromInterpreter.call(this); }
    };
}

var toolboxHome = true, toolboxMapToken = 0, toolboxMap = null;
function fitToolboxModal() {
    if (!root || !opened || !modalMode) return;
    var modal = $('.rt-modal'), dialog = $('.rt-modal-dialog'), content = $('.rt-modal-content');
    var css = g.getComputedStyle(modal), available = root.clientHeight - parseFloat(css.paddingTop || 0) - parseFloat(css.paddingBottom || 0) - 4;
    dialog.style.maxHeight = Math.max(60, available) + 'px';
    content.style.maxHeight = Math.max(20, available - dialog.querySelector('header').offsetHeight - $('.rt-modal-status').offsetHeight - 2) + 'px';
}
function installToolboxUI() {
    var home = document.createElement('section'); home.className = 'rt-home';
    home.innerHTML = '<header class="rt-home-header">' + button('✕','tool-close','rt-close') + '<h1>Toolbox</h1><span class="rt-muted">Jeu en pause</span></header><nav class="rt-home-content" aria-label="Modes Toolbox"></nav>';
    $('.rt-panel').insertBefore(home, $('.rt-header'));
    if (toolkitHost) home.querySelector('.rt-muted').textContent = 'WOLF RPG · Winlator';
    home.querySelector('[data-action="tool-close"]').setAttribute('aria-label','Fermer le Toolkit');
    var line = $('.rt-search-line'); line.insertBefore($('[data-action="close"]'),line.firstChild);
    var back = document.createElement('button'); back.type = 'button'; back.textContent = '‹'; back.dataset.action = 'tool-home'; back.setAttribute('aria-label','Retour à Toolbox');
    line.insertBefore(back, $('.rt-search'));
    var header = $('.rt-modal-dialog > header'), modalBack = $('[data-action="modal-close"]');
    modalBack.textContent = '‹'; modalBack.setAttribute('aria-label','Retour au menu précédent');
    header.insertBefore(modalBack,header.firstChild);
    var close = document.createElement('button'); close.type = 'button'; close.textContent = '✕'; close.className = 'rt-close'; close.dataset.action = 'modal-dismiss'; close.setAttribute('aria-label','Fermer la fenêtre'); header.insertBefore(close,header.firstChild);
    root.addEventListener('change', function(event) {
        guarded(function() {
            gearInput(event);
            if (event.target.id === 'rt-tool-actor' || event.target.id === 'rt-tool-param') updateToolValues();
            if (event.target.id === 'rt-tool-map') loadToolMap();
        });
    });
    root.addEventListener('input', function(event) {
        gearInput(event);
        if (event.target.id === 'rt-map-query') { renderToolMaps(event.target.value); loadToolMap(); }
    });
    if (g.MutationObserver) new g.MutationObserver(fitToolboxModal).observe($('.rt-modal'),{childList:true,subtree:true,characterData:true});
}
function toolboxModes() {
    var entries = [
        ['editors','Éditeurs','Variables, objets, armes, armures…'],
        ['equipment','Équipements','Armes et armures par personnage'],
        ['translations','Traductions','Noms anglais · tout traduire et reprendre'],
        ['god','Godmode','HP au maximum · protection contre K.O.'],
        ['noclip','No Clip','Traverser les obstacles de la carte'],
        ['resources','HP / MP','Alliés et ennemis'],
        ['stats','Stats','Niveau, expérience et bonus permanents'],
        ['teleport','Téléportation','Choisir une carte et une position'],
        ['party','Partie','Argent et sauvegarde'],
        ['history','Historique','Annuler ou rétablir une modification'],
        ['settings','Paramètres','Langue, affichage et raccourcis']
    ];
    return toolkitHost ? toolkitHost.modes(entries) : entries;
}
function shortcutModes() {
    return toolboxModes().filter(function(e) { return e[0] !== 'god' && e[0] !== 'noclip'; });
}
function selectedShortcuts(settings) {
    var modes = shortcutModes();
    return settings.shortcuts.map(function(id) { return modes.filter(function(e) { return e[0] === id; })[0]; }).filter(Boolean);
}
function showToolboxHome() {
    closeModal(); toolboxHome = true; root.classList.add('rt-home-open');
    var state = gameTools.state();
    var entries = toolboxModes();
    $('.rt-home-content').innerHTML = entries.map(function(e) {
        var toggle = e[0] === 'god' || e[0] === 'noclip';
        return '<button type="button" data-action="tool-'+e[0]+'"'+(toggle ? ' role="switch" aria-checked="'+state[e[0]]+'" aria-label="'+e[1]+'"' : '')+'><strong>'+e[1]+'</strong><span>'+e[2]+'</span>'+(toggle ? '<b class="rt-toggle-track" aria-hidden="true"></b>' : '<b aria-hidden="true">›</b>')+'</button>';
    }).join('');
    $('.rt-panel').focus();
}
function toolActorSelector(all) {
    var options = (all ? '<option value="all">Toute l’équipe</option>' : '') + gameTools.members().map(function(a) { return '<option value="'+a.actorId()+'">'+esc(a.name())+'</option>'; }).join('');
    if (all && gameTools.enemies().length) options += '<optgroup label="Ennemis"><option value="enemies">Tous les ennemis</option>'+gameTools.enemies().map(function(a,i){return '<option value="enemy:'+i+'">'+(i+1)+' · '+esc(a.name())+'</option>';}).join('')+'</optgroup>';
    return '<label class="rt-field"><span>Cible</span><select id="rt-tool-actor">'+options+'</select></label>';
}
function quickActions(param) {
    return '<div class="rt-actions rt-stat-quick">'+[['zero','0'],['add','+1000'],['subtract','−1000']].map(function(a){return '<button type="button" data-action="tool-quick" data-param="'+param+'" data-adjust="'+a[0]+'">'+a[1]+'</button>';}).join('')+'</div>';
}
function toolPage(mode) {
    var titles = {resources:'HP / MP',stats:'Stats',teleport:'Téléportation'};
    openModal(mode,titles[mode]); var html = '';
    if (mode === 'resources') html = '<form data-form="tool-resources">'+toolActorSelector(true)+'<p id="rt-tool-summary" class="rt-muted"></p>'+field('HP','rt-tool-hp',0,'number','min="0" step="1" required')+quickActions('hp')+field('MP','rt-tool-mp',0,'number','min="0" step="1" required')+quickActions('mp')+field('TP','rt-tool-tp',0,'number','min="0" step="1" required')+'<div class="rt-actions"><button type="submit" class="rt-primary">Appliquer</button>'+button('Tout restaurer','tool-heal')+'</div></form>';
    if (mode === 'stats') html = '<form data-form="tool-stats">'+toolActorSelector(false)+'<label class="rt-field"><span>Statistique</span><select id="rt-tool-param"><option value="level">Niveau</option><option value="exp">Expérience totale</option>'+['HP max','MP max','Attaque','Défense','Attaque magique','Défense magique','Agilité','Chance'].map(function(n,i){return '<option value="'+i+'">Bonus · '+n+'</option>';}).join('')+'</select></label><p id="rt-tool-summary" class="rt-muted"></p>'+field('Valeur','rt-tool-value',0,'number','step="1" required')+quickActions('stat')+'<button type="submit" class="rt-primary">Appliquer</button></form>';
    if (mode === 'teleport') html = '<label class="rt-toggle"><span>Safe Teleport</span><input type="checkbox" role="switch" data-setting="safeTeleport"'+(runtime.prefs.settings.safeTeleport?' checked':'')+'><span class="rt-toggle-track" aria-hidden="true"></span></label><form data-form="tool-save-place">'+field('Nom de l’emplacement','rt-place-name','','text','maxlength="80" required')+'<button type="submit">Enregistrer l’emplacement actuel</button></form><div id="rt-places"></div><form data-form="tool-teleport">'+field('Rechercher une carte · nom ou ID','rt-map-query','','search','autocomplete="off"')+'<label class="rt-field"><span>Carte</span><select id="rt-tool-map"></select></label><p id="rt-map-summary" role="status"></p><div class="rt-coordinate-fields">'+field('X','rt-map-x',0,'number','min="0" step="1" required')+field('Y','rt-map-y',0,'number','min="0" step="1" required')+'</div><label class="rt-field"><span>Direction</span><select id="rt-map-direction"><option value="0">Conserver</option><option value="2">Bas</option><option value="4">Gauche</option><option value="6">Droite</option><option value="8">Haut</option></select></label><button id="rt-map-go" type="submit" class="rt-primary" disabled>Se téléporter</button></form>';
    $('.rt-modal-content').innerHTML = html;
    if (mode === 'resources' || mode === 'stats') updateToolValues();
    if (mode === 'teleport') { renderPlaces(); renderToolMaps(''); $('#rt-tool-map').value = String(g.$gameMap.mapId()); if (!$('#rt-tool-map').value) $('#rt-tool-map').selectedIndex = 0; loadToolMap(); }
}
function renderPlaces() {
    var last=gameTools.travel.last(), places=gameTools.travel.places();
    function row(p,index,label) { return '<div class="rt-place-row"><button type="button" data-action="tool-place-go" data-place="'+index+'"><span data-game-text>'+esc(label||p.name)+'</span><small>#'+p.mapId+' · '+p.x+', '+p.y+'</small></button>'+(index==='last'?'':'<button type="button" data-action="tool-place-delete" data-place="'+index+'" aria-label="Supprimer">×</button>')+'</div>'; }
    $('#rt-places').innerHTML=(last?row(last,'last',runtime.prefs.settings.language==='en'?'Last location':'Dernier emplacement'):'')+places.map(function(p,i){return row(p,i);}).join('');
}
function visitPlace(index) {
    var p=index==='last'?gameTools.travel.last():gameTools.travel.places()[Number(index)], token=++toolboxMapToken;
    if(!p)return;
    say('Lecture de la carte…');
    gameTools.loadMap(p.mapId).then(function(map){
        if(!opened||modalMode!=='teleport'||token!==toolboxMapToken)return;
        guarded(function(){gameTools.teleport(map,p.x,p.y,p.direction);closeToolkit();});
    }).catch(function(e){if(opened&&modalMode==='teleport'&&token===toolboxMapToken)say(e.message,true);});
}
function updateToolValues() {
    var id = $('#rt-tool-actor').value, actors = modalMode === 'resources' ? gameTools.resourceTargets(id) : gameTools.members().filter(function(a){return String(a.actorId()) === id;}), a = actors[0];
    if (!a) { $('#rt-tool-summary').textContent = 'Aucun acteur dans l’équipe.'; return; }
    if (modalMode === 'resources') {
        var maxHp = Math.min.apply(null,actors.map(function(a){return a.mhp;})), maxMp = Math.min.apply(null,actors.map(function(a){return a.mmp;})), maxTp = Math.min.apply(null,actors.map(function(a){return a.maxTp();}));
        $('#rt-tool-hp').max = maxHp; $('#rt-tool-mp').max = maxMp; $('#rt-tool-tp').max = maxTp;
        $('#rt-tool-hp').value = Math.min(a.hp,maxHp); $('#rt-tool-mp').value = Math.min(a.mp,maxMp); $('#rt-tool-tp').value = Math.min(a.tp,maxTp);
        $('#rt-tool-summary').textContent = actors.length > 1 ? actors.length+' cibles' : 'HP '+a.hp+'/'+a.mhp+' · MP '+a.mp+'/'+a.mmp;
    } else {
        var param = $('#rt-tool-param').value;
        $('#rt-tool-value').min = param === 'level' ? 1 : param === 'exp' ? 0 : -999999;
        $('#rt-tool-value').max = param === 'level' ? a.maxLevel() : param === 'exp' ? 999999999 : 999999;
        $('#rt-tool-value').value = param === 'level' ? a.level : param === 'exp' ? a.currentExp() : a._paramPlus[Number(param)] || 0;
        $('#rt-tool-summary').textContent = param === 'level' || param === 'exp' ? '' : 'Total : '+a.param(Number(param));
    }
}
function renderToolMaps(query) { $('#rt-tool-map').innerHTML = gameTools.maps(query).map(function(m){return '<option value="'+m.id+'">#'+m.id+' · '+esc(m.name)+'</option>';}).join(''); }
function loadToolMap() {
    var token = ++toolboxMapToken; toolboxMap = null; $('#rt-map-go').disabled = true;
    var id = $('#rt-tool-map').value;
    $('#rt-map-summary').textContent = id ? 'Lecture de la carte…' : 'Aucune carte. Affinez la recherche (200 résultats maximum).';
    if (!id) return;
    gameTools.loadMap(id).then(function(map) {
        if (!opened || modalMode !== 'teleport' || token !== toolboxMapToken) return;
        toolboxMap = map; $('#rt-map-summary').textContent = map.width+' × '+map.height+' cases';
        $('#rt-map-x').max = map.width-1; $('#rt-map-y').max = map.height-1;
        $('#rt-map-x').value = map.id === g.$gameMap.mapId() ? g.$gamePlayer.x : 0;
        $('#rt-map-y').value = map.id === g.$gameMap.mapId() ? g.$gamePlayer.y : 0;
        $('#rt-map-go').disabled = false;
    }).catch(function(e){if (opened && modalMode === 'teleport' && token === toolboxMapToken) say(e.message,true);});
}
function toolboxAction(action, node) {
    if (action.indexOf('tool-') !== 0) return false;
    var mode = action.slice(5);
    if (toolkitHost && toolkitHost.toolAction(mode, node)) return true;
    if (mode === 'close') closeToolkit();
    else if (mode === 'god' || mode === 'noclip') { if (mode === 'god') gameTools.setGod(!gameTools.state().god); else gameTools.setNoclip(!gameTools.state().noclip); node.setAttribute('aria-checked', String(gameTools.state()[mode])); }
    else if (mode === 'home') showToolboxHome();
    else if (mode === 'equipment') openGear(null, null);
    else if (mode === 'editors') { toolboxHome = false; root.classList.remove('rt-home-open'); render(); $('.rt-panel').focus(); }
    else if (mode === 'place-go') visitPlace(node.getAttribute('data-place'));
    else if (mode === 'place-delete') { gameTools.travel.forget(Number(node.getAttribute('data-place'))); renderPlaces(); }
    else if (mode === 'settings') renderSettings();
    else if (mode === 'quick') { var param=node.getAttribute('data-param'), adjust=node.getAttribute('data-adjust'), target=$('#rt-tool-actor').value; if (param === 'stat') gameTools.adjustStat(target,$('#rt-tool-param').value,adjust); else gameTools.adjustResource(target,param,adjust); dirty=true; updateToolValues(); }
    else if (mode === 'translations') { if (!translator.busy()) { translationScope = 'all'; pendingTranslations = []; } openModal('translations','Traductions'); renderTranslations(); }
    else if (mode === 'party') { openModal('party','Partie'); renderParty(); }
    else if (mode === 'history') { openModal('history','Historique'); renderHistory(); }
    else if (mode === 'heal') { gameTools.resources($('#rt-tool-actor').value,0,0,0,true); dirty=true;updateToolValues();say('HP, MP et TP restaurés.'); }
    else toolPage(mode);
    return true;
}
function toolboxSubmit(form) {
    if (toolkitHost && toolkitHost.submit(form)) return true;
    if(form==='tool-save-place'){gameTools.travel.remember($('#rt-place-name').value);$('#rt-place-name').value='';renderPlaces();say(runtime.storageWarning()?'Échec de l’enregistrement des préférences du jeu.':'Emplacement enregistré.',runtime.storageWarning());return true;}
    if (form === 'tool-resources') { gameTools.resources($('#rt-tool-actor').value,$('#rt-tool-hp').value,$('#rt-tool-mp').value,$('#rt-tool-tp').value,false); dirty=true;updateToolValues();say('Ressources mises à jour.');return true; }
    if (form === 'tool-stats') { gameTools.stat($('#rt-tool-actor').value,$('#rt-tool-param').value,$('#rt-tool-value').value);dirty=true;updateToolValues();say('Statistique mise à jour.');return true; }
    if (form === 'tool-teleport') { gameTools.teleport(toolboxMap,$('#rt-map-x').value,$('#rt-map-y').value,$('#rt-map-direction').value);closeToolkit();return true; }
    return false;
}

})(window);
