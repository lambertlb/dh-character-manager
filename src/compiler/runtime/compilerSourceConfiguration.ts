import type {
  CompilerSourceConfiguration, CompilerSourceConfigurationOptions,
  CompilerSourceConfigurationState, CompilerWebSource,
} from '../contracts/browser';

export function canonicalSourceUrl(value:string):string {
  const url=new URL(value);
  if (!['http:','https:'].includes(url.protocol)) throw Error('Source URL must use HTTP or HTTPS');
  if (url.username || url.password || value.includes('#')) throw Error('Source URL cannot contain credentials or a fragment');
  return url.href;
}
function closedFields(value:object,keys:readonly string[]):void {
  const prototype=Object.getPrototypeOf(value);
  if(prototype!==Object.prototype&&prototype!==null)throw Error('Invalid configuration prototype');
  if(Reflect.ownKeys(value).length!==keys.length||keys.some(key=>!Object.hasOwn(value,key)))throw Error('Invalid configuration fields');
}
function sourceId(value:unknown):string {
  if (typeof value!=='string' || !/^[a-f0-9]{32}$/u.test(value)) throw Error('Invalid source ID');
  return value;
}
function source(value:unknown):CompilerWebSource {
  if (!value || typeof value!=='object' || Array.isArray(value)) throw Error('Invalid source');
  closedFields(value,['id','url']);
  if (!('id' in value)) throw Error('Missing source ID');
  if (!('url' in value) || typeof value.url!=='string') throw Error('Invalid source URL');
  const url=canonicalSourceUrl(value.url);
  if(url!==value.url)throw Error('Expected canonical serialized source URL');
  return Object.freeze({id:sourceId(value.id),url});
}
function configuration(values:readonly unknown[]):CompilerSourceConfiguration {
  const sources=Array.from(values,source);
  if (new Set(sources.map(item=>item.id)).size!==sources.length) throw Error('Duplicate source ID');
  if (new Set(sources.map(item=>item.url)).size!==sources.length) throw Error('Duplicate source URL');
  return Object.freeze({schemaVersion:1,sources:Object.freeze(sources)});
}
export function readCompilerSourceConfiguration(value:unknown):CompilerSourceConfiguration {
  if (!value || typeof value!=='object' || Array.isArray(value)) throw Error('Invalid source configuration');
  closedFields(value,['schemaVersion','sources']);
  if (!('schemaVersion' in value) || value.schemaVersion!==1) throw Error('Invalid configuration version');
  if (!('sources' in value) || !Array.isArray(value.sources)) throw Error('Invalid configuration sources');
  return configuration(value.sources);
}
function storedConfiguration(raw:string):CompilerSourceConfiguration {
  return readCompilerSourceConfiguration(JSON.parse(raw));
}
/** Private configuration helper; Session remains the public state/command owner. */
export class CompilerSourceConfigurationStore {
  readonly #options:CompilerSourceConfigurationOptions;
  #configuration:CompilerSourceConfiguration;
  #issue:CompilerSourceConfigurationState['issue']=null;
  #warning=false;
  #storage:CompilerSourceConfigurationOptions['storage'];

  constructor(options:CompilerSourceConfigurationOptions) {
    if (!options.key.trim()) throw Error('Missing source configuration key');
    this.#options=Object.freeze({...options,initialSources:Object.freeze([...options.initialSources])});
    this.#storage=options.storage;
    this.#configuration=configuration([]);
    this.#initialize();
  }
  #initialize():void {
    let raw:string|null=null;
    try { raw=this.#storage?.getItem(this.#options.key)??null; }
    catch { this.#storage=null; }
    if (!this.#storage) { this.#issue='unavailable';this.#warning=true; }
    if (raw!==null) { this.#restore(raw);return; }
    this.#configuration=configuration(this.#options.initialSources.map(url=>this.#newSource(url)));
    this.#persist();
  }
  #restore(raw:string):void {
    try { this.#configuration=storedConfiguration(raw); }
    catch { this.#issue='malformed'; }
  }
  #newSource(url:string):CompilerWebSource {
    const normalized=canonicalSourceUrl(url);
    return source({id:this.#options.createId(),url:normalized});
  }
  #persist():void {
    if (!this.#storage) return;
    try {
      this.#storage.setItem(this.#options.key,JSON.stringify(this.#configuration));
      this.#warning=false;this.#issue=null;
    } catch { this.#warning=true; }
  }
  #commit(values:readonly CompilerWebSource[]):void {
    this.#configuration=configuration(values);
    if (this.#issue==='malformed') this.#issue=null;
    this.#persist();
  }
  getState():CompilerSourceConfigurationState {
    const statuses=this.#configuration.sources.map(item=>Object.freeze({sourceId:item.id,name:item.url,format:null,status:'configured' as const}));
    return Object.freeze({configuration:this.#configuration,issue:this.#issue,persistenceWarning:this.#warning,statuses:Object.freeze(statuses)});
  }
  add(url:string):void { this.#commit([...this.#configuration.sources,this.#newSource(url)]); }
  edit(id:string,url:string):boolean {
    this.#require(id);
    const replacement=source({id,url:canonicalSourceUrl(url)});
    if (this.#configuration.sources.some(item=>item.id===id&&item.url===replacement.url)) return false;
    this.#commit(this.#configuration.sources.map(item=>item.id===id?replacement:item));
    return true;
  }
  remove(id:string):void {
    this.#require(id);
    this.#commit(this.#configuration.sources.filter(item=>item.id!==id));
  }
  #require(id:string):void {
    if (!this.#configuration.sources.some(item=>item.id===id)) throw Error('Unknown source ID');
  }
}
