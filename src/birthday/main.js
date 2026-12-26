import {App} from '../App.js';import {UI} from '../ui/UI.js';import {BirthdayPrototype} from './Prototype.js';
const ui=new UI(),app=new App();const stages=[];window.__prototypeLoad={stages,started:performance.now()};
try{await app.init((p,text,until)=>{stages.push({p,text,ms:performance.now()});ui.setLoading(p,text,until)});const birthday=new BirthdayPrototype(app);window.__birthday=birthday;await birthday.init();ui.setLoading(1,'独立样板准备好了');await ui.hideLoader();window.__prototypeLoad.ready=performance.now();app.start()}catch(e){console.error(e);ui.setLoadingError('独立样板启动失败：'+e.message)}
