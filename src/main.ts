import './styles/app.css';
import './styles/compiler.css';
import {createApplicationBootstrap} from './compiler/browser/applicationBootstrap';
import {createNativeCompilerHandoffHost} from './compiler/browser/compilerNativeEnvironment';
import {createCompilerResultSender} from './compiler/browser/compilerResultSender';
import {CHARACTER_SCALAR_DEFINITIONS} from './app/scalars/scalarDefinitions.generated';

if(CHARACTER_SCALAR_DEFINITIONS.length===0)throw Error('Generated scalar definition registry is empty.');
const root=document.querySelector<HTMLElement>('#app');
if(!root)throw Error('App root element #app was not found.');
const bootstrap=createApplicationBootstrap({
  url:window.location.href,host:window,
  async startMain(signal){
    const [{createAppManagers},{createAppShell}]=await Promise.all([import('./app/createAppManagers'),import('./app/createAppShell')]);
    signal.throwIfAborted();
    const managers=await createAppManagers({signal});
    signal.throwIfAborted();
    createAppShell(root,{managers});
    return ()=>managers.compilerCoordinator.dispose();
  },
  async startCompiler(requestId,signal){
    const [{createCompilerRuntime},{createCompilerPage}]=await Promise.all([import('./compiler/browser/createCompilerRuntime'),import('./compiler/browser/compilerPage')]);
    signal.throwIfAborted();
    if(requestId!==null&&!window.opener)throw Error('The source import window application connection is missing. Reopen it from Settings.');
    const handoff=requestId&&window.opener ? createCompilerResultSender({host:createNativeCompilerHandoffHost(),opener:window.opener,requestId}) : undefined;
    const runtime=createCompilerRuntime(handoff?{sender:handoff}:{});
    const page=createCompilerPage({root,runtime,host:window,clock:performance});
    return ()=>page.dispose();
  },
  showError(message){root.textContent=message;},
});
void bootstrap.start();
if(import.meta.hot)import.meta.hot.dispose(()=>bootstrap.dispose());
