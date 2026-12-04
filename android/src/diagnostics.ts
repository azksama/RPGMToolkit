import {version} from '../package.json';
import type {State} from './types';

const reasons = {
  RGSS_ROW_ARRAY: ['La section RGSS ne contient pas une entrée de script.', 'Vérifier le fichier de scripts de cette édition.'],
  RGSS_ROW_NAME: ['Le champ du nom de la section RGSS a un type illisible.', 'Vérifier cette section dans le fichier de scripts.'],
  RGSS_ROW_BODY: ['Le champ du code compressé de la section RGSS est absent ou illisible.', 'Vérifier cette section dans le fichier de scripts.'],
  RGSS_FORMAT: ['Le format des scripts RGSS est illisible ou non pris en charge.', 'Vérifier le fichier de scripts ou l’archive RGSS d’origine.'],
  RGSS_EMPTY: ['Aucune section RGSS ne contient de script lisible.', 'Vérifier le fichier déclaré dans Game.ini.'],
  RGSS_PATH: ['Game.ini ne désigne pas un fichier de scripts utilisable.', 'Vérifier la ligne Scripts dans Game.ini.'],
  SYSTEM_DATA: ['Le fichier de configuration du jeu contient du JSON illisible.', 'Vérifier data/System.json dans une copie complète du jeu.'],
  RGSS_DATA: ['Le fichier de scripts ou l’archive RGSS est tronqué ou endommagé.', 'Restaurer le fichier de scripts depuis une copie du jeu.'],
  REGISTRY: ['La liste des plugins est illisible.', 'Vérifier la déclaration de $plugins dans js/plugins.js.'],
  PROTECTED: ['Les données WOLF sont dans une archive protégée.', 'Sélectionner une édition contenant Data/BasicData décompressé.'],
  WOLF_FORMAT: ['Le format des données WOLF est illisible ou non pris en charge.', 'Vérifier les fichiers de Data/BasicData.'],
  ENGINE: ['Le moteur est absent, ambigu ou non pris en charge.', 'Sélectionner le dossier racine d’un jeu compatible.'],
  MISSING: ['Un fichier ou un dossier requis est absent.', 'Vérifier que le jeu est entièrement extrait.'],
  LOCKED: ['Le stockage refuse la lecture ou l’écriture.', 'Sélectionner à nouveau le dossier et autoriser son accès dans Android.'],
  SPACE: ['Le stockage disponible est insuffisant.', 'Libérer de la place sur le support de destination.'],
  SIZE: ['Un fichier ou une archive dépasse la limite de traitement.', 'Pour un ZIP, essayer le dossier extrait.'],
  ZIP: ['L’archive ZIP est endommagée, chiffrée ou contient des entrées non prises en charge.', 'Vérifier le ZIP ou sélectionner le dossier extrait.'],
  ZIP_MULTIPLE: ['Le ZIP contient plusieurs jeux.', 'Extraire les jeux puis analyser leur dossier parent.'],
  CONFLICT: ['Des entrées en double ou des fichiers en conflit empêchent l’installation.', 'Vérifier l’installation existante et les doublons.'],
  CHANGED: ['Les fichiers ont changé depuis l’analyse.', 'Fermer le jeu, actualiser la liste et réessayer.'],
  RECOVERY: ['Une opération précédente nécessite une restauration.', 'Rouvrir le dossier et choisir Restaurer.'],
  BACKUP: ['La copie de secours est manquante ou illisible.', 'Retrouver la copie de secours correspondant à cette installation.'],
  VERIFY: ['La vérification des fichiers écrits a échoué.', 'Vérifier le stockage et relancer l’analyse.'],
  SCAN_LIMIT: ['La recherche a atteint sa limite de taille ou de profondeur.', 'Analyser séparément les dossiers restants.'],
  NO_GAME: ['Aucun moteur compatible détecté dans la sélection.', 'Sélectionner la racine du jeu ou son dossier parent.'],
  NO_MOD: ['Le mod demandé est absent ou incompatible.', 'Sélectionner le mod inclus ou vérifier le ZIP du mod.'],
  UNKNOWN: ['L’opération a échoué sans cause reconnue.', 'Relancer l’analyse puis conserver ce code si l’échec se répète.'],
} as const;
type Code = keyof typeof reasons;
const rules: [RegExp, Code][] = [
  [/restaur.{0,32}(?:d’abord|requise|incomplète|interrompue)|opération.{0,24}interrompue/i,'RECOVERY'],
  [/copie.{0,30}(?:absente|introuvable)|secours.{0,25}(?:absent|invalide)/i,'BACKUP'],
  [/no space left|enospc|espace insuffisant/i,'SPACE'],
  [/lecture seule|(?:accès|lecture|écriture|création|suppression).{0,26}(?:refus|impossible)|permission|securityexception|access denied|eacces|non accessible|inaccessible|sélectionnez le dossier à nouveau/i,'LOCKED'],
  [/limite d’analyse|profondeur maximale|500 jeux maximum/i,'SCAN_LIMIT'],
  [/aucun jeu|aucun moteur/i,'NO_GAME'], [/plusieurs jeux/i,'ZIP_MULTIPLE'],
  [/protégée|basicdata.{0,16}décompress/i,'PROTECTED'],
  [/aucune section de script/i,'RGSS_EMPTY'],
  [/chemin.{0,20}scripts|scripts absent de game.ini|extension de scripts/i,'RGSS_PATH'],
  [/trop (?:volumineu|grand)|dépasse|maximum length|size limit/i,'SIZE'],
  [/doublon|en double|plusieurs (?:scripts|entrées|archives|fichiers)|déjà utilisé|casse différente/i,'CONFLICT'],
  [/changé depuis|modifiés depuis/i,'CHANGED'], [/vérification|incorrects?\b/i,'VERIFY'],
  [/system\.json illisible/i,'SYSTEM_DATA'],
  [/(?:marshal|script|rgss).{0,30}tronqu|script toolkit illisible/i,'RGSS_DATA'],
  [/marshal|scripts tronqués|après les scripts|tableau de scripts|script toolkit non utf|archive rgss (?:tronquée|non reconnue)/i,'RGSS_FORMAT'],
  [/liste de plugins (?:illisible|modifiée)|format de plugins\.js|entrée de plugins\.js|paramètres de plugins/i,'REGISTRY'],
  [/moteur|2000\/2003|version mv/i,'ENGINE'],
  [/mod (?:n’est pas installé|absent)|zip doit contenir exactement|ressemble pas à un plugin/i,'NO_MOD'],
  [/requis absent|absent|manquant|not found|no such file/i,'MISSING'],
  [/zip (?:refusé|non reconnu|chiffré)|archive (?:illisible|chiffrée|endommagée)|liens et fichiers spéciaux/i,'ZIP'], [/wolf/i,'WOLF_FORMAT'], [/mod embarqué|mod importé|ressemble pas à un plugin/i,'NO_MOD'],
];
const stages = {scan:'Analyse', install:'Installation', update:'Mise à jour', remove:'Désinstallation', restore:'Restauration', export:'Export du ZIP', mod:'Import du mod', open:'Ouverture de Toolbox'} as const;
type Stage = keyof typeof stages;
type Source = 'Dossier' | 'ZIP';
const engines = ['XP','VX','VX Ace','MV','MZ','RGSS','WOLF'] as const;
const files = ['Game.ini','js/plugins.js','js/main.js','data/System.json','Data/BasicData/CommonEvent.dat','Data/BasicData/Game.dat','Data/BasicData/CDataBase.dat','Data/BasicData/SysDatabase.dat',
  ...['rpg','rmmz'].flatMap(prefix=>['core','managers','objects','scenes','sprites','windows'].map(part=>'js/'+prefix+'_'+part+'.js'))];
