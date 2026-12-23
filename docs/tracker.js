const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const storeKey = 'summer-research-index:2027:v1';
const format = 'research-index-2027';
const stages = ['Considering','Drafting','Preparing','Checking eligibility','Monitoring opening','Ready','Intro requested','On hold','Contacted','Part I submitted','Submitted','Accepted','Declined','Closed'];
const outcomes = ['Awaiting response','Accepted','Not accepted','Other decision'];
const terminal = ['Submitted','Accepted','Declined','Closed'];
const seed = new Set(['P01','P02','P03','P05','P10','P14','C07']);
const documents = [
  ['cv','Academic CV','Education, research experience and publications.'],
  ['intro','Research introduction','A short description of your research question and methods.'],
  ['draft','Programme-specific statement','A project idea tailored to the host or school.'],
  ['transcript','University transcript','Academic record and grading scale.'],
  ['reference','Recommendation letter','Referee, submission route and due date.'],
  ['english','English proficiency evidence','A test score or an alternative accepted by the host.']
];
const cutoffs = {S01:'2027-01-06T12:00:00Z',C07:'2027-01-08T00:00:00Z',P14:'2027-01-29T22:59:00Z',P10:'2027-01-31T21:59:00Z',P02:'2027-02-08T03:00:00Z',P13:'2027-02-11T22:59:00Z'};
const clocks = {S01:'12:00 UK time',C07:'09:00 JST',P14:'23:59 CET',P10:'23:59 Finnish time',P02:'12:00 JST',P13:'23:59 CET'};
const dateFmt = new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'short',timeZone:'UTC'});
const dateText = date => date ? dateFmt.format(new Date(date+'T12:00:00Z')) : 'Open timing';
const emptyState = () => ({format,version:1,entries:{},materials:{},milestone:{name:'',date:'',status:'Awaiting response'}});
let catalogue = [], validIds = new Set(), state = emptyState(), scope = 'all', view = 'index', noticeTimer;
const dialog = $('#dialog'), body = $('#dialog-content');
let categories = [], selectedCategory = '';
function el(tag, text, cls) {
  const node = document.createElement(tag);
  if(text !== undefined && text !== null) node.textContent = text;
  if(cls) node.className = cls;
  return node;
}
function button(text, cls, action) {
  const b=el('button',text,cls); b.type='button'; b.addEventListener('click',action); return b;
}
function label(text, input) { const l=el('label',text,'field'); l.append(input); return l; }
function select(options,value) { const s=el('select'); options.forEach(v=>s.add(new Option(v,v))); s.value=value; return s; }
function textField(type,value,max) { const i=el('input');i.type=type;i.value=value;if(max)i.maxLength=max;return i; }
function savedEntry(o, s=state) {
  return s.entries[o.id] ?? {status:o.defaultStage || 'Considering',shortlisted:seed.has(o.id),notes:'',needsAction:false,nextAction:'',done:'',waitingFor:''};
}
function deadlineOpen(o) {
  if (!o.deadline) return true;
  return cutoffs[o.id] ? Date.parse(cutoffs[o.id]) > Date.now() : o.deadline >= new Date().toLocaleDateString('sv-SE');
}
function untouched(o, record) {
  return ['Considering','Drafting','Preparing','Checking eligibility','Ready'].includes(record.status)
    && !record.done.trim() && !record.waitingFor.trim() && deadlineOpen(o);
}
// Keep inferred flags out of storage. A bookmark or an export must not make one permanent.
function entry(o, s=state) {
  const saved = savedEntry(o,s);
  if (saved.needsAction || saved.actionDismissed || !untouched(o,saved)) return saved;
  return {...saved, needsAction:true, automatic:true};
}
function validate(s) {
  const object=v=>v && typeof v==='object' && !Array.isArray(v);
  const validDate=d=>typeof d==='string' && (d==='' || (/^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d+'T00:00:00Z').toISOString().startsWith(d)));
  if(!object(s)||s.format!==format||s.version!==1||!object(s.entries)||!object(s.materials)||!object(s.milestone)) throw Error('Choose a Research Index workspace backup.');
  const clean=emptyState();
  for(const [key,v] of Object.entries(s.entries)) {
    if(!validIds.has(key)||!object(v)||!stages.includes(v.status)||typeof v.shortlisted!=='boolean'||typeof v.notes!=='string'||v.notes.length>6000) throw Error('This backup contains an invalid application entry.');
    // Backups created before the flag was added have neither of these fields.
    const {needsAction = false, nextAction = '', actionDismissed = false} = v;
    if(typeof actionDismissed !== 'boolean' || typeof needsAction !== 'boolean' || typeof nextAction !== 'string' || nextAction.length > 160)
      throw Error('This backup contains an invalid action flag.');
    const {done = '', waitingFor = ''} = v;
    if ([done,waitingFor].some(value => typeof value !== 'string' || value.length > 1500))
      throw Error('This backup contains invalid progress text.');
    clean.entries[key]={status:v.status,shortlisted:v.shortlisted,notes:v.notes,needsAction,nextAction,done,waitingFor};
    if (actionDismissed && !needsAction) clean.entries[key].actionDismissed=true;
  }
  for(const [key,ready] of Object.entries(s.materials)) {
    if(!documents.some(d=>d[0]===key)||typeof ready!=='boolean') throw Error('This backup contains an invalid material.');
    clean.materials[key]=ready;
  }
  const m=s.milestone;
  if(typeof m.name!=='string'||m.name.length>120||!validDate(m.date)||!outcomes.includes(m.status)) throw Error('This backup contains an invalid milestone.');
  clean.milestone={name:m.name,date:m.date,status:m.status}; return clean;
}
function read() {const raw=localStorage.getItem(storeKey);return raw?validate(JSON.parse(raw)):emptyState();}
function notify(text){const n=$('#notice');n.textContent=text;n.classList.add('show');clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>n.classList.remove('show'),3500);}
function write(update) {
  try {
    const next=read();update(next);const clean=validate(next);
    localStorage.setItem(storeKey,JSON.stringify(clean));state=clean;render();return true;
  }catch(e){notify('Could not save. '+e.message);return false;}
}
function linkTo(url,text) {const a=el('a',text);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;}
function showDialog(kind,title) {
  body.replaceChildren();$('#dialog-kind').textContent=kind;dialog.setAttribute('aria-label',title);body.append(el('h2',title));
  if(!dialog.open)dialog.showModal();
}
function section(title,text){if(!text)return;body.append(el('h3',title),el('p',text));}
function dayLine(o){return o.deadline?dateText(o.deadline)+' '+o.deadline.slice(0,4)+(clocks[o.id]?' · '+clocks[o.id]:''):'Host or call dependent';}
function locationText(o) {
  if (!o.city && !o.country) return 'Location to be announced';
  return [o.city || 'City to be announced', o.country].filter(Boolean).join(', ');
}
function title(o) { return o.host ? o.name + ' · ' + o.host : o.name; }
function openProgramme(o) {
  showDialog('Programme record',title(o));
  body.append(el('p',locationText(o)+' / '+o.label,'record-meta'));
  const facts=el('dl',null,'facts');
  for(const [k,v] of [['Category',o.category],['Research area',o.researchArea],['Listing',o.sourceGroup],['Apply by',dayLine(o)],['Duration',o.duration],['Visit window',o.period]]){facts.append(el('dt',k),el('dd',v));}body.append(facts);
  const initial=savedEntry(o), f=el('form'), stage=select(stages,initial.status), shortlist=textField('checkbox',''), notes=el('textarea');
  shortlist.checked=initial.shortlisted;notes.value=initial.notes;notes.maxLength=6000;notes.rows=3;
  const check=el('label',null,'checkline');check.append(shortlist,document.createTextNode('On my shortlist'));
  const pair=el('div',null,'pair');pair.append(label('Application stage',stage),check);
  const flag = textField('checkbox','');
  flag.checked = entry(o).needsAction;
  const flagLabel = el('label',null,'checkline action-check');
  flagLabel.append(flag, 'Needs action');
  const nextAction = textField('text', initial.nextAction, 160);
  nextAction.placeholder = 'What do you need to do?';
  const task = label('My next step (optional)', nextAction);
  task.id = 'action-detail';
  task.hidden = !flag.checked;
  flag.setAttribute('aria-controls',task.id);
  const reason = el('small','Flagged automatically until you record progress. Uncheck to dismiss.');
  const submit=el('button','Save changes','solid');submit.type='submit';
  const done = el('textarea'), waitingFor = el('textarea');
  done.value = initial.done;
  waitingFor.value = initial.waitingFor;
  done.name = 'done';
  waitingFor.name = 'waitingFor';
  done.placeholder = 'Dates, messages, documents or confirmations';
  waitingFor.placeholder = 'Whose reply or which event is still pending?';
  for (const input of [done,waitingFor]) {input.maxLength=1500;input.rows=3;}
  notes.name='notes';
  let manual = initial.needsAction || !!initial.nextAction;
  let dismissed = !!initial.actionDismissed;
  const progress = () => ({status:stage.value, done:done.value.trim(), waitingFor:waitingFor.value.trim()});
  function updateFlag() {
    const automatic = !manual && !dismissed && untouched(o,progress());
    flag.checked = manual || automatic;
    reason.hidden = !automatic;
    task.hidden = !flag.checked;
  }
  flag.onchange = () => { manual=flag.checked; dismissed=!flag.checked; updateFlag(); };
  nextAction.oninput = () => { manual=!!nextAction.value.trim() || initial.needsAction; updateFlag(); };
  stage.onchange = done.oninput = waitingFor.oninput = updateFlag;
  updateFlag();
  f.append(pair,label('Done',done),label('Waiting for',waitingFor),flagLabel,reason,task,label('My notes',notes),submit);
  f.onsubmit=e=>{e.preventDefault();if(write(s=>{
    if(JSON.stringify(savedEntry(o,s))!==JSON.stringify(initial))throw Error('This programme changed in another tab. Reopen it first.');
    s.entries[o.id]={...progress(),shortlisted:shortlist.checked,notes:notes.value,
      needsAction:manual,nextAction:manual ? nextAction.value.trim() : ''};
    if (dismissed && untouched(o,progress())) s.entries[o.id].actionDismissed=true;
  })){dialog.close();notify('Application saved.')}};
  body.append(f);section('Research fit',o.fit);section('Funding and accommodation',o.funding);section('Eligibility',o.eligibility);section('Call timing',o.timing);section('Programme guidance',o.action);
  const links=el('div',null,'sources');o.links.forEach(l=>links.append(linkTo(l.url,l.label)));body.append(links);
}
function editMilestone(){
  showDialog('Submission plan','Edit milestone');
  const initial={...state.milestone},f=el('form'),name=textField('text',initial.name,120),date=textField('date',initial.date),status=select(outcomes,initial.status);
  name.placeholder='Decision or event';const save=el('button','Save milestone','solid');save.type='submit';
  f.append(label('Milestone name',name),label('Expected date',date),label('Response',status),save);
  f.onsubmit=e=>{e.preventDefault();if(write(s=>{
    if(JSON.stringify(s.milestone)!==JSON.stringify(initial))throw Error('The milestone changed. Reopen it first.');
    s.milestone={name:name.value.trim(),date:date.value,status:status.value};
  })){dialog.close();notify('Milestone saved.')}};body.append(f);
}
function workspace(){
  showDialog('Browser storage','Workspace');
  body.append(el('p','Your shortlist, stages, progress, flags, notes and milestone are stored in this browser. Export a backup to move them to another device.'));
  const exportB=button('Export workspace','solid',()=>{
    try {const url=URL.createObjectURL(new Blob([JSON.stringify(read(),null,2)],{type:'application/json'}));const a=el('a');a.href=url;a.download='research-index-workspace.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);}catch(e){notify(e.message)}
  });body.append(exportB,el('h3','Import workspace'),el('p','Choose a backup to preview. Restoring it replaces the workspace in this browser.'));
  const file=textField('file','');file.accept='.json,application/json';const preview=el('div',null,'import-preview');preview.setAttribute('aria-live','polite');body.append(label('Backup file',file),preview);
  file.onchange=async()=>{preview.replaceChildren();const f=file.files?.[0];if(!f)return;
    try{if(f.size>1024*1024)throw Error('The file is too large.');const candidate=validate(JSON.parse(await f.text()));
      const count=catalogue.filter(o=>entry(o,candidate).shortlisted).length;
      const flagged=catalogue.filter(o=>entry(o,candidate).needsAction).length;
      preview.append(el('p',count+' shortlisted · '+flagged+' flagged · '+(candidate.milestone.name||'No milestone')),button('Restore this backup','solid',()=>{
        try{localStorage.setItem(storeKey,JSON.stringify(candidate));state=candidate;$('#load-error').hidden=true;render();dialog.close();notify('Workspace restored.');}
        catch(e){preview.replaceChildren(el('p','Could not restore. '+e.message));}
      }));
    }catch(e){preview.textContent='Could not import. '+e.message;}
  };
}
function ordered(list) {return [...list].sort((a,b)=>(a.deadline||'9999').localeCompare(b.deadline||'9999') || title(a).localeCompare(title(b)));}
function indexRow(o) {
  const current = entry(o);
  const row = el('tr', null, 'index-record');
  const programme = el('td', null, 'programme-cell');
  const details = el('small', null, 'sub');
  details.append(el('span', locationText(o), 'location'), ' · ' + o.label);
  const open = button(o.name, 'programme', () => openProgramme(o));
  if (o.host) open.append(el('span', o.host, 'host'));
  programme.append(open, details);
  if (view === 'progress') {
    const summary = el('div', current.status, 'progress-status');
    if(o.deadline) summary.append(' · Apply by ' + dateText(o.deadline));
    programme.append(summary);
  }
  if (current.needsAction) {
    const action = button(current.nextAction || (current.automatic ? 'Review opportunity' : 'Needs action'), 'action-flag', () => openProgramme(o));
    action.setAttribute('aria-label', 'Needs action for ' + title(o) + (current.nextAction ? '. ' + current.nextAction : ''));
    programme.append(action);
  }

  const research = el('td', o.researchArea, 'research-area');
  const stage = el('td', current.status, 'stage');
  const deadline = el('td', dateText(o.deadline), 'due');
  const bookmark = el('td', null, 'bookmark-cell');
  const star = button(current.shortlisted ? '★' : '☆', 'star', () => write(s => {
    const latest = savedEntry(o, s);
    s.entries[o.id] = {...latest, shortlisted: !latest.shortlisted};
  }));
  star.setAttribute('aria-label', current.shortlisted ? 'Remove ' + title(o) + ' from shortlist' : 'Shortlist ' + title(o));
  star.setAttribute('aria-pressed', String(current.shortlisted));
  bookmark.append(star);
  if (view === 'progress') {
    const missing = current.automatic ? 'Not started in this browser.' :
      current.actionDismissed ? 'Review dismissed.' : 'No progress details saved here.';
    const done = el('td', current.done.trim() || missing, 'progress-done');
    const waitingFor = el('td', current.waitingFor || 'No wait recorded.', 'progress-wait');
    row.append(programme,done,waitingFor,bookmark);
  } else row.append(programme, research, stage, deadline, bookmark);
  return row;
}
// Only the filter choices go in the URL. Action text stays in the workspace.
function setFilterParam(key,value) {
  const url = new URL(location.href);
  if(value) url.searchParams.set(key,value);
  else url.searchParams.delete(key);
  history.replaceState(history.state,'',url);
  updateList();
}
function setupActionFilter() {
  const toggle = $('#actions-only');
  toggle.setAttribute('aria-pressed',String(new URL(location.href).searchParams.get('action') === '1'));
  toggle.onclick = () => {
    const active = toggle.getAttribute('aria-pressed') !== 'true';
    toggle.setAttribute('aria-pressed',String(active));
    setFilterParam('action', active ? '1' : '');
  };
}
function setupCountries() {
  const select = $('#country');
  const countries = [...new Set(catalogue.map(o => o.country).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'en'));
  for (const country of countries) select.add(new Option(country, country));
  const url = new URL(location.href);
  const requested = url.searchParams.get('country');
  select.value = countries.includes(requested) ? requested : '';
  select.onchange = () => setFilterParam('country',select.value);
}
function searchText(value) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}
function updateList() {
  const query = searchText($('#search').value.trim());
  const country = $('#country').value;
  const stage = $('#filter').value;
  const matches = ordered(catalogue.filter(o => {
    if (country && o.country !== country) return false;
    const record = entry(o);
    const current = record.status;
    if (stage === 'Remaining') {
      if (terminal.includes(current) || ['Contacted', 'Part I submitted'].includes(current)) return false;
    } else if (stage !== 'All stages' && current !== stage) return false;
    const searchable = [o.sourceGroup, o.name, o.fullName, o.host, o.city, o.country, o.type, o.category, o.researchArea, o.fit, record.done, record.waitingFor, record.nextAction];
    return searchText(searchable.join(' ')).includes(query);
  }));
  const inCategory = matches.filter(o => !selectedCategory || o.category === selectedCategory);
  const flagged = inCategory.filter(o => entry(o).needsAction);
  const filtered = $('#actions-only').getAttribute('aria-pressed') === 'true' ? flagged : inCategory;
  const shortlisted = filtered.filter(o => entry(o).shortlisted);
  const visible = scope === 'short' ? shortlisted : filtered;
  $('#action-count').textContent = scope === 'short'
    ? flagged.filter(o => entry(o).shortlisted).length : flagged.length;
  $('#total-count').textContent = filtered.length;
  $('#short-count').textContent = shortlisted.length;
  $('#tally').textContent = visible.length + (visible.length === 1 ? ' record' : ' records');

  const table = $('#opportunity-table');
  const groups = document.createDocumentFragment();
  for (const category of categories) {
    const records = visible.filter(o => o.category === category);
    if (!records.length) continue;
    const group = el('tbody');
    group.setAttribute('aria-label', category);
    const heading = el('th', category);
    heading.scope = 'rowgroup';
    heading.colSpan = view === 'progress' ? 4 : 5;
    const count = el('span', String(records.length), 'group-count');
    heading.append(count);
    const headerRow = el('tr', null, 'category-heading');
    headerRow.append(heading);
    group.append(headerRow, ...records.map(indexRow));
    groups.append(group);
  }
  for (const group of Array.from(table.tBodies)) group.remove();
  table.append(groups);
  $('#empty').hidden = visible.length > 0;
}
function setupCategories() {
  const preferred = ['Research visits', 'Research internships', 'Summer schools', 'Research schools', 'Workshops & forums'];
  const available = new Set(catalogue.map(o => o.category));
  categories = [...preferred.filter(c => available.has(c)), ...[...available].filter(c => !preferred.includes(c)).sort()];
  const controls = $('.category-filter');
  for (const category of categories) {
    const option = el('button', category);
    option.type = 'button';
    option.dataset.category = category;
    option.setAttribute('aria-pressed', 'false');
    controls.append(option);
  }
  controls.addEventListener('click', event => {
    const option = event.target.closest('button[data-category]');
    if (!option) return;
    selectedCategory = option.dataset.category;
    for (const b of controls.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === option));
    updateList();
  });
}
function deadlineRow(o,compact){
  const b=button('','deadline-row',()=>openProgramme(o));b.append(el('time',dateText(o.deadline)),el('span',title(o)));if(!compact)b.append(el('small',dayLine(o)));return b;
}
function render(){
  const short=catalogue.filter(o=>entry(o).shortlisted), fixed=ordered(short.filter(o=>o.deadline));
  const upcoming=fixed.filter(o=>!terminal.includes(entry(o).status)&&deadlineOpen(o));
  const missing = catalogue.filter(o => !state.entries[o.id]?.done.trim() && !state.entries[o.id]?.waitingFor.trim()).length;
  $('#workspace-info').hidden = missing === 0;
  $('#workspace-coverage').textContent = missing === catalogue.length
    ? 'No progress saved in this browser.'
    : missing + (missing === 1 ? ' record has' : ' records have') + ' no progress details in this browser.';
  const first=upcoming[0];
  const next=$('#next-date');next.disabled=!first;next.textContent=first?dateText(first.deadline):'—';next.onclick=first?()=>openProgramme(first):null;$('#next-name').textContent=first?title(first):'No upcoming deadlines';
  const m=state.milestone;$('#milestone-name').textContent=m.name||'Set a milestone';$('#milestone-detail').textContent=m.name?[m.date?dateText(m.date)+' '+m.date.slice(0,4):'',m.status].filter(Boolean).join(' / '):'Plan around a decision or result.';
  $('#milestone-rule').textContent=m.name?(m.status==='Awaiting response'?'Prepare now and hold later-deadline submissions until the response arrives.':'Refresh your materials with the outcome before submitting.'):'';
  $('#rail-deadlines').replaceChildren(...(upcoming.length?upcoming.slice(0,3).map(o=>deadlineRow(o,true)):[el('p','No upcoming shortlist deadlines.')]));
  const other=short.filter(o=>!o.deadline);const dr=$('#deadline-rows');dr.replaceChildren(...fixed.map(o=>deadlineRow(o,false)));if(!fixed.length)dr.append(el('p','Add a programme with a fixed deadline to your shortlist.'));
  if(other.length){dr.append(el('h3','Host or call dependent'));other.forEach(o=>dr.append(button(title(o),'rolling',()=>openProgramme(o))));}
  const nodes=documents.map(([key,name,desc])=>{const l=el('label',null,'material'),i=textField('checkbox','');i.checked=!!state.materials[key];i.onchange=()=>{const value=i.checked;if(!write(s=>{s.materials[key]=value}))i.checked=!value;};const div=el('div');div.append(el('strong',name),el('small',desc,'sub'));l.append(i,div);return l;});
  $('#materials').replaceChildren(...nodes);$('#material-count').textContent=documents.filter(d=>state.materials[d[0]]).length+' / '+documents.length+' READY';
  for(const b of $$('[data-scope]'))b.setAttribute('aria-pressed',String(scope===b.dataset.scope));
  navigate();
}
function navigate(){
  const route=location.hash.slice(1);
  view=['progress','deadlines','materials'].includes(route)?route:'index';
  const progress=view==='progress';
  const panel=progress?'index':view;
  for(const v of ['index','deadlines','materials'])$('#'+v+'-view').hidden=v!==panel;
  $('#index-columns').hidden=progress;
  $('#progress-columns').hidden=!progress;
  $('#opportunity-table').classList.toggle('progress-table',progress);
  $('#list-title').textContent=progress?'Application progress':'Opportunity index';
  updateList();
  for(const a of $$('nav a')){if(a.hash==='#'+view)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');}
}
async function init(){
  const res=await fetch('./catalogue.json?v=7');if(!res.ok)throw Error('Could not load the catalogue.');catalogue=await res.json();validIds=new Set(catalogue.map(o=>o.id));
  try {state=read()}catch{$('#load-error').textContent='Browser storage is unavailable or the saved workspace could not be read. Open Workspace to restore a backup.';$('#load-error').hidden=false;}
  setupCountries();
  setupActionFilter();
  setupCategories();
  stages.forEach(s=>$('#filter').add(new Option(s,s)));
  const filter = $('#filter');
  const stage = new URL(location.href).searchParams.get('stage');
  filter.value = (stage === 'Remaining' || stages.includes(stage)) ? stage : 'All stages';
  filter.onchange = () => setFilterParam('stage', filter.value === 'All stages' ? '' : filter.value);
  const query = new URL(location.href).searchParams.get('q');
  if (query) $('#search').value = query;
  $('#search').oninput = () => setFilterParam('q','');
  $('#restore-workspace').onclick = workspace;
  for(const b of $$('[data-scope]'))b.onclick=()=>{scope=b.dataset.scope;render()};
  $('#workspace-open').onclick=workspace;$('#milestone-open').onclick=editMilestone;$('#dialog-close').onclick=()=>dialog.close();
  dialog.onclick=e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}};
  window.addEventListener('hashchange',navigate);
  window.addEventListener('storage',e=>{if(e.key===storeKey||e.key===null){try{state=read();render()}catch{notify('Could not load the latest workspace.')}}});
  render();setInterval(()=>{if(!document.hidden)render()},60000);
}
init().catch(e=>{$('#load-error').textContent=e.message+' Reload to try again.';$('#load-error').hidden=false;});
