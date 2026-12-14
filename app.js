(() => {
  const baseFoods = window.MASTER_FOOD_LIST || [];
  const customKey = 'cabasan_custom_foods_v1';
  const planKey = 'cabasan_daily_plans_v1';
  const customFoods = JSON.parse(localStorage.getItem(customKey) || '[]');
  let foods = [...baseFoods, ...customFoods];
  let plans = JSON.parse(localStorage.getItem(planKey) || '{}');
  let ocrMatches = [];

  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];
  const today = new Date();
  const isoDate = (date) => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
  let selectedDate = isoDate(today);

  function normalize(value) {
    return String(value || '').toLowerCase()
      .replace(/ğ/g,'g').replace(/ü/g,'u').replace(/ş/g,'s').replace(/ı/g,'i').replace(/ö/g,'o').replace(/ç/g,'c')
      .replace(/[^a-z0-9]+/g,' ').trim();
  }

  function levenshtein(a,b) {
    const dp = Array.from({length:a.length+1},()=>Array(b.length+1).fill(0));
    for(let i=0;i<=a.length;i++) dp[i][0]=i;
    for(let j=0;j<=b.length;j++) dp[0][j]=j;
    for(let i=1;i<=a.length;i++) {
      for(let j=1;j<=b.length;j++) dp[i][j]=Math.min(dp[i-1][j]+1,dp[i][j-1]+1,dp[i-1][j-1]+(a[i-1]===b[j-1]?0:1));
    }
    return dp[a.length][b.length];
  }

  function fuzzyMatch(raw) {
    const source=normalize(raw);
    if(!source) return null;
    let best=null, bestScore=0;
    for(const food of foods){
      const target=normalize(food.name);
      const exact=source===target?1:0;
      const maxLen=Math.max(source.length,target.length)||1;
      const distance=levenshtein(source,target);
      const edit=1-distance/maxLen;
      const sourceTokens=new Set(source.split(' '));
      const targetTokens=new Set(target.split(' '));
      let hits=0; sourceTokens.forEach(t=>{if(targetTokens.has(t))hits++});
      const token=targetTokens.size?hits/targetTokens.size:0;
      const contains=target.includes(source)||source.includes(target)?0.28:0;
      const score=Math.max(exact,edit*0.72+token*0.48+contains);
      if(score>bestScore){bestScore=score;best=food}
    }
    const percent=Math.round(Math.max(0,Math.min(1,bestScore))*100);
    return {food:best,score:percent,status:percent>=88?'Eşleşti':percent>=58?'Yakın Tahmin':'Eşleşmedi'};
  }

  function toast(message){const el=$('#toast');el.textContent=message;el.classList.add('show');setTimeout(()=>el.classList.remove('show'),2600)}

  function setView(name){
    $$('.view').forEach(v=>v.classList.remove('active'));
    $$('.nav-item').forEach(n=>n.classList.remove('active'));
    const map={home:'homeView',create:'createView',ocr:'ocrView',editor:'editorView',database:'databaseView'};
    if(map[name]) $(('#'+map[name])).classList.add('active');
    const nav=$(`.nav-item[data-view="${name}"]`); if(nav) nav.classList.add('active');
    if(name==='database') renderDatabase();
    if(name==='editor') renderEditor();
  }
  document.addEventListener('click',(event)=>{const target=event.target.closest('[data-view]');if(target)setView(target.dataset.view)});

  function findFood(name){return foods.find(f=>normalize(f.name)===normalize(name))}

  function ensurePlan(){if(!plans[selectedDate])plans[selectedDate]={breakfast:['','','','',''],salads:['','',''],menus:['','','','']};const plan=plans[selectedDate];if(!plan.breakfast)plan.breakfast=['','','','',''];while(plan.breakfast.length<5)plan.breakfast.push('');return plan}
  function removeEmpty(list){return list.filter(v=>v)}

  function renderSlot(group,index,label,dataval){
    const datalistId=`datalist-${group}-${index}`;
    return `<div class="slot-row" data-group="${group}" data-index="${index}"><button class="remove-slot" title="Kalemi kaldır">×</button><label>${label}</label><input list="${datalistId}" value="${escapeHtml(dataval||'')}" placeholder="Yemek ara veya yaz"><datalist id="${datalistId}">${foods.map(f=>`<option value="${escapeHtml(f.name)}"></option>`).join('')}</datalist><div class="slot-nutrients"></div></div>`;
  }

  function escapeHtml(value){return String(value).replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":"&#39;'",'"':'&quot;'}[c]))}

  function renderEditor(){
    const dateParts=new Date(selectedDate+'T12:00:00');
    $('#datePicker').textContent=dateParts.toLocaleDateString('tr-TR',{day:'2-digit',month:'long',year:'numeric'}).toUpperCase();
    $('#datePicker').setAttribute('aria-label',`Seçili tarih: ${dateParts.toLocaleDateString('tr-TR',{day:'2-digit',month:'long',year:'numeric'})}`);
    const plan=ensurePlan();
    if(!plan.breakfast)plan.breakfast=['','','','',''];
    if(!plan.salads)plan.salads=['','',''];
    if(!plan.menus)plan.menus=['','','',''];
    while(plan.breakfast.length<5)plan.breakfast.push('');
    $('#breakfastSlots').innerHTML=plan.breakfast.map((v,i)=>renderSlot('breakfast',i,`Kahvaltı Kalemi ${i+1}`,v)).join('');
    $('#saladSlots').innerHTML=plan.salads.map((v,i)=>renderSlot('salads',i,`Salata Barı ${i+1}`,v)).join('');
    $('#menuSlots').innerHTML=plan.menus.map((v,i)=>renderSlot('menus',i,`Menü Kalemi ${i+1}`,v)).join('');
    updateSlotValues();
  }

  function updateSlotValues(){
    $$('.slot-row').forEach(row=>{
      const input=row.querySelector('input');
      const food=findFood(input.value);
      const area=row.querySelector('.slot-nutrients');
      area.innerHTML=food?`<span>Gramaj<b>${escapeHtml(food.gramaj)}</b></span><span>Kalori<b>${food.kalori}</b></span><span>Karb.<b>${food.karb}</b></span><span>Protein<b>${food.protein}</b></span><span>Yağ<b>${food.yag}</b></span>`:`<span>Gramaj<b>—</b></span><span>Kalori<b>—</b></span><span>Karb.<b>—</b></span><span>Protein<b>—</b></span><span>Yağ<b>—</b></span>`;
    });
    updateTotals();
  }

  function updateTotals(){
    const plan=ensurePlan();
    const names=[...plan.breakfast,...plan.salads,...plan.menus].filter(Boolean);
    const totals=names.reduce((sum,name)=>{const f=findFood(name);if(f){sum.cal+=f.kalori;sum.carb+=f.karb;sum.protein+=f.protein;sum.fat+=f.yag}return sum},{cal:0,carb:0,protein:0,fat:0});
    $('#sumCalories').textContent=totals.cal.toLocaleString('tr-TR',{maximumFractionDigits:1});
    $('#sumCarb').textContent=totals.carb.toLocaleString('tr-TR',{maximumFractionDigits:1});
    $('#sumProtein').textContent=totals.protein.toLocaleString('tr-TR',{maximumFractionDigits:1});
    $('#sumFat').textContent=totals.fat.toLocaleString('tr-TR',{maximumFractionDigits:1});
  }

  document.addEventListener('input',(event)=>{if(event.target.closest('.slot-row')){const row=event.target.closest('.slot-row');const plan=ensurePlan();const group=row.dataset.group;const index=Number(row.dataset.index);plan[group][index]=event.target.value;plans[selectedDate]=plan;localStorage.setItem(planKey,JSON.stringify(plans));updateSlotValues()}});

  document.addEventListener('change',(event)=>{if(event.target.closest('.slot-row')){const row=event.target.closest('.slot-row');const plan=ensurePlan();const group=row.dataset.group;const index=Number(row.dataset.index);plan[group][index]=event.target.value;localStorage.setItem(planKey,JSON.stringify(plans));updateSlotValues()}});

  document.addEventListener('click',(event)=>{if(event.target.closest('.remove-slot')){const row=event.target.closest('.slot-row');const group=row.dataset.group;const plan=ensurePlan();plan[group].splice(Number(row.dataset.index),1);localStorage.setItem(planKey,JSON.stringify(plans));renderEditor()}});

  document.querySelectorAll('[data-slot-group="breakfast"]').forEach(btn=>btn.addEventListener('click',()=>{const plan=ensurePlan();plan.breakfast.push('');renderEditor()}));

  $('#datePicker').addEventListener('click',()=>{$('#monthModal').classList.add('open');renderMonth()});
  function shiftDay(delta){const date=new Date(selectedDate+'T12:00:00');date.setDate(date.getDate()+delta);selectedDate=isoDate(date);renderEditor()}
  $('#prevDay').addEventListener('click',()=>shiftDay(-1));
  $('#nextDay').addEventListener('click',()=>shiftDay(1));
  function openMonthIfNeeded(){}

  $('#monthBtn').addEventListener('click',()=>{$('#monthModal').classList.add('open');renderMonth()});
  function renderMonth(){const date=new Date(selectedDate+'T12:00:00');$('#monthTitle').textContent=date.toLocaleDateString('tr-TR',{month:'long',year:'numeric'}).toUpperCase();const year=date.getFullYear(),month=date.getMonth();const first=new Date(year,month,1);const start=first.getDay()===0?6:first.getDay()-1;const grid=$('#monthGrid');grid.innerHTML='<b>Pzt</b><b>Sal</b><b>Çar</b><b>Per</b><b>Cum</b><b>Cmt</b><b>Paz</b>';for(let i=0;i<start;i++)grid.insertAdjacentHTML('beforeend','<span></span>');const days=new Date(year,month+1,0).getDate();for(let d=1;d<=days;d++){const key=isoDate(new Date(year,month,d));grid.insertAdjacentHTML('beforeend',`<button class="${plans[key]?'has-data':''}" data-date="${key}">${d}</button>`)}
    $$('#monthGrid [data-date]').forEach(b=>b.addEventListener('click',()=>{selectedDate=b.dataset.date;$('#monthModal').classList.remove('open');renderEditor()}));
  }

  function renderDatabase(filter=''){
    const list=foods.filter(f=>normalize(f.name).includes(normalize(filter)));
    $('#recordCount').textContent=foods.length;
    $('#databaseBody').innerHTML=list.map(f=>`<tr><td><strong>${escapeHtml(f.name)}</strong></td><td>${escapeHtml(f.gramaj)}</td><td>${f.kalori}</td><td>${f.karb}</td><td>${f.protein}</td><td>${f.yag}</td></tr>`).join('') || '<tr><td colspan="6">Kayıt bulunamadı.</td></tr>';
  }
  $('#databaseSearch').addEventListener('input',event=>renderDatabase(event.target.value));

  $('#newFoodBtn').addEventListener('click',()=>$('#foodModal').classList.add('open'));
  $$('#foodModal [data-close-modal],#monthModal [data-close-modal]').forEach(b=>b.addEventListener('click',()=>b.closest('.modal').classList.remove('open')));
  $('#saveFoodBtn').addEventListener('click',()=>{
    const name=$('#newFoodName').value.trim(); if(!name)return toast('Yemek adı zorunlu.');
    if(findFood(name))return toast('Bu yemek zaten veritabanında.');
    const food={name,gramaj:$('#newFoodGram').value.trim()||'—',kalori:Number($('#newFoodCalories').value)||0,karb:Number($('#newFoodCarb').value)||0,protein:Number($('#newFoodProtein').value)||0,yag:Number($('#newFoodFat').value)||0};
    customFoods.push(food);localStorage.setItem(customKey,JSON.stringify(customFoods));foods=[...baseFoods,...customFoods];$('#foodModal').classList.remove('open');['Name','Gram','Calories','Carb','Protein','Fat'].forEach(k=>$('#newFood'+k).value='');renderDatabase();renderEditor();toast('Yemek veritabanına eklendi.');
  });

  const dropzone=$('#dropzone');
  $('#browseBtn').addEventListener('click',()=>$('#ocrFiles').click());
  $('#ocrFiles').addEventListener('change',event=>ocrFiles([...event.target.files]));
  ['dragenter','dragover'].forEach(type=>dropzone.addEventListener(type,e=>{e.preventDefault();dropzone.classList.add('drag')}));
  ['dragleave','drop'].forEach(type=>dropzone.addEventListener(type,e=>{e.preventDefault();dropzone.classList.remove('drag')}));
  dropzone.addEventListener('drop',event=>ocrFiles([...event.dataTransfer.files]));

  async function ocrFiles(files){
    if(!files.length)return;
    $('#ocrProgress').style.display='block';let full=[];
    for(let i=0;i<files.length;i++){const file=files[i];try{
      if(file.type==='application/pdf'||file.name.toLowerCase().endsWith('.pdf')){
        const pdfjs=await import('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.min.mjs');pdfjs.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.worker.min.mjs';
        const pdf=await pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer())}).promise;
        for(let p=1;p<=pdf.numPages;p++){const page=await pdf.getPage(p);const viewport=page.getViewport({scale:2});const canvas=document.createElement('canvas');canvas.width=viewport.width;canvas.height=viewport.height;await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise;const result=await Tesseract.recognize(canvas,'tur',{logger:m=>setOcrProgress(files.length,(i+(p/pdf.numPages))/files.length,m.progress)});full.push(result.data.text)}
      }else{const result=await Tesseract.recognize(file,'tur',{logger:m=>setOcrProgress(files.length,(i+1)/files.length,m.progress)});full.push(result.data.text)}
    }catch(error){toast('OCR sırasında hata: '+error.message)}}
    $('#rawText').value=full.join('\n');$('#ocrProgress').style.display='none';runMatch();
  }
  function setOcrProgress(totalFiles,fileProgress,ocrProgress){$('#ocrProgress span').style.width=`${Math.round(fileProgress*100)}%`}

  function splitLines(text){return text.split(/\n|•|,/).map(v=>v.replace(/\d{1,2}[.)]/g,'').replace(/[:;]/g,' ').replace(/\s+/g,' ').trim()).filter(v=>v.length>2)}
  function laneFor(raw,index){const n=normalize(raw);if(/kahvalti|sabah|yumurta|peynir|simit|bal|recel|omlet/.test(n))return 'breakfast';if(/salata|bar|cacik|havuç|tursu|ezme/.test(n))return 'salads';return index%9<3?'breakfast':index%9<6?'salads':'menus'}

  function runMatch(){
    const lines=splitLines($('#rawText').value);ocrMatches=[];
    lines.forEach((line,index)=>{const result=fuzzyMatch(line);ocrMatches.push({raw:line,lane:laneFor(line,index),matched:result&&result.food?result.food.name:'',score:result?result.score:0,status:result?result.status:'Eşleşmedi'})});
    renderMatches();
  }
  $('#matchBtn').addEventListener('click',runMatch);

  function renderMatches(){
    const lanes={breakfast:'#breakfastMatches',salads:'#saladMatches',menus:'#menuMatches'};
    Object.values(lanes).forEach(selector=>$(selector).innerHTML='');
    ocrMatches.forEach((item,index)=>{const laneDiv=$(lanes[item.lane]);laneDiv.insertAdjacentHTML('beforeend',`<div class="match-item" data-match-index="${index}"><strong>${escapeHtml(item.raw)}</strong><small>${item.status} - %${item.score} ${item.matched?' / '+escapeHtml(item.matched):''}</small><select class="matched-food" data-match-index="${index}"><option value="">Manuel seçim</option>${foods.map(f=>`<option ${f.name===item.matched?'selected':''} value="${escapeHtml(f.name)}">${escapeHtml(f.name)}</option>`).join('')}</select><select class="lane-select" data-match-index="${index}"><option value="breakfast" ${item.lane==='breakfast'?'selected':''}>Kahvaltı</option><option value="salads" ${item.lane==='salads'?'selected':''}>Salata Barı</option><option value="menus" ${item.lane==='menus'?'selected':''}>4 Çeşit Menü</option></select></div>`)});
    $('#matchCount').textContent=`${ocrMatches.length} kalem`;$('#breakfastCount').textContent=ocrMatches.filter(m=>m.lane==='breakfast').length;$('#saladCount').textContent=ocrMatches.filter(m=>m.lane==='salads').length;$('#menuCount').textContent=ocrMatches.filter(m=>m.lane==='menus').length;
  }
  document.addEventListener('change',event=>{if(event.target.matches('.matched-food')){const item=ocrMatches[Number(event.target.dataset.matchIndex)];item.matched=event.target.value;item.status=item.matched?'Manuel Seçildi':'Eşleşmedi';}if(event.target.matches('.lane-select')){ocrMatches[Number(event.target.dataset.matchIndex)].lane=event.target.value;renderMatches();}});

  $('#confirmMatches').addEventListener('click',()=>{
    const plan={breakfast:['','','','',''],salads:['','',''],menus:['','','','']};ocrMatches.forEach(item=>{const value=item.matched||'';if(item.lane==='breakfast'&&value){const i=plan.breakfast.findIndex(v=>!v);if(i>=0)plan.breakfast[i]=value}if(item.lane==='salads'){const i=plan.salads.findIndex(v=>!v);if(i>=0&&value)plan.salads[i]=value}if(item.lane==='menus'){const i=plan.menus.findIndex(v=>!v);if(i>=0&&value)plan.menus[i]=value}});plans[selectedDate]=plan;localStorage.setItem(planKey,JSON.stringify(plans));setView('editor');toast('Eşleşmeler düzenleme ekranına aktarıldı.');
  });

  function monthInfo(dateText){
    const date=new Date(dateText+'T12:00:00');
    const year=date.getFullYear();
    const month=date.getMonth();
    const monthNames=['OCAK','ŞUBAT','MART','NİSAN','MAYIS','HAZİRAN','TEMMUZ','AĞUSTOS','EYLÜL','EKİM','KASIM','ARALIK'];
    const days=new Date(year,month+1,0).getDate();
    return {year,month,monthName:monthNames[month],days};
  }

  function formulaFor(referenceColumn,row){
    const referenceEnd=foods.length+1;
    return `IFERROR(INDEX('TOPLU YEMEK KALORİ LİSTESİ'!$${referenceColumn}$2:$${referenceColumn}$${referenceEnd},MATCH($A${row},'TOPLU YEMEK KALORİ LİSTESİ'!$A$2:$A$${referenceEnd},0)),"")`;
  }

  function addDailyBlock(aoa,formulaCells,dayDate,plan,kind){
    const dateRow=aoa.length+1;
    aoa.push([kind==='breakfast'?'KAHVALTI':'4 ÇEŞİT MENÜ + 3 ÇEŞİT SALATA BARI','','','','','']);
    aoa.push([dayDate,'GRAMAJ','KALORİ','KARBONHİDRAT (gr)','PROTEİN (gr)','YAĞ (gr)']);

    let names=[];
    if(kind==='breakfast') names=[...(plan?.breakfast||[])];
    else names=[...(plan?.menus||[]),...(plan?.salads||[])];

    const firstDataRow=aoa.length+1;
    names=names.filter(Boolean);
    if(!names.length){
      aoa.push(['','','0','0','0','0']);
    }else{
      names.forEach(name=>{
        const food=findFood(name);
        const rowNumber=aoa.length+1;
        aoa.push([name,'','', '', '', '']);
        formulaCells.push({row:rowNumber,kind:'food',name,food});
      });
    }

    const totalRow=aoa.length+1;
    aoa.push(['Toplam','',null,null,null,null]);
    formulaCells.push({row:totalRow,kind:'total',first:firstDataRow,last:totalRow-1});
  }

  $('#exportBtn').addEventListener('click',()=>{
    if(typeof XLSX==='undefined')return toast('Excel kütüphanesi yüklenemedi.');

    const info=monthInfo(selectedDate);
    const wb=XLSX.utils.book_new();

    const referenceAoa=[['VERİLER','GRAMAJ','KALORİ','KARBONHİDRAT (gr)','PROTEİN (gr)','YAĞ (gr)'],...foods.map(f=>[f.name,f.gramaj,f.kalori,f.karb,f.protein,f.yag])];
    const referenceWs=XLSX.utils.aoa_to_sheet(referenceAoa);
    referenceWs['!cols']=[{wch:34},{wch:14},{wch:12},{wch:20},{wch:16},{wch:12}];
    // Referans sekmesi çalışma kitabı ile aynı hiyerarşide son sırada eklenir.

    const monthSheetName=`${info.monthName}${info.year}`;
    const breakfastSheetName=`KAHVALTI ${info.monthName} ${info.year}`;

    const mainAoa=[['ÇABASAN TEKSTİL YEMEK LİSTESİ','','','','',''],['','','','','','']];
    const mainFormulaCells=[];
    const breakfastAoa=[['ÇABASAN TEKSTİL KAHVALTI LİSTESİ','','','','',''],['','','','','','']];
    const breakfastFormulaCells=[];

    for(let day=1;day<=info.days;day++){
      const dayDate=`${info.year}-${String(info.month+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
      const plan=plans[dayDate];
      addDailyBlock(mainAoa,mainFormulaCells,dayDate,{menus:plan?.menus||[],salads:plan?.salads||[]},'menu');
      addDailyBlock(breakfastAoa,breakfastFormulaCells,dayDate,{breakfast:plan?.breakfast||[]},'breakfast');
    }

    const mainWs=XLSX.utils.aoa_to_sheet(mainAoa);
    const breakfastWs=XLSX.utils.aoa_to_sheet(breakfastAoa);

    mainWs['!cols']=breakfastWs['!cols']= [{wch:34},{wch:14},{wch:12},{wch:20},{wch:16},{wch:12}];

    for(const item of mainFormulaCells){
      if(item.kind==='food'){
        const nameCell=XLSX.utils.encode_cell({r:item.row-1,c:0});
        if(item.food){
          const refs=[['B','gramaj'],['C','kalori'],['D','karb'],['E','protein'],['F','yag']];
          refs.forEach(([col,key])=>{
            mainWs[`${col}${item.row}`]={t:key==='gramaj'?'s':'n',v:item.food[key],f:`=${formulaFor(col,item.row)}`};
          });
          mainWs[nameCell]={t:'s',v:item.name};
        }
      }else{
        ['C','D','E','F'].forEach(col=>{
          const cellRef=`${col}${item.row}`;
          mainWs[cellRef]={t:'n',f:`=SUM(${col}${item.first}:${col}${item.last})`,v:0};
        });
        mainWs[`B${item.row}`]={t:'s',v:''};
      }
    }

    for(const item of breakfastFormulaCells){
      if(item.kind==='food'){
        const food=findFood(item.name);
        if(food){
          const refs=[['B','gramaj'],['C','kalori'],['D','karb'],['E','protein'],['F','yag']];
          refs.forEach(([col,key])=>{
            const referenceColumn={B:'B',C:'C',D:'D',E:'E',F:'F'}[col];
            breakfastWs[`${col}${item.row}`]={t:key==='gramaj'?'s':'n',v:food[key],f:`=${formulaFor(referenceColumn,item.row)}`};
          });
        }
      }else{
        ['C','D','E','F'].forEach(col=>{
          breakfastWs[`${col}${item.row}`]={t:'n',f:`=SUM(${col}${item.first}:${col}${item.last})`,v:0};
        });
      }
    }

    XLSX.utils.book_append_sheet(wb,mainWs,monthSheetName);
    XLSX.utils.book_append_sheet(wb,breakfastWs,breakfastSheetName);
    XLSX.utils.book_append_sheet(wb,referenceWs,'TOPLU YEMEK KALORİ LİSTESİ');
    XLSX.writeFile(wb,`Çabasan_${info.monthName}_${info.year}_Yemek_Listesi.xlsx`);
    toast(`${info.days} günlük ${info.monthName} listesi indirildi.`);
  });

  function copyText(){const plan=ensurePlan();const format=(title,names)=>`${title}\n${names.filter(Boolean).map(n=>{const f=findFood(n);return f?`• ${f.name} - ${f.kalori} kcal`:''}).filter(Boolean).join('\n')}`;const text=`ÇABASAN TEKSTİL\n${selectedDate}\n\n${format('KAHVALTI',plan.breakfast)}\n\n${format('SALATA BARİ',plan.salads)}\n\n${format('MENÜ',plan.menus)}`;navigator.clipboard?.writeText(text).then(()=>toast('Pano metni kopyalandı.')).catch(()=>toast('Pano erişimi engellendi.'))}
  $('#copyBtn').addEventListener('click',copyText);$('#printBtn').addEventListener('click',()=>window.print());

  selectedDate=isoDate(today);
  const dateObj=new Date(selectedDate+'T12:00:00');$('#heroDate').textContent=dateObj.toLocaleDateString('tr-TR',{day:'2-digit',month:'long'}).toUpperCase();renderDatabase();renderEditor();ensurePlan();

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
  }
})();