export type Problem = {code:Code;stage:Stage;source:Source;engine?:string;file?:string;row?:number;time:number};
const key = 'rpgm-install-diagnostics-v1';
export const MAX_PROBLEMS = 100;
const has = (obj:object,k:unknown) => typeof k==='string' && Object.prototype.hasOwnProperty.call(obj,k);

// Only catalog entries and bounded numbers cross the report/storage boundary.
function checked(input:Partial<Problem>): Problem|null {
  if(!input || !has(reasons,input.code)||!has(stages,input.stage)||!['Dossier','ZIP'].includes(input.source!)||!Number.isSafeInteger(input.time)||input.time! < 0||input.time! > 8640000000000000)return null;
  const record:Problem={code:input.code!,stage:input.stage!,source:input.source!,time:input.time!};
  if(engines.some(e=>e===input.engine))record.engine=input.engine;
  if(files.includes(input.file!))record.file=input.file;
  if(input.code!.startsWith('RGSS_ROW_')&&Number.isInteger(input.row)&&input.row!>0&&input.row!<=50000)record.row=input.row;
  return record;
}

export function problem(input:unknown, stage:Stage, source:Source, engine?:string):Problem {
  const message=typeof input==='string'?input:input instanceof Error?input.message:'';
  const section=/\b(RGSS_ROW_(?:ARRAY|NAME|BODY))#(\d{1,5})\b/.exec(message);
  const code=section?section[1] as Code:rules.find(([match])=>match.test(message))?.[1]||'UNKNOWN';
  const lower=message.toLowerCase();
  const file=files.find(f=>lower.includes(f.toLowerCase())) || (code==='SYSTEM_DATA'?'data/System.json':undefined) || files.find(f=>code==='MISSING' && lower.startsWith(f.split('/').pop()!.toLowerCase()+' absent'));
  return checked({code,stage,source,engine:engine || (code.startsWith('RGSS')?'RGSS':code==='PROTECTED'||code==='WOLF_FORMAT'?'WOLF':undefined),row:section?Number(section[2]):undefined,file,time:Date.now()})!;
}
export function cause(p:Problem) {
  return reasons[p.code][0]+(p.row?' Entrée n° '+p.row+'.':'')+(p.file?' Fichier attendu · '+p.file:'');
}
export function report(items:Problem[]) {
  return ['RPGM Toolkit '+version+' · Diagnostic d’installation',...items.map(checked).filter((p):p is Problem=>p!==null).map((p,i)=>
    ['#'+(i+1)+' · '+stages[p.stage]+' · '+p.source+(p.engine?' · '+p.engine:''),
     new Date(p.time).toISOString()+' · '+p.code,cause(p),reasons[p.code][1]].join('\n'))].join('\n\n');
}
export function loadProblems():Problem[] {
  try {const records=JSON.parse(localStorage.getItem(key)||'[]');return Array.isArray(records)?records.slice(0,MAX_PROBLEMS).map(checked).filter((p):p is Problem=>p!==null):[];} catch{return [];}
}
export function saveProblems(records:Problem[]) {
  try {localStorage.setItem(key,JSON.stringify(records.map(checked).filter(Boolean).slice(0,MAX_PROBLEMS)));} catch{}
}
export function folderProblem(g:State['games'][number],stage:Stage=g.errorStage||'scan') {
  return problem(g.error||(g.plan==='recover'?'Restauration requise':''),stage,'Dossier',g.engine||g.game?.engine);
}
export function context(command:string,args:Record<string,unknown>,state:State):[Stage,Source,string?] {
  const source=command.includes('folder')?'Dossier':command==='open_wolf'?'Dossier':'ZIP';
  const stage=command==='apply_mod'||command==='apply_folders'?args.uninstall?'remove':(command==='apply_mod'&&state.game?.status==='installed')?'update':'install':
    command.startsWith('recover')?'restore':command==='export_result'?'export':command==='select_mod'?'mod':command==='open_wolf'?'open':'scan';
  return [stage,source,command==='select_game'||command==='scan_folders'||command==='select_mod'?undefined:source==='ZIP'?state.game?.engine:state.games.find(g=>g.token===args.token)?.engine];
}
export function collect(command:string,args:Record<string,unknown>,next:State,prev:State):Problem[] {
  const fresh:Problem[]=[];
  if(command==='scan_folders'||command==='refresh_folders'){
    for(const g of next.games){
      if(!g.error && g.plan!=='recover' && g.plan!=='blocked')continue;
      if(command==='scan_folders' && Array.isArray(next.scannedTokens) && !next.scannedTokens.includes(g.token))continue;
      fresh.push(folderProblem(g));
    }
    next.scanWarnings.forEach(w=>fresh.push(problem(w,'scan','Dossier')));
  }else if(command==='apply_folders' && Array.isArray(args.tokens)){
    const picked=new Set(args.tokens),plans=new Map(prev.games.map(g=>[g.token,g.plan]));
    for(const g of next.games)if(picked.has(g.token)&&g.result==='failed')fresh.push(folderProblem(g,args.uninstall?'remove':plans.get(g.token)==='update'?'update':'install'));
  }else if(command==='select_game' && next.game?.recoveryNeeded)fresh.push(problem('Restauration requise','scan','ZIP',next.game.engine));
  return fresh;
}
