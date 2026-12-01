import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const source=fs.readFileSync('src/index.tsx','utf8');
const body=source.slice(source.indexOf('const patchAppMenuCreation ='),source.indexOf('const patchShowContextMenu ='));
function patch(obj,key,handler,after,options={}){const original=obj[key];obj[key]=function(...args){if(!after)handler.call(this,args);let ret=original.apply(this,args);const result=after?handler.call(this,args,ret):ret;if(options.singleShot)obj[key]=original;return result};return {unpatch(){obj[key]=original}}}
class Manager {CreateContextMenuInstance(element){return element}GetVisibleMenus(){return []}}
class AppMenu {constructor(props){this.props=props;Object.defineProperty(this,'render',{configurable:true,writable:true,value:()=>({items:[]})})}GetTargetApps(){}BuildManageSubmenu(){}}
const calls=[];
const context={findModuleByExport:()=>({Manager}),beforePatch:(obj,key,handler,options)=>patch(obj,key,handler,false,options),afterPatch:(obj,key,handler,options)=>patch(obj,key,handler,true,options),extractAppId:v=>v||null,patchMenuItems:(tree,id)=>{calls.push(id);tree.items.push(id)},console};
vm.createContext(context);
vm.runInContext(ts.transpile(body+'\nglobalThis.cleanup=patchAppMenuCreation();',{target:ts.ScriptTarget.ES2022}),context);
const element={type:()=>({type:AppMenu,props:{overview:{appid:42}}}),props:{overview:{appid:42}}};
new Manager().CreateContextMenuInstance(element);
const rendered=element.type();const instance=new rendered.type(rendered.props);
assert.deepEqual(instance.render().items,[42]);
assert.deepEqual(calls,[42]);
const rerendered=element.type();assert.deepEqual(new rerendered.type(rerendered.props).render().items,[42]);
const unrelated={type:()=>({type:AppMenu}),props:{}};const originalType=unrelated.type;new Manager().CreateContextMenuInstance(unrelated);assert.equal(unrelated.type,originalType);
context.cleanup();assert.deepEqual(instance.render().items,[]);assert.equal(element.type().type,AppMenu);
console.log('Beta menu hook: app identity, instance-bound render, unrelated menus, and cleanup passed');
