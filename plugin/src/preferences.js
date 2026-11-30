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
