const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const {fixture} = require('./runtime-fixture.cjs');
const source = name => fs.readFileSync(path.join(__dirname,'../src',name),'utf8');
const storeSource = source('preferences.js'), travelSource = source('travel.js');

function launch({directory, config, slot, legacy, game='Test', mz, failDisk=false}={}) {
    const {g,storage} = fixture();
    g.$dataSystem.gameTitle = game;
    g.$gamePlayer.x = 4; g.$gamePlayer.y = 7;
    if (legacy) storage.setItem(legacy[0],legacy[1]);
    let committed=config;
    g.StorageManager = {};
    if (directory) {
        g.StorageManager.localFileDirectoryPath=()=>directory;
        g.require=name=>name==='fs' && failDisk ? {...fs,renameSync(){throw Error('read only');}} : require(name);
    }
    if (mz) g.StorageManager.saveObject=mz;
    g.ConfigManager={
        bgmVolume:80,
        applyData(data){this.bgmVolume=data.bgmVolume;},
        makeData(){return {bgmVolume:this.bgmVolume};},
        save(){
            const data=this.makeData();
            if (mz) { g.StorageManager.saveObject('config',data); return; }
            committed=JSON.parse(JSON.stringify(data));
        }
    };
    g.DataManager.makeSaveContents=()=>({gold:120});
    g.DataManager.extractSaveContents=()=>{};
    vm.runInContext(storeSource+'\n'+travelSource,g);
    const store=g.createToolkitPreferenceStore(g);
    g.ConfigManager.applyData(config || {bgmVolume:80});
    if (slot) g.DataManager.extractSaveContents(slot);
    const r=g.createToolkitRuntime(g,storage,store);
    return {r,g,travel:g.createToolkitTravel(g,r),v:r.list('variables')[0],config:()=>committed};
}
function choose(run) {
    run.r.setAlias(run.v,'Progress');
    run.travel.remember('Port');
    run.r.prefs.settings.language='en';
    run.r.prefs.favorites[run.v.key]=true;
    run.r.savePrefs();
}
function check(run) {
    assert.equal(run.r.alias(run.v),'Progress');
    assert.equal(run.travel.places()[0].name,'Port');
    assert.equal(run.travel.places()[0].mapId,3);
    assert.equal(run.r.prefs.settings.language,'en');
    assert.equal(run.r.prefs.favorites[run.v.key],true);
}
test('native save directory survives a fresh launcher, restores last location, and isolates games',t=>{
    const directory=fs.mkdtempSync(path.join(os.tmpdir(),'toolkit-preferences-'));
    t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
    const initial=launch({directory});
    choose(initial);
    initial.r.prefs.settings.safeTeleport=false;
    initial.g.$gamePlayer.reserveTransfer=()=>{};
    initial.g.$gamePlayer.isTransferring=()=>false;
    initial.travel.teleport({id:3},6,8,2);
    initial.g.$gamePlayer.x=6; initial.g.$gamePlayer.y=8; initial.travel.tick();
    const restart=launch({directory});
    check(restart);
    assert.equal(restart.travel.last().x,4);
    assert.equal(restart.travel.last().y,7);
    assert.equal(launch({directory,game:'Other'}).r.prefs.travel.places.length,0);
    assert.equal(fs.readdirSync(directory).filter(n=>n.endsWith('.json')).length,1);
});
test('engine options and game saves restore choices without an origin cache or a writable native directory',t=>{
    const directory=fs.mkdtempSync(path.join(os.tmpdir(),'toolkit-readonly-'));
    t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
    const first=launch({directory,failDisk:true});
    choose(first);
    const config=first.config(), oldSlot=first.g.DataManager.makeSaveContents();
    assert.equal(config.bgmVolume,80);
    assert.equal(oldSlot.gold,120);
    check(launch({config}));
    check(launch({slot:oldSlot}));
    const next=launch({config});
    next.r.clearAliases(); next.travel.forget(0);
    next.g.DataManager.extractSaveContents(oldSlot);
    assert.equal(next.r.alias(next.v),'');
    assert.equal(next.travel.places().length,0);
    const final=launch({config:next.config(),slot:oldSlot});
    assert.equal(final.r.alias(final.v),'');
    assert.equal(final.travel.places().length,0);
    assert.equal(launch({config,slot:oldSlot,game:'Other'}).r.alias(next.v),'');
});
test('existing 1.11 local preferences migrate before the user edits again',()=>{
    const old=fixture();
    old.r.setAlias(old.r.list('variables')[0],'Legacy');
    const [key,json]=[...old.disk][0], legacy=JSON.parse(json);
    delete legacy.revision;
    const migrated=launch({legacy:[key,JSON.stringify(legacy)]});
    const restart=launch({config:migrated.config()});
    assert.equal(restart.r.alias(restart.v),'Legacy');
    assert.equal(restart.r.value(restart.v),0);
});
test('MZ writes the latest group after an in-flight config save, and retries after I/O failure',async()=>{
    const pending=[];
    const run=launch({mz:(name,data)=>new Promise((resolve,reject)=>pending.push({name,data,resolve,reject}))});
    choose(run);
    assert.equal(pending.length,1);
    pending[0].reject(Error('I/O'));
    await new Promise(setImmediate);
    assert.equal(pending.length,2);
    pending[1].resolve();
    await new Promise(setImmediate);
    assert.equal(run.r.storageWarning(),false);
    check(launch({config:pending[1].data}));
});
